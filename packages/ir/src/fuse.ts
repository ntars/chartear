import type { AxisIR, ChartIR, PointIR, TextField, Tick } from "./schema";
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
  /** 堆叠柱各段（自上而下，图像像素）。 */
  segments?: { yTop: number; yBottom: number }[];
}

export interface FuseGeo {
  imageWidth: number;
  imageHeight: number;
  bars: FuseBar[];
  plotBox: FuseBox | null;
  /** 柱身上方紧贴另一段同宽实心块（堆叠柱）：当前只读到最底一段。 */
  stacked?: boolean;
  /** 横向条形图（条从左侧基线向右或从右侧基线向左伸出）。 */
  horizontal?: boolean;
}

export interface FuseOcrItem {
  text: string;
  /** 已由 B 路解析出的数值；不能解析为 null。 */
  value: number | null;
  bbox: FuseBox;
  confidence: number;
  /** 横轴类目定向复核补入的条目（已完成词级合并，不再参与跨类目数字碎片合并）。 */
  axisLabel?: boolean;
}

export interface FuseBarInput {
  id?: string;
  imageHash: string;
  geo: FuseGeo;
  ocr: FuseOcrItem[];
}

export interface FusePieSliceGeo {
  startAngle: number;
  endAngle: number;
}

export interface FusePieGeo {
  imageWidth: number;
  imageHeight: number;
  cx: number;
  cy: number;
  radius: number;
  slices: FusePieSliceGeo[];
}

export interface FusePieInput {
  id?: string;
  imageHash: string;
  geo: FusePieGeo;
  ocr: FuseOcrItem[];
}

export interface FuseLinePointGeo {
  x: number;
  y: number;
}

export interface FuseLineGeo {
  imageWidth: number;
  imageHeight: number;
  plotBox: FuseBox | null;
  points: FuseLinePointGeo[];
  /** 逐列中心线（几何层给出时用于按横轴类目重采样）。 */
  trace?: FuseLinePointGeo[];
  /** 多系列拆分结果（几何层按颜色/灰度拆出至少 2 条折线时给出）。 */
  series?: { points: FuseLinePointGeo[]; trace?: FuseLinePointGeo[] }[];
  /** 横轴刻度像素 x 位置（定向复核检出的等距刻度，用于按类目位置重采样）。 */
  xTicks?: number[];
}

export interface FuseLineInput {
  id?: string;
  imageHash: string;
  geo: FuseLineGeo;
  ocr: FuseOcrItem[];
}

const MIN_OCR_CONF = 0.3;

const CJK_RE = /[\u3400-\u9fff]/;

function joinOcrText(items: FuseOcrItem[]): string {
  const parts = [...items]
    .sort((a, b) => a.bbox.x - b.bbox.x)
    .map((i) => i.text.trim())
    .filter(Boolean);
  let out = "";
  for (const part of parts) {
    if (!out) {
      out = part;
      continue;
    }
    const needsSpace = !CJK_RE.test(out[out.length - 1] ?? "") && !CJK_RE.test(part[0] ?? "");
    out += (needsSpace ? " " : "") + part;
  }
  return out;
}

/** OCR 常把 ℃ 读成 (C)、(°C)；统一成规范单位写法。 */
function normalizeUnit(raw: string): string {
  const u = raw.trim();
  if (/^(?:°C|C|℃)$/.test(u)) return "℃";
  if (/^(?:°F|F|℉)$/.test(u)) return "℉";
  if (u === "％") return "%";
  return u;
}

/** 从图上方找最大字号的一行作为标题，并尝试从括号里取单位（如「（亿元）」）。 */
export function extractTitle(
  usable: FuseOcrItem[],
  topLimit: number,
  imageWidth: number,
  minX = 0,
): { title?: TextField; unit?: string } {
  const leftBound = Math.max(imageWidth * 0.1, minX);
  const above = usable.filter((item) => {
    const cx = item.bbox.x + item.bbox.width / 2;
    const cy = item.bbox.y + item.bbox.height / 2;
    return cy < topLimit && cx > leftBound && cx < imageWidth * 0.9;
  });
  if (above.length === 0) return {};

  // 按纵向中心把 OCR 片段聚成行：CJK 字形框高度起伏大（「元」比「年」高），不能按框高挑行，
  // 否则标题会被切成只剩一两个高框片段。取最宽的一行作为标题。
  const sorted = [...above].sort(
    (a, b) => a.bbox.y + a.bbox.height / 2 - (b.bbox.y + b.bbox.height / 2),
  );
  const tallest = above.reduce((a, b) => (b.bbox.height > a.bbox.height ? b : a));
  const tol = Math.max(6, Math.min(12, tallest.bbox.height * 0.45));
  const rows: FuseOcrItem[][] = [];
  let rowSum = 0;
  for (const item of sorted) {
    const cy = item.bbox.y + item.bbox.height / 2;
    const row = rows[rows.length - 1];
    if (row) {
      if (Math.abs(cy - rowSum / row.length) <= tol) {
        row.push(item);
        rowSum += cy;
        continue;
      }
    }
    rows.push([item]);
    rowSum = cy;
  }
  let line = rows[0]!;
  let bestScore = -1;
  for (const row of rows) {
    const score = row.reduce((s, i) => s + i.bbox.width, 0);
    if (score > bestScore) {
      bestScore = score;
      line = row;
    }
  }
  line = [...line].sort((a, b) => a.bbox.x - b.bbox.x);
  let text = joinOcrText(line);
  if (!text) return {};
  const confidence = Math.min(
    0.99,
    line.reduce((s, i) => s + i.confidence, 0) / Math.max(1, line.length),
  );
  const unitMatch = /[（(]([^（）()]{1,10})[）)]\s*$/.exec(text);
  const unit = unitMatch?.[1] ? normalizeUnit(unitMatch[1]) : undefined;
  // OCR 把 ℃ 读成 (C) 时，标题里的单位括号也一并规范
  if (unit === "℃") {
    text = text.replace(/[（(]\s*°?C\s*[）)]\s*$/, (m) =>
      m.trimStart().startsWith("（") ? "（℃）" : "(℃)",
    );
  }
  const title: TextField = { text, source: "ocr", confidence };
  return unit ? { title, unit } : { title };
}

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

/**
 * 标定可信度校验：用刻度标定去量数据点时，若有点的外推值超出刻度值范围半个跨度以上，
 * 说明刻度列读残/读错（例如只读到 9/12/15/27 却去量顶部接近 40 的点），标定不可信，宁可不标定。
 * 正常柱顶略高于最高刻度（< 半个刻度跨度）仍通过。
 */
