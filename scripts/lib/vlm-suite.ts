import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  generateDegradedTasks,
  generateSyntheticCases,
  renderSyntheticSvg,
  type SyntheticSpec,
} from "../../packages/bench/src/index";

export type VlmChartType = "bar" | "line" | "pie";
export type VlmSampleKind =
  "sample" | "synthetic" | "synthetic-fault" | "synthetic-gap" | "synthetic-degraded";
export type DegradationKind = "blur" | "rotate" | "jpeg" | "lowres" | "glare" | "tint";

export interface VlmGoldPoint {
  label: string;
  value: number;
}

export interface VlmGold {
  chartType: VlmChartType;
  points: VlmGoldPoint[];
}

export interface VlmSuiteSample {
  id: string;
  kind: VlmSampleKind;
  chartType: VlmChartType;
  description: string;
  /** 文件路径或合成案例 id（含降质后缀），写进报告便于复现。 */
  source: string;
  svg: string;
  degradation?: DegradationKind;
  fault?: string;
  gold: VlmGold;
  /** 数值命中容差（绝对误差）：整数柱/饼 ±0.5（容忍像素/角度取整误差），示例折线（一位小数）±0.15。 */
  valueTolerance: number;
  notes?: string;
}

/** 三张示例图金标（apps/web/public/samples/*.svg，数据为项目自拟）。 */
export const SAMPLE_GOLDS: Record<VlmChartType, VlmGold> = {
  bar: {
    chartType: "bar",
    points: [
      { label: "2020", value: 20 },
      { label: "2021", value: 26 },
      { label: "2022", value: 32 },
      { label: "2023", value: 45 },
      { label: "2024", value: 38 },
    ],
  },
  line: {
    chartType: "line",
    points: [
      { label: "2015", value: 13.1 },
      { label: "2016", value: 13.7 },
      { label: "2017", value: 14.2 },
      { label: "2018", value: 14.0 },
      { label: "2019", value: 14.5 },
      { label: "2020", value: 14.9 },
      { label: "2021", value: 15.1 },
      { label: "2022", value: 15.4 },
      { label: "2023", value: 15.6 },
      { label: "2024", value: 15.2 },
    ],
  },
  pie: {
    chartType: "pie",
    points: [
      { label: "研发", value: 40 },
      { label: "市场", value: 25 },
      { label: "销售", value: 20 },
      { label: "管理", value: 15 },
    ],
  },
};

const TOLERANCES: Record<VlmChartType, number> = { bar: 0.5, line: 0.15, pie: 0.5 };

/**
 * 构造「Tier 0 缺值」样本：在合成柱状图上删掉纵轴刻度文字与第一根柱的数据标签，
 * 几何无法标定、OCR 又缺第一根柱的标注 → Tier 0 第一根柱 value 为 null，用于检验 Tier 1 只补缺的净增益。
 */
export function removeTicksAndFirstBarLabel(svg: string, barCount: number): string {
  const withoutTicks = svg.replace(/<text x="86"[^>]*>[^<]*<\/text>/g, "");
  if (withoutTicks === svg) throw new Error("gap 样本：未在合成柱状图中找到纵轴刻度文字");
  const slot = (690 - 96) / barCount;
  const cx = (96 + slot * 0.5).toFixed(1).replace(".", "\\.");
  const labelRe = new RegExp(
    `<text x="${cx}" y="[^"]*" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#111827">[^<]*</text>`,
  );
  const out = withoutTicks.replace(labelRe, "");
  if (out === withoutTicks) throw new Error("gap 样本：未在合成柱状图中找到第一根柱的数据标签");
  return out;
}

function syntheticGold(spec: SyntheticSpec): VlmGold {
  return {
    chartType: spec.chartType,
    points: spec.labels.map((label, index) => ({ label, value: spec.values[index] ?? 0 })),
  };
}

