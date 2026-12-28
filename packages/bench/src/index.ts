import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ChartType } from "@chartear/ir";

/** 手册 §20：评测指标（初赛目标见手册 §20.2）。 */
export interface BenchMetrics {
  classificationAccuracy: number;
  structureExactMatch: number;
  valueRelativeErrorMedian: number;
  valueRelativeErrorP90: number;
  conflictRecall: number;
  conflictFalsePositiveRate: number;
  qaAccuracy: number;
}

export interface BenchFailure {
  caseId: string;
  reason: string;
}

export type BenchPipeline = "skeleton" | "real";

/** 单一图型的细分指标（真实跑分报告中按图型列出）。 */
export interface BenchTypeBreakdown {
  total: number;
  /** 注入故障图例数（为 0 时召回率不适用）。 */
  faultCases?: number;
  classificationAccuracy: number;
  structureExactMatch: number;
  valueRelativeErrorMedian: number;
  valueRelativeErrorP90: number;
  conflictRecall: number;
  conflictFalsePositiveRate: number;
  qaAccuracy: number;
}

export interface BenchReport {
  generatedAt: string;
  totalCases: number;
  metrics: BenchMetrics;
  /** 必须列出的最差案例（手册 §20.4：不隐藏失败样本）。 */
  failures: BenchFailure[];
  /** 展示用数据集路径（相对仓库根，骨架阶段标注为样例集）。 */
  dataset?: string;
  /** 数据说明/免责声明。 */
  note?: string;
  /** 管线类型：skeleton=读取预存预测；real=真实管线现场跑分。 */
  pipeline?: BenchPipeline;
  /** 未通过的案例总数（failures 仅列最差 5 条）。 */
  failingCases?: number;
  /** 失败类型分布（按原因类别计数）。 */
  failureCounts?: { category: string; count: number }[];
  /** 按金标图型细分的指标。 */
  byChartType?: Partial<Record<ChartType, BenchTypeBreakdown>>;
  /** 混淆矩阵：gold.chartType → 预测 chartType（未产出记 none）→ 数量。 */
  confusion?: Record<string, Record<string, number>>;
  /** 真实管线单例耗时（毫秒，取自 case.durationMs）。 */
  timingMedianMs?: number;
  timingP90Ms?: number;
  /** 已知缺陷/局限（真实跑分由 runner 传入）。 */
  knownIssues?: string[];
  /** 注入故障图例数（为 0 时冲突检出召回不适用）。 */
  faultCases?: number;
  /** 复现命令（报告头部展示，缺省按管线类型推断）。 */
  command?: string;
}

export interface BenchOptions {
  datasetDir: string;
  output: string;
  limit?: number;
  /** false 时不写报告文件（测试/试跑用）；默认 true。 */
  write?: boolean;
  pipeline?: BenchPipeline;
}

export interface BenchPoint {
  label?: string;
  /** null 表示管线未能读出该点数值（按最大误差计）。 */
  value: number | null;
}

export interface BenchChart {
  chartType: ChartType;
  points: BenchPoint[];
}

export interface BenchPrediction extends BenchChart {
  /** 是否上报了核验冲突（用于故障召回/误报统计）。 */
  conflictReported?: boolean;
}

export interface BenchQa {
  question: string;
  expected: string;
  answered: string | null;
}

/**
 * 骨架阶段的数据集格式：每例含金标、预存预测与可选问答。
 * W2–W3 接入真实管线后由 runner 现场产出 prediction，格式保持不变。
 */
export interface BenchCase {
  id: string;
  gold: BenchChart;
  /** 待测管线输出；null 表示未产出。 */
  prediction: BenchPrediction | null;
  /** 是否注入故障（标签遮挡、刻度异常等），用于冲突召回/误报。 */
  faultInjected?: boolean;
  qa?: BenchQa;
  /** 真实管线单例耗时（毫秒）。 */
  durationMs?: number;
}

export interface BenchDataset {
  name?: string;
  note?: string;
  cases: BenchCase[];
}

const PKG_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = resolve(PKG_ROOT, "../..");

