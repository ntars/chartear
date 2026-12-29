import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium, type Browser, type Page } from "playwright-core";
import { findChromium } from "./lib/chromium";
import {
  DEFAULT_REAL_DATASET_DIR,
  DEFAULT_REPORT_PATH,
  computeBenchReport,
  generateDegradedTasks,
  generatePerspectiveTasks,
  generateSyntheticCases,
  relativeForDisplay,
  renderBenchMarkdown,
  renderSyntheticSvg,
  resolveBenchPaths,
  type BenchCase,
  type BenchChart,
  type BenchPrediction,
} from "@chartear/bench";
import type { ChartType } from "@chartear/ir";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VITE_BIN = join(REPO_ROOT, "apps/web/node_modules/vite/bin/vite.js");

const HELP = `听图 ChartEar 真实管线评测（300 张合成集 / 60 张降质集 / 30 张透视压力集）

用法：pnpm bench:real [选项]
      pnpm bench:degraded [选项]      （等价于 --suite degraded）
      pnpm bench:perspective [选项]   （等价于 --suite perspective）

流程：启动 Vite dev → 无头 Chromium 打开 bench.html（仅 dev 夹具）
→ 逐张栅格化合成 SVG（降质集再叠加 blur/rotate/jpeg/lowres/glare/tint；
  透视压力集叠加 keystone/oblique 透视变形），
跑真实管线（几何 + Tesseract OCR → 融合 → 核验 → 规则问答）
→ 写出数据集快照与 Markdown 报告。

选项：
  --suite <name>      synthetic（默认，300 张合成集）| degraded（60 张降质集）
                      | perspective（30 张合成透视压力集）
  --limit <n>         只跑前 n 例（冒烟用）
  --only <ids>        只跑指定 id（逗号分隔，调试用；未显式给 --out/--dataset 时不写文件）
  --verbose           打印每例的预测与冲突/失败原因
  --out <file>        报告输出路径，默认合成集 ${DEFAULT_REPORT_PATH}、降质集 docs/bench-degraded.md、
                      透视压力集 docs/bench-perspective.md
  --dataset <dir>     数据集输出目录（写 cases.json），默认合成集 ${DEFAULT_REAL_DATASET_DIR}、
                      降质集 packages/bench/datasets/degraded-60、透视压力集 packages/bench/datasets/perspective-30
  --no-write          只打印指标，不写报告与数据集
  --concurrency <n>   并行页面数（默认 3）
  --port <n>          Vite 端口（默认自动选空闲端口）
  --json              以 JSON 打印报告
  -h, --help          显示帮助

前置：已安装 Chromium（pnpm exec playwright-core install chromium-headless-shell，
或用 CHROME_PATH 指向本机 Chrome）且已拉取 OCR 资源（pnpm fetch:ocr）。`;

interface CaseConflict {
  kind: string;
  pointIndex?: number;
  message: string;
}