/**
 * 固定 13 例多样本套件（可复现）：
 * - 示例图 3 张（柱/折线/饼）
 * - 合成集 8 张：柱/折线/饼干净各 1、注入故障 4 张（label_mismatch / no_calibration / pie_sum / pie_transfer）、
 *   缺值 gap 1 张（Tier 0 第一根柱缺值，测补缺）
 * - 合成降质 1 张（rotate 3°）
 */
export function buildVlmSuite(rootDir: string): VlmSuiteSample[] {
  const samplesDir = join(rootDir, "apps/web/public/samples");
  const readSample = (file: string): string => readFileSync(join(samplesDir, file), "utf8");
  const sample = (
    id: string,
    chartType: VlmChartType,
    file: string,
    description: string,
    notes?: string,
  ): VlmSuiteSample => ({
    id,
    kind: "sample",
    chartType,
    description,
    source: `apps/web/public/samples/${file}`,
    svg: readSample(file),
    gold: SAMPLE_GOLDS[chartType],
    valueTolerance: TOLERANCES[chartType],
    ...(notes ? { notes } : {}),
  });

  const all = generateSyntheticCases();
  const findSpec = (id: string): SyntheticSpec => {
    const spec = all.find((item) => item.id === id);
    if (!spec) throw new Error(`合成集缺少案例：${id}`);
    return spec;
  };
  const synth = (options: {
    id: string;
    spec: SyntheticSpec;
    kind: VlmSampleKind;
    description: string;
    svg?: string;
    degradation?: DegradationKind;
    fault?: string;
    notes?: string;
  }): VlmSuiteSample => ({
    id: options.id,
    kind: options.kind,
    chartType: options.spec.chartType,
    description: options.description,
    source: `synthetic:${options.spec.id}${options.degradation ? `@${options.degradation}` : ""}`,
    svg: options.svg ?? renderSyntheticSvg(options.spec),
    ...(options.degradation ? { degradation: options.degradation } : {}),
    ...(options.fault ? { fault: options.fault } : {}),
    gold: syntheticGold(options.spec),
    valueTolerance: TOLERANCES[options.spec.chartType],
    ...(options.notes ? { notes: options.notes } : {}),
  });

  const degraded = generateDegradedTasks().find((task) => task.id === "bar-003@rotate");
  if (!degraded) throw new Error("降质集缺少案例：bar-003@rotate");

  const gapSpec = findSpec("bar-004");
  const gapSvg = removeTicksAndFirstBarLabel(renderSyntheticSvg(gapSpec), gapSpec.values.length);

  const samples: VlmSuiteSample[] = [
    sample("sample-bar", "bar", "bar.svg", "示例柱状图：2020–2024 年营收（亿元）"),
    sample(
      "sample-line",
      "line",
      "line.svg",
      "示例折线图：2015–2024 年年均气温（℃）",
      "示例 SVG 仅隔年标注 x 轴，Tier 0 当前只产出带标签的 5 个点（非本轮修改范围）",
    ),
    sample("sample-pie", "pie", "pie.svg", "示例饼图：2024 年费用结构"),
    synth({
      id: "synth-bar-clean",
      spec: findSpec("bar-002"),
      kind: "synthetic",
      description: "合成柱状图（干净）：2022–2025 年用电量",
    }),
    synth({
      id: "synth-bar-fault-label",
      spec: findSpec("bar-001-fault"),
      kind: "synthetic-fault",
      description: "合成柱状图（label_mismatch）：第 4 根柱标注 45 与柱高 29 不符",
      fault: "label_mismatch",
    }),
    synth({
      id: "synth-bar-fault-nocal",
      spec: findSpec("bar-006-fault"),
      kind: "synthetic-fault",
      description: "合成柱状图（no_calibration）：纵轴刻度数字缺失，仅有柱标",
      fault: "no_calibration",
    }),
    synth({
      id: "synth-bar-gap",
      spec: gapSpec,
      kind: "synthetic-gap",
      description: "合成柱状图（缺值 gap）：删去纵轴刻度与第一根柱数据标签，Tier 0 第一根柱无值",
      svg: gapSvg,
      fault: "gap(no_ticks+first_label_missing)",
      notes: "用于检验融合规则下 Tier 1 只补缺是否改变输出",
    }),
    synth({
      id: "synth-bar-degraded-rotate",
      spec: degraded.base,
      kind: "synthetic-degraded",
      description: "合成柱状图（降质 rotate 3° + 放大 6%）",
      degradation: degraded.degradation,
    }),
    synth({
      id: "synth-line-clean",
      spec: findSpec("line-002"),
      kind: "synthetic",
      description: "合成折线图（干净）：2016–2021 年销量",
    }),
    synth({
      id: "synth-line-fault",
      spec: findSpec("line-001-fault"),
      kind: "synthetic-fault",
      description: "合成折线图（label_mismatch）：2017 年错误标注 36（真实 71）",
      fault: "label_mismatch",
    }),
    synth({
      id: "synth-pie-clean",
      spec: findSpec("pie-002"),
      kind: "synthetic",
      description: "合成饼图（干净）：2025 年产量结构",
    }),
    synth({
      id: "synth-pie-fault-sum",
      spec: findSpec("pie-001-fault"),
      kind: "synthetic-fault",
      description: "合成饼图（pie_sum）：标注占比合计 112%，与角度不符",
      fault: "pie_sum",
    }),
    synth({
      id: "synth-pie-fault-transfer",
      spec: findSpec("pie-006-fault"),
      kind: "synthetic-fault",
      description: "合成饼图（pie_transfer）：两块间转移占比，合计 100% 但与角度不符",
      fault: "pie_transfer",
    }),
  ];
  if (samples.length < 10) throw new Error(`多样本套件不足 10 例：${samples.length}`);
  const ids = new Set(samples.map((item) => item.id));
  if (ids.size !== samples.length) throw new Error("多样本套件存在重复 id");
  return samples;
}

