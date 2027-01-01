import type { ChartType } from "@chartear/ir";

export interface PixelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GeoBarSegment {
  /** 段顶（图像像素，y 向下）。 */
  yTop: number;
  /** 段底（图像像素，y 向下，不含）。 */
  yBottom: number;
}

export interface GeoBar {
  x0: number;
  x1: number;
  yTop: number;
  yBottom: number;
  /** 堆叠柱各段（自上而下）；普通单段柱无此字段。 */
  segments?: GeoBarSegment[];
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

export interface GeoPieSlice {
  /** 角度制：0 = 12 点方向，顺时针递增，范围 [0, 360)。 */
  startAngle: number;
  endAngle: number;
}

export interface GeoPie {
  cx: number;
  cy: number;
  radius: number;
  slices: GeoPieSlice[];
}

/** A 路输出（手册 §11.4 / §13.1）。bars / points / plotBox 使用图像像素坐标。 */
export interface GeoResult {
  chartType: ChartType;
  imageWidth: number;
  imageHeight: number;
  plotBox: PixelBox | null;
  bars: GeoBar[];
  points: GeoPoint[];
  slices: GeoPieSlice[];
  axisPixels: GeoTickPixel[];
  /** 饼图几何（仅 chartType === "pie" 时给出）。 */
  pie?: GeoPie;
  /** 柱状图：柱身上方紧贴另一段同宽实心块（堆叠柱），仅读到最底一段。 */
  stacked?: boolean;
  /** 柱状图：横向条形图（条从左侧基线向右或从右侧基线向左伸出）。 */
  horizontal?: boolean;
  /** 折线图：逐列中心线（x 递增，已向两侧续接），供融合层按横轴类目位置重采样。 */
  trace?: GeoPoint[];
  /** 折线图：多系列拆分结果（颜色/灰度聚类，至少 2 条才给出）。 */
  series?: GeoLineSeries[];
}

/** 折线图的一条系列（多系列拆分时使用）：图像像素坐标。 */
export interface GeoLineSeries {
  points: GeoPoint[];
  /** 逐列中心线（x 递增，已向两侧续接）。 */
  trace: GeoPoint[];
  /** 线条主色（RGB 0–255）。 */
  color: [number, number, number];
}

interface Component {
  id: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  area: number;
}

interface LabeledComponents {
  comps: Component[];
  labels: Int32Array;
}

function labelComponents(mask: Uint8Array, width: number, height: number): LabeledComponents {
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
    comps.push({ id, x0, y0, x1, y1, area });
  }
  return { comps, labels };
}

/**
 * 分组柱拆列：同组不同系列的柱紧挨在一起时，饱和色掩膜把它们连成一个连通域。
 * 对「宽而实」的连通域逐列取中位色，在颜色突变处切出 1px 缺口再重新连通标记，
 * 让每组里的各根柱成为独立实心块，交给 pickBars 正常成簇。
 */
function splitMultiColorColumns(
  satMask: Uint8Array,
  labeled: LabeledComponents,
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): LabeledComponents {
  const splitCols: number[] = [];
  for (const comp of labeled.comps) {
    const cw = comp.x1 - comp.x0 + 1;
    const ch = comp.y1 - comp.y0 + 1;
    if (cw < 18 || ch < 15) continue;
    const fill = comp.area / (cw * ch);
    if (fill < 0.42 || fill > 0.98) continue;
    const colColor = new Map<number, [number, number, number]>();
    for (let x = comp.x0; x <= comp.x1; x += 1) {
      const rs: number[] = [];
      const gs: number[] = [];
      const bs: number[] = [];
      for (let y = comp.y0; y <= comp.y1; y += 1) {
        if (labeled.labels[y * width + x] !== comp.id) continue;
        const o = (y * width + x) * 4;
        rs.push(data[o] ?? 255);
        gs.push(data[o + 1] ?? 255);
        bs.push(data[o + 2] ?? 255);
      }
      if (rs.length === 0) continue;
      const mid = (arr: number[]): number => {
        arr.sort((a, b) => a - b);
        return arr[arr.length >> 1] ?? 255;
      };
      colColor.set(x, [mid(rs), mid(gs), mid(bs)]);
    }
    const meanColor = (xa: number, xb: number): [number, number, number] | null => {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let x = xa; x <= xb; x += 1) {
        const c = colColor.get(x);
        if (!c) continue;
        r += c[0];
        g += c[1];
        b += c[2];
        n += 1;
      }
      return n > 0 ? [r / n, g / n, b / n] : null;
    };
    for (let x = comp.x0 + 4; x <= comp.x1 - 3; x += 1) {
      const left = meanColor(x - 3, x - 1);
      const right = meanColor(x, x + 2);
      if (!left || !right) continue;
      const d = Math.hypot(left[0] - right[0], left[1] - right[1], left[2] - right[2]);
      if (d > 48) splitCols.push(x);
    }
  }
  if (splitCols.length === 0) return labeled;
  const mask = new Uint8Array(satMask);
  for (const x of splitCols) {
    for (let y = 0; y < height; y += 1) {
      if (labeled.labels[y * width + x] !== undefined && labeled.labels[y * width + x]! >= 0) {
        mask[y * width + x] = 0;
      }
    }
  }
  return labelComponents(mask, width, height);
}

function pickBars(
  comps: Component[],
  width: number,
  height: number,
  bottomTol?: number,
): { bars: GeoBar[]; stacked: boolean } {
  const clusterTol = bottomTol ?? 5;
  // 先按实心（填充率 ≥0.72）找；找不到再放宽到彩铅/斜线填充手绘柱（填充率常 0.55–0.7），
  // 放宽轮额外要求同簇柱宽一致且互不重叠，避免把大号文字/装饰碎块当柱。
  let bestResult: { bars: GeoBar[]; stacked: boolean } | null = null;
  for (const minFill of [0.72, 0.55]) {
    const relaxed = minFill < 0.72;
    const solids = comps.filter((c) => {
      const cw = c.x1 - c.x0 + 1;
      const ch = c.y1 - c.y0 + 1;
      if (cw < 7 || ch < 15 || c.area < 80) return false;
      if (c.area / (cw * ch) < minFill) return false;
      if (c.x0 <= 0 || c.y0 <= 0 || c.x1 >= width - 1 || c.y1 >= height - 1) return false;
      return ch >= cw * 0.5;
    });
    if (solids.length < 2) continue;

    // 按底边分组（容差 5px），取成员最多的一组为同一系列柱
    const sorted = [...solids].sort((a, b) => a.y1 - b.y1);
    const clusters: Component[][] = [];
    for (const c of sorted) {
      const last = clusters[clusters.length - 1];
      if (last) {
        const mean = last.reduce((s, m) => s + m.y1, 0) / last.length;
        if (Math.abs(c.y1 - mean) <= clusterTol) {
          last.push(c);
          continue;
        }
      }
      clusters.push([c]);
    }
    // 同成员数时取底边最靠下的一组：堆叠柱各段成簇数量相同，真正的基线簇在下方
    const meanBottom = (list: Component[]) => list.reduce((s, m) => s + m.y1, 0) / list.length;
    // 小方块不是柱：折线图的圆点/方块数据标记、图例色块、加粗文字字形都会满足「实心块」条件，
    // 它们共享同一基线时成簇，但整簇高度相对图高很小（标记与字形 ~15–35px，真柱通常占图高 20%+）。
    // 逐簇检查，跳过这种伪柱簇，取下一个候选。
    const isBarCluster = (list: Component[]): boolean => {
      if (list.length < 2) return false;
      const hs = list.map((c) => c.y1 - c.y0 + 1).sort((a, b) => a - b);
      const medianH = hs[Math.floor(hs.length / 2)] ?? 0;
      const maxH = hs[hs.length - 1] ?? 0;
      if (maxH < Math.max(24, height * 0.12) || medianH < Math.max(18, height * 0.08)) {
        return false;
      }
      if (relaxed) {
        const ws = list.map((c) => c.x1 - c.x0 + 1);
        if (Math.max(...ws) / Math.min(...ws) > 1.6) return false;
        const xs = [...list].sort((a, b) => a.x0 - b.x0);
        for (let i = 1; i < xs.length; i += 1) {
          if (xs[i]!.x0 <= xs[i - 1]!.x1) return false;
        }
      }
      return true;
    };
    const best =
      clusters
        .sort((a, b) => b.length - a.length || meanBottom(b) - meanBottom(a))
        .find(isBarCluster) ?? [];
    if (best.length < 2) continue;
    // 堆叠柱：底段同底线成柱簇，上方各段与底段同 x 范围、紧贴在底段顶边之上（是另一个实心块）。
    // 逐根柱沿上方把各段串起来，重建整柱外框并记录自上而下的各段。
    const bestIds = new Set(best.map((c) => c.id));
    const chains = new Map<number, Component[]>();
    for (const c of best) {
      const cw = c.x1 - c.x0 + 1;
      const chain: Component[] = [c];
      const used = new Set<number>([c.id]);
      let top = c.y0;
      for (;;) {
        const upper = solids
          .filter((s) => {
            if (used.has(s.id) || bestIds.has(s.id)) return false;
            const overlap = Math.min(c.x1, s.x1) - Math.max(c.x0, s.x0) + 1;
            if (overlap < cw * 0.65) return false;
            // 上方段的底边 s.y1 紧贴当前段顶边 top（允许 0–8px 缝隙/描边）
            const gap = top - s.y1;
            return gap >= -2 && gap <= 8;
          })
          .sort((a, b) => b.y1 - a.y1)[0];
        if (!upper) break;
        chain.push(upper);
        used.add(upper.id);
        top = upper.y0;
      }
      chains.set(c.id, chain);
    }
    const stackedCount = [...chains.values()].filter((chain) => chain.length >= 2).length;
    const stacked = stackedCount >= Math.max(2, Math.ceil(best.length * 0.5));
    const result = {
      bars: best
        .map((c) => {
          const chain = stacked ? (chains.get(c.id) ?? [c]) : [c];
          const top = Math.min(...chain.map((s) => s.y0));
          const bar: GeoBar = { x0: c.x0, x1: c.x1 + 1, yTop: top, yBottom: c.y1 + 1 };
          if (stacked && chain.length >= 2) {
            bar.segments = [...chain]
              .sort((a, b) => a.y0 - b.y0)
              .map((s) => ({ yTop: s.y0, yBottom: s.y1 + 1 }));
          }
          return bar;
        })
        .sort((a, b) => a.x0 - b.x0),
      stacked,
    };
    // 严格轮（填充率 ≥0.72）找到后不直接返回：若放宽轮（≥0.55 且同簇柱宽一致、互不重叠）
    // 能多找回填充率略低的真柱（如深色海报渐变柱 0.68），取柱数更多的一轮。
    if (!bestResult || result.bars.length > bestResult.bars.length) bestResult = result;
  }
  return bestResult ?? { bars: [], stacked: false };
}

/**
 * 深色背景亮柱：海报/信息图风格（深蓝底亮色渐变柱）里柱是比背景亮的实心块，
 * 而亮柱底部常随渐变淡出、底边高度参差不齐。整图偏暗（亮度中位数 < 110）时，
 * 用亮度 Otsu 阈值取亮区连通域，底边聚类容差按图高放宽（9%），再复用 pickBars 校验。
 */
function pickBrightBars(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): GeoBar[] {
  const total = width * height;
  const lum = new Uint8Array(total);
  const hist = new Float64Array(256);
  let valid = 0;
  for (let i = 0; i < total; i += 1) {
    const o = i * 4;
    if (data[o + 3]! < 16) continue;
    const l = Math.round(0.299 * data[o]! + 0.587 * data[o + 1]! + 0.114 * data[o + 2]!);
    lum[i] = l;
    hist[l]! += 1;
    valid += 1;
  }
  if (valid === 0) return [];
  let half = valid / 2;
  let median = 255;
  for (let t = 0; t < 256; t += 1) {
    half -= hist[t]!;
    if (half <= 0) {
      median = t;
      break;
    }
  }
  if (median >= 110) return [];
  let sumAll = 0;
  for (let t = 0; t < 256; t += 1) sumAll += t * hist[t]!;
  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let otsu = 128;
  for (let t = 0; t < 256; t += 1) {
    wB += hist[t]!;
    if (wB === 0) continue;
    const wF = valid - wB;
    if (wF <= 0) break;
    sumB += t * hist[t]!;
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > maxVar) {
      maxVar = v;
      otsu = t;
    }
  }
  const mask = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    if (data[i * 4 + 3]! >= 16 && lum[i]! > otsu) mask[i] = 1;
  }
  // 海报高光/背景亮线会把相邻亮柱在顶部连成一个连通域（柱间只隔一条 1–3px 亮线）。
  // 按列亮像素数切开：每列亮像素远低于柱体（< 柱体最大列高的 15%）的列视为柱间空隙/光晕，
  // 置 0 后重新标连通域，避免两根柱被并成一根宽块或整块因填充率过低被丢弃。
  const initial = labelComponents(mask, width, height);
  let splitAny = false;
  for (const comp of initial.comps) {
    const cw = comp.x1 - comp.x0 + 1;
    const ch = comp.y1 - comp.y0 + 1;
    if (cw < 14 || ch < 15 || comp.area < 80) continue;
    const colCounts = new Int32Array(cw);
    let maxCol = 0;
    for (let x = comp.x0; x <= comp.x1; x += 1) {
      let n = 0;
      for (let y = comp.y0; y <= comp.y1; y += 1) {
        if (initial.labels[y * width + x] === comp.id) n += 1;
      }
      colCounts[x - comp.x0] = n;
      if (n > maxCol) maxCol = n;
    }
    if (maxCol < 20) continue;
    const colThr = Math.max(2, Math.floor(maxCol * 0.15));
    for (let x = comp.x0; x <= comp.x1; x += 1) {
      if (colCounts[x - comp.x0]! > colThr) continue;
      for (let y = comp.y0; y <= comp.y1; y += 1) {
        if (initial.labels[y * width + x] === comp.id) {
          mask[y * width + x] = 0;
          splitAny = true;
        }
      }
    }
  }
  const labeled = splitAny ? labelComponents(mask, width, height) : initial;
  return pickBars(labeled.comps, width, height, Math.max(5, Math.round(height * 0.09))).bars;
}

/**
 * 手绘斜线柱（基线以上）：柱体由稀疏斜线/彩铅填充，局部墨迹掩膜里柱和坐标轴、标题、手绘边框
 * 粘成一片，整图密度闭包又会把基线下方的类目文字连进来。改为按基线切分：
 * ① 在局部墨迹掩膜上找基线行（行墨迹量在图宽 15%–72% 之间，排除整宽边框线）；
 * ② 只保留基线上方像素，投影抹掉长横竖线（纵轴线、长网格线）；
 * ③ 密度闭包（half=4, 0.07）把斜线填充合回实心块，去掉被更大块包住 ≥60% 的碎片；
 * ④ 以 3% 图高的底边容差调 pickBars；柱宽下限取 max(12, 4% 图宽)，避免把折线图的数据标记、
 *    刻度竖线当成柱。
 */
function pickProjectionBars(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): GeoBar[] {
  const ink = localInkMask(data, width, height);
  const yLo = Math.round(height * 0.35);
  const yHi = Math.round(height * 0.93);
  let base = -1;
  let best = 0;
  for (let y = yLo; y < yHi; y += 1) {
    let count = 0;
    for (let x = 0; x < width; x += 1) count += ink[y * width + x]!;
    if (count >= width * 0.15 && count <= width * 0.72 && count > best) {
      best = count;
      base = y;
    }
  }
  if (base < 0) return [];
  const cut = new Uint8Array(width * height);
  const stop = Math.max(0, base - 1) * width;
  for (let i = 0; i < stop; i += 1) cut[i] = ink[i]!;
  const stripped = stripGridByProjection(cut, width, height);
  const closed = densityClosed(stripped, width, height, 4, 0.07);
  const labeled = labelComponents(closed, width, height);
  const minW = Math.max(12, Math.round(width * 0.04));
  const cands = labeled.comps.filter((c) => {
    const cw = c.x1 - c.x0 + 1;
    const ch = c.y1 - c.y0 + 1;
    if (cw < minW || ch < 8 || c.area < 60) return false;
    if (c.area / (cw * ch) < 0.45) return false;
    return c.x0 > 1 && c.x1 < width - 2;
  });
  const kept = cands.filter(
    (c) =>
      !cands.some((d) => {
        if (d.id === c.id || d.area <= c.area) return false;
        const cw = c.x1 - c.x0 + 1;
        const ch = c.y1 - c.y0 + 1;
        const ox = Math.min(c.x1, d.x1) - Math.max(c.x0, d.x0) + 1;
        const oy = Math.min(c.y1, d.y1) - Math.max(c.y0, d.y0) + 1;
        return ox >= cw * 0.6 && oy >= ch * 0.6;
      }),
  );
  return pickBars(kept, width, height, Math.max(5, Math.round(height * 0.03))).bars;
}

/**
 * 横向条形图：条是宽扁实心块（宽 ≥ 2×厚），所有条共享一条竖直基线（向右伸出用左边缘、
 * 向左伸出用右边缘对齐），逐行上下分离、厚度一致、长度有差异。
 * 只在竖向柱检测失败后调用，避免抢占正常柱状图。
 */
function pickHorizontalBars(comps: Component[], width: number, height: number): GeoBar[] {
  let found: GeoBar[] = [];
  for (const minFill of [0.72, 0.55]) {
    const relaxed = minFill < 0.72;
    const solids = comps.filter((c) => {
      const cw = c.x1 - c.x0 + 1;
      const ch = c.y1 - c.y0 + 1;
      if (cw < 16 || ch < 3 || c.area < 40) return false;
      if (c.area / (cw * ch) < minFill) return false;
      if (c.x0 <= 0 || c.y0 <= 0 || c.x1 >= width - 1 || c.y1 >= height - 1) return false;
      return cw >= ch * 2;
    });
    if (solids.length < 2) continue;

    // 基线聚类：条的 x0 或 x1 落在同一条竖直线上（容差 8px），取成员最多的一条基线
    const anchors = new Map<number, Component[]>();
    for (const c of solids) {
      for (const edge of [c.x0, c.x1]) {
        const key = Math.round(edge / 4) * 4;
        for (const k of [key - 4, key, key + 4]) {
          const list = anchors.get(k) ?? [];
          if (!list.includes(c)) list.push(c);
          anchors.set(k, list);
        }
      }
    }
    let best: Component[] = [];
    let bestSpread = -1;
    for (const k of anchors.keys()) {
      const members = solids.filter((c) => Math.abs(c.x0 - k) <= 8 || Math.abs(c.x1 - k) <= 8);
      const ys = members.map((c) => c.y0);
      const spread = ys.length ? Math.max(...ys) - Math.min(...ys) : 0;
      if (members.length > best.length || (members.length === best.length && spread > bestSpread)) {
        best = members;
        bestSpread = spread;
      }
    }
    if (best.length < 2) continue;
    const list = [...best].sort((a, b) => a.y0 - b.y0);
    const hs = list.map((c) => c.y1 - c.y0 + 1);
    const ws = list.map((c) => c.x1 - c.x0 + 1);
    // 横向条：厚度（行高）一致才成簇；长度本来就随数值变化，不约束
    if (Math.max(...hs) / Math.min(...hs) > (relaxed ? 2.2 : 2.4)) continue;
    // 条必须逐行分离（不重叠），且整体纵向铺开
    let overlap = false;
    for (let i = 1; i < list.length; i += 1) {
      if (list[i]!.y0 <= list[i - 1]!.y1) overlap = true;
    }
    if (overlap) continue;
    if (list[list.length - 1]!.y1 - list[0]!.y0 < Math.max(24, height * 0.15)) continue;
    if (Math.max(...ws) / Math.min(...ws) < 1.2) continue;
    // 条要有图表级尺度：最长条至少占图宽 15%、中位条占 8%，避免把图例短线/文字碎片当条
    const maxW = Math.max(...ws);
    const medianW = [...ws].sort((a, b) => a - b)[Math.floor(ws.length / 2)] ?? 0;
    if (maxW < Math.max(40, width * 0.15) || medianW < width * 0.08) continue;
    // 两轮都试：放宽轮能多捞回浅色/手绘条时取成员更多的一轮（同簇约束已保证不混入碎片）
    if (list.length > found.length) {
      found = list
        .map((c) => ({ x0: c.x0, x1: c.x1 + 1, yTop: c.y0, yBottom: c.y1 + 1 }))
        .sort((a, b) => a.yTop - b.yTop);
    }
  }
  return found;
}

/**
 * 通过柱身中轴的颜色分层切分堆叠柱：同一根柱从顶到底出现两段以上明显不同的颜色，
 * 每段高度至少占柱高 12% 且 ≥4px，视为一段（各段常紧贴被饱和度掩膜并成一个连通域）。
 * 返回自上而下的各段；不足两段返回 null。
 */
function stackedSegmentsByColor(
  bar: GeoBar,
  data: Uint8ClampedArray | Uint8Array,
  width: number,
): GeoBarSegment[] | null {
  const height = bar.yBottom - bar.yTop;
  if (height < 24) return null;
  // 逐行取柱内像素的中位色，而不是只采中心一列：柱身上的水印/文字只污染一部分像素，中位色不受影响
  const xa = Math.max(0, bar.x0 + 2);
  const xb = Math.min(width - 1, bar.x1 - 2);
  if (xb - xa < 2) return null;
  const rowColor = (y: number): [number, number, number] => {
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    for (let x = xa; x <= xb; x += 1) {
      const o = (y * width + x) * 4;
      rs.push(data[o] ?? 255);
      gs.push(data[o + 1] ?? 255);
      bs.push(data[o + 2] ?? 255);
    }
    const mid = (arr: number[]): number => {
      arr.sort((a, b) => a - b);
      return arr[arr.length >> 1] ?? 255;
    };
    return [mid(rs), mid(gs), mid(bs)];
  };
  interface Run {
    top: number;
    bottom: number;
    color: [number, number, number];
  }
  const dist = (a: [number, number, number], b: [number, number, number]): number =>
    Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const raw: Run[] = [];
  for (let y = bar.yTop; y < bar.yBottom; y += 1) {
    const c = rowColor(y);
    const last = raw[raw.length - 1];
    if (!last || dist(c, last.color) > 42) {
      raw.push({ top: y, bottom: y + 1, color: c });
    } else {
      const n = last.bottom - last.top;
      last.color = [
        (last.color[0] * n + c[0]) / (n + 1),
        (last.color[1] * n + c[1]) / (n + 1),
        (last.color[2] * n + c[2]) / (n + 1),
      ];
      last.bottom = y + 1;
    }
  }
  // 相邻同色段再并（抗锯齿过渡行会把一段切成两段色差略大于阈值的 run）
  for (let i = 0; i + 1 < raw.length;) {
    if (dist(raw[i]!.color, raw[i + 1]!.color) <= 46) {
      const a = raw[i]!;
      const b = raw[i + 1]!;
      const na = a.bottom - a.top;
      const nb = b.bottom - b.top;
      a.color = [
        (a.color[0] * na + b.color[0] * nb) / (na + nb),
        (a.color[1] * na + b.color[1] * nb) / (na + nb),
        (a.color[2] * na + b.color[2] * nb) / (na + nb),
      ];
      a.bottom = b.bottom;
      raw.splice(i + 1, 1);
    } else {
      i += 1;
    }
  }
  // 抗锯齿过渡/水印/噪点造成的短 run：并入颜色最接近的邻段，不单独成段
  const minRun = Math.max(4, Math.floor(height * 0.12));
  const minEdgeRun = Math.max(3, Math.floor(height * 0.015));
  for (;;) {
    if (raw.length <= 1) break;
    let worst = -1;
    let worstLen = Infinity;
    for (let i = 0; i < raw.length; i += 1) {
      const r = raw[i]!;
      const atEdge = i === 0 || i === raw.length - 1;
      const len = r.bottom - r.top;
      if (len >= (atEdge ? minEdgeRun : minRun)) continue;
      if (len < worstLen) {
        worstLen = len;
        worst = i;
      }
    }
    if (worst < 0) break;
    const cur = raw[worst]!;
    const prev = raw[worst - 1];
    const next = raw[worst + 1];
    if (prev && next) {
      if (dist(cur.color, prev.color) <= dist(cur.color, next.color)) {
        prev.bottom = cur.bottom;
      } else {
        next.top = cur.top;
      }
      raw.splice(worst, 1);
    } else if (prev) {
      prev.bottom = cur.bottom;
      raw.splice(worst, 1);
    } else if (next) {
      next.top = cur.top;
      raw.splice(worst, 1);
    } else {
      break;
    }
  }
  const segs: GeoBarSegment[] = raw.map((r) => ({ yTop: r.top, yBottom: r.bottom }));
  return segs.length >= 2 ? segs : null;
}

