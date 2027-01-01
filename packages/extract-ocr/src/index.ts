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

/**
 * 区域二次识别（如纵轴刻度栏）：裁剪指定区域 → 放大 → 漂白/模糊图反锐化/固定阈值二值化 →
 * 整块识别 → 坐标折回原图。用于整页 OCR 漏读或读错刻度（100 读 10、45 读 49）的去向复核。
 */
export async function recognizeRegion(
  img: ImageBitmap,
  region: OcrBox,
  options: OcrOptions = {},
  scaleOverride = 5,
): Promise<OcrItem[]> {
  const x0 = Math.max(0, Math.floor(region.x));
  const y0 = Math.max(0, Math.floor(region.y));
  const x1 = Math.min(img.width, Math.ceil(region.x + region.width));
  const y1 = Math.min(img.height, Math.ceil(region.y + region.height));
  const cw = x1 - x0;
  const ch = y1 - y0;
  if (cw < 8 || ch < 8) return [];
  const scale = scaleOverride;
  const sharp = measureSharpness(img);
  const heavyBlur = sharp < 2;
  const worker = await getWorker(options);

  const draw = (threshold?: number): OffscreenCanvas | HTMLCanvasElement => {
    const { canvas, ctx } = makeCanvas(cw * scale, ch * scale);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cw * scale, ch * scale);
    ctx.drawImage(img, x0, y0, cw, ch, 0, 0, cw * scale, ch * scale);
    if (sharp < 5.5) {
      const passes = heavyBlur ? 2 : 1;
      for (let pass = 0; pass < passes; pass += 1) {
        unsharpCanvas(ctx, cw * scale, ch * scale, heavyBlur ? 1.0 : 0.55);
      }
    }
    if (threshold !== undefined) {
      const image = ctx.getImageData(0, 0, cw * scale, ch * scale);
      bleachSaturatedPixels(image.data);
      binarizeCanvasInPlace(image.data, threshold);
      ctx.putImageData(image, 0, 0);
    }
    return canvas;
  };

  const toItems = (data: Tesseract.RecognizeResult["data"]): OcrItem[] =>
    collectItems(data, scale).map((item) => ({
      ...item,
      bbox: { ...item.bbox, x: x0 + item.bbox.x, y: y0 + item.bbox.y },
    }));

  const variants: (number | undefined)[] = [undefined];
  if (sharp < 5.5) variants.push(175);
  let items: OcrItem[] = [];
  for (const threshold of variants) {
    const result = await worker.recognize(draw(threshold), {}, { blocks: true, text: true });
    items = items.length === 0 ? toItems(result.data) : mergeOcrItems(items, toItems(result.data));
  }
  return items;
}

/**
 * 旋转区域二次识别（如 45° 斜排的横轴日期/年份类目）：裁剪区域 → 旋转到文字水平 →
 * 去白边 → 放大/条件反锐化/二值化 → 稀疏文字模式（PSM 11）整块识别 → 坐标反旋折回原图。
 * 斜排类目在旋转后沿对角线排布，默认版面分析会把它们当噪声丢弃；PSM 11 不依赖版面结构，
 * 能把每个水平词单独找回。返回框的 x 中心与原始类目位置对齐、y 中心回到同一行。
 */
