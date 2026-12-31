import {
  axisTicksSuspicious,
  fuseBarChart,
  fuseLineChart,
  fusePieChart,
  parseChartIR,
  rebuildTickModel,
  type ChartIR,
  type FuseOcrItem,
  type TextField,
  type TickCandidateGroup,
} from "@chartear/ir";
import { extractGeometry } from "@chartear/extract-geo";
import {
  measureSharpness,
  parseNumberText,
  recognizeCropCandidates,
  recognizeRegion,
  recognizeTextCropCandidates,
  runOcr,
  type CropOcrResult,
  type OcrBox,
} from "@chartear/extract-ocr";
import { verify } from "@chartear/verify";
import { deskewBitmap } from "./deskew";
import { rectifyPerspective } from "./perspective";
import type { VlmResult } from "@chartear/extract-vlm";

export interface AnalyzeTimings {
  geoMs: number;
  ocrMs: number;
  fuseMs: number;
  totalMs: number;
}

export interface AnalyzeResult {
  ir: ChartIR;
  timings: AnalyzeTimings;
  /** OCR 失败时降级为仅几何；此处给出原因。 */
  ocrError?: string;
}

export interface AnalyzeOptions {
  assetBase: string;
  onProgress?: (progress: number, status: string) => void;
  /** 取消信号：处理中途取消时抛出 AbortError（name === "AbortError"）。 */
  signal?: AbortSignal;
  /** OCR 语言包，默认由 extract-ocr 决定（eng+chi_sim，缺中文时回退 eng）。 */
  lang?: string;
  /**
   * 评测消融用：false 时关闭核验层（跳过核验驱动的复核，也不产出冲突报告与降权），
   * 仅输出融合结果；默认 true，产品路径不要传 false。
   */
  verification?: boolean;
}

export type ChartReadErrorCode = "not-chart" | "unsupported" | "aborted" | "ocr";

