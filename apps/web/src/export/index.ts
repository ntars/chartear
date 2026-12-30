import type { ChartIR, VerificationReport } from "@chartear/ir";
import { overview } from "@chartear/narrate";
import { summarizeVerification } from "../verify";

const CHART_TYPE_LABEL: Record<ChartIR["chartType"], string> = {
  bar: "柱状图",
  line: "折线图",
  pie: "饼图",
  unknown: "图表",
};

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

const STATUS_LABEL: Record<VerificationReport["status"], string> = {
  pass: "通过",
  warn: "有不确定",
  fail: "有冲突",
};

const CONFLICT_KIND_LABEL: Record<string, string> = {
  value_mismatch: "数值与标注不一致",
  tick_irregular: "刻度/时间轴不规则",
  sum_mismatch: "堆叠总和不符",
  pie_sum: "饼图占比合计不符",
  ocr_lowconf: "图上标签轻微不一致",
  no_calibration: "刻度缺失",
  vlm_only: "仅模型估计",
  dual_axis: "双轴图（只按左轴读）",
  stacked_chart: "堆叠柱（只读底段）",
  label_missing: "图上标注缺失",
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function flagText(flags: string[] | undefined): string {
  if (!flags || flags.length === 0) return "—";
  return flags.map((flag) => FLAG_LABEL[flag] ?? flag).join("、");
}

function pointLabel(ir: ChartIR, seriesIndex: number, pointIndex: number): string {
  const point = ir.series[seriesIndex]?.points[pointIndex];
  const index = pointIndex + 1;
  if (point?.label) return `${index}. ${point.label}`;
  if (ir.chartType === "pie") return `第 ${index} 块`;
  if (ir.chartType === "line") return `第 ${index} 个点`;
  return `第 ${index} 根`;
}

export interface ExportMeta {
  version?: string;
  generatedAt?: Date;
}

/** 导出 Chart-IR 原始 JSON（完整结构，供复现与调试）。 */
export function exportJson(ir: ChartIR): string {
  return `${JSON.stringify(ir, null, 2)}\n`;
}

/**
 * 单文件无障碍 HTML 报告（手册 §10.6）：
 * 标题、概览句、核验摘要与冲突、全部系列逐点表（值/来源/置信度/标记）、规则明细、版本与时间。
 * 样式可打印，也可被读屏直接读；所有动态文本均转义。
 */
export function exportHtml(ir: ChartIR, meta: ExportMeta = {}): string {
  const report = ir.verification;
  const title = ir.title?.text ?? "未命名图表";
  const generatedAt = (meta.generatedAt ?? new Date()).toISOString();
  const version = meta.version ?? "1.0.0";

  const conflictsHtml =
    report.conflicts.length > 0
      ? `<ul class="conflicts">${report.conflicts
          .map((conflict) => {
            const index = conflict.target.pointIndex;
            const target = index === undefined ? "全图" : pointLabel(ir, 0, index);
            return `<li><span class="tag">${escapeHtml(target)}</span> <span class="kind">${escapeHtml(CONFLICT_KIND_LABEL[conflict.kind] ?? conflict.kind)}</span><br /><strong>${escapeHtml(conflict.messageToUser)}</strong><br /><span class="muted">系统采信与处理：${escapeHtml(conflict.resolution)}</span></li>`;
          })
          .join("")}</ul>`
      : `<p class="muted">没有发现冲突。</p>`;

  const seriesHtml = ir.series
    .map((series, seriesIndex) => {
      const rows = series.points
        .map((point) => {
          const value = point.value === null ? "—" : String(point.value);
          const flags = flagText(point.flags);
          return `<tr>
        <td>${point.index + 1}</td>
        <td>${escapeHtml(point.label ?? "—")}</td>
        <td${point.value === null ? ' class="muted"' : ""}>${escapeHtml(value)}</td>
        <td>${Math.round(point.confidence * 100)}%</td>
        <td>${escapeHtml(SOURCE_LABEL[point.source] ?? point.source)}</td>
        <td>${escapeHtml(flags)}</td>
      </tr>`;
        })
        .join("");
      const caption =
        ir.series.length > 1
          ? `<caption>系列 ${seriesIndex + 1}${series.name ? `：${escapeHtml(series.name)}` : ""}</caption>`
          : "";
      return `<table>${caption}
<thead><tr><th>#</th><th>标签</th><th>数值</th><th>置信度</th><th>来源</th><th>标记</th></tr></thead>
<tbody>${rows}</tbody>
</table>`;
    })
    .join("\n");

  const checksHtml = report.checks
    .map(
      (check) =>
        `<li><span class="dot ${check.passed ? "ok" : "warn"}" aria-hidden="true"></span>${check.passed ? "通过" : "注意"} · ${escapeHtml(check.name)}：${escapeHtml(check.detail)}</li>`,
    )
    .join("");

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>听图 ChartEar 核验报告 - ${escapeHtml(title)}</title>
<style>
body{font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;max-width:780px;margin:0 auto;padding:24px 16px;line-height:1.65;color:#111827;background:#fff}
h1{font-size:1.5rem;margin:0 0 8px}h2{font-size:1.15rem;margin-top:28px}
.sub{color:#4b5563;margin:0 0 16px}
table{width:100%;border-collapse:collapse;font-size:.92rem;margin-top:8px}
caption{text-align:left;font-weight:600;padding:4px 0}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #d1d5db;white-space:nowrap}
.muted{color:#4b5563;font-size:.9em}
.conflicts{padding-left:18px}.conflicts li{margin-bottom:10px}
.tag{display:inline-block;background:#f3f4f6;border-radius:4px;padding:0 6px;font-size:.85em}
.kind{color:#b45309;font-size:.85em}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px}
.dot.ok{background:#16a34a}.dot.warn{background:#d97706}
footer{margin-top:32px;padding-top:12px;border-top:1px solid #d1d5db;color:#4b5563;font-size:.85rem}
@media print{body{padding:0}}
</style>
</head>
<body>
<main>
<h1>听图 ChartEar 核验报告</h1>
<p class="sub">图表类型：${CHART_TYPE_LABEL[ir.chartType]} · 标题：${escapeHtml(title)}</p>
<h2>概览</h2>
<p>${escapeHtml(overview(ir))}</p>
<p class="muted">${escapeHtml(summarizeVerification(report))}</p>
<h2>自我核验：${STATUS_LABEL[report.status]}（整体置信度 ${Math.round(report.overallConfidence * 100)}%）</h2>
${conflictsHtml}
<h2>逐点数据</h2>
${seriesHtml}
<h2>核验规则明细（${report.checks.length} 条）</h2>
<ul>${checksHtml}</ul>
<footer>
<p>这是系统自检，不是事实认定。所有识别在浏览器本地完成；图片与文本未上传。</p>
<p>Chart-IR v${escapeHtml(ir.version)} · 工具版本 v${escapeHtml(version)} · 导出时间 ${escapeHtml(generatedAt)}</p>
</footer>
</main>
</body>
</html>
`;
}

/** 浏览器下载文本文件（仅在用户点击时调用）。 */
export function downloadText(filename: string, content: string, mime: string): void {
  if (typeof document === "undefined") return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
