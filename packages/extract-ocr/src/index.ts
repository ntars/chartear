import Tesseract from "tesseract.js";

export interface OcrBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrItem {
  text: string;
  bbox: OcrBox;
  confidence: number;
}

/** B 路输出（手册 §13.2）。 */
export interface OcrResult {
  items: OcrItem[];
}

export interface OcrOptions {
  /** 本地 OCR 静态资源目录（worker / core / tessdata），由调用方按站点 base 传入。 */
  assetBase?: string;
  lang?: string;
  onProgress?: (progress: number, status: string) => void;
}

/** 默认语言：英文数字 + 简体中文（标题/轴名/图例）；缺少 chi_sim 时自动退回 eng。 */
export const DEFAULT_OCR_LANG = "eng+chi_sim";

let workerCache: { key: string; promise: Promise<Tesseract.Worker> } | null = null;

async function createWorker(
  options: OcrOptions,
  base: string,
  lang: string,
): Promise<Tesseract.Worker> {
  return Tesseract.createWorker(lang, 1, {
    workerPath: `${base}/worker.min.js`,
    corePath: `${base}/tesseract-core-simd-lstm.wasm.js`,
    langPath: `${base}/tessdata`,
    gzip: true,
    logger: (m) => options.onProgress?.(m.progress, m.status),
  });
}

async function getWorker(options: OcrOptions): Promise<Tesseract.Worker> {
  const base = (options.assetBase ?? "/ocr").replace(/\/$/, "");
  const requested = options.lang ?? DEFAULT_OCR_LANG;
  const key = `${base}|${requested}`;
  if (workerCache?.key === key) return workerCache.promise;
  const promise = (async () => {
    try {
      return await createWorker(options, base, requested);
    } catch (error) {
      // 多语言包缺失（例如只下载了 eng）时退化到 eng，不中断识别
      if (requested !== "eng" && requested.includes("+")) {
        return await createWorker(options, base, "eng");
      }
      throw error;
    }
  })();
  workerCache = { key, promise };
  promise.catch(() => {
    if (workerCache?.promise === promise) workerCache = null;
  });
  return promise;
}

/** 释放 OCR worker（测试或切换语言时使用）。 */
export async function terminateOcr(): Promise<void> {
  if (!workerCache) return;
  const pending = workerCache.promise;
  workerCache = null;
  try {
    const worker = await pending;
    await worker.terminate();
  } catch {
    // 忽略终止阶段的错误
  }
}

/** 小字号图表在 640px 宽下 OCR 易错（2/3、6/8），统一放大 2 倍识别；坐标再折回原图。 */
const OCR_SCALE = 2;

function makeCanvas(
  width: number,
  height: number,
): {
  canvas: OffscreenCanvas | HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
} {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建 OffscreenCanvas 2D 上下文");
    return { canvas, ctx: ctx as OffscreenCanvasRenderingContext2D };
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
  return { canvas, ctx };
}

/**
 * 彩色漂白：把饱和度（chroma ≥ 40）高的像素涂白，只留深色文字/坐标轴/灰网格。
 * 图例色块、扇区底色、彩色柱线会干扰 Tesseract 的中文识别；漂白后对黑字白底更稳。
 * 返回是否确实改过像素（纯黑白图无需第二遍 OCR）。就地修改。
 */
export function bleachSaturatedPixels(data: Uint8ClampedArray): boolean {
  let changed = false;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3]! < 16) continue;
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    if (Math.max(r, g, b) - Math.min(r, g, b) >= 40) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = 255;
      changed = true;
    }
  }
  return changed;
}

function overlapRatio(a: OcrBox, b: OcrBox): number {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.width, b.x + b.width);
  const y1 = Math.min(a.y + a.height, b.y + b.height);
  if (x1 <= x0 || y1 <= y0) return 0;
  const inter = (x1 - x0) * (y1 - y0);
  return inter / Math.max(1, Math.min(a.width * a.height, b.width * b.height));
}

/**
 * 两遍 OCR 结果合并：位置重叠的项取置信度更高者（漂白遍通常把图例读得更准）；
 * 最后再做一次去重，丢弃被更高置信项包住的重复碎片（如「服务」旁的「服」）。
 */
export function mergeOcrItems(primary: OcrItem[], bleached: OcrItem[]): OcrItem[] {
  const merged: OcrItem[] = primary.map((item) => ({ ...item, bbox: { ...item.bbox } }));
  const near = (a: OcrBox, b: OcrBox): boolean => {
    const dx = Math.abs(a.x + a.width / 2 - (b.x + b.width / 2));
    const dy = Math.abs(a.y + a.height / 2 - (b.y + b.height / 2));
    // 用较小框的尺寸做阈值：避免「市(宽框)」「场」这类贴边分块被误合并
    const maxDx = Math.max(6, Math.min(a.width, b.width) * 0.5) + 2;
    const maxDy = Math.max(5, Math.min(a.height, b.height) * 0.5) + 2;
    return dx <= maxDx && dy <= maxDy;
  };
  for (const candidate of bleached) {
    let bestIndex = -1;
    let bestDist = Infinity;
    for (let i = 0; i < merged.length; i += 1) {
      const item = merged[i]!;
      if (!near(item.bbox, candidate.bbox)) continue;
      const dist =
        Math.abs(
          item.bbox.x + item.bbox.width / 2 - (candidate.bbox.x + candidate.bbox.width / 2),
        ) +
        Math.abs(
          item.bbox.y + item.bbox.height / 2 - (candidate.bbox.y + candidate.bbox.height / 2),
        );
      if (dist < bestDist) {
        bestDist = dist;
        bestIndex = i;
      }
    }
    if (bestIndex >= 0) {
      if (candidate.confidence > merged[bestIndex]!.confidence) merged[bestIndex] = candidate;
    } else {
      merged.push(candidate);
    }
  }
  const sorted = [...merged].sort(
    (a, b) => a.bbox.y + a.bbox.height / 2 - (b.bbox.y + b.bbox.height / 2) || a.bbox.x - b.bbox.x,
  );
  const kept: OcrItem[] = [];
  for (const item of sorted) {
    const covered = kept.some(
      (other) =>
        overlapRatio(other.bbox, item.bbox) >= 0.6 &&
        (other.confidence >= item.confidence || other.text.includes(item.text)),
    );
    if (!covered) kept.push(item);
  }
  return kept;
}