export async function recognizeRotatedRegion(
  img: ImageBitmap,
  region: OcrBox,
  angleDeg: number,
  options: OcrOptions = {},
): Promise<OcrItem[]> {
  const rx0 = Math.max(0, Math.floor(region.x));
  const ry0 = Math.max(0, Math.floor(region.y));
  const rx1 = Math.min(img.width, Math.ceil(region.x + region.width));
  const ry1 = Math.min(img.height, Math.ceil(region.y + region.height));
  const cw = rx1 - rx0;
  const ch = ry1 - ry0;
  if (cw < 8 || ch < 8) return [];
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rw = Math.ceil(Math.abs(cw * cos) + Math.abs(ch * sin));
  const rh = Math.ceil(Math.abs(cw * sin) + Math.abs(ch * cos));
  const rotated = makeCanvas(rw, rh);
  rotated.ctx.imageSmoothingEnabled = true;
  rotated.ctx.fillStyle = "#ffffff";
  rotated.ctx.fillRect(0, 0, rw, rh);
  rotated.ctx.save();
  rotated.ctx.translate(rw / 2, rh / 2);
  rotated.ctx.rotate(rad);
  rotated.ctx.drawImage(img, rx0, ry0, cw, ch, -cw / 2, -ch / 2, cw, ch);
  rotated.ctx.restore();

  // 去掉旋转后的白边：只保留有墨迹的包围盒，避免大画布上的稀疏小字被 Tesseract 忽略
  const rotatedImage = rotated.ctx.getImageData(0, 0, rw, rh);
  let tx0 = rw;
  let ty0 = rh;
  let tx1 = -1;
  let ty1 = -1;
  for (let y = 0; y < rh; y += 1) {
    for (let x = 0; x < rw; x += 1) {
      const o = (y * rw + x) * 4;
      const lum =
        0.299 * rotatedImage.data[o]! +
        0.587 * rotatedImage.data[o + 1]! +
        0.114 * rotatedImage.data[o + 2]!;
      if (lum < 185) {
        if (x < tx0) tx0 = x;
        if (x > tx1) tx1 = x;
        if (y < ty0) ty0 = y;
        if (y > ty1) ty1 = y;
      }
    }
  }
  if (tx1 < 0) return [];
  const pad = 10;
  tx0 = Math.max(0, tx0 - pad);
  ty0 = Math.max(0, ty0 - pad);
  tx1 = Math.min(rw - 1, tx1 + pad);
  ty1 = Math.min(rh - 1, ty1 + pad);
  const tw = tx1 - tx0 + 1;
  const th = ty1 - ty0 + 1;
  const sharp = measureSharpness(img);
  const heavyBlur = sharp < 2;
  const scale = Math.max(2, Math.min(4, Math.round(2000 / Math.max(tw, th))));
  const worker = await getWorker(options);

  const drawVariant = (threshold?: number): OffscreenCanvas | HTMLCanvasElement => {
    const { canvas, ctx } = makeCanvas(tw * scale, th * scale);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, tw * scale, th * scale);
    ctx.drawImage(rotated.canvas, tx0, ty0, tw, th, 0, 0, tw * scale, th * scale);
    if (sharp < 5.5) {
      const passes = heavyBlur ? 2 : 1;
      for (let pass = 0; pass < passes; pass += 1) {
        unsharpCanvas(ctx, tw * scale, th * scale, heavyBlur ? 1.0 : 0.55);
      }
    }
    if (threshold !== undefined) {
      const image = ctx.getImageData(0, 0, tw * scale, th * scale);
      bleachSaturatedPixels(image.data);
      binarizeCanvasInPlace(image.data, threshold);
      ctx.putImageData(image, 0, 0);
    }
    return canvas;
  };

  const variants: (number | undefined)[] = [undefined, 150, 180];
  let items: OcrItem[] = [];
  for (const threshold of variants) {
    const result = await worker.recognize(
      drawVariant(threshold) as unknown as Tesseract.ImageLike,
      {
        tessedit_pageseg_mode: Tesseract.PSM.SPARSE_TEXT,
      } as unknown as Partial<Tesseract.RecognizeOptions>,
      { blocks: true, text: true },
    );
    const variantItems = collectItems(result.data, scale).map((item) => ({
      ...item,
      bbox: { ...item.bbox, x: item.bbox.x + tx0, y: item.bbox.y + ty0 },
    }));
    items = items.length === 0 ? variantItems : mergeOcrItems(items, variantItems);
  }

  // 同一视觉行里被拆开的相邻词合并（如「23」+「日」→「23日」）：类目名与日期常被拆成两三个词
  const sorted = [...items].sort(
    (a, b) => a.bbox.y + a.bbox.height / 2 - (b.bbox.y + b.bbox.height / 2) || a.bbox.x - b.bbox.x,
  );
  const merged: OcrItem[] = [];
  for (const item of sorted) {
    const last = merged[merged.length - 1];
    if (last) {
      const h = Math.min(last.bbox.height, item.bbox.height);
      const gap = item.bbox.x - (last.bbox.x + last.bbox.width);
      const dy = Math.abs(
        last.bbox.y + last.bbox.height / 2 - (item.bbox.y + item.bbox.height / 2),
      );
      if (gap <= Math.max(8, h * 0.7) && gap >= -h * 0.4 && dy <= h * 0.5) {
        const x0 = Math.min(last.bbox.x, item.bbox.x);
        const y0 = Math.min(last.bbox.y, item.bbox.y);
        const x1 = Math.max(last.bbox.x + last.bbox.width, item.bbox.x + item.bbox.width);
        const y1 = Math.max(last.bbox.y + last.bbox.height, item.bbox.y + item.bbox.height);
        last.text = `${last.text}${item.text}`;
        last.bbox = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
        last.confidence = Math.min(last.confidence, item.confidence);
        continue;
      }
    }
    merged.push({ ...item, bbox: { ...item.bbox } });
  }

  // 坐标反旋折回原图：中心点回到原来的类目行，宽度用四角反旋后的水平跨度，高度取字形高度
  const mapped: OcrItem[] = [];
  for (const item of merged) {
    const x0 = item.bbox.x;
    const y0 = item.bbox.y;
    const x1 = item.bbox.x + item.bbox.width;
    const y1 = item.bbox.y + item.bbox.height;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const dx = cx - rw / 2;
    const dy = cy - rh / 2;
    const u = cw / 2 + dx * cos + dy * sin;
    const v = ch / 2 - dx * sin + dy * cos;
    const gx = rx0 + u;
    const gy = ry0 + v;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const [px, py] of [
      [x0, y0],
      [x1, y0],
      [x0, y1],
      [x1, y1],
    ] as const) {
      const ddx = px - rw / 2;
      const ddy = py - rh / 2;
      const uu = cw / 2 + ddx * cos + ddy * sin;
      minX = Math.min(minX, rx0 + uu);
      maxX = Math.max(maxX, rx0 + uu);
    }
    const width = Math.max(4, maxX - minX);
    const height = Math.max(4, Math.min(item.bbox.height * 1.5 + 4, rh));
    mapped.push({
      text: item.text,
      confidence: item.confidence,
      bbox: {
        x: Math.max(0, Math.min(img.width, gx - width / 2)),
        y: Math.max(0, Math.min(img.height, gy - height / 2)),
        width,
        height,
      },
    });
  }
  return mapped;
}

