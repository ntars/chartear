import type { ChartIR, PointIR } from "@chartear/ir";

export interface Answer {
  text: string;
  /** 被引用的点 index（用于「带来源的回答」）。 */
  cites: number[];
}

const TYPE_NAME: Record<ChartIR["chartType"], string> = {
  bar: "柱状图",
  line: "折线图",
  pie: "饼图",
  unknown: "图表",
};

function fmt(n: number): string {
  if (Number.isInteger(n)) return `${n}`;
  return `${Math.round(n * 100) / 100}`;
}

function unitOf(ir: ChartIR): string {
  return ir.yAxis?.unit?.text ?? "";
}

function labelOf(p: PointIR, index: number): string {
  return p.label ?? `第 ${index + 1} 根`;
}

function valueText(ir: ChartIR, p: PointIR): string {
  if (p.value === null) return "数值没读出来";
  return `${fmt(p.value)}${unitOf(ir)}`;
}

function confidenceWord(c: number): string {
  if (c >= 0.85) return "很有把握";
  if (c >= 0.6) return "大致可靠";
  if (c >= 0.45) return "把握不大";
  return "只作参考，建议换一张更清晰的图";
}

function sourceWord(p: PointIR): string {
  const flags = p.flags ?? [];
  if (flags.includes("no_calibration")) return "刻度没读全，按图上标注读出";
  switch (p.source) {
    case "fused":
      return "按坐标轴量出，和图上文字一致";
    case "geometry":
      return "按坐标轴量出来的";
    case "ocr":
      return "按图上标注读出来的";
    case "vlm":
      return "按模型估计的";
    default:
      return "按图上信息读出";
  }
}

function pointsOf(ir: ChartIR): PointIR[] {
  return ir.series[0]?.points ?? [];
}

function counted(ir: ChartIR): PointIR[] {
  return pointsOf(ir).filter((p) => p.value !== null);
}

/** 手册 §10.2：首句播报（概览）。柱状图模板。 */
export function overview(ir: ChartIR): string {
  const points = pointsOf(ir);
  if (points.length === 0) return "这张图里没读出数据，建议换一张更清晰的图。";
  const countedPoints = counted(ir);
  const head = ir.title?.text
    ? `《${ir.title.text}》是一张${TYPE_NAME[ir.chartType]}，`
    : `这是一张${TYPE_NAME[ir.chartType]}，`;
  const countPart = `共 ${points.length} 根柱。`;
  if (countedPoints.length === 0) {
    return `${head}${countPart}我没能读出具体数值，可以滑动感受位置，或换一张更清晰的图。`;
  }
  let max = countedPoints[0]!;
  let min = countedPoints[0]!;
  for (const p of countedPoints) {
    if ((p.value as number) > (max.value as number)) max = p;
    if ((p.value as number) < (min.value as number)) min = p;
  }
  const maxText = `最高是 ${labelOf(max, max.index)}，${valueText(ir, max)}`;
  const minText = `最低是 ${labelOf(min, min.index)}，${valueText(ir, min)}`;
  const first = countedPoints[0]!;
  const last = countedPoints[countedPoints.length - 1]!;
  let trend = "";
  if (
    countedPoints.length >= 2 &&
    first.value !== null &&
    last.value !== null &&
    first.value !== last.value
  ) {
    const dir = last.value > first.value ? "升" : "降";
    trend = `整体从 ${labelOf(first, first.index)} 的 ${valueText(ir, first)} ${dir}到 ${labelOf(last, last.index)} 的 ${valueText(ir, last)}。`;
  }
  const conf = confidenceWord(ir.verification.overallConfidence);
  const unc =
    ir.verification.conflicts.length > 0
      ? `这张图有 ${ir.verification.conflicts.length} 处不确定，可以在核验里听详情。`
      : "";
  return `${head}${countPart}${maxText}；${minText}。${trend}${conf}。${unc}`;
}