/* -------------------------------------------------------------------------- */
/* 页面探针回传的数据结构                                                      */
/* -------------------------------------------------------------------------- */

export interface Tier0PointSnapshot {
  index: number;
  label: string | null;
  value: number | null;
  source: string | null;
  flags: string[];
  confidence: number | null;
}

export interface ConflictSnapshot {
  kind: string;
  pointIndex?: number;
  message?: string;
}

export interface Tier0Snapshot {
  ok: boolean;
  error?: string;
  ms: number;
  chartType: string | null;
  points: Tier0PointSnapshot[];
  seriesCount: number;
  verification: string | null;
  confidence: number | null;
  conflicts: ConflictSnapshot[];
  title: string | null;
  xLabel: string | null;
  yLabel: string | null;
  calibrated: boolean;
  timings: { geoMs: number; ocrMs: number; fuseMs: number; totalMs: number } | null;
}

export interface VlmReadingSnapshot {
  index: number;
  label?: string;
  value: number;
  confidence: number;
}

export interface VlmResultSnapshot {
  chartType?: string;
  title?: string;
  axisSemantics?: { x?: string; y?: string };
  readings: VlmReadingSnapshot[];
  /** 模型原始自由文本（仅探针/诊断用，不进入融合）。 */
  rawText?: string;
}

export interface VlmSnapshot {
  status: "ok" | "error" | "unavailable";
  ms: number | null;
  error?: string;
  reason?: string;
  result?: VlmResultSnapshot;
  parseEmpty: boolean;
}

export interface FusionFilledPoint {
  index: number;
  value: number;
  confidence: number;
  label: string | null;
}

export interface FusionSnapshot {
  changed: boolean;
  error?: string;
  filledPoints: FusionFilledPoint[];
  titleAdded: string | null;
  xLabelAdded: string | null;
  yLabelAdded: string | null;
  yUnitAdded: string | null;
  verification: string | null;
  confidence: number | null;
  conflicts: ConflictSnapshot[];
  postPoints: Tier0PointSnapshot[];
}