/**
 * 灰度对比度拉伸（就地）：把低对比手写/翻拍照片的亮度分布按 2%–90% 分位拉伸到 0–255。
 * 只处理灰度（OCR 不需要彩色），背景接近纯白、笔迹更黑，供后续二值化/识别使用。
 */
export function stretchContrastInPlace(data: Uint8ClampedArray): void {
  const n = Math.floor(data.length / 4);
  if (n <= 0) return;
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 16) continue;
    const lum = Math.round(0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!);
    hist[lum] = (hist[lum] ?? 0) + 1;
  }
  const total = hist.reduce((s, v) => s + v, 0);
  if (total <= 0) return;
  const percentile = (q: number): number => {
    const target = Math.max(1, Math.floor(total * q));
    let acc = 0;
    for (let t = 0; t < 256; t += 1) {
      acc += hist[t] ?? 0;
      if (acc >= target) return t;
    }
    return 255;
  };
  const lo = percentile(0.02);
  const hi = percentile(0.9);
  if (hi - lo < 16) return;
  const span = hi - lo;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 16) continue;
    const lum = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
    const v = Math.max(0, Math.min(255, ((lum - lo) / span) * 255));
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
  }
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
  const results = await recognizeCropCandidates(img, bbox, options);
  return results[0] ?? null;
}

/**
 * 局部复核候选：对同一裁剪区域试多个放大倍数与增强方式，返回所有能解析出数值的读数
 * （按置信度降序）。调用方（pipeline）按「与几何一致优先」挑选，避免单次 OCR 偶发误读。
 * 增强组合：低清 → 漂白 + Otsu 二值化 + 数字白名单；重模糊（sharpness < 2）→ 强反锐化 +
 * 数字白名单（二值化会把笔画糊成黑块），另试低阈值二值化分离粘连笔画。
 */
