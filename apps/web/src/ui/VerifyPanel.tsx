import type { ChartIR, VerificationReport } from "@chartear/ir";
import { conflictChips, summarizeVerification } from "../verify";

interface VerifyPanelProps {
  ir: ChartIR;
  onSpeak: (text: string) => void;
  /** 带点位索引的冲突：跳到探索画布定位并钉住该点（手册 §14.3 联动）。 */
  onLocatePoint?: (pointIndex: number) => void;
  onExportJson: () => void;
  onExportHtml: () => void;
}

function pointLabel(ir: ChartIR, index: number): string {
  const p = ir.series[0]?.points[index];
  if (p?.label) return p.label;
  if (ir.chartType === "pie") return `第 ${index + 1} 块`;
  if (ir.chartType === "line") return `第 ${index + 1} 个点`;
  return `第 ${index + 1} 根`;
}

const SOURCE_LABEL: Record<string, string> = {
  fused: "几何+文字一致",
  geometry: "几何测量",
  ocr: "图上标注",
  vlm: "模型估计",
};

const FLAG_LABEL: Record<string, string> = {
  no_calibration: "刻度缺失",
  label_mismatch: "标注冲突",
  label_soft: "标注轻微不一致",
  ocr_missing: "图上无标注",
  vlm_only: "仅模型估计",
};

const KIND_LABEL: Record<string, string> = {
  value_mismatch: "数值与标注不一致",
  tick_irregular: "刻度/时间轴不规则",
  sum_mismatch: "堆叠总和不符",
  pie_sum: "饼图占比合计不符",
  ocr_lowconf: "图上标签轻微不一致",
  no_calibration: "刻度缺失",
  vlm_only: "仅模型估计",
  dual_axis: "双轴图（只按左轴读）",
  stacked_chart: "堆叠柱（只读底段）",
};

function confWord(c: number): string {
  if (c >= 0.85) return "很有把握";
  if (c >= 0.6) return "大致可靠";
  if (c >= 0.45) return "把握不大";
  return "只作参考，建议换图";
}

function statusLabel(status: VerificationReport["status"]): string {
  return status === "pass" ? "通过" : status === "warn" ? "有不确定" : "有冲突";
}

export function VerifyPanel({
  ir,
  onSpeak,
  onLocatePoint,
  onExportJson,
  onExportHtml,
}: VerifyPanelProps) {
  const report = ir.verification;
  const points = ir.series[0]?.points ?? [];
  const countWord = ir.chartType === "pie" ? "块" : ir.chartType === "line" ? "个点" : "根";

  return (
    <section id="verify-panel" class="panel" role="tabpanel" aria-labelledby="mode-verify">
      <h2 id="verify-title">
        自我核验
        <span class={`badge ${report.status}`}>{statusLabel(report.status)}</span>
      </h2>
      <p class="confidence">
        整体置信度 <strong>{Math.round(report.overallConfidence * 100)}%</strong>
        <span class="muted">（{confWord(report.overallConfidence)}）</span>
      </p>
      <p class="hint" role="status" aria-live="polite">
        {summarizeVerification(report)}
      </p>
      {report.conflicts.length > 0 && (
        <ul class="conflict-list">
          {report.conflicts.map((c, i) => (
            <li key={i}>
              <button
                type="button"
                class="link-btn"
                onClick={() => onSpeak(c.messageToUser)}
                aria-label={`听这条不确定：${c.messageToUser}`}
              >
                {c.messageToUser}
              </button>
              <span class="muted">
                {KIND_LABEL[c.kind] ?? c.kind} · 处理：{c.resolution}
              </span>
              {c.sources.length > 0 && (
                <span
                  class="src-chips"
                  role="group"
                  aria-label={`证据：${conflictChips(c)
                    .map((ch) => `${ch.label} ${ch.value}${ch.adopted ? "（采信）" : ""}`)
                    .join("，")}`}
                >
                  {conflictChips(c).map((ch) => (
                    <span key={ch.path} class={`src-chip${ch.adopted ? " adopted" : ""}`}>
                      {ch.label} <strong>{ch.value}</strong>
                    </span>
                  ))}
                </span>
              )}
              {onLocatePoint &&
                typeof c.target.pointIndex === "number" &&
                c.target.pointIndex >= 0 &&
                c.target.pointIndex < points.length && (
                  <button
                    type="button"
                    class="link-btn locate-btn"
                    onClick={() => onLocatePoint(c.target.pointIndex as number)}
                    aria-label={`在图上定位并钉住${pointLabel(ir, c.target.pointIndex)}`}
                  >
                    在图上定位
                  </button>
                )}
            </li>
          ))}
        </ul>
      )}
      <div class="toolbar">
        <button type="button" class="action small" onClick={onExportJson}>
          导出 JSON
        </button>
        <button type="button" class="action small" onClick={onExportHtml}>
          导出 HTML 报告
        </button>
      </div>
      <details class="checks" open>
        <summary>核验规则明细（{report.checks.length} 条）</summary>
        <ul>
          {report.checks.map((c) => (
            <li key={c.id}>
              <span class={`dot ${c.passed ? "ok" : "warn"}`} aria-hidden="true" />
              {c.passed ? "通过" : "注意"} · {c.name}：{c.detail}
            </li>
          ))}
        </ul>
      </details>
      <h2 id="data-title">逐点数据</h2>
      <div class="table-wrap" role="region" aria-labelledby="data-title" tabIndex={0}>
        <table aria-labelledby="data-title">
          <thead>
            <tr>
              <th>#</th>
              <th>标签</th>
              <th>数值</th>
              <th>置信度</th>
              <th>来源</th>
              <th>标记</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.index}>
                <td>
                  {p.index + 1}{" "}
                  {ir.chartType === "pie" ? "块" : ir.chartType === "line" ? "点" : `根`}
                </td>
                <td>{p.label ?? "—"}</td>
                <td>{p.value === null ? "—" : `${p.value}${ir.chartType === "pie" ? "%" : ""}`}</td>
                <td>{Math.round(p.confidence * 100)}%</td>
                <td>{SOURCE_LABEL[p.source] ?? p.source}</td>
                <td>{p.flags?.map((f) => FLAG_LABEL[f] ?? f).join("、") ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="note">
        共 {points.length} {ir.chartType === "pie" ? "块" : countWord}；这是系统自检，不是事实认定。
      </p>
    </section>
  );
}
