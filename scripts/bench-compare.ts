import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium, type Browser, type Page } from "playwright-core";
import { findChromium } from "./lib/chromium";
import {
  computeBenchReport,
  generateDegradedTasks,
  generateSyntheticCases,
  renderSyntheticSvg,
  type BenchCase,
  type BenchChart,
  type BenchPrediction,
  type DegradationKind,
} from "@chartear/bench";
import type { ChartType } from "@chartear/ir";

/**
 * 手册 §20.3 对照实验：同一批图、同一管线，跑「有核验层 vs 无核验层」，
 * 并按干净图/故障图、合成集/降质集拆分召回、误报、置信度与误差分布。
 * 结果写 docs/bench-compare.md；加 --archive 时同时归档到 docs/bench/v<版本号>.md。
 */

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VITE_BIN = join(REPO_ROOT, "apps/web/node_modules/vite/bin/vite.js");

const HELP = `听图 ChartEar 对照实验（手册 §20.3）

用法：pnpm bench:compare [选项]

流程：启动 Vite dev → 无头 Chromium 打开 bench.html，
对合成集 300 例与降质集 60 例各跑两遍真实管线：
  有核验层（默认，含核验驱动复核与冲突报告）
  无核验层（analyzeChart({ verification: false })，只做几何+OCR→融合）
比较数值误差、冲突召回/误报、冲突可解释率、置信度与按退化类型的误差分布。

选项：
  --concurrency <n>   并行页面数（默认 3）
  --port <n>          Vite 端口（默认自动选空闲端口）
  --out <file>        报告输出路径，默认 docs/bench-compare.md
  --no-write          只打印指标，不写报告
  --archive           另写 docs/bench/v<版本号>.md（合并 bench.md / bench-degraded.md / 本报告）
  --archive-only      不跑评测，仅用已有三份报告重新生成 docs/bench/v<版本号>.md
  -h, --help          显示帮助

前置：已安装 Chromium 且已拉取 OCR 资源（同 pnpm bench:real）。`;

interface Task {
  id: string;
  gold: BenchChart;
  fault?: string;
  qa: { question: string; expected: string };
  svg: string;
  degradation?: DegradationKind;
}

interface ConflictDto {
  kind: string;
  pointIndex?: number;
  message: string;
}

interface RunResult {
  ok: boolean;
  ms: number;
  prediction: {
    chartType: string;
    points: { label: string | null; value: number | null }[];
    conflictReported: boolean;
  } | null;
  answered: string | null;
  verification: string | null;
  confidence: number | null;
  conflicts?: ConflictDto[];
  error?: string;
}

interface Outcome {
  task: Task;
  benchCase: BenchCase;
  verification: string | null;
  confidence: number | null;
  conflicts: ConflictDto[];
}

type Variant = "full" | "noverify";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function buildTasks(): { synthetic: Task[]; degraded: Task[] } {
  const synthetic = generateSyntheticCases().map((spec) => ({
    id: spec.id,
    gold: spec.gold,
    qa: spec.qa,
    svg: renderSyntheticSvg(spec),
    ...(spec.fault ? { fault: spec.fault } : {}),
  }));
  const degraded = generateDegradedTasks().map((task) => ({
    id: task.id,
    gold: task.gold,
    qa: task.qa,
    svg: renderSyntheticSvg(task.base),
    degradation: task.degradation,
  }));
  return { synthetic, degraded };
}

function toOutcome(task: Task, result: RunResult): Outcome {
  const prediction: BenchPrediction | null =
    result.ok && result.prediction
      ? {
          chartType: result.prediction.chartType as ChartType,
          points: result.prediction.points.map((point) => ({
            ...(point.label !== null ? { label: point.label } : {}),
            value: point.value,
          })),
          conflictReported: result.prediction.conflictReported,
        }
      : null;
  const benchCase: BenchCase = {
    id: task.id,
    gold: task.gold,
    prediction,
    ...(task.fault ? { faultInjected: true } : {}),
    qa: { question: task.qa.question, expected: task.qa.expected, answered: result.answered },
    durationMs: result.ms,
  };
  return {
    task,
    benchCase,
    verification: result.verification,
    confidence: result.confidence,
    conflicts: result.conflicts ?? [],
  };
}