export interface SampleMeasurement {
  id: string;
  tier0: Tier0Snapshot;
  vlm: VlmSnapshot;
  fusion: FusionSnapshot;
}

export interface ProbeMeta {
  ua: string | null;
  adapter: string | null;
  gpu: boolean;
  modelId: string | null;
  loadStatus: string;
  loadMs: number | null;
  loadReason: string | null;
  headless: boolean;
  profileDir: string;
  remoteHost: string | null;
  generatedAt: string;
  command: string;
}

/* -------------------------------------------------------------------------- */
/* 评分与汇总                                                                  */
/* -------------------------------------------------------------------------- */

export interface ValueScore {
  total: number;
  /** 不计顺序的贪心匹配命中数（对应旧报告的「数值命中金标」）。 */
  hits: number;
  /** 同位置按序命中数（对应旧报告的「按序一致」）。 */
  orderedHits: number;
  /** 金标位置缺值数（含预测点数不足）。 */
  missing: number;
  structureExact: boolean;
  orderedAll: boolean;
}

export function valueMatches(
  pred: number | null | undefined,
  gold: number,
  tolerance: number,
): boolean {
  return typeof pred === "number" && Number.isFinite(pred) && Math.abs(pred - gold) <= tolerance;
}

function greedyHits(
  values: (number | null | undefined)[],
  gold: VlmGoldPoint[],
  tolerance: number,
): number {
  const used = values.map(() => false);
  let hits = 0;
  for (const point of gold) {
    for (let i = 0; i < values.length; i += 1) {
      if (used[i]) continue;
      if (valueMatches(values[i], point.value, tolerance)) {
        used[i] = true;
        hits += 1;
        break;
      }
    }
  }
  return hits;
}

export function scoreValues(
  ordered: (number | null | undefined)[],
  allValues: (number | null | undefined)[],
  gold: VlmGoldPoint[],
  tolerance: number,
  predictedCount: number = ordered.length,
): ValueScore {
  let orderedHits = 0;
  let missing = 0;
  gold.forEach((point, index) => {
    const value = ordered[index];
    if (valueMatches(value, point.value, tolerance)) orderedHits += 1;
    if (typeof value !== "number" || !Number.isFinite(value)) missing += 1;
  });
  const structureExact = predictedCount === gold.length;
  return {
    total: gold.length,
    hits: greedyHits(allValues, gold, tolerance),
    orderedHits,
    missing,
    structureExact,
    orderedAll: structureExact && orderedHits === gold.length,
  };
}

export function scoreTier0Points(
  points: Tier0PointSnapshot[],
  gold: VlmGoldPoint[],
  tolerance: number,
): ValueScore {
  const values = points.map((point) => point.value);
  return scoreValues(values, values, gold, tolerance, points.length);
}

export function scoreVlmReadings(
  readings: VlmReadingSnapshot[],
  gold: VlmGoldPoint[],
  tolerance: number,
): ValueScore {
  const ordered: (number | null)[] = gold.map(() => null);
  for (const reading of readings) {
    if (reading.index >= 0 && reading.index < ordered.length && ordered[reading.index] === null) {
      ordered[reading.index] = reading.value;
    }
  }
  const allValues = readings.map((reading) => reading.value);
  return scoreValues(ordered, allValues, gold, tolerance, readings.length);
}

export interface ScoredSample {
  sample: VlmSuiteSample;
  measurement: SampleMeasurement;
  tier0: ValueScore & {
    ok: boolean;
    error?: string;
    chartTypeCorrect: boolean;
    verification: string | null;
    pointsText: string;
  };
  vlm: ValueScore & {
    status: "ok" | "error" | "unavailable";
    parsed: boolean;
    chartTypeCorrect: boolean | null;
    readingsText: string;
    error?: string;
    title: string | null;
    axisText: string | null;
  };
  fusion: {
    changed: boolean;
    filled: { index: number; value: number; gold: number; hit: boolean; confidence: number }[];
    newErrors: number;
    netGain: number;
    postScore: ValueScore;
    postPointsText: string;
    addedLabels: string[];
    error?: string;
  };
}