export const DEFAULT_DATASET_DIR = "packages/bench/datasets/skeleton";
export const DEFAULT_REAL_DATASET_DIR = "packages/bench/datasets/synthetic-300";
export const DEFAULT_REPORT_PATH = "docs/bench.md";
const DEFAULT_DATASET_ABS = join(REPO_ROOT, "packages/bench/datasets/skeleton");
const DEFAULT_REPORT_ABS = join(REPO_ROOT, "docs/bench.md");
const VALUE_ERROR_THRESHOLD = 0.08;
const MAX_FAILURES = 5;
const FAILURE_CATEGORIES: readonly (readonly [string, string])[] = [
  ["未产出预测", "未产出预测"],
  ["图型判定错误", "图型判定错误"],
  ["结构不一致", "结构不一致"],
  ["数值偏差", "数值偏差"],
  ["故障漏报", "注入故障未报冲突"],
  ["正常图误报", "正常图误报冲突"],
  ["问答不一致", "问答不一致"],
];
const CHART_TYPE_NAMES: Record<ChartType, string> = {
  bar: "柱状图",
  line: "折线图",
  pie: "饼图",
  unknown: "未识别",
};
const CHART_TYPES: readonly ChartType[] = ["bar", "line", "pie", "unknown"];

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function percentileNearestRank(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[index] ?? 0;
}

function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

function sameLabels(gold: BenchPoint[], prediction: BenchPoint[]): boolean {
  if (gold.length !== prediction.length) return false;
  return gold.every((point, i) => (point.label ?? null) === (prediction[i]?.label ?? null));
}

function relativeError(gold: number, predicted: number | null): number {
  if (predicted === null || !Number.isFinite(predicted)) return 1;
  return Math.abs(predicted - gold) / Math.max(Math.abs(gold), 1e-9);
}

interface Tally {
  total: number;
  classified: number;
  structureMatched: number;
  faultTotal: number;
  faultHit: number;
  cleanTotal: number;
  cleanFalsePositive: number;
  qaTotal: number;
  qaHit: number;
  errors: number[];
}

function emptyTally(): Tally {
  return {
    total: 0,
    classified: 0,
    structureMatched: 0,
    faultTotal: 0,
    faultHit: 0,
    cleanTotal: 0,
    cleanFalsePositive: 0,
    qaTotal: 0,
    qaHit: 0,
    errors: [],
  };
}

function metricsFromTally(t: Tally): BenchMetrics {
  const sortedErrors = [...t.errors].sort((a, b) => a - b);
  return {
    classificationAccuracy: t.total === 0 ? 0 : round4(t.classified / t.total),
    structureExactMatch: t.total === 0 ? 0 : round4(t.structureMatched / t.total),
    valueRelativeErrorMedian: round4(median(sortedErrors)),
    valueRelativeErrorP90: round4(percentileNearestRank(sortedErrors, 0.9)),
    conflictRecall: t.faultTotal === 0 ? 0 : round4(t.faultHit / t.faultTotal),
    conflictFalsePositiveRate: t.cleanTotal === 0 ? 0 : round4(t.cleanFalsePositive / t.cleanTotal),
    qaAccuracy: t.qaTotal === 0 ? 0 : round4(t.qaHit / t.qaTotal),
  };
}

function typeBreakdown(t: Tally): BenchTypeBreakdown {
  const m = metricsFromTally(t);
  return { total: t.total, faultCases: t.faultTotal, ...m };
}

function hasCategory(reasons: string[], category: string): boolean {
  return reasons.some((reason) => reason.startsWith(category));
}