function calibrationPlausible(cal: Calibration, pixels: number[]): boolean {
  if (pixels.length === 0) return true;
  const values = cal.ticks.map((t) => t.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const log = cal.reg.log;
  const loT = log ? Math.log10(Math.max(lo, 1e-12)) : lo;
  const hiT = log ? Math.log10(Math.max(hi, 1e-12)) : hi;
  const span = hiT - loT;
  if (!(span > 0)) return false;
  for (const px of pixels) {
    const v = applyCalibration(cal.reg, px);
    if (!Number.isFinite(v)) return false;
    if (log && v <= 0) return false;
    const t = log ? Math.log10(v) : v;
    // 下侧允许多外推一个刻度跨度：真实图里最低刻度常标在 0 之上（如只标到 2，基线在 0），
    // 数据点落在最低刻度下方半跨到一跨之间属正常；上侧仍只容半跨。
    const lowPad = log ? span * 0.5 : span;
    if (t > hiT + span * 0.5 || t < loT - lowPad) return false;
  }
  return true;
}

/** 标签文字的末位精度单位："15" → 1，"24.6" → 0.1；用于吸收几何 ±1 像素量化误差。 */
function labelPrecisionUnit(text: string): number {
  const compact = text.replace(/,/g, "");
  const m = /-?\d+(?:\.(\d+))?/.exec(compact);
  if (!m) return 1;
  const decimals = m[1]?.length ?? 0;
  return 10 ** -decimals;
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
  return calibrateAxis(tickItems, "y", imageHeight);
}

/** 从 x 刻度文字拟合标定（横向条形图：像素为图像像素 x，输出 tick pixel 按图宽归一化）。 */
function calibrateX(tickItems: FuseOcrItem[], imageWidth: number): Calibration | null {
  return calibrateAxis(tickItems, "x", imageWidth);
}

function calibrateAxis(
  tickItems: FuseOcrItem[],
  axis: "x" | "y",
  imageSize: number,
): Calibration | null {
  // 刻度标签成列/成行对齐：y 轴按右边缘聚类（取成员最多的一列），x 轴按纵向中心聚成一行；
  // 剔除轴标题等离群文字。聚类用「排序后相邻间距 > 容差才断开」而不是固定桶：
  // 刻度右对齐，但 OCR 框宽度略有出入时右边缘可差 2–4px，小图上固定 12px 桶会把同一列劈成两桶。
  const keyOf = (item: FuseOcrItem): number =>
    axis === "y" ? item.bbox.x + item.bbox.width : item.bbox.y + item.bbox.height / 2;
  const gapTol = axis === "y" ? 10 : 8;
  const sortedItems = [...tickItems].sort((a, b) => keyOf(a) - keyOf(b));
  const clusters: FuseOcrItem[][] = [];
  let current: FuseOcrItem[] = [];
  for (const item of sortedItems) {
    const prev = current[current.length - 1];
    if (prev && keyOf(item) - keyOf(prev) > gapTol) {
      clusters.push(current);
      current = [];
    }
    current.push(item);
  }
  if (current.length > 0) clusters.push(current);
  const bestCluster = clusters.sort((a, b) => b.length - a.length)[0] ?? [];
  if (bestCluster.length < 2) return null;
  tickItems = bestCluster;

  const seen = new Map<string, FuseOcrItem>();
  for (const item of tickItems) {
    if (item.value === null) continue;
    const key = `${item.value}`;
    const prev = seen.get(key);
    if (!prev || item.confidence > prev.confidence) seen.set(key, item);
  }
  const pixelOf = (item: FuseOcrItem) =>
    axis === "y" ? item.bbox.y + item.bbox.height / 2 : item.bbox.x + item.bbox.width / 2;
  const valueOf = (item: FuseOcrItem) => item.value as number;
  // 同一刻度位置上出现两个不同读数（整页 OCR 把 5 读成 6、裁剪复核又给出 5）：位置相同不可能有两个刻度，
  // 保留置信度高的那个，避免误读刻度混入一致集把标定斜率带偏。
  const byPixel = [...seen.values()].sort((a, b) => pixelOf(a) - pixelOf(b));
  // 只有框大小、横向位置也基本一致才算「同一刻度位的重复读数」；
  // 裁剪复核常把 "10.5" 框出一位 "4"（框窄 5 倍），不能靠置信度把整段刻度替换成残片
  const sameSlot = (a: FuseOcrItem, b: FuseOcrItem): boolean => {
    const sizeKey = (item: FuseOcrItem) => (axis === "y" ? item.bbox.width : item.bbox.height);
    const crossKey = (item: FuseOcrItem) =>
      axis === "y" ? item.bbox.x + item.bbox.width / 2 : item.bbox.y + item.bbox.height / 2;
    const sa = sizeKey(a);
    const sb = sizeKey(b);
    if (Math.min(sa, sb) <= 0) return false;
    if (Math.max(sa, sb) / Math.min(sa, sb) > 1.8) return false;
    return Math.abs(crossKey(a) - crossKey(b)) <= Math.max(sa, sb) * 0.35;
  };
  const pixelClusters: FuseOcrItem[][] = [];
  for (const item of byPixel) {
    const last = pixelClusters[pixelClusters.length - 1];
    if (last && pixelOf(item) - pixelOf(last[last.length - 1]!) <= 4 && sameSlot(last[0]!, item)) {
      last.push(item);
    } else {
      pixelClusters.push([item]);
    }
  }
  const unique = pixelClusters
    .map((cluster) =>
      cluster.reduce((best, item) => (item.confidence > best.confidence ? item : best)),
    )
    .sort((a, b) => valueOf(a) - valueOf(b));
  if (unique.length < 2) return null;
  // 照片/扫描图的刻度中心带透视残差与 OCR 框抖动（相邻刻度像素间距不完全相等），
  // 像素容差按实际刻度间距自适应：干净图保持 2.5px，大间距/轻度非线性时最多放宽到 6px。
  const pixelOrder = unique.map((item) => pixelOf(item)).sort((a, b) => a - b);
  const pixelGaps: number[] = [];
  for (let i = 1; i < pixelOrder.length; i += 1)
    pixelGaps.push(pixelOrder[i]! - pixelOrder[i - 1]!);
  const pixelTol = Math.max(2.5, Math.min(5, median(pixelGaps) * 0.5));
  let fitItems = unique;
  let reg = fitAxis(fitItems.map((item) => ({ pixel: pixelOf(item), value: valueOf(item) })));
  if (!reg) return null;

  // 鲁棒标定：单个刻度被误读（如 20 读成 2、100 读成 10）会把最小二乘整条线拉歪，
  // 仅靠一次拟合后的残差可能把所有点都判成离群。这里枚举两两刻度生成线性/对数假设，
  // 按「像素残差 ≤2.5px 的内点数」选最大一致集，再用一致集重拟合。
  if (fitItems.length >= 3) {
    interface Hypothesis {
      slope: number;
      intercept: number;
      log: boolean;
    }
    const pixelAt = (value: number, log: boolean): number => (log ? Math.log10(value) : value);
    const pixelResidual = (item: FuseOcrItem, hyp: Hypothesis): number => {
      if (hyp.slope === 0) return Infinity;
      const predicted = (pixelAt(valueOf(item), hyp.log) - hyp.intercept) / hyp.slope;
      return Math.abs(pixelOf(item) - predicted);
    };
    let best: { inliers: FuseOcrItem[]; sum: number } | null = null;
    for (let i = 0; i < fitItems.length; i += 1) {
      for (let j = i + 1; j < fitItems.length; j += 1) {
        const a = fitItems[i]!;
        const b = fitItems[j]!;
        const dp = pixelOf(b) - pixelOf(a);
        if (dp === 0) continue;
        const hypotheses: Hypothesis[] = [
          {
            slope: (valueOf(b) - valueOf(a)) / dp,
            intercept: valueOf(a) - ((valueOf(b) - valueOf(a)) / dp) * pixelOf(a),
            log: false,
          },
        ];
        if (valueOf(a) > 0 && valueOf(b) > 0) {
          const ls = (Math.log10(valueOf(b)) - Math.log10(valueOf(a))) / dp;
          hypotheses.push({
            slope: ls,
            intercept: Math.log10(valueOf(a)) - ls * pixelOf(a),
            log: true,
          });
        }
        for (const hyp of hypotheses) {
          let sum = 0;
          const inliers: FuseOcrItem[] = [];
          for (const item of fitItems) {
            const r = pixelResidual(item, hyp);
            if (r <= pixelTol) {
              inliers.push(item);
              sum += r;
            }
          }
          if (inliers.length < 2) continue;
          if (
            !best ||
            inliers.length > best.inliers.length ||
            (inliers.length === best.inliers.length && sum < best.sum)
          ) {
            best = { inliers, sum };
          }
        }
      }
    }
    if (best && best.inliers.length >= 2 && best.inliers.length < fitItems.length) {
      const refit = fitAxis(
        best.inliers.map((item) => ({ pixel: pixelOf(item), value: valueOf(item) })),
      );
      if (refit) {
        reg = refit;
        fitItems = best.inliers;
      }
    }
  }
  // 刻度 OCR 框高度异常（与网格线粘连等）会让框中心偏移 1–3px；按像素残差剔除离群刻度后重拟合
  if (fitItems.length > 3) {
    // 由标定直线反解像素：x = (y - intercept) / slope
    const slope = reg.slope;
    const intercept = reg.intercept;
    const isLog = reg.log;
    const predictedPixel = (value: number) =>
      ((isLog ? Math.log10(value) : value) - intercept) / slope;
    const residual = (item: FuseOcrItem) =>
      Math.abs(pixelOf(item) - predictedPixel(item.value as number));
    const keptByPixel = fitItems.filter((item) => residual(item) <= 1.5);
    if (keptByPixel.length >= 2 && keptByPixel.length < fitItems.length) {
      const refit = fitAxis(
        keptByPixel.map((item) => ({
          pixel: pixelOf(item),
          value: item.value as number,
        })),
      );
      if (refit) {
        reg = refit;
        fitItems = keptByPixel;
      }
    }
  }
  const steps = fitItems
    .slice(1)
    .map((t, i) => Math.abs((t.value as number) - (fitItems[i]?.value as number)));
  const ticks: Tick[] = [];
  // 数值升序时 y 必须递减（y 向下）、x 必须递增（x 向右）；再兜一层单调过滤，保证 IR 不变量成立
  let prevPixel = axis === "y" ? Infinity : -Infinity;
  for (const item of fitItems) {
    const pixel = pixelOf(item);
    if (axis === "y" ? !(pixel < prevPixel) : !(pixel > prevPixel)) continue;
    prevPixel = pixel;
    ticks.push({
      value: item.value as number,
      label: item.text,
      pixel: Math.min(1, Math.max(0, pixel / imageSize)),
    });
  }
  if (ticks.length < 2) return null;
  return { reg, ticks, step: Math.abs(median(steps)) || 1 };
}

/**
 * 检测绘图区右侧是否另有一列纵轴刻度（双轴图）：读数只按左轴标定，
 * 若存在右轴，另一组数据会按错误刻度解读，核验需据此降权并明示用户。
 */
function rightAxisTicks(
  usable: FuseOcrItem[],
  plotRight: number,
  topBound: number,
  bottomBound: number,
  plotHeight: number,
): FuseOcrItem[] | null {
  const items: { item: FuseOcrItem; cx: number; cy: number; value: number }[] = [];
  for (const item of usable) {
    if (item.value === null || item.text.length > 8) continue;
    const cx = item.bbox.x + item.bbox.width / 2;
    const cy = item.bbox.y + item.bbox.height / 2;
    if (cx <= plotRight + 6) continue;
    if (item.bbox.width > 80 || item.bbox.height > 26) continue;
    if (cy < topBound || cy > bottomBound) continue;
    items.push({ item, cx, cy, value: item.value });
  }
  if (items.length < 2) return null;
  items.sort((a, b) => a.cx - b.cx);
  const clusters: { item: FuseOcrItem; cx: number; cy: number; value: number }[][] = [];
  for (const it of items) {
    const last = clusters[clusters.length - 1];
    if (last) {
      const mean = last.reduce((sum, x) => sum + x.cx, 0) / last.length;
      if (Math.abs(it.cx - mean) <= 18) {
        last.push(it);
        continue;
      }
    }
    clusters.push([it]);
  }
  for (const group of clusters) {
    if (group.length < 2) continue;
    if (new Set(group.map((x) => x.value)).size < 2) continue;
    const ys = group.map((x) => x.cy);
    if (Math.max(...ys) - Math.min(...ys) >= Math.max(28, plotHeight * 0.25)) {
      return group.map((g) => g.item);
    }
  }
  return null;
}

/**
 * A+B 融合（手册 §13.4）→ 柱状图 Chart-IR。
 * 约定：bars 使用图像像素坐标；输出 IR 的 pixel 统一归一化到 0..1。
 */
export function fuseBarChart(input: FuseBarInput): ChartIR {
  if (input.geo.horizontal) return fuseHorizontalBarChart(input);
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
    return (
      cx < plotLeft - 2 && cy > topMost - Math.max(120, imageHeight * 0.35) && cy < baseline + 40
    );
  });
  const rawCalibrated = calibrateY(tickItems, imageHeight);
  const calibrated =
    rawCalibrated &&
    calibrationPlausible(
      rawCalibrated,
      bars.map((b) => b.yTop),
    )
      ? rawCalibrated
      : null;
  const rightTicks = rightAxisTicks(
    usable,
    Math.max(...bars.map((b) => b.x1)),
    topMost - 60,
    baseline + 40,
    baseline - topMost,
  );
  const rightAxis = rightTicks !== null;
  const rawRightCal = rightTicks ? calibrateY(rightTicks, imageHeight) : null;
  const rightCal =
    rawRightCal &&
    calibrationPlausible(
      rawRightCal,
      bars.map((b) => b.yTop),
    )
      ? rawRightCal
      : null;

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
        catLabel = cleanLabelText(item.text);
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

    if (calibrated || rightCal) {
      const geoLeft = calibrated
        ? roundToStep(applyCalibration(calibrated.reg, bar.yTop), calibrated.step)
        : null;
      const geoRight = rightCal
        ? roundToStep(applyCalibration(rightCal.reg, bar.yTop), rightCal.step)
        : null;
      // 双轴归属：左轴缺刻度时只能用右轴；否则按图上标签更接近哪组刻度判定（右轴误差 ≤2% 且小于左轴）
      let onRight = false;
      if (geoLeft === null && geoRight !== null) {
        onRight = true;
      } else if (geoLeft !== null && geoRight !== null && label && label.value !== null) {
        const relL = Math.abs(geoLeft - label.value) / Math.max(Math.abs(label.value), 1e-6);
        const relR = Math.abs(geoRight - label.value) / Math.max(Math.abs(label.value), 1e-6);
        if (relR <= 0.02 && relR < relL) onRight = true;
      }
      const geoValue = (onRight ? geoRight : geoLeft) as number;
      if (onRight) flags.push("right_axis");
      value = geoValue;
      source = "geometry";
      confidence = 0.85;
      if (label && label.value !== null) {
        const diff = Math.abs(geoValue - label.value);
        const rel = diff / Math.max(Math.abs(label.value), Math.abs(geoValue), 1e-6);
        // 末位精度内（|差| ≤ 1 个标注单位）或 2% 内：印刷标签是精确读数，采信标签并记为 fused
        if (diff <= labelPrecisionUnit(label.text) + 1e-9 || rel <= 0.02) {
          value = label.value;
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
    // 堆叠柱：按段顶/段底标定值之差算各段读数（自上而下），供核验做各段之和 vs 整柱比对
    if (bar.segments && bar.segments.length >= 2) {
      point.segments = bar.segments.map((seg) => {
        if (!calibrated) return { value: null };
        const top = applyCalibration(calibrated.reg, seg.yTop);
        const bottom = applyCalibration(calibrated.reg, seg.yBottom);
        const v = Math.max(0, top - bottom);
        return { value: roundToStep(v, calibrated.step) };
      });
    }
    return point;
  });

  const { title, unit } = extractTitle(
    ocr.filter((item) => item.confidence >= 0.05),
    topMost - 8,
    imageWidth,
    plotLeft - 10,
  );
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
  if (unit) yAxis.unit = { text: unit, source: "ocr", confidence: 0.85 };

  const barLabels = points.map((p) => p.label);
  fillYearLabels(barLabels);
  {
    const titleEarly = extractTitle(
      ocr.filter((item) => item.confidence >= 0.05),
      topMost - 8,
      imageWidth,
      plotLeft - 10,
    );
    const fromTitle = yearsFromTitle(titleEarly.title?.text, bars.length);
    const missing = barLabels.some((label) => !label || isYearLabel(label) === null);
    if (fromTitle && missing) {
      for (let i = 0; i < barLabels.length; i += 1) barLabels[i] = fromTitle[i];
    }
  }
  points.forEach((p, i) => {
    const label = barLabels[i];
    if (label) p.label = label;
  });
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

  const result: ChartIR = {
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
  if (rightCal) {
    result.yAxisRight = {
      kind: rightCal.reg.log ? "log" : "linear",
      ticks: rightCal.ticks,
      calibrated: true,
      calibSource: "ticks",
    };
  }
  const unsupported: string[] = [];
  // 每根堆叠柱都拆出了各段 → 可按段求和核验，不再标 stacked 兜底；否则保持旧行为
  const segmented = geo.stacked === true && points.every((p) => (p.segments?.length ?? 0) >= 2);
  if (geo.stacked && !segmented) unsupported.push("stacked");
  // 右轴刻度已标定 → 按 yAxisRight 读；标定失败才明示不支持
  if (rightAxis && !rightCal) unsupported.push("dual-axis");
  if (unsupported.length > 0) result.unsupported = unsupported;
  if (title) result.title = title;
  return result;
}

/**
 * 横向条形图融合：条沿 x 伸展（从左基线向右，或从右基线向左/双向），
 * 数值刻度在条区下方（按 x 像素标定），类目标签在条左侧，数据标签在条内或条端外侧。
 * IR 沿用「yAxis = 数值轴、xAxis = 类目轴」：数值轴 ticks 的 pixel 按图宽归一化（沿数值方向）。
 */
export function fuseHorizontalBarChart(input: FuseBarInput): ChartIR {
  const { geo, ocr } = input;
  const { imageWidth, imageHeight } = geo;
  if (imageWidth <= 0 || imageHeight <= 0) throw new Error("fuseHorizontalBarChart: 图像尺寸无效");
  const bars = [...geo.bars].sort((a, b) => a.yTop - b.yTop);
  if (bars.length < 2) throw new Error("fuseHorizontalBarChart: 至少需要 2 根条");
  const usable = ocr.filter((item) => item.confidence >= MIN_OCR_CONF);

  const plotLeft = Math.min(...bars.map((b) => b.x0));
  const plotRight = Math.max(...bars.map((b) => b.x1));
  const topMost = Math.min(...bars.map((b) => b.yTop));
  const bottomMost = Math.max(...bars.map((b) => b.yBottom));

  // 基线：条的 x0/x1 中覆盖条数最多的一列（容差 6px）；离基线近的一端为起点
  let baseline = plotLeft;
  let bestCount = 0;
  for (const b of bars) {
    for (const edge of [b.x0, b.x1]) {
      const count = bars.filter(
        (x) => Math.abs(x.x0 - edge) <= 6 || Math.abs(x.x1 - edge) <= 6,
      ).length;
      if (count > bestCount) {
        bestCount = count;
        baseline = edge;
      }
    }
  }
  const rightward = bars.map((b) => Math.abs(b.x0 - baseline) <= Math.abs(b.x1 - baseline));

  // 数值轴刻度：条区下方一排数字
  const tickItems = usable.filter((item) => {
    if (item.value === null) return false;
    const cx = item.bbox.x + item.bbox.width / 2;
    const cy = item.bbox.y + item.bbox.height / 2;
    return cy > bottomMost - 4 && cy < bottomMost + 70 && cx > plotLeft - 30 && cx < plotRight + 60;
  });
  const calibrated = calibrateX(tickItems, imageWidth);
  const labelItems = usable.filter((item) => item.value !== null);

  const points: PointIR[] = bars.map((bar, index) => {
    const right = rightward[index]!;
    const barCy = (bar.yTop + bar.yBottom) / 2;
    const thickness = bar.yBottom - bar.yTop;
    const end = right ? bar.x1 : bar.x0;
    const flags: string[] = [];

    // 类目标签：条左侧、与该条纵向对齐的最近文字
    let catLabel: string | undefined;
    let bestCatDist = Infinity;
    for (const item of usable) {
      const icx = item.bbox.x + item.bbox.width / 2;
      const icy = item.bbox.y + item.bbox.height / 2;
      if (icx >= plotLeft - 2) continue;
      if (Math.abs(icy - barCy) > Math.max(8, thickness * 0.9)) continue;
      const dx = plotLeft - icx;
      if (dx < bestCatDist) {
        bestCatDist = dx;
        catLabel = cleanLabelText(item.text);
      }
    }

    // 数据标签：条内或条端外侧附近、与条纵向对齐的数字
    let label: FuseOcrItem | null = null;
    let bestScore = Infinity;
    const band = Math.max(6, thickness * 0.7);
    for (const item of labelItems) {
      const icx = item.bbox.x + item.bbox.width / 2;
      const icy = item.bbox.y + item.bbox.height / 2;
      if (Math.abs(icy - barCy) > band) continue;
      const lo = right ? bar.x0 - 12 : bar.x0 - 48;
      const hi = right ? bar.x1 + 48 : bar.x1 + 12;
      if (icx < lo || icx > hi) continue;
      const score = Math.abs(icy - barCy) * 2 + Math.abs(icx - end);
      if (score < bestScore) {
        bestScore = score;
        label = item;
      }
    }

    let value: number | null = null;
    let source: PointIR["source"] = "geometry";
    let confidence = 0.5;
    if (calibrated) {
      const geoValue = roundToStep(applyCalibration(calibrated.reg, end), calibrated.step);
      value = geoValue;
      source = "geometry";
      confidence = 0.85;
      if (label && label.value !== null) {
        const diff = Math.abs(geoValue - label.value);
        const rel = diff / Math.max(Math.abs(label.value), Math.abs(geoValue), 1e-6);
        if (diff <= labelPrecisionUnit(label.text) + 1e-9 || rel <= 0.02) {
          value = label.value;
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
        x: Math.min(1, Math.max(0, end / imageWidth)),
        y: Math.min(1, Math.max(0, barCy / imageHeight)),
      },
      source,
      confidence,
    };
    if (catLabel) point.label = catLabel;
    if (label) point.valueText = label.text;
    if (flags.length) point.flags = flags;
    return point;
  });

  const { title, unit } = extractTitle(
    ocr.filter((item) => item.confidence >= 0.05),
    topMost - 8,
    imageWidth,
    0,
  );
  let valueAxis: AxisIR;
  if (calibrated) {
    valueAxis = {
      kind: calibrated.reg.log ? "log" : "linear",
      ticks: calibrated.ticks,
      calibrated: true,
      calibSource: "ticks",
    };
  } else {
    valueAxis = { kind: "linear", ticks: [], calibrated: false };
  }
  if (unit) valueAxis.unit = { text: unit, source: "ocr", confidence: 0.85 };

  const catLabels = points.map((p) => p.label);
  fillYearLabels(catLabels);
  points.forEach((p, i) => {
    const label = catLabels[i];
    if (label) p.label = label;
  });
  const allYears = points.map((p) => (p.label ? isYearLabel(p.label) : null));
  const isTime = allYears.every((y) => y !== null);
  const categoryTicks: Tick[] = points.map((p, i) => ({
    value: i,
    label: p.label ?? String(i + 1),
    pixel: p.pixel.y,
  }));
  const categoryAxis: AxisIR = {
    kind: isTime ? "time" : "category",
    ticks: categoryTicks,
    calibrated: points.every((p) => Boolean(p.label)),
  };

  const result: ChartIR = {
    version: CHART_IR_VERSION,
    id: input.id ?? `chart-${input.imageHash.slice(0, 8)}`,
    source: { imageHash: input.imageHash, width: imageWidth, height: imageHeight },
    chartType: "bar",
    typeConfidence: 0.9,
    xAxis: categoryAxis,
    yAxis: valueAxis,
    series: [{ id: "s1", kind: "bar", points }],
    verification: {
      status: "pass",
      checks: [],
      conflicts: [],
      overallConfidence: points.reduce((m, p) => Math.min(m, p.confidence), 1),
    },
  };
  if (title) result.title = title;
  return result;
}

/** 清洗 OCR 类目文字：去空白与首尾标点（如「2025.」「2025,」）。 */
export function cleanLabelText(raw: string): string {
  return raw.replace(/\s+/g, "").replace(/^[.,，。;；:：'"`]+|[.,，。;；:：'"`]+$/g, "");
}

const STRICT_YEAR = /^(19|20)\d{2}$/;

/** 从标题里的年份区间（如「2020—2024 年营收」）推断等距年份序列；点数与区间长度一致才采用。 */
export function yearsFromTitle(title: string | undefined, count: number): string[] | null {
  if (!title || count < 2) return null;
  const match = /((?:19|20)\d{2})\s*[—–\-~〜至到]\s*((?:19|20)\d{2})/.exec(title);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!(end > start) || end - start + 1 !== count) return null;
  return Array.from({ length: count }, (_, i) => String(start + i));
}

/**
 * 时间轴年份标签修复（柱/折线共用）：
 * 1) 清洗标点与空白；
 * 2) 若存在 ≥2 个严格四位年份，按「序号 → 年份」稳健拟合（枚举两点，取内点最多且残差最小的等差序列）；
 * 3) 缺失、乱码（如 ao7 / zol）与被误读的年份统一改写为拟合出的连续年份。
 * 类目轴（非年份）只做第 1 步清洗，不受影响。
 */
export function fillYearLabels(labels: (string | undefined)[]): void {
  labels.forEach((label, index) => {
    if (label !== undefined) labels[index] = cleanLabelText(label);
  });
  const known: { index: number; year: number }[] = [];
  labels.forEach((label, index) => {
    if (label && STRICT_YEAR.test(label)) known.push({ index, year: Number(label) });
  });
  if (known.length < 2) return;

  let best: { slope: number; intercept: number; inliers: number; residual: number } | null = null;
  for (let a = 0; a < known.length; a += 1) {
    for (let b = a + 1; b < known.length; b += 1) {
      const ka = known[a]!;
      const kb = known[b]!;
      if (kb.index === ka.index) continue;
      const slope = (kb.year - ka.year) / (kb.index - ka.index);
      if (!(slope >= 1 && slope <= 5) || Math.abs(slope - Math.round(slope)) > 0.01) continue;
      const intercept = ka.year - slope * ka.index;
      let inliers = 0;
      let residual = 0;
      for (const k of known) {
        const diff = Math.abs(slope * k.index + intercept - k.year);
        if (diff <= 0.3) {
          inliers += 1;
          residual += diff;
        }
      }
      if (
        !best ||
        inliers > best.inliers ||
        (inliers === best.inliers && residual < best.residual)
      ) {
        best = { slope, intercept, inliers, residual };
      }
    }
  }
  if (!best) return;
  if (best.inliers < 2 || best.inliers < Math.ceil(known.length * 0.6)) return;

  for (let i = 0; i < labels.length; i += 1) {
    const year = Math.round(best.slope * i + best.intercept);
    if (year < 1900 || year > 2100) continue;
    const current = labels[i];
    if (current !== undefined && STRICT_YEAR.test(current)) {
      const diff = Math.abs(best.slope * i + best.intercept - Number(current));
      if (diff <= 0.3) continue;
    }
    labels[i] = String(year);
  }
}

/** 解析横轴类目文字中的数值（支持 1998.6 / 23日 / 第1天 / 2020年 等前后缀写法）。 */
/**
 * 同一视觉行里被 OCR 拆开的相邻词合并（如「一」「分」「店」→「一分店」、
 * 「23」「日」→「23日」、数字被切开的「20」「04」→「2004」）。
 * 仅当水平间隙不超过字高约 0.7 倍且纵向基本对齐时合并，类目之间的正常间距不会误并。
 */
function mergeAdjacentRowItems(items: FuseOcrItem[]): FuseOcrItem[] {
  const sorted = [...items].sort((a, b) => a.bbox.x - b.bbox.x);
  const merged: FuseOcrItem[] = [];
  for (const item of sorted) {
    const last = merged[merged.length - 1];
    if (last && !last.axisLabel && !item.axisLabel) {
      const h = Math.min(last.bbox.height, item.bbox.height);
      const gap = item.bbox.x - (last.bbox.x + last.bbox.width);
      const dy = Math.abs(
        last.bbox.y + last.bbox.height / 2 - (item.bbox.y + item.bbox.height / 2),
      );
      const digitCount = (text: string): number => (text.match(/\d/g) ?? []).length;
      const cjkCount = (text: string): number => (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
      // 两个都已是完整多字中文类目（如「一分店」「二分店」）时不再合并；
      // 中文被拆成单字/短词（「一」「分」「店」）仍按正常间隙合并
      const lastCjk = cjkCount(last.text);
      const itemCjk = cjkCount(item.text);
      const bothCjkWords = lastCjk >= 2 && itemCjk >= 2;
      // 多字中文类目旁紧贴单个汉字：只有很小间隙才视为同一词被拆开（如「一分」+「店」），
      // 避免把相邻类目「一分店」+「二」误并
      const mixedCjkWord = (lastCjk >= 2 && itemCjk === 1) || (lastCjk === 1 && itemCjk >= 2);
      // 两个都已是完整多位数（如斜排年份 1925/1927、日期 23/20）时只在极小间隙内合并，
      // 避免把相邻类目并成一个数；数字碎片（20+04）仍按正常间隙合并
      const maxGap = bothCjkWords
        ? 0
        : mixedCjkWord
          ? Math.max(4, h * 0.35)
          : digitCount(last.text) >= 2 && digitCount(item.text) >= 2
            ? Math.max(3, h * 0.15)
            : Math.max(6, h * 0.7);
      if (!bothCjkWords && gap <= maxGap && gap >= -h * 0.4 && dy <= h * 0.5) {
        const x0 = Math.min(last.bbox.x, item.bbox.x);
        const y0 = Math.min(last.bbox.y, item.bbox.y);
        const x1 = Math.max(last.bbox.x + last.bbox.width, item.bbox.x + item.bbox.width);
        const y1 = Math.max(last.bbox.y + last.bbox.height, item.bbox.y + item.bbox.height);
        last.text = `${last.text}${item.text}`;
        last.value = null;
        last.bbox = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
        last.confidence = Math.min(last.confidence, item.confidence);
        continue;
      }
    }
    merged.push({ ...item, bbox: { ...item.bbox } });
  }
  return merged;
}

/** 按纵向中心聚成视觉行，并把每行内被拆开的相邻词合并；返回逐行合并后的条目。 */
function groupOcrRows(items: FuseOcrItem[], imageHeight: number): FuseOcrItem[] {
  const rowTol = Math.max(7, imageHeight * 0.018);
  const sorted = [...items].sort(
    (a, b) => a.bbox.y + a.bbox.height / 2 - (b.bbox.y + b.bbox.height / 2) || a.bbox.x - b.bbox.x,
  );
  const rows: { cy: number; items: FuseOcrItem[] }[] = [];
  for (const item of sorted) {
    const cy = item.bbox.y + item.bbox.height / 2;
    const row = rows.find((r) => Math.abs(r.cy - cy) <= rowTol);
    if (row) {
      row.items.push(item);
      row.cy = row.items.reduce((s, i) => s + i.bbox.y + i.bbox.height / 2, 0) / row.items.length;
    } else {
      rows.push({ cy, items: [item] });
    }
  }
  return rows.flatMap((row) => mergeAdjacentRowItems(row.items));
}

function parseCategoryTickNumber(text: string): number | null {
  const match = /^[^\d]*(\d{1,4}(?:\.\d{1,2})?)[^\d]*$/.exec(text.replace(/\s+/g, ""));
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

/**
 * 折线数据点按横轴类目重采样：几何层在带圆点/手绘抖动/多系列合并的折线上常给出多于类目数的
 * 拐点（如 10 个年份读出 20 个点），横轴标签也会被相邻点重复占用。此时取最低点下方同一行、
 * 等距排列的类目标签（年份/数字优先）中心 x，在几何中心线 trace 上插值取 y，得到与类目
 * 一一对应的数据点。仅当类目数 2..30、与现有点数相差 >1.5 倍、间距均匀、trace 覆盖 ≥80% 时替换。
 */
export function resampleLineByCategoryTicks(input: {
  points: FuseLinePointGeo[];
  trace?: FuseLinePointGeo[];
  ocr: FuseOcrItem[];
  imageWidth: number;
  imageHeight: number;
  /** 多系列：点数与类目数接近时也强制重采样，让各系列对齐到同一组类目位置。 */
  force?: boolean;
  /** 多系列：横轴刻度数字等距但隔点标注（0/2/4/6…）时，补回中间未标注的类目位置。 */
  expandCategories?: boolean;
  /** 多系列：统一的绘图区最低点（像素 y），避免各系列因自身最低点不同而漏掉横轴刻度行。 */
  bottom?: number;
  /** 横轴刻度像素 x 位置（定向复核检出的等距刻度）；给出时直接按这些位置采样。 */
  xTicks?: number[];
}): FuseLinePointGeo[] | null {
  const { points, trace, ocr, imageWidth, imageHeight, force, expandCategories } = input;
  if (!trace || trace.length < 8) return null;
  const sortedTrace = [...trace].sort((a, b) => a.x - b.x);
  const tMinX = sortedTrace[0]!.x;
  const tMaxX = sortedTrace[sortedTrace.length - 1]!.x;
  const sampleTraceY = (x: number, med: number): number | null => {
    if (x < tMinX) {
      // 几何 trace 偶尔漏掉最左/最右一小段：一个刻度间距内的类目位置夹紧到端点，
      // 超出则视为类目与曲线不匹配，不用外推值
      if (tMinX - x > med * 1.2) return null;
      return sortedTrace[0]!.y;
    }
    if (x > tMaxX) {
      if (x - tMaxX > med * 1.2) return null;
      return sortedTrace[sortedTrace.length - 1]!.y;
    }
    let lo = 0;
    let hi = sortedTrace.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (sortedTrace[mid]!.x <= x) lo = mid;
      else hi = mid;
    }
    const a = sortedTrace[lo]!;
    const b = sortedTrace[hi]!;
    if (b.x === a.x) return a.y;
    const t = (x - a.x) / (b.x - a.x);
    return a.y + (b.y - a.y) * t;
  };
  if (input.xTicks && input.xTicks.length >= 2) {
    const xt: number[] = [];
    for (const x of [...input.xTicks].sort((a, b) => a - b)) {
      if (xt.length === 0 || x - xt[xt.length - 1]! > 4) xt.push(x);
    }
    const n = xt.length;
    if (n >= 2 && n <= 30) {
      const gaps: number[] = [];
      for (let i = 1; i < n; i += 1) gaps.push(xt[i]! - xt[i - 1]!);
      const sortedGaps = [...gaps].sort((a, b) => a - b);
      const med = sortedGaps[Math.floor(sortedGaps.length / 2)]!;
      if (med >= 6 && !gaps.some((g) => g < med * 0.45 || g > med * 1.9)) {
        const inside = xt.filter((x) => x >= tMinX - 2 && x <= tMaxX + 2).length;
        if (inside >= Math.ceil(n * 0.8)) {
          const out: FuseLinePointGeo[] = [];
          for (const x of xt) {
            const y = sampleTraceY(x, med);
            if (y !== null) out.push({ x, y });
          }
          if (out.length >= 2) return out;
        }
      }
    }
  }
  const bottom = input.bottom ?? Math.max(...points.map((p) => p.y));
  const left = Math.min(...points.map((p) => p.x));
  const right = Math.max(...points.map((p) => p.x));
  const usable = ocr.filter((item) => item.confidence >= MIN_OCR_CONF);
  // 横轴类目行在绘图区下方；个别系列 trace 噪声点可能落到接近画面底边（y 很大），
  // 直接拿最大 y 当 bottom 会把类目行整行滤掉，因此取「最低点 + 少量余量」与 0.65H 的较小值。
  const belowTop = Math.min(bottom + Math.max(2, imageHeight * 0.004), imageHeight * 0.65);
  const maxRowItemWidth = Math.max(60, imageWidth * 0.08);
  const below = usable.filter((item) => {
    const cx = item.bbox.x + item.bbox.width / 2;
    const cy = item.bbox.y + item.bbox.height / 2;
    if (item.bbox.height > Math.max(34, imageHeight * 0.09)) return false;
    if (item.bbox.width > maxRowItemWidth) return false;
    if (cy <= belowTop) return false;
    return cx >= left - imageWidth * 0.25 && cx <= right + imageWidth * 0.25;
  });
  const rows: { cy: number; items: FuseOcrItem[] }[] = [];
  for (const item of [...below].sort((a, b) => a.bbox.y - b.bbox.y)) {
    const cy = item.bbox.y + item.bbox.height / 2;
    const row = rows.find((r) => Math.abs(r.cy - cy) <= Math.max(7, imageHeight * 0.018));
    if (row) {
      row.items.push(item);
      row.cy = row.items.reduce((s, i) => s + i.bbox.y + i.bbox.height / 2, 0) / row.items.length;
    } else {
      rows.push({ cy, items: [item] });
    }
  }
  for (const row of rows) {
    row.items = mergeAdjacentRowItems(row.items);
    row.cy = row.items.reduce((s, i) => s + i.bbox.y + i.bbox.height / 2, 0) / row.items.length;
  }
  // 候选类目行：数字类目行优先，其次中文类目行；逐行尝试，某一行点数/间距/覆盖不满足
  // （如横轴刻度线碎屑凑出的 3 个数字）时继续尝试下一行，而不是直接放弃重采样。
  const candidates: { cy: number; items: FuseOcrItem[]; numeric: boolean }[] = [];
  const maxTickWidth = Math.max(60, imageWidth * 0.08);
  for (const row of rows) {
    const numeric = row.items.filter(
      (i) => parseCategoryTickNumber(i.text) !== null && i.bbox.width <= maxTickWidth,
    );
    if (numeric.length >= 2) candidates.push({ cy: row.cy, items: numeric, numeric: true });
  }
  const chinese: { cy: number; items: FuseOcrItem[]; numeric: boolean }[] = [];
  for (const row of rows) {
    if (row.cy > bottom + Math.max(24, imageHeight * 0.16)) continue;
    const labels = row.items.filter((i) => {
      const t = i.text.trim();
      return /[\u4e00-\u9fff]/.test(t) && t.length >= 2 && t.length <= 8;
    });
    if (labels.length >= 2) chinese.push({ cy: row.cy, items: labels, numeric: false });
  }
  const allCandidates = [...candidates, ...chinese];
  allCandidates.sort(
    (a, b) =>
      b.items.length - a.items.length ||
      (a.numeric === b.numeric ? b.cy - a.cy : a.numeric ? -1 : 1),
  );
  if (allCandidates.length === 0) return null;

  for (const best of allCandidates) {
    const sorted = [...best.items].sort(
      (a, b) => a.bbox.x + a.bbox.width / 2 - (b.bbox.x + b.bbox.width / 2),
    );
    const ticks: number[] = [];
    const tickValues: number[] = [];
    for (const item of sorted) {
      const cx = item.bbox.x + item.bbox.width / 2;
      const last = ticks[ticks.length - 1];
      const numValue = best.numeric ? parseCategoryTickNumber(item.text) : null;
      if (last === undefined || cx - last > Math.max(8, imageWidth * 0.012)) {
        // 同一数值重复（常见：纵轴原点 0 被当成横轴刻度混进来）：保留更靠右的那个
        if (
          numValue !== null &&
          tickValues.length > 0 &&
          numValue === tickValues[tickValues.length - 1]
        ) {
          ticks[ticks.length - 1] = cx;
          continue;
        }
        ticks.push(cx);
        if (numValue !== null) tickValues.push(numValue);
      }
    }
    // 横轴刻度等距但 OCR 漏读个别类目（如 16 个日期只读出 14 个）：
    // 间距接近中位间距的整数倍（2–4 倍）时按等距补回缺失类目位置，数值线性插值。
    if (ticks.length >= 3) {
      const rawGaps: number[] = [];
      for (let i = 1; i < ticks.length; i += 1) rawGaps.push(ticks[i]! - ticks[i - 1]!);
      const sortedRaw = [...rawGaps].sort((a, b) => a - b);
      const medGap = sortedRaw[Math.floor(sortedRaw.length / 2)]!;
      if (medGap >= 6) {
        const fillTicks: number[] = [ticks[0]!];
        const fillVals: number[] = best.numeric ? [tickValues[0]!] : [];
        for (let i = 1; i < ticks.length; i += 1) {
          const gap = ticks[i]! - ticks[i - 1]!;
          const k = Math.round(gap / medGap);
          if (k >= 2 && k <= 4 && Math.abs(gap / medGap - k) <= 0.3) {
            for (let j = 1; j < k; j += 1) {
              fillTicks.push(ticks[i - 1]! + (gap * j) / k);
              if (best.numeric) {
                fillVals.push(tickValues[i - 1]! + ((tickValues[i]! - tickValues[i - 1]!) * j) / k);
              }
            }
          }
          fillTicks.push(ticks[i]!);
          if (best.numeric) fillVals.push(tickValues[i]!);
        }
        ticks.length = 0;
        ticks.push(...fillTicks);
        if (best.numeric) {
          tickValues.length = 0;
          tickValues.push(...fillVals);
        }
      }
    }
    let n = ticks.length;
    if (n < 2 || n > 30) continue;
    if (!force && !(n * 1.5 < points.length || points.length * 1.5 < n)) continue;
    // 刻度可能被 OCR 稀疏抽样（如 0..10 只读出 0/2/4/6/8/10）：点数远超类目数时不替换
    if (points.length > n * (force ? 6 : 2.5)) continue;
    if (best.numeric) {
      if (tickValues.length < n) continue;
      // 类目值应随 x 单调（年份被 OCR 误读成 1982/1981/1996/1988 时不重采样）
      const dir = Math.sign(tickValues[n - 1]! - tickValues[0]!);
      if (dir === 0) continue;
      let violations = 0;
      for (let i = 1; i < n; i += 1) {
        if (Math.sign(tickValues[i]! - tickValues[i - 1]!) !== dir) violations += 1;
      }
      if (violations > Math.floor((n - 1) * 0.25)) continue;
    }
    if (expandCategories && best.numeric && n >= 2) {
      const stepVal = (tickValues[n - 1]! - tickValues[0]!) / (n - 1);
      const stepInt = Math.round(stepVal);
      const seqMatches = tickValues.filter(
        (v, i) => Math.abs(v - (tickValues[0]! + i * stepInt)) < 1e-6,
      ).length;
      if (
        stepInt >= 2 &&
        stepInt <= 4 &&
        Math.abs(stepVal - stepInt) <= 0.2 &&
        seqMatches >= Math.max(2, Math.ceil(n * 0.7)) &&
        (n - 1) * stepInt + 1 <= 31
      ) {
        const exTicks: number[] = [ticks[0]!];
        const exVals: number[] = [tickValues[0]!];
        for (let i = 1; i < n; i += 1) {
          for (let k = 1; k <= stepInt; k += 1) {
            exTicks.push(ticks[i - 1]! + ((ticks[i]! - ticks[i - 1]!) * k) / stepInt);
            exVals.push(tickValues[i - 1]! + ((tickValues[i]! - tickValues[i - 1]!) * k) / stepInt);
          }
        }
        ticks.length = 0;
        ticks.push(...exTicks);
        tickValues.length = 0;
        tickValues.push(...exVals);
        n = ticks.length;
      }
    }
    const gaps: number[] = [];
    for (let i = 1; i < n; i += 1) gaps.push(ticks[i]! - ticks[i - 1]!);
    const sortedGaps = [...gaps].sort((a, b) => a - b);
    const med = sortedGaps[Math.floor(sortedGaps.length / 2)]!;
    if (med < 6) continue;
    if (gaps.some((g) => g < med * 0.45 || g > med * 1.9)) continue;
    const inside = ticks.filter((x) => x >= tMinX - 2 && x <= tMaxX + 2).length;
    if (inside < Math.ceil(n * 0.8)) continue;
    const out: FuseLinePointGeo[] = [];
    for (const x of ticks) {
      const y = sampleTraceY(x, med);
      if (y === null) continue;
      out.push({ x, y });
    }
    if (out.length >= 2) return out;
  }
  return null;
}

/**
 * A+B 融合（手册 §13.4）→ 折线图 Chart-IR。
 * 容差：图上标签与几何 ≤2% 记 fused；2%–8% 记 label_soft；>8% 记 label_mismatch（置信度减半）。
 */
export function fuseLineChart(input: FuseLineInput): ChartIR {
  const { geo, ocr } = input;
  const { imageWidth, imageHeight } = geo;
  if (imageWidth <= 0 || imageHeight <= 0) throw new Error("fuseLineChart: 图像尺寸无效");
  // 多系列（几何层按颜色/灰度拆出的多条折线）：每条系列独立成 IR series；否则沿用单系列路径
  const multiSeries = Boolean(geo.series && geo.series.length >= 2);
  const rawSeries: { points: FuseLinePointGeo[]; trace?: FuseLinePointGeo[] }[] =
    geo.series && geo.series.length >= 2
      ? geo.series.map((s) => ({
          points: [...s.points].sort((a, b) => a.x - b.x),
          ...(s.trace ? { trace: s.trace } : {}),
        }))
      : [
          {
            points: [...geo.points].sort((a, b) => a.x - b.x),
            ...(geo.trace ? { trace: geo.trace } : {}),
          },
        ];
  if (rawSeries.length === 0 || rawSeries.some((s) => s.points.length < 2)) {
    throw new Error("fuseLineChart: 至少需要 2 个数据点");
  }
  const usable = ocr.filter((item) => item.confidence >= MIN_OCR_CONF);
  const rawAll = rawSeries.flatMap((s) => s.points);
  const globalBottom = Math.max(...rawAll.map((p) => p.y));
  // 类目重采样不应把几何点变稀：重采样后的点数至少不低于各系列原始拐点数的中位数，
  // 否则宁可保留原始几何拐点（密集拐点覆盖更多读数，变稀会丢召回；标签/冲突另由核验复核处理）。
  const rawLengths = rawSeries.map((s) => s.points.length).sort((a, b) => a - b);
  const medianRawPoints = rawLengths[Math.floor((rawLengths.length - 1) / 2)] ?? 0;
  const minResampledPoints = multiSeries
    ? Math.max(2, Math.ceil(medianRawPoints * 0.4))
    : medianRawPoints;
  // 几何点数与横轴类目数明显不符时（如 10 个年份读出 20 个拐点），每条系列各自按类目位置在 trace 上重采样
  const seriesPoints: FuseLinePointGeo[][] = rawSeries.map((s) => {
    const resampled = resampleLineByCategoryTicks({
      points: s.points,
      ...(s.trace ? { trace: s.trace } : {}),
      ocr,
      imageWidth,
      imageHeight,
      ...(geo.xTicks && geo.xTicks.length >= 2 ? { xTicks: geo.xTicks } : {}),
      ...(multiSeries ? { force: true, expandCategories: true, bottom: globalBottom } : {}),
    });
    return resampled && resampled.length >= minResampledPoints ? resampled : s.points;
  });
  if (multiSeries) {
    // 多系列点数对齐：优先取被类目重采样过的系列（长度与原始拐点不同）的 x 序列；
    // 其余系列若点数/x 不一致，就在各自 trace 上按同一组 x 线性插值（越界按端点夹紧），
    // 保证各系列点数和 xAxis.ticks 一致（point_count 不再因各线拐点数不同误报）。
    const sampleAt = (
      series: { points: FuseLinePointGeo[]; trace?: FuseLinePointGeo[] },
      xs: number[],
    ): FuseLinePointGeo[] | null => {
      const line = (series.trace && series.trace.length >= 2 ? series.trace : series.points)
        .slice()
        .sort((a, b) => a.x - b.x);
      if (line.length < 2) return null;
      const first = line[0]!;
      const last = line[line.length - 1]!;
      const out: FuseLinePointGeo[] = [];
      for (const x of xs) {
        if (x <= first.x) {
          out.push({ x, y: first.y });
          continue;
        }
        if (x >= last.x) {
          out.push({ x, y: last.y });
          continue;
        }
        let lo = 0;
        let hi = line.length - 1;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (line[mid]!.x <= x) lo = mid;
          else hi = mid;
        }
        const a = line[lo]!;
        const b = line[hi]!;
        const t = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
        out.push({ x, y: a.y + (b.y - a.y) * t });
      }
      return out;
    };
    let refIdx = 0;
    for (let i = 0; i < rawSeries.length; i += 1) {
      const changed = seriesPoints[i]!.length !== rawSeries[i]!.points.length;
      if (changed && seriesPoints[i]!.length >= 2) {
        if (
          seriesPoints[refIdx]!.length === rawSeries[refIdx]!.points.length ||
          seriesPoints[i]!.length > seriesPoints[refIdx]!.length
        ) {
          refIdx = i;
        }
      }
    }
    const refXs = seriesPoints[refIdx]!.map((p) => p.x);
    if (refXs.length >= 2) {
      const aligned = seriesPoints.every(
        (pts) =>
          pts.length === refXs.length && pts.every((p, k) => Math.abs(p.x - refXs[k]!) < 0.01),
      );
      if (!aligned) {
        for (let i = 0; i < seriesPoints.length; i += 1) {
          const sampled = sampleAt(rawSeries[i]!, refXs);
          if (sampled) seriesPoints[i] = sampled;
        }
      }
    }
  }
  const rawPoints = seriesPoints[0]!;
  if (rawPoints.length < 2) throw new Error("fuseLineChart: 至少需要 2 个数据点");
  const allPoints = seriesPoints.flat();

  const top = Math.min(...allPoints.map((p) => p.y));
  const bottom = Math.max(...allPoints.map((p) => p.y));
  const left = Math.min(...allPoints.map((p) => p.x));
  const right = Math.max(...allPoints.map((p) => p.x));

  const tickBand = (item: FuseOcrItem): boolean => {
    const cy = item.bbox.y + item.bbox.height / 2;
    return cy > top - Math.max(120, imageHeight * 0.35) && cy < Math.min(imageHeight, bottom + 110);
  };
  const tickItems = usable.filter((item) => {
    if (item.value === null) return false;
    const cx = item.bbox.x + item.bbox.width / 2;
    return cx < left - 2 && tickBand(item);
  });
  const plausible = (cal: ReturnType<typeof calibrateY>): ReturnType<typeof calibrateY> =>
    cal &&
    calibrationPlausible(
      cal,
      allPoints.map((p) => p.y),
    )
      ? cal
      : null;
  let calibrated = plausible(calibrateY(tickItems, imageHeight));
  if (!calibrated) {
    // 未标定回退：最左数据点有时是图例/装饰噪声（落点偏左），或刻度文字紧贴首点右侧；
    // 把刻度列搜索放宽到「最左点 + 12% 图宽」，靠按列聚类（取成员最多一列）+ 一致集剔除数据标签
    const relaxedLeft = left + Math.max(12, imageWidth * 0.12);
    const relaxedTicks = usable.filter((item) => {
      if (item.value === null) return false;
      const cx = item.bbox.x + item.bbox.width / 2;
      return cx < relaxedLeft && tickBand(item);
    });
    calibrated = plausible(calibrateY(relaxedTicks, imageHeight));
  }
  const rightTicks = rightAxisTicks(
    usable,
    right,
    top - Math.max(120, imageHeight * 0.35),
    Math.min(imageHeight, bottom + 110),
    Math.max(30, bottom - top),
  );
  const rightAxis = rightTicks !== null;
  const rawRightCal = rightTicks ? calibrateY(rightTicks, imageHeight) : null;
  const rightCal =
    rawRightCal &&
    calibrationPlausible(
      rawRightCal,
      allPoints.map((p) => p.y),
    )
      ? rawRightCal
      : null;

  // 横轴类目标签：落在最低数据点下方一段距离之外（避免把点下方的数据标签当类目）
  const xMinY = bottom + Math.max(18, imageHeight * 0.035);
  const xTexts = groupOcrRows(
    usable.filter((item) => {
      const cy = item.bbox.y + item.bbox.height / 2;
      return cy > xMinY && cy < imageHeight;
    }),
    imageHeight,
  );

  const maxLen = Math.max(...seriesPoints.map((s) => s.length));
  const spacing =
    maxLen >= 2 ? (right - left) / Math.max(1, maxLen - 1) : Math.max(20, imageWidth * 0.1);
  const xTolerance = Math.max(18, spacing * 0.45);

  const labels: (string | undefined)[] = rawPoints.map((point) => {
    let best: string | undefined;
    let bestDist = Infinity;
    for (const item of xTexts) {
      const icx = item.bbox.x + item.bbox.width / 2;
      const dist = Math.abs(icx - point.x);
      if (dist < bestDist && dist <= xTolerance) {
        bestDist = dist;
        best = cleanLabelText(item.text);
      }
    }
    return best;
  });
  fillYearLabels(labels);
  const { title, unit } = extractTitle(
    ocr.filter((item) => item.confidence >= 0.05),
    top - 10,
    imageWidth,
    left - 15,
  );
  {
    const fromTitle = yearsFromTitle(title?.text, rawPoints.length);
    const missing = labels.some((label) => !label || isYearLabel(label) === null);
    if (fromTitle && missing) {
      for (let i = 0; i < labels.length; i += 1) labels[i] = fromTitle[i];
    }
  }

  // 数据标签候选：带数字、位于绘图区附近（不在横轴标签区）
  // 多系列时横轴刻度标签会贴着最低点下方：数据标注必须在绘图区内（不高于最低点 + 4px），
  // 否则横轴刻度数字会被错当成某条线最低点的图上标注
  const labelMaxY = multiSeries ? Math.min(xMinY, bottom - 6) : xMinY;
  const labelItems = usable.filter((item) => {
    if (item.value === null) return false;
    const cx = item.bbox.x + item.bbox.width / 2;
    const cy = item.bbox.y + item.bbox.height / 2;
    // 折线没有数据标签时，纵轴刻度数字紧挨最左点，不能当成该点的图上标注
    if (cx < left - 10) return false;
    return cx <= right + 24 && cy >= top - 56 && cy <= labelMaxY && /[\d０-９]/.test(item.text);
  });

  // 多系列：图上标注在全局范围内一对一分配（同一个数字气泡不能同时算给两条线的点）
  const labelMaps: Map<number, FuseOcrItem>[] = seriesPoints.map(() => new Map());
  // 纵轴标定后的数值范围：落在范围外的「标注」不可能是数据值（多为 OCR 碎片/误读）
  let calLo = -Infinity;
  let calHi = Infinity;
  if (calibrated) {
    const vals = calibrated.ticks.map((t) => t.value);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const pad = (hi - lo) * 0.15;
    calLo = lo - pad;
    calHi = hi + pad;
  }
  const plausibleLabelValue = (item: FuseOcrItem): boolean =>
    item.value === null || (item.value >= calLo && item.value <= calHi);
  if (multiSeries) {
    const cands: { si: number; pi: number; item: FuseOcrItem; score: number }[] = [];
    seriesPoints.forEach((pts, si) => {
      pts.forEach((point, pi) => {
        for (const item of labelItems) {
          if (!plausibleLabelValue(item)) continue;
          const icx = item.bbox.x + item.bbox.width / 2;
          const icy = item.bbox.y + item.bbox.height / 2;
          const dx = Math.abs(icx - point.x);
          const dy = icy - point.y;
          if (dx > Math.max(14, spacing * 0.32)) continue;
          if (dy > 4 || dy < -24) continue;
          cands.push({ si, pi, item, score: dx + Math.abs(dy) * 0.6 });
        }
      });
    });
    cands.sort((a, b) => a.score - b.score);
    const usedPoint = new Set<string>();
    const usedItem = new Set<FuseOcrItem>();
    for (const c of cands) {
      const key = `${c.si}:${c.pi}`;
      if (usedPoint.has(key) || usedItem.has(c.item)) continue;
      usedPoint.add(key);
      usedItem.add(c.item);
      labelMaps[c.si]!.set(c.pi, c.item);
    }
  }

  const toPoints = (pts: FuseLinePointGeo[], si = 0): PointIR[] =>
    pts.map((point, index) => {
      let label: FuseOcrItem | null = multiSeries ? (labelMaps[si]?.get(index) ?? null) : null;
      let bestScore = Infinity;
      for (const item of multiSeries ? [] : labelItems) {
        const icx = item.bbox.x + item.bbox.width / 2;
        const icy = item.bbox.y + item.bbox.height / 2;
        const dx = Math.abs(icx - point.x);
        const dy = icy - point.y;
        if (dx > Math.max(14, spacing * 0.32)) continue;
        if (multiSeries) {
          // 多系列的数据标注压在圆点中心（气泡内数字）或紧贴点上方
          if (dy > 4 || dy < -24) continue;
        } else if (dy > -2 || dy < -28) {
          // 单系列：数据标签画在点上方（约 10–20px）；不用对称距离，避免把点下方/侧面的 OCR 噪声当标签
          continue;
        }
        const score = multiSeries ? dx + Math.abs(dy) * 0.6 : dx + Math.abs(dy + 10);
        if (score < bestScore) {
          bestScore = score;
          label = item;
        }
      }

      const flags: string[] = [];
      let value: number | null = null;
      let source: PointIR["source"] = "geometry";
      let confidence = 0.5;

      if (calibrated || rightCal) {
        const geoLeft = calibrated
          ? roundToStep(applyCalibration(calibrated.reg, point.y), calibrated.step)
          : null;
        const geoRight = rightCal
          ? roundToStep(applyCalibration(rightCal.reg, point.y), rightCal.step)
          : null;
        // 双轴归属：左轴缺刻度时只能用右轴；否则按图上标签更接近哪组刻度判定（右轴误差 ≤2% 且小于左轴）
        let onRight = false;
        if (geoLeft === null && geoRight !== null) {
          onRight = true;
        } else if (geoLeft !== null && geoRight !== null && label && label.value !== null) {
          const relL = Math.abs(geoLeft - label.value) / Math.max(Math.abs(label.value), 1e-6);
          const relR = Math.abs(geoRight - label.value) / Math.max(Math.abs(label.value), 1e-6);
          if (relR <= 0.02 && relR < relL) onRight = true;
        }
        const geoValue = (onRight ? geoRight : geoLeft) as number | null;
        if (geoValue !== null) {
          value = geoValue;
          source = "geometry";
          confidence = 0.85;
          if (label && label.value !== null) {
            const diff = Math.abs(geoValue - label.value);
            const rel = diff / Math.max(Math.abs(label.value), Math.abs(geoValue), 1e-6);
            // 同折线图：末位精度内（|差| ≤ 1 个标注单位）或 2% 内采信印刷标签
            if (diff <= labelPrecisionUnit(label.text) + 1e-9 || rel <= 0.02) {
              value = label.value;
              source = "fused";
              confidence = Math.min(CONFIDENCE_MAX, 0.85 + 0.1);
            } else if (rel <= 0.08) {
              flags.push("label_soft");
              confidence = 0.68;
            } else {
              flags.push("label_mismatch");
              confidence = 0.425;
            }
          }
        }
        if (onRight) flags.push("right_axis");
      } else {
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

      const pointIr: PointIR = {
        index,
        value,
        pixel: {
          x: Math.min(1, Math.max(0, point.x / imageWidth)),
          y: Math.min(1, Math.max(0, point.y / imageHeight)),
        },
        source,
        confidence,
      };
      const textLabel = labels[index];
      if (textLabel) pointIr.label = textLabel;
      if (label) pointIr.valueText = label.text;
      if (flags.length) pointIr.flags = flags;
      return pointIr;
    });

  const points = toPoints(rawPoints);
  const series = seriesPoints.map((pts, i) => ({
    id: `s${i + 1}`,
    kind: "line" as const,
    points: i === 0 ? points : toPoints(pts, i),
  }));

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
  if (unit) yAxis.unit = { text: unit, source: "ocr", confidence: 0.85 };

  const allYears = points.map((p) => (p.label ? isYearLabel(p.label) : null));
  const isTime = allYears.every((y) => y !== null);
  const xAxis: AxisIR = {
    kind: isTime ? "time" : "category",
    ticks: points.map((p, i) => ({
      value: i,
      label: p.label ?? String(i + 1),
      pixel: p.pixel.x,
    })),
    calibrated: points.every((p) => Boolean(p.label)),
  };

  const result: ChartIR = {
    version: CHART_IR_VERSION,
    id: input.id ?? `chart-${input.imageHash.slice(0, 8)}`,
    source: { imageHash: input.imageHash, width: imageWidth, height: imageHeight },
    chartType: "line",
    typeConfidence: 0.88,
    xAxis,
    yAxis,
    series,
    verification: {
      status: "pass",
      checks: [],
      conflicts: [],
      overallConfidence: points.reduce((m, p) => Math.min(m, p.confidence), 1),
    },
  };
  if (rightCal) {
    result.yAxisRight = {
      kind: rightCal.reg.log ? "log" : "linear",
      ticks: rightCal.ticks,
      calibrated: true,
      calibSource: "ticks",
    };
  }
  // 右轴刻度已标定时不再写 unsupported；只有检测到右轴但标定时失败才明示
  if (rightAxis && !rightCal) result.unsupported = ["dual-axis"];
  if (title) result.title = title;
  return result;
}

/** 从文本中提取百分比与名称：「研发 40%」→ { percent: 40, label: "研发" }。 */
export function parsePercentLabel(text: string): { percent: number | null; label: string } {
  const normalized = text.replace(/％/g, "%").replace(/，/g, ",").trim();
  const match = /(-?\d+(?:\.\d+)?)\s*%/.exec(normalized);
  if (!match) {
    // 纯名称（不含数字）才作为标签
    return { percent: null, label: /\d/.test(normalized) ? "" : normalized };
  }
  const percent = Number(match[1]);
  const label = normalized
    .replace(match[0], "")
    .replace(/[%％]/g, " ")
    .replace(/^[\s:：·\-—]+|[\s:：·\-—,]+$/g, "")
    .trim();
  return { percent: Number.isFinite(percent) ? percent : null, label };
}

function angleOf(cx: number, cy: number, px: number, py: number): number {
  const raw = (Math.atan2(px - cx, -(py - cy)) * 180) / Math.PI;
  return (raw + 360) % 360;
}

function sliceAtAngle(slice: FusePieSliceGeo, angle: number): boolean {
  // 起始角可能为负（跨 0° 合并的扇区），按模 360 的相对偏移判断
  const sweep = slice.endAngle - slice.startAngle;
  let d = (angle - slice.startAngle) % 360;
  if (d < -1e-6) d += 360;
  return d >= -1e-6 && d <= sweep + 1e-6;
}

/**
 * A+B 融合（手册 §13.4）→ 饼图 Chart-IR。
 * 扇区占比以几何角度为主（角度/360×100），图上百分比标签用于一致性核验：
 * ≤2 个百分点 fused；2–5 label_soft；>5 label_mismatch（置信度减半）。
 */
export function fusePieChart(input: FusePieInput): ChartIR {
  const { geo, ocr } = input;
  const { imageWidth, imageHeight, cx, cy, radius } = geo;
  if (imageWidth <= 0 || imageHeight <= 0) throw new Error("fusePieChart: 图像尺寸无效");
  const sortedSlices = geo.slices
    .map((s) => ({ startAngle: s.startAngle, endAngle: s.endAngle }))
    .sort((a, b) => a.startAngle - b.startAngle);
  // 扇区按「12 点方向顺时针」排：起始边界离 0°（正上方）最近的那块排在队首。
  // 顶部分界刚好偏到 0° 左侧时（如透视/轻微倾斜使 0° 落进首块内部），按角度直接排序
  // 会把首块甩到队尾，图例按序号对齐会整体错位一档。
  let firstIdx = 0;
  let firstDist = 360;
  sortedSlices.forEach((s, i) => {
    const a = ((s.startAngle % 360) + 360) % 360;
    const d = Math.min(a, 360 - a);
    if (d < firstDist) {
      firstDist = d;
      firstIdx = i;
    }
  });
  const rawSlices = [...sortedSlices.slice(firstIdx), ...sortedSlices.slice(0, firstIdx)];
  if (rawSlices.length < 2) throw new Error("fusePieChart: 至少需要 2 个扇区");
  // 饼图百分比标注：Tesseract 对压在扇区/描边上的小字常给出正确文字但极低行置信度
  // （外部集 0527 的「35.29%」文字正确、confidence=0.00）。只要文本是「数字+%」的明确百分比，
  // 就保留为候选；是否采信仍由几何角度交叉核验决定（差 ≤2 采信标签、差 >5 报冲突）。
  const usable = ocr.filter(
    (item) =>
      item.confidence >= MIN_OCR_CONF ||
      /^[,.;:，。：；、]*\s*\d{1,3}(?:\.\d+)?\s*[%％]$/.test(item.text.trim()),
  );

  interface Annotated {
    item: FuseOcrItem;
    percent: number | null;
    labelText: string;
    sliceIndex: number | null;
    radial: number;
    angle: number;
  }
  const annotated: Annotated[] = usable.map((item) => {
    const ix = item.bbox.x + item.bbox.width / 2;
    const iy = item.bbox.y + item.bbox.height / 2;
    const angle = angleOf(cx, cy, ix, iy);
    const radial = Math.hypot(ix - cx, iy - cy) / Math.max(1, radius);
    let sliceIndex: number | null = null;
    rawSlices.forEach((s, i) => {
      if (sliceIndex === null && sliceAtAngle(s, angle)) sliceIndex = i;
    });
    if (radial > 1.15 || radial < 0.05) sliceIndex = null;
    const parsed = parsePercentLabel(item.text);
    let percent = parsed.percent;
    let labelText = parsed.label;
    if (percent === null && item.value !== null && sliceIndex !== null) {
      // 没有 % 号的裸数字只在很像百分比时采信：两位以上整数或带小数；单个数字碎片
      // （OCR 常把「37.3%」/「14.52%」读成孤立的 7、4、2）不是百分比标注，
      // 否则会被当成扇区标签制造假冲突（外部集 1636/1847/1948/2600 的失败均源于此）。
      const raw = item.text.trim();
      const yearLike = isYearLabel(raw) !== null;
      const bare = /^\d{1,3}(?:\.\d+)?$/.test(raw);
      const credible = raw.includes(".") || item.value >= 10;
      if (!yearLike && bare && credible && item.value >= 0 && item.value <= 100) {
        percent = item.value;
        labelText = labelText || "";
      }
    }
    return { item, percent, labelText, sliceIndex, radial, angle };
  });

  // 图例行：饼外同一行里的「色块 + 名称片段 + 百分比」常被 OCR 拆成多个块，
  // 按纵向中心聚成行，拼出名称与百分比，供扇区按百分比配对名称。
  interface LegendEntry {
    percent: number;
    name: string;
    cy: number;
    percentItem: Annotated;
  }
  const external = annotated
    .filter((a) => a.sliceIndex === null && a.radial > 0.95)
    .sort(
      (a, b) => a.item.bbox.y + a.item.bbox.height / 2 - (b.item.bbox.y + b.item.bbox.height / 2),
    );
  const legendEntries: LegendEntry[] = [];
  let legendRowConflicts = false;
  {
    const rows: Annotated[][] = [];
    for (const a of external) {
      const cy = a.item.bbox.y + a.item.bbox.height / 2;
      const row = rows[rows.length - 1];
      if (row) {
        const mean =
          row.reduce((sum, x) => sum + x.item.bbox.y + x.item.bbox.height / 2, 0) / row.length;
        if (Math.abs(cy - mean) <= 9) {
          row.push(a);
          continue;
        }
      }
      rows.push([a]);
    }
    for (const row of rows) {
      if (row.filter((a) => a.percent !== null).length > 1) legendRowConflicts = true;
      const percentItem = row.find((a) => a.percent !== null);
      if (!percentItem) continue;
      let nameItems = row
        .filter((a) => a.percent === null && a.labelText.length > 0 && !/\d/.test(a.labelText))
        .sort((a, b) => a.item.bbox.x - b.item.bbox.x);
      if (nameItems.length > 0) {
        // 图例色块常被 OCR 读成方块字或乱码字母（B / 国 / © / mE / OB），位于行首：
        // 若行内有中文名称，丢掉第一个汉字之前的所有前缀碎片
        const firstCjk = nameItems.findIndex((a) => /[\u3400-\u9fff]/.test(a.labelText));
        if (firstCjk > 0) nameItems = nameItems.slice(firstCjk);
        if (nameItems.length > 0) {
          const first = nameItems[0]!;
          const text = first.item.text.trim();
          const w = first.item.bbox.width;
          const h = first.item.bbox.height;
          const square = w > 0 && h > 0 && w / h >= 0.7 && w / h <= 1.5 && w <= 24;
          const symbol = !/[\p{L}\p{N}]/u.test(text) || /[©®™•·]/.test(text);
          if (
            symbol ||
            (square && Array.from(text).length === 1 && nameItems.length > 1 && firstCjk <= 0)
          ) {
            nameItems = nameItems.slice(1);
          }
        }
      }
      const name = nameItems.map((a) => a.labelText).join("");
      const cy = percentItem.item.bbox.y + percentItem.item.bbox.height / 2;
      legendEntries.push({
        percent: percentItem.percent as number,
        name,
        cy,
        percentItem,
      });
    }
  }

  const { title } = extractTitle(
    ocr.filter((item) => item.confidence >= 0.05),
    cy - radius - 4,
    imageWidth,
    cx - radius * 0.8,
  );

  const usedLegend = new Set<number>();
  const geoValues = rawSlices.map(
    (slice) => Math.round((Math.max(0, slice.endAngle - slice.startAngle) / 360) * 1000) / 10,
  );

  // 图例与扇区顺序对齐：饼图图例通常自上而下按扇区顺时针顺序排列。
  // 当图例行数与扇区数相同且逐行百分比都在合理范围（≤30 个百分点）内，直接按序号配对——
  // 即使某块标注被放大（故障图），也不会去抢相邻扇区的标注。
  const rowForSlice: (number | null)[] = rawSlices.map(() => null);
  if (!legendRowConflicts && legendEntries.length === rawSlices.length) {
    const aligned = legendEntries.every(
      (entry, i) => Math.abs(entry.percent - (geoValues[i] as number)) <= 30,
    );
    if (aligned) {
      legendEntries.forEach((_, i) => {
        rowForSlice[i] = i;
      });
    }
  }

  // 百分比候选分配：扇区内部标签按所属扇区直接归属；其余未定的扇区按序号对齐图例行，
  // 无法对齐时再与图例百分比按「差值最小者优先、每条图例只能用一次」全局配对。
  const percentCandidates: (Annotated | null)[] = rawSlices.map((_, index) => {
    // 图例与扇区已按序号对齐时，图例行（漂白遍 OCR 更干净）优先，
    // 避免扇区内被误读的低置信碎片（如「16%」读成「1%」）顶掉正确标注
    const row = rowForSlice[index];
    let inside: Annotated | null = null;
    let insideDiff = Infinity;
    for (const a of annotated) {
      if (a.percent === null || a.sliceIndex !== index) continue;
      const diff = Math.abs(a.percent - (geoValues[index] as number));
      if (diff <= 30 && diff < insideDiff) {
        insideDiff = diff;
        inside = a;
      }
    }
    if (row !== null && row !== undefined) {
      const legendItem = legendEntries[row]!.percentItem;
      // 图例百分比若与几何明显冲突（如「10%」被读成「1%」），而扇区内标签与几何吻合，则改信扇区内标签
      const legendDiff = Math.abs((legendItem.percent as number) - (geoValues[index] as number));
      if (legendDiff > 5 && inside && insideDiff <= 5) return inside;
      return legendItem;
    }
    return inside;
  });
  {
    // 饼外标注：不能只按「图例行」分组——环绕饼图排布的标注常有两三个落在同一水平行，
    // 按行分组会把它们并成一条并丢掉其余百分比。这里直接按「标注中心相对圆心的方向」
    // 与扇区角度区间配对（环绕标注基本位于所属扇区外侧），角度相同再用百分比差值打破平局；
    // 完全配不上的再按百分比最接近兜底（例如竖直图例列）。
    const externalPercents = annotated.filter((a) => a.percent !== null && a.sliceIndex === null);
    const usedCandidates = new Set<Annotated>();
    const takenSlices = new Set<number>();
    for (let index = 0; index < rawSlices.length; index += 1) {
      if (percentCandidates[index]) {
        takenSlices.add(index);
        usedCandidates.add(percentCandidates[index]!);
      }
    }
    const wrapDiff = (d: number): number => Math.abs(((((d + 540) % 360) + 360) % 360) - 180);
    const angleDistance = (slice: FusePieSliceGeo, angle: number): number => {
      if (sliceAtAngle(slice, angle)) return 0;
      return Math.min(wrapDiff(angle - slice.startAngle), wrapDiff(angle - slice.endAngle));
    };
    // 几何被灰阶/花纹噪声切得过碎（扇区数明显多于饼外标注数）时，角度位置不可靠：
    // 此时只接受百分比与几何差 ≤5 的配对，避免把远处标注硬配到噪声小段上制造假冲突
    // （此时缺标注由 label_missing 如实提示；正常扇区数时仍按角度优先、可报告外部错标）。
    const overSegmented = rawSlices.length > Math.max(2, Math.ceil(externalPercents.length * 1.5));
    const maxPairDiff = overSegmented ? 5 : 20;
    const percentWeight = overSegmented ? 2 : 0.5;
    const anglePairs: { slice: number; item: Annotated; cost: number }[] = [];
    for (let index = 0; index < rawSlices.length; index += 1) {
      if (takenSlices.has(index)) continue;
      const slice = rawSlices[index]!;
      for (const a of externalPercents) {
        if (usedCandidates.has(a)) continue;
        const angD = angleDistance(slice, a.angle);
        if (angD > 75) continue;
        const pDiff = Math.abs((a.percent as number) - (geoValues[index] as number));
        if (pDiff > maxPairDiff) continue;
        anglePairs.push({ slice: index, item: a, cost: angD + pDiff * percentWeight });
      }
    }
    anglePairs.sort((a, b) => a.cost - b.cost || a.slice - b.slice);
    for (const pair of anglePairs) {
      if (takenSlices.has(pair.slice) || usedCandidates.has(pair.item)) continue;
      percentCandidates[pair.slice] = pair.item;
      usedCandidates.add(pair.item);
      takenSlices.add(pair.slice);
    }
    const leftoverPairs: { slice: number; item: Annotated; diff: number }[] = [];
    for (let index = 0; index < rawSlices.length; index += 1) {
      if (takenSlices.has(index)) continue;
      for (const a of externalPercents) {
        if (usedCandidates.has(a)) continue;
        const diff = Math.abs((a.percent as number) - (geoValues[index] as number));
        if (diff <= maxPairDiff) leftoverPairs.push({ slice: index, item: a, diff });
      }
    }
    leftoverPairs.sort((a, b) => a.diff - b.diff || a.slice - b.slice);
    for (const pair of leftoverPairs) {
      if (takenSlices.has(pair.slice) || usedCandidates.has(pair.item)) continue;
      percentCandidates[pair.slice] = pair.item;
      usedCandidates.add(pair.item);
      takenSlices.add(pair.slice);
    }
  }

  /** 扇区内部若只有名称（无百分比），只接受像中文名称的项，避免把误读的百分号当名称。 */
  const insideNameAt = (index: number, exclude: Annotated | null): Annotated | null => {
    for (const a of annotated) {
      if (a === exclude || a.sliceIndex !== index) continue;
      if (!a.labelText || !/[\u3400-\u9fff]/.test(a.labelText)) continue;
      if (a.labelText.length > 12 || a.item.confidence < 0.5) continue;
      return a;
    }
    return null;
  };

  const points: PointIR[] = rawSlices.map((slice, index) => {
    const geoValue = geoValues[index] as number;
    const flags: string[] = [];
    const percentCandidate = percentCandidates[index] ?? null;

    let labelText = "";
    let value: number | null = geoValue;
    let source: PointIR["source"] = "geometry";
    let confidence = 0.85;
    let valueText: string | undefined;

    if (percentCandidate) {
      valueText = percentCandidate.item.text;
      labelText = percentCandidate.labelText;
      const diff = Math.abs((percentCandidate.percent as number) - geoValue);
      if (diff <= 2) {
        // 几何角度有 ±1–2 个百分点抖动（JPEG/偏色让扇区边缘像素漂移），
        // 标签与几何一致时采用整数标签值，避免 24.6 这类小数累积误差
        value = percentCandidate.percent;
        source = "fused";
        confidence = Math.min(CONFIDENCE_MAX, 0.85 + 0.1);
      } else if (diff <= 5) {
        flags.push("label_soft");
        confidence = 0.68;
      } else {
        flags.push("label_mismatch");
        confidence = 0.425;
      }
      // 若百分比候选来自图例行（带名称），直接用同一行名称，最可靠
      const ownLegendIndex = legendEntries.findIndex(
        (entry) => entry.percentItem === percentCandidate,
      );
      if (ownLegendIndex >= 0 && !usedLegend.has(ownLegendIndex)) {
        const ownName = legendEntries[ownLegendIndex]!.name;
        if (ownName) {
          labelText = ownName;
          usedLegend.add(ownLegendIndex);
        }
      }
    } else {
      flags.push("ocr_missing");
      confidence = 0.8;
    }
    // 图例按序号对齐的扇区：即使百分比来自扇区内部标签，也用对齐行的名称
    const alignedRow = rowForSlice[index];
    if (
      !labelText &&
      alignedRow !== null &&
      alignedRow !== undefined &&
      !usedLegend.has(alignedRow)
    ) {
      const alignedName = legendEntries[alignedRow]!.name;
      if (alignedName) {
        labelText = alignedName;
        usedLegend.add(alignedRow);
      }
    }

    // 名称补全：扇区内像名称的文字 → 图例行名称（按百分比与几何值配对）
    if (!labelText) {
      const insideName = insideNameAt(index, percentCandidate);
      if (insideName) labelText = insideName.labelText;
    }
    if (!labelText) {
      const anchorPercent = percentCandidate?.percent ?? null;
      const anchorLegendIndex = percentCandidate
        ? legendEntries.findIndex((entry) => entry.percentItem === percentCandidate)
        : -1;
      let bestIdx = -1;
      let bestScore = Infinity;
      legendEntries.forEach((entry, i) => {
        if (usedLegend.has(i) || !entry.name) return;
        if (Math.abs(entry.percent - geoValue) > 8) return;
        const pDiff =
          anchorPercent === null
            ? Math.abs(entry.percent - geoValue)
            : Math.abs(entry.percent - anchorPercent);
        if (anchorPercent !== null && pDiff > 8) return;
        // 与扇区百分比候选同一图例行（名称曾在行首被当成色块剔除时仍能对上比例）
        const sameRowBonus = i === anchorLegendIndex ? -1 : 0;
        const score = pDiff * 10 + Math.abs(entry.percent - geoValue) + sameRowBonus;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      });
      if (bestIdx >= 0) {
        labelText = legendEntries[bestIdx]!.name;
        usedLegend.add(bestIdx);
      }
    }

    const midAngle = ((slice.startAngle + slice.endAngle) / 2) * (Math.PI / 180);
    const px = cx + Math.sin(midAngle) * radius * 0.62;
    const py = cy - Math.cos(midAngle) * radius * 0.62;

    const point: PointIR = {
      index,
      value,
      pixel: {
        x: Math.min(1, Math.max(0, px / imageWidth)),
        y: Math.min(1, Math.max(0, py / imageHeight)),
      },
      source,
      confidence,
    };
    if (labelText) point.label = labelText;
    if (valueText) point.valueText = valueText;
    if (flags.length) point.flags = flags;
    return point;
  });

  const result: ChartIR = {
    version: CHART_IR_VERSION,
    id: input.id ?? `chart-${input.imageHash.slice(0, 8)}`,
    source: { imageHash: input.imageHash, width: imageWidth, height: imageHeight },
    chartType: "pie",
    typeConfidence: 0.9,
    pie: {
      center: {
        x: Math.min(1, Math.max(0, cx / imageWidth)),
        y: Math.min(1, Math.max(0, cy / imageHeight)),
      },
      radius: radius / imageWidth,
      slices: rawSlices,
    },
    series: [{ id: "s1", kind: "pie", points }],
    verification: {
      status: "pass",
      checks: [],
      conflicts: [],
      overallConfidence: points.reduce((m, p) => Math.min(m, p.confidence), 1),
    },
  };
  if (title) result.title = title;
  return result;
}