export function formatPoints(points: Tier0PointSnapshot[]): string {
  if (points.length === 0) return "∅";
  return points
    .map(
      (point) => `${point.label ?? `#${point.index}`}=${point.value === null ? "∅" : point.value}`,
    )
    .join("、");
}

export function formatReadings(readings: VlmReadingSnapshot[]): string {
  if (readings.length === 0) return "∅";
  return readings
    .map((reading) => `${reading.label ?? `#${reading.index}`}=${reading.value}`)
    .join("、");
}

export function scoreSample(sample: VlmSuiteSample, measurement: SampleMeasurement): ScoredSample {
  const gold = sample.gold.points;
  const tolerance = sample.valueTolerance;
  const tier0Score = scoreTier0Points(measurement.tier0.points, gold, tolerance);
  const tier0 = {
    ...tier0Score,
    ok: measurement.tier0.ok,
    ...(measurement.tier0.error ? { error: measurement.tier0.error } : {}),
    chartTypeCorrect: measurement.tier0.chartType === sample.gold.chartType,
    verification: measurement.tier0.verification,
    pointsText: formatPoints(measurement.tier0.points),
  };

  const vlmResult = measurement.vlm.result;
  const vlmScore =
    measurement.vlm.status === "ok" && vlmResult
      ? scoreVlmReadings(vlmResult.readings, gold, tolerance)
      : {
          total: gold.length,
          hits: 0,
          orderedHits: 0,
          missing: gold.length,
          structureExact: false,
          orderedAll: false,
        };
  const vlmParsed = measurement.vlm.status === "ok" && !measurement.vlm.parseEmpty;
  const vlm = {
    ...vlmScore,
    status: measurement.vlm.status,
    parsed: vlmParsed,
    chartTypeCorrect:
      measurement.vlm.status === "ok" && vlmResult?.chartType !== undefined
        ? vlmResult.chartType === sample.gold.chartType
        : null,
    readingsText:
      measurement.vlm.status === "ok" && vlmResult
        ? formatReadings(vlmResult.readings)
        : measurement.vlm.status === "unavailable"
          ? `不可用（${measurement.vlm.reason ?? "未知原因"}）`
          : `错误（${measurement.vlm.error ?? "未知错误"}）`,
    ...(measurement.vlm.error ? { error: measurement.vlm.error } : {}),
    title: vlmResult?.title ?? null,
    axisText:
      vlmResult?.axisSemantics && (vlmResult.axisSemantics.x || vlmResult.axisSemantics.y)
        ? `x=${vlmResult.axisSemantics.x ?? "—"} / y=${vlmResult.axisSemantics.y ?? "—"}`
        : null,
  };

  const fusionSnap = measurement.fusion;
  const filled = fusionSnap.filledPoints.map((point) => {
    const goldPoint = gold[point.index];
    const goldValue = goldPoint?.value ?? Number.NaN;
    return {
      index: point.index,
      value: point.value,
      gold: goldValue,
      hit: goldPoint !== undefined && valueMatches(point.value, goldValue, tolerance),
      confidence: point.confidence,
    };
  });
  const postPoints = fusionSnap.changed ? fusionSnap.postPoints : measurement.tier0.points;
  const postScore = scoreTier0Points(postPoints, gold, tolerance);
  const addedLabels: string[] = [];
  if (fusionSnap.titleAdded) addedLabels.push(`标题=${fusionSnap.titleAdded}`);
  if (fusionSnap.xLabelAdded) addedLabels.push(`x轴=${fusionSnap.xLabelAdded}`);
  if (fusionSnap.yLabelAdded) addedLabels.push(`y轴=${fusionSnap.yLabelAdded}`);
  if (fusionSnap.yUnitAdded) addedLabels.push(`单位=${fusionSnap.yUnitAdded}`);
  const fusion = {
    changed: fusionSnap.changed,
    filled,
    newErrors: filled.filter((point) => !point.hit).length,
    netGain: postScore.orderedHits - tier0Score.orderedHits,
    postScore,
    postPointsText: formatPoints(postPoints),
    addedLabels,
    ...(fusionSnap.error ? { error: fusionSnap.error } : {}),
  };

  return { sample, measurement, tier0, vlm, fusion };
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  const low = sorted[mid - 1] ?? 0;
  const high = sorted[mid] ?? 0;
  return Math.round((low + high) / 2);
}

/** 最近秩法 P90（小样本下避免插值产生不存在的耗时）。 */
export function percentile90(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil(0.9 * sorted.length));
  return sorted[Math.min(sorted.length - 1, rank - 1)] ?? null;
}

