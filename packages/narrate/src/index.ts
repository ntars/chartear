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

/** 计数单位：柱 → 根柱；折线 → 个点；饼图 → 块。 */
function countUnit(ir: ChartIR): string {
  if (ir.chartType === "pie") return "块";
  if (ir.chartType === "line") return "个点";
  return "根柱";
}

function valueSuffix(ir: ChartIR): string {
  return ir.chartType === "pie" ? "%" : unitOf(ir);
}

function labelOf(ir: ChartIR, p: PointIR): string {
  if (p.label) return p.label;
  if (ir.chartType === "pie") return `第 ${p.index + 1} 块`;
  if (ir.chartType === "line") return `第 ${p.index + 1} 个点`;
  return `第 ${p.index + 1} 根`;
}

/** 探索/点播报用的完整定位：柱「第 2 根，2021」、折线「第 2 个点，2016」、饼「第 1 块，研发」。 */
function locate(ir: ChartIR, p: PointIR): string {
  if (p.label) {
    if (ir.chartType === "pie") return `第 ${p.index + 1} 块，${p.label}`;
    if (ir.chartType === "line") return `第 ${p.index + 1} 个点，${p.label}`;
    return `第 ${p.index + 1} 根，${p.label}`;
  }
  return labelOf(ir, p);
}

function valueText(ir: ChartIR, p: PointIR): string {
  if (p.value === null) return "数值没读出来";
  return `${fmt(p.value)}${valueSuffix(ir)}`;
}

function confidenceWord(c: number): string {
  if (c >= 0.85) return "很有把握";
  if (c >= 0.6) return "大致可靠";
  if (c >= 0.45) return "把握不大";
  return "只作参考，建议换一张更清晰的图";
}

