import type { ChartIR, VerificationReport } from "@chartear/ir";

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

/**
 * 核验引擎（W2 实现）。
 * 现在仅为骨架：接入点已固定，规则与置信度待按手册 §14 实现。
 */
export function verify(_ir: ChartIR): VerificationReport {
  throw new Error("TODO(verify): 规则引擎尚未实现，见手册 §14");
}