/** 原始输出摘要：折叠换行并截断，供报告显示模型乱码/非 JSON 证据。 */
export function rawSnippet(raw: string | undefined, maxLength = 80): string {
  if (!raw) return "∅";
  const folded = raw.replace(/\s+/g, " ").trim();
  if (folded.length === 0) return "（空串）";
  return folded.length > maxLength ? `${folded.slice(0, maxLength)}…` : folded;
}

export interface VlmReportSummary {
  sampleCount: number;
  totalGold: number;
  tier0: {
    okCount: number;
    classCorrect: number;
    structureExact: number;
    hits: number;
    orderedHits: number;
    orderedAll: number;
    verification: Record<string, number>;
    medianMs: number | null;
    p90Ms: number | null;
  };
  vlm: {
    statusCounts: { ok: number; error: number; unavailable: number };
    parsedCount: number;
    parseEmptyCount: number;
    readingsEmptyCount: number;
    structureExact: number;
    classCorrect: number;
    hits: number;
    orderedHits: number;
    orderedAll: number;
    medianMs: number | null;
    p90Ms: number | null;
  };
  fusion: {
    changedCount: number;
    filledCount: number;
    filledHits: number;
    newErrors: number;
    netGain: number;
    postHits: number;
    postOrderedHits: number;
    fallbackCount: number;
  };
  failures: string[];
  worstSamples: { id: string; note: string }[];
}

