import type { Conflict, VerificationReport } from "@chartear/ir";

/** 核验摘要文本（供界面与后续导出共用）。 */
export function summarizeVerification(report: VerificationReport): string {
  if (report.status === "pass") return "各点读数一致，没有发现冲突。";
  return `这张图有 ${report.conflicts.length} 处不确定，建议听核验详情。`;
}

export interface ConflictChip {
  path: string;
  label: string;
  value: string;
  /** 系统最终采信的一路。 */
  adopted: boolean;
}

const SOURCE_PATH_LABEL: Record<string, string> = {
  geometry: "几何",
  ocr_label: "图上标注",
  vlm: "模型",
  sum: "合计",
  geometry_sum: "角度合计",
  segment_sum: "各段合计",
  yAxis: "纵轴刻度",
  unsupported: "图表类型",
  "series.points": "读到的点数",
  "xAxis.ticks": "横轴刻度数",
};

function chipValue(v: string | number | null): string {
  if (v === null) return "—";
  if (typeof v === "string") return v;
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
}

/** 按核验规则的 resolution 文案判定采信哪一路（与 verify 包的措辞一一对应）。 */
function adoptedPath(c: Conflict): string | null {
  if (c.kind === "value_mismatch" || c.kind === "ocr_lowconf" || c.kind === "sum_mismatch")
    return "geometry";
  if (c.kind === "vlm_only") return "vlm";
  if (c.kind === "no_calibration") return "ocr_label";
  if (c.kind === "label_missing") return "geometry_sum";
  return null;
}

/**
 * 手册 §14.3「三路芯片」：把一条冲突的证据按 几何 / 图上标注 / 模型 拆成芯片，
 * 标出系统最终采信的一路（有哪路显示哪路，不凭空补第三路）。
 */
export function conflictChips(c: Conflict): ConflictChip[] {
  const adopted = adoptedPath(c);
  return c.sources.map((s) => ({
    path: s.path,
    label: SOURCE_PATH_LABEL[s.path] ?? s.path,
    value: chipValue(s.value),
    adopted: s.path === adopted,
  }));
}