function detectStackedByColor(
  bars: GeoBar[],
  data: Uint8ClampedArray | Uint8Array,
  width: number,
): boolean {
  let stackedCount = 0;
  for (const bar of bars) {
    if (stackedSegmentsByColor(bar, data, width)) stackedCount += 1;
  }
  return stackedCount >= Math.max(2, Math.ceil(bars.length * 0.5));
}

/** Ramer–Douglas–Peucker 折线简化：保留端点与拐点。 */
function simplifyPath(points: GeoPoint[], epsilon: number): GeoPoint[] {
  if (points.length <= 2) return points;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const denom = Math.hypot(dx, dy) || 1;
  let maxDist = -1;
  let index = -1;
  for (let i = 1; i < points.length - 1; i += 1) {
    const p = points[i]!;
    const dist = Math.abs(dy * p.x - dx * p.y + last.x * first.y - last.y * first.x) / denom;
    if (dist > maxDist) {
      maxDist = dist;
      index = i;
    }
  }
  if (maxDist > epsilon && index > 0) {
    const left = simplifyPath(points.slice(0, index + 1), epsilon);
    const right = simplifyPath(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

/**
 * 折线：找最宽的细长连通域，逐列取 y 中位线，再用 RDP 找拐点。
 * 排除饼图扇区（每列很厚）与坐标轴（填充率接近 1、宽度横跨整图但高度只有 1-2px 的直线）。
 * 网格线常画在折线上方把折线切成多段连通域：沿折线颜色向左右连续外推，跨过遮挡缺口把整条线接回来。
 */
function pickLinePoints(
  comps: Component[],
  labels: Int32Array,
  width: number,
  height: number,
  data: Uint8ClampedArray | Uint8Array,
  minSeedWidth?: number,
  minAspectRatio?: number,
  maxGapPx?: number,
  allowFlat?: boolean,
): { points: GeoPoint[]; trace: GeoPoint[] } | null {
  const minW = minSeedWidth ?? Math.max(36, width * 0.08);
  const minAspect = minAspectRatio ?? 1.2;
  let best: { comp: Component; score: number } | null = null;
  for (const comp of comps) {
    const cw = comp.x1 - comp.x0 + 1;
    const ch = comp.y1 - comp.y0 + 1;
    if (comp.area < 100 || cw < 10 || (ch < 6 && !(allowFlat && ch >= 2 && cw >= 24))) continue;
    // 多道网格线可能把折线切成较短的段：门槛放宽，选中后再向两侧续接回整条线
    if (cw < minW || cw < ch * minAspect) continue;
    const fill = comp.area / (cw * ch);
    // 近水平的平直数据线（整段高 ≤10px 且足够宽扁）填充率可接近 1，边框像素也全落在上下边，
    // 不能按「实心块/图框」剔除；方形色块/图例块因不满足宽扁比仍走原门槛
    const flatOk = allowFlat && ch <= 10 && cw >= ch * 8;
    if (fill > (flatOk ? 1.001 : 0.35)) continue;
    // 多系列折线交叉相连时合并域的每列像素数可到 40（单条线约 3–10）；实心块已由 fill 排除。
    // 放宽只对「跨大半图宽、每列多段」的合并域生效（多系列交叉）；手绘图局部墨迹团块会误选
    const perColumn = comp.area / cw;
    const baseLimit = Math.max(18, height * 0.06);
    if (perColumn > baseLimit && !flatOk) {
      if (perColumn > Math.max(36, height * 0.1)) continue;
      if (cw < width * 0.6) continue;
      const runsPerCol: number[] = [];
      for (let x = comp.x0; x <= comp.x1; x += 1) {
        let runs = 0;
        let prev = false;
        for (let y = comp.y0; y <= comp.y1; y += 1) {
          const cur = labels[y * width + x] === comp.id;
          if (cur && !prev) runs += 1;
          prev = cur;
        }
        runsPerCol.push(runs);
      }
      runsPerCol.sort((a, b) => a - b);
      if ((runsPerCol[runsPerCol.length >> 1] ?? 0) < 2) continue;
    }
    if (comp.x0 <= 1 || comp.x1 >= width - 2) continue;
    // 图框/坐标轴外框：像素几乎全落在包围盒四边（折线轨迹在盒内，不沿四边分布）
    let borderPix = 0;
    for (let x = comp.x0; x <= comp.x1; x += 1) {
      for (let y = comp.y0; y <= comp.y1; y += 1) {
        if (labels[y * width + x] !== comp.id) continue;
        if (x <= comp.x0 + 1 || x >= comp.x1 - 1 || y <= comp.y0 + 1 || y >= comp.y1 - 1) {
          borderPix += 1;
        }
      }
    }
    // 近水平的平直数据线（整段高度 ≤10px）所有像素都贴着自身包围盒上下边，不能按图框剔除
    if (!flatOk && borderPix > comp.area * 0.7) continue;
    const score = cw * (1 - fill);
    if (!best || score > best.score) best = { comp, score };
  }
  if (!best) return null;
  const { comp } = best;

  // 该段折线的平均颜色（用于跨缺口续接）
  const [mr, mg, mb] = compMeanColor(comp, labels, data, width);
  const colorThreshold = 62;
  const matchesColor = (x: number, y: number): boolean => {
    const o = (y * width + x) * 4;
    if (data[o + 3]! < 16) return false;
    const dr = data[o]! - mr;
    const dg = data[o + 1]! - mg;
    const db = data[o + 2]! - mb;
    return Math.hypot(dr, dg, db) <= colorThreshold;
  };

  // 逐列取属于该连通域的像素 y 均值；稀疏处线性插值
  let trace: GeoPoint[] = [];
  for (let x = comp.x0; x <= comp.x1; x += 1) {
    let sum = 0;
    let count = 0;
    for (let y = Math.max(0, comp.y0 - 2); y <= Math.min(height - 1, comp.y1 + 2); y += 1) {
      if (labels[y * width + x] === comp.id) {
        sum += y;
        count += 1;
      }
    }
    if (count > 0) trace.push({ x, y: sum / count });
  }
  if (trace.length < 8) return null;

  // 从一段 trace 向外续接：按近期斜率预测 y，在窗口里找同色像素；允许最多 maxGap 列的遮挡缺口
  const maxGap = maxGapPx ?? Math.max(4, Math.round(width * 0.02));
  const extend = (dir: 1 | -1): GeoPoint[] => {
    const out = dir === 1 ? [...trace] : [...trace].reverse();
    const startX = dir === 1 ? comp.x1 + 1 : comp.x0 - 1;
    let gap = 0;
    for (let x = startX; x >= 0 && x < width && gap <= maxGap; x += dir) {
      const n = out.length;
      const last = out[n - 1]!;
      const anchor = out[Math.max(0, n - 4)]!;
      const span = last.x - anchor.x;
      const slope = span !== 0 ? Math.max(-3, Math.min(3, (last.y - anchor.y) / span)) : 0;
      const guess = last.y + slope * (x - last.x);
      const win = 10;
      const y0 = Math.max(0, Math.round(guess) - win);
      const y1 = Math.min(height - 1, Math.round(guess) + win);
      let sum = 0;
      let count = 0;
      for (let y = y0; y <= y1; y += 1) {
        if (matchesColor(x, y)) {
          sum += y;
          count += 1;
        }
      }
      if (count > 0) {
        // 圆点标记会撑出多行像素，取均值即可居中；缺口后恢复时重置 gap
        out.push({ x, y: sum / count });
        gap = 0;
      } else {
        gap += 1;
      }
    }
    return dir === 1 ? out : out.reverse();
  };
  trace = extend(-1);
  trace = extend(1);

  // 数据点圆点标记会把折线端点撑出一小段水平台阶：若端点处平台宽度像圆点直径，则取平台中点
  const maxShift = Math.max(5, Math.min(14, width * 0.03));
  function adjustStart(points: GeoPoint[]): GeoPoint[] {
    const first = points[0]!;
    let i = 1;
    while (i < points.length && i <= maxShift + 1 && Math.abs(points[i]!.y - first.y) <= 1.2)
      i += 1;
    if (i >= 2 && i <= maxShift + 1 && i < points.length) {
      const lastFlat = points[i - 1]!;
      let y = 0;
      for (let k = 0; k < i; k += 1) y += points[k]!.y;
      return [{ x: (first.x + lastFlat.x) / 2, y: y / i }, ...points.slice(i)];
    }
    return points;
  }
  function adjustEnd(points: GeoPoint[]): GeoPoint[] {
    const last = points[points.length - 1]!;
    let n = 1;
    while (
      n < points.length &&
      n <= maxShift + 1 &&
      Math.abs(points[points.length - 1 - n]!.y - last.y) <= 1.2
    ) {
      n += 1;
    }
    if (n >= 2 && n <= maxShift + 1 && n < points.length) {
      const firstFlat = points[points.length - n]!;
      let y = 0;
      for (let k = 0; k < n; k += 1) y += points[points.length - 1 - k]!.y;
      return [...points.slice(0, points.length - n), { x: (firstFlat.x + last.x) / 2, y: y / n }];
    }
    return points;
  }
  const adjusted = adjustEnd(adjustStart(trace));

  let points: GeoPoint[] = [];
  for (const epsilon of [
    Math.max(2, height * 0.008),
    Math.max(3, height * 0.014),
    height * 0.024,
  ]) {
    points = simplifyPath(adjusted, epsilon);
    if (points.length <= 26) break;
  }
  if (points.length < 2 || points.length > 30) return null;
  // 去掉 x 间距过近的重复拐点（抗锯齿抖动）
  const minGap = Math.max(3, (comp.x1 - comp.x0) / 80);
  const filtered: GeoPoint[] = [];
  for (const p of points) {
    const prev = filtered[filtered.length - 1];
    if (prev && p.x - prev.x < minGap) {
      filtered[filtered.length - 1] = p;
    } else {
      filtered.push(p);
    }
  }
  if (filtered.length < 2) return null;

  // 圆点标记检测：折线带圆点标记时，RDP 会把近似共线的数据点当直线删掉，
  // 也会在圆点边缘切出多余拐点。圆点同时满足「垂直厚度 ≥ 线宽」与「中心行水平连续段 ≥ 线宽」：
  // 平缓线段水平长但垂直薄，陡峭线段垂直厚但水平薄，只有圆点两个方向都厚。
  const markers: GeoPoint[] = [];
  const cw = comp.x1 - comp.x0 + 1;
  const traceByX = new Map<number, number>();
  for (const p of trace) {
    if (p.x >= comp.x0 && p.x <= comp.x1) traceByX.set(Math.round(p.x), p.y);
  }
  if (cw >= 12 && traceByX.size >= cw - 2) {
    const vThick = new Float32Array(cw);
    for (let i = 0; i < cw; i += 1) {
      const x = comp.x0 + i;
      let count = 0;
      for (let y = Math.max(0, comp.y0 - 1); y <= Math.min(height - 1, comp.y1 + 1); y += 1) {
        if (labels[y * width + x] === comp.id) count += 1;
      }
      vThick[i] = count;
    }
    const hRun = new Float32Array(cw);
    for (let i = 0; i < cw; i += 1) {
      const x = comp.x0 + i;
      const cy = traceByX.get(x);
      if (cy === undefined) continue;
      const row = Math.max(0, Math.min(height - 1, Math.round(cy)));
      let left = x;
      while (left > comp.x0 && labels[row * width + left - 1] === comp.id) left -= 1;
      let right = x;
      while (right < comp.x1 && labels[row * width + right + 1] === comp.id) right += 1;
      hRun[i] = right - left + 1;
    }
    // 圆点相对所在线段的「局部变粗」才是可靠特征：模糊/JPEG/低清会让整条线都变粗，
    // 单看绝对厚度会把线身误判成圆点。用 ±10 列垂直厚度的中位数作基线，要求凸起 ≥3px。
    const thickBase = new Float32Array(cw);
    {
      const win = 10;
      const buf: number[] = [];
      for (let i = 0; i < cw; i += 1) {
        buf.length = 0;
        for (let k = Math.max(0, i - win); k <= Math.min(cw - 1, i + win); k += 1) {
          buf.push(vThick[k] ?? 0);
        }
        buf.sort((a, b) => a - b);
        thickBase[i] = buf[Math.floor(buf.length / 2)] ?? 0;
      }
    }
    // 连续满足 (局部变粗且垂直/水平都够厚) 的列聚成一段（圆点候选）
    const qualifies = (i: number): boolean =>
      (vThick[i] ?? 0) >= 5 && (vThick[i] ?? 0) >= (thickBase[i] ?? 0) + 3 && (hRun[i] ?? 0) >= 6;
    let i = 0;
    while (i < cw) {
      if (!qualifies(i)) {
        i += 1;
        continue;
      }
      let j = i;
      while (j + 1 < cw && (qualifies(j + 1) || qualifies(j + 2))) j += 1;
      // 圆点中心：求窗口内的「内切圆余量」（以该像素为圆心能放下的最大实心圆半径）。
      // 圆点半径约 3.5px，圆心附近余量可达 3；折线只有 2.5px 粗，余量最多 1，不会干扰。
      // 取余量最大的像素簇的质心作为圆心，比按列/行均值更不受斜线来向影响。
      const winX0 = Math.max(comp.x0, comp.x0 + i - 3);
      const winX1 = Math.min(comp.x1, comp.x0 + j + 3);
      const rowY0 = Math.max(0, comp.y0 - 1);
      const rowY1 = Math.min(height - 1, comp.y1 + 1);
      const offsetsByRadius: [number, number][][] = [];
      for (let r = 1; r <= 3; r += 1) {
        const offs: [number, number][] = [];
        for (let dy = -r; dy <= r; dy += 1) {
          for (let dx = -r; dx <= r; dx += 1) {
            if (dx * dx + dy * dy <= r * r) offs.push([dx, dy]);
          }
        }
        offsetsByRadius.push(offs);
      }
      const wW = winX1 - winX0 + 1;
      const wH = rowY1 - rowY0 + 1;
      const clearance = new Uint8Array(Math.max(0, wW * wH));
      for (let wy = 0; wy < wH; wy += 1) {
        const y = rowY0 + wy;
        for (let wx = 0; wx < wW; wx += 1) {
          const x = winX0 + wx;
          if (labels[y * width + x] !== comp.id) continue;
          let best = 1;
          for (let r = 3; r >= 2; r -= 1) {
            let fits = true;
            for (const [dx, dy] of offsetsByRadius[r - 1]!) {
              const nx = x + dx;
              const ny = y + dy;
              if (
                nx < 0 ||
                ny < 0 ||
                nx >= width ||
                ny >= height ||
                labels[ny * width + nx] !== comp.id
              ) {
                fits = false;
                break;
              }
            }
            if (fits) {
              best = r;
              break;
            }
          }
          clearance[wy * wW + wx] = best;
        }
      }
      let maxC = 0;
      for (let k = 0; k < clearance.length; k += 1) if (clearance[k]! > maxC) maxC = clearance[k]!;
      if (maxC >= 2) {
        let sumX = 0;
        let sumY = 0;
        let count = 0;
        for (let wy = 0; wy < wH; wy += 1) {
          for (let wx = 0; wx < wW; wx += 1) {
            if (clearance[wy * wW + wx] !== maxC) continue;
            sumX += winX0 + wx;
            sumY += rowY0 + wy;
            count += 1;
          }
        }
        if (count > 0) {
          const mx = sumX / count;
          const my = sumY / count;
          const last = markers[markers.length - 1];
          if (last && mx - last.x < 7) {
            last.x = (last.x + mx) / 2;
            last.y = (last.y + my) / 2;
          } else {
            markers.push({ x: mx, y: my });
          }
        }
      }
      i = j + 1;
    }
  }

  if (markers.length >= 3) {
    const first = filtered[0]!;
    const last = filtered[filtered.length - 1]!;
    const pts: GeoPoint[] = markers.map((m) => ({ ...m }));
    if (pts.every((m) => Math.abs(m.x - first.x) > 12)) pts.unshift({ ...first });
    if (pts.every((m) => Math.abs(m.x - last.x) > 12)) pts.push({ ...last });
    pts.sort((a, b) => a.x - b.x);
    // 漏检导致间距约为中位间距的整数倍时，按折线中心线线性插值补点
    const gaps: number[] = [];
    for (let k = 1; k < pts.length; k += 1) gaps.push(pts[k]!.x - pts[k - 1]!.x);
    const sortedGaps = [...gaps].sort((a, b) => a - b);
    const medianGap = sortedGaps[Math.floor(sortedGaps.length / 2)] ?? 0;
    if (medianGap >= 8) {
      const filled: GeoPoint[] = [pts[0]!];
      for (let k = 1; k < pts.length; k += 1) {
        const prev = pts[k - 1]!;
        const cur = pts[k]!;
        const gap = cur.x - prev.x;
        const missing = Math.round(gap / medianGap) - 1;
        if (missing >= 1 && missing <= 3) {
          for (let m = 1; m <= missing; m += 1) {
            const x = prev.x + (gap * m) / (missing + 1);
            const yPrev = traceByX.get(Math.round(prev.x)) ?? prev.y;
            const yCur = traceByX.get(Math.round(cur.x)) ?? cur.y;
            const y = traceByX.get(Math.round(x)) ?? yPrev + ((yCur - yPrev) * m) / (missing + 1);
            filled.push({ x, y });
          }
        }
        filled.push(cur);
      }
      pts.length = 0;
      pts.push(...filled);
    }
    if (pts.length >= 2 && pts.length <= 30) {
      return {
        points: pts.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
        trace: adjusted,
      };
    }
  }

  return {
    points: filtered.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
    trace: adjusted,
  };
}

function compMeanColor(
  comp: Component,
  labels: Int32Array,
  data: Uint8ClampedArray | Uint8Array,
  width: number,
): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = comp.y0; y <= comp.y1; y += 1) {
    for (let x = comp.x0; x <= comp.x1; x += 1) {
      const idx = y * width + x;
      if (labels[idx] !== comp.id) continue;
      const o = idx * 4;
      r += data[o]!;
      g += data[o + 1]!;
      b += data[o + 2]!;
      n += 1;
    }
  }
  if (n === 0) return [0, 0, 0];
  return [r / n, g / n, b / n];
}

function colorAt(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
) {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= width || yi >= height) return null;
  const o = (yi * width + xi) * 4;
  return [data[o]!, data[o + 1]!, data[o + 2]!, data[o + 3]!] as const;
}