interface CaseRunResult {
  ok: boolean;
  ms: number;
  prediction: {
    chartType: string;
    points: { label: string | null; value: number | null }[];
    conflictReported: boolean;
  } | null;
  answered: string | null;
  verification: string | null;
  conflicts?: CaseConflict[];
  error?: string;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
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

interface BenchTask {
  id: string;
  chartType: "bar" | "line" | "pie";
  gold: BenchChart;
  fault?: string;
  qa: { question: string; expected: string };
  svg: string;
  degradation?: string;
}

type Suite = "synthetic" | "degraded" | "perspective";

function buildTasks(suite: Suite): BenchTask[] {
  if (suite === "perspective") {
    return generatePerspectiveTasks().map((task) => ({
      id: task.id,
      chartType: task.base.chartType,
      gold: task.gold,
      qa: task.qa,
      svg: renderSyntheticSvg(task.base),
      degradation: task.perspective,
    }));
  }
  if (suite === "degraded") {
    return generateDegradedTasks().map((task) => ({
      id: task.id,
      chartType: task.base.chartType,
      gold: task.gold,
      qa: task.qa,
      svg: renderSyntheticSvg(task.base),
      degradation: task.degradation,
    }));
  }
  return generateSyntheticCases().map((spec) => ({
    id: spec.id,
    chartType: spec.chartType,
    gold: spec.gold,
    qa: spec.qa,
    svg: renderSyntheticSvg(spec),
    ...(spec.fault ? { fault: spec.fault } : {}),
  }));
}

function toBenchCase(task: BenchTask, result: CaseRunResult): BenchCase {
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
  return {
    id: task.id,
    gold: task.gold,
    prediction,
    ...(task.fault ? { faultInjected: true } : {}),
    qa: { question: task.qa.question, expected: task.qa.expected, answered: result.answered },
    durationMs: result.ms,
  };
}

const parsed = parseArgs({
  options: {
    suite: { type: "string" },
    limit: { type: "string" },
    only: { type: "string" },
    verbose: { type: "boolean", default: false },
    out: { type: "string" },
    dataset: { type: "string" },
    "no-write": { type: "boolean", default: false },
    concurrency: { type: "string" },
    port: { type: "string" },
    json: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});
const values = parsed.values;
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
if (parsed.positionals.length > 0) fail(`未知参数：${parsed.positionals.join(" ")}\n\n${HELP}`);

const limit = values.limit !== undefined ? Number(values.limit) : undefined;
if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0)) {
  fail(`--limit 必须是正整数，收到：${values.limit}`);
}
const concurrency = values.concurrency !== undefined ? Number(values.concurrency) : 3;
if (!Number.isInteger(concurrency) || concurrency <= 0 || concurrency > 8) {
  fail(`--concurrency 必须是 1–8 的整数，收到：${values.concurrency}`);
}
const port = values.port !== undefined ? Number(values.port) : undefined;
if (port !== undefined && (!Number.isInteger(port) || port <= 0 || port > 65535)) {
  fail(`--port 非法：${values.port}`);
}

if (!existsSync(VITE_BIN)) fail(`找不到 Vite：${VITE_BIN}（先运行 pnpm install）`);

const suiteArg = values.suite ?? "synthetic";
if (suiteArg !== "synthetic" && suiteArg !== "degraded" && suiteArg !== "perspective")
  fail(`--suite 只能是 synthetic、degraded 或 perspective，收到：${suiteArg}`);
const suite: Suite = suiteArg;
const SUITE_LABEL: Record<Suite, string> = {
  synthetic: "合成集",
  degraded: "降质集",
  perspective: "透视压力集",
};
const SUITE_DATASET_DIR: Record<Suite, string> = {
  synthetic: DEFAULT_REAL_DATASET_DIR,
  degraded: "packages/bench/datasets/degraded-60",
  perspective: "packages/bench/datasets/perspective-30",
};
const SUITE_OUT: Record<Suite, string | undefined> = {
  synthetic: undefined,
  degraded: "docs/bench-degraded.md",
  perspective: "docs/bench-perspective.md",
};
const SUITE_NAME: Record<Suite, string> = {
  synthetic: "chartear-synthetic-300",
  degraded: "chartear-degraded-60",
  perspective: "chartear-perspective-30",
};
const SUITE_COMMAND: Record<Suite, string> = {
  synthetic: "pnpm bench:real",
  degraded: "pnpm bench:degraded",
  perspective: "pnpm bench:perspective",
};
const SUITE_SNAPSHOT_NOTE: Record<Suite, string> = {
  synthetic:
    "由 pnpm bench:real 生成的合成集真值/预测快照（预测来自真实管线现场跑分）；可用 pnpm bench --dataset 直接复算指标。",
  degraded:
    "由 pnpm bench:degraded 生成的降质集真值/预测快照（退化图由浏览器 Canvas 施加，预测来自真实管线）；可用 pnpm bench --dataset 直接复算指标。",
  perspective:
    "由 pnpm bench:perspective 生成的合成透视压力集真值/预测快照（透视变形由浏览器 Canvas 单应变换施加，预测来自真实管线）；可用 pnpm bench --dataset 直接复算指标。",
};
const onlyIds = values.only
  ? new Set(
      values.only
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean),
    )
  : undefined;
if (onlyIds && onlyIds.size === 0) fail(`--only 需要至少一个 id，收到：${values.only}`);

