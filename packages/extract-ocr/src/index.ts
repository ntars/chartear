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

let workerPromise: Promise<Tesseract.Worker> | null = null;

async function getWorker(options: OcrOptions): Promise<Tesseract.Worker> {
  if (!workerPromise) {
    const base = (options.assetBase ?? "/ocr").replace(/\/$/, "");
    workerPromise = Tesseract.createWorker(options.lang ?? "eng", 1, {
      workerPath: `${base}/worker.min.js`,
      corePath: `${base}/tesseract-core-simd-lstm.wasm.js`,
      langPath: `${base}/tessdata`,
      gzip: true,
      logger: (m) => options.onProgress?.(m.progress, m.status),
    }).catch((error: unknown) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

/** 释放 OCR worker（测试或切换语言时使用）。 */
export async function terminateOcr(): Promise<void> {
  if (!workerPromise) return;
  const pending = workerPromise;
  workerPromise = null;
  try {
    const worker = await pending;
    await worker.terminate();
  } catch {
    // 忽略终止阶段的错误
  }
}

/** 小字号图表在 640px 宽下 OCR 易错（2/3、6/8），统一放大 2 倍识别；坐标再折回原图。 */
const OCR_SCALE = 2;

function toOcrInput(img: ImageBitmap): { input: Tesseract.ImageLike; scale: number } {
  const width = Math.round(img.width * OCR_SCALE);
  const height = Math.round(img.height * OCR_SCALE);
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建 OffscreenCanvas 2D 上下文");
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return { input: canvas as unknown as Tesseract.ImageLike, scale: OCR_SCALE };
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return { input: canvas as unknown as Tesseract.ImageLike, scale: OCR_SCALE };
}

/** B 路 OCR（Tier 0，本地 Tesseract.js WASM；失败由调用方决定降级）。 */
export async function runOcr(img: ImageBitmap, options: OcrOptions = {}): Promise<OcrResult> {
  const worker = await getWorker(options);
  const { input, scale } = toOcrInput(img);
  const { data } = await worker.recognize(input, {}, { blocks: true, text: true });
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