function colorDist(
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * 合并夹在两个正常扇区之间的极小伪分界（照片纹理/花纹/水印把大扇区切成约 1–2% 的碎片）。
 * 仅处理内部切片（保留首尾，避免跨 0° 环绕），且要求两侧相邻扇区都不小于 minNeighborDeg，
 * 把窄片并入更大的一侧，保持总覆盖角度不变。真实小扇区（两侧或自身较大）不受影响。
 */
export function collapseTinyPieSlices(
  slices: GeoPieSlice[],
  tinyDeg = 7.2,
  minNeighborDeg = 7.2,
): GeoPieSlice[] {
  const out = slices.map((s) => ({ startAngle: s.startAngle, endAngle: s.endAngle }));
  if (out.length <= 3) return out;
  for (;;) {
    let idx = -1;
    let minSweep = Infinity;
    for (let i = 1; i < out.length - 1; i += 1) {
      const cur = out[i]!;
      const sweep = cur.endAngle - cur.startAngle;
      if (sweep >= tinyDeg || sweep >= minSweep) continue;
      const prev = out[i - 1]!;
      const next = out[i + 1]!;
      if (
        prev.endAngle - prev.startAngle < minNeighborDeg ||
        next.endAngle - next.startAngle < minNeighborDeg
      ) {
        continue;
      }
      minSweep = sweep;
      idx = i;
    }
    if (idx < 0) break;
    const cur = out[idx]!;
    const prev = out[idx - 1]!;
    const next = out[idx + 1]!;
    if (prev.endAngle - prev.startAngle >= next.endAngle - next.startAngle) {
      prev.endAngle = cur.endAngle;
    } else {
      next.startAngle = cur.startAngle;
    }
    out.splice(idx, 1);
    if (out.length <= 3) break;
  }
  return out;
}

interface PieCandidate {
  cx: number;
  cy: number;
  radius: number;
  slices: GeoPieSlice[];
}

/**
 * 饼图：找彩色大块（排除小图例色块）→ 围成近似圆的并集 → 沿半径 0.78R 采样一圈，
 * 颜色突变或白色描边处切分扇区。
 */
function detectPie(
  comps: Component[],
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): PieCandidate | null {
  const pieces = comps.filter((c) => {
    const cw = c.x1 - c.x0 + 1;
    const ch = c.y1 - c.y0 + 1;
    if (c.area < 260) return false;
    if (cw < 18 || ch < 14) return false;
    // 图例色块：小方块、填充接近满
    if (cw <= 32 && ch <= 32 && c.area / (cw * ch) > 0.72) return false;
    // 贴画面边缘的细长色条（桌面/书页边、装饰边）：并进饼图包围盒会把长宽比拉坏
    const touchesEdge = c.x0 <= 1 || c.y0 <= 1 || c.x1 >= width - 2 || c.y1 >= height - 2;
    if (touchesEdge && (cw < width * 0.06 || ch < height * 0.06)) return false;
    return true;
  });
  if (pieces.length === 0) return null;
  pieces.sort((a, b) => b.area - a.area);
  // 最大色块不一定是扇区：整条彩色标题横幅、页边装饰条也会是最大饱和连通域。
  // 按面积从大到小试多个种子，取第一个能通过圆度/整圈覆盖校验的候选（最多试 6 个，控制耗时）。
  for (let seed = 0; seed < Math.min(pieces.length, 6); seed += 1) {
    const candidate = tryPieFromSeed(pieces, seed, data, width, height);
    if (candidate) return candidate;
  }
  return null;
}

function tryPieFromSeed(
  pieces: Component[],
  seed: number,
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): PieCandidate | null {
  // 从种子块开始，把与其并集包围盒重叠（中心在盒内）的块合并进来
  const seedPiece = pieces[seed]!;
  let box = { x0: seedPiece.x0, y0: seedPiece.y0, x1: seedPiece.x1, y1: seedPiece.y1 };
  const used = new Set<number>([seedPiece.id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of pieces) {
      if (used.has(p.id)) continue;
      const cx = (p.x0 + p.x1) / 2;
      const cy = (p.y0 + p.y1) / 2;
      const pad = 0.08 * Math.max(box.x1 - box.x0, box.y1 - box.y0);
      // 扇区各自包含圆心，包围盒在圆心处相接；用「盒子相交」而不是「中心落在盒内」，
      // 否则 5 块饼中位于对侧的小扇区会被漏并，候选盒长宽比失真而误判
      const overlaps =
        p.x0 <= box.x1 + pad &&
        p.x1 >= box.x0 - pad &&
        p.y0 <= box.y1 + pad &&
        p.y1 >= box.y0 - pad;
      const centerInside =
        cx >= box.x0 - pad && cx <= box.x1 + pad && cy >= box.y0 - pad && cy <= box.y1 + pad;
      if (overlaps || centerInside) {
        box = {
          x0: Math.min(box.x0, p.x0),
          y0: Math.min(box.y0, p.y0),
          x1: Math.max(box.x1, p.x1),
          y1: Math.max(box.y1, p.y1),
        };
        used.add(p.id);
        changed = true;
      }
    }
  }
  const bw = box.x1 - box.x0 + 1;
  const bh = box.y1 - box.y0 + 1;
  if (bw < 80 || bh < 80) return null;
  const aspect = bw / bh;
  if (aspect < 0.82 || aspect > 1.22) return null;
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  const radius = (bw + bh) / 4;

  // 透视/斜拍会把饼压成椭圆：用彩色像素二阶矩估计椭圆形状矩阵 A（均匀椭圆协方差 = A·Aᵀ/4），
  // 采样时按「未畸变圆的参数角」走 A·(sinφ, -cosφ) 而非图像极角——后者在斜拍下
  // 会把各扇区角度按方向压缩/拉伸几度。A 的旋转自由度不影响扫角差，无需定主轴朝向。
  // 估计异常（长宽比/半径越界）时退回正圆。
  let m00 = radius;
  let m01 = 0;
  let m11 = radius;
  {
    let cxx = 0;
    let cxy = 0;
    let cyy = 0;
    let cnt = 0;
    for (let y = box.y0; y <= box.y1; y += 1) {
      for (let x = box.x0; x <= box.x1; x += 1) {
        const o = (y * width + x) * 4;
        const r = data[o]!;
        const g = data[o + 1]!;
        const b = data[o + 2]!;
        const a = data[o + 3]!;
        if (a < 16) continue;
        if (Math.max(r, g, b) - Math.min(r, g, b) < 40) continue;
        const dx = x - cx;
        const dy = y - cy;
        cxx += dx * dx;
        cxy += dx * dy;
        cyy += dy * dy;
        cnt += 1;
      }
    }
    if (cnt >= 200) {
      cxx /= cnt;
      cxy /= cnt;
      cyy /= cnt;
      const det = cxx * cyy - cxy * cxy;
      const tr = cxx + cyy;
      // 2×2 对称正定矩阵平方根：C^½ = (C + √det·I) / √(tr + 2√det)
      if (det > 0) {
        const sd = Math.sqrt(det);
        const denom = Math.sqrt(tr + 2 * sd);
        if (denom > 0) {
          const e00 = ((cxx + sd) / denom) * 2;
          const e01 = (cxy / denom) * 2;
          const e11 = ((cyy + sd) / denom) * 2;
          const ax = Math.hypot(e00, e01);
          const ay = Math.hypot(e01, e11);
          const lo = Math.min(ax, ay);
          const hi = Math.max(ax, ay);
          const maxSide = Math.max(bw, bh);
          const plausible =
            hi <= maxSide * 0.75 && lo >= maxSide * 0.26 && lo / hi >= 0.55 && lo / hi < 0.985;
          if (plausible) {
            m00 = e00;
            m01 = e01;
            m11 = e11;
          }
        }
      }
    }
  }

  // 采样一圈（沿椭圆参数角）：每个角度在 6 个半径（0.52–0.92R）上采样，只保留「扇区墨迹」样本
  // （排除近白纸面/白色分隔描边，以及压在扇区上的深色文字），逐通道取中值作为该角度的颜色。
  // 早期两段式（高饱和优先、不足 80% 才走低饱和）在同色系深浅不同的扇区上会把相邻扇区并成一块
  // （明度差 ~45 的相邻色低于原阈值 90），且图内文字压在采样环上会把一个扇区切断。
  const BINS = 720;
  const angOf = (i: number): number => ((i + 0.5) / BINS) * Math.PI * 2;
  const sampleAt = (
    ang: number,
    frac: number,
  ): readonly [number, number, number, number] | null => {
    const ux = Math.sin(ang) * frac;
    const uy = -Math.cos(ang) * frac;
    const px = cx + m00 * ux + m01 * uy;
    const py = cy + m01 * ux + m11 * uy;
    const c = colorAt(data, width, height, px, py);
    return c && c[3] >= 16 ? c : null;
  };
  // 样本分两类：正常扇区墨迹（ink），以及「偏暗低饱和」像素（dark，可能是压在扇区上的文字，
  // 也可能是本来就深、饱和度低的扇区/彩铅填充）。每个角度优先取 ink 的中值，ink 不足 2 个时
  // 才退回 dark——文字只会出现在少数半径上，中值天然压制它；整角都是深色低饱和时说明这就是扇区本色。
  const classify = (c: readonly [number, number, number, number]): "ink" | "dark" | null => {
    const mx = Math.max(c[0], c[1], c[2]);
    const mn = Math.min(c[0], c[1], c[2]);
    const chroma = mx - mn;
    const lum = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    if (lum >= 236 && chroma < 18) return null;
    if (lum < 92 && chroma < 34) return "dark";
    return chroma >= 10 || lum <= 224 ? "ink" : null;
  };
  const medianOf = (arr: number[]): number => {
    arr.sort((p, q) => p - q);
    const m = arr.length >> 1;
    return arr.length % 2 ? arr[m]! : (arr[m - 1]! + arr[m]!) / 2;
  };
  const colors: (readonly [number, number, number, number] | null)[] = [];
  let coloredBins = 0;
  for (let i = 0; i < BINS; i += 1) {
    const ang = angOf(i);
    const inkR: number[] = [];
    const inkG: number[] = [];
    const inkB: number[] = [];
    const darkR: number[] = [];
    const darkG: number[] = [];
    const darkB: number[] = [];
    for (const frac of [0.52, 0.6, 0.68, 0.76, 0.84, 0.92]) {
      const c = sampleAt(ang, frac);
      if (!c) continue;
      const kind = classify(c);
      if (kind === "ink") {
        inkR.push(c[0]);
        inkG.push(c[1]);
        inkB.push(c[2]);
      } else if (kind === "dark") {
        darkR.push(c[0]);
        darkG.push(c[1]);
        darkB.push(c[2]);
      }
    }
    if (inkR.length >= 2) {
      colors.push([medianOf(inkR), medianOf(inkG), medianOf(inkB), 255]);
      coloredBins += 1;
    } else if (darkR.length >= 3) {
      colors.push([medianOf(darkR), medianOf(darkG), medianOf(darkB), 255]);
      coloredBins += 1;
    } else {
      colors.push(null);
    }
  }
  // 整圈几乎都要有颜色：饼图在 0.52–0.92R 处是连续填满的圆盘；
  // 一排柱子里取到的「方盒」只有柱子落在圆周上、柱间空白占多数；空心边框/稀疏图形同理。
  if (coloredBins < BINS * 0.8) return null;
  // 径向一致性：真饼图在任一角度的 0.3–0.75R 上都是同一扇区的同一种颜色（中心到边缘连续填充）。
  // 一排柱子拼出的「方盒」、空心边框、稀疏图形沿半径会穿过空白或不同色块，过不了这一关。
  {
    const RAD = 360;
    const FRACS = [0.3, 0.45, 0.6, 0.75];
    let good = 0;
    for (let i = 0; i < RAD; i += 1) {
      const ang = ((i + 0.5) / RAD) * Math.PI * 2;
      const cs: (readonly [number, number, number, number])[] = [];
      for (const frac of FRACS) {
        const ux = Math.sin(ang) * frac;
        const uy = -Math.cos(ang) * frac;
        const px = cx + m00 * ux + m01 * uy;
        const py = cy + m01 * ux + m11 * uy;
        const c = colorAt(data, width, height, px, py);
        if (!c || c[3] < 16) break;
        if (Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) < 12) break;
        cs.push(c);
      }
      if (cs.length < FRACS.length) continue;
      let ok = true;
      for (let a = 0; a < cs.length && ok; a += 1) {
        for (let b = a + 1; b < cs.length; b += 1) {
          // 彩铅/水彩扇区内有明暗纹理，容差放宽到 150；跨扇区/跨柱间的色差通常更大
          if (colorDist(cs[a]!, cs[b]!) > 150) {
            ok = false;
            break;
          }
        }
      }
      if (ok) good += 1;
    }
    if (good < RAD * 0.75) return null;
  }
  // 角度方向中值滤波（±2 格）：压制压缩噪声与 JPEG 块效应，同时保留扇区边界的阶跃
  const smoothed: (readonly [number, number, number, number] | null)[] = [];
  for (let i = 0; i < BINS; i += 1) {
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    for (let k = -2; k <= 2; k += 1) {
      const c = colors[(((i + k) % BINS) + BINS) % BINS];
      if (!c) continue;
      rs.push(c[0]);
      gs.push(c[1]);
      bs.push(c[2]);
    }
    if (rs.length === 0) {
      smoothed.push(null);
      continue;
    }
    smoothed.push([medianOf(rs), medianOf(gs), medianOf(bs), 255]);
  }

  const medianRange = (
    arr: (readonly [number, number, number, number] | null)[],
    start: number,
    count: number,
  ): readonly [number, number, number, number] | null => {
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    for (let k = 0; k < count; k += 1) {
      const c = arr[(((start + k) % BINS) + BINS) % BINS];
      if (!c) continue;
      rs.push(c[0]);
      gs.push(c[1]);
      bs.push(c[2]);
    }
    if (rs.length === 0) return null;
    return [medianOf(rs), medianOf(gs), medianOf(bs), 255];
  };
  // 边界检测：比较边界两侧各 SIDE 格（1.5°）的中位色，而不是只比相邻两格。
  // 照片里相邻扇区的分界经 JPEG/缩放会糊成 1–2° 的过渡带，相邻格差被摊薄到阈值以下
  // （浅蓝相邻扇区只差 23，相邻格最大差仅 12.9）；两侧窗口中位色仍保留完整色差。
  const SIDE = 3;
  const STEP_T = 14;
  const scores = new Float64Array(BINS);
  for (let i = 0; i < BINS; i += 1) {
    const left = medianRange(smoothed, i - SIDE, SIDE);
    const right = medianRange(smoothed, i, SIDE);
    scores[i] = left && right ? colorDist(left, right) : 0;
  }
  // 非极大值抑制：过渡带 ±SIDE 格内只保留得分最高的一处，避免一个边界切出多条
  const boundaries: number[] = [];
  const order = Array.from({ length: BINS }, (_, i) => i).sort((a, b) => scores[b]! - scores[a]!);
  for (const i of order) {
    if (scores[i]! <= STEP_T) break;
    const near = boundaries.some((u) => {
      const d = Math.abs(i - u);
      return Math.min(d, BINS - d) <= SIDE;
    });
    if (!near) boundaries.push(i);
  }
  if (boundaries.length < 2) return null;
  // 阶跃处得分平台覆盖 ±SIDE 格且相等，取平台中心作为边界位置（否则边界会偏到平台一端 0.5–1.5°）
  const centered = boundaries.map((i) => {
    const best = scores[i]!;
    let sum = 0;
    let cnt = 0;
    for (let k = -SIDE; k <= SIDE; k += 1) {
      const j = (((i + k) % BINS) + BINS) % BINS;
      if (scores[j]! >= best - 1e-6) {
        sum += k;
        cnt += 1;
      }
    }
    return (((i + Math.round(sum / Math.max(1, cnt))) % BINS) + BINS) % BINS;
  });
  boundaries.length = 0;
  boundaries.push(...centered);
  boundaries.sort((a, b) => a - b);

  interface Run {
    start: number;
    len: number;
    color: readonly [number, number, number, number];
  }
  const medianColorOf = (start: number, len: number): readonly [number, number, number, number] =>
    medianRange(colors, start, len) ?? [245, 245, 245, 255];
  const runs: Run[] = boundaries.map((b, k) => {
    const next = boundaries[(k + 1) % boundaries.length]!;
    const len = next > b ? next - b : next + BINS - b;
    return { start: b, len, color: medianColorOf(b, len) };
  });
  if (runs.length < 2) return null;
  const hueOf = (c: readonly [number, number, number, number]): { hue: number; sat: number } => {
    const cb = -0.168736 * c[0] - 0.331264 * c[1] + 0.5 * c[2];
    const cr = 0.5 * c[0] - 0.418688 * c[1] - 0.081312 * c[2];
    return { hue: (Math.atan2(cr, cb) * 180) / Math.PI, sat: Math.hypot(cb, cr) };
  };
  const circularHueDiff = (a: number, b: number): number => {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
  };
  const mergePair = (i: number): void => {
    const n = runs.length;
    const a = runs[i]!;
    const b = runs[(i + 1) % n]!;
    const start = a.start;
    const len = a.len + b.len;
    const merged: Run = { start, len, color: medianColorOf(start, len) };
    if (i === n - 1) {
      runs[0] = merged;
      runs.pop();
    } else {
      runs.splice(i, 2, merged);
    }
  };
  // 合并同色段（噪声/JPEG 块造成的伪边界），再吸收窄段（描边/文字/过渡带）。
  // 注意：窄段不能直接丢弃——早期实现把 <3.2° 的段从 slices 里删掉，导致其余扇区合计不足 100%、
  // 角度整体偏移；这里把窄段并入颜色更近的邻段，夹在两个不同扇区之间则取窄段中点作为分界。
  const RGB_MERGE = 20;
  const NARROW_DEG = 3.5;
  const absorbNarrow = (): boolean => {
    let changed = false;
    for (let guard = 0; guard < runs.length * 4 && runs.length > 2; guard += 1) {
      const n = runs.length;
      const lumOf = (c: readonly [number, number, number, number]): number =>
        0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
      let idx = -1;
      for (let k = 0; k < n; k += 1) {
        const cur = runs[k]!;
        const sweepDeg = (cur.len / BINS) * 360;
        if (sweepDeg < NARROW_DEG) {
          idx = k;
          break;
        }
        // 手绘粗描边：很暗（亮度 < 70 且明显暗于两侧扇区）的窄带即使略宽于 NARROW_DEG 也按分隔线处理
        const prev = runs[(k - 1 + n) % n]!;
        const next = runs[(k + 1) % n]!;
        const l = lumOf(cur.color);
        const sideMin = Math.min(lumOf(prev.color), lumOf(next.color));
        if (sweepDeg < 14 && l < 70 && l < sideMin * 0.65) {
          idx = k;
          break;
        }
      }
      if (idx < 0) break;
      const k = idx;
      const cur = runs[k]!;
      const prev = runs[(k - 1 + n) % n]!;
      const next = runs[(k + 1) % n]!;
      const dp = colorDist(cur.color, prev.color);
      const dn = colorDist(cur.color, next.color);
      const dpn = colorDist(prev.color, next.color);
      if (dpn <= RGB_MERGE) {
        const start = prev.start;
        const len = prev.len + cur.len + next.len;
        const merged: Run = { start, len, color: medianColorOf(start, len) };
        if (k === 0) {
          runs[n - 1] = merged;
          runs.splice(0, 2);
        } else if (k === n - 1) {
          runs[n - 2] = merged;
          runs.splice(n - 1, 1);
          runs.splice(0, 1);
        } else {
          runs.splice(k - 1, 3, merged);
        }
      } else if (dp <= dn && dp <= RGB_MERGE) {
        const start = prev.start;
        const len = prev.len + cur.len;
        const merged: Run = { start, len, color: medianColorOf(start, len) };
        if (k === 0) {
          runs[n - 1] = merged;
          runs.splice(0, 1);
        } else {
          runs[k - 1] = merged;
          runs.splice(k, 1);
        }
      } else if (dn < dp && dn <= RGB_MERGE) {
        const start = cur.start;
        const len = cur.len + next.len;
        const merged: Run = { start, len, color: medianColorOf(start, len) };
        if (k === n - 1) {
          runs[0] = merged;
          runs.splice(n - 1, 1);
        } else {
          runs[k] = merged;
          runs.splice(k + 1, 1);
        }
      } else {
        // 窄段夹在两个不同扇区之间：判为分隔描边/过渡，取窄段中点作为两扇区分界
        const half = Math.floor(cur.len / 2);
        prev.len += half;
        const ni = (k + 1) % n;
        runs[ni]!.start = cur.start + half;
        runs[ni]!.len += cur.len - half;
        runs.splice(k, 1);
      }
      changed = true;
    }
    return changed;
  };
  let refineGuard = 0;
  while (refineGuard < 500) {
    refineGuard += 1;
    const n = runs.length;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let k = 0; k < n; k += 1) {
      const a = runs[k]!;
      const b = runs[(k + 1) % n]!;
      const d = colorDist(a.color, b.color);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = k;
      }
    }
    if (bestIdx >= 0 && bestDist < RGB_MERGE) {
      mergePair(bestIdx);
      continue;
    }
    if (absorbNarrow()) continue;
    // 手绘/彩铅/马克笔扇区内有明暗笔触：同色相、饱和度相近的相邻段合并；
    // 印刷饼图相邻的浅色扇区（如浅蓝/浅紫）色相差异明显或饱和度不同，不会被误并。
    let hueIdx = -1;
    let hueScore = Infinity;
    for (let k = 0; k < runs.length; k += 1) {
      const a = runs[k]!;
      const b = runs[(k + 1) % runs.length]!;
      const sa = (a.len / BINS) * 360;
      const sb = (b.len / BINS) * 360;
      const ha = hueOf(a.color);
      const hb = hueOf(b.color);
      const minSat = Math.min(ha.sat, hb.sat);
      if (minSat < 10) continue;
      const dh = circularHueDiff(ha.hue, hb.hue);
      const dSat = Math.abs(ha.sat - hb.sat);
      const narrowRule = Math.min(sa, sb) <= 35 && dh <= 14 && dSat < minSat * 0.9;
      const shadeRule = dh <= 8 && dSat <= Math.max(3, minSat * 0.18);
      if ((narrowRule || shadeRule) && dh < hueScore) {
        hueScore = dh;
        hueIdx = k;
      }
    }
    if (hueIdx >= 0) {
      mergePair(hueIdx);
      continue;
    }
    break;
  }

  const slices: GeoPieSlice[] = [];
  for (const r of runs) {
    const sweep = (r.len / BINS) * 360;
    if (sweep < 0.5) continue;
    const startAngle = ((((r.start / BINS) * 360) % 360) + 360) % 360;
    const endAngle = startAngle + sweep;
    slices.push({ startAngle, endAngle });
  }
  if (slices.length < 2) return null;
  const covered = slices.reduce((s, x) => s + (x.endAngle - x.startAngle), 0);
  if (covered < 300) return null;
  return { cx, cy, radius, slices };
}

/**
 * 去掉长横/竖直线段（坐标轴、网格线）。深色折线图里网格与折线同色相连会粘成一个大连通域，
 * 逐列均值失去意义；把长直线段抹掉后折线重新成为独立的细长连通域，缺口由颜色续接跨回。
 */
function stripGridLines(mask: Uint8Array, width: number, height: number): Uint8Array {
  const out = mask.slice();
  const hMin = Math.max(40, width * 0.3);
  const vMin = Math.max(40, height * 0.3);
  for (let y = 0; y < height; y += 1) {
    let run = 0;
    for (let x = 0; x <= width; x += 1) {
      const on = x < width && mask[y * width + x] === 1;
      if (on) {
        run += 1;
      } else {
        if (run >= hMin) for (let k = x - run; k < x; k += 1) out[y * width + k] = 0;
        run = 0;
      }
    }
  }
  for (let x = 0; x < width; x += 1) {
    let run = 0;
    for (let y = 0; y <= height; y += 1) {
      const on = y < height && mask[y * width + x] === 1;
      if (on) {
        run += 1;
      } else {
        if (run >= vMin) for (let k = y - run; k < y; k += 1) out[k * width + x] = 0;
        run = 0;
      }
    }
  }
  return out;
}

/**
 * 局部自适应墨迹掩膜：纸张受光不匀（阴影、褶皱、泛黄）时固定阈值会把整片暗纸当成墨迹；
 * 改为与局部窗口均值比较（暗于局部均值 K 且无饱和色），把纸面阴影滤掉、留下笔迹/线条。
 */
function localInkMask(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const total = width * height;
  const lum = new Float32Array(total);
  const chroma = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    const o = i * 4;
    const r = data[o]!;
    const g = data[o + 1]!;
    const b = data[o + 2]!;
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    chroma[i] = Math.max(r, g, b) - Math.min(r, g, b);
  }
  const rad = Math.max(8, Math.min(28, Math.round(Math.min(width, height) * 0.02)));
  const stride = width + 1;
  const integ = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) {
      row += lum[y * width + x]!;
      integ[(y + 1) * stride + x + 1] = integ[y * stride + x + 1]! + row;
    }
  }
  const out = new Uint8Array(total);
  const K = 12;
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - rad);
    const y1 = Math.min(height, y + rad + 1);
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (chroma[i]! >= 40) continue;
      const x0 = Math.max(0, x - rad);
      const x1 = Math.min(width, x + rad + 1);
      const sum =
        integ[y1 * stride + x1]! -
        integ[y0 * stride + x1]! -
        integ[y1 * stride + x0]! +
        integ[y0 * stride + x0]!;
      if (lum[i]! < sum / ((x1 - x0) * (y1 - y0)) - K) out[i] = 1;
    }
  }
  return out;
}

