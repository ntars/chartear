import type { AxisIR, ChartIR, PointIR, Tick } from "./schema";
import { CHART_IR_VERSION, CONFIDENCE_MAX } from "./schema";

export interface FuseBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FuseBar {
  x0: number;
  x1: number;
  yTop: number;
  yBottom: number;
}

export interface FuseGeo {
  imageWidth: number;
  imageHeight: number;
  bars: FuseBar[];
  plotBox: FuseBox | null;
}

export interface FuseOcrItem {
  text: string;
  /** 已由 B 路解析出的数值；不能解析为 null。 */
  value: number | null;
  bbox: FuseBox;
  confidence: number;
}

export interface FuseBarInput {
  id?: string;
  imageHash: string;
  geo: FuseGeo;
  ocr: FuseOcrItem[];
}

const MIN_OCR_CONF = 0.3;

export interface Regression {
  slope: number;
  intercept: number;
  r2: number;
  log: boolean;
}

function fitLine(points: { x: number; y: number }[]): {
  slope: number;
  intercept: number;
  r2: number;
} {
  const n = points.length;
  const meanX = points.reduce((s, p) => s + p.x, 0) / n;
  const meanY = points.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of points) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return { slope: 0, intercept: meanY, r2: 0 };
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  const r2 = (sxy * sxy) / (sxx * syy);
  return { slope, intercept, r2 };
}

/** 刻度拟合：value（或 log10 value）随像素 y 线性变化。 */
export function fitAxis(tickPairs: { pixel: number; value: number }[]): Regression | null {
  if (tickPairs.length < 2) return null;
  const linear = fitLine(tickPairs.map((t) => ({ x: t.pixel, y: t.value })));
  const positive = tickPairs.every((t) => t.value > 0);
  if (!positive) return { ...linear, log: false };
  const log = fitLine(tickPairs.map((t) => ({ x: t.pixel, y: Math.log10(t.value) })));
  if (log.r2 - linear.r2 > 0.05) return { ...log, log: true };
  return { ...linear, log: false };
}

export function applyCalibration(reg: Regression, pixel: number): number {
  const raw = reg.slope * pixel + reg.intercept;
  return reg.log ? 10 ** raw : raw;
}

function roundToStep(value: number, step: number): number {
  const decimals = step >= 10 ? 0 : step >= 1 ? 1 : 2;
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
    : (sorted[mid] ?? 0);
}

function isYearLabel(text: string): number | null {
  const m = /^((?:19|20)\d{2})$/.exec(text.trim());
  return m ? Number(m[1]) : null;
}

interface Calibration {
  reg: Regression;
  ticks: Tick[];
  step: number;
}