function sourceWord(ir: ChartIR, p: PointIR): string {
  const flags = p.flags ?? [];
  if (flags.includes("no_calibration")) return "刻度没读全，按图上标注读出";
  if (p.source === "vlm") return "按模型估计的，只能作参考";
  if (flags.includes("ocr_missing") && p.source === "geometry") {
    return ir.chartType === "pie" ? "按扇形角度量出来的，没读到图上标注" : "按坐标轴量出来的";
  }
  switch (p.source) {
    case "fused":
      if (ir.chartType === "pie") return "按扇形角度量出，和图上文字一致";
      return ir.chartType === "line"
        ? "按折线位置量出，和图上文字一致"
        : "按坐标轴量出，和图上文字一致";
    case "geometry":
      if (ir.chartType === "pie") return "按扇形角度量出来的";
      return ir.chartType === "line" ? "按折线位置量出来的" : "按坐标轴量出来的";
    case "ocr":
      return "按图上标注读出来的";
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

function extremes(points: PointIR[]): { max: PointIR; min: PointIR } {
  let max = points[0]!;
  let min = points[0]!;
  for (const p of points) {
    if ((p.value as number) > (max.value as number)) max = p;
    if ((p.value as number) < (min.value as number)) min = p;
  }
  return { max, min };
}

/** 手册 §10.2 / §10.6：首句播报（概览），适配柱/折线/饼图。 */
export function overview(ir: ChartIR): string {
  const points = pointsOf(ir);
  if (points.length === 0) return "这张图里没读出数据，建议换一张更清晰的图。";
  const countedPoints = counted(ir);
  const multi = ir.series.length > 1;
  const head = ir.title?.text
    ? `《${ir.title.text}》是一张${TYPE_NAME[ir.chartType]}，`
    : `这是一张${TYPE_NAME[ir.chartType]}，`;
  const countPart = multi
    ? `共 ${ir.series.length} 条折线，每条 ${points.length} 个点。`
    : `共 ${points.length} ${countUnit(ir)}。`;
  if (countedPoints.length === 0) {
    return `${head}${countPart}我没能读出具体数值，可以滑动感受位置，或换一张更清晰的图。`;
  }
  // 多系列：最高/最低在全部折线里找，标注「第 N 条线」以免指向不明
  let maxText: string;
  let minText: string;
  if (multi) {
    const all: { p: PointIR; s: number }[] = [];
    ir.series.forEach((s, si) => {
      for (const p of s.points) if (p.value !== null) all.push({ p, s: si });
    });
    if (all.length === 0) {
      return `${head}${countPart}我没能读出具体数值，可以滑动感受位置，或换一张更清晰的图。`;
    }
    let hi = all[0]!;
    let lo = all[0]!;
    for (const item of all) {
      if ((item.p.value as number) > (hi.p.value as number)) hi = item;
      if ((item.p.value as number) < (lo.p.value as number)) lo = item;
    }
    maxText = `全部折线里最高是第 ${hi.s + 1} 条线的${labelOf(ir, hi.p)}，${valueText(ir, hi.p)}`;
    minText = `最低是第 ${lo.s + 1} 条线的${labelOf(ir, lo.p)}，${valueText(ir, lo.p)}`;
  } else {
    const { max, min } = extremes(countedPoints);
    maxText = `最高是 ${labelOf(ir, max)}，${valueText(ir, max)}`;
    minText = `最低是 ${labelOf(ir, min)}，${valueText(ir, min)}`;
  }
  let trend = "";
  const first = countedPoints[0]!;
  const last = countedPoints[countedPoints.length - 1]!;
  if (
    ir.chartType !== "pie" &&
    countedPoints.length >= 2 &&
    first.value !== null &&
    last.value !== null &&
    first.value !== last.value
  ) {
    const dir = last.value > first.value ? "升" : "降";
    trend = `${multi ? "第 1 条线" : ""}整体从 ${labelOf(ir, first)} 的 ${valueText(ir, first)} ${dir}到 ${labelOf(ir, last)} 的 ${valueText(ir, last)}。`;
  }
  const conf = confidenceWord(ir.verification.overallConfidence);
  const unc =
    ir.verification.conflicts.length > 0
      ? `这张图有 ${ir.verification.conflicts.length} 处不确定，可以在核验里听详情。`
      : "";
  const extra = ir.chartType === "pie" && countedPoints.length > 0 ? "" : "";
  return `${head}${countPart}${maxText}；${minText}。${trend}${extra}${conf}。${unc}`;
}

/** 手册 §10.4：某一点的详情播报（标签、值、单位、置信度、来源）。 */
export function point(ir: ChartIR, seriesIndex: number, pointIndex: number): string {
  const p = ir.series[seriesIndex]?.points[pointIndex];
  if (!p) return "这里没有数据。";
  const where = locate(ir, p);
  const val = p.value === null ? "数值没读出来" : valueText(ir, p);
  return `${where}：${val}。${confidenceWord(p.confidence)}，${sourceWord(ir, p)}。`;
}

function extractYears(question: string): string[] {
  return question.match(/(?:19|20)\d{2}/g) ?? [];
}

/** 问题里提到的类目/年份标签（按出现顺序）。 */
function mentionedPoints(ir: ChartIR, q: string): PointIR[] {
  const found: { index: number; position: number }[] = [];
  for (const p of pointsOf(ir)) {
    const label = p.label;
    if (!label) continue;
    let match: RegExpExecArray | null = null;
    if (/^\d+$/.test(label)) {
      const re = new RegExp(`(^|\\D)${label}(\\D|$)`);
      const m = re.exec(q);
      if (m) match = m;
    } else {
      const pos = q.indexOf(label);
      if (pos >= 0) match = [label] as unknown as RegExpExecArray;
      if (pos < 0) {
        // 单字母类别（A/B/C）按大写匹配
        if (/^[A-Za-z]$/.test(label)) {
          const upper = q.toUpperCase();
          const upos = upper.indexOf(label.toUpperCase());
          if (upos >= 0) {
            found.push({ index: p.index, position: upos });
            continue;
          }
        }
      }
    }
    if (match) found.push({ index: p.index, position: match.index });
  }
  return found
    .sort((a, b) => a.position - b.position)
    .map((item) => pointsOf(ir)[item.index]!)
    .filter(
      (p, i, arr): p is PointIR => Boolean(p) && arr.findIndex((x) => x.index === p.index) === i,
    );
}

/** 多系列图（多条折线）：主问答按第 1 条线作答，开头点明共有几条线，避免听者误以为是全部。 */
export function answer(ir: ChartIR, question: string): Answer {
  const res = answerCore(ir, question);
  if (ir.series.length > 1) {
    return {
      text: `图里有 ${ir.series.length} 条线，以下按第 1 条线回答：${res.text}`,
      cites: res.cites,
    };
  }
  return res;
}

/** 手册 §10.5：规则问答（Tier 0，10 类意图；答不了不编）。 */
function answerCore(ir: ChartIR, question: string): Answer {
  const q = question.trim();
  const all = pointsOf(ir);
  const pts = counted(ir);
  if (all.length === 0) return { text: "这张图里没有读出数据。", cites: [] };
  const type = ir.chartType;
  const suffix = valueSuffix(ir);
  const diffUnit = type === "pie" ? " 个百分点" : unitOf(ir);

  const confNote = (p: PointIR): string =>
    p.confidence < 0.6 ? `（这处读数${confidenceWord(p.confidence)}）` : "";
  const cited = (list: PointIR[]): number[] => list.map((p) => p.index);

  // 10. 不确定
  if (/不确定|把握|为什么|可信|冲突|矛盾/.test(q)) {
    if (ir.verification.conflicts.length === 0) {
      return { text: "各点读数一致，没有发现冲突。", cites: [] };
    }
    const lines = ir.verification.conflicts.map((c) => c.messageToUser);
    return { text: `${lines.join(" ")}共 ${lines.length} 处。`, cites: [] };
  }

  // 9. 点数 / 类目
  if (/几根|几个|几块|几项|多少根|多少块|一共几|哪几年|哪些年|哪些类|都有什么|有哪些/.test(q)) {
    const labels = all.map((p) => p.label).filter((x): x is string => Boolean(x));
    const names = labels.length ? `，从左到右是 ${labels.join("、")}` : "";
    return { text: `一共 ${all.length} ${countUnit(ir)}${names}。`, cites: cited(all) };
  }

  // 6. 求和 / 均值
  if (/总和|合计|求和|一共多少|总共|平均|均值/.test(q)) {
    if (pts.length === 0) return { text: "这张图里没有可相加的数值。", cites: [] };
    if (type === "pie") {
      const sum = pts.reduce((s, p) => s + (p.value as number), 0);
      const mean = sum / pts.length;
      return {
        text: `饼图各块占比合计 ${fmt(sum)}%，平均每块 ${fmt(mean)}%。`,
        cites: cited(pts),
      };
    }
    const sum = pts.reduce((s, p) => s + (p.value as number), 0);
    const mean = sum / pts.length;
    return {
      text: `一共是 ${fmt(sum)}${suffix}，平均 ${fmt(mean)}${suffix}。`,
      cites: cited(pts),
    };
  }

  // 5. 极值差（最高比最低多多少）
  if (
    /(最高|最大).*(最低|最小)|(最低|最小).*(最高|最大)|差多少|差距/.test(q) &&
    /最高|最大|最低|最小/.test(q)
  ) {
    if (pts.length === 0) return { text: "这张图里没有可比较的数值。", cites: [] };
    const { max, min } = extremes(pts);
    const diff = (max.value as number) - (min.value as number);
    return {
      text: `最高比最低多 ${fmt(diff)}${diffUnit}。最高的 ${labelOf(ir, max)} 是 ${valueText(ir, max)}，最低的 ${labelOf(ir, min)} 是 ${valueText(ir, min)}。`,
      cites: [max.index, min.index],
    };
  }

  // 1. 极值
  if (/最高|最大|峰值|最多/.test(q)) {
    if (pts.length === 0) return { text: "这张图里没有可比较的数值。", cites: [] };
    const { max } = extremes(pts);
    return {
      text: `最高是 ${labelOf(ir, max)}，${valueText(ir, max)}。${confNote(max)}`,
      cites: [max.index],
    };
  }
  if (/最低|最小|最少|谷底/.test(q)) {
    if (pts.length === 0) return { text: "这张图里没有可比较的数值。", cites: [] };
    const { min } = extremes(pts);
    return {
      text: `最低是 ${labelOf(ir, min)}，${valueText(ir, min)}。${confNote(min)}`,
      cites: [min.index],
    };
  }

  const mentioned = mentionedPoints(ir, q).filter((p) => p.value !== null);

  // 3. 两点差值 / 增减（A 比 B 多多少；A 到 B 涨了多少）
  const isCompare = /比|对比/.test(q) && mentioned.length >= 2;
  const isChange =
    /涨了|跌了|多多少|少多少|增加|减少|差多少|变化|变了|到/.test(q) &&
    (mentioned.length >= 2 || extractYears(q).length >= 2);
  if (isCompare || isChange) {
    let a: PointIR | undefined;
    let b: PointIR | undefined;
    if (mentioned.length >= 2) {
      a = mentioned[0];
      b = mentioned[1];
    } else {
      const years = extractYears(q);
      a = all.find((p) => p.label === years[0]);
      b = all.find((p) => p.label === years[1]);
    }
    if (a && b && a.value !== null && b.value !== null) {
      if (isCompare) {
        const diff = a.value - b.value;
        return {
          text: `${labelOf(ir, a)} 比 ${labelOf(ir, b)}${diff >= 0 ? "多" : "少"} ${fmt(Math.abs(diff))}${diffUnit}；${labelOf(ir, a)} 是 ${valueText(ir, a)}，${labelOf(ir, b)} 是 ${valueText(ir, b)}。`,
          cites: [a.index, b.index],
        };
      }
      const diff = b.value - a.value;
      const dir = diff >= 0 ? "涨" : "跌";
      const pct =
        type !== "pie" && a.value !== 0 ? `，约 ${fmt(Math.abs(diff / a.value) * 100)}%` : "";
      return {
        text: `${labelOf(ir, a)} 到 ${labelOf(ir, b)} ${dir}了 ${fmt(Math.abs(diff))}${diffUnit}${pct}；${labelOf(ir, a)} 是 ${valueText(ir, a)}，${labelOf(ir, b)} 是 ${valueText(ir, b)}。`,
        cites: [a.index, b.index],
      };
    }
  }

  // 4. 趋势
  if (/趋势|整体|总体|走向/.test(q)) {
    if (pts.length < 2) return { text: "这张图里点数太少，看不出趋势。", cites: [] };
    if (type === "pie") {
      const { max, min } = extremes(pts);
      return {
        text: `饼图没有时间趋势；占比最大的是 ${labelOf(ir, max)}，${valueText(ir, max)}，最小的是 ${labelOf(ir, min)}，${valueText(ir, min)}。`,
        cites: [max.index, min.index],
      };
    }
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    const diff = (last.value as number) - (first.value as number);
    const dir = diff > 0 ? "上升" : diff < 0 ? "下降" : "持平";
    return {
      text: `整体${dir}：从 ${labelOf(ir, first)} 的 ${valueText(ir, first)} 到 ${labelOf(ir, last)} 的 ${valueText(ir, last)}。`,
      cites: [first.index, last.index],
    };
  }

  // 8. 排名
  if (/第几|排名|排第|排序/.test(q)) {
    const target =
      mentioned[0] ??
      (extractYears(q).length ? all.find((p) => p.label === extractYears(q)[0]) : undefined);
    const ranked = [...pts].sort((a, b) => (b.value as number) - (a.value as number));
    if (target && target.value !== null) {
      const rank = ranked.findIndex((p) => p.index === target.index) + 1;
      if (rank > 0) {
        return {
          text: `${labelOf(ir, target)} 排第 ${rank} 高，${valueText(ir, target)}。`,
          cites: [target.index],
        };
      }
    }
    if (ranked.length > 0) {
      const listing = ranked.map((p) => `${labelOf(ir, p)} ${valueText(ir, p)}`).join("、");
      return { text: `从高到低是：${listing}。`, cites: cited(ranked) };
    }
  }

  // 7. 占比
  if (/占比|占多少|占多|占了|比例|百分之/.test(q)) {
    const target =
      mentioned[0] ??
      (extractYears(q).length ? all.find((p) => p.label === extractYears(q)[0]) : undefined);
    if (target && target.value !== null) {
      if (type === "pie") {
        return {
          text: `${labelOf(ir, target)} 占 ${valueText(ir, target)}。${confNote(target)}`,
          cites: [target.index],
        };
      }
      const sum = pts.reduce((s, p) => s + (p.value as number), 0);
      if (sum !== 0) {
        return {
          text: `${labelOf(ir, target)} 占总和的 ${fmt(((target.value as number) / sum) * 100)}%，本身是 ${valueText(ir, target)}。`,
          cites: [target.index],
        };
      }
    }
  }

  // 2. 单点：按标签、年份或「第 N 根/个/块」
  const ordinal = /第\s*(\d+)\s*[根个块项点]/.exec(q);
  if (ordinal) {
    const index = Number(ordinal[1]) - 1;
    const target = all[index];
    if (target) {
      return {
        text: `${labelOf(ir, target)} 是 ${valueText(ir, target)}。${confNote(target)}`,
        cites: [target.index],
      };
    }
  }
  const years = extractYears(q);
  if (years.length >= 1) {
    const target = all.find((p) => p.label === years[0]);
    if (target) {
      return {
        text: `${years[0]} 是 ${valueText(ir, target)}。${confNote(target)}`,
        cites: [target.index],
      };
    }
  }
  if (mentioned[0]) {
    const target = mentioned[0];
    return {
      text: `${labelOf(ir, target)} 是 ${valueText(ir, target)}。${confNote(target)}`,
      cites: [target.index],
    };
  }

  return { text: "这张图里没有这个信息。", cites: [] };
}

/** 根据图表内容生成预设问句（按图型给出能答得上的问题）。 */
export function presetQuestions(ir: ChartIR): string[] {
  const points = pointsOf(ir);
  if (points.length === 0) return ["哪些不确定"];
  const { max, min } =
    counted(ir).length > 0 ? extremes(counted(ir)) : { max: points[0]!, min: points[0]! };
  const maxLabel = labelOf(ir, max);
  const minLabel = labelOf(ir, min);
  const firstLabel = points[0]?.label;
  const lastLabel = points[points.length - 1]?.label;
  const countAsk =
    ir.chartType === "pie" ? "一共几块" : ir.chartType === "line" ? "一共几个点" : "一共几根";
  const list: string[] = [`最高是哪里`, `最低是哪里`, countAsk, "总和是多少", "排名"];
  if (firstLabel && lastLabel && firstLabel !== lastLabel && ir.chartType !== "pie") {
    list.push(`${firstLabel} 到 ${lastLabel} 涨了多少`);
  }
  if (maxLabel && maxLabel !== labelOf(ir, min)) {
    list.push(`${maxLabel} 占多少`);
  }
  if (minLabel) list.push(`${minLabel} 是多少`);
  list.push("哪些不确定");
  return Array.from(new Set(list)).slice(0, 8);
}