/**
 * 强墨迹掩膜：印刷/扫描折线图里网格线常比数据折线浅（灰线 vs 黑线），
 * 取无饱和色暗像素亮度分布的低分位（约 18%）作为阈值，把浅网格排除、留下折线/圆点/文字。
 */
function strongInkMask(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const total = width * height;
  const lum = new Float32Array(total);
  const chroma = new Uint8Array(total);
  const hist = new Float64Array(256);
  let darkCount = 0;
  for (let i = 0; i < total; i += 1) {
    const o = i * 4;
    const r = data[o]!;
    const g = data[o + 1]!;
    const b = data[o + 2]!;
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    lum[i] = l;
    const c = Math.max(r, g, b) - Math.min(r, g, b);
    chroma[i] = c;
    if (c < 40 && l < 170) {
      hist[Math.round(l)]! += 1;
      darkCount += 1;
    }
  }
  if (darkCount === 0) return new Uint8Array(total);
  let acc = 0;
  let threshold = 170;
  const target = darkCount * 0.18;
  for (let t = 0; t < 256; t += 1) {
    acc += hist[t]!;
    if (acc >= target) {
      threshold = t;
      break;
    }
  }
  threshold = Math.max(60, Math.min(150, threshold));
  const out = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    if (chroma[i]! < 40 && lum[i]! <= threshold) out[i] = 1;
  }
  return out;
}

/**
 * 投影法剔除网格线：真实照片/手绘网格线常被抗锯齿/断笔打断成虚线，靠「连续长线段」的
 * stripGridLines 抹不掉；改为滑动窗口覆盖率——某列（行）在长度 ≥ 0.35 倍图高（宽）的窗口里
 * 墨迹占比 ≥ 0.3 判为竖（横）网格线，抹掉该窗口段。网格线只有 1–3px 宽，折线缺口由
 * pickLinePoints 的颜色续接跨回。
 */
function stripGridByProjection(mask: Uint8Array, width: number, height: number): Uint8Array {
  const out = mask.slice();
  const thr = 0.3;
  const vLen = Math.max(20, Math.round(height * 0.35));
  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let y = 0; y < vLen; y += 1) sum += mask[y * width + x]!;
    let best = sum;
    let bestY = 0;
    for (let y = 1; y + vLen <= height; y += 1) {
      sum += mask[(y + vLen - 1) * width + x]! - mask[(y - 1) * width + x]!;
      if (sum > best) {
        best = sum;
        bestY = y;
      }
    }
    if (best / vLen >= thr) {
      for (let y = Math.max(0, bestY - 2); y < Math.min(height, bestY + vLen + 2); y += 1) {
        out[y * width + x] = 0;
      }
    }
  }
  const hLen = Math.max(20, Math.round(width * 0.35));
  for (let y = 0; y < height; y += 1) {
    let sum = 0;
    for (let x = 0; x < hLen; x += 1) sum += mask[y * width + x]!;
    let best = sum;
    let bestX = 0;
    for (let x = 1; x + hLen <= width; x += 1) {
      sum += mask[y * width + x + hLen - 1]! - mask[y * width + x - 1]!;
      if (sum > best) {
        best = sum;
        bestX = x;
      }
    }
    if (best / hLen >= thr) {
      for (let x = Math.max(0, bestX - 2); x < Math.min(width, bestX + hLen + 2); x += 1) {
        out[y * width + x] = 0;
      }
    }
  }
  return out;
}

function solve3(
  a11: number,
  a12: number,
  a13: number,
  a21: number,
  a22: number,
  a23: number,
  a31: number,
  a32: number,
  a33: number,
  b1: number,
  b2: number,
  b3: number,
): [number, number, number] | null {
  const det =
    a11 * (a22 * a33 - a23 * a32) - a12 * (a21 * a33 - a23 * a31) + a13 * (a21 * a32 - a22 * a31);
  if (Math.abs(det) < 1e-12) return null;
  const d1 =
    b1 * (a22 * a33 - a23 * a32) - a12 * (b2 * a33 - a23 * b3) + a13 * (b2 * a32 - a22 * b3);
  const d2 =
    a11 * (b2 * a33 - a23 * b3) - b1 * (a21 * a33 - a23 * a31) + a13 * (a21 * b3 - b2 * a31);
  const d3 =
    a11 * (a22 * b3 - b2 * a32) - a12 * (a21 * b3 - b2 * a31) + b1 * (a21 * a32 - a22 * a31);
  return [d1 / det, d2 / det, d3 / det];
}

/**
 * 密度闭包：局部窗口内前景像素占比 ≥ density 的像素置 1。
 * 把斜线/点阵/彩铅填充区域闭合成实心块（手绘柱、花纹填充饼图），避免填充率低导致连通域碎裂。
 */
function densityClosed(
  mask: Uint8Array,
  width: number,
  height: number,
  half: number,
  density: number,
): Uint8Array {
  const integ = new Int32Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) {
      row += mask[y * width + x]!;
      integ[(y + 1) * (width + 1) + x + 1] = integ[y * (width + 1) + x + 1]! + row;
    }
  }
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(height, y + half + 1);
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(width, x + half + 1);
      const sum =
        integ[y1 * (width + 1) + x1]! -
        integ[y0 * (width + 1) + x1]! -
        integ[y1 * (width + 1) + x0]! +
        integ[y0 * (width + 1) + x0]!;
      if (sum / ((x1 - x0) * (y1 - y0)) >= density) out[y * width + x] = 1;
    }
  }
  return out;
}

/**
 * 灰阶/斜线填充饼图：没有饱和色时，用「局部深色密度」或「局部边缘纹理密度」把斜线/点阵/花纹
 * 填充的扇区闭合成实心椭圆块，再按二阶矩拟合椭圆（兼容斜拍透视）、校验圆周墨迹覆盖，
 * 最后沿参数角找整条半径都深的径向分界线。
 */
interface FittedEllipse {
  cx: number;
  cy: number;
  a: number;
  b: number;
  theta: number;
}

interface ConicModel {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  mx: number;
  my: number;
  sc: number;
}

function solveLinearSystem(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  const m = matrix.map((row, i) => [...row, rhs[i]!]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(m[row]![col]!) > Math.abs(m[pivot]![col]!)) pivot = row;
    }
    if (Math.abs(m[pivot]![col]!) < 1e-12) return null;
    if (pivot !== col) {
      const tmp = m[col]!;
      m[col] = m[pivot]!;
      m[pivot] = tmp;
    }
    const div = m[col]![col]!;
    for (let j = col; j <= n; j += 1) m[col]![j]! /= div;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = m[row]![col]!;
      if (factor === 0) continue;
      for (let j = col; j <= n; j += 1) m[row]![j]! -= factor * m[col]![j]!;
    }
  }
  return m.map((row) => row[n]!);
}

/** 归一化坐标下的圆锥曲线最小二乘：a x² + b xy + c y² + d x + e y = 1。 */
function fitConicLeastSquares(points: { x: number; y: number }[]): ConicModel | null {
  if (points.length < 5) return null;
  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.x;
    sy += p.y;
  }
  const mx = sx / points.length;
  const my = sy / points.length;
  let vx = 0;
  let vy = 0;
  for (const p of points) {
    vx += (p.x - mx) ** 2;
    vy += (p.y - my) ** 2;
  }
  const sc = Math.max(Math.sqrt(vx / points.length), Math.sqrt(vy / points.length), 1) * 1.3;
  const ata = Array.from({ length: 5 }, () => new Array<number>(5).fill(0));
  const atb = new Array<number>(5).fill(0);
  for (const p of points) {
    const x = (p.x - mx) / sc;
    const y = (p.y - my) / sc;
    const row = [x * x, x * y, y * y, x, y];
    for (let i = 0; i < 5; i += 1) {
      atb[i]! += row[i]!;
      for (let j = 0; j < 5; j += 1) ata[i]![j]! += row[i]! * row[j]!;
    }
  }
  const sol = solveLinearSystem(ata, atb);
  if (!sol) return null;
  return { a: sol[0]!, b: sol[1]!, c: sol[2]!, d: sol[3]!, e: sol[4]!, mx, my, sc };
}

function conicToEllipse(con: ConicModel): FittedEllipse | null {
  const { a, b, c, d, e, mx, my, sc } = con;
  const det = b * b - 4 * a * c;
  if (det >= -1e-9) return null;
  const den = 4 * a * c - b * b;
  const cxN = (b * e - 2 * c * d) / den;
  const cyN = (b * d - 2 * a * e) / den;
  const val = a * cxN * cxN + b * cxN * cyN + c * cyN * cyN + d * cxN + e * cyN - 1;
  if (!Number.isFinite(val) || Math.abs(val) < 1e-12) return null;
  const A = -a / val;
  const B = -b / val;
  const C = -c / val;
  if (!(A > 0 && C > 0)) return null;
  const tr = A + C;
  const diff = A - C;
  const disc = Math.sqrt(Math.max(0, (diff * diff) / 4 + (B * B) / 4));
  const l1 = tr / 2 + disc;
  const l2 = tr / 2 - disc;
  if (!(l1 > 0 && l2 > 0)) return null;
  const majorIsL2 = l2 >= l1;
  // 特征向量：Q=[[A,B/2],[B/2,C]]。取较大半轴（较小特征值）方向作为 a 轴。
  const lam = majorIsL2 ? l2 : l1;
  const other = majorIsL2 ? l1 : l2;
  let vx = B / 2;
  let vy = lam - A;
  if (Math.hypot(vx, vy) < 1e-9) {
    vx = lam - C;
    vy = B / 2;
  }
  const theta = Math.atan2(vy, vx);
  const aPix = (1 / Math.sqrt(Math.max(lam, 1e-12))) * sc;
  const bPix = (1 / Math.sqrt(Math.max(other, 1e-12))) * sc;
  return { cx: cxN * sc + mx, cy: cyN * sc + my, a: aPix, b: bPix, theta };
}

function conicDistance(con: ConicModel, x: number, y: number): number {
  const xn = (x - con.mx) / con.sc;
  const yn = (y - con.my) / con.sc;
  const val = con.a * xn * xn + con.b * xn * yn + con.c * yn * yn + con.d * xn + con.e * yn - 1;
  const gx = 2 * con.a * xn + con.b * yn + con.d;
  const gy = con.b * xn + 2 * con.c * yn + con.e;
  return (Math.abs(val) / Math.max(Math.hypot(gx, gy), 1e-6)) * con.sc;
}

/** RANSAC 椭圆拟合：外缘点里混有粘连的文字/引线/阴影时，仍能锁定占多数的饼图外弧。 */
function ransacEllipse(
  points: { x: number; y: number }[],
  width: number,
  height: number,
): FittedEllipse | null {
  if (points.length < 12) return null;
  const maxSide = Math.max(width, height);
  const minSide = Math.min(width, height);
  const sample: { x: number; y: number }[] = [];
  let seed = 0x9e3779b1;
  const rand = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  let bestConic: ConicModel | null = null;
  let bestInliers = 0;
  let bestDist = Infinity;
  const iterations = Math.min(500, points.length * 4);
  for (let iter = 0; iter < iterations; iter += 1) {
    sample.length = 0;
    const used = new Set<number>();
    while (sample.length < 5) {
      const idx = Math.floor(rand() * points.length);
      if (used.has(idx)) continue;
      used.add(idx);
      sample.push(points[idx]!);
    }
    const conic = fitConicLeastSquares(sample);
    if (!conic) continue;
    const fit = conicToEllipse(conic);
    if (!fit) continue;
    if (!Number.isFinite(fit.cx) || !Number.isFinite(fit.cy)) continue;
    if (fit.cx < -0.2 * width || fit.cx > 1.2 * width) continue;
    if (fit.cy < -0.2 * height || fit.cy > 1.2 * height) continue;
    const hi = Math.max(fit.a, fit.b);
    const lo = Math.min(fit.a, fit.b);
    if (hi > maxSide * 0.65 || lo < Math.max(20, minSide * 0.12)) continue;
    if (lo / hi < 0.42) continue;
    let inliers = 0;
    for (const p of points) {
      if (conicDistance(conic, p.x, p.y) < 3.5) inliers += 1;
    }
    if (inliers > bestInliers || (inliers === bestInliers && hi * lo < bestDist)) {
      bestInliers = inliers;
      bestDist = hi * lo;
      bestConic = conic;
    }
  }
  if (!bestConic || bestInliers < Math.max(12, Math.floor(points.length * 0.35))) return null;
  const inliers = points.filter((p) => conicDistance(bestConic!, p.x, p.y) < 4.2);
  const refined = fitConicLeastSquares(inliers);
  if (refined) {
    const fit = conicToEllipse(refined);
    if (fit) return fit;
  }
  return conicToEllipse(bestConic);
}

function outerBoundaryPoints(
  mask: Uint8Array,
  width: number,
  height: number,
): { x: number; y: number }[] {
  // 从掩膜包围盒中心向每 2° 方向找最远前景点：外弧占多数，文字/引线只是少量离群点。
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return [];
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const maxR = Math.max(width, height) * 0.75;
  const pts: { x: number; y: number }[] = [];
  for (let deg = 0; deg < 360; deg += 2) {
    const ang = (deg * Math.PI) / 180;
    const dx = Math.sin(ang);
    const dy = -Math.cos(ang);
    for (let r = maxR; r > 4; r -= 1) {
      const x = Math.round(cx + dx * r);
      const y = Math.round(cy + dy * r);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      if (mask[y * width + x]) {
        pts.push({ x: cx + dx * r, y: cy + dy * r });
        break;
      }
    }
  }
  return pts;
}

function medianOfNumbers(arr: number[]): number {
  if (arr.length === 0) return 0;
  const sorted = arr.slice().sort((a, b) => a - b);
  const m = sorted.length >> 1;
  return sorted.length % 2 ? sorted[m]! : (sorted[m - 1]! + sorted[m]!) / 2;
}

function quantileOfNumbers(arr: number[], q: number): number {
  if (arr.length === 0) return 0;
  const sorted = arr.slice().sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))));
  return sorted[idx]!;
}

/**
 * 灰阶/花纹/白缝饼图：掩膜块 → 稳健椭圆 → 沿椭圆展开极坐标亮度图 → 检测径向分界。
 * 与旧版「沿射线找最长连续暗段」相比：
 * ① 分界描边/白缝在极坐标里是贯穿全部半径的竖线，用「径向中位脊线（比两侧暗或亮）+ 阶跃」打分，
 *    斜线/点阵/花纹只会穿过某条射线的一小段半径，中位后自然压掉；
 * ② 允许亮缝（分离式饼图白缝）与暗描边两种分界，符号取绝对值；
 * ③ 用稳健 RANSAC 椭圆替代仅看二阶矩的拟合，粘连文字/引线不再把圆心拉偏。
 */
function tryLegacyPieFromBlob(
  blob: Component,
  labels: Int32Array,
  _data: Uint8ClampedArray | Uint8Array,
  darkMask: Uint8Array,
  width: number,
  height: number,
): PieCandidate | null {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let y = blob.y0; y <= blob.y1; y += 1) {
    for (let x = blob.x0; x <= blob.x1; x += 1) {
      if (labels[y * width + x] !== blob.id) continue;
      sx += x;
      sy += y;
      n += 1;
    }
  }
  if (n < 100) return null;
  const cx = sx / n;
  const cy = sy / n;
  let cxx = 0;
  let cxy = 0;
  let cyy = 0;
  for (let y = blob.y0; y <= blob.y1; y += 1) {
    for (let x = blob.x0; x <= blob.x1; x += 1) {
      if (labels[y * width + x] !== blob.id) continue;
      const dx = x - cx;
      const dy = y - cy;
      cxx += dx * dx;
      cxy += dx * dy;
      cyy += dy * dy;
    }
  }
  cxx /= n;
  cxy /= n;
  cyy /= n;
  const det = cxx * cyy - cxy * cxy;
  if (det <= 0) return null;
  const tr = cxx + cyy;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l1 = tr / 2 + disc;
  const l2 = tr / 2 - disc;
  if (l2 <= 0) return null;
  const a = 2 * Math.sqrt(l1);
  const b = 2 * Math.sqrt(l2);
  if (a < Math.max(70, Math.min(width, height) * 0.16) || b < 30 || b / a < 0.5) return null;
  const theta = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  let inside = 0;
  for (let y = blob.y0; y <= blob.y1; y += 1) {
    for (let x = blob.x0; x <= blob.x1; x += 1) {
      if (labels[y * width + x] !== blob.id) continue;
      const dx = x - cx;
      const dy = y - cy;
      const u = (dx * cosT + dy * sinT) / a;
      const v = (-dx * sinT + dy * cosT) / b;
      if (u * u + v * v <= 1.15) inside += 1;
    }
  }
  if (inside / n < 0.9) return null;
  const fill = n / (Math.PI * a * b);
  if (fill < 0.72 || fill > 1.3) return null;
  return slicePieFromEllipseRadial(
    cx,
    cy,
    a,
    b,
    theta,
    darkMask,
    width,
    height,
    [0.96, 1.04, 1.12],
    0.35,
  );
}

function buildEdgeMask(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const total = width * height;
  const lum = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    const o = i * 4;
    lum[i] = 0.299 * data[o]! + 0.587 * data[o + 1]! + 0.114 * data[o + 2]!;
  }
  const edge = new Uint8Array(total);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const gx = x + 1 < width ? Math.abs(lum[i + 1]! - lum[i]!) : 0;
      const gy = y + 1 < height ? Math.abs(lum[i + width]! - lum[i]!) : 0;
      if (gx + gy >= 12) edge[i] = 1;
    }
  }
  return edge;
}

/**
 * 灰阶/花纹/白缝饼图：
 * ① 先用旧版严格校验（面积/填充率/椭圆内占比/圆周覆盖）确认「这是不是饼图」——校验不过直接返回 null，
 *    柱/折线等非饼图不会被新椭圆拟合误判成饼；
 * ② 确认是饼图后，再用稳健 RANSAC 椭圆（多点并集 + 外缘点）+ 极坐标脊线打分切扇区，
 *    改善文字粘连把圆心拉偏、白缝/分离扇区、花纹斜线干扰等问题；新算法失败则退回旧校验给出的候选。
 * 极坐标脊线：分界描边/白缝在展开图里是贯穿全部半径的竖线，取各半径「中心比两侧更暗或更亮」的中位数；
 * 斜线/点阵/花纹只会穿过某条射线的一小段半径，中位后自然压掉。
 */
function detectPieGrayscale(
  darkMask: Uint8Array,
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): PieCandidate | null {
  const total = width * height;
  const tryGroup = (blobs: Component[], labels: Int32Array): PieCandidate | null => {
    let area = 0;
    for (const blob of blobs) {
      for (let y = blob.y0; y <= blob.y1; y += 1) {
        for (let x = blob.x0; x <= blob.x1; x += 1) {
          if (labels[y * width + x] !== blob.id) continue;
          area += 1;
        }
      }
    }
    if (area < Math.max(1200, total * 0.006)) return null;
    const groupMask = new Uint8Array(total);
    for (const blob of blobs) {
      for (let y = blob.y0; y <= blob.y1; y += 1) {
        for (let x = blob.x0; x <= blob.x1; x += 1) {
          if (labels[y * width + x] === blob.id) groupMask[y * width + x] = 1;
        }
      }
    }
    const pts = outerBoundaryPoints(groupMask, width, height);
    const minAxis = Math.max(30, Math.min(width, height) * 0.12);
    const ring = [0.9, 0.97, 1.0, 1.04, 1.1];
    const ransacFit = ransacEllipse(pts, width, height);
    if (ransacFit) {
      const hi = Math.max(ransacFit.a, ransacFit.b);
      const lo = Math.min(ransacFit.a, ransacFit.b);
      if (hi >= Math.max(70, Math.min(width, height) * 0.16) && lo >= minAxis && lo / hi >= 0.42) {
        const pie = slicePieFromEllipse(
          ransacFit.cx,
          ransacFit.cy,
          ransacFit.a,
          ransacFit.b,
          ransacFit.theta,
          data,
          darkMask,
          width,
          height,
          ring,
          0.45,
        );
        if (pie) return pie;
      }
    }
    if (blobs.length === 1) {
      return tryLegacyPieFromBlob(blobs[0]!, labels, data, darkMask, width, height);
    }
    return null;
  };
  const tryBlobs = (regionMask: Uint8Array): PieCandidate | null => {
    const labeled = labelComponents(regionMask, width, height);
    const blobs = labeled.comps
      .filter((c) => {
        const bw = c.x1 - c.x0 + 1;
        const bh = c.y1 - c.y0 + 1;
        const aspect = Math.max(bw, bh) / Math.max(1, Math.min(bw, bh));
        if (aspect > 3.8) return false;
        const borders =
          (c.x0 <= 1 ? 1 : 0) +
          (c.y0 <= 1 ? 1 : 0) +
          (c.x1 >= width - 2 ? 1 : 0) +
          (c.y1 >= height - 2 ? 1 : 0);
        if (borders >= 2) return false;
        return c.area >= Math.max(1500, total * 0.008);
      })
      .sort((a, b) => b.area - a.area)
      .slice(0, 6);
    if (blobs.length === 0) return null;
    const maxArea = blobs[0]!.area;
    const unionBlobs = blobs.filter(
      (c) =>
        c.area >= Math.max(2000, maxArea * 0.12) &&
        c.x0 > 1 &&
        c.y0 > 1 &&
        c.x1 < width - 2 &&
        c.y1 < height - 2,
    );
    const groups: Component[][] = [];
    if (unionBlobs.length >= 2) groups.push(unionBlobs);
    for (const blob of blobs.slice(0, 3)) groups.push([blob]);
    for (const group of groups) {
      const pie = tryGroup(group, labeled.labels);
      if (pie) return pie;
    }
    return null;
  };
  const legacyTryBlobs = (regionMask: Uint8Array): PieCandidate | null => {
    const labeled = labelComponents(regionMask, width, height);
    const blobs = labeled.comps
      .filter((c) => c.area >= Math.max(1500, total * 0.01))
      .sort((a, b) => b.area - a.area)
      .slice(0, 5);
    for (const blob of blobs) {
      const borders =
        (blob.x0 <= 1 ? 1 : 0) +
        (blob.y0 <= 1 ? 1 : 0) +
        (blob.x1 >= width - 2 ? 1 : 0) +
        (blob.y1 >= height - 2 ? 1 : 0);
      if (borders >= 2) continue;
      const pie = tryLegacyPieFromBlob(blob, labeled.labels, data, darkMask, width, height);
      if (pie) return pie;
    }
    return null;
  };
  let edgeMask: Uint8Array | null = null;
  const getEdge = (): Uint8Array => {
    if (!edgeMask) edgeMask = buildEdgeMask(data, width, height);
    return edgeMask;
  };
  // ① 旧版严格校验当闸门：非饼图（柱/折线/网格）在这里被拒绝，分类准确率不回归。
  let legacy: PieCandidate | null = null;
  let legacyFromOutline = false;
  for (const density of [0.2, 0.14]) {
    legacy = legacyTryBlobs(densityClosed(darkMask, width, height, 8, density));
    if (legacy) break;
  }
  if (!legacy) {
    legacy = legacyTryBlobs(densityClosed(getEdge(), width, height, 8, 0.45));
  }
  if (!legacy) {
    legacy = detectPieOutline(data, width, height);
    legacyFromOutline = Boolean(legacy);
  }
  if (!legacy) return null;
  // 线稿路径（无填充、Hough 椭圆）沿用径向长连续段打分即可，不再用极坐标脊线覆盖，避免纸面渐变引入伪分界。
  if (legacyFromOutline) return legacy;
  // ② 确认是饼图后，尝试改进定位与分段；失败则保留旧候选。
  let improved: PieCandidate | null = null;
  for (const half of [4, 8]) {
    for (const density of [0.2, 0.14]) {
      improved = tryBlobs(densityClosed(darkMask, width, height, half, density));
      if (improved) break;
    }
    if (improved) break;
  }
  if (!improved) {
    for (const half of [4, 6, 8]) {
      improved = tryBlobs(densityClosed(getEdge(), width, height, half, 0.45));
      if (improved) break;
    }
  }
  return improved ?? legacy;
}

