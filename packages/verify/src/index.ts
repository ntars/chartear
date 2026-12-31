import type { ChartIR, CheckResult, Conflict, PointIR, VerificationReport } from "@chartear/ir";

/** 手册 §14.1 的 8 条规则；实现顺序即此顺序。 */
export const RULE_IDS = [
  "axis_linear",
  "value_agree",
  "data_label_agree",
  "stacked_sum",
  "pie_total",
  "monotonic_time",
  "point_count",
  "no_calibration",
] as const;

export type RuleId = (typeof RULE_IDS)[number];

const RULE_NAMES: Record<RuleId, string> = {
  axis_linear: "刻度线性",
  value_agree: "数值一致",
  data_label_agree: "图上标签一致",
  stacked_sum: "堆叠总和",
  pie_total: "饼图占比",
  monotonic_time: "时间轴单调",
  point_count: "点数一致",
  no_calibration: "刻度可用",
};

interface Tolerances {
  /** value_agree 硬阈值（柱/折线为相对误差，饼为百分点）。 */
  hard: number;
  /** data_label_agree 软阈值。 */
  soft: number;
}

/** 手册 §14.1：柱 ≤5%、折线 ≤8%、饼 ≤5 个百分点；标签一致统一 ≤2%（饼为 2 个百分点）。 */
export function tolerancesFor(chartType: ChartIR["chartType"]): Tolerances {
  if (chartType === "line") return { hard: 0.08, soft: 0.02 };
  if (chartType === "pie") return { hard: 5, soft: 2 };
  return { hard: 0.05, soft: 0.02 };
}

const FULLWIDTH_DIGITS: Record<string, string> = {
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
};

function normalizeText(text: string): string {
  return Array.from(text)
    .map((ch) => FULLWIDTH_DIGITS[ch] ?? ch)
    .join("");
}

/** 解析图上标签中的读数：饼图取百分比（「研发 40%」→ 40），其余取第一个数字。 */
export function parseValueText(
  text: string | undefined,
  chartType: ChartIR["chartType"],
): number | null {
  if (!text) return null;
  const s = normalizeText(text).replace(/,/g, "");
  if (chartType === "pie") {
    const pct = /(-?\d+(?:\.\d+)?)\s*%/.exec(s);
    if (pct) return Number(pct[1]);
  }
  const m = /-?\d+(?:\.\d+)?/.exec(s);
  return m ? Number(m[0]) : null;
}

/** 数值比较差异：饼用绝对百分点差，其余用相对误差。 */
export function difference(
  predicted: number,
  label: number,
  chartType: ChartIR["chartType"],
): number {
  if (chartType === "pie") return Math.abs(predicted - label);
  return Math.abs(predicted - label) / Math.max(Math.abs(label), Math.abs(predicted), 1e-6);
}

function fitR2(points: { x: number; y: number }[]): number {
  const n = points.length;
  if (n < 2) return 0;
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
  if (sxx === 0 || syy === 0) return 0;
  return (sxy * sxy) / (sxx * syy);
}

function spacingCv(values: number[]): number {
  if (values.length < 3) return 0;
  const diffs: number[] = [];
  for (let i = 1; i < values.length; i += 1) diffs.push(values[i]! - values[i - 1]!);
  const mean = diffs.reduce((s, d) => s + d, 0) / diffs.length;
  if (mean === 0) return 0;
  const variance = diffs.reduce((s, d) => s + (d - mean) ** 2, 0) / diffs.length;
  return Math.sqrt(variance) / Math.abs(mean);
}

