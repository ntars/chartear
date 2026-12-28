import {
  fuseBarChart,
  fuseLineChart,
  fusePieChart,
  parseChartIR,
  type ChartIR,
  type FuseOcrItem,
  type TextField,
} from "@chartear/ir";
import { extractGeometry } from "@chartear/extract-geo";
import {
  measureSharpness,
  parseNumberText,
  recognizeCropCandidates,
  recognizeRegion,
  runOcr,
  type CropOcrResult,
  type OcrBox,
} from "@chartear/extract-ocr";
import { verify } from "@chartear/verify";
import { deskewBitmap } from "./deskew";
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

/** 柱/折线/饼三类图 Tier 0 全链路：几何 + OCR 并行 → fuse → verify → Chart-IR。 */
export async function analyzeChart(
  bitmap: ImageBitmap,
  options: AnalyzeOptions,
): Promise<AnalyzeResult> {
  const deskewed = await deskewBitmap(bitmap);
  if (!deskewed) return analyzeBitmap(bitmap, options);
  try {
    return await analyzeBitmap(deskewed, options);
  } finally {
    deskewed.close();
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
    const ocrOptions = {
      assetBase: options.assetBase,
      ...(options.lang ? { lang: options.lang } : {}),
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
      if (bestIndex >= 0 && bestDist <= 140) {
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
      const chosen =
        agreeing[0] ??
        [...crops]
          .sort((a, b) => b.confidence - a.confidence)
          .find((crop) => {
            const item = bestIndex >= 0 ? observed[bestIndex] : undefined;
            return !item || crop.value !== item.value || crop.text !== item.text;
          });
      if (!chosen || chosen.value === null) continue;
      const item = bestIndex >= 0 ? observed[bestIndex] : undefined;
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

  let fused = fuseObserved();
  if (await recheckDisputedLabels(fused)) fused = fuseObserved();
  const report = verify(fused);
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