/**
 * 线稿饼图的径向长连续段打分（沿用旧版）：每个参数角沿 0.28–0.94 半径逐像素采样，
 * 分界线必须是连续的一条暗线；斜线/点阵填充只会留下断续暗点。用于 Hough 线稿路径。
 */
function slicePieFromEllipseRadial(
  cx: number,
  cy: number,
  a: number,
  b: number,
  theta: number,
  darkMask: Uint8Array,
  width: number,
  height: number,
  ringFracs: number[],
  ringMin: number,
): PieCandidate | null {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const toXY = (ux: number, uy: number): [number, number] => [
    cx + ux * cosT - uy * sinT,
    cy + ux * sinT + uy * cosT,
  ];
  const RING = 180;
  let ringHits = 0;
  const isDarkNear = (px: number, py: number, r: number): boolean => {
    const x0 = Math.max(0, Math.round(px) - r);
    const x1 = Math.min(width - 1, Math.round(px) + r);
    const y0 = Math.max(0, Math.round(py) - r);
    const y1 = Math.min(height - 1, Math.round(py) + r);
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (darkMask[y * width + x]) return true;
      }
    }
    return false;
  };
  for (let i = 0; i < RING; i += 1) {
    const ang = (i / RING) * Math.PI * 2;
    let hit = false;
    for (const frac of ringFracs) {
      const ux = a * frac * Math.sin(ang);
      const uy = -b * frac * Math.cos(ang);
      const [px, py] = toXY(ux, uy);
      if (isDarkNear(px, py, 2)) {
        hit = true;
        break;
      }
    }
    if (hit) ringHits += 1;
  }
  if (ringHits / RING < ringMin) return null;

  const BINS = 720;
  const RAYS = 24;
  const score = new Float32Array(BINS);
  for (let i = 0; i < BINS; i += 1) {
    const ang = ((i + 0.5) / BINS) * Math.PI * 2;
    let best = 0;
    let cur = 0;
    let gap = 0;
    for (let k = 0; k < RAYS; k += 1) {
      const r = 0.28 + (0.66 * k) / (RAYS - 1);
      const ux = a * r * Math.sin(ang);
      const uy = -b * r * Math.cos(ang);
      const [px, py] = toXY(ux, uy);
      const nx = Math.cos(ang);
      const ny = Math.sin(ang);
      let dark = false;
      for (const t of [-1, 0, 1]) {
        const x = Math.round(px + t * nx);
        const y = Math.round(py + t * ny);
        if (x >= 0 && y >= 0 && x < width && y < height && darkMask[y * width + x] === 1) {
          dark = true;
          break;
        }
      }
      if (dark) {
        cur += 1;
        if (cur > best) best = cur;
        gap = 0;
      } else if (gap < 1 && cur > 0) {
        gap += 1;
      } else {
        cur = 0;
        gap = 0;
      }
    }
    score[i] = best / RAYS;
  }
  const smooth = new Float32Array(BINS);
  for (let i = 0; i < BINS; i += 1) {
    let m = 0;
    for (let k = -2; k <= 2; k += 1) {
      const v = score[(((i + k) % BINS) + BINS) % BINS]!;
      if (v > m) m = v;
    }
    smooth[i] = m;
  }
  const RAY_THR = 0.65;
  let startBin = 0;
  for (let i = 0; i < BINS; i += 1) {
    if (smooth[i]! < RAY_THR) {
      startBin = i;
      break;
    }
  }
  const boundary: number[] = [];
  let runLast = -1;
  let runSum = 0;
  let runLen = 0;
  const flushBoundary = (): void => {
    if (runLen > 0) {
      const angle = (((runSum / runLen + 0.5) / BINS) * 360) % 360;
      boundary.push(angle);
    }
    runLast = -1;
    runSum = 0;
    runLen = 0;
  };
  for (let step = 0; step < BINS; step += 1) {
    const i = (startBin + step) % BINS;
    if (smooth[i]! >= RAY_THR) {
      if (runLast === -1) {
        runLast = i;
        runSum = i;
        runLen = 1;
      } else if (i - runLast <= 2) {
        runLast = i;
        runSum += i;
        runLen += 1;
      } else {
        flushBoundary();
        runLast = i;
        runSum = i;
        runLen = 1;
      }
    }
  }
  flushBoundary();
  if (boundary.length < 2) return null;
  boundary.sort((p, q) => p - q);
  const slices: GeoPieSlice[] = [];
  for (let k = 0; k < boundary.length; k += 1) {
    const startAngle = boundary[k]!;
    const next = k + 1 < boundary.length ? boundary[k + 1]! : boundary[0]! + 360;
    const sweep = next - startAngle;
    if (sweep < 6) continue;
    slices.push({ startAngle, endAngle: startAngle + sweep });
  }
  if (slices.length < 2) return null;
  const covered = slices.reduce((s, x) => s + (x.endAngle - x.startAngle), 0);
  if (covered < 300) return null;
  return { cx, cy, radius: (a + b) / 2, slices };
}

/**
 * 给定椭圆（中心 / 半轴 / 长轴角）对灰阶饼图做校验与切扇区：圆周墨迹覆盖 + 极坐标径向分界打分。
 * 分界线（或分离式饼图的白缝）在极坐标展开图里是贯穿全部半径的竖线：对每个角度求各半径上的
 * 「脊线强度（比左右邻域更暗/更亮）」与「左右阶跃」的中位数；斜线/点阵/花纹只会穿过某些半径，
 * 中位后被压掉。最终合并同色段、吸收窄的描边/过渡段并保持 360° 完整覆盖。
 */
function slicePieFromEllipse(
  cx: number,
  cy: number,
  a: number,
  b: number,
  theta: number,
  data: Uint8ClampedArray | Uint8Array,
  darkMask: Uint8Array,
  width: number,
  height: number,
  ringFracs: number[],
  ringMin: number,
): PieCandidate | null {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const toXY = (ux: number, uy: number): [number, number] => [
    cx + ux * cosT - uy * sinT,
    cy + ux * sinT + uy * cosT,
  ];
  const RING = 180;
  let ringHits = 0;
  const isDarkNear = (px: number, py: number, r: number): boolean => {
    const x0 = Math.max(0, Math.round(px) - r);
    const x1 = Math.min(width - 1, Math.round(px) + r);
    const y0 = Math.max(0, Math.round(py) - r);
    const y1 = Math.min(height - 1, Math.round(py) + r);
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (darkMask[y * width + x]) return true;
      }
    }
    return false;
  };
  for (let i = 0; i < RING; i += 1) {
    const ang = (i / RING) * Math.PI * 2;
    let hit = false;
    for (const frac of ringFracs) {
      const ux = a * frac * Math.sin(ang);
      const uy = -b * frac * Math.cos(ang);
      const [px, py] = toXY(ux, uy);
      if (isDarkNear(px, py, 2)) {
        hit = true;
        break;
      }
    }
    if (hit) ringHits += 1;
  }
  if (ringHits / RING < ringMin) return null;

  const BINS = 720;
  const RADII = 36;
  const lumRows = new Float32Array(RADII * BINS);
  for (let j = 0; j < RADII; j += 1) {
    const rr = 0.3 + (0.63 * j) / (RADII - 1);
    for (let i = 0; i < BINS; i += 1) {
      const ang = ((i + 0.5) / BINS) * Math.PI * 2;
      const ux = a * rr * Math.sin(ang);
      const uy = -b * rr * Math.cos(ang);
      const [px, py] = toXY(ux, uy);
      const x = Math.round(px);
      const y = Math.round(py);
      let lum = 255;
      if (x >= 0 && y >= 0 && x < width && y < height) {
        const o = (y * width + x) * 4;
        lum = 0.299 * data[o]! + 0.587 * data[o + 1]! + 0.114 * data[o + 2]!;
      }
      lumRows[j * BINS + i] = lum;
    }
  }
  const score = new Float32Array(BINS);
  for (let i = 0; i < BINS; i += 1) {
    const ridges: number[] = [];
    for (let j = 0; j < RADII; j += 1) {
      const base = j * BINS;
      const leftWin: number[] = [];
      const rightWin: number[] = [];
      for (let k = 0; k < 4; k += 1) {
        leftWin.push(lumRows[base + ((((i - 9 + k) % BINS) + BINS) % BINS)]!);
        rightWin.push(lumRows[base + ((((i + 6 + k) % BINS) + BINS) % BINS)]!);
      }
      const centerWin: number[] = [];
      for (let k = -2; k <= 2; k += 1) {
        centerWin.push(lumRows[base + ((((i + k) % BINS) + BINS) % BINS)]!);
      }
      const left = medianOfNumbers(leftWin);
      const right = medianOfNumbers(rightWin);
      const center = quantileOfNumbers(centerWin, 0.2);
      ridges.push(Math.min(left, right) - center);
    }
    score[i] = Math.abs(medianOfNumbers(ridges));
  }
  const THRESHOLD = 10;
  const MIN_DIST = 8;
  const order = Array.from({ length: BINS }, (_, i) => i).sort((p, q) => score[q]! - score[p]!);
  const boundaries: number[] = [];
  for (const i of order) {
    if (score[i]! < THRESHOLD) break;
    const near = boundaries.some((u) => {
      const d = Math.abs(i - u);
      return Math.min(d, BINS - d) <= MIN_DIST;
    });
    if (!near) boundaries.push(i);
  }
  if (boundaries.length < 2) return null;
  boundaries.sort((p, q) => p - q);

  const medianColorAt = (start: number, len: number): [number, number, number] => {
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    const step = Math.max(1, Math.floor(len / 12));
    for (let k = 0; k < len; k += step) {
      const i = (((start + k) % BINS) + BINS) % BINS;
      for (let j = 0; j < RADII; j += 2) {
        const ang = ((i + 0.5) / BINS) * Math.PI * 2;
        const rr = 0.3 + (0.63 * j) / (RADII - 1);
        const ux = a * rr * Math.sin(ang);
        const uy = -b * rr * Math.cos(ang);
        const [px, py] = toXY(ux, uy);
        const x = Math.round(px);
        const y = Math.round(py);
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const o = (y * width + x) * 4;
        rs.push(data[o]!);
        gs.push(data[o + 1]!);
        bs.push(data[o + 2]!);
      }
    }
    return [medianOfNumbers(rs), medianOfNumbers(gs), medianOfNumbers(bs)];
  };
  interface GRun {
    start: number;
    len: number;
    color: [number, number, number];
  }
  const runs: GRun[] = boundaries.map((b, k) => {
    const next = boundaries[(k + 1) % boundaries.length]!;
    const len = next > b ? next - b : next + BINS - b;
    return { start: b, len, color: medianColorAt(b, len) };
  });
  const colorDist3 = (p: [number, number, number], q: [number, number, number]): number =>
    Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const mergePair = (i: number): void => {
    const n = runs.length;
    const p = runs[i]!;
    const q = runs[(i + 1) % n]!;
    const start = p.start;
    const len = p.len + q.len;
    const merged: GRun = { start, len, color: medianColorAt(start, len) };
    if (i === n - 1) {
      runs[0] = merged;
      runs.pop();
    } else {
      runs.splice(i, 2, merged);
    }
  };
  const COLOR_MERGE = 8;
  const NARROW_DEG = 4.0;
  let guard = 0;
  while (guard < 400) {
    guard += 1;
    const n = runs.length;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let k = 0; k < n; k += 1) {
      const d = colorDist3(runs[k]!.color, runs[(k + 1) % n]!.color);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = k;
      }
    }
    if (bestIdx >= 0 && bestDist < COLOR_MERGE) {
      mergePair(bestIdx);
      continue;
    }
    let narrowIdx = -1;
    for (let k = 0; k < runs.length; k += 1) {
      if ((runs[k]!.len / BINS) * 360 < NARROW_DEG) {
        narrowIdx = k;
        break;
      }
    }
    if (narrowIdx < 0) break;
    const k = narrowIdx;
    const m = runs.length;
    const cur = runs[k]!;
    const prev = runs[(k - 1 + m) % m]!;
    const next = runs[(k + 1) % m]!;
    const dp = colorDist3(cur.color, prev.color);
    const dn = colorDist3(cur.color, next.color);
    const dpn = colorDist3(prev.color, next.color);
    if (dpn <= COLOR_MERGE) {
      const start = prev.start;
      const len = prev.len + cur.len + next.len;
      const merged: GRun = { start, len, color: medianColorAt(start, len) };
      if (k === 0) {
        runs[m - 1] = merged;
        runs.splice(0, 2);
      } else if (k === m - 1) {
        runs[m - 2] = merged;
        runs.splice(m - 1, 1);
        runs.splice(0, 1);
      } else {
        runs.splice(k - 1, 3, merged);
      }
    } else if (dp <= dn && dp <= COLOR_MERGE) {
      const start = prev.start;
      const len = prev.len + cur.len;
      const merged: GRun = { start, len, color: medianColorAt(start, len) };
      if (k === 0) {
        runs[m - 1] = merged;
        runs.splice(0, 1);
      } else {
        runs[k - 1] = merged;
        runs.splice(k, 1);
      }
    } else if (dn < dp && dn <= COLOR_MERGE) {
      const start = cur.start;
      const len = cur.len + next.len;
      const merged: GRun = { start, len, color: medianColorAt(start, len) };
      if (k === m - 1) {
        runs[0] = merged;
        runs.splice(m - 1, 1);
      } else {
        runs[k] = merged;
        runs.splice(k + 1, 1);
      }
    } else {
      const half = Math.floor(cur.len / 2);
      prev.len += half;
      const ni = (k + 1) % m;
      runs[ni]!.start = cur.start + half;
      runs[ni]!.len += cur.len - half;
      runs.splice(k, 1);
    }
  }
  const slices: GeoPieSlice[] = [];
  for (const r of runs) {
    const sweep = (r.len / BINS) * 360;
    if (sweep < 0.5) continue;
    const startAngle = ((((r.start / BINS) * 360) % 360) + 360) % 360;
    slices.push({ startAngle, endAngle: startAngle + sweep });
  }
  if (slices.length < 2) return null;
  const covered = slices.reduce((s, x) => s + (x.endAngle - x.startAngle), 0);
  if (covered < 300) return null;
  return { cx, cy, radius: (a + b) / 2, slices };
}

/**
 * 线稿饼图（铅笔手绘、皱纸照片等）：扇区内部没有填充、纸面受光不匀，密度闭包/边缘纹理都找不到实心圆盘。
 * 改为结构化检测：局部自适应墨迹掩膜 → Hough 直线找径向分界线 → 交点聚类求圆心 →
 * 沿射线最远墨迹点拟合椭圆（固定圆心的圆锥曲线最小二乘 + 迭代剔除外点）→ 复用径向打分切扇区。
 */
function detectPieOutline(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): PieCandidate | null {
  const ink = localInkMask(data, width, height);
  const halfW = Math.ceil(width / 2);
  const halfH = Math.ceil(height / 2);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (ink[y * width + x]) {
        xs.push(x >> 1);
        ys.push(y >> 1);
      }
    }
  }
  const nPix = xs.length;
  if (nPix < 400) return null;
  // Hough：180 个角度 × rho 累加器（半分辨率）
  const diag = Math.ceil(Math.hypot(halfW, halfH)) + 1;
  const R = 2 * diag + 1;
  const acc = new Int32Array(180 * R);
  const cosT = new Float64Array(180);
  const sinT = new Float64Array(180);
  for (let t = 0; t < 180; t += 1) {
    const th = (t * Math.PI) / 180;
    cosT[t] = Math.cos(th);
    sinT[t] = Math.sin(th);
  }
  for (let k = 0; k < nPix; k += 1) {
    const x = xs[k]!;
    const y = ys[k]!;
    for (let t = 0; t < 180; t += 1) {
      const r = Math.round(x * cosT[t]! + y * sinT[t]!) + diag;
      acc[t * R + r]! += 1;
    }
  }
  // 峰值：票数门槛按图幅缩放，非极大值抑制后取前 36 条
  const voteMin = Math.max(20, Math.round(Math.min(halfW, halfH) * 0.07));
  const cands: { v: number; t: number; r: number }[] = [];
  for (let t = 0; t < 180; t += 1) {
    const base = t * R;
    for (let r = 1; r < R - 1; r += 1) {
      const v = acc[base + r]!;
      if (v >= voteMin && v >= acc[base + r - 1]! && v >= acc[base + r + 1]!) {
        cands.push({ v, t, r: r - diag });
      }
    }
  }
  cands.sort((p, q) => q.v - p.v);
  const lines: { t: number; r: number }[] = [];
  for (const c of cands) {
    if (lines.some((l) => Math.abs(l.t - c.t) <= 2 && Math.abs(l.r - c.r) <= 4)) continue;
    lines.push({ t: c.t, r: c.r });
    if (lines.length >= 36) break;
  }
  if (lines.length < 6) return null;
  // 两两求交 → 8px 网格聚类，交点最多的格子即圆心（径向分界线全部交于圆心）
  const binSize = 8;
  const binCount = new Map<number, { n: number; sx: number; sy: number }>();
  for (let i = 0; i < lines.length; i += 1) {
    const l1 = lines[i]!;
    const th1 = (l1.t * Math.PI) / 180;
    for (let j = i + 1; j < lines.length; j += 1) {
      const l2 = lines[j]!;
      const th2 = (l2.t * Math.PI) / 180;
      const det = Math.cos(th1) * Math.sin(th2) - Math.cos(th2) * Math.sin(th1);
      if (Math.abs(det) < 0.2) continue;
      const x = (l1.r * Math.sin(th2) - l2.r * Math.sin(th1)) / det;
      const y = (l2.r * Math.cos(th1) - l1.r * Math.cos(th2)) / det;
      if (x < -40 || x > halfW + 40 || y < -40 || y > halfH + 40) continue;
      const key = (Math.round(x / binSize) + 1000) * 4096 + (Math.round(y / binSize) + 1000);
      const cur = binCount.get(key);
      if (cur) {
        cur.n += 1;
        cur.sx += x;
        cur.sy += y;
      } else {
        binCount.set(key, { n: 1, sx: x, sy: y });
      }
    }
  }
  let bestBin: { n: number; sx: number; sy: number } | null = null;
  for (const b of binCount.values()) if (!bestBin || b.n > bestBin.n) bestBin = b;
  if (!bestBin || bestBin.n < 10) return null;
  const cx = (bestBin.sx / bestBin.n) * 2;
  const cy = (bestBin.sy / bestBin.n) * 2;
  // 径向线扇形校验：饼图的分界线过圆心且方向铺满一圈；图表边框/网格线只有横竖两个方向，
  // 其交点聚类也会落在「圆心」但过该点的直线方向单一，借此排除线图/网格的伪圆心。
  let thru = 0;
  const dirBins = new Set<number>();
  for (const l of lines) {
    const dist = Math.abs((cx / 2) * cosT[l.t]! + (cy / 2) * sinT[l.t]! - l.r);
    if (dist <= 3) {
      thru += 1;
      dirBins.add(Math.floor(((l.t + 90) % 180) / 15));
    }
  }
  if (thru < 8 || dirBins.size < 8) return null;
  // 外缘点：每个角度沿射线找最远的墨迹（外圈描边）；文字/污点等离群点由迭代剔除处理
  const maxR = Math.min(width, height) * 0.47;
  const rMin = Math.max(20, Math.min(width, height) * 0.06);
  const ptsX: number[] = [];
  const ptsY: number[] = [];
  for (let deg = 0; deg < 360; deg += 1) {
    const ang = (deg * Math.PI) / 180;
    const dx = Math.sin(ang);
    const dy = -Math.cos(ang);
    for (let r = maxR; r >= rMin; r -= 1) {
      const x = Math.round(cx + dx * r);
      const y = Math.round(cy + dy * r);
      if (x >= 0 && y >= 0 && x < width && y < height && ink[y * width + x]) {
        ptsX.push(cx + dx * r);
        ptsY.push(cy + dy * r);
        break;
      }
    }
  }
  if (ptsX.length < 60) return null;
  // 固定圆心的圆锥曲线 A·dx² + B·dx·dy + C·dy² = 1 最小二乘，迭代剔除离群点
  let keep: number[] = ptsX.map((_, i) => i);
  let A = 0;
  let B = 0;
  let C = 0;
  for (let iter = 0; iter < 5; iter += 1) {
    let sxx = 0;
    let sxy = 0;
    let syy = 0;
    let sxxxx = 0;
    let sxxxy = 0;
    let sxxyy = 0;
    let sxyyy = 0;
    let syyyy = 0;
    for (const i of keep) {
      const x = ptsX[i]! - cx;
      const y = ptsY[i]! - cy;
      const x2 = x * x;
      const y2 = y * y;
      const xy = x * y;
      sxx += x2;
      sxy += xy;
      syy += y2;
      sxxxx += x2 * x2;
      sxxxy += x2 * xy;
      sxxyy += x2 * y2;
      sxyyy += xy * y2;
      syyyy += y2 * y2;
    }
    const sol = solve3(
      sxxxx,
      sxxxy,
      sxxyy,
      sxxxy,
      sxxyy,
      sxyyy,
      sxxyy,
      sxyyy,
      syyyy,
      sxx,
      sxy,
      syy,
    );
    if (!sol) break;
    A = sol[0];
    B = sol[1];
    C = sol[2];
    const nextKeep: number[] = [];
    for (const i of keep) {
      const x = ptsX[i]! - cx;
      const y = ptsY[i]! - cy;
      const val = A * x * x + B * x * y + C * y * y;
      if (val <= 0) continue;
      if (Math.abs(Math.sqrt(val) - 1) < 0.05) nextKeep.push(i);
    }
    if (nextKeep.length < 40) break;
    keep = nextKeep;
  }
  if (A <= 0 || C <= 0) return null;
  if (B * B - 4 * A * C >= 0) return null;
  const theta = 0.5 * Math.atan2(-B, C - A);
  const half = (A + C) / 2;
  const dd = Math.sqrt(Math.max(0, ((A - C) * (A - C)) / 4 + (B * B) / 4));
  const lam1 = half - dd;
  const lam2 = half + dd;
  if (lam1 <= 0 || lam2 <= 0) return null;
  const a = 1 / Math.sqrt(lam1);
  const b = 1 / Math.sqrt(lam2);
  // 饼图主体必须占画面一定比例：标题/文字块/图表局部形成的圆状轮廓不算
  if (a < Math.max(70, Math.min(width, height) * 0.16) || b < 30 || b / a < 0.5) return null;
  return slicePieFromEllipseRadial(
    cx,
    cy,
    a,
    b,
    theta,
    ink,
    width,
    height,
    [0.94, 0.97, 1.0, 1.03, 1.06],
    0.5,
  );
}

