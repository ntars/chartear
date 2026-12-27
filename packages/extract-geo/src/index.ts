import type { ChartType } from "@chartear/ir";

export interface PixelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GeoBar {
  x0: number;
  x1: number;
  yTop: number;
  yBottom: number;
}

export interface GeoPoint {
  x: number;
  y: number;
}

export interface GeoTickPixel {
  axis: "x" | "y";
  /** 归一化 0..1（左上原点）。 */
  pixel: number;
}

/** A 路输出（手册 §11.4 / §13.1）。bars / points / plotBox 使用图像像素坐标。 */
export interface GeoResult {
  chartType: ChartType;
  imageWidth: number;
  imageHeight: number;
  plotBox: PixelBox | null;
  bars: GeoBar[];
  points: GeoPoint[];
  slices: { startAngle: number; endAngle: number }[];
  axisPixels: GeoTickPixel[];
}

interface Component {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  area: number;
}

function components(mask: Uint8Array, width: number, height: number): Component[] {
  const labels = new Int32Array(width * height).fill(-1);
  const comps: Component[] = [];
  const stack = new Int32Array(width * height);
  for (let start = 0; start < width * height; start += 1) {
    if (labels[start] !== -1 || !mask[start]) continue;
    const id = comps.length;
    let sp = 0;
    stack[sp++] = start;
    labels[start] = id;
    let x0 = width;
    let y0 = height;
    let x1 = -1;
    let y1 = -1;
    let area = 0;
    while (sp > 0) {
      const idx = stack[--sp]!;
      const x = idx % width;
      const y = (idx - x) / width;
      area += 1;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && labels[idx - 1] === -1 && mask[idx - 1]) {
        labels[idx - 1] = id;
        stack[sp++] = idx - 1;
      }
      if (x < width - 1 && labels[idx + 1] === -1 && mask[idx + 1]) {
        labels[idx + 1] = id;
        stack[sp++] = idx + 1;
      }
      if (y > 0 && labels[idx - width] === -1 && mask[idx - width]) {
        labels[idx - width] = id;
        stack[sp++] = idx - width;
      }
      if (y < height - 1 && labels[idx + width] === -1 && mask[idx + width]) {
        labels[idx + width] = id;
        stack[sp++] = idx + width;
      }
    }
    comps.push({ x0, y0, x1, y1, area });
  }
  return comps;
}

function pickBars(comps: Component[], width: number, height: number): GeoBar[] {
  // 实心块：填充率高、宽高达到最小柱尺寸、不贴边
  const solids = comps.filter((c) => {
    const cw = c.x1 - c.x0 + 1;
    const ch = c.y1 - c.y0 + 1;
    if (cw < 10 || ch < 15 || c.area < 150) return false;
    if (c.area / (cw * ch) < 0.72) return false;
    if (c.x0 <= 0 || c.y0 <= 0 || c.x1 >= width - 1 || c.y1 >= height - 1) return false;
    return ch >= cw * 0.5;
  });
  if (solids.length < 2) return [];

  // 按底边分组（容差 5px），取成员最多的一组为同一系列柱
  const sorted = [...solids].sort((a, b) => a.y1 - b.y1);
  const clusters: Component[][] = [];
  for (const c of sorted) {
    const last = clusters[clusters.length - 1];
    if (last) {
      const mean = last.reduce((s, m) => s + m.y1, 0) / last.length;
      if (Math.abs(c.y1 - mean) <= 5) {
        last.push(c);
        continue;
      }
    }
    clusters.push([c]);
  }
  const best = clusters.sort((a, b) => b.length - a.length)[0] ?? [];
  if (best.length < 2) return [];
  return best
    .map((c) => ({ x0: c.x0, x1: c.x1 + 1, yTop: c.y0, yBottom: c.y1 + 1 }))
    .sort((a, b) => a.x0 - b.x0);
}

/**
 * 纯像素分析：在 RGBA 缓冲上找彩色实心竖矩形（柱）。
 * 先按饱和度（chroma ≥ 40）分割，避免柱与灰网格/坐标轴粘连；无彩色结果时退回深色分割。
 * 只回传同底线且数量 ≥2 的一组柱；坐标为图像像素。
 */
export function analyzePixels(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): GeoResult {
  const empty: GeoResult = {
    chartType: "unknown",
    imageWidth: width,
    imageHeight: height,
    plotBox: null,
    bars: [],
    points: [],
    slices: [],
    axisPixels: [],
  };
  if (width < 2 || height < 2 || data.length < width * height * 4) return empty;

  const satMask = new Uint8Array(width * height);
  const darkMask = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i += 1) {
    const o = i * 4;
    const r = data[o]!;
    const g = data[o + 1]!;
    const b = data[o + 2]!;
    const a = data[o + 3]!;
    if (a < 16) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const chroma = max - min;
    if (chroma >= 40) satMask[i] = 1;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (chroma < 40 && lum < 170) darkMask[i] = 1;
  }

  let bars = pickBars(components(satMask, width, height), width, height);
  if (bars.length < 2) {
    bars = pickBars(components(darkMask, width, height), width, height);
  }
  if (bars.length < 2) return empty;

  const plotX0 = Math.min(...bars.map((b) => b.x0));
  const plotX1 = Math.max(...bars.map((b) => b.x1));
  const plotY0 = Math.min(...bars.map((b) => b.yTop));
  const plotY1 = Math.max(...bars.map((b) => b.yBottom));
  return {
    chartType: "bar",
    imageWidth: width,
    imageHeight: height,
    plotBox: { x: plotX0, y: plotY0, width: plotX1 - plotX0, height: plotY1 - plotY0 },
    bars,
    points: [],
    slices: [],
    axisPixels: [],
  };
}

/** 读取 ImageBitmap 的像素并做几何提取。 */
export async function extractGeometry(img: ImageBitmap): Promise<GeoResult> {
  const { width, height } = img;
  let data: Uint8ClampedArray;
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建 OffscreenCanvas 2D 上下文");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0);
    data = ctx.getImageData(0, 0, width, height).data;
  } else {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0);
    data = ctx.getImageData(0, 0, width, height).data;
  }
  return analyzePixels(data, width, height);
}
