import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium, type Browser, type Page } from "playwright-core";
import {
  DEFAULT_REAL_DATASET_DIR,
  DEFAULT_REPORT_PATH,
  computeBenchReport,
  generateSyntheticCases,
  relativeForDisplay,
  renderBenchMarkdown,
  renderSyntheticSvg,
  resolveBenchPaths,
  type BenchCase,
  type BenchPrediction,
  type SyntheticSpec,
} from "@chartear/bench";
import type { ChartType } from "@chartear/ir";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VITE_BIN = join(REPO_ROOT, "apps/web/node_modules/vite/bin/vite.js");

const HELP = `听图 ChartEar 真实管线评测（300 张合成集）

用法：pnpm bench:real [选项]

流程：启动 Vite dev → 无头 Chromium 打开 bench.html（仅 dev 夹具）
→ 逐张栅格化合成 SVG，跑真实管线（几何 + Tesseract OCR → 融合 → 核验 → 规则问答）
→ 写出数据集快照与 Markdown 报告（默认 docs/bench.md）。

选项：
  --limit <n>         只跑前 n 例（冒烟用）
  --out <file>        报告输出路径，默认 ${DEFAULT_REPORT_PATH}
  --dataset <dir>     数据集输出目录（写 cases.json），默认 ${DEFAULT_REAL_DATASET_DIR}
  --no-write          只打印指标，不写报告与数据集
  --concurrency <n>   并行页面数（默认 3）
  --port <n>          Vite 端口（默认自动选空闲端口）
  --json              以 JSON 打印报告
  -h, --help          显示帮助

前置：已安装 Chromium（pnpm exec playwright-core install chromium-headless-shell，
或用 CHROME_PATH 指向本机 Chrome）且已拉取 OCR 资源（pnpm fetch:ocr）。`;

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
  error?: string;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function findChromium(): string | undefined {
  const fromEnv = process.env.CHROME_PATH;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const candidates: string[] = [];
  try {
    candidates.push(chromium.executablePath());
  } catch {
    // 未安装对应版本的浏览器时忽略
  }
  const caches = [
    join(homedir(), "Library/Caches/ms-playwright"),
    join(homedir(), ".cache/ms-playwright"),
  ];
  for (const base of caches) {
    if (!existsSync(base)) continue;
    const dirs = readdirSync(base)
      .filter((name) => name.startsWith("chromium"))
      .sort()
      .reverse();
    for (const dir of dirs) {
      const sub = join(base, dir);
      if (dir.startsWith("chromium_headless_shell")) {
        candidates.push(
          join(sub, "chrome-headless-shell-mac-arm64/chrome-headless-shell"),
          join(sub, "chrome-headless-shell-mac-x64/chrome-headless-shell"),
          join(sub, "chrome-headless-shell-linux64/chrome-headless-shell"),
          join(sub, "chrome-headless-shell-linux/chrome-headless-shell"),
        );
      } else {
        candidates.push(
          join(
            sub,
            "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
          ),
          join(sub, "chrome-mac/Chromium.app/Contents/MacOS/Chromium"),
          join(sub, "chrome-linux64/chrome"),
          join(sub, "chrome-linux/chrome"),
        );
      }
    }
  }
  candidates.push(
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  );
  return candidates.find((candidate) => existsSync(candidate));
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

function toBenchCase(spec: SyntheticSpec, result: CaseRunResult): BenchCase {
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
    id: spec.id,
    gold: spec.gold,
    prediction,
    ...(spec.fault ? { faultInjected: true } : {}),
    qa: { question: spec.qa.question, expected: spec.qa.expected, answered: result.answered },
    durationMs: result.ms,
  };
}