function emptyGeo(width: number, height: number): GeoResult {
  return {
    chartType: "unknown",
    imageWidth: width,
    imageHeight: height,
    plotBox: null,
    bars: [],
    points: [],
    slices: [],
    axisPixels: [],
  };
}

interface InkColorMode {
  r: number;
  g: number;
  b: number;
  weight: number;
}

const INK_COLOR_RADIUS = 22;

/**
 * 墨迹颜色聚类（饱和色 + 中性灰墨迹两类样本）：
 * 饱和色只用「核心像素」——饱和度 ≥40 且不低于 5×5 邻域最大饱和度的 75%，压掉与白底混合的抗锯齿浅边；
 * 中性墨迹（饱和度 <30、灰度 50–215）同样入样，覆盖灰/黑折线（黑字/坐标轴灰度更低，不抢主色）。
 * 量化到 16 级色箱后按箱重降序贪心并簇（簇心距离 < 半径），再做一遍簇间合并。返回按权重降序。
 */
function clusterInkColors(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): InkColorMode[] {
  const total = width * height;
  const chroma = new Float32Array(total);
  const lum = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    const o = i * 4;
    if (data[o + 3]! < 16) continue;
    const r = data[o]!;
    const g = data[o + 1]!;
    const b = data[o + 2]!;
    chroma[i] = Math.max(r, g, b) - Math.min(r, g, b);
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }
  // 5×5 局部最大饱和度（可分离：先横向窗口再纵向窗口）
  const rowMax = new Float32Array(total);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      let m = chroma[row + x]!;
      if (x > 0 && chroma[row + x - 1]! > m) m = chroma[row + x - 1]!;
      if (x > 1 && chroma[row + x - 2]! > m) m = chroma[row + x - 2]!;
      if (x + 1 < width && chroma[row + x + 1]! > m) m = chroma[row + x + 1]!;
      if (x + 2 < width && chroma[row + x + 2]! > m) m = chroma[row + x + 2]!;
      rowMax[row + x] = m;
    }
  }
  const BINS = 16 * 16 * 16;
  const binW = new Float64Array(BINS);
  const binR = new Float64Array(BINS);
  const binG = new Float64Array(BINS);
  const binB = new Float64Array(BINS);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const c = chroma[i]!;
      let sample = false;
      if (c >= 40) {
        let lm = c;
        for (let dy = -2; dy <= 2; dy += 1) {
          const yy = y + dy;
          if (yy < 0 || yy >= height) continue;
          const v = rowMax[yy * width + x]!;
          if (v > lm) lm = v;
        }
        sample = c >= lm * 0.75;
      } else if (c < 30) {
        const l = lum[i]!;
        sample = l >= 50 && l <= 215;
      }
      if (!sample) continue;
      const o = i * 4;
      const r = data[o]!;
      const g = data[o + 1]!;
      const b = data[o + 2]!;
      const key = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4);
      binW[key] = binW[key]! + 1;
      binR[key] = binR[key]! + r;
      binG[key] = binG[key]! + g;
      binB[key] = binB[key]! + b;
    }
  }
  const order: number[] = [];
  for (let k = 0; k < BINS; k += 1) if (binW[k]! >= 4) order.push(k);
  order.sort((a, b) => binW[b]! - binW[a]!);
  const modes: InkColorMode[] = [];
  const radiusSq = INK_COLOR_RADIUS * INK_COLOR_RADIUS;
  for (const k of order) {
    const w = binW[k]!;
    const cr = binR[k]! / w;
    const cg = binG[k]! / w;
    const cb = binB[k]! / w;
    let best = -1;
    let bestD = radiusSq;
    for (let m = 0; m < modes.length; m += 1) {
      const md = modes[m]!;
      const d = (cr - md.r) ** 2 + (cg - md.g) ** 2 + (cb - md.b) ** 2;
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    if (best >= 0) {
      const md = modes[best]!;
      const nw = md.weight + w;
      md.r = (md.r * md.weight + cr * w) / nw;
      md.g = (md.g * md.weight + cg * w) / nw;
      md.b = (md.b * md.weight + cb * w) / nw;
      md.weight = nw;
    } else if (modes.length < 48) {
      modes.push({ r: cr, g: cg, b: cb, weight: w });
    }
  }
  modes.sort((a, b) => b.weight - a.weight);
  // 二次合并：贪心聚类会把同一色系拉成多个簇，簇心相距 < 0.85 倍半径的合并
  const mergeSq = (INK_COLOR_RADIUS * 0.85) ** 2;
  const merged: InkColorMode[] = [];
  for (const md of modes) {
    let target: InkColorMode | null = null;
    let bestD = mergeSq;
    for (const km of merged) {
      const d = (md.r - km.r) ** 2 + (md.g - km.g) ** 2 + (md.b - km.b) ** 2;
      if (d < bestD) {
        bestD = d;
        target = km;
      }
    }
    if (target) {
      const nw = target.weight + md.weight;
      target.r = (target.r * target.weight + md.r * md.weight) / nw;
      target.g = (target.g * target.weight + md.g * md.weight) / nw;
      target.b = (target.b * target.weight + md.b * md.weight) / nw;
      target.weight = nw;
    } else {
      merged.push({ ...md });
    }
  }
  merged.sort((a, b) => b.weight - a.weight);
  return merged;
}

function traceMeanByX(points: GeoPoint[]): Map<number, number> {
  const acc = new Map<number, [number, number]>();
  for (const p of points) {
    const key = Math.round(p.x);
    const cur = acc.get(key);
    if (cur) {
      cur[0] += p.y;
      cur[1] += 1;
    } else {
      acc.set(key, [p.y, 1]);
    }
  }
  const out = new Map<number, number>();
  for (const [key, val] of acc) out.set(key, val[0] / val[1]);
  return out;
}

/** 两条逐列中心线是否几乎重合（同一系列被拆成多个近似色簇时去重用）。 */
function tracesCoincide(a: GeoPoint[], b: GeoPoint[]): boolean {
  if (a.length < 8 || b.length < 8) return false;
  const am = traceMeanByX(a);
  const bm = traceMeanByX(b);
  if (am.size === 0 || bm.size === 0) return false;
  let overlap = 0;
  let sum = 0;
  for (const [x, yb] of bm) {
    const ya = am.get(x);
    if (ya === undefined) continue;
    overlap += 1;
    sum += Math.abs(ya - yb);
  }
  const shorter = Math.min(am.size, bm.size);
  if (overlap < shorter * 0.5) return false;
  return sum / overlap <= 5;
}

/**
 * 多系列折线拆分：把相互交叉/粘连的多条折线按主色拆成各自独立的系列。
 * 对每个主色候选建掩膜 → 连通域 → 复用 pickLinePoints（跨缺口续接、圆点标记、RDP 简化），
 * 过滤掉横向跨度不足 / 点数过少 / 与更强候选轨迹重合的候选；至少剩 2 条才返回。
 */

interface LegendSwatch {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  r: number;
  g: number;
  b: number;
}

/**
 * 图例色点检测：小尺寸（8–36px）实心高饱和连通块，且至少 3 个中心落在同一行（|Δcy|≤12）
 * 或同一列（|Δcx|≤12）才算图例。折线节点与线条相连不会形成孤立小块，散点也不会排成一行；
 * 多行图例（如 7+7）按行聚类后全部并入。返回图例主色与包围盒（供追踪时剔除图例区）。
 */
function detectLegendSwatches(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): { colors: { r: number; g: number; b: number }[]; boxes: LegendSwatch[] } {
  const total = width * height;
  const satMask = new Uint8Array(total);
  const chromaArr = new Uint16Array(total);
  for (let i = 0; i < total; i += 1) {
    const o = i * 4;
    if (data[o + 3]! < 16) continue;
    const r = data[o]!;
    const g = data[o + 1]!;
    const b = data[o + 2]!;
    const c = Math.max(r, g, b) - Math.min(r, g, b);
    if (c >= 40) {
      satMask[i] = 1;
      chromaArr[i] = c;
    }
  }
  const labeled = labelComponents(satMask, width, height);
  const cands: LegendSwatch[] = [];
  for (const c of labeled.comps) {
    const w = c.x1 - c.x0 + 1;
    const h = c.y1 - c.y0 + 1;
    if (w < 8 || w > 36 || h < 8 || h > 36) continue;
    if (c.area < w * h * 0.45) continue;
    const ratio = w / h;
    if (ratio < 0.55 || ratio > 1.85) continue;
    let maxC = 0;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let n = 0;
    for (let y = c.y0; y <= c.y1; y += 1) {
      for (let x = c.x0; x <= c.x1; x += 1) {
        const i = y * width + x;
        if (labeled.labels[i] !== c.id) continue;
        if (chromaArr[i]! > maxC) maxC = chromaArr[i]!;
      }
    }
    const coreT = Math.max(40, maxC * 0.8);
    for (let y = c.y0; y <= c.y1; y += 1) {
      for (let x = c.x0; x <= c.x1; x += 1) {
        const i = y * width + x;
        if (labeled.labels[i] !== c.id) continue;
        if (chromaArr[i]! < coreT) continue;
        const o = i * 4;
        sumR += data[o]!;
        sumG += data[o + 1]!;
        sumB += data[o + 2]!;
        n += 1;
      }
    }
    if (n < 16) continue;
    cands.push({
      x0: c.x0,
      y0: c.y0,
      x1: c.x1,
      y1: c.y1,
      r: sumR / n,
      g: sumG / n,
      b: sumB / n,
    });
  }
  if (cands.length < 3) return { colors: [], boxes: [] };
  const inGroup = new Uint8Array(cands.length);
  const cyOf = (c: LegendSwatch) => (c.y0 + c.y1) / 2;
  const cxOf = (c: LegendSwatch) => (c.x0 + c.x1) / 2;
  const markRows = (key: "row" | "col"): void => {
    for (let i = 0; i < cands.length; i += 1) {
      const a = cands[i]!;
      const members: number[] = [i];
      for (let j = 0; j < cands.length; j += 1) {
        if (i === j) continue;
        const b = cands[j]!;
        if (key === "row" ? Math.abs(cyOf(a) - cyOf(b)) <= 12 : Math.abs(cxOf(a) - cxOf(b)) <= 12) {
          members.push(j);
        }
      }
      if (members.length >= 3) {
        // 同行/同列色点尺寸应大体一致（数据点标记与图例混排时也能分辨）
        const aw = a.x1 - a.x0 + 1;
        const ah = a.y1 - a.y0 + 1;
        const ok = members.every((m) => {
          const b = cands[m]!;
          const bw = b.x1 - b.x0 + 1;
          const bh = b.y1 - b.y0 + 1;
          return bw / aw <= 1.8 && aw / bw <= 1.8 && bh / ah <= 1.8 && ah / bh <= 1.8;
        });
        if (ok) for (const m of members) inGroup[m] = 1;
      }
    }
  };
  markRows("row");
  markRows("col");
  const boxes = cands.filter((_, i) => inGroup[i] === 1);
  if (boxes.length < 3) return { colors: [], boxes: [] };
  // 图例色去重（同一颜色重复出现时只取一次）
  const colors: { r: number; g: number; b: number }[] = [];
  for (const b of boxes) {
    const near = colors.find(
      (c) => (c.r - b.r) ** 2 + (c.g - b.g) ** 2 + (c.b - b.b) ** 2 < 14 * 14,
    );
    if (!near) colors.push({ r: b.r, g: b.g, b: b.b });
  }
  return { colors, boxes };
}

/** 按「沿白底混合方向」的色相射线归属：抗锯齿/扫描变浅的同色线像素仍归同一主色。 */
function rayFit(r: number, g: number, b: number, p: InkColorMode): { t: number; res: number } {
  const vr = p.r - 255;
  const vg = p.g - 255;
  const vb = p.b - 255;
  const lenSq = vr * vr + vg * vg + vb * vb;
  if (lenSq < 1) return { t: 0, res: Infinity };
  const dr = r - 255;
  const dg = g - 255;
  const db = b - 255;
  const t = (dr * vr + dg * vg + db * vb) / lenSq;
  const rr = dr - t * vr;
  const rg = dg - t * vg;
  const rb = db - t * vb;
  return { t, res: Math.sqrt(rr * rr + rg * rg + rb * rb) };
}

/** 用整张颜色掩膜沿列追踪补全轨迹：交叉/转折处不会像单段续接那样丢失后半条线。 */
function buildMaskTrace(
  mask: Uint8Array,
  width: number,
  height: number,
  seed: GeoPoint[],
): GeoPoint[] {
  if (seed.length < 2) return seed;
  const seedSorted = [...seed].sort((a, b) => a.x - b.x);
  const seedAt = new Map<number, number>();
  for (const p of seedSorted) seedAt.set(Math.round(p.x), p.y);
  const runsAt = (x: number): number[] => {
    const out: number[] = [];
    let start = -1;
    let sum = 0;
    let n = 0;
    for (let y = 0; y < height; y += 1) {
      if (mask[y * width + x]) {
        if (start < 0) start = y;
        sum += y;
        n += 1;
      } else if (start >= 0) {
        out.push(sum / n);
        start = -1;
        sum = 0;
        n = 0;
      }
    }
    if (start >= 0) out.push(sum / n);
    return out;
  };
  const track = (
    startX: number,
    startY: number,
    slope0: number,
    dir: 1 | -1,
    stopX: number,
  ): GeoPoint[] => {
    const seg: GeoPoint[] = [];
    let lastX = startX;
    let lastY = startY;
    let slope = slope0;
    const limit = dir === 1 ? width : -1;
    for (let x = startX; x !== limit; x += dir) {
      if (dir === 1 ? x > stopX : x < stopX) break;
      const runs = runsAt(x);
      if (runs.length === 0) continue;
      const pred = lastY + slope * (x - lastX);
      const tol = Math.min(90, 24 + Math.abs(x - lastX) * 2.2);
      let best = -1;
      let bestD = tol;
      for (const ry of runs) {
        const d = Math.abs(ry - pred);
        if (d < bestD) {
          bestD = d;
          best = ry;
        }
      }
      if (best < 0) continue;
      seg.push({ x, y: best });
      if (seg.length >= 2) {
        const back = seg[Math.max(0, seg.length - 10)]!;
        const dx = x - back.x;
        if (dx >= 4) slope = Math.max(-3, Math.min(3, (best - back.y) / dx));
      }
      lastX = x;
      lastY = best;
    }
    return seg;
  };
  const x0 = Math.round(seedSorted[0]!.x);
  const x1 = Math.round(seedSorted[seedSorted.length - 1]!.x);
  const out: GeoPoint[] = [];
  for (let x = x0; x <= x1; x += 1) {
    const sy = seedAt.get(x);
    if (sy !== undefined) out.push({ x, y: sy });
  }
  let slope0 = 0;
  if (seedSorted.length >= 2) {
    const a = seedSorted[Math.max(0, seedSorted.length - 6)]!;
    const b = seedSorted[seedSorted.length - 1]!;
    if (b.x !== a.x) slope0 = Math.max(-3, Math.min(3, (b.y - a.y) / (b.x - a.x)));
  }
  out.push(...track(x1 + 1, seedSorted[seedSorted.length - 1]!.y, slope0, 1, width - 1));
  let slopeL = 0;
  if (seedSorted.length >= 2) {
    const a = seedSorted[0]!;
    const b = seedSorted[Math.min(seedSorted.length - 1, 5)]!;
    if (b.x !== a.x) slopeL = Math.max(-3, Math.min(3, (b.y - a.y) / (b.x - a.x)));
  }
  out.push(...track(x0 - 1, seedSorted[0]!.y, slopeL, -1, 0));
  // 右侧远端若被转折甩开：从最右掩膜列反向追踪回来，与正向轨迹会合
  let rightMost = -1;
  for (let x = width - 1; x > x1 + 4; x -= 1) {
    if (runsAt(x).length > 0) {
      rightMost = x;
      break;
    }
  }
  const fwdEnd = out.filter((p) => p.x > x1).reduce((m, p) => (p.x > m ? p.x : m), x1);
  if (rightMost > fwdEnd + 4) {
    const runs = runsAt(rightMost);
    // 取最靠近正向轨迹末端的 run（避免图例色块）
    const endY =
      out.filter((p) => p.x > x1).slice(-1)[0]?.y ?? seedSorted[seedSorted.length - 1]!.y;
    let anchor = runs[0]!;
    for (const ry of runs) if (Math.abs(ry - endY) < Math.abs(anchor - endY)) anchor = ry;
    const backSeg = track(rightMost - 1, anchor, 0, -1, fwdEnd + 2);
    out.push({ x: rightMost, y: anchor }, ...backSeg);
  }
  const byX = new Map<number, number>();
  for (const p of out) {
    const k = Math.round(p.x);
    const cur = byX.get(k);
    byX.set(k, cur === undefined ? p.y : (cur + p.y) / 2);
  }
  return [...byX.entries()].sort((a, b) => a[0] - b[0]).map(([x, y]) => ({ x, y }));
}

