import type { VerificationReport } from "@chartear/ir";

/** 核验摘要文本（供界面与后续导出共用）。 */
export function summarizeVerification(report: VerificationReport): string {
  if (report.status === "pass") return "各点读数一致，没有发现冲突。";
  return `这张图有 ${report.conflicts.length} 处不确定，建议听核验详情。`;
}
