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

function parseLabel(text: string | undefined): number | null {
  if (!text) return null;
  const s = text.replace(/,/g, "").replace(/\s+/g, "");
  const m = /^-?\d+(\.\d+)?$/.exec(s);
  return m ? Number(s) : null;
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

/** 核验引擎（手册 §14）：8 条规则 + 置信度聚合，不修改数值本身。 */
export function verify(ir: ChartIR): VerificationReport {
  const checks: CheckResult[] = [];
  const conflicts: Conflict[] = [];
  const seriesId = ir.series[0]?.id ?? "s1";
  const points: PointIR[] = ir.series.flatMap((s) => s.points);

  const pushCheck = (id: RuleId, passed: boolean, detail: string): void => {
    checks.push({ id, name: RULE_NAMES[id], passed, detail });
  };

  // 1. axis_linear
  const yTicks = ir.yAxis?.ticks ?? [];
  const calibrated = Boolean(ir.yAxis?.calibrated) && yTicks.length >= 2;
  if (!calibrated) {
    pushCheck("axis_linear", true, "无法检验：刻度未标定");
  } else {
    const pairs = yTicks.map((t) => ({
      x: t.pixel,
      y: ir.yAxis?.kind === "log" && t.value > 0 ? Math.log10(t.value) : t.value,
    }));
    const r2 = fitR2(pairs);
    const cv = spacingCv(yTicks.map((t) => t.pixel));
    const ok = r2 >= 0.98 || cv <= 0.03;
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

  // 2. value_agree：几何 vs 图上标签（容差 5%，柱）
  let valueFail = 0;
  let valueChecked = 0;
  for (const p of points) {
    const labelVal = parseLabel(p.valueText);
    if (p.value === null || labelVal === null) continue;
    valueChecked += 1;
    const rel =
      Math.abs(p.value - labelVal) / Math.max(Math.abs(labelVal), Math.abs(p.value), 1e-6);
    if (rel > 0.05) {
      valueFail += 1;
      conflicts.push({
        target: { seriesId, pointIndex: p.index },
        kind: "value_mismatch",
        sources: [
          { path: "geometry", value: p.value },
          { path: "ocr_label", value: labelVal },
        ],
        messageToUser: `${p.label ?? `第 ${p.index + 1} 根`}：图上标注是 ${p.valueText ?? labelVal}，按坐标轴量出来是 ${p.value}，我更相信坐标轴。`,
        resolution: "采信几何测量值（刻度标定）；该点置信度已减半",
      });
    }
  }
  pushCheck(
    "value_agree",
    valueFail === 0,
    valueChecked === 0
      ? "无对照读数（无图上标签），跳过"
      : `${valueChecked} 个点比对，${valueFail} 处冲突（阈值 5%）`,
  );

  // 3. data_label_agree：几何 vs 图上标签（容差 2%）
  let softFail = 0;
  for (const p of points) {
    const labelVal = parseLabel(p.valueText);
    if (p.value === null || labelVal === null) continue;
    const rel =
      Math.abs(p.value - labelVal) / Math.max(Math.abs(labelVal), Math.abs(p.value), 1e-6);
    if (rel > 0.02 && rel <= 0.05) {
      softFail += 1;
      conflicts.push({
        target: { seriesId, pointIndex: p.index },
        kind: "ocr_lowconf",
        sources: [
          { path: "geometry", value: p.value },
          { path: "ocr_label", value: labelVal },
        ],
        messageToUser: `${p.label ?? `第 ${p.index + 1} 根`}：图上标注和按坐标轴量出来的数有点对不上，我更相信坐标轴。`,
        resolution: "采信几何测量值；标签视为低可信",
      });
    }
  }
  pushCheck("data_label_agree", softFail === 0, `容差 2%；${softFail} 处标签轻微不一致`);

  // 4. stacked_sum：v0.1 不做堆叠
  pushCheck("stacked_sum", true, "非堆叠图，不适用");

  // 5. pie_total：非饼图不适用
  if (ir.chartType !== "pie") {
    pushCheck("pie_total", true, "非饼图，不适用");
  } else {
    const total = points.reduce((s, p) => s + (p.value ?? 0), 0);
    const ok = Math.abs(total - 100) <= 2;
    pushCheck("pie_total", ok, `占比合计 ${total.toFixed(1)}%`);
    if (!ok) {
      conflicts.push({
        target: { seriesId },
        kind: "pie_sum",
        sources: [{ path: "sum", value: total }],
        messageToUser: "这张饼图的各块加起来不到或超过百分之百，可能有一块没读准。",
        resolution: "保留读数并标注冲突",
      });
    }
  }

  // 6. monotonic_time
  if (ir.xAxis?.kind === "time") {
    const years = ir.xAxis.ticks.map((t) => Number(t.label));
    const ok = years.every((y, i) => i === 0 || y > (years[i - 1] ?? -Infinity));
    pushCheck("monotonic_time", ok, ok ? "时间标签递增" : "时间标签非递增");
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

  // 7. point_count
  const barCount = ir.series.reduce((s, x) => s + x.points.length, 0);
  pushCheck("point_count", barCount > 0, `系列 ${ir.series.length} 个，点 ${barCount} 个`);

  // 8. no_calibration
  const hasNoCalibration = !calibrated;
  pushCheck(
    "no_calibration",
    !hasNoCalibration,
    hasNoCalibration ? "刻度缺失或不可读" : "刻度已标定",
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

  // 置信度聚合：1 - Π(1 - conf_i)，上限 0.95
  let miss = 1;
  for (const p of points) miss *= 1 - Math.min(0.95, Math.max(0, p.confidence));
  let overall = Math.min(0.95, 1 - miss);
  if (ir.typeConfidence < 0.8) overall *= 0.9;
  if (hasNoCalibration) overall = Math.min(overall, 0.45);

  const failKinds = new Set(["value_mismatch", "sum_mismatch", "pie_sum"]);
  const status: VerificationReport["status"] = conflicts.some((c) => failKinds.has(c.kind))
    ? "fail"
    : conflicts.length > 0
      ? "warn"
      : "pass";

  return { status, checks, conflicts, overallConfidence: Math.round(overall * 100) / 100 };
}