export function summarizeScored(scored: ScoredSample[]): VlmReportSummary {
  const totalGold = scored.reduce((sum, item) => sum + item.sample.gold.points.length, 0);
  const verification: Record<string, number> = {};
  for (const item of scored) {
    const status = item.tier0["verification"];
    const key = status ?? "none";
    verification[key] = (verification[key] ?? 0) + 1;
  }
  const tier0Times = scored
    .filter((item) => item.measurement.tier0.ok)
    .map((item) => item.measurement.tier0.ms);
  const vlmTimes = scored
    .filter(
      (item) => item.measurement.vlm.status === "ok" && typeof item.measurement.vlm.ms === "number",
    )
    .map((item) => item.measurement.vlm.ms as number);

  const statusCounts = { ok: 0, error: 0, unavailable: 0 };
  let parsedCount = 0;
  let parseEmptyCount = 0;
  let readingsEmptyCount = 0;
  let vlmStructureExact = 0;
  let vlmClassCorrect = 0;
  let vlmHits = 0;
  let vlmOrderedHits = 0;
  let vlmOrderedAll = 0;
  for (const item of scored) {
    statusCounts[item.measurement.vlm.status] += 1;
    if (item.vlm.parsed) parsedCount += 1;
    if (item.measurement.vlm.status === "ok" && item.measurement.vlm.parseEmpty) {
      parseEmptyCount += 1;
    }
    if ((item.measurement.vlm.result?.readings.length ?? 0) === 0) readingsEmptyCount += 1;
    if (item.vlm.structureExact) vlmStructureExact += 1;
    if (item.vlm.chartTypeCorrect === true) vlmClassCorrect += 1;
    vlmHits += item.vlm.hits;
    vlmOrderedHits += item.vlm.orderedHits;
    if (item.vlm.orderedAll) vlmOrderedAll += 1;
  }

  const tier0Ok = scored.filter((item) => item.tier0.ok);
  const fusion = {
    changedCount: scored.filter((item) => item.fusion.changed).length,
    filledCount: scored.reduce((sum, item) => sum + item.fusion.filled.length, 0),
    filledHits: scored.reduce(
      (sum, item) => sum + item.fusion.filled.filter((point) => point.hit).length,
      0,
    ),
    newErrors: scored.reduce((sum, item) => sum + item.fusion.newErrors, 0),
    netGain: scored.reduce((sum, item) => sum + item.fusion.netGain, 0),
    postHits: scored.reduce((sum, item) => sum + item.fusion.postScore.hits, 0),
    postOrderedHits: scored.reduce((sum, item) => sum + item.fusion.postScore.orderedHits, 0),
    fallbackCount: statusCounts.error + statusCounts.unavailable,
  };

  const failures: string[] = [];
  for (const item of scored) {
    const id = item.sample.id;
    if (!item.tier0.ok) failures.push(`${id}: Tier 0 失败（${item.tier0.error ?? "未知错误"}）`);
    if (item.measurement.vlm.status !== "ok") {
      const detail =
        item.measurement.vlm.status === "unavailable"
          ? item.measurement.vlm.reason
          : item.measurement.vlm.error;
      failures.push(
        `${id}: VLM ${item.measurement.vlm.status}（${detail ?? "无详情"}），已静默回退 Tier 0`,
      );
    } else if (item.measurement.vlm.parseEmpty) {
      failures.push(
        `${id}: VLM 输出解析为空（原始输出 \`${rawSnippet(item.measurement.vlm.result?.rawText)}\`），已静默回退 Tier 0`,
      );
    }
    if (item.fusion.newErrors > 0) {
      failures.push(
        `${id}: 补缺 ${item.fusion.newErrors} 条未命中金标（${item.fusion.filled
          .filter((point) => !point.hit)
          .map((point) => `#${point.index}=${point.value}≠${point.gold}`)
          .join("、")}）`,
      );
    }
  }

  const worstSamples = [...scored]
    .sort((a, b) => {
      const rateA = a.sample.gold.points.length
        ? a.vlm.orderedHits / a.sample.gold.points.length
        : 0;
      const rateB = b.sample.gold.points.length
        ? b.vlm.orderedHits / b.sample.gold.points.length
        : 0;
      if (rateA !== rateB) return rateA - rateB;
      return a.sample.id.localeCompare(b.sample.id);
    })
    .slice(0, 5)
    .map((item) => ({
      id: item.sample.id,
      note: `Tier 0 按序 ${item.tier0.orderedHits}/${item.tier0.total}，Tier 1 按序 ${item.vlm.orderedHits}/${item.vlm.total}（${item.vlm.status === "ok" ? "已解析" : "无输出"}）；${item.sample.description}`,
    }));

  return {
    sampleCount: scored.length,
    totalGold,
    tier0: {
      okCount: tier0Ok.length,
      classCorrect: scored.filter((item) => item.tier0.chartTypeCorrect).length,
      structureExact: scored.filter((item) => item.tier0.structureExact).length,
      hits: scored.reduce((sum, item) => sum + item.tier0.hits, 0),
      orderedHits: scored.reduce((sum, item) => sum + item.tier0.orderedHits, 0),
      orderedAll: scored.filter((item) => item.tier0.orderedAll).length,
      verification,
      medianMs: median(tier0Times),
      p90Ms: percentile90(tier0Times),
    },
    vlm: {
      statusCounts,
      parsedCount,
      parseEmptyCount,
      readingsEmptyCount,
      structureExact: vlmStructureExact,
      classCorrect: vlmClassCorrect,
      hits: vlmHits,
      orderedHits: vlmOrderedHits,
      orderedAll: vlmOrderedAll,
      medianMs: median(vlmTimes),
      p90Ms: percentile90(vlmTimes),
    },
    fusion,
    failures,
    worstSamples,
  };
}