export async function recognizeCropCandidates(
  img: ImageBitmap,
  bbox: OcrBox,
  options: OcrOptions = {},
): Promise<CropOcrResult[]> {
  const padX = Math.max(4, Math.ceil(bbox.height * 0.35));
  const padY = Math.max(3, Math.ceil(bbox.height * 0.25));
  const x0 = Math.max(0, Math.floor(bbox.x - padX));
  const y0 = Math.max(0, Math.floor(bbox.y - padY));
  const x1 = Math.min(img.width, Math.ceil(bbox.x + bbox.width + padX));
  const y1 = Math.min(img.height, Math.ceil(bbox.y + bbox.height + padY));
  const cw = x1 - x0;
  const ch = y1 - y0;
  if (cw < 4 || ch < 4) return [];
  const sharp = measureSharpness(img);
  // 重模糊（sharpness < 2，blur 退化）在放大图上二值化会把相邻笔画糊成一团黑块（25 → blob）
  const heavyBlur = sharp < 2;

  const h = Math.max(1, bbox.height);
  const scales = new Set<number>([
    Math.max(4, Math.min(10, Math.round(64 / h))),
    Math.max(6, Math.min(14, Math.round(84 / h))),
  ]);
  // 小倍率补一档：低清图小数字放大 3–4 倍刚好落在 Tesseract 最稳的字号区间（6–8 倍常把「20」读成「2」）
  // 重模糊图放大太大会把笔画边界放得更虚，也保留小倍率
  scales.add(Math.max(2, Math.min(5, Math.round(36 / h))));

  const worker = await getWorker(options);
  const drawCrop = (scale: number, unsharp = true): OffscreenCanvas | HTMLCanvasElement => {
    const { canvas, ctx } = makeCanvas(cw * scale, ch * scale);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cw * scale, ch * scale);
    ctx.drawImage(img, x0, y0, cw, ch, 0, 0, cw * scale, ch * scale);
    if (unsharp && sharp < 5.5) {
      // 重模糊需要更强的边缘恢复：3×3 反锐化叠 3 遍近似更大半径
      const passes = heavyBlur ? 3 : 1;
      for (let pass = 0; pass < passes; pass += 1) {
        unsharpCanvas(ctx, cw * scale, ch * scale, heavyBlur ? 1.1 : 0.55);
      }
    }
    return canvas;
  };

  const results: CropOcrResult[] = [];
  const seen = new Set<string>();
  const add = (candidate: CropOcrResult | null): void => {
    if (!candidate || candidate.value === null) return;
    const key = `${candidate.text}|${candidate.value}`;
    if (seen.has(key)) {
      const prev = results.find((r) => `${r.text}|${r.value}` === key);
      if (prev && candidate.confidence > prev.confidence) prev.confidence = candidate.confidence;
      return;
    }
    seen.add(key);
    results.push(candidate);
  };

  for (const scale of scales) {
    const numeric = await recognizeVariant(worker, drawCrop(scale), {
      binarize: !heavyBlur,
      whitelist: true,
    });
    add(numeric);
    // 单字模式与默认分段互补：低清图上「20」常被默认分段读成「2」，单字模式能读回「20」。
    // 小倍率单字模式不反锐化：锐化会把低清字边缘的细弧放大成毛刺，LSTM 反而只认出一位
    add(
      await recognizeVariant(worker, drawCrop(scale, scale >= 5), {
        binarize: !heavyBlur,
        whitelist: true,
        psm: "single",
      }),
    );
    if (!numeric || numeric.value === null) {
      // 默认分段与单字模式都没读出数值时，再试不二值化的灰度原样
      add(await recognizeVariant(worker, drawCrop(scale), { binarize: false, whitelist: false }));
    }
    if (heavyBlur) {
      // 重模糊下 Otsu 阈值偏高会把两字糊成黑块；固定阈 165/180 可保笔画又分开粘连（25 → 25）
      for (const threshold of [165, 180]) {
        add(
          await recognizeVariant(worker, drawCrop(scale), {
            binarize: true,
            whitelist: true,
            threshold,
          }),
        );
      }
    }
  }
  if (results.length === 0) {
    // 常规裁剪复核一个数值都没读出时，再试低对比度手写/翻拍增强：灰度对比度拉伸 + 拉伸后二值化。
    // 只在常规路径无结果时兜底，不影响已有读数（真实错标在常规路径就能读出原错值，不会被替换）。
    for (const scale of scales) {
      for (const binarize of [false, true]) {
        const { canvas, ctx } = makeCanvas(cw * scale, ch * scale);
        ctx.imageSmoothingEnabled = true;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, cw * scale, ch * scale);
        ctx.drawImage(img, x0, y0, cw, ch, 0, 0, cw * scale, ch * scale);
        const image = ctx.getImageData(0, 0, cw * scale, ch * scale);
        stretchContrastInPlace(image.data);
        if (binarize) binarizeCanvasInPlace(image.data);
        ctx.putImageData(image, 0, 0);
        add(await recognizeVariant(worker, canvas, { binarize: false, whitelist: true }));
      }
    }
  }
  results.sort((a, b) => b.confidence - a.confidence);
  return results;
}