async function waitForServer(url: string, server: ChildProcess, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let stderr = "";
  server.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  for (;;) {
    if (server.exitCode !== null) {
      throw new Error(`Vite dev 启动失败（退出码 ${server.exitCode}）：${stderr.slice(-800)}`);
    }
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // 还没起来
    }
    if (Date.now() > deadline) {
      throw new Error(`等待 Vite dev 超时（${url}）：${stderr.slice(-800)}`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** 逐点相对误差：与 @chartear/bench 同口径（未读出按最大误差 1 计，饼图直接用百分点比）。 */
function pointErrors(cases: BenchCase[]): number[] {
  const errors: number[] = [];
  for (const c of cases) {
    const pred = c.prediction;
    c.gold.points.forEach((goldPoint, i) => {
      if (goldPoint.value === null) return;
      const predicted = pred?.points[i]?.value ?? null;
      const err =
        predicted === null || !Number.isFinite(predicted)
          ? 1
          : Math.abs(predicted - goldPoint.value) / Math.max(Math.abs(goldPoint.value), 1e-9);
      errors.push(err);
    });
  }
  return errors;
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

const ERROR_THRESHOLD = 0.08;

interface ErrorStats {
  points: number;
  median: number;
  p90: number;
  overThresholdShare: number;
  caseErrorRate: number;
}

function errorStats(cases: BenchCase[]): ErrorStats {
  const errors = pointErrors(cases).sort((a, b) => a - b);
  const over = errors.filter((e) => e > ERROR_THRESHOLD).length;
  let badCases = 0;
  for (const c of cases) {
    const pred = c.prediction;
    if (!pred) {
      badCases += 1;
      continue;
    }
    const bad = c.gold.points.some((goldPoint, i) => {
      if (goldPoint.value === null) return false;
      const predicted = pred.points[i]?.value ?? null;
      if (predicted === null || !Number.isFinite(predicted)) return true;
      return (
        Math.abs(predicted - goldPoint.value) / Math.max(Math.abs(goldPoint.value), 1e-9) >
        ERROR_THRESHOLD
      );
    });
    if (bad) badCases += 1;
  }
  return {
    points: errors.length,
    median: median(errors),
    p90: percentileNearestRank(errors, 0.9),
    overThresholdShare: errors.length === 0 ? 0 : over / errors.length,
    caseErrorRate: cases.length === 0 ? 0 : badCases / cases.length,
  };
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

interface VariantSummary {
  cases: BenchCase[];
  outcomes: Outcome[];
  report: ReturnType<typeof computeBenchReport>;
  errors: ErrorStats;
  meanConfidence: number | null;
  statusCounts: Record<string, number>;
  conflictExplainRate: number | null;
}

function summarize(outcomes: Outcome[], label: string): VariantSummary {
  const cases = outcomes.map((o) => o.benchCase);
  const report = computeBenchReport(cases, { dataset: label, pipeline: "real" });
  const confidences = outcomes
    .map((o) => o.confidence)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const statusCounts: Record<string, number> = {};
  for (const o of outcomes) {
    const key = o.verification ?? "none";
    statusCounts[key] = (statusCounts[key] ?? 0) + 1;
  }
  const faultOutcomes = outcomes.filter((o) => o.task.fault);
  const explainable = faultOutcomes.filter(
    (o) => o.conflicts.length > 0 && o.conflicts.some((c) => c.message.trim().length > 0),
  ).length;
  return {
    cases,
    outcomes,
    report,
    errors: errorStats(cases),
    meanConfidence:
      confidences.length === 0
        ? null
        : confidences.reduce((sum, v) => sum + v, 0) / confidences.length,
    statusCounts,
    conflictExplainRate: faultOutcomes.length === 0 ? null : explainable / faultOutcomes.length,
  };
}

function statusText(counts: Record<string, number>): string {
  const order = ["pass", "warn", "fail", "none"];
  const parts = order.filter((k) => (counts[k] ?? 0) > 0).map((k) => `${k} ${counts[k]}`);
  const rest = Object.keys(counts).filter((k) => !order.includes(k));
  for (const k of rest) parts.push(`${k} ${counts[k]}`);
  return parts.join(" / ") || "—";
}

function metricRow(label: string, s: VariantSummary, faultCases: number): string {
  const m = s.report.metrics;
  return `| ${label} | ${pct(m.classificationAccuracy)} | ${pct(m.structureExactMatch)} | ${pct(
    s.errors.median,
  )} | ${pct(s.errors.p90)} | ${pct(s.errors.overThresholdShare)} | ${pct(
    s.errors.caseErrorRate,
  )} | ${
    faultCases === 0 ? "不适用" : pct(m.conflictRecall)
  } | ${pct(m.conflictFalsePositiveRate)} | ${
    s.conflictExplainRate === null ? "不适用" : pct(s.conflictExplainRate)
  } | ${pct(m.qaAccuracy)} | ${s.report.timingMedianMs ?? "-"} ms |`;
}

function briefRow(label: string, s: VariantSummary): string {
  return `| ${label} | ${s.report.totalCases} | ${pct(s.errors.median)} | ${pct(
    s.errors.p90,
  )} | ${pct(s.errors.caseErrorRate)} | ${s.report.failingCases ?? 0} | ${
    s.meanConfidence === null ? "—" : s.meanConfidence.toFixed(2)
  } |`;
}

async function writeArchive(markdown: string, generatedAt: string): Promise<void> {
  const pkg = JSON.parse(await readFile(join(REPO_ROOT, "package.json"), "utf-8")) as {
    version?: string;
  };
  const version = pkg.version ?? "unknown";
  const stripHeading = (text: string) => text.replace(/^# .*\n+/, "").trim();
  const benchPath = join(REPO_ROOT, "docs/bench.md");
  const degradedPath = join(REPO_ROOT, "docs/bench-degraded.md");
  const perspectivePath = join(REPO_ROOT, "docs/bench-perspective.md");
  const benchText = existsSync(benchPath) ? await readFile(benchPath, "utf-8") : "";
  const degradedText = existsSync(degradedPath) ? await readFile(degradedPath, "utf-8") : "";
  const perspectiveText = existsSync(perspectivePath)
    ? await readFile(perspectivePath, "utf-8")
    : "";
  const composition = perspectiveText
    ? "> 组成：第一部分为合成集 300 例报告（docs/bench.md），第二部分为降质集 60 例报告（docs/bench-degraded.md），第三部分为合成透视压力集 30 例报告（docs/bench-perspective.md），第四部分为对照实验（docs/bench-compare.md）。"
    : "> 组成：第一部分为合成集 300 例报告（docs/bench.md），第二部分为降质集 60 例报告（docs/bench-degraded.md），第三部分为对照实验（docs/bench-compare.md）。";
  const archive = [
    `# 评测归档 v${version}`,
    "",
    `> 归档时间：${generatedAt}；由 \`pnpm bench:compare --archive\`（或 \`pnpm bench:all\`）生成（手册 §20.4：每次发版前重跑并归档）。`,
    composition,
    "",
    "---",
    "",
    "## 第一部分：合成集 300 例（docs/bench.md）",
    "",
    stripHeading(benchText),
    "",
    "---",
    "",
    "## 第二部分：降质集 60 例（docs/bench-degraded.md）",
    "",
    stripHeading(degradedText),
    "",
    "---",
    ...(perspectiveText
      ? [
          "## 第三部分：合成透视压力集 30 例（docs/bench-perspective.md）",
          "",
          stripHeading(perspectiveText),
          "",
          "---",
          "",
          "## 第四部分：对照实验（docs/bench-compare.md）",
          "",
          stripHeading(markdown),
          "",
        ]
      : ["## 第三部分：对照实验（docs/bench-compare.md）", "", stripHeading(markdown), ""]),
  ].join("\n");
  const archivePath = join(REPO_ROOT, "docs/bench", `v${version}.md`);
  await mkdir(dirname(archivePath), { recursive: true });
  await writeFile(archivePath, archive, "utf-8");
  console.log(`已归档：docs/bench/v${version}.md`);
}

async function main(): Promise<void> {
  const parsed = parseArgs({
    options: {
      concurrency: { type: "string" },
      port: { type: "string" },
      out: { type: "string" },
      "no-write": { type: "boolean", default: false },
      archive: { type: "boolean", default: false },
      "archive-only": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const values = parsed.values;
  if (values.help) {
    console.log(HELP);
    process.exit(0);
  }
  if (parsed.positionals.length > 0) fail(`未知参数：${parsed.positionals.join(" ")}\n\n${HELP}`);
  const concurrency = values.concurrency !== undefined ? Number(values.concurrency) : 3;
  if (!Number.isInteger(concurrency) || concurrency <= 0 || concurrency > 8) {
    fail(`--concurrency 必须是 1–8 的整数，收到：${values.concurrency}`);
  }
  const port = values.port !== undefined ? Number(values.port) : undefined;
  if (port !== undefined && (!Number.isInteger(port) || port <= 0 || port > 65535)) {
    fail(`--port 非法：${values.port}`);
  }
  if (!existsSync(VITE_BIN)) fail(`找不到 Vite：${VITE_BIN}（先运行 pnpm install）`);

  const outPath = resolve(REPO_ROOT, values.out ?? "docs/bench-compare.md");
  const writeFiles = values["no-write"] !== true;
  if (values["archive-only"]) {
    const existing = await readFile(outPath, "utf-8");
    await writeArchive(existing, new Date().toISOString());
    return;
  }

  let server: ChildProcess | null = null;
  let browser: Browser | null = null;
  try {
    const vitePort = port ?? 5800 + Math.floor(Math.random() * 500);
    const baseUrl = `http://127.0.0.1:${vitePort}`;
    console.log(`启动 Vite dev：${baseUrl}`);
    server = spawn(
      process.execPath,
      [
        VITE_BIN,
        "--port",
        String(vitePort),
        "--strictPort",
        "--host",
        "127.0.0.1",
        "--bypass-lock",
      ],
      { cwd: join(REPO_ROOT, "apps/web"), stdio: ["ignore", "ignore", "pipe"] },
    );
    await waitForServer(`${baseUrl}/bench.html`, server, 30_000);

    const executablePath = findChromium();
    if (!executablePath) {
      throw new Error(
        "找不到 Chromium/Chrome。请运行 `pnpm exec playwright-core install chromium-headless-shell`，或设置 CHROME_PATH 指向本机 Chrome。",
      );
    }
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    const pages: Page[] = [];
    for (let i = 0; i < concurrency; i += 1) {
      const page = await browser.newPage();
      await page.goto(`${baseUrl}/bench.html`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__benchReady === true, undefined, {
        timeout: 30_000,
      });
      pages.push(page);
    }

    const { synthetic, degraded } = buildTasks();

    const runVariant = async (tasks: Task[], variant: Variant): Promise<Outcome[]> => {
      const results: (Outcome | null)[] = new Array(tasks.length).fill(null);
      let cursor = 0;
      let done = 0;
      const startedAt = Date.now();
      await Promise.all(
        pages.map(async (page) => {
          for (;;) {
            const index = cursor;
            cursor += 1;
            const task = tasks[index];
            if (!task) return;
            const result = (await page.evaluate(
              (input) => {
                const run = window.__benchRun;
                if (!run) throw new Error("bench harness 未就绪");
                return run(input.svg, input.question, input.degradation, input.options);
              },
              {
                svg: task.svg,
                question: task.qa.question,
                ...(task.degradation ? { degradation: task.degradation } : {}),
                ...(variant === "noverify" ? { options: { verification: false } } : {}),
              },
            )) as RunResult;
            results[index] = toOutcome(task, result);
            done += 1;
            if (done % 60 === 0 || done === tasks.length) {
              const elapsed = ((Date.now() - startedAt) / 1000).toFixed(0);
              console.log(`  ${variant} ${done}/${tasks.length}（${elapsed}s）`);
            }
          }
        }),
      );
      return results.filter((item): item is Outcome => item !== null);
    };

    const timings: Record<string, number> = {};
    const suites: { synthetic: Record<Variant, Outcome[]>; degraded: Record<Variant, Outcome[]> } =
      {
        synthetic: { full: [], noverify: [] },
        degraded: { full: [], noverify: [] },
      };
    for (const [name, tasks] of [
      ["synthetic", synthetic],
      ["degraded", degraded],
    ] as const) {
      for (const variant of ["full", "noverify"] as const) {
        const t0 = Date.now();
        suites[name][variant] = await runVariant(tasks, variant);
        timings[`${name}-${variant}`] = Math.round((Date.now() - t0) / 1000);
      }
    }

    const synFull = summarize(suites.synthetic.full, "packages/bench/datasets/synthetic-300");
    const synNo = summarize(suites.synthetic.noverify, "packages/bench/datasets/synthetic-300");
    const degFull = summarize(suites.degraded.full, "packages/bench/datasets/degraded-60");
    const degNo = summarize(suites.degraded.noverify, "packages/bench/datasets/degraded-60");
    const syntheticFaultCases = synthetic.filter((t) => t.fault).length;

    // 干净图 vs 故障图（合成集，有核验层）
    const cleanOutcomes = suites.synthetic.full.filter((o) => !o.task.fault);
    const faultOutcomes = suites.synthetic.full.filter((o) => o.task.fault);
    const clean = summarize(cleanOutcomes, "synthetic-300/clean");
    const fault = summarize(faultOutcomes, "synthetic-300/fault");

    // 合成图 vs 降质图（误差分布）
    const syntheticClean = summarize(
      suites.synthetic.full.filter((o) => !o.task.fault),
      "synthetic-300/clean",
    );

    // 按退化类型细分
    const degradationRows = (["blur", "rotate", "jpeg", "lowres", "glare", "tint"] as const).map(
      (kind) => {
        const subset = suites.degraded.full.filter((o) => o.task.degradation === kind);
        const s = summarize(subset, `degraded-60/${kind}`);
        return `| ${kind} | ${s.report.totalCases} | ${pct(s.errors.median)} | ${pct(
          s.errors.p90,
        )} | ${pct(s.errors.caseErrorRate)} | ${s.report.failingCases ?? 0} | ${
          s.meanConfidence === null ? "—" : s.meanConfidence.toFixed(2)
        } |`;
      },
    );

    // 故障图按注入类型统计召回
    const faultTypes = [...new Set(synthetic.filter((t) => t.fault).map((t) => t.fault))];
    const faultTypeRows = faultTypes.map((type) => {
      const subset = faultOutcomes.filter((o) => o.task.fault === type);
      const s = summarize(subset, `synthetic-300/fault/${type}`);
      const detected = subset.filter((o) => o.verification !== "pass").length;
      return `| ${type} | ${subset.length} | ${pct(
        subset.length === 0 ? 0 : detected / subset.length,
      )} | ${s.report.failingCases ?? 0} | ${
        s.meanConfidence === null ? "—" : s.meanConfidence.toFixed(2)
      } |`;
    });

    const generatedAt = new Date().toISOString();
    const totalFailFull = (synFull.report.failingCases ?? 0) + (degFull.report.failingCases ?? 0);
    const totalFailNo = (synNo.report.failingCases ?? 0) + (degNo.report.failingCases ?? 0);

    const lines: string[] = [
      "# 对照实验报告（Tier 0 真实管线）",
      "",
      `> 生成时间：${generatedAt}；复现命令：\`pnpm bench:compare\`（或 \`pnpm bench:all\` 一次重跑并归档）。`,
      `> 口径：同一批图、同一管线，仅切换核验层开关（\`analyzeChart({ verification: false })\` 跳过核验驱动复核与 \`verify\`）；无核验层一列固定输出 \`status=pass\`、置信度占位 0.95，不代表校准结果。`,
      `> 数据：合成集 300 例（含 60 例注入故障）与降质集 60 例，无头 Chromium 现场跑分；未启用 Tier 1 VLM。总耗时：合成集有核验 ${timings["synthetic-full"]}s / 无核验 ${timings["synthetic-noverify"]}s，降质集有核验 ${timings["degraded-full"]}s / 无核验 ${timings["degraded-noverify"]}s。`,
      "",
      "## 1. 有核验层 vs 无核验层（手册 §20.3）",
      "",
      "| 数据 / 条件 | 分类 | 结构 | 数值中位 | 数值 P90 | 超阈值点数占比 | 案例级数值错误率 | 故障召回 | 误报率 | 注入故障可解释率 | 问答 | 单例耗时中位 |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      metricRow("合成集 300 · 有核验层", synFull, syntheticFaultCases),
      metricRow("合成集 300 · 无核验层", synNo, syntheticFaultCases),
      metricRow("降质集 60 · 有核验层", degFull, 0),
      metricRow("降质集 60 · 无核验层", degNo, 0),
      "",
      `- 「超阈值点数占比」：所有金标点中相对误差 > 8%（未读出按 100% 计）的比例；「案例级数值错误率」：至少一个点超阈值或未产出预测的案例占比。`,
      `- 「注入故障可解释率」：60 张注入故障图中，系统给出至少一条带用户可读说明冲突的比例。无核验层按定义不产出冲突（0%），其「误报率」也因不报冲突而恒为 0，不构成优点。`,
      `- 合计未通过案例：有核验层 ${totalFailFull} 例，无核验层 ${totalFailNo} 例。`,
      "",
      "## 2. 干净图 vs 故障图（合成集 300 · 有核验层）",
      "",
      "| 分组 | 例数 | 分类 | 结构 | 数值中位 | 数值 P90 | 案例级数值错误率 | 故障召回 | 误报率 | 问答 | 未通过 | 平均整体置信度 | 核验状态分布 |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      `| 干净图 | ${clean.report.totalCases} | ${pct(clean.report.metrics.classificationAccuracy)} | ${pct(clean.report.metrics.structureExactMatch)} | ${pct(clean.errors.median)} | ${pct(clean.errors.p90)} | ${pct(clean.errors.caseErrorRate)} | 不适用 | ${pct(clean.report.metrics.conflictFalsePositiveRate)} | ${pct(clean.report.metrics.qaAccuracy)} | ${clean.report.failingCases ?? 0} | ${clean.meanConfidence === null ? "—" : clean.meanConfidence.toFixed(2)} | ${statusText(clean.statusCounts)} |`,
      `| 故障图 | ${fault.report.totalCases} | ${pct(fault.report.metrics.classificationAccuracy)} | ${pct(fault.report.metrics.structureExactMatch)} | ${pct(fault.errors.median)} | ${pct(fault.errors.p90)} | ${pct(fault.errors.caseErrorRate)} | ${pct(fault.report.metrics.conflictRecall)} | 不适用 | ${pct(fault.report.metrics.qaAccuracy)} | ${fault.report.failingCases ?? 0} | ${fault.meanConfidence === null ? "—" : fault.meanConfidence.toFixed(2)} | ${statusText(fault.statusCounts)} |`,
      "",
      `校准口径：系统「自认不确定」（核验状态非 pass）的比例——干净图 ${
        clean.report.totalCases === 0
          ? "—"
          : pct(
              (clean.outcomes.length -
                clean.outcomes.filter((o) => o.verification === "pass").length) /
                clean.outcomes.length,
            )
      }，故障图 ${
        fault.report.totalCases === 0
          ? "—"
          : pct(
              (fault.outcomes.length -
                fault.outcomes.filter((o) => o.verification === "pass").length) /
                fault.outcomes.length,
            )
      }；干净图被报冲突（误报）${
        clean.report.totalCases === 0 ? "—" : pct(clean.report.metrics.conflictFalsePositiveRate)
      }。`,
      "- 注：整体置信度直接由融合后的点置信度聚合，`value_mismatch` / `pie_sum` / `pie_transfer` 类故障图的点仍读得准，平均置信度仍为 0.95；系统表达「不确定」依靠核验状态（fail）与带说明的冲突清单，而非拉低置信度；`no_calibration` 类按设计封顶 0.45。",
      "",
      "### 故障图按注入类型",
      "",
      "| 注入类型 | 例数 | 冲突检出率 | 未通过 | 平均整体置信度 |",
      "| --- | --- | --- | --- | --- |",
      ...faultTypeRows,
      "",
      "## 3. 合成图 vs 降质图（误差分布，手册 §20.3 第 4 行）",
      "",
      "| 数据 | 例数 | 数值中位 | 数值 P90 | 案例级数值错误率 | 未通过 | 平均整体置信度 |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      briefRow("合成集干净图", syntheticClean),
      briefRow("降质集 60（有核验）", degFull),
      "",
      "| 退化类型 | 例数 | 数值中位 | 数值 P90 | 案例级数值错误率 | 未通过 | 平均整体置信度 |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      ...degradationRows,
      "",
      "降质集由干净合成 SVG 栅格化后在浏览器 Canvas 里叠加 blur/rotate/jpeg/lowres/glare/tint 得到，不是真实手机翻拍：真实场景的透视、摩尔纹、屏幕反光与遮挡更强，真实翻拍误差分布尚未量化。",
      "",
      "## 4. Tier 0 vs Tier 1（未量化）",
      "",
      "- 本报告所有数字均为 Tier 0（几何 + Tesseract OCR → 融合 → 核验 → 规则问答），无头评测环境没有可用的 VLM 运行时，Tier 1 未启用，无法给出定量对比。",
      "- 代码层约束（单测覆盖）：`enrichWithVlm` 只补缺、不覆盖 A/B 结果，VLM 补出的标题/轴语义/点值置信度 ≤ 0.6 并产生 `vlm_only` 冲突；Tier 0 在当前 360 例（300 合成 + 60 降质）上已独立成立。",
      "- 2026-12-29 仅有有头 Chrome + Apple Metal-3 单样本真实 WebGPU 复测（`pnpm probe:vlm`，`docs/bench-tier1.md`）：示例柱状图金标命中 4/5、按序 3/5；未做多样本定量对照，Tier 0 vs Tier 1 仍不作定量结论。",
      "",
    ];

    const markdown = `${lines.join("\n")}\n`;

    if (writeFiles) {
      await mkdir(dirname(outPath), { recursive: true });
      await writeFile(outPath, markdown, "utf-8");
      if (values.archive) await writeArchive(markdown, generatedAt);
    }

    console.log(
      `合成集 有核验 未通过 ${synFull.report.failingCases ?? 0} 例 / 无核验 ${synNo.report.failingCases ?? 0} 例`,
    );
    console.log(
      `降质集 有核验 未通过 ${degFull.report.failingCases ?? 0} 例 / 无核验 ${degNo.report.failingCases ?? 0} 例`,
    );
    console.log(
      `数值误差中位/P90：合成有核验 ${pct(synFull.errors.median)}/${pct(synFull.errors.p90)}，无核验 ${pct(synNo.errors.median)}/${pct(synNo.errors.p90)}；降质有核验 ${pct(degFull.errors.median)}/${pct(degFull.errors.p90)}，无核验 ${pct(degNo.errors.median)}/${pct(degNo.errors.p90)}`,
    );
    console.log(
      `故障召回/可解释率：合成有核验 ${pct(synFull.report.metrics.conflictRecall)}/${synFull.conflictExplainRate === null ? "—" : pct(synFull.conflictExplainRate)}，无核验 ${pct(synNo.report.metrics.conflictRecall)}/${synNo.conflictExplainRate === null ? "—" : pct(synNo.conflictExplainRate)}；干净图误报率 ${pct(clean.report.metrics.conflictFalsePositiveRate)}`,
    );
    console.log(writeFiles ? `已写入：${outPath}` : "未写文件（--no-write）");
  } finally {
    try {
      await browser?.close();
    } catch {
      // 忽略关闭错误
    }
    if (server && server.exitCode === null) server.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
  process.exit(1);
});
