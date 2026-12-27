import { CHART_IR_VERSION, type ChartIR, type VerificationReport } from "@chartear/ir";
import { overview } from "@chartear/narrate";
import { summarizeVerification } from "../verify";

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
};

const STATUS_LABEL: Record<VerificationReport["status"], string> = {
  pass: "通过",
  warn: "有不确定",
  fail: "有冲突",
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

/** 骨架导出：Chart-IR 原始 JSON（完整结构，供复现与调试）。 */
export function exportJson(ir: ChartIR): string {
  return `${JSON.stringify(ir, null, 2)}\n`;
}

/**
 * 骨架导出：单文件无障碍 HTML 报告（概览 + 核验 + 逐点表 + 规则明细）。
 * 只做最小可用版式；正式版式在 W3 导出定稿时再打磨。
 */
export function exportHtml(ir: ChartIR): string {
  const report = ir.verification;
  const points = ir.series[0]?.points ?? [];
  const title = ir.title?.text ?? "未命名图表";
  const generatedAt = new Date().toISOString();

  const conflictsHtml =
    report.conflicts.length > 0
      ? `<ul>${report.conflicts
          .map(
            (conflict) =>
              `<li><strong>${escapeHtml(conflict.messageToUser)}</strong> <span class="muted">处理：${escapeHtml(conflict.resolution)}</span></li>`,
          )
          .join("")}</ul>`
      : `<p class="muted">没有发现冲突。</p>`;

  const rowsHtml = points
    .map((point) => {
      const value = point.value === null ? "—" : String(point.value);
      const flags = flagText(point.flags);
      return `<tr>
        <td>${point.index + 1}</td>
        <td>${escapeHtml(point.label ?? "—")}</td>
        <td>${escapeHtml(value)}</td>
        <td>${Math.round(point.confidence * 100)}%</td>
        <td>${escapeHtml(SOURCE_LABEL[point.source] ?? point.source)}</td>
        <td>${escapeHtml(flags)}</td>
      </tr>`;
    })
    .join("");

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
body{font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;max-width:760px;margin:0 auto;padding:24px 16px;line-height:1.6;color:#111827;background:#fff}
h1{font-size:1.5rem}h2{font-size:1.15rem;margin-top:24px}
table{width:100%;border-collapse:collapse;font-size:.92rem}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #d1d5db;white-space:nowrap}
.muted{color:#4b5563;font-size:.9em}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px}
.dot.ok{background:#16a34a}.dot.warn{background:#d97706}
footer{margin-top:32px;padding-top:12px;border-top:1px solid #d1d5db;color:#4b5563;font-size:.85rem}
</style>
</head>
<body>
<main>
<h1>听图 ChartEar 核验报告</h1>
<p>${escapeHtml(overview(ir))}</p>
<p class="muted">${escapeHtml(summarizeVerification(report))}</p>
<h2>自我核验：${STATUS_LABEL[report.status]}（整体置信度 ${Math.round(report.overallConfidence * 100)}%）</h2>
${conflictsHtml}
<h2>逐点数据</h2>
<table>
<thead><tr><th>#</th><th>标签</th><th>数值</th><th>置信度</th><th>来源</th><th>标记</th></tr></thead>
<tbody>${rowsHtml}</tbody>
</table>
<h2>核验规则明细（${report.checks.length} 条）</h2>
<ul>${checksHtml}</ul>
<footer>
<p>这是系统自检，不是事实认定。所有识别在浏览器本地完成；图片与文本未上传。</p>
<p>Chart-IR v${CHART_IR_VERSION} · 导出时间 ${generatedAt} · 听图 ChartEar（骨架导出）</p>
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
