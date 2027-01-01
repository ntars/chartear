import type { ChartIR, Conflict } from "@chartear/ir";
import { seriesLabel } from "@chartear/narrate";

export { seriesLabel };

/** 探索/核验联动里定位到的点：带系列索引与系列 id，避免多系列同名点混淆。 */
export interface SeriesPointTarget {
  seriesIndex: number;
  pointIndex: number;
  seriesId?: string;
}

/** 系列切换循环步进：在 0..count-1 之间首尾回绕；只有 0/1 个系列时停在 0。 */
export function nextSeriesIndex(current: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  const safe = Math.min(Math.max(current, 0), count - 1);
  return (((safe + delta) % count) + count) % count;
}

/** 切换系列时保持同一类目位置；目标系列点数不足时回到该系列首点（空系列返回 null）。 */
export function pointIndexForSeriesSwitch(
  ir: ChartIR,
  fromPoint: number | null,
  toSeries: number,
): number | null {
  const points = ir.series[toSeries]?.points ?? [];
  if (points.length === 0) return null;
  if (fromPoint !== null && fromPoint >= 0 && fromPoint < points.length) return fromPoint;
  return 0;
}

/** 核验冲突在图上定位的目标：优先按 target.seriesId 找系列，其次按点索引找首个有点的系列。 */
export function resolveConflictLocateTarget(
  ir: ChartIR,
  conflict: Conflict,
): SeriesPointTarget | null {
  const pointIndex = conflict.target.pointIndex;
  if (typeof pointIndex !== "number" || !Number.isInteger(pointIndex) || pointIndex < 0) {
    return null;
  }
  let seriesIndex = -1;
  if (conflict.target.seriesId !== undefined) {
    seriesIndex = ir.series.findIndex((series) => series.id === conflict.target.seriesId);
  }
  if (seriesIndex < 0) {
    seriesIndex = ir.series.findIndex((series) => Boolean(series.points[pointIndex]));
  }
  if (seriesIndex < 0) return null;
  if (pointIndex >= (ir.series[seriesIndex]?.points.length ?? 0)) return null;
  return {
    seriesIndex,
    pointIndex,
    seriesId: conflict.target.seriesId ?? ir.series[seriesIndex]?.id,
  };
}

/** 点标签：多系列带「第 N 条线（名称）的」前缀，单系列保持原文案。 */
export function seriesPointLabel(ir: ChartIR, seriesIndex: number, pointIndex: number): string {
  const point = ir.series[seriesIndex]?.points[pointIndex];
  let base: string;
  if (point?.label) base = point.label;
  else if (ir.chartType === "pie") base = `第 ${pointIndex + 1} 块`;
  else if (ir.chartType === "line") base = `第 ${pointIndex + 1} 个点`;
  else base = `第 ${pointIndex + 1} 根`;
  return ir.series.length > 1 ? `${seriesLabel(ir, seriesIndex)}的${base}` : base;
}