function extractColorLineSeries(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): GeoLineSeries[] {
  const modes = clusterInkColors(data, width, height);
  const maxWeight = modes[0]?.weight ?? 0;
  if (maxWeight < 120) return [];
  const chromaOf = (m: InkColorMode) => Math.max(m.r, m.g, m.b) - Math.min(m.r, m.g, m.b);
  const lumOf = (m: InkColorMode) => 0.299 * m.r + 0.587 * m.g + 0.114 * m.b;
  // 同色系的近邻簇（同一颜色的深浅变体）先合并成主色，避免把一条线拆成多段
  const dedupe = (list: InkColorMode[], sep: number): InkColorMode[] => {
    const out: InkColorMode[] = [];
    for (const m of list) {
      const near = out.find((o) => {
        if ((o.r - m.r) ** 2 + (o.g - m.g) ** 2 + (o.b - m.b) ** 2 < sep * sep) return true;
        // 同色相的深浅变体：像素落在对方「白底混合射线」上（残差小、混合比同量级）
        const fit = rayFit(m.r, m.g, m.b, o);
        const tf = rayFit(o.r, o.g, o.b, m);
        return (
          fit.res <= 22 &&
          tf.res <= 22 &&
          fit.t >= 0.55 &&
          fit.t <= 1.5 &&
          tf.t >= 0.65 &&
          tf.t <= 1.35
        );
      });
      if (near) {
        const nw = near.weight + m.weight;
        near.r = (near.r * near.weight + m.r * m.weight) / nw;
        near.g = (near.g * near.weight + m.g * m.weight) / nw;
        near.b = (near.b * near.weight + m.b * m.weight) / nw;
        near.weight = nw;
      } else {
        out.push({ ...m });
      }
    }
    return out;
  };
  const colored = dedupe(
    modes.filter((m) => chromaOf(m) >= 50),
    26,
  );
  const coloredMax = colored[0]?.weight ?? 0;
  const minColorWeight = Math.max(90, coloredMax * 0.03);
  // 图例色点：颜色最准、数量与系列数一致（14 系列多色折线靠聚类只能分出 11 条且混入图例噪声）。
  // 检到 ≥3 个图例色点就以其为主原型，聚类色只补「远离所有图例色」的额外线条（图内直接标注/无图例色）。
  const legend = detectLegendSwatches(data, width, height);
  let coloredProtos = colored.filter((m) => m.weight >= minColorWeight).slice(0, 16);
  let tightColored = false;
  const swatchMask = new Uint8Array(width * height);
  if (legend.colors.length >= 3) {
    const legendProtos: InkColorMode[] = legend.colors.map((c) => ({
      r: c.r,
      g: c.g,
      b: c.b,
      weight: 1000,
    }));
    const extra = colored.filter(
      (m) =>
        m.weight >= Math.max(200, maxWeight * 0.15) &&
        legendProtos.every((l) => (l.r - m.r) ** 2 + (l.g - m.g) ** 2 + (l.b - m.b) ** 2 > 45 * 45),
    );
    coloredProtos = [...legendProtos, ...extra].slice(0, 24);
    tightColored = true;
    for (const sw of legend.boxes) {
      for (let y = Math.max(0, sw.y0 - 2); y <= Math.min(height - 1, sw.y1 + 2); y += 1) {
        for (let x = Math.max(0, sw.x0 - 2); x <= Math.min(width - 1, sw.x1 + 2); x += 1) {
          swatchMask[y * width + x] = 1;
        }
      }
    }
  }
  const grayProtos = dedupe(
    modes.filter((m) => {
      if (chromaOf(m) > 25) return false;
      const l = lumOf(m);
      return l >= 110 && l <= 185 && m.weight >= Math.max(200, maxWeight * 0.1);
    }),
    30,
  ).slice(0, 4);
  const total = width * height;
  // owner：彩色主色按射线残差归属（t∈[0.3,1.4]、残差≤42），灰主色按灰度就近（chroma<28、|Δlum|≤28）
  const owner = new Int16Array(total).fill(-1);
  const assignColored = (protos: InkColorMode[]) => {
    owner.fill(-1);
    const k = protos.length;
    // 图例原型色彼此可能只差 30–40（如三种蓝），射线归属阈值收紧到 22 才能分开相邻色系
    const limit = tightColored ? 22 : 42;
    for (let i = 0; i < total; i += 1) {
      if (tightColored && swatchMask[i]) continue;
      const o = i * 4;
      if (data[o + 3]! < 16) continue;
      const r = data[o]!;
      const g = data[o + 1]!;
      const b = data[o + 2]!;
      let best = -1;
      let bestRes = limit;
      for (let m = 0; m < k; m += 1) {
        const fit = rayFit(r, g, b, protos[m]!);
        if (fit.t < 0.3 || fit.t > 1.4) continue;
        const res = fit.res + Math.abs(fit.t - 1) * 10;
        if (res < bestRes) {
          bestRes = res;
          best = m;
        }
      }
      owner[i] = best;
    }
  };
  const assignGray = (protos: InkColorMode[]) => {
    owner.fill(-1);
    const k = protos.length;
    for (let i = 0; i < total; i += 1) {
      const o = i * 4;
      if (data[o + 3]! < 16) continue;
      const r = data[o]!;
      const g = data[o + 1]!;
      const b = data[o + 2]!;
      if (Math.max(r, g, b) - Math.min(r, g, b) > 28) continue;
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      let best = -1;
      let bestD = 28;
      for (let m = 0; m < k; m += 1) {
        const d = Math.abs(l - lumOf(protos[m]!));
        if (d < bestD) {
          bestD = d;
          best = m;
        }
      }
      owner[i] = best;
    }
  };
  const minW = Math.max(20, Math.round(width * 0.05));
  const traceOf = (m: number, proto: InkColorMode): (GeoLineSeries & { weight: number }) | null => {
    const mask = new Uint8Array(total);
    for (let i = 0; i < total; i += 1) {
      if (owner[i] === m) mask[i] = 1;
    }
    // 交叉处被别的线覆盖会把同一条线切成多段：先按「横向缺口小且端点纵向偏移合理」把线段桥接成整条
    const first = labelComponents(mask, width, height);
    const edgeY = (id: number, x: number, y0: number, y1: number, labels: Int32Array): number => {
      let sum = 0;
      let n = 0;
      for (let y = y0; y <= y1; y += 1) {
        if (labels[y * width + x] === id) {
          sum += y;
          n += 1;
        }
      }
      return n > 0 ? sum / n : NaN;
    };
    const segs = first.comps
      .filter((c) => c.x1 - c.x0 + 1 >= 6 && c.area >= 24)
      .sort((a, b) => a.x0 - b.x0);
    const bridgeGap = Math.max(10, Math.round(width * 0.08));
    const bridged = new Uint8Array(mask);
    for (let i = 0; i < segs.length; i += 1) {
      const a = segs[i]!;
      if (a.x1 <= 1 || a.x1 >= width - 2) continue;
      const ay = edgeY(a.id, a.x1, a.y0, a.y1, first.labels);
      if (Number.isNaN(ay)) continue;
      // 找右端之后最近的下一段（允许多段重叠时取缺口最小、端点最接近的）
      let bestB: Component | null = null;
      let bestScore = Infinity;
      for (let j = i + 1; j < segs.length; j += 1) {
        const b = segs[j]!;
        const gap = b.x0 - a.x1;
        if (gap < 1) continue;
        if (gap > bridgeGap) break;
        if (b.x0 >= width - 2) continue;
        const by = edgeY(b.id, b.x0, b.y0, b.y1, first.labels);
        if (Number.isNaN(by)) continue;
        const dy = Math.abs(by - ay);
        if (dy > Math.max(26, gap * 1.6)) continue;
        const score = gap + dy * 0.5;
        if (score < bestScore) {
          bestScore = score;
          bestB = b;
        }
      }
      if (!bestB) continue;
      const by = edgeY(bestB.id, bestB.x0, bestB.y0, bestB.y1, first.labels);
      for (let x = a.x1 + 1; x < bestB.x0; x += 1) {
        const t = (x - a.x1) / (bestB.x0 - a.x1);
        const y = Math.round(ay + (by - ay) * t);
        for (let dy = -1; dy <= 1; dy += 1) {
          const yy = y + dy;
          if (yy >= 0 && yy < height) bridged[yy * width + x] = 1;
        }
      }
    }
    const labeled = labelComponents(bridged, width, height);
    // 按横向跨度从大到小试候选连通域：图例色条可能比两交叉点之间的线段更宽，
    // 单次 pick 会被它骗走；逐个试到能向两侧续接出足够宽的轨迹为止
    const comps = [...labeled.comps].sort((a, b) => b.x1 - b.x0 - (a.x1 - a.x0)).slice(0, 8);
    // 平直线放宽只给彩色主色：中性灰主色下的宽扁水平线多是网格线/坐标轴，放宽会多拆出假系列
    const protoChroma = Math.max(proto.r, proto.g, proto.b) - Math.min(proto.r, proto.g, proto.b);
    const allowFlat = protoChroma >= 50;
    for (const comp of comps) {
      const pick = pickLinePoints(
        [comp],
        labeled.labels,
        width,
        height,
        data,
        minW,
        0.5,
        Math.max(12, Math.round(width * 0.06)),
        allowFlat,
      );
      if (!pick || pick.points.length < 2 || pick.points.length > 26) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      for (const p of pick.trace) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
      }
      // 用整张掩膜补全轨迹（跨转折/交叉），再在补全轨迹上重简化出拐点
      const trace = buildMaskTrace(bridged, width, height, pick.trace);
      let pts = pick.points;
      if (trace.length >= 8) {
        let simplified: GeoPoint[] = [];
        for (const epsilon of [
          Math.max(2, height * 0.008),
          Math.max(3, height * 0.014),
          height * 0.024,
        ]) {
          simplified = simplifyPath(trace, epsilon);
          if (simplified.length <= 26) break;
        }
        if (simplified.length >= 3 && simplified.length <= 26) pts = simplified;
      }
      let spanMin = Infinity;
      let spanMax = -Infinity;
      for (const p of trace) {
        if (p.x < spanMin) spanMin = p.x;
        if (p.x > spanMax) spanMax = p.x;
      }
      if (spanMax - spanMin < width * 0.45) continue;
      return {
        points: pts,
        trace,
        color: [Math.round(proto.r), Math.round(proto.g), Math.round(proto.b)],
        weight: proto.weight,
      };
    }
    return null;
  };
  const run = (
    protos: InkColorMode[],
    assign: (protos: InkColorMode[]) => void,
    kept: (GeoLineSeries & { weight: number })[],
  ) => {
    assign(protos);
    const skipSep = tightColored ? 14 : 42;
    for (let m = 0; m < protos.length; m += 1) {
      const proto = protos[m]!;
      if (
        kept.some(
          (s) =>
            (s.color[0] - proto.r) ** 2 +
              (s.color[1] - proto.g) ** 2 +
              (s.color[2] - proto.b) ** 2 <
            skipSep * skipSep,
        )
      ) {
        continue;
      }
      const c = traceOf(m, proto);
      if (!c) continue;
      if (kept.some((s) => tracesCoincide(s.trace, c.trace))) {
        continue;
      }
      kept.push(c);
    }
  };
  const kept: (GeoLineSeries & { weight: number })[] = [];
  run(coloredProtos, assignColored, kept);
  if (kept.length >= 2 && grayProtos.length > 0) run(grayProtos, assignGray, kept);
  if (kept.length < 2) return [];
  kept.sort((a, b) => b.weight - a.weight);
  return kept.map(({ points, trace, color }) => ({ points, trace, color }));
}

/** 8 连通域标记（黑白线拆分用：1px 细斜线在 4 连通下会断成碎点）。 */
function labelComponents8(
  mask: Uint8Array,
  width: number,
  height: number,
): { labels: Int32Array; comps: Component[] } {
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
      for (let dy = -1; dy <= 1; dy += 1) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          const ni = yy * width + xx;
          if (labels[ni] === -1 && mask[ni]) {
            labels[ni] = id;
            stack[sp++] = ni;
          }
        }
      }
    }
    comps.push({ id, x0, y0, x1, y1, area });
  }
  return { labels, comps };
}

/**
 * 中性（黑/灰）折线候选掩膜：
 * 1) 局部对比度 = 局部均值 − 亮度（抗纸面阴影），在对比度上做 Otsu 取线墨迹（保留淡灰线、压住浅网格）；
 * 2) 抹掉长横竖直线（坐标轴/网格/图框）、近水平细直线（斜率 ±0.06 的 Hough 投票，跨度 ≥45% 图宽），
 *    再剔除紧凑文字/数字块；
 * 3) 若 Otsu 把 1px 细线打得太碎（最长线状连通域不足 15% 图宽），退回更低的局部对比度阈值重建。
 */
function buildNeutralLineMask(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const total = width * height;
  const lum = new Float32Array(total);
  const chroma = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    const o = i * 4;
    const r = data[o]!;
    const g = data[o + 1]!;
    const b = data[o + 2]!;
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    chroma[i] = Math.max(r, g, b) - Math.min(r, g, b);
  }
  const rad = Math.max(8, Math.min(28, Math.round(Math.min(width, height) * 0.02)));
  const stride = width + 1;
  const integ = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) {
      row += lum[y * width + x]!;
      integ[(y + 1) * stride + x + 1] = integ[y * stride + x + 1]! + row;
    }
  }
  const contrast = new Float32Array(total);
  const hist = new Float64Array(201);
  let count = 0;
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - rad);
    const y1 = Math.min(height, y + rad + 1);
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (chroma[i]! >= 45) continue;
      const x0 = Math.max(0, x - rad);
      const x1 = Math.min(width, x + rad + 1);
      const sum =
        integ[y1 * stride + x1]! -
        integ[y0 * stride + x1]! -
        integ[y1 * stride + x0]! +
        integ[y0 * stride + x0]!;
      const c = sum / ((x1 - x0) * (y1 - y0)) - lum[i]!;
      if (c >= 12) {
        contrast[i] = c;
        hist[Math.min(200, Math.round(c))]! += 1;
        count += 1;
      }
    }
  }
  if (count < 80) return new Uint8Array(total);
  let sumAll = 0;
  for (let t = 0; t <= 200; t += 1) sumAll += t * hist[t]!;
  let wB = 0;
  let sumB = 0;
  let maxVar = -1;
  let otsu = 12;
  for (let t = 0; t <= 200; t += 1) {
    wB += hist[t]!;
    if (wB === 0) continue;
    const wF = count - wB;
    if (wF <= 0) break;
    sumB += t * hist[t]!;
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > maxVar) {
      maxVar = v;
      otsu = t;
    }
  }
  const refine = (base: Uint8Array): Uint8Array => {
    const out = stripGridLines(base, width, height);
    // 纵向厚度（用于识别细横线）
    const vrun = new Uint16Array(total);
    for (let x = 0; x < width; x += 1) {
      let y = 0;
      while (y < height) {
        if (out[y * width + x]) {
          let y1 = y;
          while (y1 < height && out[y1 * width + x]) y1 += 1;
          const len = y1 - y;
          for (let k = y; k < y1; k += 1) vrun[k * width + x] = len;
          y = y1;
        } else y += 1;
      }
    }
    // 细长横线段（网格/边框）
    const minRun = Math.max(24, Math.round(width * 0.09));
    for (let y = 0; y < height; y += 1) {
      let x = 0;
      while (x < width) {
        if (!out[y * width + x]) {
          x += 1;
          continue;
        }
        let x1 = x;
        while (x1 < width && out[y * width + x1]) x1 += 1;
        if (x1 - x >= minRun) {
          const vr: number[] = [];
          for (let k = x; k < x1; k += 1) vr.push(vrun[y * width + k]!);
          vr.sort((a, b) => a - b);
          if ((vr[vr.length >> 1] ?? 0) <= 3) {
            for (let k = x; k < x1; k += 1) out[y * width + k] = 0;
          }
        }
        x = x1;
      }
    }
    // 近水平长直线两步清理：
    // ① 细线（厚度 ≤3）：坐标轴/图框/细网格，斜率 ±0.06 Hough 投票，跨度 ≥45% 图宽直接抹掉；
    // ② 粗线（厚度 ≤8，抗拍摄模糊）：只把「≥3 条近似平行、跨度 ≥35% 图宽」的线族当网格，
    //    避免误删 21269f28 这类整体接近水平的 2 条数据折线。
    const slopes: number[] = [];
    for (let sl = -0.06; sl <= 0.0601; sl += 0.01) slopes.push(Math.round(sl * 1000) / 1000);
    const thinIdx: number[] = [];
    for (let i = 0; i < total; i += 1) if (out[i] && vrun[i]! <= 3) thinIdx.push(i);
    const hough = (
      indices: number[],
      slopeList: number[],
      minSupport: number,
      minSpan: number,
      tol: number,
      maxIter: number,
      erase: boolean,
      blockTol = tol,
    ): { minX: number; maxX: number; slope: number; y0: number; sel: number[] }[] => {
      const blocked = new Uint8Array(total);
      const result: { minX: number; maxX: number; slope: number; y0: number; sel: number[] }[] = [];
      for (let iter = 0; iter < maxIter; iter += 1) {
        let bestCnt = 0;
        let bestSlope = 0;
        let bestY0 = 0;
        const buckets = new Map<number, number>();
        let live = 0;
        for (const sl of slopeList) {
          buckets.clear();
          live = 0;
          for (const i of indices) {
            if (blocked[i] || !out[i]) continue;
            live += 1;
            const x = i % width;
            const y = (i - x) / width;
            const yr = Math.round(y - sl * (x - width / 2));
            buckets.set(yr, (buckets.get(yr) ?? 0) + 1);
          }
          for (const [yr, cnt] of buckets) {
            if (cnt > bestCnt) {
              bestCnt = cnt;
              bestSlope = sl;
              bestY0 = yr;
            }
          }
        }
        if (bestCnt < minSupport || live === 0) break;
        let minX = width;
        let maxX = -1;
        const sel: number[] = [];
        for (const i of indices) {
          if (blocked[i] || !out[i]) continue;
          const x = i % width;
          const y = (i - x) / width;
          const yr = y - bestSlope * (x - width / 2);
          if (Math.abs(yr - bestY0) <= blockTol) blocked[i] = 1;
          if (Math.abs(yr - bestY0) <= tol) {
            sel.push(i);
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
          }
        }
        for (const i of sel) blocked[i] = 1;
        if (maxX - minX + 1 < minSpan) continue;
        result.push({ minX, maxX, slope: bestSlope, y0: bestY0, sel });
        if (erase) for (const i of sel) out[i] = 0;
      }
      return result;
    };
    hough(
      thinIdx,
      slopes,
      Math.max(30, Math.round(width * 0.06)),
      Math.round(width * 0.45),
      1.5,
      12,
      true,
    );
    // 紧凑文字/数字块（高度较高且填充率高），保留扁/细的虚线短划
    const labeled = labelComponents8(out, width, height);
    const kill = new Uint8Array(total);
    for (const c of labeled.comps) {
      const cw = c.x1 - c.x0 + 1;
      const ch = c.y1 - c.y0 + 1;
      const fill = c.area / (cw * ch);
      if (
        cw <= Math.max(24, width * 0.03) &&
        ch >= Math.max(8, height * 0.012) &&
        ch <= Math.max(30, height * 0.055) &&
        fill >= 0.24 &&
        c.area >= 18
      ) {
        for (let y = c.y0; y <= c.y1; y += 1) {
          for (let x = c.x0; x <= c.x1; x += 1) {
            const i = y * width + x;
            if (labeled.labels[i] === c.id) kill[i] = 1;
          }
        }
      }
    }
    for (let i = 0; i < total; i += 1) if (kill[i]) out[i] = 0;
    return out;
  };
  const build = (thr: number): Uint8Array => {
    const m = new Uint8Array(total);
    for (let i = 0; i < total; i += 1) if (contrast[i]! >= thr) m[i] = 1;
    return refine(m);
  };
  const strong = build(Math.max(12, otsu));
  const sl = labelComponents8(strong, width, height);
  let maxSpan = 0;
  for (const c of sl.comps) {
    const span = c.x1 - c.x0 + 1;
    const ch = c.y1 - c.y0 + 1;
    const fill = c.area / (span * ch);
    if (fill < 0.35 && ch >= 3) maxSpan = Math.max(maxSpan, span);
  }
  if (maxSpan >= width * 0.15) return strong;
  return build(12);
}

/** 从一段种子轨迹向两侧延伸（按斜率预测 + 跨缺口；交叉处保持预测值穿过，不被另一条线拉偏）。 */
function traceNeutralCurve(
  mask: Uint8Array,
  width: number,
  height: number,
  seedPts: GeoPoint[],
  maxTh: number,
): { trace: GeoPoint[]; matched: number } {
  const pts = [...seedPts].sort((a, b) => a.x - b.x);
  const maxGap = Math.max(14, Math.round(width * 0.045));
  const runsAt = (x: number): { y0: number; y1: number; yc: number }[] => {
    const out: { y0: number; y1: number; yc: number }[] = [];
    let start = -1;
    for (let y = 0; y <= height; y += 1) {
      const on = y < height && mask[y * width + x] === 1;
      if (on) {
        if (start < 0) start = y;
      } else if (start >= 0) {
        if (y - start <= maxTh) out.push({ y0: start, y1: y - 1, yc: (start + y - 1) / 2 });
        start = -1;
      }
    }
    return out;
  };
  const slopeOf = (arr: GeoPoint[]): number => {
    const take = Math.min(arr.length, 18);
    const seg = arr.slice(arr.length - take);
    if (seg.length < 2) return 0;
    let mx = 0;
    let my = 0;
    for (const p of seg) {
      mx += p.x;
      my += p.y;
    }
    mx /= seg.length;
    my /= seg.length;
    let sxx = 0;
    let sxy = 0;
    for (const p of seg) {
      sxx += (p.x - mx) ** 2;
      sxy += (p.x - mx) * (p.y - my);
    }
    if (sxx < 1e-6) return 0;
    return Math.max(-4, Math.min(4, sxy / sxx));
  };
  const extendFrom = (dir: 1 | -1, base: GeoPoint[]): GeoPoint[] => {
    const out = dir === 1 ? [...base] : [...base].reverse();
    let slope = slopeOf(out);
    let gap = 0;
    let lx = out[out.length - 1]!.x;
    let ly = out[out.length - 1]!.y;
    const sx = Math.max(0, Math.min(width - 1, lx + dir));
    for (let x = sx; x >= 0 && x < width; x += dir) {
      if (gap > maxGap) break;
      const runs = runsAt(x);
      if (runs.length === 0) {
        gap += 1;
        continue;
      }
      const pred = ly + slope * (x - lx);
      const tol = Math.max(5, height * 0.012) + Math.min(gap, 30) * 0.9 + Math.min(gap, 60) * 0.3;
      let best: { y0: number; y1: number; yc: number } | null = null;
      let bestD = tol;
      for (const r of runs) {
        const d = Math.abs(r.yc - pred);
        if (d < bestD) {
          bestD = d;
          best = r;
        }
      }
      if (!best) {
        gap += 1;
        continue;
      }
      const inside = pred >= best.y0 - 1 && pred <= best.y1 + 1;
      const y = inside ? Math.max(best.y0, Math.min(best.y1, pred)) : best.yc;
      out.push({ x, y });
      lx = x;
      ly = y;
      gap = 0;
      if (out.length >= 6) slope = slopeOf(out);
    }
    return out;
  };
  const left = extendFrom(-1, pts).reverse();
  const right = extendFrom(1, pts);
  const merged = new Map<number, number>();
  for (const p of [...left, ...right]) merged.set(Math.round(p.x), p.y);
  const trace = [...merged.entries()].sort((a, b) => a[0] - b[0]).map(([x, y]) => ({ x, y }));
  let matched = 0;
  for (const p of trace) {
    const xi = Math.round(p.x);
    const yi = Math.round(p.y);
    let hit = false;
    for (let dy = -2; dy <= 2; dy += 1) {
      const yy = yi + dy;
      if (yy >= 0 && yy < height && mask[yy * width + xi]) {
        hit = true;
        break;
      }
    }
    if (hit) matched += 1;
  }
  return { trace, matched };
}

/** 轨迹平滑度指标：逐列插值后每 6px 二阶差分绝对值的中位 / P90。 */
function neutralTraceRoughness(trace: GeoPoint[]): { p90: number; yrange: number } {
  if (trace.length < 3) return { p90: 0, yrange: 0 };
  const x0 = Math.round(trace[0]!.x);
  const x1 = Math.round(trace[trace.length - 1]!.x);
  const span = x1 - x0 + 1;
  if (span < 3) return { p90: 0, yrange: 0 };
  const arr = new Float64Array(span).fill(NaN);
  for (const p of trace) arr[Math.round(p.x) - x0] = p.y;
  let prev = -1;
  for (let i = 0; i < span; i += 1) {
    if (!Number.isNaN(arr[i]!)) {
      if (prev >= 0 && i - prev > 1) {
        const a = arr[prev]!;
        const b = arr[i]!;
        for (let k = prev + 1; k < i; k += 1) arr[k] = a + ((b - a) * (k - prev)) / (i - prev);
      }
      prev = i;
    }
  }
  const w = 6;
  const curv: number[] = [];
  for (let i = w; i + w < span; i += 1) {
    curv.push(Math.abs(arr[i - w]! + arr[i + w]! - 2 * arr[i]!) / 2);
  }
  curv.sort((a, b) => a - b);
  const p90 = curv[Math.floor(curv.length * 0.9)] ?? 0;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of trace) {
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { p90, yrange: maxY - minY };
}

/**
 * 虚线折线重建（第十八轮补充）：虚线被阈值/遮挡切成短划，单划不足当种子。
 * 把短划线按右向顺序 + 斜率外推串成链（跨短缺口/交叉遮挡），链需跨 ≥25% 图宽、
 * 至少 4 段、纵向起伏 ≥12% 图高（排除水平网格/文字行），再把各划的逐列中心插值成完整轨迹。
 */
