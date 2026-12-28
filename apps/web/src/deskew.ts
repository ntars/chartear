/**
 * 轻量纠偏：手机翻拍常见的几度倾斜会让水平坐标轴/网格线/文字行整体斜着，
 * 几何提取按像素行列扫描时会把轴读歪。这里用「剪切投影方差」估计小角度倾斜，
 * 只在确实倾斜时旋转回正（清洁图不重采样）。
 */

interface InkPoint {
  x: number;
  y: number;
}

const MAX_ESTIMATE_SIDE = 720;
const MAX_ANGLE_DEG = 6;
const COARSE_STEP_DEG = 0.25;
const FINE_STEP_DEG = 0.05;
const MIN_CORRECT_DEG = 0.3;

/**
 * 对墨迹点集做剪切投影：把 (x, y) 映射到行号 round(y - x·tanθ)，
 * 当 θ 等于图像实际倾斜角时，水平线/文字行最集中，行计数平方和最大。
 * 返回估计的顺时针倾斜角（度，正数表示内容向右下倾斜）。
 */
export function estimateSkewAngle(
  ink: readonly InkPoint[],
  width: number,
  height: number,
  coarseOnly = false,
): number {
  if (ink.length < 30 || width <= 0 || height <= 0) return 0;
  const pad = Math.ceil(width * Math.tan((MAX_ANGLE_DEG * Math.PI) / 180)) + 2;
  const rows = height + pad * 2;
  const hist = new Float64Array(rows);

  const scoreAt = (deg: number): number => {
    hist.fill(0);
    const t = Math.tan((deg * Math.PI) / 180);
    for (const p of ink) {
      const idx = Math.round(p.y - p.x * t) + pad;
      if (idx >= 0 && idx < rows) hist[idx] = (hist[idx] ?? 0) + 1;
    }
    let score = 0;
    for (let i = 0; i < rows; i += 1) {
      const v = hist[i]!;
      if (v > 0) score += v * v;
    }
    return score;
  };

  let bestDeg = 0;
  let bestScore = -1;
  for (let deg = -MAX_ANGLE_DEG; deg <= MAX_ANGLE_DEG + 1e-9; deg += COARSE_STEP_DEG) {
    const score = scoreAt(deg);
    if (score > bestScore) {
      bestScore = score;
      bestDeg = deg;
    }
  }
  if (coarseOnly) return bestDeg;
  const center = bestDeg;
  for (
    let deg = center - COARSE_STEP_DEG;
    deg <= center + COARSE_STEP_DEG + 1e-9;
    deg += FINE_STEP_DEG
  ) {
    const score = scoreAt(deg);
    if (score > bestScore) {
      bestScore = score;
      bestDeg = deg;
    }
  }
  // 文字稀疏时（如只有几行图例）剪切可能把不同列的字斜着对齐，出现微弱假峰；
  // 真正倾斜会让投影集中度大幅提升，要求至少比 0° 高 15% 才认定有倾斜。
  const zeroScore = scoreAt(0);
  if (bestScore < zeroScore * 1.15) return 0;
  return Math.abs(bestDeg) < MIN_CORRECT_DEG ? 0 : bestDeg;
}

function readInk(bitmap: ImageBitmap): { ink: InkPoint[]; width: number; height: number } | null {
  const scale = Math.min(1, MAX_ESTIMATE_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(2, Math.round(bitmap.width * scale));
  const h = Math.max(2, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const ink: InkPoint[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const o = (y * w + x) * 4;
      const r = data[o]!;
      const g = data[o + 1]!;
      const b = data[o + 2]!;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      // 只用中性深色的轴/文字/刻度：彩色柱、折线、饼块是图形内容，圆弧与大面积色块
      // 会把剪切投影的峰值带到非零角度；浅灰网格线（lum≈229）也排除
      if (chroma < 50 && lum < 185) ink.push({ x, y });
    }
  }
  return { ink, width: w, height: h };
}

/**
 * 估计并纠正小角度倾斜。返回纠偏后的新位图；未达到阈值或环境不支持时返回 null。
 * 调用方负责在不再使用时 close() 返回的位图（原始 bitmap 不受影响）。
 */
export async function deskewBitmap(bitmap: ImageBitmap): Promise<ImageBitmap | null> {
  if (typeof document === "undefined") return null;
  const sampled = readInk(bitmap);
  if (!sampled) return null;
  const angle = estimateSkewAngle(sampled.ink, sampled.width, sampled.height);
  if (Math.abs(angle) < MIN_CORRECT_DEG) return null;

  const theta = (angle * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.abs(Math.sin(theta));
  const w = bitmap.width;
  const h = bitmap.height;
  const outW = Math.ceil(w * cos + h * sin);
  const outH = Math.ceil(w * sin + h * cos);
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.translate(outW / 2, outH / 2);
  // 估计角为正 = 顺时针倾斜，纠偏需逆时针转回
  ctx.rotate(-theta);
  ctx.drawImage(bitmap, -w / 2, -h / 2);
  return createImageBitmap(canvas);
}