/** 纯函数：由金标/预测对计算指标与失败清单（骨架阶段指标口径见手册 §20.2）。 */
export function computeBenchReport(
  cases: BenchCase[],
  meta?: {
    dataset?: string;
    note?: string;
    pipeline?: BenchPipeline;
    knownIssues?: string[];
    command?: string;
  },
): BenchReport {
  const total = cases.length;
  const overall = emptyTally();
  const byTypeTally = new Map<ChartType, Tally>();
  const confusion: Record<string, Record<string, number>> = {};
  const failureCounters = new Map<string, number>();
  const durations: number[] = [];
  const ranked: { failure: BenchFailure; worstError: number; order: number }[] = [];

  cases.forEach((benchCase, order) => {
    const { gold, prediction } = benchCase;
    const reasons: string[] = [];
    let worstError = 0;
    overall.total += 1;
    const typeTally = byTypeTally.get(gold.chartType) ?? emptyTally();
    typeTally.total += 1;
    if (typeof benchCase.durationMs === "number" && Number.isFinite(benchCase.durationMs)) {
      durations.push(benchCase.durationMs);
    }

    const predictedKey = prediction ? prediction.chartType : "none";
    const row = confusion[gold.chartType] ?? {};
    row[predictedKey] = (row[predictedKey] ?? 0) + 1;
    confusion[gold.chartType] = row;

    if (prediction) {
      if (prediction.chartType === gold.chartType) {
        overall.classified += 1;
        typeTally.classified += 1;
      } else {
        reasons.push(`图型判定错误：金标 ${gold.chartType}，预测 ${prediction.chartType}`);
      }

      const sameCount = gold.points.length === prediction.points.length;
      const labelsOk = sameLabels(gold.points, prediction.points);
      if (prediction.chartType === gold.chartType && sameCount && labelsOk) {
        overall.structureMatched += 1;
        typeTally.structureMatched += 1;
      } else if (prediction.chartType === gold.chartType && (!sameCount || !labelsOk)) {
        reasons.push(
          !sameCount
            ? `结构不一致：金标 ${gold.points.length} 点，预测 ${prediction.points.length} 点`
            : "结构不一致：标签未对齐",
        );
      }

      prediction.points.forEach((point, i) => {
        const goldPoint = gold.points[i];
        if (!goldPoint || goldPoint.value === null) return;
        const err = relativeError(goldPoint.value, point.value);
        overall.errors.push(err);
        typeTally.errors.push(err);
        if (err > worstError) worstError = err;
        if (err > VALUE_ERROR_THRESHOLD) {
          const shown = point.value === null ? "未读出" : `${point.value}`;
          reasons.push(
            `数值偏差 ${(err * 100).toFixed(1)}%：第 ${i + 1} 点金标 ${goldPoint.value}，预测 ${shown}`,
          );
        }
      });
    } else {
      reasons.push("未产出预测");
    }

    if (benchCase.faultInjected) {
      overall.faultTotal += 1;
      typeTally.faultTotal += 1;
      if (prediction?.conflictReported === true) {
        overall.faultHit += 1;
        typeTally.faultHit += 1;
      } else {
        reasons.push("注入故障未报冲突");
      }
    } else {
      overall.cleanTotal += 1;
      typeTally.cleanTotal += 1;
      if (prediction?.conflictReported === true) {
        overall.cleanFalsePositive += 1;
        typeTally.cleanFalsePositive += 1;
        reasons.push("正常图误报冲突");
      }
    }

    if (benchCase.qa) {
      const answered = benchCase.qa.answered?.trim() ?? "";
      overall.qaTotal += 1;
      typeTally.qaTotal += 1;
      if (answered === benchCase.qa.expected.trim()) {
        overall.qaHit += 1;
        typeTally.qaHit += 1;
      } else {
        reasons.push(
          `问答不一致：问「${benchCase.qa.question}」，期望「${benchCase.qa.expected}」，实际「${answered || "未回答"}」`,
        );
      }
    }

    byTypeTally.set(gold.chartType, typeTally);

    if (reasons.length > 0) {
      for (const [category, prefix] of FAILURE_CATEGORIES) {
        if (hasCategory(reasons, prefix)) {
          failureCounters.set(category, (failureCounters.get(category) ?? 0) + 1);
        }
      }
      ranked.push({
        failure: { caseId: benchCase.id, reason: reasons.join("；") },
        worstError,
        order,
      });
    }
  });

  ranked.sort((a, b) => b.worstError - a.worstError || a.order - b.order);
  const failures = ranked.slice(0, MAX_FAILURES).map((r) => r.failure);
  const sortedDurations = [...durations].sort((a, b) => a - b);

  const report: BenchReport = {
    generatedAt: new Date().toISOString(),
    totalCases: total,
    faultCases: overall.faultTotal,
    metrics: metricsFromTally(overall),
    failures,
    failingCases: ranked.length,
    failureCounts: [...failureCounters.entries()]
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category)),
    confusion,
  };
  if (meta?.dataset) report.dataset = meta.dataset;
  if (meta?.note) report.note = meta.note;
  if (meta?.pipeline) report.pipeline = meta.pipeline;
  if (meta?.knownIssues?.length) report.knownIssues = meta.knownIssues;
  if (meta?.command) report.command = meta.command;
  if (byTypeTally.size > 0) {
    const byChartType: Partial<Record<ChartType, BenchTypeBreakdown>> = {};
    for (const [type, tally] of byTypeTally) byChartType[type] = typeBreakdown(tally);
    report.byChartType = byChartType;
  }
  if (sortedDurations.length > 0) {
    report.timingMedianMs = Math.round(median(sortedDurations));
    report.timingP90Ms = Math.round(percentileNearestRank(sortedDurations, 0.9));
  }
  return report;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseChart(value: unknown, path: string): BenchChart {
  if (!isRecord(value)) throw new Error(`数据集格式错误：${path} 不是对象`);
  const chartType = value.chartType;
  if (typeof chartType !== "string" || !CHART_TYPES.includes(chartType as ChartType)) {
    throw new Error(`数据集格式错误：${path}.chartType 非法`);
  }
  if (!Array.isArray(value.points)) throw new Error(`数据集格式错误：${path}.points 不是数组`);
  const points: BenchPoint[] = value.points.map((point, i) => {
    if (!isRecord(point)) {
      throw new Error(`数据集格式错误：${path}.points[${i}] 不是对象`);
    }
    const rawValue = point.value;
    if (rawValue !== null && (typeof rawValue !== "number" || !Number.isFinite(rawValue))) {
      throw new Error(`数据集格式错误：${path}.points[${i}].value 必须是有限数字或 null`);
    }
    const parsed: BenchPoint = { value: rawValue };
    if (typeof point.label === "string") parsed.label = point.label;
    return parsed;
  });
  return { chartType: chartType as ChartType, points };
}