export class ChartReadError extends Error {
  code: ChartReadErrorCode;
  constructor(code: ChartReadErrorCode, message: string) {
    super(message);
    this.name = code === "aborted" ? "AbortError" : "ChartReadError";
    this.code = code;
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ChartReadError("aborted", "已取消");
}

const NUMERIC_FRAGMENT = /^[¥$€£]?[+-]?\d[\d.,]*%?$/;

/**
 * 合并同一行被 OCR 拆开的数字片段（"1"+"000"→"1000"、"50,"+"00"→"50.00"、"10."+"00"→"10.00"）。
 * 整页 OCR 对小字号刻度常把千分位/小数位切成两个框，单独解析时不是缺失就是错一个数量级；
 * 仅在「水平紧邻、纵向重叠、拼起来是合法数值」三条同时满足时合并（替换为并集框，置信度取小）。
 */
export function mergeNumericFragments(items: FuseOcrItem[]): FuseOcrItem[] {
  const result = [...items];
  const combinedText = (a: string, b: string): string | null => {
    const left = a.trim().replace(/\s+/g, "");
    const right = b.trim().replace(/\s+/g, "");
    if (!NUMERIC_FRAGMENT.test(left) || !NUMERIC_FRAGMENT.test(right)) return null;
    if (!/\d/.test(left) || !/\d/.test(right)) return null;
    let text = left + right;
    // OCR 常把小数点识别成逗号：整数+逗号+两位数字按小数口径读（"50,00"→"50.00"），三位仍是千分位
    if (/^\d+,\d{2}$/.test(text)) text = text.replace(",", ".");
    if (!NUMERIC_FRAGMENT.test(text)) return null;
    if (parseNumberText(text) === null) return null;
    return text;
  };
  for (;;) {
    let best: { i: number; j: number; text: string; gap: number } | null = null;
    for (let i = 0; i < result.length; i += 1) {
      const a = result[i]!;
      for (let j = 0; j < result.length; j += 1) {
        if (i === j) continue;
        const b = result[j]!;
        const minH = Math.min(a.bbox.height, b.bbox.height);
        if (minH <= 0 || b.bbox.height <= 0) continue;
        // 低置信度的孤立碎字符（如模糊图上的 "1"）不能与相邻真刻度拼数，否则会把好刻度吞掉
        if (a.confidence < 0.35 || b.confidence < 0.35) continue;
        const maxH = Math.max(a.bbox.height, b.bbox.height);
        if (maxH / minH > 2.2) continue;
        const gap = b.bbox.x - (a.bbox.x + a.bbox.width);
        if (gap < -minH * 0.5 || gap > Math.max(6, minH * 0.7)) continue;
        const overlapY =
          Math.min(a.bbox.y + a.bbox.height, b.bbox.y + b.bbox.height) -
          Math.max(a.bbox.y, b.bbox.y);
        if (overlapY < minH * 0.55) continue;
        const cyA = a.bbox.y + a.bbox.height / 2;
        const cyB = b.bbox.y + b.bbox.height / 2;
        if (Math.abs(cyA - cyB) > minH * 0.4) continue;
        const text = combinedText(a.text, b.text);
        if (text === null) continue;
        if (!best || gap < best.gap) best = { i, j, text, gap };
      }
    }
    if (!best) break;
    const a = result[best.i]!;
    const b = result[best.j]!;
    const x0 = Math.min(a.bbox.x, b.bbox.x);
    const y0 = Math.min(a.bbox.y, b.bbox.y);
    const x1 = Math.max(a.bbox.x + a.bbox.width, b.bbox.x + b.bbox.width);
    const y1 = Math.max(a.bbox.y + a.bbox.height, b.bbox.y + b.bbox.height);
    const merged: FuseOcrItem = {
      text: best.text,
      value: parseNumberText(best.text),
      bbox: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
      confidence: Math.min(a.confidence, b.confidence),
    };
    const hi = Math.max(best.i, best.j);
    const lo = Math.min(best.i, best.j);
    result.splice(hi, 1);
    result.splice(lo, 1, merged);
  }
  return result;
}

/** 柱/折线/饼三类图 Tier 0 全链路：几何 + OCR 并行 → fuse → verify → Chart-IR。 */
export async function analyzeChart(
  bitmap: ImageBitmap,
  options: AnalyzeOptions,
): Promise<AnalyzeResult> {
  // 先透视拉正（仅明显梯形/斜四边形时触发），再做小角度倾斜纠偏
  const rectified = await rectifyPerspective(bitmap);
  const base = rectified ?? bitmap;
  const deskewed = await deskewBitmap(base);
  const working = deskewed ?? base;
  try {
    return await analyzeBitmap(working, options);
  } finally {
    deskewed?.close();
    rectified?.close();
  }
}

async function analyzeBitmap(bitmap: ImageBitmap, options: AnalyzeOptions): Promise<AnalyzeResult> {
  const t0 = performance.now();
  let ocrError: string | undefined;
  throwIfAborted(options.signal);

  const geoPromise = extractGeometry(bitmap);
  const ocrPromise = runOcr(bitmap, {
    assetBase: options.assetBase,
    onProgress: options.onProgress,
    ...(options.lang ? { lang: options.lang } : {}),
  }).catch((err: unknown) => {
    if (err instanceof Error && err.name === "AbortError") throw err;
    ocrError = err instanceof Error ? err.message : String(err);
    return { items: [] };
  });

  const geo = await geoPromise;
  const tGeo = performance.now();
  throwIfAborted(options.signal);
  const ocr = await ocrPromise;
  const tOcr = performance.now();
  throwIfAborted(options.signal);

  if (geo.chartType === "unknown") {
    throw new ChartReadError(
      "not-chart",
      "我在这张图里没找到图表（没有识别出柱状图、折线图或饼图）。请换一张更清晰的图，或点示例图听一听。",
    );
  }

  const imageHash = `local-${bitmap.width}x${bitmap.height}-${Date.now().toString(36)}`;
  const observed: FuseOcrItem[] = ocr.items.map((item) => ({
    text: item.text,
    value: parseNumberText(item.text),
    bbox: item.bbox,
    confidence: item.confidence,
  }));

  // 退化图（模糊/低清）纵轴刻度栏定向复核：整页 OCR 常把刻度读错一位（100→10、45→49）或读丢；
  // 对绘图区左侧刻度栏单独放大再识别一次，结果并入 observed 交给 RANSAC 一致集筛选。
  if (geo.chartType !== "pie" && geo.plotBox && measureSharpness(bitmap) < 5.5) {
    const box = geo.plotBox;
    const top = Math.max(0, box.y - 72);
    const bottom = Math.min(geo.imageHeight, box.y + box.height + 72);
    const right = Math.min(geo.imageWidth, box.x + 6);
    try {
      const tickItems = await recognizeRegion(
        bitmap,
        { x: 0, y: top, width: right, height: bottom - top },
        {
          assetBase: options.assetBase,
          ...(options.lang ? { lang: options.lang } : {}),
        },
      );
      for (const item of tickItems) {
        observed.push({
          text: item.text,
          value: parseNumberText(item.text),
          bbox: item.bbox,
          confidence: item.confidence,
        });
      }
    } catch {
      // 区域复核失败不阻断主流程
    }
  }

  const fuseObserved = (): ChartIR => {
    // 饼图扇区标签横向相邻（"5" 与 "0%" 是两片），不能做数字碎片合并
    if (geo.chartType !== "pie") {
      const mergedObserved = mergeNumericFragments(observed);
      if (mergedObserved.length !== observed.length) {
        observed.length = 0;
        observed.push(...mergedObserved);
      }
    }
    if (geo.chartType === "pie" && geo.pie) {
      return fusePieChart({
        imageHash,
        geo: {
          imageWidth: geo.imageWidth,
          imageHeight: geo.imageHeight,
          cx: geo.pie.cx,
          cy: geo.pie.cy,
          radius: geo.pie.radius,
          slices: geo.pie.slices,
        },
        ocr: observed,
      });
    }
    if (geo.chartType === "line") {
      return fuseLineChart({
        imageHash,
        geo: {
          imageWidth: geo.imageWidth,
          imageHeight: geo.imageHeight,
          plotBox: geo.plotBox,
          points: geo.points,
          ...(geo.trace ? { trace: geo.trace } : {}),
          ...(geo.series && geo.series.length >= 2
            ? {
                series: geo.series.map((s) => ({
                  points: s.points,
                  trace: s.trace,
                })),
              }
            : {}),
        },
        ocr: observed,
      });
    }
    if (geo.chartType === "bar") {
      return fuseBarChart({
        imageHash,
        geo: {
          imageWidth: geo.imageWidth,
          imageHeight: geo.imageHeight,
          bars: geo.bars,
          plotBox: geo.plotBox,
          ...(geo.stacked ? { stacked: true } : {}),
          ...(geo.horizontal ? { horizontal: true } : {}),
        },
        ocr: observed,
      });
    }
    throw new ChartReadError("not-chart", "我在这张图里没找到图表，请换一张或点示例图。");
  };

  /**
   * 有争议标签的局部复核（系统自检 → 定向复核）：
   * 整页 OCR 偶发把模糊/低清小字读错（90 读 390、16 读 7、25 读 2）时，核验会报标签与几何不一致；
   * 此时做两种裁剪复核：① 按 OCR 框紧裁；② 按几何位置锚定的 ROI（柱顶/点上方完整标注区域，
   * 避免整页 OCR 只框住半个数字）。复核读数与几何一致（硬阈值内）则采信，否则取最高置信读数。
   * 复核仍与几何不一致（真实错标）时保留冲突，不洗掉故障。
   */
  const ocrOptions = {
    assetBase: options.assetBase,
    ...(options.lang ? { lang: options.lang } : {}),
  };
  const recheckDisputedLabels = async (ir: ChartIR): Promise<boolean> => {
    const points = ir.series[0]?.points ?? [];
    const disputed = points.filter(
      (point) =>
        point.valueText &&
        point.value !== null &&
        (point.flags ?? []).some((flag) => flag === "label_mismatch" || flag === "label_soft"),
    );
    if (disputed.length === 0) return false;
    const tolerance = geo.chartType === "line" ? 0.08 : 0.05;
    const agreesWithGeometry = (value: number | null, geoValue: number | null): boolean => {
      if (value === null || geoValue === null) return false;
      if (geo.chartType === "pie") return Math.abs(value - geoValue) <= 5;
      return (
        Math.abs(value - geoValue) / Math.max(Math.abs(value), Math.abs(geoValue), 1e-6) <=
        tolerance
      );
    };
    let changed = false;
    for (const point of disputed) {
      const text = point.valueText;
      if (!text) continue;
      const px = (point.pixel?.x ?? 0) * geo.imageWidth;
      const py = (point.pixel?.y ?? 0) * geo.imageHeight;

      // 整页 OCR 里与争议标签同文本、离该点最近的条目
      let bestIndex = -1;
      let bestDist = Infinity;
      observed.forEach((item, index) => {
        if (item.text !== text) return;
        const cx = item.bbox.x + item.bbox.width / 2;
        const cy = item.bbox.y + item.bbox.height / 2;
        const dist = Math.abs(cx - px) + Math.abs(cy - py);
        if (dist < bestDist) {
          bestDist = dist;
          bestIndex = index;
        }
      });

      // 几何锚定 ROI：柱顶/点上方完整标注区域（含周边少量留白）
      const roiFor = (): OcrBox | null => {
        if (geo.chartType === "bar") {
          let best: (typeof geo.bars)[number] | null = null;
          let bestDx = Infinity;
          for (const bar of geo.bars) {
            const d = Math.abs((bar.x0 + bar.x1) / 2 - px);
            if (d < bestDx) {
              bestDx = d;
              best = bar;
            }
          }
          if (!best || bestDx > 30) return null;
          const x0 = Math.max(0, Math.floor(Math.min(best.x0, px - 20) - 3));
          const x1 = Math.min(geo.imageWidth, Math.ceil(Math.max(best.x1, px + 20) + 3));
          const y0 = Math.max(0, Math.floor(Math.min(py, best.yTop) - 30));
          const y1 = Math.min(geo.imageHeight, Math.ceil(Math.min(py, best.yTop) + 4));
          return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
        }
        if (geo.chartType === "line") {
          const x0 = Math.max(0, Math.floor(px - 22));
          const x1 = Math.min(geo.imageWidth, Math.ceil(px + 22));
          const y0 = Math.max(0, Math.floor(py - 26));
          const y1 = Math.min(geo.imageHeight, Math.ceil(py + 4));
          return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
        }
        return null;
      };

      const crops: CropOcrResult[] = [];
      const tryCrop = async (bbox: OcrBox): Promise<void> => {
        if (bbox.width < 4 || bbox.height < 4) return;
        try {
          const results = await recognizeCropCandidates(bitmap, bbox, ocrOptions);
          for (const result of results) {
            if (result.value !== null && result.confidence >= 0.25) crops.push(result);
          }
        } catch {
          // 单次复核失败不阻断整体识别
        }
      };
      // 饼图点的像素是扇区内的锚点，而图上百分比标签在图例列（距离可达数百像素），
      // 不能沿用柱/折线的 140px 限制，否则饼图百分比争议永远复核不到
      const distLimit = geo.chartType === "pie" ? Infinity : 140;
      if (bestIndex >= 0 && bestDist <= distLimit) {
        const item = observed[bestIndex];
        if (item) await tryCrop(item.bbox);
      }
      const roi = roiFor();
      if (roi) await tryCrop(roi);
      if (crops.length === 0) continue;

      // 优先与几何一致（硬阈值内）的读数，其次取最高置信
      const agreeing = crops
        .filter((crop) => agreesWithGeometry(crop.value, point.value))
        .sort((a, b) => b.confidence - a.confidence);
      const item = bestIndex >= 0 ? observed[bestIndex] : undefined;
      // 无与几何一致的读数时，只在替代读数明显更可信时才替换；
      // 若整页读数本身已是最高置信候选（如真实错标的「43%」(0.93)），
      // 不能降级采用低置信的第二候选（「438%」(0.70)），否则会把真实故障洗成噪声
      const fallback = [...crops]
        .sort((a, b) => b.confidence - a.confidence)
        .find(
          (crop) =>
            (!item || crop.value !== item.value || crop.text !== item.text) &&
            (!item || crop.confidence > item.confidence),
        );
      const chosen = agreeing[0] ?? fallback;
      if (!chosen || chosen.value === null) continue;
      if (item) {
        if (chosen.value === item.value && chosen.text === item.text) continue;
        observed[bestIndex] = {
          ...item,
          text: chosen.text,
          value: chosen.value,
          confidence: Math.max(item.confidence, chosen.confidence),
        };
        changed = true;
      } else {
        // 整页 OCR 没对上该标签条目：仅当复核与几何一致时补入，避免引入新噪声
        if (!agreesWithGeometry(chosen.value, point.value)) continue;
        const anchor: OcrBox = roi ?? {
          x: Math.max(0, px - 14),
          y: Math.max(0, py - 18),
          width: 28,
          height: 18,
        };
        observed.push({
          text: chosen.text,
          value: chosen.value,
          bbox: anchor,
          confidence: chosen.confidence,
        });
        changed = true;
      }
    }
    return changed;
  };

  /**
   * 饼图图例名称定向复核：整页 OCR 偶发把低清小字中文名称读成乱码拉丁短词（生产 → wt）
   * 或截断成单个汉字（市场 → 市），而占比数值来自几何角度、核验不会报错。
   * ① 不含汉字、含小写字母的短名称：裁剪放大再识别，读出汉字名称且置信度足够才替换，英文图例不受影响；
   * ② 单个汉字名称：裁剪后读出以原字开头、更长的纯汉字名称（如 市 → 市场）且置信度足够才补全。
   */
  const recheckPieLabels = async (ir: ChartIR): Promise<boolean> => {
    if (geo.chartType !== "pie" || !geo.pie) return false;
    const points = ir.series[0]?.points ?? [];
    let changed = false;
    for (const point of points) {
      const label = point.label;
      if (!label) continue;
      const hasCjk = /[\u3400-\u9fff]/.test(label);
      const latinGarbled = !hasCjk && /[a-z]/.test(label) && label.length <= 3;
      const truncatedCjk = hasCjk && Array.from(label).length === 1;
      if (!latinGarbled && !truncatedCjk) continue;
      const candidates = observed
        .filter((item) => item.text === label && item.bbox.x > geo.pie!.cx)
        .sort((a, b) => b.bbox.x - a.bbox.x);
      const item = candidates[0];
      if (!item) continue;
      try {
        const results = await recognizeTextCropCandidates(bitmap, item.bbox, ocrOptions);
        const best = results.find((result) => {
          if (!/^[\u3400-\u9fff]+$/.test(result.text)) return false;
          if (latinGarbled) return result.confidence >= 0.6;
          return (
            result.text.startsWith(label) &&
            result.text.length > label.length &&
            result.confidence >= 0.7
          );
        });
        if (!best) continue;
        const index = observed.indexOf(item);
        if (index < 0) continue;
        observed[index] = {
          ...item,
          text: best.text,
          value: parseNumberText(best.text),
          confidence: Math.max(item.confidence, best.confidence),
        };
        changed = true;
      } catch {
        // 单次复核失败不阻断整体识别
      }
    }
    return changed;
  };

  /**
   * 纵轴刻度模型重建：低清/模糊图上整页 OCR 常把刻度读错（100→109、80→a)、40→4、20→2），
   * 而两个错读数也可能拼出 R²=1 的标定直线，核验发现不了。
   * 当标定可疑（刻度 <3 个、间隔不均、读数非圆整）时，对刻度列每个位置做裁剪多候选复核，
   * 用「等差 + 圆整步长」先验搜索最受支持的刻度模型；命中明显时把各位置归一为模型读数再融合。
   */
  const recheckAxisTicks = async (ir: ChartIR): Promise<boolean> => {
    if (geo.chartType === "pie" || !geo.plotBox) return false;
    const yAxis = ir.yAxis;
    if (!yAxis?.calibrated || !axisTicksSuspicious(yAxis.ticks)) return false;
    const box = geo.plotBox;
    const regionTop = Math.max(0, box.y - 90);
    const regionBottom = Math.min(geo.imageHeight, box.y + box.height + 90);
    // 低清/缩略图上整页 OCR 常把刻度列读残（只读出 3 个刻度或整列漏读），
    // 标定可疑时先对绘图区左侧刻度栏做一次区域复核（放大 5×），把新读到的刻度并入
    // observed 再重建模型；只在刻度栏宽度足够时触发，找不到新刻度时不影响原标定。
    let regionAdded = false;
    {
      const x1 = geo.chartType === "bar" ? box.x - 2 : Math.max(box.x + 36, geo.imageWidth * 0.22);
      const width = Math.min(geo.imageWidth, Math.round(x1));
      const top = Math.max(0, Math.round(box.y - 60));
      const bottom = Math.min(geo.imageHeight, Math.round(box.y + box.height + 60));
      // 仅 3 个及以上刻度且模型可疑时复核：只有 2 个刻度时本来无法验证，区域复核
      // 反而可能用 3 个噪声读数替换掉原本可用的两刻度标定（实测 0c6cf721 回退）。
      if (yAxis.ticks.length >= 3 && width >= 16 && bottom - top >= 16) {
        try {
          const items = await recognizeRegion(
            bitmap,
            { x: 0, y: top, width, height: bottom - top },
            ocrOptions,
          );
          for (const item of items) {
            if (item.text.trim().length === 0) continue;
            const cx = item.bbox.x + item.bbox.width / 2;
            const cy = item.bbox.y + item.bbox.height / 2;
            const dup = observed.some((o) => {
              const ox = o.bbox.x + o.bbox.width / 2;
              const oy = o.bbox.y + o.bbox.height / 2;
              return o.text === item.text && Math.abs(ox - cx) <= 10 && Math.abs(oy - cy) <= 10;
            });
            if (dup) continue;
            observed.push({
              text: item.text,
              value: parseNumberText(item.text),
              bbox: item.bbox,
              confidence: item.confidence,
            });
            regionAdded = true;
          }
        } catch {
          // 区域复核失败不阻断整体识别
        }
      }
    }
    const inColumn = observed.filter((item) => {
      const cx = item.bbox.x + item.bbox.width / 2;
      const cy = item.bbox.y + item.bbox.height / 2;
      return (
        item.bbox.width <= 80 &&
        item.bbox.height <= 26 &&
        cx < box.x &&
        cy >= regionTop &&
        cy <= regionBottom
      );
    });
    const numeric = inColumn.filter((item) => item.value !== null);
    if (numeric.length < 2) return regionAdded;
    const cols = numeric.map((item) => item.bbox.x + item.bbox.width / 2).sort((a, b) => a - b);
    const colX = cols[Math.floor(cols.length / 2)] ?? 0;

    interface TickGroup {
      cy: number;
      items: FuseOcrItem[];
      numeric: boolean;
    }
    const groups: TickGroup[] = [];
    for (const item of numeric) {
      const cy = item.bbox.y + item.bbox.height / 2;
      let group = groups.find((g) => Math.abs(g.cy - cy) <= 6);
      if (group) {
        group.items.push(item);
        group.cy =
          group.items.reduce((s, i) => s + i.bbox.y + i.bbox.height / 2, 0) / group.items.length;
      } else {
        group = { cy, items: [item], numeric: true };
        groups.push(group);
      }
    }
    // 整页读成乱码的刻度（如 a)：无数值但位置在刻度列上、与数值刻度错开）也加入为「空值位置」
    for (const item of inColumn) {
      if (item.value !== null) continue;
      const cx = item.bbox.x + item.bbox.width / 2;
      if (Math.abs(cx - colX) > 15) continue;
      const cy = item.bbox.y + item.bbox.height / 2;
      if (groups.some((g) => Math.abs(g.cy - cy) <= 8)) continue;
      groups.push({ cy, items: [item], numeric: false });
    }
    groups.sort((a, b) => a.cy - b.cy);
    if (groups.length < 2) return false;

    const inputs: TickCandidateGroup[] = [];
    for (const group of groups) {
      const rawValues = group.items
        .map((item) => item.value)
        .filter((v): v is number => v !== null);
      let cropValues: number[] = [];
      if (group.numeric) {
        const rep = [...group.items].sort((a, b) => b.confidence - a.confidence)[0];
        if (rep) {
          try {
            const results = await recognizeCropCandidates(bitmap, rep.bbox, ocrOptions);
            cropValues = results
              .filter((result) => result.value !== null && result.confidence >= 0.4)
              .map((result) => result.value as number);
          } catch {
            // 单次复核失败不阻断整体识别
          }
        }
      }
      inputs.push({ pixel: group.cy, rawValues, cropValues });
    }
    const model = rebuildTickModel(inputs);
    if (!model) return regionAdded;

    let changed = false;
    const removed = new Set<FuseOcrItem>();
    groups.forEach((group, k) => {
      const value = model.values[k];
      if (value === undefined) return;
      const anchor = group.items[0];
      if (!anchor) return;
      const text = String(value);
      if (anchor.value !== value || anchor.text !== text) {
        anchor.text = text;
        anchor.value = value;
        anchor.confidence = Math.max(anchor.confidence, 0.85);
        changed = true;
      }
      for (const other of group.items.slice(1)) removed.add(other);
    });
    if (removed.size > 0) {
      const kept = observed.filter((item) => !removed.has(item));
      observed.length = 0;
      observed.push(...kept);
      changed = true;
    }
    return changed || regionAdded;
  };

  /**
   * 未标定时的纵轴刻度栏定向复核：整页 OCR 对小字号刻度（照片缩略图/手绘图）经常整列读丢或读错，
   * 首次融合标定失败时，把绘图区左侧刻度栏单独放大再识别一次（柱状图取柱左侧栏；折线图取最左点
   * 附近到画布 22% 宽），识别项并入 observed 后重新融合，让刻度标定能建立。
   */
  const recheckUncalibratedAxis = async (ir: ChartIR): Promise<boolean> => {
    if (geo.chartType === "pie" || !geo.plotBox) return false;
    if (ir.yAxis?.calibrated) return false;
    const box = geo.plotBox;
    const x1 = geo.chartType === "bar" ? box.x - 2 : Math.max(box.x + 36, geo.imageWidth * 0.22);
    const width = Math.min(geo.imageWidth, Math.round(x1));
    const top = Math.max(0, Math.round(box.y - 50));
    const bottom = Math.min(geo.imageHeight, Math.round(box.y + box.height + 50));
    if (width < 16 || bottom - top < 16) return false;
    let items;
    try {
      items = await recognizeRegion(
        bitmap,
        { x: 0, y: top, width, height: bottom - top },
        ocrOptions,
      );
    } catch {
      return false;
    }
    let added = false;
    for (const item of items) {
      if (item.text.trim().length === 0) continue;
      const cx = item.bbox.x + item.bbox.width / 2;
      const cy = item.bbox.y + item.bbox.height / 2;
      const dup = observed.some((o) => {
        const ox = o.bbox.x + o.bbox.width / 2;
        const oy = o.bbox.y + o.bbox.height / 2;
        return o.text === item.text && Math.abs(ox - cx) <= 10 && Math.abs(oy - cy) <= 10;
      });
      if (dup) continue;
      observed.push({
        text: item.text,
        value: parseNumberText(item.text),
        bbox: item.bbox,
        confidence: item.confidence,
      });
      added = true;
    }
    return added;
  };

  /**
   * 未标定时的刻度模型重建：手绘/低清图上刻度列可能读出一半错数（36.6/36.5/36.9/202…），
   * 靠线性回归一致集选不出正确标定。这里对左侧刻度列的每个位置做裁剪多候选复核，
   * 再用「等差 + 圆整步长」先验搜索最受支持的模型（同 recheckAxisTicks），
   * 仅当模型解释足够多位置且原始读数不自洽时才把各位置归一为模型读数。
   * 证据不足时返回 false，保持未标定（不猜刻度）。
   */
  const recheckUncalibratedTicks = async (ir: ChartIR): Promise<boolean> => {
    if (geo.chartType === "pie" || !geo.plotBox) return false;
    if (ir.yAxis?.calibrated) return false;
    const box = geo.plotBox;
    const leftBound =
      geo.chartType === "bar" ? Math.min(box.x, geo.imageWidth * 0.25) : geo.imageWidth * 0.25;
    const top = Math.max(0, box.y - Math.max(70, geo.imageHeight * 0.15));
    const bottom = Math.min(geo.imageHeight, box.y + box.height + 24);
    const inColumn = observed.filter((item) => {
      const cx = item.bbox.x + item.bbox.width / 2;
      const cy = item.bbox.y + item.bbox.height / 2;
      return (
        item.bbox.width <= 90 &&
        item.bbox.height <= 32 &&
        cx < leftBound &&
        cy >= top &&
        cy <= bottom
      );
    });
    const numeric = inColumn.filter((item) => item.value !== null);
    if (numeric.length < 2) return false;

    interface TickGroup {
      cy: number;
      items: FuseOcrItem[];
      numeric: boolean;
    }
    const groups: TickGroup[] = [];
    for (const item of numeric) {
      const cy = item.bbox.y + item.bbox.height / 2;
      let group = groups.find((g) => Math.abs(g.cy - cy) <= 7);
      if (group) {
        group.items.push(item);
        group.cy =
          group.items.reduce((s, i) => s + i.bbox.y + i.bbox.height / 2, 0) / group.items.length;
      } else {
        group = { cy, items: [item], numeric: true };
        groups.push(group);
      }
    }
    groups.sort((a, b) => a.cy - b.cy);
    if (groups.length < 2) return false;
    // 只对前 14 个刻度位置做裁剪复核，避免异常图拖慢主流程
    const limited = groups.slice(0, 14);
    const inputs: TickCandidateGroup[] = [];
    for (const group of limited) {
      const rawValues = group.items
        .map((item) => item.value)
        .filter((v): v is number => v !== null);
      let cropValues: number[] = [];
      const rep = [...group.items].sort((a, b) => b.confidence - a.confidence)[0];
      if (rep) {
        try {
          const results = await recognizeCropCandidates(bitmap, rep.bbox, ocrOptions);
          cropValues = results
            .filter((result) => result.value !== null && result.confidence >= 0.4)
            .map((result) => result.value as number);
        } catch {
          // 单次复核失败不阻断整体识别
        }
      }
      inputs.push({ pixel: group.cy, rawValues, cropValues });
    }
    const model = rebuildTickModel(inputs);
    if (!model) return false;
    let changed = false;
    limited.forEach((group, k) => {
      const value = model.values[k];
      const anchor = group.items[0];
      if (value === undefined || !anchor) return;
      const text = String(value);
      if (anchor.value !== value || anchor.text !== text) {
        anchor.text = text;
        anchor.value = value;
        anchor.confidence = Math.max(anchor.confidence, 0.85);
        changed = true;
      }
    });
    return changed;
  };

  let fused = fuseObserved();
  const withVerification = options.verification !== false;
  if (withVerification) {
    let rechecked = false;
    if (await recheckUncalibratedAxis(fused)) {
      fused = fuseObserved();
      rechecked = true;
    }
    if (await recheckUncalibratedTicks(fused)) {
      fused = fuseObserved();
      rechecked = true;
    }
    if (await recheckPieLabels(fused)) rechecked = true;
    if (await recheckDisputedLabels(fused)) rechecked = true;
    if (await recheckAxisTicks(fused)) rechecked = true;
    if (rechecked) fused = fuseObserved();
  }
  // 无核验层（对照实验基线）：不跑 verify、不出冲突；置信度占位 0.95 不代表校准结果。
  const report = withVerification
    ? verify(fused)
    : { status: "pass" as const, checks: [], conflicts: [], overallConfidence: 0.95 };
  const ir = parseChartIR({ ...fused, verification: report });
  const tEnd = performance.now();

  return {
    ir,
    timings: {
      geoMs: Math.round(tGeo - t0),
      ocrMs: Math.round(tOcr - tGeo),
      fuseMs: Math.round(tEnd - tOcr),
      totalMs: Math.round(tEnd - t0),
    },
    ...(ocrError ? { ocrError } : {}),
  };
}

function axisLabelFromVlm(text: string): TextField {
  return { text: text.slice(0, 40), source: "vlm", confidence: 0.5 };
}

function unitFromAxisText(text: string): string | null {
  const match = /[（(]([^（）()]{1,8})[）)]\s*$/.exec(text.trim());
  return match?.[1]?.trim() || null;
}

/**
 * Tier 1 C 路增强（手册 §13.3）：只补缺，不覆盖 A/B 几何与 OCR 结果。
 * - 标题缺失 → 用 VLM 主题（source: "vlm"，置信度 ≤0.6）
 * - 轴语义缺失 → 补轴标签/单位（低置信）
 * - 点值为空（几何与 OCR 都没给出）→ 采用 VLM 粗读，source: "vlm"，置信度 ≤0.6，并重算核验（出现 vlm_only 冲突）
 * 无任何可补内容时返回 null。
 */
export function enrichWithVlm(ir: ChartIR, vlm: VlmResult): ChartIR | null {
  let changed = false;
  let title = ir.title;
  if (!title && vlm.title) {
    title = { text: vlm.title.slice(0, 80), source: "vlm", confidence: 0.55 };
    changed = true;
  }
  let xAxis = ir.xAxis;
  if (xAxis && !xAxis.label && vlm.axisSemantics?.x) {
    xAxis = { ...xAxis, label: axisLabelFromVlm(vlm.axisSemantics.x) };
    changed = true;
  }
  let yAxis = ir.yAxis;
  if (yAxis && !yAxis.label && vlm.axisSemantics?.y) {
    yAxis = { ...yAxis, label: axisLabelFromVlm(vlm.axisSemantics.y) };
    changed = true;
  }
  if (yAxis && !yAxis.unit && vlm.axisSemantics?.y) {
    const unit = unitFromAxisText(vlm.axisSemantics.y);
    if (unit) {
      yAxis = { ...yAxis, unit: { text: unit, source: "vlm", confidence: 0.45 } };
      changed = true;
    }
  }

  const byIndex = new Map(vlm.readings.map((r) => [r.index, r]));
  const series = ir.series.map((s, seriesIndex) => {
    if (seriesIndex !== 0 || byIndex.size === 0) return s;
    return {
      ...s,
      points: s.points.map((point) => {
        if (point.value !== null) return point;
        const reading = byIndex.get(point.index);
        if (!reading) return point;
        changed = true;
        const confidence = Math.min(0.6, Math.max(0, reading.confidence || 0.5));
        return {
          ...point,
          value: reading.value,
          source: "vlm" as const,
          confidence,
          label: point.label ?? reading.label,
          flags: [...(point.flags ?? []).filter((f) => f !== "vlm_only"), "vlm_only"],
        };
      }),
    };
  });

  if (!changed) return null;
  const draft = parseChartIR({
    ...ir,
    ...(title ? { title } : {}),
    ...(xAxis ? { xAxis } : {}),
    ...(yAxis ? { yAxis } : {}),
    series,
  });
  const report = verify(draft);
  return parseChartIR({ ...draft, verification: report });
}