const allTasks = buildTasks(suite);
let limitSpecs = limit !== undefined ? allTasks.slice(0, limit) : allTasks;
if (onlyIds) {
  const known = new Set(allTasks.map((task) => task.id));
  const missing = [...onlyIds].filter((id) => !known.has(id));
  if (missing.length > 0) fail(`--only 含未知案例 id：${missing.join("、")}`);
  limitSpecs = limitSpecs.filter((task) => onlyIds.has(task.id));
  if (limitSpecs.length === 0) fail("--only 与 --limit 无交集");
}
const datasetDir = values.dataset
  ? resolve(process.cwd(), values.dataset)
  : join(REPO_ROOT, SUITE_DATASET_DIR[suite]);
const paths = resolveBenchPaths({
  output: values.out ?? SUITE_OUT[suite],
});
const writeFiles =
  values["no-write"] !== true &&
  (onlyIds === undefined || values.out !== undefined || values.dataset !== undefined);

let server: ChildProcess | null = null;
let browser: Browser | null = null;
let exitCode = 0;

async function cleanup(): Promise<void> {
  try {
    await browser?.close();
  } catch {
    // 忽略关闭错误
  }
  browser = null;
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    server = null;
  }
}

process.on("SIGINT", () => {
  void cleanup().finally(() => process.exit(130));
});