/** 校验并归一化数据集 JSON（骨架格式）。 */
export function parseDataset(raw: unknown): BenchDataset {
  if (!isRecord(raw)) throw new Error("数据集格式错误：顶层必须是对象");
  if (!Array.isArray(raw.cases)) throw new Error("数据集格式错误：缺少 cases 数组");
  if (raw.cases.length === 0) throw new Error("数据集格式错误：cases 为空");
  const seen = new Set<string>();
  const cases: BenchCase[] = raw.cases.map((item, i) => {
    if (!isRecord(item)) throw new Error(`数据集格式错误：cases[${i}] 不是对象`);
    const id = item.id;
    if (typeof id !== "string" || id.trim() === "") {
      throw new Error(`数据集格式错误：cases[${i}].id 必须是非空字符串`);
    }
    if (seen.has(id)) throw new Error(`数据集格式错误：重复的 id「${id}」`);
    seen.add(id);

    const benchCase: BenchCase = {
      id,
      gold: parseChart(item.gold, `cases[${i}].gold`),
      prediction: null,
    };
    if (item.prediction !== null && item.prediction !== undefined) {
      const chart = parseChart(item.prediction, `cases[${i}].prediction`);
      const conflictRaw = isRecord(item.prediction) ? item.prediction.conflictReported : undefined;
      benchCase.prediction = conflictRaw === true ? { ...chart, conflictReported: true } : chart;
    }
    if (item.faultInjected === true) benchCase.faultInjected = true;
    if (typeof item.durationMs === "number" && Number.isFinite(item.durationMs)) {
      benchCase.durationMs = item.durationMs;
    }
    if (isRecord(item.qa)) {
      const { question, expected, answered } = item.qa;
      if (typeof question !== "string" || typeof expected !== "string") {
        throw new Error(`数据集格式错误：cases[${i}].qa 需要 question 与 expected 字符串`);
      }
      benchCase.qa = {
        question,
        expected,
        answered: typeof answered === "string" ? answered : null,
      };
    }
    return benchCase;
  });
  const dataset: BenchDataset = { cases };
  if (typeof raw.name === "string") dataset.name = raw.name;
  if (typeof raw.note === "string") dataset.note = raw.note;
  return dataset;
}

/** 读取 `<datasetDir>/cases.json` 并校验。 */
export async function loadDataset(datasetDir: string): Promise<BenchDataset> {
  const file = join(datasetDir, "cases.json");
  let text: string;
  try {
    text = await readFile(file, "utf-8");
  } catch {
    throw new Error(`评测数据集不存在：${file}（需要 cases.json）`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`评测数据集不是合法 JSON：${file}（${String(error)}）`);
  }
  return parseDataset(raw);
}

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function relativeForDisplay(target: string): string {
  const rel = relative(REPO_ROOT, target);
  return rel && !rel.startsWith("..") && !isAbsolute(rel) ? rel : target;
}