function toOcrInputs(img: ImageBitmap): {
  original: Tesseract.ImageLike;
  bleached: Tesseract.ImageLike | null;
  scale: number;
} {
  const width = Math.round(img.width * OCR_SCALE);
  const height = Math.round(img.height * OCR_SCALE);
  const original = makeCanvas(width, height);
  original.ctx.imageSmoothingEnabled = false;
  original.ctx.fillStyle = "#ffffff";
  original.ctx.fillRect(0, 0, width, height);
  original.ctx.drawImage(img, 0, 0, width, height);

  const bleachedCanvas = makeCanvas(width, height);
  bleachedCanvas.ctx.imageSmoothingEnabled = false;
  bleachedCanvas.ctx.fillStyle = "#ffffff";
  bleachedCanvas.ctx.fillRect(0, 0, width, height);
  bleachedCanvas.ctx.drawImage(original.canvas, 0, 0);
  const image = bleachedCanvas.ctx.getImageData(0, 0, width, height);
  const changed = bleachSaturatedPixels(image.data);
  if (!changed) {
    return {
      original: original.canvas as unknown as Tesseract.ImageLike,
      bleached: null,
      scale: OCR_SCALE,
    };
  }
  bleachedCanvas.ctx.putImageData(image, 0, 0);
  return {
    original: original.canvas as unknown as Tesseract.ImageLike,
    bleached: bleachedCanvas.canvas as unknown as Tesseract.ImageLike,
    scale: OCR_SCALE,
  };
}

function collectItems(data: Tesseract.RecognizeResult["data"], scale: number): OcrItem[] {
  const items: OcrItem[] = [];
  for (const block of data.blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        for (const word of line.words) {
          const text = word.text.trim();
          if (!text) continue;
          const { x0, y0, x1, y1 } = word.bbox;
          items.push({
            text,
            bbox: {
              x: x0 / scale,
              y: y0 / scale,
              width: Math.max(1, (x1 - x0) / scale),
              height: Math.max(1, (y1 - y0) / scale),
            },
            confidence: Math.max(0, Math.min(1, word.confidence / 100)),
          });
        }
      }
    }
  }
  return items;
}

/** B 路 OCR（Tier 0，本地 Tesseract.js WASM；失败由调用方决定降级）。 */
export async function runOcr(img: ImageBitmap, options: OcrOptions = {}): Promise<OcrResult> {
  const worker = await getWorker(options);
  const { original, bleached, scale } = toOcrInputs(img);
  const first = await worker.recognize(original, {}, { blocks: true, text: true });
  let items = collectItems(first.data, scale);
  if (bleached) {
    const second = await worker.recognize(bleached, {}, { blocks: true, text: true });
    items = mergeOcrItems(items, collectItems(second.data, scale));
  }
  return { items };
}

const FULLWIDTH_MAP: Record<string, string> = {
  "０": "0",
  "１": "1",
  "２": "2",
  "３": "3",
  "４": "4",
  "５": "5",
  "６": "6",
  "７": "7",
  "８": "8",
  "９": "9",
  "．": ".",
  "，": ",",
  "％": "%",
  "（": "(",
  "）": ")",
  "－": "-",
  "−": "-",
  "＋": "+",
};

function normalizeDigits(text: string): string {
  return Array.from(text)
    .map((ch) => FULLWIDTH_MAP[ch] ?? ch)
    .join("");
}

/**
 * 数字解析（手册 §13.2）：千分位、小数、负号、括号负数、%、万/亿。
 * 区间（如 30–35）不猜测，返回 null，由调用方保留原文。
 */
export function parseNumberText(text: string): number | null {
  let s = normalizeDigits(text.trim());
  if (!s) return null;
  if (/\d\s*[–—~～-]\s*\d/.test(s)) return null;

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/^[¥$€£]\s*/u, "");
  s = s.replace(/,/g, "").replace(/\s+/g, "");

  let multiplier = 1;
  if (/[万亿]$/.test(s)) {
    multiplier = s.endsWith("万") ? 1e4 : 1e8;
    s = s.slice(0, -1);
  }
  // 百分号按百分点保留数值（如 40% → 40），与图表标注口径一致
  if (s.endsWith("%")) s = s.slice(0, -1);
  if (s.startsWith("-") || s.startsWith("+")) {
    if (s.startsWith("-")) negative = !negative;
    s = s.slice(1);
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s) * multiplier;
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}