function extractDashedNeutralCurves(
  mask: Uint8Array,
  width: number,
  height: number,
): GeoLineSeries[] {
  const { labels, comps } = labelComponents8(mask, width, height);
  interface Dash {
    id: number;
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    cx: number;
    cy: number;
    slope: number;
    cols: { x: number; y: number }[];
  }
  const dashes: Dash[] = [];
  for (const c of comps) {
    const w = c.x1 - c.x0 + 1;
    const h = c.y1 - c.y0 + 1;
    if (c.area < 6 || w < 3 || w > width * 0.08) continue;
    if (h > Math.max(28, Math.round(height * 0.05))) continue;
    const fill = c.area / (w * h);
    if (fill > 0.9) continue;
    // 逐列中心 + 最小二乘斜率
    let sx = 0,
      sy = 0,
      sxx = 0,
      sxy = 0,
      n = 0;
    const cols: { x: number; y: number }[] = [];
    for (let x = c.x0; x <= c.x1; x += 1) {
      let sum = 0,
        cnt = 0;
      for (let y = c.y0; y <= c.y1; y += 1) {
        const i = y * width + x;
        if (labels[i] === c.id) {
          sum += y;
          cnt += 1;
        }
      }
      if (cnt > 0) {
        const cy = sum / cnt;
        cols.push({ x, y: cy });
        sx += x;
        sy += cy;
        sxx += x * x;
        sxy += x * cy;
        n += 1;
      }
    }
    if (n < 2) continue;
    const denom = n * sxx - sx * sx;
    const slope =
      Math.abs(denom) > 1e-6 ? Math.max(-4, Math.min(4, (n * sxy - sx * sy) / denom)) : 0;
    dashes.push({
      id: c.id,
      x0: c.x0,
      x1: c.x1,
      y0: c.y0,
      y1: c.y1,
      cx: (c.x0 + c.x1) / 2,
      cy: sy / n,
      slope,
      cols,
    });
  }
  if (dashes.length < 4) return [];
  dashes.sort((a, b) => a.x0 - b.x0);
  const maxGap = Math.max(24, Math.round(width * 0.07));
  const minChainSpan = Math.max(50, Math.round(width * 0.25));
  interface Chain {
    idx: number[];
  }
  const chains: Chain[] = [];
  const tryChain = (start: number): Chain | null => {
    const usedLocal = new Set<number>([start]);
    const chain = [start];
    for (;;) {
      const last = dashes[chain[chain.length - 1]!]!;
      // 用最近至多 4 段中心做线性拟合估斜率
      const recent = chain.slice(-4).map((k) => dashes[k]!);
      let sx = 0,
        sy = 0,
        sxx = 0,
        sxy = 0;
      for (const d of recent) {
        sx += d.cx;
        sy += d.cy;
        sxx += d.cx * d.cx;
        sxy += d.cx * d.cy;
      }
      const n = recent.length;
      const den = n * sxx - sx * sx;
      const slope = n >= 2 && Math.abs(den) > 1e-6 ? (n * sxy - sx * sy) / den : last.slope;
      let best = -1;
      let bestScore = Infinity;
      for (let j = 0; j < dashes.length; j += 1) {
        if (usedLocal.has(j)) continue;
        const d = dashes[j]!;
        const gap = d.x0 - last.x1;
        if (gap < -2 || gap > maxGap) continue;
        const pred = last.cy + slope * (d.cx - last.cx);
        const tol = Math.max(10, height * 0.025) + Math.min(gap, 40) * 0.5;
        const dy = Math.abs(d.cy - pred);
        if (dy > tol) continue;
        if (d.x0 <= last.x0) continue;
        const score = dy + Math.max(0, gap) * 0.25;
        if (score < bestScore) {
          bestScore = score;
          best = j;
        }
      }
      if (best < 0) break;
      usedLocal.add(best);
      chain.push(best);
    }
    return chain.length >= 4 ? { idx: chain } : null;
  };
  for (let i = 0; i < dashes.length; i += 1) {
    const ch = tryChain(i);
    if (ch) chains.push(ch);
  }
  if (chains.length === 0) return [];
  // 计算每条链的跨度/起伏，按跨度降序贪心取不重复链
  const stats = chains
    .map((ch, ci) => {
      const ds = ch.idx.map((k) => dashes[k]!);
      const x0 = ds[0]!.x0;
      const x1 = ds[ds.length - 1]!.x1;
      const ys = ds.map((d) => d.cy);
      const yRange = Math.max(...ys) - Math.min(...ys);
      return { ci, x0, x1, span: x1 - x0 + 1, yRange, count: ds.length };
    })
    .filter((r) => r.span >= minChainSpan && r.yRange >= Math.max(24, height * 0.12));
  stats.sort((a, b) => b.span - a.span || b.count - a.count);
  const usedDash = new Set<number>();
  const out: GeoLineSeries[] = [];
  for (const st of stats) {
    const ds = chains[st.ci]!.idx.map((k) => dashes[k]!);
    if (ds.some((d) => usedDash.has(d.id))) continue;
    // 拼接逐列点并线性补全缺口
    const map = new Map<number, number>();
    for (const d of ds) for (const p of d.cols) map.set(p.x, p.y);
    const xs = [...map.keys()].sort((a, b) => a - b);
    if (xs.length < 4) continue;
    const trace: GeoPoint[] = [];
    for (let x = xs[0]!; x <= xs[xs.length - 1]!; x += 1) {
      // 找左右锚点插值
      let lo = 0;
      while (lo + 1 < xs.length && xs[lo + 1]! <= x) lo += 1;
      const xa = xs[lo]!;
      const ya = map.get(xa)!;
      const xb = xs[Math.min(lo + 1, xs.length - 1)]!;
      const yb = map.get(xb)!;
      const y = xb === xa ? ya : ya + ((yb - ya) * (x - xa)) / (xb - xa);
      trace.push({ x, y });
    }
    let matched = 0;
    for (const p of trace) {
      const xi = Math.round(p.x);
      const yi = Math.round(p.y);
      for (let dy = -2; dy <= 2; dy += 1) {
        const yy = yi + dy;
        if (yy >= 0 && yy < height && mask[yy * width + xi]) {
          matched += 1;
          break;
        }
      }
    }
    if (matched / trace.length < 0.2) continue;
    for (const d of ds) usedDash.add(d.id);
    let simplified: GeoPoint[] = trace;
    for (const epsilon of [
      Math.max(2, height * 0.008),
      Math.max(3, height * 0.014),
      height * 0.024,
      height * 0.04,
    ]) {
      simplified = simplifyPath(trace, epsilon);
      if (simplified.length <= 26) break;
    }
    out.push({ points: simplified, trace, color: [80, 80, 80] });
    if (out.length >= 3) break;
  }
  return out;
}

/**
 * 黑白/同色线型多系列折线拆分（第十八轮）：同色/灰度多条线无法按颜色分组时，
 * 基于局部对比度墨迹掩膜逐条“种子—沿斜率追踪—擦除走廊”迭代：
 *  - 每次取最长（且低填充率）的线状连通段作种子，按最近 18px 最小二乘斜率向两侧延伸，
 *    允许虚线/遮挡缺口（≤4.5% 图宽），交叉处保持预测 y 穿过；
 *  - 过滤跨度不足、墨迹覆盖过稀、或近水平/文字噪声轨迹；
 *  - 至少拆出 2 条才返回（沿用 GeoResult.series 约定）。
 */
function extractNeutralLineSeries(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): GeoLineSeries[] {
  const mask = buildNeutralLineMask(data, width, height);
  const remain = new Uint8Array(mask);
  const dashMask = new Uint8Array(mask);
  const maxTh = Math.max(10, Math.min(20, Math.round(height * 0.03)));
  const minSpan = Math.max(40, Math.round(width * 0.35));
  const found: { trace: GeoPoint[]; matched: number; color: [number, number, number] }[] = [];
  for (let round = 0; round < 20; round += 1) {
    const { labels, comps } = labelComponents8(remain, width, height);
    const cands = comps.filter((c) => {
      const span = c.x1 - c.x0 + 1;
      const ch = c.y1 - c.y0 + 1;
      if (c.area < 12 || span < 6) return false;
      // 近水平长直线段（网格/横线/图框）：跨度较大且包围盒极扁，不能当折线种子；
      // 短虚线/小线段不套用（否则虚线短划会被误杀）
      if (span >= width * 0.12 && ch <= Math.max(8, span * 0.12)) return false;
      if (span >= width * 0.5 && ch <= 3) return false;
      if (ch > height * 0.2 && span < width * 0.06) return false;
      return true;
    });
    if (cands.length === 0) break;
    const scoreOf = (c: Component): number => {
      const span = c.x1 - c.x0 + 1;
      const ch = c.y1 - c.y0 + 1;
      const fill = c.area / (span * ch);
      return span * (1 - fill * 0.7);
    };
    cands.sort((a, b) => scoreOf(b) - scoreOf(a));
    const seedComp = cands[0]!;
    const seedSum = new Map<number, number>();
    const seedCnt = new Map<number, number>();
    for (let y = seedComp.y0; y <= seedComp.y1; y += 1) {
      for (let x = seedComp.x0; x <= seedComp.x1; x += 1) {
        const i = y * width + x;
        if (labels[i] !== seedComp.id) continue;
        seedSum.set(x, (seedSum.get(x) ?? 0) + y);
        seedCnt.set(x, (seedCnt.get(x) ?? 0) + 1);
      }
    }
    const seedPts: GeoPoint[] = [...seedSum.entries()]
      .map(([x, sy]) => ({ x, y: sy / (seedCnt.get(x) ?? 1) }))
      .sort((a, b) => a.x - b.x);
    const eraseSeed = (): void => {
      for (let y = seedComp.y0; y <= seedComp.y1; y += 1) {
        for (let x = seedComp.x0; x <= seedComp.x1; x += 1) {
          const i = y * width + x;
          if (labels[i] === seedComp.id) remain[i] = 0;
        }
      }
    };
    if (seedPts.length < 2) {
      eraseSeed();
      continue;
    }
    const { trace, matched } = traceNeutralCurve(remain, width, height, seedPts, maxTh);
    const span = trace.length >= 2 ? trace[trace.length - 1]!.x - trace[0]!.x + 1 : 0;
    const density = span > 0 ? matched / span : 0;
    const rough = neutralTraceRoughness(trace);
    // 近水平直线（网格/纸面横线/文字行）纵向起伏很小：直接拒绝，避免把网格当系列
    const flatNoise = rough.yrange < Math.max(24, height * 0.12);
    const textNoise =
      (rough.yrange < Math.max(40, height * 0.07) && rough.p90 > 2.0 && density < 0.65) ||
      (rough.p90 > 3.2 && density < 0.55);
    // 种子段足够长（真折线段），或虽短但追踪后墨迹覆盖率很高（淡灰/断续线的连续段）才认；
    // 单线图上的网格交点碎片/标题文字碎片通常种子短且覆盖率中等，据此挡住误拆。
    const seedSpan = seedComp.x1 - seedComp.x0 + 1;
    const seedStrong = seedSpan >= width * 0.09 || density >= 0.68;
    const accept =
      span >= minSpan && matched >= 20 && density >= 0.35 && seedStrong && !flatNoise && !textNoise;
    if (accept) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sn = 0;
      for (const p of trace) {
        const xi = Math.max(0, Math.min(width - 1, Math.round(p.x)));
        const yi = Math.max(0, Math.min(height - 1, Math.round(p.y)));
        const o = (yi * width + xi) * 4;
        sr += data[o]!;
        sg += data[o + 1]!;
        sb += data[o + 2]!;
        sn += 1;
      }
      found.push({
        trace,
        matched,
        color:
          sn > 0 ? [Math.round(sr / sn), Math.round(sg / sn), Math.round(sb / sn)] : [60, 60, 60],
      });
    }
    if (accept || seedComp.area >= 40) {
      // 接受或较像线的轨迹：擦掉走廊，避免下一轮再次抽到同一条线
      let th = 3;
      const ths: number[] = [];
      for (const p of seedPts) {
        let n = 0;
        const xi = Math.max(0, Math.min(width - 1, Math.round(p.x)));
        const yi = Math.max(0, Math.min(height - 1, Math.round(p.y)));
        for (let yy = yi - 6; yy <= yi + 6; yy += 1) {
          if (yy >= 0 && yy < height && remain[yy * width + xi]) n += 1;
        }
        ths.push(n);
      }
      ths.sort((a, b) => a - b);
      th = ths[ths.length >> 1] ?? 3;
      const eraseR = Math.min(7, Math.max(3, Math.ceil(th / 2) + 2));
      for (const p of trace) {
        const xi = Math.round(p.x);
        const yi = Math.round(p.y);
        for (let dy = -eraseR; dy <= eraseR; dy += 1) {
          for (let dx = -2; dx <= 2; dx += 1) {
            const xx = xi + dx;
            const yy = yi + dy;
            if (xx >= 0 && xx < width && yy >= 0 && yy < height) {
              remain[yy * width + xx] = 0;
              dashMask[yy * width + xx] = 0;
            }
          }
        }
      }
      eraseSeed();
    } else {
      eraseSeed();
    }
  }
  for (const dashCurve of extractDashedNeutralCurves(dashMask, width, height)) {
    if (found.some((f) => tracesCoincide(f.trace, dashCurve.trace))) continue;
    found.push({
      trace: dashCurve.trace,
      matched: Math.round(dashCurve.trace.length * 0.5),
      color: dashCurve.color,
    });
  }
  if (found.length < 2) return [];
  found.sort((a, b) => b.matched - a.matched);
  const kept = found.slice(0, 6);
  return kept.map(({ trace, color }) => {
    let simplified: GeoPoint[] = trace;
    for (const epsilon of [
      Math.max(2, height * 0.008),
      Math.max(3, height * 0.014),
      height * 0.024,
      height * 0.04,
    ]) {
      simplified = simplifyPath(trace, epsilon);
      if (simplified.length <= 26) break;
    }
    return { points: simplified, trace, color };
  });
}

/**
 * 纯像素分析：在 RGBA 缓冲上识别柱状图 / 饼图 / 折线图。
 * 先按饱和度（chroma ≥ 40）分割，避免与灰网格/坐标轴粘连；柱与线/饼无彩色结果时退回深色分割。
 * 坐标一律为图像像素。识别优先级：柱 → 饼 → 折线。
 */
export function analyzePixels(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): GeoResult {
  if (width < 2 || height < 2 || data.length < width * height * 4) return emptyGeo(width, height);

  const satMask = new Uint8Array(width * height);
  const darkMask = new Uint8Array(width * height);
  const hist = new Float64Array(256);
  let darkCount = 0;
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
    hist[Math.round(lum)]! += 1;
    if (chroma < 40 && lum < 170) {
      darkMask[i] = 1;
      darkCount += 1;
    }
  }
  // 昏暗/灰底照片（泛黄纸面、阴影）里固定阈值 lum<170 会把整张图染成「深色」，深色分割退化成一个大连通域。
  // 深色占比超过 35% 时改用 Otsu 自适应阈值（上限 170），把纸面与墨迹分开；正常白底图阈值不变。
  const total = width * height;
  if (darkCount > total * 0.35) {
    let sumAll = 0;
    for (let t = 0; t < 256; t += 1) sumAll += t * hist[t]!;
    let sumB = 0;
    let wB = 0;
    let maxVar = -1;
    let otsu = 170;
    for (let t = 0; t < 256; t += 1) {
      wB += hist[t]!;
      if (wB === 0) continue;
      const wF = total - wB;
      if (wF <= 0) break;
      sumB += t * hist[t]!;
      const mB = sumB / wB;
      const mF = (sumAll - sumB) / wF;
      const v = wB * wF * (mB - mF) * (mB - mF);
      if (v > maxVar) {
        maxVar = v;
        otsu = t;
      }
    }
    const darkT = Math.min(170, otsu);
    if (darkT < 170) {
      darkMask.fill(0);
      for (let i = 0; i < total; i += 1) {
        const o = i * 4;
        if (data[o + 3]! < 16) continue;
        const r = data[o]!;
        const g = data[o + 1]!;
        const b = data[o + 2]!;
        if (Math.max(r, g, b) - Math.min(r, g, b) >= 40) continue;
        // Otsu 阈值语义：前景（墨迹）为亮度 <= 阈值的一类；用 < 会在双峰直方图上把墨迹峰值整类排除
        if (0.299 * r + 0.587 * g + 0.114 * b <= darkT) darkMask[i] = 1;
      }
    }
  }

  const satLabeled = labelComponents(satMask, width, height);
  let satCount = 0;
  for (let i = 0; i < total; i += 1) satCount += satMask[i]!;

  // 1) 饼图先判：大扇区（>90°）单个连通域的包围盒填充率也能超过 0.72、长宽比也像柱，
  //    先按「近圆并集 + 整圈有彩色」确认饼图，避免把扇区误当柱。
  //    彩色饼图漏检且整图几乎没有饱和色（灰阶印刷/铅笔手绘）时，退回深色密度的灰阶饼图检测。
  let pie = detectPie(satLabeled.comps, data, width, height);
  if (!pie && satCount < total * 0.08) {
    pie = detectPieGrayscale(darkMask, data, width, height);
  }
  if (pie) {
    pie.slices = collapseTinyPieSlices(pie.slices);
    return {
      chartType: "pie",
      imageWidth: width,
      imageHeight: height,
      plotBox: {
        x: pie.cx - pie.radius,
        y: pie.cy - pie.radius,
        width: pie.radius * 2,
        height: pie.radius * 2,
      },
      bars: [],
      points: [],
      slices: pie.slices,
      axisPixels: [],
      pie: { cx: pie.cx, cy: pie.cy, radius: pie.radius, slices: pie.slices },
    };
  }

  // 2) 柱状图（先竖向；竖向找不到再试横向条形图）
  // 柱检测专用掩膜：扫描/翻拍会把浅黄色柱洗淡到 chroma 30–40（仍明显偏黄，纸面/灰底三通道接近），
  // 只在柱检测里把「亮且偏黄」的淡色补进掩膜，避免整根浅黄柱碎成空白；饼图/折线仍用原始 satMask。
  const barMask = new Uint8Array(satMask);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (barMask[i]) continue;
      const o = i * 4;
      if (data[o + 3]! < 16) continue;
      const r = data[o]!;
      const g = data[o + 1]!;
      const b = data[o + 2]!;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (chroma >= 25 && r >= 170 && g >= 160 && r - b >= 22 && g - b >= 16) barMask[i] = 1;
    }
  }
  const barLabeled = splitMultiColorColumns(
    barMask,
    labelComponents(barMask, width, height),
    data,
    width,
    height,
  );
  let picked = pickBars(barLabeled.comps, width, height);
  if (picked.bars.length < 2) {
    const darkLabeled = labelComponents(darkMask, width, height);
    picked = pickBars(darkLabeled.comps, width, height);
  }
  let bars = picked.bars;
  let horizontal = false;
  let closedBars = false;
  // 深色海报里的亮柱：若亮区检出的柱明显多于饱和色/深色掩膜检出的（后者常只捡到几块反光/装饰），改用亮柱
  const brightBars = pickBrightBars(data, width, height);
  if (brightBars.length >= 2 && brightBars.length > bars.length) {
    bars = brightBars;
    closedBars = true;
  }
  if (bars.length < 2) {
    bars = pickHorizontalBars(satLabeled.comps, width, height);
    if (bars.length < 2) {
      const darkLabeled = labelComponents(darkMask, width, height);
      bars = pickHorizontalBars(darkLabeled.comps, width, height);
    }
    if (bars.length >= 2) horizontal = true;
  }
  if (bars.length < 2) {
    // 斜线/彩铅填充手绘柱：填充率低，原始掩膜里连通域碎裂；用密度闭包把填充区合回实心块后再找柱
    const closedSatLabeled = labelComponents(
      densityClosed(satMask, width, height, 3, 0.3),
      width,
      height,
    );
    picked = pickBars(closedSatLabeled.comps, width, height);
    if (picked.bars.length < 2) {
      const closedDarkLabeled = labelComponents(
        densityClosed(darkMask, width, height, 3, 0.3),
        width,
        height,
      );
      picked = pickBars(closedDarkLabeled.comps, width, height);
    }
    if (picked.bars.length >= 2) {
      bars = picked.bars;
      closedBars = true;
    }
  }
  if (bars.length < 2) {
    // 深色海报背景的亮色渐变柱（底边随渐变淡出不齐）：整图偏暗时按亮度 Otsu 取亮区找柱
    bars = pickBrightBars(data, width, height);
    if (bars.length >= 2) closedBars = true;
  }
  if (bars.length < 2) {
    // 手绘斜线柱：按基线切分局部墨迹掩膜 → 投影抹长线 → 密度闭包 → 放宽底线容差找柱
    bars = pickProjectionBars(data, width, height);
    if (bars.length >= 2) closedBars = true;
  }
  if (bars.length >= 2) {
    const stacked =
      !horizontal && !closedBars && (picked.stacked || detectStackedByColor(bars, data, width));
    // 堆叠柱：按中轴颜色切出各段（几何层按独立连通域串段时已带 segments，这里补颜色分层路径）
    if (stacked) {
      bars = bars.map((b) => {
        if (b.segments && b.segments.length >= 2) return b;
        const segs = stackedSegmentsByColor(b, data, width);
        return segs ? { ...b, segments: segs } : b;
      });
    }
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
      ...(stacked ? { stacked: true } : {}),
      ...(horizontal ? { horizontal: true } : {}),
    };
  }

  // 3) 折线图
  type LinePick = { points: GeoPoint[]; trace: GeoPoint[] };
  let linePick: LinePick | null = pickLinePoints(
    satLabeled.comps,
    satLabeled.labels,
    width,
    height,
    data,
  );
  if (!linePick) {
    const darkLabeled = labelComponents(darkMask, width, height);
    linePick = pickLinePoints(darkLabeled.comps, darkLabeled.labels, width, height, data);
  }
  if (!linePick) {
    // 深色折线图常带同色网格/坐标轴：抹掉长横竖线段后再找折线，缺口由颜色续接跨回
    const cleaned = stripGridLines(darkMask, width, height);
    const cleanedLabeled = labelComponents(cleaned, width, height);
    linePick = pickLinePoints(cleanedLabeled.comps, cleanedLabeled.labels, width, height, data);
  }
  if (!linePick) {
    // 真实照片/手绘网格线被抗锯齿、断笔打断成虚线：局部自适应墨迹掩膜 + 投影法抹网格，
    // 网格把折线切成短段，种子门槛相应放宽，缺口由颜色续接跨回
    const ink = localInkMask(data, width, height);
    const cleaned = stripGridByProjection(ink, width, height);
    const cleanedLabeled = labelComponents(cleaned, width, height);
    linePick = pickLinePoints(
      cleanedLabeled.comps,
      cleanedLabeled.labels,
      width,
      height,
      data,
      Math.max(14, Math.round(width * 0.05)),
    );
  }
  if (!linePick) {
    // 印刷/扫描折线图：网格线比折线浅，强墨迹掩膜把浅网格排除；陡峭折线片段宽高比小，
    // 种子放宽长宽比（≥0.5），选中后仍按颜色向两侧续接成整条折线
    const strong = strongInkMask(data, width, height);
    const strongLabeled = labelComponents(strong, width, height);
    linePick = pickLinePoints(
      strongLabeled.comps,
      strongLabeled.labels,
      width,
      height,
      data,
      Math.max(14, Math.round(width * 0.05)),
      0.5,
    );
  }
  if (linePick && linePick.points.length >= 2) {
    const linePoints = linePick.points;
    const xs = linePoints.map((p) => p.x);
    const ys = linePoints.map((p) => p.y);
    const plotX0 = Math.min(...xs);
    const plotX1 = Math.max(...xs);
    const plotY0 = Math.min(...ys);
    const plotY1 = Math.max(...ys);
    const colorSeries = extractColorLineSeries(data, width, height);
    const series =
      colorSeries.length >= 2 ? colorSeries : extractNeutralLineSeries(data, width, height);
    return {
      chartType: "line",
      imageWidth: width,
      imageHeight: height,
      plotBox: { x: plotX0, y: plotY0, width: plotX1 - plotX0, height: plotY1 - plotY0 },
      bars: [],
      points: linePoints,
      slices: [],
      axisPixels: [],
      trace: linePick.trace,
      ...(series.length >= 2 ? { series } : {}),
    };
  }

  return emptyGeo(width, height);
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