function round(value: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

function fmt(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(round(value, 2));
}

function pointName(ir: ChartIR, point: PointIR): string {
  if (point.label) return point.label;
  if (ir.chartType === "bar") return `第 ${point.index + 1} 根`;
  if (ir.chartType === "pie") return `第 ${point.index + 1} 块`;
  return `第 ${point.index + 1} 个点`;
}

/** 核验引擎（手册 §14）：8 条规则 + 置信度聚合，不修改数值本身。 */
export function verify(ir: ChartIR): VerificationReport {
  const checks: CheckResult[] = [];
  const conflicts: Conflict[] = [];
  const seriesId = ir.series[0]?.id ?? "s1";
  const points: PointIR[] = ir.series.flatMap((s) => s.points);
  const type = ir.chartType;
  const tol = tolerancesFor(type);
  const isPie = type === "pie";

  const pushCheck = (id: RuleId, passed: boolean, detail: string): void => {
    checks.push({ id, name: RULE_NAMES[id], passed, detail });
  };

  // 1. axis_linear
  const yTicks = ir.yAxis?.ticks ?? [];
  const calibrated = Boolean(ir.yAxis?.calibrated) && yTicks.length >= 2;
  const rightCalibrated =
    Boolean(ir.yAxisRight?.calibrated) && (ir.yAxisRight?.ticks.length ?? 0) >= 2;
  if (isPie) {
    pushCheck("axis_linear", true, "不适用：饼图按扇形角度计量");
  } else if (!calibrated) {
    pushCheck("axis_linear", true, "无法检验：刻度未标定");
  } else {
    const pairs = yTicks.map((t) => ({
      x: t.pixel,
      y: ir.yAxis?.kind === "log" && t.value > 0 ? Math.log10(t.value) : t.value,
    }));
    const r2 = fitR2(pairs);
    const cv = spacingCv(yTicks.map((t) => t.pixel));
    // 对数轴刻度间距本就按档位变化（1/2/5×10^n），只认对数回归 R²；线性轴才用等距 CV
    const ok = ir.yAxis?.kind === "log" ? r2 >= 0.98 : r2 >= 0.98 || cv <= 0.03;
    pushCheck("axis_linear", ok, `R²=${r2.toFixed(4)}，间距 CV=${(cv * 100).toFixed(1)}%`);
    if (!ok) {
      conflicts.push({
        target: {},
        kind: "tick_irregular",
        sources: yTicks.map((t) => ({ path: `yAxis.tick@${t.label}`, value: t.value })),
        messageToUser: "这张图的刻度间距不太均匀，按坐标轴量出来的数可能有偏差。",
        resolution: "保留几何读数但标注刻度不规则；整体置信度下调",
      });
    }
  }

  // 2. value_agree：几何 vs 图上标签（柱 5%、折线 8%、饼 5 个百分点）
  let valueFail = 0;
  let valueChecked = 0;
  for (const s of ir.series) {
    for (const p of s.points) {
      const labelVal = parseValueText(p.valueText, type);
      if (p.value === null || labelVal === null) continue;
      valueChecked += 1;
      const diff = difference(p.value, labelVal, type);
      if (diff > tol.hard) {
        valueFail += 1;
        const basis =
          type === "pie"
            ? `按扇形角度量出来是 ${fmt(p.value)}%，我更相信扇形角度。`
            : type === "line"
              ? `按折线位置量出来是 ${fmt(p.value)}，我更相信折线位置。`
              : `按坐标轴量出来是 ${fmt(p.value)}，我更相信坐标轴。`;
        conflicts.push({
          target: { seriesId: s.id, pointIndex: p.index },
          kind: "value_mismatch",
          sources: [
            { path: "geometry", value: p.value },
            { path: "ocr_label", value: labelVal },
          ],
          messageToUser: `${pointName(ir, p)}：图上标注是 ${p.valueText ?? labelVal}，${basis}`,
          resolution:
            type === "pie"
              ? "采信几何角度；该点置信度已减半"
              : "采信几何测量值（刻度标定）；该点置信度已减半",
        });
      }
    }
  }
  const hardDesc = type === "pie" ? `${tol.hard} 个百分点` : `${tol.hard * 100}%`;
  pushCheck(
    "value_agree",
    valueFail === 0,
    valueChecked === 0
      ? "无对照读数（无图上标签），跳过"
      : `${valueChecked} 个点比对，${valueFail} 处冲突（阈值 ${hardDesc}）`,
  );

  // 3. data_label_agree：几何 vs 图上标签（软阈值 2%，仅记录不阻断）
  let softFail = 0;
  for (const s of ir.series) {
    for (const p of s.points) {
      const labelVal = parseValueText(p.valueText, type);
      if (p.value === null || labelVal === null) continue;
      const diff = difference(p.value, labelVal, type);
      if (diff > tol.soft && diff <= tol.hard) {
        softFail += 1;
        const basis = type === "pie" ? "按扇形角度量出来的" : "按坐标轴量出来的";
        conflicts.push({
          target: { seriesId: s.id, pointIndex: p.index },
          kind: "ocr_lowconf",
          sources: [
            { path: "geometry", value: p.value },
            { path: "ocr_label", value: labelVal },
          ],
          messageToUser: `${pointName(ir, p)}：图上标注和${basis}数有点对不上，我更相信几何读数。`,
          resolution: "采信几何测量值；标签视为低可信",
        });
      }
    }
  }
  pushCheck("data_label_agree", softFail === 0, `容差 2%；${softFail} 处标签轻微不一致`);

  // 4. stacked_sum：堆叠柱拆出了各段 → 各段之和 vs 整柱高度（阈值 5%）；
  // 标了 stacked 但没拆出段（缺刻度/几何未给段）→ 保持不通过；否则不适用
  const unsupported = new Set(ir.unsupported ?? []);
  const hasStacked = !isPie && unsupported.has("stacked");
  const hasDualAxis = !isPie && unsupported.has("dual-axis");
  const segmentedPoints = isPie ? [] : points.filter((p) => (p.segments?.length ?? 0) >= 2);
  if (hasStacked) {
    pushCheck(
      "stacked_sum",
      false,
      "检测到堆叠柱：没能拆出各段，只按整柱/底段读值，不做堆叠总和核验",
    );
    conflicts.push({
      target: { seriesId },
      kind: "stacked_chart",
      sources: [{ path: "unsupported", value: "stacked" }],
      messageToUser: "这张图看起来是堆叠柱状图，我只能读出整根柱子的高度，各段分别是多少读不出来。",
      resolution: "不拆分各段、不核验堆叠总和；整体置信度上限 0.5",
    });
  } else if (segmentedPoints.length > 0) {
    let sumFail = 0;
    let compared = 0;
    for (const p of segmentedPoints) {
      const total = p.value;
      const vals = (p.segments ?? []).map((seg) => seg.value);
      if (total === null || vals.length === 0 || vals.some((v) => v === null)) continue;
      compared += 1;
      const sum = vals.reduce<number>((acc, v) => acc + (v ?? 0), 0);
      const diff = Math.abs(sum - total) / Math.max(Math.abs(total), Math.abs(sum), 1e-6);
      if (diff > 0.05) {
        sumFail += 1;
        conflicts.push({
          target: { seriesId, pointIndex: p.index },
          kind: "sum_mismatch",
          sources: [
            { path: "segment_sum", value: round(sum) },
            { path: "geometry", value: round(total) },
          ],
          messageToUser: `${pointName(ir, p)}：各段加起来是 ${round(sum)}，整根柱量出来是 ${round(total)}，对不上，可能有一段没读准。`,
          resolution: "保留整柱读数并标注冲突",
        });
      }
    }
    pushCheck(
      "stacked_sum",
      sumFail === 0,
      compared === 0
        ? `拆出 ${segmentedPoints.length} 根堆叠柱，但缺刻度无法核验总和`
        : `拆出 ${segmentedPoints.length} 根堆叠柱，${compared} 根各段之和与整柱比对，${sumFail} 处冲突（阈值 5%）`,
    );
  } else {
    pushCheck("stacked_sum", true, "非堆叠柱，不适用");
  }
  if (hasDualAxis) {
    conflicts.push({
      target: { seriesId },
      kind: "dual_axis",
      sources: [{ path: "unsupported", value: "dual-axis" }],
      messageToUser: "这张图左右两边都有刻度，我只按左边这组刻度读，右边那组数可能对不上。",
      resolution: "仅按左轴标定；整体置信度上限 0.6",
    });
  }

  // 5. pie_total：扇区占比之和 100% ±2 个百分点（有图注时同时核对图注之和）
  // pass 口径收紧：几何角度合计恒为 100%，没有图注对照的饼图不算核验通过
  let hasLabelMissing = false;
  if (!isPie) {
    pushCheck("pie_total", true, "非饼图，不适用");
  } else {
    let geoSum = 0;
    let labelSum = 0;
    let labelCount = 0;
    for (const p of points) {
      geoSum += p.value ?? 0;
      const labelVal = parseValueText(p.valueText, "pie");
      if (labelVal !== null && p.valueText) {
        labelSum += labelVal;
        labelCount += 1;
      }
    }
    const labelsComplete = labelCount === points.length && labelCount >= 2;
    if (!labelsComplete) {
      hasLabelMissing = true;
      pushCheck(
        "pie_total",
        false,
        `图上标注 ${labelCount}/${points.length} 个，角度合计 ${round(geoSum)}%（缺标注，未与图注核对）`,
      );
      conflicts.push({
        target: { seriesId },
        kind: "label_missing",
        sources: [
          { path: "geometry_sum", value: round(geoSum) },
          { path: "ocr_label", value: `${labelCount}/${points.length}` },
        ],
        messageToUser:
          labelCount === 0
            ? "这张饼图上没读到百分比标注，只能按扇形角度估，没法用图上标注核对。"
            : "这张饼图有些块的百分比没读到，只能按扇形角度估，没法用图上标注核对。",
        resolution: "保留几何读数并标注冲突；整体置信度上限 0.7",
      });
    } else {
      const total = labelSum;
      const ok = Math.abs(total - 100) <= 2;
      pushCheck("pie_total", ok, `图注合计 ${round(total)}%（角度合计 ${round(geoSum)}%）`);
      if (!ok) {
        conflicts.push({
          target: { seriesId },
          kind: "pie_sum",
          sources: [
            { path: "sum", value: round(total) },
            { path: "geometry_sum", value: round(geoSum) },
          ],
          messageToUser: `这张饼图的各块标注加起来是 ${round(total)}%，不是百分之百，可能有一块没读准。`,
          resolution: "保留读数并标注冲突",
        });
      }
    }
  }

  // 6. monotonic_time
  if (ir.xAxis?.kind === "time") {
    const years = ir.xAxis.ticks.map((t) => Number(t.label));
    const asc = years.every((y, i) => i === 0 || y > (years[i - 1] ?? -Infinity));
    const desc = years.every((y, i) => i === 0 || y < (years[i - 1] ?? Infinity));
    const ok = asc || desc;
    pushCheck(
      "monotonic_time",
      ok,
      ok ? (asc ? "时间标签递增" : "时间标签递减") : "时间标签顺序异常",
    );
    if (!ok) {
      conflicts.push({
        target: { seriesId },
        kind: "tick_irregular",
        sources: ir.xAxis.ticks.map((t) => ({ path: `xAxis.tick@${t.label}`, value: t.value })),
        messageToUser: "横轴上的年份顺序不太对，我按从左到右的顺序读。",
        resolution: "保留横轴顺序，标注异常",
      });
    }
  } else {
    pushCheck("monotonic_time", true, "非时间轴，不适用");
  }

  // 7. point_count：点数非空，且与横轴刻度数一致（漏读/多读一个点时能报警）
  // 多系列（如多条折线）：每条系列的点数各自都应等于横轴刻度数，而不是所有系列相加
  // 且至少有一个点读出了数值（全为 null 不能算 pass）
  const pointCount = points.length;
  const xTickCount = ir.xAxis?.ticks.length ?? 0;
  const valuedCount = points.filter((p) => p.value !== null && Number.isFinite(p.value)).length;
  const perSeriesOk = xTickCount === 0 || ir.series.every((s) => s.points.length === xTickCount);
  const countOk = pointCount > 0 && valuedCount > 0 && perSeriesOk;
  let hasNoValues = false;
  pushCheck(
    "point_count",
    countOk,
    `系列 ${ir.series.length} 个，点 ${pointCount} 个，有数值 ${valuedCount} 个${xTickCount > 0 ? `，横轴刻度 ${xTickCount} 个` : ""}`,
  );
  if (!countOk) {
    const noValues = pointCount > 0 && valuedCount === 0;
    hasNoValues = noValues;
    const badIdx = xTickCount > 0 ? ir.series.findIndex((s) => s.points.length !== xTickCount) : -1;
    const badSeries = badIdx >= 0 ? ir.series[badIdx]! : null;
    const leadCount = badSeries ? badSeries.points.length : pointCount;
    const mismatchMsg = badSeries
      ? ir.series.length > 1
        ? `横轴有 ${xTickCount} 个刻度，但第 ${badIdx + 1} 条折线读到 ${leadCount} 个数据点，可能漏了一个；建议听逐点数据核对。`
        : `横轴有 ${xTickCount} 个刻度，但只读到 ${leadCount} 个数据点，可能漏了一个；建议听逐点数据核对。`
      : `横轴有 ${xTickCount} 个刻度，但只读到 ${leadCount} 个数据点，可能漏了一个；建议听逐点数据核对。`;
    conflicts.push({
      target: { seriesId: badSeries?.id ?? seriesId },
      kind: noValues ? "label_missing" : "value_mismatch",
      sources: noValues
        ? [{ path: "series.points", value: valuedCount }]
        : [
            { path: "series.points", value: leadCount },
            { path: "xAxis.ticks", value: xTickCount },
          ],
      messageToUser: noValues
        ? "这张图里我没读出一个有把握的数值，建议换一张更清晰的图。"
        : pointCount === 0
          ? "这张图里我没读到任何数据点，建议换一张更清晰的图。"
          : mismatchMsg,
      resolution: noValues ? "保留空读数；整体置信度上限 0.4" : "保留已读点并标注数量不一致",
    });
  }

  // 8. no_calibration：仅柱/折线需要纵轴刻度；饼图不需要
  const hasNoCalibration = !isPie && !calibrated && !rightCalibrated;
  pushCheck(
    "no_calibration",
    !hasNoCalibration,
    isPie ? "不适用：饼图不需要纵轴刻度" : hasNoCalibration ? "刻度缺失或不可读" : "刻度已标定",
  );
  if (hasNoCalibration) {
    conflicts.push({
      target: { seriesId },
      kind: "no_calibration",
      sources: [{ path: "yAxis", value: null }],
      messageToUser: "这张图的刻度我没读全，只能做相对比较，建议换一张更清晰的图。",
      resolution: "置信度上限 0.45；数值只采用图上标签",
    });
  }

  // 仅 VLM 读数的点（不覆盖 A/B，只作参考）
  for (const p of points) {
    if (p.source !== "vlm") continue;
    conflicts.push({
      target: { seriesId, pointIndex: p.index },
      kind: "vlm_only",
      sources: [{ path: "vlm", value: p.value }],
      messageToUser: `${pointName(ir, p)}：这一点没读到刻度或标注，是模型估的，只作参考。`,
      resolution: "仅 VLM 读数，置信度上限 0.6",
    });
  }

  // 置信度聚合：1 - Π(1 - conf_i)，上限 0.95
  let miss = 1;
  for (const p of points) miss *= 1 - Math.min(0.95, Math.max(0, p.confidence));
  let overall = Math.min(0.95, 1 - miss);
  if (ir.typeConfidence < 0.8) overall *= 0.9;
  if (hasNoCalibration) overall = Math.min(overall, 0.45);
  if (hasNoValues) overall = Math.min(overall, 0.4);
  if (hasLabelMissing) overall = Math.min(overall, 0.7);
  if (hasDualAxis) overall = Math.min(overall, 0.6);
  if (hasStacked) overall = Math.min(overall, 0.5);

  const failKinds = new Set(["value_mismatch", "sum_mismatch", "pie_sum"]);
  const status: VerificationReport["status"] = conflicts.some((c) => failKinds.has(c.kind))
    ? "fail"
    : conflicts.length > 0
      ? "warn"
      : "pass";

  return { status, checks, conflicts, overallConfidence: Math.round(overall * 100) / 100 };
}