function chartTypeName(type: string): string {
  return CHART_TYPE_NAMES[type as ChartType] ?? (type === "none" ? "未产出" : type);
}

/** 生成 Markdown 报告（手册 §20.4）；骨架阶段明确标注样例数据来源。 */
export function renderBenchMarkdown(report: BenchReport): string {
  const m = report.metrics;
  const isReal = report.pipeline === "real";
  const dataset = report.dataset ?? (isReal ? DEFAULT_REAL_DATASET_DIR : DEFAULT_DATASET_DIR);
  const lines: string[] = [
    `# 评测报告（${isReal ? "真实管线" : "骨架基线"}）`,
    "",
    `> 数据来源：\`${dataset}\`（共 ${report.totalCases} 例）。`,
    `> 生成时间：${report.generatedAt}；复现命令：\`${report.command ?? (isReal ? "pnpm bench:real" : "pnpm bench")}\`。`,
  ];
  if (report.note) lines.push(`> 说明：${report.note}`);
  lines.push(
    isReal
      ? "> 口径：每张合成图在无头 Chromium 中栅格化后走真实管线（几何 + Tesseract OCR → 融合 → 核验 → 规则问答），预测现场产出；不启用 Tier 1 VLM，也不含真实翻拍样本。"
      : "> 口径：骨架阶段读取预存预测，只验证「数据集 → 指标 → 报告」链路；正式指标待 W3 接入真实管线与 300 张合成集后重跑。",
    "",
  );
  if (report.timingMedianMs !== undefined) {
    const p90 = report.timingP90Ms !== undefined ? `，P90 ${report.timingP90Ms} ms` : "";
    lines.push(
      `> 单例耗时（客户端，含几何 + OCR + 融合 + 核验 + 问答）：中位 ${report.timingMedianMs} ms${p90}。`,
      "",
    );
  }
  lines.push(
    "## 指标",
    "",
    "| 指标 | 数值 | 初赛目标（手册 §20.2） |",
    "| --- | --- | --- |",
    `| 分类准确率 | ${percent(m.classificationAccuracy)} | ≥ 95% |`,
    `| 结构完全匹配率 | ${percent(m.structureExactMatch)} | ≥ 85% |`,
    `| 数值相对误差（中位） | ${percent(m.valueRelativeErrorMedian)} | ≤ 3% |`,
    `| 数值相对误差（P90） | ${percent(m.valueRelativeErrorP90)} | ≤ 8% |`,
    `| 冲突检出召回 | ${report.faultCases === 0 ? "不适用（无注入故障）" : percent(m.conflictRecall)} | ≥ 80% |`,
    `| 冲突误报率 | ${percent(m.conflictFalsePositiveRate)} | ≤ 10% |`,
    `| 规则问答准确率 | ${percent(m.qaAccuracy)} | ≥ 90% |`,
    "",
  );

  if (report.byChartType) {
    const rows = (["bar", "line", "pie", "unknown"] as ChartType[])
      .map((type) => ({ type, item: report.byChartType?.[type] }))
      .filter((entry): entry is { type: ChartType; item: BenchTypeBreakdown } =>
        Boolean(entry.item),
      );
    if (rows.length > 0) {
      lines.push(
        "## 按图型细分",
        "",
        "| 图型 | 例数 | 分类准确率 | 结构完全匹配率 | 数值误差中位 | 数值误差 P90 | 冲突召回 | 冲突误报率 | 问答准确率 |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      );
      for (const { type, item } of rows) {
        lines.push(
          `| ${chartTypeName(type)} | ${item.total} | ${percent(item.classificationAccuracy)} | ${percent(item.structureExactMatch)} | ${percent(item.valueRelativeErrorMedian)} | ${percent(item.valueRelativeErrorP90)} | ${item.faultCases === 0 ? "—" : percent(item.conflictRecall)} | ${percent(item.conflictFalsePositiveRate)} | ${percent(item.qaAccuracy)} |`,
        );
      }
      lines.push("");
    }
  }

  if (report.confusion) {
    const goldKeys = (["bar", "line", "pie", "unknown"] as ChartType[]).filter(
      (type) => report.confusion?.[type] !== undefined,
    );
    const predKeys = ["bar", "line", "pie", "unknown", "none"].filter((key) =>
      goldKeys.some((gold) => (report.confusion?.[gold]?.[key] ?? 0) > 0),
    );
    if (goldKeys.length > 0 && predKeys.length > 0) {
      lines.push(
        "## 混淆矩阵（行=金标，列=预测）",
        "",
        `| 金标 \\ 预测 | ${predKeys.map(chartTypeName).join(" | ")} |`,
        `| --- | ${predKeys.map(() => "---").join(" | ")} |`,
      );
      for (const gold of goldKeys) {
        const cells = predKeys.map((key) => String(report.confusion?.[gold]?.[key] ?? 0));
        lines.push(`| ${chartTypeName(gold)} | ${cells.join(" | ")} |`);
      }
      lines.push("");
    }
  }

  lines.push(`## 失败案例（最多 ${MAX_FAILURES} 条）`, "");
  if (report.failures.length === 0) {
    lines.push("无失败案例。");
  } else {
    if (report.failureCounts && report.failureCounts.length > 0) {
      const summary = report.failureCounts
        .map((item) => `${item.category} ${item.count} 例`)
        .join("、");
      const failing = report.failingCases !== undefined ? `共 ${report.failingCases} 例` : "分布";
      lines.push(`> ${failing}未通过；${summary}（单例可同时命中多项）。`, "");
    }
    lines.push("| 案例 | 原因 |", "| --- | --- |");
    for (const failure of report.failures) {
      lines.push(`| \`${failure.caseId}\` | ${failure.reason.replace(/\|/g, "\\|")} |`);
    }
  }

  lines.push("", "## 已知缺陷", "");
  if (report.knownIssues && report.knownIssues.length > 0) {
    for (const issue of report.knownIssues) lines.push(`- ${issue}`);
  } else {
    lines.push("- 样例集仅 6 例且预测为预存输出，不能作为准确率声明。");
  }
  return `${lines.join("\n")}\n`;
}

export interface ResolvedBenchPaths {
  datasetDir: string;
  output: string;
}

/** 相对路径按当前工作目录解析；缺省值固定指向仓库内样例集与 docs/bench.md。 */
/** 相对路径先按当前目录解析，不存在时再按仓库根解析（`pnpm bench` 的 cwd 是 packages/bench）。 */
function resolveInput(input: string): string {
  const fromCwd = resolve(process.cwd(), input);
  if (isAbsolute(input) || existsSync(fromCwd)) return fromCwd;
  const fromRoot = resolve(REPO_ROOT, input);
  return existsSync(fromRoot) ? fromRoot : fromCwd;
}

export function resolveBenchPaths(options: Partial<BenchOptions> = {}): ResolvedBenchPaths {
  return {
    datasetDir: options.datasetDir ? resolveInput(options.datasetDir) : DEFAULT_DATASET_ABS,
    output: options.output ? resolveInput(options.output) : DEFAULT_REPORT_ABS,
  };
}

/** 读取数据集 → 计算指标 → 写出 Markdown 报告（骨架阶段；W2 接合成集生成器与真实 runner）。 */
export async function runBench(options: Partial<BenchOptions> = {}): Promise<BenchReport> {
  const paths = resolveBenchPaths(options);
  const dataset = await loadDataset(paths.datasetDir);
  const limit = options.limit;
  if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0)) {
    throw new Error(`--limit 必须是正整数，收到：${limit}`);
  }
  const cases = limit !== undefined ? dataset.cases.slice(0, limit) : dataset.cases;
  const report = computeBenchReport(cases, {
    dataset: relativeForDisplay(paths.datasetDir),
    command: options.pipeline === "real" ? "pnpm bench:real" : "pnpm bench",
    note: dataset.note ?? (dataset.name ? `数据集：${dataset.name}` : undefined),
    pipeline: options.pipeline ?? "skeleton",
  });
  if (options.write !== false) {
    await mkdir(dirname(paths.output), { recursive: true });
    await writeFile(paths.output, renderBenchMarkdown(report), "utf-8");
  }
  return report;
}

export * from "./synthetic";
export * from "./degraded";