/**
 * 深色背景上的亮色数据标签（海报/信息图白字）：Tesseract 习惯黑字白底，直接识别白字深底
 * 容易漏读或读错。先确认裁剪区背景偏暗（亮度中位数 < 120），再按多个亮度阈值把亮像素
 * 反相成黑字白底（lum > thr → 黑，否则白），数字白名单识别并跨阈值投票，返回按票数/置信度
 * 排序的候选。浅色背景直接返回空（不增加常规图表开销）。
 */
export async function recognizeBrightLabelCandidates(
  img: ImageBitmap,
  bbox: OcrBox,
  options: OcrOptions = {},
): Promise<CropOcrResult[]> {
  // 调用方已按柱顶 ROI 留过边，这里只留 2px 防字形贴边，避免扩进相邻柱的标签
  const padX = 2;
  const padY = 2;
  const x0 = Math.max(0, Math.floor(bbox.x - padX));
  const y0 = Math.max(0, Math.floor(bbox.y - padY));
  const x1 = Math.min(img.width, Math.ceil(bbox.x + bbox.width + padX));
  const y1 = Math.min(img.height, Math.ceil(bbox.y + bbox.height + padY));
  const cw = x1 - x0;
  const ch = y1 - y0;
  if (cw < 4 || ch < 4) return [];
  const probe = makeCanvas(cw, ch);
  probe.ctx.imageSmoothingEnabled = false;
  probe.ctx.drawImage(img, x0, y0, cw, ch, 0, 0, cw, ch);
  const probeData = probe.ctx.getImageData(0, 0, cw, ch).data;
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < cw * ch; i += 1) {
    const o = i * 4;
    const lum = Math.round(
      0.299 * probeData[o]! + 0.587 * probeData[o + 1]! + 0.114 * probeData[o + 2]!,
    );
    hist[lum] = (hist[lum] ?? 0) + 1;
  }
  let acc = 0;
  let median = 255;
  const half = (cw * ch) / 2;
  for (let t = 0; t < 256; t += 1) {
    acc += hist[t] ?? 0;
    if (acc >= half) {
      median = t;
      break;
    }
  }
  if (median >= 120) return [];
  const h = Math.max(1, bbox.height);
  const scale = Math.max(4, Math.min(12, Math.round(240 / h)));
  const worker = await getWorker(options);
  const thresholds = [110, 130, 170, 190, 210];
  const votes = new Map<string, { text: string; value: number; count: number; conf: number }>();
  for (const threshold of thresholds) {
    const { canvas, ctx } = makeCanvas(cw * scale, ch * scale);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cw * scale, ch * scale);
    ctx.drawImage(img, x0, y0, cw, ch, 0, 0, cw * scale, ch * scale);
    const image = ctx.getImageData(0, 0, cw * scale, ch * scale);
    const d = image.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
      const v = lum > threshold ? 0 : 255;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
    ctx.putImageData(image, 0, 0);
    let result: Tesseract.RecognizeResult;
    try {
      result = await worker.recognize(
        canvas as unknown as Tesseract.ImageLike,
        {
          tessedit_char_whitelist: "0123456789.,%-",
        } as unknown as Partial<Tesseract.RecognizeOptions>,
        { blocks: false, text: true },
      );
    } catch {
      continue;
    }
    const text = (result.data.text ?? "").trim().replace(/\s+/g, "");
    if (!text) continue;
    const value = parseNumberText(text);
    if (value === null) continue;
    const conf = Math.max(0, Math.min(1, (result.data.confidence ?? 0) / 100));
    const key = String(Math.round(value * 1e6) / 1e6);
    const prev = votes.get(key);
    if (prev) {
      prev.count += 1;
      if (conf > prev.conf) {
        prev.conf = conf;
        prev.text = text;
      }
    } else {
      votes.set(key, { text, value, count: 1, conf });
    }
  }
  const results: CropOcrResult[] = [...votes.values()]
    .sort((a, b) => b.count - a.count || b.conf - a.conf)
    .map((v) => ({
      text: v.text,
      value: v.value,
      confidence: Math.min(0.98, v.conf + Math.min(0.12, (v.count - 1) * 0.03)),
    }));
  return results;
}