const parsed = parseArgs({
  options: {
    limit: { type: "string" },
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

const specs = generateSyntheticCases();
const limitSpecs = limit !== undefined ? specs.slice(0, limit) : specs;
const datasetDir = values.dataset
  ? resolve(process.cwd(), values.dataset)
  : join(REPO_ROOT, DEFAULT_REAL_DATASET_DIR);
const paths = resolveBenchPaths({ output: values.out });
const writeFiles = values["no-write"] !== true;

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
  let cursor = 0;
  let done = 0;
  console.log(`开始跑分：${limitSpecs.length} 例，并发 ${pages.length} 页面`);
  await Promise.all(
    pages.map(async (page) => {
      for (;;) {
        const index = cursor;
        cursor += 1;
        const spec = limitSpecs[index];
        if (!spec) return;
        const svg = renderSyntheticSvg(spec);
        const result = await page.evaluate(
          (input) => {
            const run = window.__benchRun;
            if (!run) throw new Error("bench harness 未就绪");
            return run(input.svg, input.question);
          },
          { svg, question: spec.qa.question },
        );
        results[index] = toBenchCase(spec, result as CaseRunResult);
        done += 1;
        if (done % 10 === 0 || done === limitSpecs.length) {
          const elapsed = ((Date.now() - startedAt) / 1000).toFixed(0);
          console.log(`  进度 ${done}/${limitSpecs.length}（${elapsed}s）`);
        }
      }
    }),
  );
  if (pageErrors.length > 0)
    console.warn(`页面异常（前 ${pageErrors.length} 条）：${pageErrors.join(" | ")}`);

  const cases = results.filter((item): item is BenchCase => item !== null);
  if (cases.length !== limitSpecs.length) {
    throw new Error(`结果数量不符：期望 ${limitSpecs.length}，实际 ${cases.length}`);
  }

  const countType = (type: SyntheticSpec["chartType"]) =>
    limitSpecs.filter((spec) => spec.chartType === type).length;
  const faultCount = limitSpecs.filter((spec) => spec.fault).length;
  const elapsedSec = Math.round((Date.now() - startedAt) / 100) / 10;
  const report = computeBenchReport(cases, {
    dataset: relativeForDisplay(datasetDir),
    note: `合成集 ${limitSpecs.length} 张（柱 ${countType("bar")} / 折线 ${countType("line")} / 饼 ${countType("pie")}；故障图 ${faultCount} 张），由 scripts/bench-real.ts 在无头 Chromium 中驱动真实管线现场产出预测（总耗时 ${elapsedSec}s）。`,
    pipeline: "real",
    knownIssues: [
      "合成集是程序生成的干净 SVG 渲染（720×480、白底、固定字体与布局、单一数据系列），不代表真实截图、翻拍、低质量照片或复杂版式的表现。",
      "本次跑分未启用 Tier 1 VLM，也不含真实用户翻拍样本。",
      "故障图仅覆盖 label_mismatch（柱/折线单点标注与柱高/点位不符）与 pie_sum（饼图标注占比合计不为 100）两类；双轴、堆叠、缺刻度、遮挡等故障尚未纳入。",
      "耗时是桌面无头 Chromium 的客户端单例耗时，不等价于中端手机首句时延。",
    ],
  });

  if (writeFiles) {
    await mkdir(dirname(paths.output), { recursive: true });
    await writeFile(paths.output, renderBenchMarkdown(report), "utf-8");
    await mkdir(datasetDir, { recursive: true });
    await writeFile(
      join(datasetDir, "cases.json"),
      `${JSON.stringify(
        {
          name: "chartear-synthetic-300",
          note: "由 pnpm bench:real 生成的合成集真值/预测快照（预测来自真实管线现场跑分）；可用 pnpm bench --dataset 直接复算指标。",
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
    console.log(`数据集：${datasetDir}（${report.totalCases} 例，真实管线）`);
    console.log(`分类准确率          ${(m.classificationAccuracy * 100).toFixed(1)}%`);
    console.log(`结构完全匹配率      ${(m.structureExactMatch * 100).toFixed(1)}%`);
    console.log(`数值相对误差中位    ${(m.valueRelativeErrorMedian * 100).toFixed(1)}%`);
    console.log(`数值相对误差 P90    ${(m.valueRelativeErrorP90 * 100).toFixed(1)}%`);
    console.log(`冲突检出召回        ${(m.conflictRecall * 100).toFixed(1)}%`);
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
