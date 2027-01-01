import type { ChartIR, PointIR, SeriesIR } from "@chartear/ir";

export interface Citation {
  /** 引用的系列序号（从 0 开始）。 */
  seriesIndex: number;
  /** 该系列内的点序号（从 0 开始）。 */
  pointIndex: number;
  /** 系列显示名（多系列时带「第 N 条线」或系列名）。 */
  series: string;
  /** 点标签（年份/类目；缺省时为第 N 根/个点）。 */
  label: string;
}

export interface Answer {
  text: string;
  /** 被引用的点 index（用于「带来源的回答」）。 */
  cites: number[];
  /** 引用点明细：多系列时带系列名，避免不同系列的同名点混淆。 */
  citations?: Citation[];
}

interface PointRef {
  seriesIndex: number;
  series: SeriesIR;
  point: PointIR;
}

interface ValuedRef {
  ref: PointRef;
  value: number;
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

function confidenceWord(c: number): string {
  if (c >= 0.85) return "很有把握";
  if (c >= 0.6) return "大致可靠";
  if (c >= 0.45) return "把握不大";
  return "只作参考，建议换一张更清晰的图";
}

function confidenceReminder(c: number): string {
  if (c >= 0.6) return "";
  if (c >= 0.45) return "把握不大";
  return "把握很低，只作参考";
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

function isMulti(ir: ChartIR): boolean {
  return ir.series.length > 1;
}

/** 系列显示名：优先用系列自带名称，同时保留「第 N 条线/组」定位。 */
export function seriesLabel(ir: ChartIR, seriesIndex: number): string {
  const ordinal =
    ir.chartType === "line" ? `第 ${seriesIndex + 1} 条线` : `第 ${seriesIndex + 1} 组`;
  const name = ir.series[seriesIndex]?.name?.trim();
  return name ? `${ordinal}（${name}）` : ordinal;
}

function seriesNoun(ir: ChartIR): string {
  if (ir.chartType === "line") return "条线";
  if (ir.chartType === "bar") return "组柱";
  if (ir.chartType === "pie") return "组饼图";
  return "组系列";
}

function seriesCountNoun(ir: ChartIR): string {
  if (ir.chartType === "line") return "条折线";
  if (ir.chartType === "bar") return "组柱";
  if (ir.chartType === "pie") return "组饼图";
  return "个系列";
}

function allRefs(ir: ChartIR): PointRef[] {
  const refs: PointRef[] = [];
  ir.series.forEach((series, seriesIndex) => {
    for (const point of series.points) refs.push({ seriesIndex, series, point });
  });
  return refs;
}

function seriesRefs(ir: ChartIR, seriesIndex: number): PointRef[] {
  const series = ir.series[seriesIndex];
  if (!series) return [];
  return series.points.map((point) => ({ seriesIndex, series, point }));
}

function refAt(ir: ChartIR, seriesIndex: number, pointIndex: number): PointRef | undefined {
  const series = ir.series[seriesIndex];
  const point = series?.points[pointIndex];
  if (!series || !point) return undefined;
  return { seriesIndex, series, point };
}

function qualifiedLabel(ir: ChartIR, ref: PointRef): string {
  const base = labelOf(ir, ref.point);
  return isMulti(ir) ? `${seriesLabel(ir, ref.seriesIndex)}的${base}` : base;
}

function chartNoCalibration(ir: ChartIR): boolean {
  if (ir.chartType === "pie") return false;
  if (ir.verification.conflicts.some((c) => c.kind === "no_calibration")) return true;
  if (ir.yAxis && ir.yAxis.calibrated === false) return true;
  return false;
}

function pointNoCalibration(ir: ChartIR, ref: PointRef): boolean {
  if (chartNoCalibration(ir)) return true;
  return ref.point.flags?.includes("no_calibration") ?? false;
}

function chartHasPieLabelMissing(ir: ChartIR): boolean {
  if (ir.chartType !== "pie") return false;
  if (ir.verification.conflicts.some((c) => c.kind === "label_missing")) return true;
  return ir.series.some((s) => s.points.some((p) => p.flags?.includes("ocr_missing")));
}

function piePointLabelMissing(ir: ChartIR, ref: PointRef): boolean {
  if (ir.chartType !== "pie") return false;
  const p = ref.point;
  if (p.flags?.includes("ocr_missing")) return true;
  if (p.valueText && /[%％]/.test(p.valueText)) return false;
  const conflict = ir.verification.conflicts.find((c) => {
    if (c.kind !== "label_missing") return false;
    if (c.target.pointIndex === undefined) return true;
    if (c.target.pointIndex !== p.index) return false;
    return c.target.seriesId === undefined || c.target.seriesId === ref.series.id;
  });
  return Boolean(conflict);
}

function hasVlmPoint(ir: ChartIR, ref: PointRef): boolean {
  return ref.point.source === "vlm" || (ref.point.flags?.includes("vlm_only") ?? false);
}

/**
 * 该点能不能读出一个具体数值：
 * - value === null：缺值，读不出；
 * - 未标定（no_calibration）时几何/模型给的数只是猜测，只有图上标注（source === "ocr"）可读；
 */
function readValue(ir: ChartIR, ref: PointRef): number | null {
  const p = ref.point;
  if (p.value === null || !Number.isFinite(p.value)) return null;
  if (pointNoCalibration(ir, ref) && p.source !== "ocr") return null;
  return p.value;
}

function displayValue(ir: ChartIR, ref: PointRef): string {
  const value = readValue(ir, ref);
  if (value === null) return "这个点没读出数";
  return `${fmt(value)}${valueSuffix(ir)}`;
}

function valuedRefs(ir: ChartIR, refs: PointRef[]): ValuedRef[] {
  const out: ValuedRef[] = [];
  for (const ref of refs) {
    const value = readValue(ir, ref);
    if (value !== null) out.push({ ref, value });
  }
  return out;
}

function extremesOf(vals: ValuedRef[]): { max: ValuedRef; min: ValuedRef } {
  let max = vals[0]!;
  let min = vals[0]!;
  for (const item of vals) {
    if (item.value > max.value) max = item;
    if (item.value < min.value) min = item;
  }
  return { max, min };
}

function pointConflicts(ir: ChartIR, ref: PointRef): ChartIR["verification"]["conflicts"] {
  return ir.verification.conflicts.filter((c) => {
    if (c.target.pointIndex !== ref.point.index) return false;
    if (c.target.seriesId !== undefined && ir.series.length > 1) {
      const si = ir.series.findIndex((s) => s.id === c.target.seriesId);
      if (si >= 0 && si !== ref.seriesIndex) return false;
    }
    return true;
  });
}

function conflictRef(
  ir: ChartIR,
  conflict: ChartIR["verification"]["conflicts"][number],
): PointRef | undefined {
  const pointIndex = conflict.target.pointIndex;
  if (pointIndex === undefined) return undefined;
  let si = ir.series.findIndex((s) => s.id === conflict.target.seriesId);
  if (si < 0) {
    si = ir.series.findIndex((s) => Boolean(s.points[pointIndex]));
  }
  if (si < 0) return undefined;
  return refAt(ir, si, pointIndex);
}

function uniqueStrings(list: string[]): string[] {
  const out: string[] = [];
  for (const item of list) if (item && !out.includes(item)) out.push(item);
  return out;
}

function trimTail(text: string): string {
  return text.replace(/[。.!！]+$/u, "");
}

/** 某个点为什么不确定（用于点播报与回答的置信度提醒）。 */
function answerPointReasons(ir: ChartIR, ref: PointRef): string[] {
  const p = ref.point;
  const reasons: string[] = [];
  const readable = readValue(ir, ref) !== null;
  if (!readable) {
    reasons.push("只能按相对位置比较，没有具体数值");
    return reasons;
  }
  const conflicts = pointConflicts(ir, ref);
  const vlm = hasVlmPoint(ir, ref);
  const hasVlmConflict = conflicts.some((c) => c.kind === "vlm_only");
  if (vlm && !hasVlmConflict) reasons.push("这是模型估的，只作参考，不确定");
  if (piePointLabelMissing(ir, ref)) {
    reasons.push("图上缺百分比标注，按扇形角度估的，不确定");
  }
  if (p.confidence < 0.6 && !vlm && conflicts.length === 0) {
    reasons.push(`这处读数${confidenceReminder(p.confidence)}，不确定`);
  }
  for (const c of conflicts) reasons.push(trimTail(c.messageToUser));
  if (
    (vlm || p.confidence < 0.6) &&
    !reasons.some((reason) => reason.includes("不确定") || reason.includes("只能做相对比较"))
  ) {
    reasons.push(
      vlm ? "这个数不确定，只作参考" : `这处读数${confidenceReminder(p.confidence)}，不确定`,
    );
  }
  return uniqueStrings(reasons);
}

function formatPointReasons(ir: ChartIR, ref: PointRef, reasons: string[]): string {
  const text = reasons.map(trimTail).join("；");
  const label = labelOf(ir, ref.point);
  if (text.startsWith(label)) {
    return isMulti(ir) ? `${seriesLabel(ir, ref.seriesIndex)}的${text}` : text;
  }
  return `${qualifiedLabel(ir, ref)}：${text}`;
}

function answerCaveat(ir: ChartIR, refs: PointRef[]): string {
  const parts: string[] = [];
  if (refs.some((r) => pointNoCalibration(ir, r))) {
    parts.push("刻度没读全，只能做相对比较");
  }
  const missingPie = refs.some((r) => piePointLabelMissing(ir, r));
  if (missingPie && chartHasPieLabelMissing(ir)) {
    parts.push("图上百分比标注没读全，缺标注的块只能按扇形角度估，不确定");
  }
  const seen = new Set<string>();
  const perPoint: string[] = [];
  for (const ref of refs) {
    const key = `${ref.seriesIndex}:${ref.point.index}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const reasons = answerPointReasons(ir, ref);
    if (reasons.length > 0) perPoint.push(formatPointReasons(ir, ref, reasons));
  }
  if (perPoint.length > 0) parts.push(perPoint.join("；"));
  if (parts.length === 0) return "";
  return `（注意：${parts.join("；")}。）`;
}

function makeAnswer(ir: ChartIR, text: string, refs: PointRef[]): Answer {
  const seen = new Set<string>();
  const citations: Citation[] = [];
  const cites: number[] = [];
  for (const ref of refs) {
    const key = `${ref.seriesIndex}:${ref.point.index}`;
    if (seen.has(key)) continue;
    seen.add(key);
    cites.push(ref.point.index);
    citations.push({
      seriesIndex: ref.seriesIndex,
      pointIndex: ref.point.index,
      series: seriesLabel(ir, ref.seriesIndex),
      label: labelOf(ir, ref.point),
    });
  }
  return { text, cites, citations };
}

function relativePositionText(ir: ChartIR, refs: PointRef[]): string {
  if (ir.chartType === "pie" || refs.length < 2) return "";
  let high = refs[0]!;
  let low = refs[0]!;
  for (const ref of refs) {
    if (ref.point.pixel.y < high.point.pixel.y) high = ref;
    if (ref.point.pixel.y > low.point.pixel.y) low = ref;
  }
  return `按相对位置看，最高的是 ${qualifiedLabel(ir, high)}，最低的是 ${qualifiedLabel(ir, low)}`;
}

function relativeExtremeText(ir: ChartIR, refs: PointRef[], wantMax: boolean): string {
  if (ir.chartType === "pie" || refs.length < 2) return "";
  let picked = refs[0]!;
  for (const ref of refs) {
    if (
      wantMax ? ref.point.pixel.y < picked.point.pixel.y : ref.point.pixel.y > picked.point.pixel.y
    ) {
      picked = ref;
    }
  }
  return `按相对位置看，${wantMax ? "最高" : "最低"}的是 ${labelOf(ir, picked.point)}`;
}

function seriesCountPart(ir: ChartIR): string {
  const n = ir.series.length;
  const lengths = ir.series.map((s) => s.points.length);
  const same = lengths.every((len) => len === lengths[0]);
  const noun = seriesCountNoun(ir);
  if (same) {
    const each =
      ir.chartType === "line"
        ? `，每条 ${lengths[0]} 个点`
        : ir.chartType === "pie"
          ? `，每组 ${lengths[0]} 块`
          : `，每组 ${lengths[0]} 个点`;
    return `共 ${n} ${noun}${each}。`;
  }
  return `共 ${n} ${noun}，分别有 ${lengths.join("、")} 个点。`;
}

function seriesRangeClause(ir: ChartIR, seriesIndex: number): string {
  const refs = seriesRefs(ir, seriesIndex);
  const label = seriesLabel(ir, seriesIndex);
  if (refs.length === 0) return `${label}没有数据`;
  const vals = valuedRefs(ir, refs);
  const missing = refs.length - vals.length;
  const missingLabels = refs
    .filter((ref) => readValue(ir, ref) === null)
    .map((ref) => labelOf(ir, ref.point))
    .join("、");
  if (vals.length === 0) {
    const rel = relativePositionText(ir, refs);
    const tail = rel ? `，${rel}` : "";
    return `${label}的 ${refs.length} 个点都没读出数${tail}`;
  }
  const { max, min } = extremesOf(vals);
  const prefix = refs.some((ref) => pointNoCalibration(ir, ref)) ? "按图上标注" : "";
  const range = `${prefix}范围 ${displayValue(ir, min.ref)} 到 ${displayValue(ir, max.ref)}（最低 ${labelOf(ir, min.ref.point)}，最高 ${labelOf(ir, max.ref.point)}）`;
  const missingNote =
    missing > 0
      ? `，另有 ${missing} 个点没读出数${missingLabels ? `（${missingLabels}）` : ""}`
      : "";
  return `${label}${range}${missingNote}`;
}

function seriesTrendClause(ir: ChartIR, seriesIndex: number): string {
  if (ir.chartType === "pie") return "";
  const refs = seriesRefs(ir, seriesIndex);
  const vals = valuedRefs(ir, refs);
  const label = seriesLabel(ir, seriesIndex);
  const missing = refs.length - vals.length;
  if (vals.length < 2) {
    return `${label}能读出的点太少，看不出趋势`;
  }
  const first = vals[0]!;
  const last = vals[vals.length - 1]!;
  const dir = last.value > first.value ? "升" : last.value < first.value ? "降" : "持平";
  const missingNote = missing > 0 ? `（另有 ${missing} 个点没读出数）` : "";
  return `${label}从 ${labelOf(ir, first.ref.point)} 的 ${displayValue(ir, first.ref)} ${dir === "持平" ? "持平于" : `${dir}到`} ${labelOf(ir, last.ref.point)} 的 ${displayValue(ir, last.ref)}${missingNote}`;
}

/** 手册 §10.2 / §10.6：首句播报（概览），适配柱/折线/饼图、多系列与不确定数据。 */
export function overview(ir: ChartIR): string {
  const refs = allRefs(ir);
  if (refs.length === 0) return "这张图里没读出数据，建议换一张更清晰的图。";
  const multi = isMulti(ir);
  const head = ir.title?.text
    ? `《${ir.title.text}》是一张${TYPE_NAME[ir.chartType]}，`
    : `这是一张${TYPE_NAME[ir.chartType]}，`;
  const countPart = multi ? seriesCountPart(ir) : `共 ${refs.length} ${countUnit(ir)}。`;
  const vals = valuedRefs(ir, refs);
  if (vals.length === 0) {
    const rel = relativePositionText(ir, refs);
    const relClause = rel ? `，${rel}` : "";
    const notes: string[] = [];
    if (refs.some((ref) => pointNoCalibration(ir, ref))) {
      notes.push("刻度没读全，只能做相对比较");
    }
    if (ir.chartType === "pie" && chartHasPieLabelMissing(ir)) {
      notes.push("图上百分比标注没读全，百分比只能按扇形角度估，不确定");
    }
    const noteText = notes.length > 0 ? `注意：${notes.join("；")}。` : "";
    return `${head}${countPart}我没能读出具体数值${relClause}，可以滑动感受相对位置，或换一张更清晰的图。${noteText}`;
  }

  let body = "";
  if (multi) {
    const ranges = ir.series.map((_, si) => seriesRangeClause(ir, si));
    body = `${ranges.join("；")}。`;
    if (ir.chartType !== "pie") {
      const trends = ir.series
        .map((_, si) => seriesTrendClause(ir, si))
        .filter((text) => text.length > 0);
      if (trends.length > 0) body += `各线走势：${trends.join("；")}。`;
    }
  } else {
    const series0 = seriesRefs(ir, 0);
    const seriesVals = valuedRefs(ir, series0);
    if (seriesVals.length > 0) {
      const { max, min } = extremesOf(seriesVals);
      const maxText = `最高是 ${labelOf(ir, max.ref.point)}，${displayValue(ir, max.ref)}`;
      const minText = `最低是 ${labelOf(ir, min.ref.point)}，${displayValue(ir, min.ref)}`;
      body = `${maxText}；${minText}。`;
      const missingRefs = series0.filter((ref) => readValue(ir, ref) === null);
      if (missingRefs.length > 0) {
        const names = missingRefs.map((ref) => labelOf(ir, ref.point)).join("、");
        body += `有 ${missingRefs.length} 个点没读出数（${names}）。`;
      }
      if (ir.chartType !== "pie" && seriesVals.length >= 2) {
        const first = seriesVals[0]!;
        const last = seriesVals[seriesVals.length - 1]!;
        if (first.value !== last.value) {
          const dir = last.value > first.value ? "升" : "降";
          body += `整体从 ${labelOf(ir, first.ref.point)} 的 ${displayValue(ir, first.ref)} ${dir}到 ${labelOf(ir, last.ref.point)} 的 ${displayValue(ir, last.ref)}。`;
        }
      }
    }
  }

  const caveats: string[] = [];
  if (refs.some((ref) => pointNoCalibration(ir, ref))) {
    caveats.push("刻度没读全，只能做相对比较");
  }
  if (ir.chartType === "pie" && chartHasPieLabelMissing(ir)) {
    caveats.push("图上百分比标注没读全，缺标注的块只能按扇形角度估，不确定");
  }
  const vlmCount = refs.filter((ref) => hasVlmPoint(ir, ref)).length;
  if (vlmCount > 0) caveats.push(`有 ${vlmCount} 个点是模型估的，只作参考，不确定`);
  const lowConfCount = refs.filter(
    (ref) =>
      readValue(ir, ref) !== null &&
      ref.point.confidence < 0.6 &&
      !hasVlmPoint(ir, ref) &&
      !piePointLabelMissing(ir, ref),
  ).length;
  if (lowConfCount > 0) caveats.push(`有 ${lowConfCount} 个点读数把握不大，不确定`);
  const caveatText = caveats.length > 0 ? `注意：${caveats.join("；")}。` : "";
  const conf = confidenceWord(ir.verification.overallConfidence);
  const unc =
    ir.verification.conflicts.length > 0
      ? `这张图有 ${ir.verification.conflicts.length} 处不确定，可以在核验里听详情。`
      : "";
  return `${head}${countPart}${body}${caveatText}${conf}。${unc}`;
}

/** 多系列点播报里的类目名：年份补「年」，其它类目保持原样。 */
function spokenLabel(label: string): string {
  const trimmed = label.trim();
  return /^(19|20)\d{2}$/.test(trimmed) ? `${trimmed} 年` : trimmed;
}

/** 多系列点播报的定位前缀：第 2 条线（华南），2021 年 / 第 1 条线，第 2 个点。 */
function multiPointWhere(ir: ChartIR, seriesIndex: number, p: PointIR): string {
  const series = seriesLabel(ir, seriesIndex);
  if (!p.label) return `${series}，${labelOf(ir, p)}`;
  if (ir.chartType === "pie") return `${series}，第 ${p.index + 1} 块，${p.label}`;
  return `${series}，${spokenLabel(p.label)}`;
}

/** 手册 §10.4：某一点的详情播报（标签、值、单位、置信度、来源、不确定提醒）。 */
export function point(ir: ChartIR, seriesIndex: number, pointIndex: number): string {
  const ref = refAt(ir, seriesIndex, pointIndex);
  if (!ref) return "这里没有数据。";
  const p = ref.point;
  const multi = isMulti(ir);
  const where = multi ? multiPointWhere(ir, seriesIndex, p) : locate(ir, p);
  if (readValue(ir, ref) === null) {
    const reasons = [
      pointNoCalibration(ir, ref)
        ? "刻度没读全，这个点没读出数，只能按相对位置比较"
        : "图上标注和几何测量都没给出这个点的数值，只能靠相对位置比较",
      ...pointConflicts(ir, ref).map((c) => trimTail(c.messageToUser)),
    ];
    return `${where}：这个点没读出数。${uniqueStrings(reasons).join("；")}。`;
  }
  const base = multi
    ? `${where}，${displayValue(ir, ref)}。${confidenceWord(p.confidence)}，${sourceWord(ir, p)}。`
    : `${where}：${displayValue(ir, ref)}。${confidenceWord(p.confidence)}，${sourceWord(ir, p)}。`;
  const extra: string[] = [];
  const conflicts = pointConflicts(ir, ref);
  const vlm = hasVlmPoint(ir, ref);
  const noCalib = pointNoCalibration(ir, ref);
  if (noCalib) extra.push("这个数不确定，只能做相对比较，只作参考");
  if (vlm) extra.push("这个数是模型估的，只作参考，不确定");
  if (piePointLabelMissing(ir, ref)) {
    extra.push("图上没读到这块的百分比标注，按扇形角度估的，不确定");
  }
  if (p.confidence < 0.6 && !vlm && !noCalib) {
    extra.push("这个数不确定，只作参考");
  }
  for (const c of conflicts) extra.push(trimTail(c.messageToUser));
  const uniqueExtra = uniqueStrings(extra);
  return uniqueExtra.length > 0 ? `${base}注意：${uniqueExtra.join("；")}。` : base;
}

function extractYears(question: string): string[] {
  return question.match(/(?:19|20)\d{2}/g) ?? [];
}

const SERIES_MENTION_SOURCE =
  "第\\s*([一二两三四五六七八九十\\d]+)\\s*(?:条折线|条线|组数据|个系列|条|组)";

function parseSmallNumber(text: string): number | null {
  if (/^\d+$/.test(text)) return Number(text);
  const digits: Record<string, number> = {
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };
  if (text === "十") return 10;
  if (text.length === 1) return digits[text] ?? null;
  const tenIndex = text.indexOf("十");
  if (tenIndex < 0) return null;
  const tensText = text.slice(0, tenIndex);
  const onesText = text.slice(tenIndex + 1);
  const tens = tensText ? (digits[tensText] ?? 0) : 1;
  const ones = onesText ? (digits[onesText] ?? 0) : 0;
  return tens > 0 ? tens * 10 + ones : null;
}

function mentionedSeries(ir: ChartIR, question: string): number[] {
  const found: { seriesIndex: number; position: number }[] = [];
  const re = new RegExp(SERIES_MENTION_SOURCE, "g");
  for (const match of question.matchAll(re)) {
    const n = parseSmallNumber(match[1] ?? "");
    if (n !== null && n >= 1 && n <= ir.series.length) {
      found.push({ seriesIndex: n - 1, position: match.index ?? 0 });
    }
  }
  ir.series.forEach((series, seriesIndex) => {
    const name = series.name?.trim();
    if (!name) return;
    const position = question.toLowerCase().indexOf(name.toLowerCase());
    if (position >= 0) found.push({ seriesIndex, position });
  });
  found.sort((a, b) => a.position - b.position);
  const out: number[] = [];
  for (const item of found) {
    if (!out.includes(item.seriesIndex)) out.push(item.seriesIndex);
  }
  return out;
}

function stripSeriesMentions(question: string): string {
  return question.replace(new RegExp(SERIES_MENTION_SOURCE, "g"), " ");
}

/** 问题里提到的类目/年份标签（按出现顺序，跨系列去重）。 */
function mentionedLabels(ir: ChartIR, question: string): string[] {
  const q = stripSeriesMentions(question);
  const labels: string[] = [];
  for (const series of ir.series) {
    for (const point of series.points) {
      const label = point.label;
      if (label && !labels.includes(label)) labels.push(label);
    }
  }
  const found: { label: string; position: number }[] = [];
  for (const label of labels) {
    let position = -1;
    if (/^\d+$/.test(label)) {
      const re = new RegExp(`(^|\\D)${label}(\\D|$)`);
      const match = re.exec(q);
      if (match) position = match.index + match[1]!.length;
    } else {
      position = q.indexOf(label);
      if (position < 0 && /^[A-Za-z]$/.test(label)) {
        position = q.toUpperCase().indexOf(label.toUpperCase());
      }
    }
    if (position >= 0) found.push({ label, position });
  }
  return found.sort((a, b) => a.position - b.position).map((item) => item.label);
}

function headerForAllSeries(ir: ChartIR): string {
  return `图里有 ${ir.series.length} ${seriesNoun(ir)}`;
}

function seriesScope(ir: ChartIR, question: string): { indices: number[]; named: boolean } {
  const named = mentionedSeries(ir, question);
  if (named.length > 0) return { indices: named, named: true };
  return { indices: ir.series.map((_, index) => index), named: false };
}

function joinMulti(
  ir: ChartIR,
  scope: { indices: number[]; named: boolean },
  clauses: string[],
): string {
  if (!isMulti(ir)) return clauses[0] ?? "";
  if (scope.named) return clauses.join("；");
  return `${headerForAllSeries(ir)}：${clauses.join("；")}`;
}

function conflictLine(
  ir: ChartIR,
  conflict: ChartIR["verification"]["conflicts"][number],
  ref: PointRef | undefined,
): string {
  const resolution = conflict.resolution ? `（${conflict.resolution}）` : "";
  const message = trimTail(conflict.messageToUser);
  if (!ref) return `${message}${resolution}`;
  const label = labelOf(ir, ref.point);
  const seriesPrefix = isMulti(ir) ? `${seriesLabel(ir, ref.seriesIndex)}的` : "";
  if (message.startsWith(label)) return `${seriesPrefix}${message}${resolution}`;
  return `${qualifiedLabel(ir, ref)}：${message}${resolution}`;
}

/** 10. 不确定：逐条读 VerifyReport 的冲突与逐点置信度/缺值，给出具体原因。 */
function uncertaintyAnswer(ir: ChartIR): Answer {
  const conflicts = ir.verification.conflicts;
  const refs: PointRef[] = [];
  const lines: string[] = [];
  const covered = new Set<string>();
  for (const conflict of conflicts) {
    const ref = conflictRef(ir, conflict);
    if (ref) {
      refs.push(ref);
      covered.add(`${ref.seriesIndex}:${ref.point.index}`);
    }
    lines.push(conflictLine(ir, conflict, ref));
  }
  const extraLines: string[] = [];
  const hasNoCalibConflict = conflicts.some((c) => c.kind === "no_calibration");
  const hasLabelMissingConflict = conflicts.some((c) => c.kind === "label_missing");
  for (const ref of allRefs(ir)) {
    const key = `${ref.seriesIndex}:${ref.point.index}`;
    if (covered.has(key)) continue;
    const p = ref.point;
    const reasons: string[] = [];
    if (readValue(ir, ref) === null) {
      reasons.push(
        pointNoCalibration(ir, ref)
          ? "刻度没读全，这个点没读出数，只能按相对位置比较"
          : "这个点没读出数，只能按相对位置比较",
      );
    } else {
      if (hasVlmPoint(ir, ref)) reasons.push("这是模型估的，只作参考，不确定");
      if (piePointLabelMissing(ir, ref)) {
        reasons.push("这块的百分比标注没读到，按扇形角度估的，不确定");
      }
      if (p.confidence < 0.6 && !hasVlmPoint(ir, ref) && !hasNoCalibConflict) {
        reasons.push(`这处读数${confidenceReminder(p.confidence)}，不确定`);
      }
    }
    if (reasons.length === 0) continue;
    refs.push(ref);
    extraLines.push(formatPointReasons(ir, ref, reasons));
  }
  const chartNotes: string[] = [];
  if (chartNoCalibration(ir) && !hasNoCalibConflict) {
    chartNotes.push("刻度没读全，只能做相对比较");
  }
  if (chartHasPieLabelMissing(ir) && !hasLabelMissingConflict) {
    chartNotes.push("图上百分比标注没读全，缺标注的块只能按扇形角度估，不确定");
  }
  if (lines.length === 0 && extraLines.length === 0 && chartNotes.length === 0) {
    return makeAnswer(ir, "各点读数一致，没有发现冲突。", []);
  }
  const allLines = [...lines, ...extraLines, ...chartNotes];
  const header =
    conflicts.length > 0
      ? `这张图有 ${conflicts.length} 处不确定：`
      : "核验没有报告冲突，但有以下不确定：";
  return makeAnswer(ir, `${header}${allLines.join("；")}。`, refs);
}

/** 手册 §10.5：规则问答（Tier 0，10 类意图；答不了不编）。 */
export function answer(ir: ChartIR, question: string): Answer {
  const res = answerCore(ir, question);
  return res;
}

function answerCore(ir: ChartIR, question: string): Answer {
  const q = question.trim();
  const all = allRefs(ir);
  if (all.length === 0) return makeAnswer(ir, "这张图里没有读出数据。", []);
  const multi = isMulti(ir);
  const type = ir.chartType;
  const suffix = valueSuffix(ir);
  const diffUnit = type === "pie" ? " 个百分点" : unitOf(ir);
  const scope = seriesScope(ir, q);

  // 10. 不确定
  if (/不确定|把握|为什么|可信|冲突|矛盾|低置信|不靠谱|可靠|误差|可疑|把握低/.test(q)) {
    return uncertaintyAnswer(ir);
  }

  // 9. 点数 / 类目
  if (
    /几根|几个|几块|几项|多少根|多少块|一共几|哪几年|哪些年|哪些类|都有什么|有哪些|几条线|几条折线|几组|几个系列/.test(
      q,
    )
  ) {
    const asksSeriesCount = /几条线|几条折线|几组|几个系列|多少条线|多少条折线/.test(q);
    if (asksSeriesCount) {
      if (!multi) {
        return makeAnswer(
          ir,
          `图里有 1 ${seriesNoun(ir)}，共 ${ir.series[0]?.points.length ?? 0} ${countUnit(ir)}。`,
          seriesRefs(ir, 0),
        );
      }
      const lengths = ir.series.map((s) => s.points.length);
      return makeAnswer(
        ir,
        `${headerForAllSeries(ir)}，${lengths.every((n) => n === lengths[0]) ? `每条 ${lengths[0]} 个点` : `分别有 ${lengths.join("、")} 个点`}。`,
        all,
      );
    }
    if (!multi) {
      const refs = seriesRefs(ir, 0);
      const labels = refs.map((ref) => ref.point.label).filter((x): x is string => Boolean(x));
      const names = labels.length ? `，从左到右是 ${labels.join("、")}` : "";
      return makeAnswer(ir, `一共 ${refs.length} ${countUnit(ir)}${names}。`, refs);
    }
    if (scope.named && scope.indices.length === 1) {
      const si = scope.indices[0]!;
      const refs = seriesRefs(ir, si);
      const labels = refs.map((ref) => ref.point.label).filter((x): x is string => Boolean(x));
      const names = labels.length ? `，从左到右是 ${labels.join("、")}` : "";
      return makeAnswer(
        ir,
        `${seriesLabel(ir, si)}一共 ${refs.length} ${countUnit(ir)}${names}。`,
        refs,
      );
    }
    const lengths = ir.series.map((s) => s.points.length);
    const labels = ir.series[0]?.points.map((p) => p.label).filter((x): x is string => Boolean(x));
    const sameLengths = lengths.every((n) => n === lengths[0]);
    const sameLabels = ir.series.every((s) =>
      s.points.every((p, index) => p.label === ir.series[0]?.points[index]?.label),
    );
    if (sameLengths && sameLabels) {
      const names = labels && labels.length ? `，从左到右是 ${labels.join("、")}` : "";
      return makeAnswer(
        ir,
        `${headerForAllSeries(ir)}，每条 ${lengths[0]} ${countUnit(ir)}${names}。`,
        all,
      );
    }
    const clauses = ir.series.map((_, si) => {
      const refs = seriesRefs(ir, si);
      const seriesLabels = refs
        .map((ref) => ref.point.label)
        .filter((x): x is string => Boolean(x));
      const names = seriesLabels.length ? `，从左到右是 ${seriesLabels.join("、")}` : "";
      return `${seriesLabel(ir, si)}共 ${refs.length} ${countUnit(ir)}${names}`;
    });
    return makeAnswer(ir, `${headerForAllSeries(ir)}：${clauses.join("；")}。`, all);
  }

  // 6. 求和 / 均值
  if (/总和|合计|求和|一共多少|总共|平均|均值/.test(q)) {
    const sumClause = (si: number): { text: string; refs: PointRef[] } => {
      const refs = seriesRefs(ir, si);
      const vals = valuedRefs(ir, refs);
      const missing = refs.length - vals.length;
      const missingNote =
        missing > 0 ? `有 ${missing} 个点没读出数，只按读出的 ${vals.length} 个点算：` : "";
      if (vals.length === 0) {
        return {
          text: multi ? `${seriesLabel(ir, si)}没有可相加的数值` : "这张图里没有可相加的数值。",
          refs,
        };
      }
      const sum = vals.reduce((acc, item) => acc + item.value, 0);
      const mean = sum / vals.length;
      if (type === "pie") {
        const base = multi
          ? `${seriesLabel(ir, si)}${missingNote}各块占比合计 ${fmt(sum)}%，平均每块 ${fmt(mean)}%`
          : `${missingNote}饼图各块占比合计 ${fmt(sum)}%，平均每块 ${fmt(mean)}%。`;
        return { text: base, refs };
      }
      const base = multi
        ? `${seriesLabel(ir, si)}${missingNote}一共是 ${fmt(sum)}${suffix}，平均 ${fmt(mean)}${suffix}`
        : `${missingNote}一共是 ${fmt(sum)}${suffix}，平均 ${fmt(mean)}${suffix}。`;
      return { text: base, refs };
    };
    const indices = scope.indices;
    const built = indices.map((si) => ({ si, ...sumClause(si) }));
    const refs = built.flatMap((item) => item.refs);
    if (!multi) {
      const item = built[0]!;
      return makeAnswer(ir, `${item.text}${answerCaveat(ir, refs)}`, refs);
    }
    if (built.every((item) => /没有可相加的数值/.test(item.text))) {
      return makeAnswer(ir, "这张图里没有可相加的数值。", refs);
    }
    const text = joinMulti(
      ir,
      scope,
      built.map((item) => item.text),
    );
    return makeAnswer(ir, `${text}。${answerCaveat(ir, refs)}`, refs);
  }

  // 5. 极值差（最高比最低多多少）
  if (
    /(最高|最大).*(最低|最小)|(最低|最小).*(最高|最大)|差多少|差距/.test(q) &&
    /最高|最大|最低|最小/.test(q)
  ) {
    const diffClause = (si: number): { text: string; refs: PointRef[] } => {
      const refs = seriesRefs(ir, si);
      const vals = valuedRefs(ir, refs);
      const missing = refs.length - vals.length;
      if (vals.length < 2) {
        const rel =
          vals.length === 0
            ? `都没读出具体数值，没法算差值${multi ? "" : `；${relativePositionText(ir, refs)}`}`
            : multi
              ? "能读出的点太少，算不了最高和最低的差"
              : "这张图里没有可比较的数值。";
        return {
          text: multi
            ? `${seriesLabel(ir, si)}${rel}`
            : rel.startsWith("这张图") || rel.startsWith("都没")
              ? rel
              : "这张图里没有可比较的数值。",
          refs,
        };
      }
      const { max, min } = extremesOf(vals);
      const diff = max.value - min.value;
      const missingNote = missing > 0 ? `有 ${missing} 个点没读出数，` : "";
      if (multi) {
        return {
          text: `${seriesLabel(ir, si)}${missingNote}最高比最低多 ${fmt(diff)}${diffUnit}（最高 ${labelOf(ir, max.ref.point)} ${displayValue(ir, max.ref)}，最低 ${labelOf(ir, min.ref.point)} ${displayValue(ir, min.ref)}）`,
          refs: [max.ref, min.ref],
        };
      }
      return {
        text: `${missingNote}最高比最低多 ${fmt(diff)}${diffUnit}。最高的 ${labelOf(ir, max.ref.point)} 是 ${displayValue(ir, max.ref)}，最低的 ${labelOf(ir, min.ref.point)} 是 ${displayValue(ir, min.ref)}。`,
        refs: [max.ref, min.ref],
      };
    };
    const built = scope.indices.map((si) => ({ si, ...diffClause(si) }));
    const refs = built.flatMap((item) => item.refs);
    if (!multi) {
      const item = built[0]!;
      return makeAnswer(ir, `${item.text}${answerCaveat(ir, refs)}`, refs);
    }
    if (built.every((item) => /没有足够/.test(item.text))) {
      return makeAnswer(ir, "这张图里没有可比较的数值。", refs);
    }
    const text = joinMulti(
      ir,
      scope,
      built.map((item) => item.text),
    );
    return makeAnswer(ir, `${text}。${answerCaveat(ir, refs)}`, refs);
  }

  // 1. 极值
  const isMaxIntent = /最高|最大|峰值|最多/.test(q);
  const isMinIntent = /最低|最小|最少|谷底/.test(q);
  if (isMaxIntent || isMinIntent) {
    const extremumClause = (si: number): { text: string; refs: PointRef[] } => {
      const refs = seriesRefs(ir, si);
      const vals = valuedRefs(ir, refs);
      const missing = refs.length - vals.length;
      if (vals.length === 0) {
        const rel = relativeExtremeText(ir, refs, isMaxIntent);
        if (multi) {
          return {
            text: rel
              ? `${seriesLabel(ir, si)}都没读出具体数值，${rel}`
              : `${seriesLabel(ir, si)}没有可比较的数值`,
            refs,
          };
        }
        return {
          text: rel ? `${rel}。` : "这张图里没有可比较的数值。",
          refs,
        };
      }
      const { max, min } = extremesOf(vals);
      const picked = isMaxIntent ? max : min;
      const word = isMaxIntent ? "最高" : "最低";
      const missingNote = missing > 0 ? `有 ${missing} 个点没读出数，` : "";
      if (multi) {
        return {
          text: `${seriesLabel(ir, si)}${missingNote}${word}是 ${labelOf(ir, picked.ref.point)}，${displayValue(ir, picked.ref)}`,
          refs: [picked.ref],
        };
      }
      return {
        text: `${missingNote}${word}是 ${labelOf(ir, picked.ref.point)}，${displayValue(ir, picked.ref)}。`,
        refs: [picked.ref],
      };
    };
    const built = scope.indices.map((si) => ({ si, ...extremumClause(si) }));
    const refs = built.flatMap((item) => item.refs);
    if (!multi) {
      const item = built[0]!;
      return makeAnswer(ir, `${item.text}${answerCaveat(ir, refs)}`, refs);
    }
    if (built.every((item) => /没有可比较/.test(item.text))) {
      return makeAnswer(ir, "这张图里没有可比较的数值。", refs);
    }
    const text = joinMulti(
      ir,
      scope,
      built.map((item) => item.text),
    );
    return makeAnswer(ir, `${text}。${answerCaveat(ir, refs)}`, refs);
  }

  const mentioned = mentionedLabels(ir, q);
  const years = extractYears(q);

  // 3. 两点差值 / 增减（A 比 B 多多少；A 到 B 涨了多少）
  const isCompare = /比|对比/.test(q) && mentioned.length >= 2;
  const isChange =
    /涨了|跌了|多多少|少多少|增加|减少|差多少|变化|变了|到/.test(q) &&
    (mentioned.length >= 2 || years.length >= 2);
  if (isCompare || isChange) {
    let labelA: string | undefined;
    let labelB: string | undefined;
    if (mentioned.length >= 2) {
      labelA = mentioned[0];
      labelB = mentioned[1];
    } else if (years.length >= 2) {
      labelA = years[0];
      labelB = years[1];
    }
    if (labelA && labelB) {
      const changeClause = (si: number): { text: string; refs: PointRef[]; found: boolean } => {
        const refs = seriesRefs(ir, si);
        const aRef = refs.find((ref) => ref.point.label === labelA);
        const bRef = refs.find((ref) => ref.point.label === labelB);
        if (!aRef || !bRef) {
          const missingSide = !aRef ? labelA : labelB;
          return {
            text: multi
              ? `${seriesLabel(ir, si)}没有 ${missingSide} 这个点`
              : "这张图里没有这个信息。",
            refs: refs.filter((ref) => ref.point.label === labelA || ref.point.label === labelB),
            found: false,
          };
        }
        const aValue = readValue(ir, aRef);
        const bValue = readValue(ir, bRef);
        if (aValue === null || bValue === null) {
          const missingSide = aValue === null ? labelA : labelB;
          return {
            text: multi
              ? `${seriesLabel(ir, si)}的 ${missingSide} 没读出数，算不了差值`
              : `${missingSide} 这个点没读出数，算不了差值。`,
            refs: [aRef, bRef],
            found: true,
          };
        }
        if (isCompare) {
          const diff = aValue - bValue;
          if (multi) {
            return {
              text: `${seriesLabel(ir, si)}里，${labelOf(ir, aRef.point)} 比 ${labelOf(ir, bRef.point)}${diff >= 0 ? "多" : "少"} ${fmt(Math.abs(diff))}${diffUnit}（${labelOf(ir, aRef.point)} 是 ${displayValue(ir, aRef)}，${labelOf(ir, bRef.point)} 是 ${displayValue(ir, bRef)}）`,
              refs: [aRef, bRef],
              found: true,
            };
          }
          return {
            text: `${labelOf(ir, aRef.point)} 比 ${labelOf(ir, bRef.point)}${diff >= 0 ? "多" : "少"} ${fmt(Math.abs(diff))}${diffUnit}；${labelOf(ir, aRef.point)} 是 ${displayValue(ir, aRef)}，${labelOf(ir, bRef.point)} 是 ${displayValue(ir, bRef)}。`,
            refs: [aRef, bRef],
            found: true,
          };
        }
        const diff = bValue - aValue;
        const dir = diff >= 0 ? "涨" : "跌";
        const pct =
          type !== "pie" && aValue !== 0 ? `，约 ${fmt(Math.abs(diff / aValue) * 100)}%` : "";
        if (multi) {
          return {
            text: `${seriesLabel(ir, si)}从 ${labelOf(ir, aRef.point)} 到 ${labelOf(ir, bRef.point)} ${dir}了 ${fmt(Math.abs(diff))}${diffUnit}${pct}（${labelOf(ir, aRef.point)} 是 ${displayValue(ir, aRef)}，${labelOf(ir, bRef.point)} 是 ${displayValue(ir, bRef)}）`,
            refs: [aRef, bRef],
            found: true,
          };
        }
        return {
          text: `${labelOf(ir, aRef.point)} 到 ${labelOf(ir, bRef.point)} ${dir}了 ${fmt(Math.abs(diff))}${diffUnit}${pct}；${labelOf(ir, aRef.point)} 是 ${displayValue(ir, aRef)}，${labelOf(ir, bRef.point)} 是 ${displayValue(ir, bRef)}。`,
          refs: [aRef, bRef],
          found: true,
        };
      };
      const built = scope.indices.map((si) => ({ si, ...changeClause(si) }));
      if (built.some((item) => item.found)) {
        const refs = built.flatMap((item) => item.refs);
        if (!multi) {
          const item = built[0]!;
          return makeAnswer(ir, `${item.text}${answerCaveat(ir, refs)}`, refs);
        }
        const text = joinMulti(
          ir,
          scope,
          built.map((item) => item.text),
        );
        return makeAnswer(ir, `${text}。${answerCaveat(ir, refs)}`, refs);
      }
    }
  }

  // 4. 趋势
  if (/趋势|整体|总体|走向/.test(q)) {
    if (!multi) {
      const refs = seriesRefs(ir, 0);
      const vals = valuedRefs(ir, refs);
      if (vals.length < 2) {
        return makeAnswer(ir, "这张图里点数太少，看不出趋势。", refs);
      }
      if (type === "pie") {
        const { max, min } = extremesOf(vals);
        return makeAnswer(
          ir,
          `饼图没有时间趋势；占比最大的是 ${labelOf(ir, max.ref.point)}，${displayValue(ir, max.ref)}，最小的是 ${labelOf(ir, min.ref.point)}，${displayValue(ir, min.ref)}。`,
          [max.ref, min.ref],
        );
      }
      const first = vals[0]!;
      const last = vals[vals.length - 1]!;
      const diff = last.value - first.value;
      const dir = diff > 0 ? "上升" : diff < 0 ? "下降" : "持平";
      const missing = refs.length - vals.length;
      const missingNote = missing > 0 ? `（另有 ${missing} 个点没读出数，只按读出的点看趋势）` : "";
      return makeAnswer(
        ir,
        `整体${dir}：从 ${labelOf(ir, first.ref.point)} 的 ${displayValue(ir, first.ref)} 到 ${labelOf(ir, last.ref.point)} 的 ${displayValue(ir, last.ref)}。${missingNote}${answerCaveat(ir, refs)}`,
        [first.ref, last.ref],
      );
    }
    if (type === "pie") {
      const vals = valuedRefs(ir, all);
      if (vals.length < 2) return makeAnswer(ir, "这张图里点数太少，看不出趋势。", all);
      const { max, min } = extremesOf(vals);
      return makeAnswer(
        ir,
        `饼图没有时间趋势；占比最大的是 ${labelOf(ir, max.ref.point)}，${displayValue(ir, max.ref)}，最小的是 ${labelOf(ir, min.ref.point)}，${displayValue(ir, min.ref)}。`,
        [max.ref, min.ref],
      );
    }
    const clauses = scope.indices.map((si) => {
      const refs = seriesRefs(ir, si);
      const vals = valuedRefs(ir, refs);
      const missing = refs.length - vals.length;
      if (vals.length < 2) return `${seriesLabel(ir, si)}能读出的点太少，看不出趋势`;
      const first = vals[0]!;
      const last = vals[vals.length - 1]!;
      const diff = last.value - first.value;
      const dir = diff > 0 ? "上升" : diff < 0 ? "下降" : "持平";
      const missingNote = missing > 0 ? `（另有 ${missing} 个点没读出数）` : "";
      return `${seriesLabel(ir, si)}整体${dir}：从 ${labelOf(ir, first.ref.point)} 的 ${displayValue(ir, first.ref)} 到 ${labelOf(ir, last.ref.point)} 的 ${displayValue(ir, last.ref)}${missingNote}`;
    });
    const refs = scope.indices.flatMap((si) => {
      const vals = valuedRefs(ir, seriesRefs(ir, si));
      return vals.length >= 2 ? [vals[0]!.ref, vals[vals.length - 1]!.ref] : [];
    });
    return makeAnswer(ir, `${joinMulti(ir, scope, clauses)}。${answerCaveat(ir, refs)}`, refs);
  }

  // 8. 排名
  if (/第几|排名|排第|排序/.test(q)) {
    const targetLabel =
      mentioned[0] ??
      (years.length > 0
        ? years.find((year) => all.some((ref) => ref.point.label === year))
        : undefined);
    if (!multi) {
      const refs = seriesRefs(ir, 0);
      const vals = valuedRefs(ir, refs);
      const missing = refs.length - vals.length;
      const missingNote = missing > 0 ? `（另有 ${missing} 个点没读出数，没参与排名）` : "";
      if (targetLabel) {
        const target = refs.find((ref) => ref.point.label === targetLabel);
        if (target && readValue(ir, target) === null) {
          return makeAnswer(
            ir,
            `${targetLabel} 这个点没读出数，排不了名。${answerCaveat(ir, [target])}`,
            [target],
          );
        }
        if (target) {
          const ranked = [...vals].sort((a, b) => b.value - a.value);
          const rank =
            ranked.findIndex(
              (item) =>
                item.ref.point.index === target.point.index &&
                item.ref.seriesIndex === target.seriesIndex,
            ) + 1;
          if (rank > 0) {
            return makeAnswer(
              ir,
              `${labelOf(ir, target.point)} 排第 ${rank} 高，${displayValue(ir, target)}。${missingNote}${answerCaveat(ir, [target])}`,
              [target],
            );
          }
        }
      }
      if (vals.length > 0) {
        const ranked = [...vals].sort((a, b) => b.value - a.value);
        const listing = ranked
          .map((item) => `${labelOf(ir, item.ref.point)} ${displayValue(ir, item.ref)}`)
          .join("、");
        return makeAnswer(
          ir,
          `从高到低是：${listing}。${missingNote}${answerCaveat(
            ir,
            vals.map((v) => v.ref),
          )}`,
          vals.map((v) => v.ref),
        );
      }
      return makeAnswer(ir, "这张图里没有可比较的数值。", refs);
    }
    const clauses: string[] = [];
    const refs: PointRef[] = [];
    for (const si of scope.indices) {
      const seriesAll = seriesRefs(ir, si);
      const vals = valuedRefs(ir, seriesAll);
      const missing = seriesAll.length - vals.length;
      const missingNote = missing > 0 ? `（另有 ${missing} 个点没读出数，没参与排名）` : "";
      if (targetLabel) {
        const target = seriesAll.find((ref) => ref.point.label === targetLabel);
        if (!target) {
          clauses.push(`${seriesLabel(ir, si)}没有 ${targetLabel} 这个点`);
          continue;
        }
        refs.push(target);
        if (readValue(ir, target) === null) {
          clauses.push(`${seriesLabel(ir, si)}的${targetLabel} 没读出数，排不了名`);
          continue;
        }
        const ranked = [...vals].sort((a, b) => b.value - a.value);
        const rank = ranked.findIndex((item) => item.ref.point.index === target.point.index) + 1;
        clauses.push(
          `${seriesLabel(ir, si)}的${labelOf(ir, target.point)} 排第 ${rank} 高，${displayValue(ir, target)}${missingNote}`,
        );
        continue;
      }
      if (vals.length === 0) {
        clauses.push(`${seriesLabel(ir, si)}没有可比较的数值`);
        continue;
      }
      const ranked = [...vals].sort((a, b) => b.value - a.value);
      const listing = ranked
        .map((item) => `${labelOf(ir, item.ref.point)} ${displayValue(ir, item.ref)}`)
        .join("、");
      clauses.push(`${seriesLabel(ir, si)}从高到低是：${listing}${missingNote}`);
      refs.push(...ranked.map((item) => item.ref));
    }
    if (targetLabel && clauses.every((clause) => clause.includes(`没有 ${targetLabel} 这个点`))) {
      return makeAnswer(ir, "这张图里没有这个信息。", refs);
    }
    if (clauses.every((clause) => /没有可比较/.test(clause))) {
      return makeAnswer(ir, "这张图里没有可比较的数值。", refs);
    }
    return makeAnswer(ir, `${joinMulti(ir, scope, clauses)}。${answerCaveat(ir, refs)}`, refs);
  }

  // 7. 占比
  if (/占比|占多少|占多|占了|比例|百分之/.test(q)) {
    const targetLabel =
      mentioned[0] ??
      (years.length > 0
        ? years.find((year) => all.some((ref) => ref.point.label === year))
        : undefined);
    if (targetLabel) {
      if (!multi) {
        const refs = seriesRefs(ir, 0);
        const target = refs.find((ref) => ref.point.label === targetLabel);
        if (target && readValue(ir, target) !== null) {
          if (type === "pie") {
            return makeAnswer(
              ir,
              `${labelOf(ir, target.point)} 占 ${displayValue(ir, target)}。${answerCaveat(ir, [target])}`,
              [target],
            );
          }
          const vals = valuedRefs(ir, refs);
          const missing = refs.length - vals.length;
          const missingNote = missing > 0 ? `有 ${missing} 个点没读出数，只按读出的点算：` : "";
          const sum = vals.reduce((acc, item) => acc + item.value, 0);
          if (sum !== 0) {
            const pct = ((readValue(ir, target) as number) / sum) * 100;
            return makeAnswer(
              ir,
              `${missingNote}${labelOf(ir, target.point)} 占总和的 ${fmt(pct)}%，本身是 ${displayValue(ir, target)}。${answerCaveat(ir, refs)}`,
              [target],
            );
          }
        } else if (target) {
          return makeAnswer(
            ir,
            `${targetLabel} 这个点没读出数，算不了占比。${answerCaveat(ir, [target])}`,
            [target],
          );
        }
      } else {
        const clauses: string[] = [];
        const refs: PointRef[] = [];
        for (const si of scope.indices) {
          const seriesAll = seriesRefs(ir, si);
          const target = seriesAll.find((ref) => ref.point.label === targetLabel);
          if (!target) {
            clauses.push(`${seriesLabel(ir, si)}没有 ${targetLabel} 这个点`);
            continue;
          }
          refs.push(target);
          if (readValue(ir, target) === null) {
            clauses.push(`${seriesLabel(ir, si)}的${targetLabel} 没读出数，算不了占比`);
            continue;
          }
          if (type === "pie") {
            clauses.push(
              `${seriesLabel(ir, si)}的${labelOf(ir, target.point)} 占 ${displayValue(ir, target)}`,
            );
            continue;
          }
          const vals = valuedRefs(ir, seriesAll);
          const sum = vals.reduce((acc, item) => acc + item.value, 0);
          if (sum === 0) {
            clauses.push(`${seriesLabel(ir, si)}总和为零，算不了占比`);
            continue;
          }
          const missing = seriesAll.length - vals.length;
          const missingNote = missing > 0 ? `有 ${missing} 个点没读出数，只按读出的点算，` : "";
          const pct = ((readValue(ir, target) as number) / sum) * 100;
          const subject =
            missing > 0
              ? `${seriesLabel(ir, si)}${missingNote}${labelOf(ir, target.point)}`
              : `${seriesLabel(ir, si)}的${labelOf(ir, target.point)}`;
          clauses.push(`${subject} 占该线总和的 ${fmt(pct)}%，本身是 ${displayValue(ir, target)}`);
        }
        if (clauses.length > 0) {
          if (clauses.every((clause) => clause.includes(`没有 ${targetLabel} 这个点`))) {
            return makeAnswer(ir, "这张图里没有这个信息。", refs);
          }
          return makeAnswer(
            ir,
            `${joinMulti(ir, scope, clauses)}。${answerCaveat(ir, refs)}`,
            refs,
          );
        }
      }
    }
  }

  // 2. 单点：按标签、年份或「第 N 根/个/块」
  const ordinal = /第\s*(\d+)\s*[根个块项点]/.exec(q);
  if (ordinal) {
    const index = Number(ordinal[1]) - 1;
    if (!multi) {
      const target = refAt(ir, 0, index);
      if (target) {
        const body =
          readValue(ir, target) !== null
            ? `${labelOf(ir, target.point)} 是 ${displayValue(ir, target)}。`
            : `${labelOf(ir, target.point)} 这个点没读出数。`;
        return makeAnswer(ir, `${body}${answerCaveat(ir, [target])}`, [target]);
      }
    } else {
      const targets = scope.indices
        .map((si) => refAt(ir, si, index))
        .filter((ref): ref is PointRef => Boolean(ref));
      if (targets.length > 0) {
        if (scope.named) {
          const clauses = targets.map((ref) =>
            readValue(ir, ref) !== null
              ? `${seriesLabel(ir, ref.seriesIndex)}的${labelOf(ir, ref.point)} 是 ${displayValue(ir, ref)}`
              : `${seriesLabel(ir, ref.seriesIndex)}的${labelOf(ir, ref.point)} 这个点没读出数`,
          );
          return makeAnswer(ir, `${clauses.join("；")}。${answerCaveat(ir, targets)}`, targets);
        }
        const clauses = targets.map((ref) => {
          const subject = `${seriesLabel(ir, ref.seriesIndex)}${ref.point.label ? `（${ref.point.label}）` : ""}`;
          return readValue(ir, ref) !== null
            ? `${subject} 是 ${displayValue(ir, ref)}`
            : `${subject} 这个点没读出数`;
        });
        return makeAnswer(
          ir,
          `${headerForAllSeries(ir)}，第 ${index + 1} 个点分别是：${clauses.join("，")}。${answerCaveat(ir, targets)}`,
          targets,
        );
      }
    }
  }
  if (years.length >= 1 && !multi) {
    const target = seriesRefs(ir, 0).find((ref) => ref.point.label === years[0]);
    if (target) {
      const body =
        readValue(ir, target) !== null
          ? `${years[0]} 是 ${displayValue(ir, target)}。`
          : `${years[0]} 这个点没读出数。`;
      return makeAnswer(ir, `${body}${answerCaveat(ir, [target])}`, [target]);
    }
  }
  if (mentioned[0] && !multi) {
    const target = seriesRefs(ir, 0).find((ref) => ref.point.label === mentioned[0]);
    if (target) {
      const body =
        readValue(ir, target) !== null
          ? `${labelOf(ir, target.point)} 是 ${displayValue(ir, target)}。`
          : `${labelOf(ir, target.point)} 这个点没读出数。`;
      return makeAnswer(ir, `${body}${answerCaveat(ir, [target])}`, [target]);
    }
  }
  if (multi) {
    const targetLabel =
      mentioned[0] ??
      (years.length > 0
        ? years.find((year) => all.some((ref) => ref.point.label === year))
        : undefined);
    if (targetLabel) {
      const targets = scope.indices
        .map((si) => seriesRefs(ir, si).find((ref) => ref.point.label === targetLabel))
        .filter((ref): ref is PointRef => Boolean(ref));
      if (targets.length > 0) {
        if (scope.named) {
          const first = targets[0]!;
          const body =
            readValue(ir, first) !== null
              ? `${seriesLabel(ir, first.seriesIndex)}的${labelOf(ir, first.point)} 是 ${displayValue(ir, first)}`
              : `${seriesLabel(ir, first.seriesIndex)}的${labelOf(ir, first.point)} 这个点没读出数`;
          return makeAnswer(ir, `${body}。${answerCaveat(ir, targets)}`, targets);
        }
        const clauses = scope.indices.map((si) => {
          const target = targets.find((ref) => ref.seriesIndex === si);
          if (!target) return `${seriesLabel(ir, si)}没有 ${targetLabel} 这个点`;
          return readValue(ir, target) !== null
            ? `${seriesLabel(ir, si)} ${displayValue(ir, target)}`
            : `${seriesLabel(ir, si)} 这个点没读出数`;
        });
        return makeAnswer(
          ir,
          `${headerForAllSeries(ir)}，${targetLabel} 分别是：${clauses.join("，")}。${answerCaveat(ir, targets)}`,
          targets,
        );
      }
    }
  }

  return makeAnswer(ir, "这张图里没有这个信息。", []);
}

/** 根据图表内容生成预设问句（按图型与系列数给出能答得上的问题）。 */
export function presetQuestions(ir: ChartIR): string[] {
  const refs = allRefs(ir);
  if (refs.length === 0) return ["哪些不确定"];
  const multi = isMulti(ir);
  const vals = valuedRefs(ir, refs);
  let maxLabel = "";
  let minLabel = "";
  if (vals.length > 0) {
    const { max, min } = extremesOf(vals);
    maxLabel = labelOf(ir, max.ref.point);
    minLabel = labelOf(ir, min.ref.point);
  } else {
    const first = refs[0]!;
    maxLabel = labelOf(ir, first.point);
    minLabel = labelOf(ir, first.point);
  }
  const firstPoints = seriesRefs(ir, 0);
  const firstLabel = firstPoints[0]?.point.label;
  const lastLabel = firstPoints[firstPoints.length - 1]?.point.label;
  const countAsk =
    ir.chartType === "pie" ? "一共几块" : ir.chartType === "line" ? "一共几个点" : "一共几根";
  const list: string[] = [];
  if (multi) {
    const eachAsk =
      ir.chartType === "pie" ? "每组几块" : ir.chartType === "line" ? "每条线几个点" : "每组几根柱";
    const multiWord = ir.chartType === "line" ? "各条线" : "各组";
    const secondOrdinal = ir.chartType === "line" ? "第 2 条线" : "第 2 组";
    list.push(
      `${multiWord}最高是哪里`,
      `${multiWord}最低是哪里`,
      eachAsk,
      "总和是多少",
      "排名",
      "哪些不确定",
    );
    if (list.length < 8) list.push(`${secondOrdinal}最高是哪里`);
    if (
      list.length < 8 &&
      firstLabel &&
      lastLabel &&
      firstLabel !== lastLabel &&
      ir.chartType !== "pie"
    ) {
      list.push(`${firstLabel} 到 ${lastLabel} 涨了多少`);
    }
    if (list.length < 8 && maxLabel && maxLabel !== minLabel) {
      list.push(`${maxLabel} 占多少`);
    }
    return Array.from(new Set(list)).slice(0, 8);
  }
  list.push(`最高是哪里`, `最低是哪里`, countAsk, "总和是多少", "排名");
  if (firstLabel && lastLabel && firstLabel !== lastLabel && ir.chartType !== "pie") {
    list.push(`${firstLabel} 到 ${lastLabel} 涨了多少`);
  }
  if (maxLabel && maxLabel !== minLabel) {
    list.push(`${maxLabel} 占多少`);
  }
  list.push("哪些不确定");
  if (list.length < 8 && minLabel) list.push(`${minLabel} 是多少`);
  return Array.from(new Set(list)).slice(0, 8);
}