/** 把一个裁剪画布按 variant 方式识别；binarize=true 时漂白 + 二值化（默认 Otsu）并启用数字白名单。 */
async function recognizeVariant(
  worker: Tesseract.Worker,
  canvas: OffscreenCanvas | HTMLCanvasElement,
  variant: {
    binarize: boolean;
    whitelist: boolean;
    threshold?: number;
    psm?: "single" | "line";
  },
): Promise<CropOcrResult | null> {
  if (variant.binarize) {
    const ctx = canvas.getContext("2d") as
      CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (ctx) {
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const original = new Uint8ClampedArray(image.data);
      const changed = bleachSaturatedPixels(image.data);
      if (changed) {
        // 彩色数据标签（如橙色折线上的橙字）会被漂白成白底：漂白后若几乎不剩深色墨迹，
        // 说明漂掉的是文字本身，退回未漂白像素再做二值化（白底彩字仍会二值成黑字）。
        let dark = 0;
        for (let i = 0; i + 3 < image.data.length; i += 4) {
          if (image.data[i + 3]! < 16) continue;
          const lum =
            0.299 * image.data[i]! + 0.587 * image.data[i + 1]! + 0.114 * image.data[i + 2]!;
          if (lum < 160) dark += 1;
        }
        if (dark < Math.max(12, Math.floor((image.data.length / 4) * 0.002))) {
          image.data.set(original);
        }
      }
      binarizeCanvasInPlace(image.data, variant.threshold);
      ctx.putImageData(image, 0, 0);
    }
  }
  // 通过 recognize 的 options 传参数：tesseract.js 内部会 SaveParameters 并在结束后自动还原，
  // 不会污染后续整页 OCR 的分段模式/白名单。
  // 用默认分段模式 + 数字白名单：实测 SINGLE_WORD 在小裁剪图上反而常吐空串
  const params: Partial<Tesseract.WorkerParams> = variant.whitelist
    ? {
        tessedit_char_whitelist: "0123456789.,%-+()",
        ...(variant.psm === "single"
          ? { tessedit_pageseg_mode: Tesseract.PSM.SINGLE_WORD }
          : variant.psm === "line"
            ? { tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE }
            : {}),
      }
    : {};
  const result = await worker.recognize(
    canvas as unknown as Tesseract.ImageLike,
    params as unknown as Partial<Tesseract.RecognizeOptions>,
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

export interface TextCropResult {
  text: string;
  confidence: number;
}

/**
 * 文字类局部复核（如饼图图例名称）：对裁剪区域试多个放大倍数与灰度/二值化增强，
 * 返回所有非空读数（按置信度降序）。用于纠正如「生产」被整页 OCR 读成 wt 的偶发误读。
 */
export async function recognizeTextCropCandidates(
  img: ImageBitmap,
  bbox: OcrBox,
  options: OcrOptions = {},
): Promise<TextCropResult[]> {
  const padX = Math.max(5, Math.ceil(bbox.height * 0.45));
  const padY = Math.max(3, Math.ceil(bbox.height * 0.3));
  const x0 = Math.max(0, Math.floor(bbox.x - padX));
  const y0 = Math.max(0, Math.floor(bbox.y - padY));
  const x1 = Math.min(img.width, Math.ceil(bbox.x + bbox.width + padX));
  const y1 = Math.min(img.height, Math.ceil(bbox.y + bbox.height + padY));
  const cw = x1 - x0;
  const ch = y1 - y0;
  if (cw < 6 || ch < 6) return [];
  const h = Math.max(1, bbox.height);
  const sharp = measureSharpness(img);
  const heavyBlur = sharp < 2;
  const scales = new Set<number>([
    Math.max(3, Math.min(10, Math.round(60 / h))),
    Math.max(4, Math.min(12, Math.round(96 / h))),
  ]);
  const worker = await getWorker(options);
  const draw = (scale: number, threshold?: number): OffscreenCanvas | HTMLCanvasElement => {
    const { canvas, ctx } = makeCanvas(cw * scale, ch * scale);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cw * scale, ch * scale);
    ctx.drawImage(img, x0, y0, cw, ch, 0, 0, cw * scale, ch * scale);
    if (sharp < 5.5) {
      const passes = heavyBlur ? 2 : 1;
      for (let pass = 0; pass < passes; pass += 1) {
        unsharpCanvas(ctx, cw * scale, ch * scale, heavyBlur ? 1.0 : 0.5);
      }
    }
    if (threshold !== undefined) {
      const image = ctx.getImageData(0, 0, cw * scale, ch * scale);
      bleachSaturatedPixels(image.data);
      binarizeCanvasInPlace(image.data, threshold);
      ctx.putImageData(image, 0, 0);
    }
    return canvas;
  };
  const results: TextCropResult[] = [];
  const seen = new Set<string>();
  const add = (text: string, confidence: number): void => {
    const t = text.trim().replace(/\s+/g, "");
    if (!t || /^[\p{P}\p{S}]+$/u.test(t)) return;
    if (seen.has(t)) {
      const prev = results.find((r) => r.text === t);
      if (prev && confidence > prev.confidence) prev.confidence = confidence;
      return;
    }
    seen.add(t);
    results.push({ text: t, confidence: Math.max(0, Math.min(1, confidence)) });
  };
  for (const scale of scales) {
    const plain = await worker.recognize(
      draw(scale) as unknown as Tesseract.ImageLike,
      {},
      { blocks: false, text: true },
    );
    add(plain.data.text ?? "", (plain.data.confidence ?? 0) / 100);
    if (sharp < 5.5) {
      const binarized = await worker.recognize(
        draw(scale, heavyBlur ? 170 : 175) as unknown as Tesseract.ImageLike,
        {},
        { blocks: false, text: true },
      );
      add(binarized.data.text ?? "", (binarized.data.confidence ?? 0) / 100);
    }
  }
  results.sort((a, b) => b.confidence - a.confidence);
  return results;
}

/** Otsu 阈值二值化（就地）：低清/模糊下的灰边文字转成纯黑纯白，喂给 LSTM 更稳。 */
export function binarizeCanvasInPlace(data: Uint8ClampedArray, fixedThreshold?: number): void {
  const n = Math.floor(data.length / 4);
  if (n <= 0) return;
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!);
    hist[lum] = (hist[lum] ?? 0) + 1;
  }
  let sum = 0;
  for (let t = 0; t < 256; t += 1) sum += t * (hist[t] ?? 0);
  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = fixedThreshold ?? 128;
  if (fixedThreshold === undefined) {
    for (let t = 0; t < 256; t += 1) {
      wB += hist[t] ?? 0;
      if (wB === 0) continue;
      const wF = n - wB;
      if (wF === 0) break;
      sumB += t * (hist[t] ?? 0);
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const varBetween = wB * wF * (mB - mF) * (mB - mF);
      if (varBetween > maxVar) {
        maxVar = varBetween;
        threshold = t;
      }
    }
  }
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
    const v = lum > threshold ? 255 : 0;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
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
