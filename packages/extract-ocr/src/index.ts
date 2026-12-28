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

/**
 * 小字号图表放大后 OCR 更稳。放大用平滑插值（最近邻放大会把数字切出锯齿）。
 * 两遍识别：原图 + 彩色漂白（漂白后彩色图例块/柱/扇区变白，中文图例与标签更干净），
 * 位置重叠的项取置信度更高者。坐标再折回原图。
 */
const OCR_SCALE = 3;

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

/**
 * 图像清晰度（拉普拉斯能量均值，0..255 量级）：干净渲染图边缘阶跃大，
 * 模糊/低清/强压缩后会显著下降。用于决定 OCR 前是否值得做反锐化。
 */
export function measureSharpness(img: ImageBitmap): number {
  const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
  const w = Math.max(4, Math.round(img.width * scale));
  const h = Math.max(4, Math.round(img.height * scale));
  const { ctx } = makeCanvas(w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    const o = i * 4;
    gray[i] = 0.299 * data[o]! + 0.587 * data[o + 1]! + 0.114 * data[o + 2]!;
  }
  let sum = 0;
  let count = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      const lap = 4 * gray[i]! - gray[i - 1]! - gray[i + 1]! - gray[i - w]! - gray[i + w]!;
      sum += Math.abs(lap);
      count += 1;
    }
  }
  return count > 0 ? sum / count : 0;
}

/** 低清晰度阈值：干净渲染图约 6.2+，滑窗模糊/低清约 1.4–2.7，旋转/反光/偏色约 3.9–5.1。 */
const BLUR_SHARPNESS_THRESHOLD = 5.5;
const sharpnessCache = new WeakMap<ImageBitmap, number>();

function isBlurry(img: ImageBitmap): boolean {
  let value = sharpnessCache.get(img);
  if (value === undefined) {
    value = measureSharpness(img);
    sharpnessCache.set(img, value);
  }
  return value < BLUR_SHARPNESS_THRESHOLD;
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

/**
 * 反锐化掩模：模糊/低清图放大会更糊，Tesseract 会把刻度数字读丢或读错（20→1、80→60）。
 * 放大后做一次轻量 4 邻域反锐化（平坦区域不变），让文字笔画恢复清晰边缘。
 */
function unsharpCanvas(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  amount = 0.55,
): void {
  if (width < 3 || height < 3) return;
  const image = ctx.getImageData(0, 0, width, height);
  const src = new Uint8ClampedArray(image.data);
  const out = image.data;
  const center = 1 + 4 * amount;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const o = (y * width + x) * 4;
      const up = o - width * 4;
      const down = o + width * 4;
      const left = o - 4;
      const right = o + 4;
      for (let c = 0; c < 3; c += 1) {
        const v =
          center * src[o + c]! -
          amount * (src[up + c]! + src[down + c]! + src[left + c]! + src[right + c]!);
        out[o + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}

function toOcrInputs(img: ImageBitmap): {
  original: Tesseract.ImageLike;
  bleached: Tesseract.ImageLike | null;
  scale: number;
} {
  const width = Math.round(img.width * OCR_SCALE);
  const height = Math.round(img.height * OCR_SCALE);
  const original = makeCanvas(width, height);
  original.ctx.imageSmoothingEnabled = true;
  original.ctx.fillStyle = "#ffffff";
  original.ctx.fillRect(0, 0, width, height);
  original.ctx.drawImage(img, 0, 0, width, height);
  // 只在确实模糊/低清时反锐化；干净高清图保持原样，避免锐化边缘伪影干扰小字
  if (isBlurry(img)) unsharpCanvas(original.ctx, width, height);

  const bleachedCanvas = makeCanvas(width, height);
  bleachedCanvas.ctx.imageSmoothingEnabled = true;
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

export interface CropOcrResult {
  text: string;
  value: number | null;
  confidence: number;
}

/**
 * 局部复核：对单行区域（如数据标签）裁剪、留白、放大后再识别一次。
 * 仅对核验认为有争议的标签按需调用（每次约 40–80ms），用于纠正整页识别时的偶发误读
 * （例如整页把 90 读成 390）；真实错标在裁剪图里仍会读出原错值，不会被洗掉。
 */
export async function recognizeCrop(
  img: ImageBitmap,
  bbox: OcrBox,
  options: OcrOptions = {},
): Promise<CropOcrResult | null> {
  const padX = Math.max(6, Math.ceil(bbox.height * 0.6));
  const padY = Math.max(6, Math.ceil(bbox.height * 0.6));
  const x0 = Math.max(0, Math.floor(bbox.x - padX));
  const y0 = Math.max(0, Math.floor(bbox.y - padY));
  const x1 = Math.min(img.width, Math.ceil(bbox.x + bbox.width + padX));
  const y1 = Math.min(img.height, Math.ceil(bbox.y + bbox.height + padY));
  const cw = x1 - x0;
  const ch = y1 - y0;
  if (cw < 4 || ch < 4) return null;
  const scale = Math.max(4, Math.min(8, Math.round(72 / Math.max(1, ch - 2 * padY))));
  const { canvas, ctx } = makeCanvas(cw * scale, ch * scale);
  ctx.imageSmoothingEnabled = true;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, cw * scale, ch * scale);
  ctx.drawImage(img, x0, y0, cw, ch, 0, 0, cw * scale, ch * scale);
  // 模糊/低清图的标签笔画本就发虚，裁剪放大后同样反锐化，否则会继续读成 7/14/2
  if (isBlurry(img)) unsharpCanvas(ctx, cw * scale, ch * scale);
  // 彩色标签底/柱边在裁剪图里仍可能干扰：直接漂白高饱和像素（黑字白底最稳）
  const pixels = ctx.getImageData(0, 0, cw * scale, ch * scale);
  bleachSaturatedPixels(pixels.data);
  ctx.putImageData(pixels, 0, 0);

  const worker = await getWorker(options);
  const result = await worker.recognize(
    canvas as unknown as Tesseract.ImageLike,
    {},
    { blocks: false, text: true },
  );
  const text = (result.data.text ?? "").trim().replace(/\s+/g, "");
  if (!text) return null;
  return {
    text,
    value: parseNumberText(text),
    confidence: Math.max(0, Math.min(1, (result.data.confidence ?? 0) / 100)),
  };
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