/** 手册 §10.4：某一点的详情播报（标签、值、单位、置信度、来源）。 */
export function point(ir: ChartIR, seriesIndex: number, pointIndex: number): string {
  const p = ir.series[seriesIndex]?.points[pointIndex];
  if (!p) return "这里没有数据。";
  const where = `第 ${pointIndex + 1} 根，${labelOf(p, pointIndex)}`;
  const val = p.value === null ? "数值没读出来" : valueText(ir, p);
  return `${where}：${val}。${confidenceWord(p.confidence)}，${sourceWord(p)}。`;
}

function findPointByLabel(points: PointIR[], token: string): PointIR | undefined {
  const t = token.trim();
  if (!t) return undefined;
  return points.find((p) => p.label === t) ?? points.find((p) => (p.label ?? "").includes(t));
}

function extractYears(question: string): string[] {
  return question.match(/(?:19|20)\d{2}/g) ?? [];
}

/** 手册 §10.5：规则问答（Tier 0，覆盖常见意图；答不了不编）。 */
export function answer(ir: ChartIR, question: string): Answer {
  const q = question.trim();
  const all = pointsOf(ir);
  const pts = counted(ir);
  if (all.length === 0) return { text: "这张图里没有读出数据。", cites: [] };

  const confNote = (p: PointIR): string =>
    p.confidence < 0.6 ? `（这处读数${confidenceWord(p.confidence)}）` : "";

  // 10. 不确定
  if (/不确定|把握|为什么|可信|冲突|矛盾/.test(q)) {
    if (ir.verification.conflicts.length === 0) {
      return { text: "各点读数一致，没有发现冲突。", cites: [] };
    }
    const lines = ir.verification.conflicts.map((c) => c.messageToUser);
    return { text: `${lines.join(" ")}共 ${lines.length} 处。`, cites: [] };
  }

  // 9. 点数 / 类目
  if (/几根|几个|多少根|一共几|哪几年|哪些年|哪些类|都有什么/.test(q)) {
    const labels = all.map((p) => p.label).filter((x): x is string => Boolean(x));
    const names = labels.length ? `，从左到右是 ${labels.join("、")}` : "";
    return { text: `一共 ${all.length} 根柱${names}。`, cites: all.map((p) => p.index) };
  }

  // 6. 求和 / 均值
  if (/总和|合计|求和|一共多少|总共|平均|均值/.test(q)) {
    if (pts.length === 0) return { text: "这张图里没有可相加的数值。", cites: [] };
    const sum = pts.reduce((s, p) => s + (p.value as number), 0);
    const mean = sum / pts.length;
    return {
      text: `一共是 ${fmt(sum)}${unitOf(ir)}，平均 ${fmt(mean)}${unitOf(ir)}。`,
      cites: pts.map((p) => p.index),
    };
  }

  // 10 的前置：极值差（最高比最低多多少）
  if (
    /(最高|最大).*(最低|最小)|(最低|最小).*(最高|最大)|差多少|差距/.test(q) &&
    /最高|最大|最低|最小/.test(q)
  ) {
    if (pts.length === 0) return { text: "这张图里没有可比较的数值。", cites: [] };
    let max = pts[0]!;
    let min = pts[0]!;
    for (const p of pts) {
      if ((p.value as number) > (max.value as number)) max = p;
      if ((p.value as number) < (min.value as number)) min = p;
    }
    const diff = (max.value as number) - (min.value as number);
    return {
      text: `最高比最低多 ${fmt(diff)}${unitOf(ir)}。最高的 ${labelOf(max, max.index)} 是 ${valueText(ir, max)}，最低的 ${labelOf(min, min.index)} 是 ${valueText(ir, min)}。`,
      cites: [max.index, min.index],
    };
  }

  // 1. 极值
  if (/最高|最大|峰值|最多/.test(q)) {
    if (pts.length === 0) return { text: "这张图里没有可比较的数值。", cites: [] };
    const max = pts.reduce((a, b) => ((b.value as number) > (a.value as number) ? b : a));
    return {
      text: `最高是 ${labelOf(max, max.index)}，${valueText(ir, max)}。${confNote(max)}`,
      cites: [max.index],
    };
  }
  if (/最低|最小|最少|谷底/.test(q)) {
    if (pts.length === 0) return { text: "这张图里没有可比较的数值。", cites: [] };
    const min = pts.reduce((a, b) => ((b.value as number) < (a.value as number) ? b : a));
    return {
      text: `最低是 ${labelOf(min, min.index)}，${valueText(ir, min)}。${confNote(min)}`,
      cites: [min.index],
    };
  }

  // 3. 两点差值 / 4. 趋势
  if (/涨了|跌了|多多少|少多少|增加|减少|差多少|变化|变了|到/.test(q) && /(19|20)\d{2}/.test(q)) {
    const years = extractYears(q);
    if (years.length >= 2) {
      const a = findPointByLabel(all, years[0]!);
      const b = findPointByLabel(all, years[1]!);
      if (a && b && a.value !== null && b.value !== null) {
        const diff = b.value - a.value;
        const dir = diff >= 0 ? "涨" : "跌";
        const pct = a.value !== 0 ? `，约 ${fmt(Math.abs(diff / a.value) * 100)}%` : "";
        return {
          text: `${years[0]} 到 ${years[1]} ${dir}了 ${fmt(Math.abs(diff))}${unitOf(ir)}${pct}；${years[0]} 是 ${valueText(ir, a)}，${years[1]} 是 ${valueText(ir, b)}。`,
          cites: [a.index, b.index],
        };
      }
    }
  }
  if (/趋势|整体|总体|走向/.test(q)) {
    if (pts.length < 2) return { text: "这张图里点数太少，看不出趋势。", cites: [] };
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    const diff = (last.value as number) - (first.value as number);
    const dir = diff > 0 ? "上升" : diff < 0 ? "下降" : "持平";
    return {
      text: `整体${dir}：从 ${labelOf(first, first.index)} 的 ${valueText(ir, first)} 到 ${labelOf(last, last.index)} 的 ${valueText(ir, last)}。`,
      cites: [first.index, last.index],
    };
  }

  // 8. 排名
  if (/第几|排名|排第|排序/.test(q)) {
    const years = extractYears(q);
    if (years.length >= 1 && pts.length > 0) {
      const target = findPointByLabel(all, years[0]!);
      if (target && target.value !== null) {
        const rank =
          [...pts]
            .sort((a, b) => (b.value as number) - (a.value as number))
            .findIndex((p) => p.index === target.index) + 1;
        return {
          text: `${years[0]} 排第 ${rank} 高，${valueText(ir, target)}。`,
          cites: [target.index],
        };
      }
    }
  }

  // 7. 占比
  if (/占比|占多少|占多|比例|百分之/.test(q)) {
    const years = extractYears(q);
    if (years.length >= 1 && pts.length > 0) {
      const target = findPointByLabel(all, years[0]!);
      const sum = pts.reduce((s, p) => s + (p.value as number), 0);
      if (target && target.value !== null && sum !== 0) {
        return {
          text: `${years[0]} 占 ${fmt((target.value / sum) * 100)}%，${valueText(ir, target)}。`,
          cites: [target.index],
        };
      }
    }
  }

  // 2. 单点
  const years = extractYears(q);
  if (years.length >= 1) {
    const target = findPointByLabel(all, years[0]!);
    if (target) {
      return {
        text: `${years[0]} 是 ${valueText(ir, target)}。${confNote(target)}`,
        cites: [target.index],
      };
    }
  }
  const byLabel = all.find((p) => p.label && q.includes(p.label));
  if (byLabel) {
    return {
      text: `${byLabel.label} 是 ${valueText(ir, byLabel)}。${confNote(byLabel)}`,
      cites: [byLabel.index],
    };
  }

  return { text: "这张图里没有这个信息。", cites: [] };
}