/** 从 y 刻度文字拟合标定（像素为图像像素 y，输出 tick pixel 归一化）。 */
function calibrateY(tickItems: FuseOcrItem[], imageHeight: number): Calibration | null {
  // 刻度标签右对齐：按右边缘聚类，取成员最多的一列，剔除轴标题等离群文字
  const clusters = new Map<number, FuseOcrItem[]>();
  for (const item of tickItems) {
    const key = Math.round((item.bbox.x + item.bbox.width) / 12);
    const list = clusters.get(key) ?? [];
    list.push(item);
    clusters.set(key, list);
  }
  const bestCluster = [...clusters.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  if (bestCluster.length < 2) return null;
  tickItems = bestCluster;

  const seen = new Map<string, FuseOcrItem>();
  for (const item of tickItems) {
    if (item.value === null) continue;
    const key = `${item.value}`;
    const prev = seen.get(key);
    if (!prev || item.confidence > prev.confidence) seen.set(key, item);
  }
  const unique = [...seen.values()].sort((a, b) => (a.value as number) - (b.value as number));
  if (unique.length < 2) return null;

  const pairs = unique.map((item) => ({
    pixel: item.bbox.y + item.bbox.height / 2,
    value: item.value as number,
  }));
  let reg = fitAxis(pairs);
  if (!reg) return null;
  if (pairs.length > 2) {
    const values = pairs.map((p) => p.value);
    const span = Math.max(...values) - Math.min(...values) || 1;
    const kept = pairs.filter(
      (p) => Math.abs(applyCalibration(reg as Regression, p.pixel) - p.value) <= span * 0.15,
    );
    if (kept.length >= 2 && kept.length < pairs.length) {
      const refit = fitAxis(kept);
      if (refit) reg = refit;
    }
  }
  const steps = unique
    .slice(1)
    .map((t, i) => Math.abs((t.value as number) - (unique[i]?.value as number)));
  const ticks: Tick[] = unique.map((item) => ({
    value: item.value as number,
    label: item.text,
    pixel: Math.min(1, Math.max(0, (item.bbox.y + item.bbox.height / 2) / imageHeight)),
  }));
  return { reg, ticks, step: Math.abs(median(steps)) || 1 };
}

/**
 * A+B 融合（手册 §13.4）→ 柱状图 Chart-IR。
 * 约定：bars 使用图像像素坐标；输出 IR 的 pixel 统一归一化到 0..1。
 */
export function fuseBarChart(input: FuseBarInput): ChartIR {
  const { geo, ocr } = input;
  const { imageWidth, imageHeight } = geo;
  if (imageWidth <= 0 || imageHeight <= 0) throw new Error("fuseBarChart: 图像尺寸无效");
  const bars = [...geo.bars].sort((a, b) => a.x0 - b.x0);
  if (bars.length < 2) throw new Error("fuseBarChart: 至少需要 2 根柱");

  const baseline = Math.max(...bars.map((b) => b.yBottom));
  const plotLeft = Math.min(...bars.map((b) => b.x0));
  const topMost = Math.min(...bars.map((b) => b.yTop));

  const usable = ocr.filter((item) => item.confidence >= MIN_OCR_CONF);

  // y 轴刻度：位于柱区左侧、纵向落在绘图区附近的可解析数字
  const tickItems = usable.filter((item) => {
    if (item.value === null) return false;
    const cx = item.bbox.x + item.bbox.width / 2;
    const cy = item.bbox.y + item.bbox.height / 2;
    return cx < plotLeft - 2 && cy > topMost - 60 && cy < baseline + 40;
  });
  const calibrated = calibrateY(tickItems, imageHeight);

  // 数据标签：位于柱区内部、柱顶附近的数字
  const labelItems = usable.filter((item) => {
    if (item.value === null) return false;
    const cx = item.bbox.x + item.bbox.width / 2;
    const cy = item.bbox.y + item.bbox.height / 2;
    return cx > plotLeft && cy < baseline && cy > topMost - 50;
  });

  // 类目标签：柱底下方文字
  const xTexts = usable.filter((item) => {
    const cy = item.bbox.y + item.bbox.height / 2;
    return cy > baseline + 2 && cy < baseline + 60;
  });

  const points: PointIR[] = bars.map((bar, index) => {
    const cx = (bar.x0 + bar.x1) / 2;
    const barW = bar.x1 - bar.x0;
    const flags: string[] = [];

    let catLabel: string | undefined;
    let bestLabelDist = Infinity;
    for (const item of xTexts) {
      const icx = item.bbox.x + item.bbox.width / 2;
      const dist = Math.abs(icx - cx);
      if (dist < bestLabelDist && dist <= barW * 0.9) {
        bestLabelDist = dist;
        catLabel = item.text.replace(/\s+/g, "");
      }
    }

    let label: FuseOcrItem | null = null;
    let bestScore = Infinity;
    for (const item of labelItems) {
      const icx = item.bbox.x + item.bbox.width / 2;
      const icy = item.bbox.y + item.bbox.height / 2;
      if (Math.abs(icx - cx) > barW * 0.9) continue;
      if (icy > bar.yTop + 8 || icy < bar.yTop - 46) continue;
      const score = Math.abs(icx - cx) + Math.abs(icy - (bar.yTop - 10));
      if (score < bestScore) {
        bestScore = score;
        label = item;
      }
    }

    let value: number | null = null;
    let source: PointIR["source"] = "geometry";
    let confidence = 0.5;

    if (calibrated) {
      const geoValue = roundToStep(applyCalibration(calibrated.reg, bar.yTop), calibrated.step);
      value = geoValue;
      source = "geometry";
      confidence = 0.85;
      if (label && label.value !== null) {
        const diff = Math.abs(geoValue - label.value);
        const rel = diff / Math.max(Math.abs(label.value), Math.abs(geoValue), 1e-6);
        if (rel <= 0.02) {
          source = "fused";
          confidence = Math.min(CONFIDENCE_MAX, 0.85 + 0.1);
        } else if (rel <= 0.05) {
          flags.push("label_soft");
          confidence = Math.min(CONFIDENCE_MAX, 0.68);
        } else {
          flags.push("label_mismatch");
          confidence = 0.425;
        }
      }
    } else {
      // 未标定：仅能用标签值，置信度上限 0.45
      flags.push("no_calibration");
      if (label && label.value !== null) {
        value = label.value;
        source = "ocr";
        confidence = Math.min(0.45, 0.8 * label.confidence);
      } else {
        value = null;
        source = "geometry";
        confidence = 0.3;
      }
    }

    const point: PointIR = {
      index,
      value,
      pixel: {
        x: Math.min(1, Math.max(0, cx / imageWidth)),
        y: Math.min(1, Math.max(0, bar.yTop / imageHeight)),
      },
      source,
      confidence,
    };
    if (catLabel) point.label = catLabel;
    if (label) point.valueText = label.text;
    if (flags.length) point.flags = flags;
    return point;
  });

  let yAxis: AxisIR;
  if (calibrated) {
    yAxis = {
      kind: calibrated.reg.log ? "log" : "linear",
      ticks: calibrated.ticks,
      calibrated: true,
      calibSource: "ticks",
    };
  } else {
    yAxis = { kind: "linear", ticks: [], calibrated: false };
  }

  const allYears = points.map((p) => (p.label ? isYearLabel(p.label) : null));
  const isTime = allYears.every((y) => y !== null);
  const xTicks: Tick[] = points.map((p, i) => ({
    value: i,
    label: p.label ?? String(i + 1),
    pixel: p.pixel.x,
  }));
  const xAxis: AxisIR = {
    kind: isTime ? "time" : "category",
    ticks: xTicks,
    calibrated: points.every((p) => Boolean(p.label)),
  };

  return {
    version: CHART_IR_VERSION,
    id: input.id ?? `chart-${input.imageHash.slice(0, 8)}`,
    source: { imageHash: input.imageHash, width: imageWidth, height: imageHeight },
    chartType: "bar",
    typeConfidence: 0.9,
    xAxis,
    yAxis,
    series: [{ id: "s1", kind: "bar", points }],
    verification: {
      status: "pass",
      checks: [],
      conflicts: [],
      overallConfidence: points.reduce((m, p) => Math.min(m, p.confidence), 1),
    },
  };
}