try {
  const vitePort = port ?? 5300 + Math.floor(Math.random() * 500);
  const baseUrl = `http://127.0.0.1:${vitePort}`;
  console.log(`启动 Vite dev：${baseUrl}`);
  server = spawn(
    process.execPath,
    [VITE_BIN, "--port", String(vitePort), "--strictPort", "--host", "127.0.0.1", "--bypass-lock"],
    { cwd: join(REPO_ROOT, "apps/web"), stdio: ["ignore", "ignore", "pipe"] },
  );
  await waitForServer(`${baseUrl}/bench.html`, server, 30_000);

  const executablePath = findChromium();
  if (!executablePath) {
    throw new Error(
      "找不到 Chromium/Chrome。请运行 `pnpm exec playwright-core install chromium-headless-shell`，或设置 CHROME_PATH 指向本机 Chrome。",
    );
  }
  console.log(`Chromium：${executablePath}`);
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  const pageErrors: string[] = [];
  const pages: Page[] = [];
  for (let i = 0; i < Math.min(concurrency, limitSpecs.length); i += 1) {
    const page = await browser.newPage();
    page.on("pageerror", (error) => {
      if (pageErrors.length < 5) pageErrors.push(error.message);
    });
    await page.goto(`${baseUrl}/bench.html`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__benchReady === true, undefined, { timeout: 30_000 });
    pages.push(page);
  }

  const startedAt = Date.now();
  const results: (BenchCase | null)[] = new Array(limitSpecs.length).fill(null);
  const verboseLines: string[] = new Array(limitSpecs.length).fill("");
  const verbose = values.verbose === true;
  let cursor = 0;
  let done = 0;
  console.log(`开始跑分：${limitSpecs.length} 例，并发 ${pages.length} 页面`);
  await Promise.all(
    pages.map(async (page) => {
      for (;;) {
        const index = cursor;
        cursor += 1;
        const task = limitSpecs[index];
        if (!task) return;
        const result = await page.evaluate(
          (input) => {
            const run = window.__benchRun;
            if (!run) throw new Error("bench harness 未就绪");
            return run(input.svg, input.question, input.degradation);
          },
          { svg: task.svg, question: task.qa.question, degradation: task.degradation },
        );
        const caseResult = result as CaseRunResult;
        results[index] = toBenchCase(task, caseResult);
        if (verbose) {
          const pred = caseResult.prediction;
          const predText = pred
            ? `${pred.chartType} ${pred.points.map((p) => `${p.label ?? "?"}=${p.value ?? "∅"}`).join(",")}`
            : `ERROR ${caseResult.error ?? "无结果"}`;
          const conflicts = (caseResult.conflicts ?? [])
            .map(
              (c) =>
                `${c.kind}${c.pointIndex !== undefined ? `@${c.pointIndex}` : ""}:${c.message}`,
            )
            .join(" | ");
          verboseLines[index] = `[${task.id}] gold=${task.gold.chartType} ${task.gold.points
            .map((p) => `${p.label ?? "?"}=${p.value ?? "∅"}`)
            .join(
              ",",
            )}${task.fault ? ` fault=${task.fault}` : ""}\n  pred=${predText}\n  verify=${caseResult.verification ?? "-"} conflicts=${conflicts || "-"}\n  qa=${caseResult.answered ?? "-"}`;
        }
        done += 1;
        if (done % 10 === 0 || done === limitSpecs.length) {
          const elapsed = ((Date.now() - startedAt) / 1000).toFixed(0);
          console.log(`  进度 ${done}/${limitSpecs.length}（${elapsed}s）`);
        }
      }
    }),
  );
  if (verbose) {
    for (const line of verboseLines) if (line) console.log(line);
  }
  if (pageErrors.length > 0)
    console.warn(`页面异常（前 ${pageErrors.length} 条）：${pageErrors.join(" | ")}`);

  const cases = results.filter((item): item is BenchCase => item !== null);
  if (cases.length !== limitSpecs.length) {
    throw new Error(`结果数量不符：期望 ${limitSpecs.length}，实际 ${cases.length}`);
  }

  const countType = (type: BenchTask["chartType"]) =>
    limitSpecs.filter((task) => task.chartType === type).length;
  const faultCount = limitSpecs.filter((task) => task.fault).length;
  const elapsedSec = Math.round((Date.now() - startedAt) / 100) / 10;
  const knownIssues =
    suite === "perspective"
      ? [
          "透视压力集不是真实手机照片：由干净合成 SVG 栅格化后在浏览器 Canvas 里用单应变换（12×10 网格三角形）施加 keystone（俯拍梯形：上边收窄到约 84%）与 oblique（单侧斜拍：左边缘缩短内收并带轻微倾斜）两种透视变形，共 30 张（每种图型 10 张，每类透视 5 张）。",
          "本集不启用 Tier 1 VLM。管线先做透视校正（中性深色墨迹霍夫直线 + PCA 精修 → 水平线族消失点与竖轴交点 1D 投影拟合出单应 → 双线性反向重采样；仅当四角四边形顶/底或左/右边长比偏离 1 超过 1.2% 才触发，已方正图与纯旋转仍走 ±6° 剪切纠偏），饼图在斜拍下按彩色像素二阶矩估计椭圆形状矩阵、沿未畸变参数角采样扇区。残留局限：无坐标轴网格的饼图不估计单应（靠椭圆参数角近似）；单应由直线族估计，强透视+缺线/强反光下可能失败回退；未做镜头畸变与卷曲校正。",
          "真实手机翻拍还包含强反光、摩尔纹、阴影、遮挡与镜头畸变，本压力集不覆盖，真实翻拍表现尚未量化。",
          "无注入故障图，冲突检出召回不适用；冲突误报率指正常图被报冲突的比例；耗时是桌面无头 Chromium 的客户端单例耗时。",
        ]
      : suite === "degraded"
        ? [
            "降质集不是真实手机照片：由干净合成 SVG 栅格化后在浏览器 Canvas 里叠加 blur(1.2px)/rotate(3°)/jpeg(0.42)/lowres(55%)/glare/tint 六种退化，共 60 张（每种图型均覆盖六种，每种退化总计 10 张）。",
            "降质集不含注入故障图，冲突检出召回不适用；冲突误报率指正常图被报冲突的比例。",
            "当前 60/60 通过：alpha.6 残留的 4 例（低清折线刻度误读 2、低清饼图图例「生产」误读 1、偏色饼图「9%」误读为 0% 引发误报 1）已由退化图刻度栏区域复核、争议标签多候选裁剪复核、纵轴刻度模型重建（按步长圆整性区分末位截断）与饼图图例/百分比定向复核收敛；代价是单例耗时中位由约 553 ms 升至约 643 ms（刻度可疑时对每个位置做裁剪多候选复核）。",
            "未启用 Tier 1 VLM；耗时是桌面无头 Chromium 的客户端单例耗时，不等价于中端手机首句时延。",
          ]
        : [
            "合成集是程序生成的干净 SVG 渲染（720×480、白底、固定字体与布局、单一数据系列），不代表真实截图、翻拍、低质量照片或复杂版式的表现。",
            "本次跑分未启用 Tier 1 VLM，也不含真实用户翻拍样本。",
            "故障图覆盖四类：label_mismatch（柱/折线单点标注与柱高/点位不符）、no_calibration（柱图纵轴刻度数字缺失，只能靠柱标读值）、pie_sum（饼图标注占比合计不为 100）、pie_transfer（饼图两块间转移占比，合计仍为 100）；遮挡不在本期范围。",
            "双轴与堆叠柱不做数值解析：检测到时在 IR 中标注 unsupported，核验给出 dual_axis（置信度上限 0.6）/ stacked_chart（置信度上限 0.5，stacked_sum 判不通过）并明示只按左轴/整柱读数；本合成集 60 张故障图不含这两类注入，故未计入召回统计。",
            "耗时是桌面无头 Chromium 的客户端单例耗时，不等价于中端手机首句时延。",
          ];
  const report = computeBenchReport(cases, {
    dataset: relativeForDisplay(datasetDir),
    note:
      suite === "perspective"
        ? `合成透视压力集 ${limitSpecs.length} 张（柱 ${countType("bar")} / 折线 ${countType("line")} / 饼 ${countType("pie")}；keystone/oblique 透视），由 scripts/bench-real.ts 在无头 Chromium 中现场施加透视变形并跑真实管线（总耗时 ${elapsedSec}s）。`
        : suite === "degraded"
          ? `降质集 ${limitSpecs.length} 张（柱 ${countType("bar")} / 折线 ${countType("line")} / 饼 ${countType("pie")}；blur/rotate/jpeg/lowres/glare/tint 各 10 张），由 scripts/bench-real.ts 在无头 Chromium 中现场施加退化并跑真实管线（总耗时 ${elapsedSec}s）。`
          : `合成集 ${limitSpecs.length} 张（柱 ${countType("bar")} / 折线 ${countType("line")} / 饼 ${countType("pie")}；故障图 ${faultCount} 张），由 scripts/bench-real.ts 在无头 Chromium 中驱动真实管线现场产出预测（总耗时 ${elapsedSec}s）。`,
    pipeline: "real",
    knownIssues,
    command: SUITE_COMMAND[suite],
  });

  if (writeFiles) {
    await mkdir(dirname(paths.output), { recursive: true });
    await writeFile(paths.output, renderBenchMarkdown(report), "utf-8");
    await mkdir(datasetDir, { recursive: true });
    await writeFile(
      join(datasetDir, "cases.json"),
      `${JSON.stringify(
        {
          name: SUITE_NAME[suite],
          note: SUITE_SNAPSHOT_NOTE[suite],
          cases,
        },
        null,
        2,
      )}\n`,
      "utf-8",
    );
  }

  if (values.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const m = report.metrics;
    console.log(
      `数据集：${datasetDir}（${report.totalCases} 例，${SUITE_LABEL[suite]}，真实管线）`,
    );
    console.log(`分类准确率          ${(m.classificationAccuracy * 100).toFixed(1)}%`);
    console.log(`结构完全匹配率      ${(m.structureExactMatch * 100).toFixed(1)}%`);
    console.log(`数值相对误差中位    ${(m.valueRelativeErrorMedian * 100).toFixed(1)}%`);
    console.log(`数值相对误差 P90    ${(m.valueRelativeErrorP90 * 100).toFixed(1)}%`);
    console.log(
      `冲突检出召回        ${
        report.faultCases === 0 ? "不适用（无注入故障）" : `${(m.conflictRecall * 100).toFixed(1)}%`
      }`,
    );
    console.log(`冲突误报率          ${(m.conflictFalsePositiveRate * 100).toFixed(1)}%`);
    console.log(`规则问答准确率      ${(m.qaAccuracy * 100).toFixed(1)}%`);
    console.log(
      `耗时（中位 / P90）  ${report.timingMedianMs ?? "-"} ms / ${report.timingP90Ms ?? "-"} ms`,
    );
    console.log(`未通过案例：${report.failingCases ?? 0} 例`);
    for (const item of report.failureCounts ?? []) {
      console.log(`  - ${item.category}：${item.count}`);
    }
    console.log(
      writeFiles
        ? `报告已写入：${relativeForDisplay(paths.output)}；数据集：${relativeForDisplay(join(datasetDir, "cases.json"))}`
        : "未写文件（--no-write）",
    );
  }
} catch (error) {
  exitCode = 1;
  console.error(error instanceof Error ? error.message : String(error));
} finally {
  await cleanup();
  process.exit(exitCode);
}
