import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium, type Browser, type Page } from "playwright-core";
import { parseGoldNumbers, matchRecall } from "./lib/chartarena";
import { findChromium } from "./lib/chromium";

/**
 * ChartArena 真实照片子集评测（外部数据集，本地按需下载，不入库、不进 CI）。
 *
 * 数据来源：ModelScope `pspdada/ChartArena`（https://modelscope.cn/datasets/pspdada/ChartArena），
 * 仓库内 LICENSE 为 Apache-2.0，页面同时标注「仅供学术研究使用」；本项目只在本地取一份小子集做
 * 公开评测，不复制图片/标注进仓库，报告只写聚合指标与图片哈希前缀。
 *
 * 子集：柱状图 / 折线图 / 饼图 × 扫描印刷 / 随拍印刷 / 随拍手绘，默认中文，每格取前 N 张（默认 8，确定性取排序靠前）。
 * 流程：启动 Vite dev → 无头 Chromium 打开 bench.html → 逐张以 data URL 调 `__benchRunRaster` 跑真实管线
 * → 统计分类准确率、核验状态分布、宽松数值召回（对 anno 表格里的数值按 5% 容差贪心匹配）。
 */

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VITE_BIN = join(REPO_ROOT, "apps/web/node_modules/vite/bin/vite.js");
const DEFAULT_DIR = join(REPO_ROOT, ".cache/chartarena");
const DEFAULT_OUT = join(REPO_ROOT, "docs/bench-chartarena.md");
const MS_BASE =
  "https://www.modelscope.cn/api/v1/datasets/pspdada/ChartArena/repo?Revision=master&FilePath=";

const HELP = `ChartArena 真实照片子集评测（外部数据，本地按需下载，不进 CI）

用法：pnpm bench:chartarena [选项]

选项：
  --dir <dir>         本地数据缓存目录（默认 .cache/chartarena，已 gitignore）
  --per-cell <n>      每个（图型 × 场景）格取前 n 张（默认 8，中文 3×3 格共 72 张）
  --lang <zh|en>      语言子集（默认 zh；本产品 OCR 以中文为主）
  --limit <n>         只跑前 n 例（冒烟用）
  --out <file>        报告输出路径（默认 docs/bench-chartarena.md）
  --json <file>       另存逐例明细 JSON（含点标签/数值/来源/标记/冲突，供问题分析）
  --no-write          只打印指标，不写报告
  --verbose           打印每例预测与匹配情况
  --concurrency <n>   并行页面数（默认 2）
  --port <n>          Vite 端口（默认自动选空闲端口）
  -h, --help          显示帮助`;

interface ArenaRow {
  img_path: string;
  anno: string;
  chart_type: string;
  img_type: string;
  lang_type: string;
}

const TYPE_MAP: Record<string, "bar" | "line" | "pie"> = {
  柱状图: "bar",
  折线图: "line",
  饼图: "pie",
};

interface RasterResult {
  ok: boolean;
  ms: number;
  prediction: {
    chartType: string;
    points: {
      label: string | null;
      value: number | null;
      source?: string;
      flags?: string[];
      segments?: (number | null)[];
    }[];
    conflictReported: boolean;
    unsupported?: string[];
    seriesCount?: number;
    calibrated?: boolean;
    calibSource?: string | null;
  } | null;
  conflicts: { kind: string; messageToUser: string; target?: { pointIndex?: number } }[];
  rightCalibrated: boolean;
  answered: string | null;
  verification: string | null;
  confidence: number | null;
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

function mimeOf(bytes: Uint8Array): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes[0] === 0x52 && bytes[1] === 0x49) return "image/webp";
  if (bytes[0] === 0x47 && bytes[1] === 0x49) return "image/gif";
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return "image/bmp";
  return "image/png";
}

async function ensureFile(path: string, urlPath: string, retries = 3): Promise<void> {
  if (existsSync(path)) {
    const st = await readFile(path).catch(() => null);
    if (st && st.length > 100) return;
  }
  await mkdir(dirname(path), { recursive: true });
  let lastErr = "";
  for (let i = 0; i < retries; i += 1) {
    try {
      const res = await fetch(`${MS_BASE}${encodeURIComponent(urlPath)}`, {
        redirect: "follow",
        signal: AbortSignal.timeout(90_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 100) throw new Error(`响应过短 ${buf.length}B`);
      await writeFile(path, buf);
      return;
    } catch (error) {
      lastErr = error instanceof Error ? error.message : String(error);
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
  throw new Error(`下载失败 ${urlPath}：${lastErr}`);
}

interface CaseOutcome {
  id: string;
  detail?: RasterResult;
  chartType: "bar" | "line" | "pie";
  imgType: string;
  lang: string;
  ok: boolean;
  ms: number;
  predType: string | null;
  status: string | null;
  error?: string;
  goldCount: number;
  matchedCount: number;
  points: number;
}

const parsed = parseArgs({
  options: {
    dir: { type: "string" },
    "per-cell": { type: "string" },
    lang: { type: "string" },
    limit: { type: "string" },
    out: { type: "string" },
    json: { type: "string" },
    "no-write": { type: "boolean", default: false },
    verbose: { type: "boolean", default: false },
    concurrency: { type: "string" },
    port: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  },
});
if (parsed.values.help) {
  console.log(HELP);
  process.exit(0);
}
const dataDir = parsed.values.dir ? resolve(process.cwd(), parsed.values.dir) : DEFAULT_DIR;
const perCell = parsed.values["per-cell"] ? Number(parsed.values["per-cell"]) : 8;
if (!Number.isInteger(perCell) || perCell <= 0) fail(`--per-cell 必须是正整数`);
const langArg = parsed.values.lang ?? "zh";
if (langArg !== "zh" && langArg !== "en") fail(`--lang 只能是 zh 或 en`);
const langLabel = langArg === "zh" ? "中文" : "英文";
const limit = parsed.values.limit !== undefined ? Number(parsed.values.limit) : undefined;
if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0)) fail("--limit 必须是正整数");
const concurrency = parsed.values.concurrency ? Number(parsed.values.concurrency) : 2;
if (!Number.isInteger(concurrency) || concurrency <= 0 || concurrency > 8) {
  fail("--concurrency 必须是 1–8 的整数");
}
const outPath = parsed.values.out ? resolve(process.cwd(), parsed.values.out) : DEFAULT_OUT;
const writeReport = parsed.values["no-write"] !== true;

if (!existsSync(VITE_BIN)) fail(`找不到 Vite：${VITE_BIN}（先运行 pnpm install）`);

console.log(`ChartArena 数据目录：${dataDir}`);
console.log("检查 / 下载 ChartArena.jsonl 与 LICENSE（Apache-2.0，页面标注仅供学术研究使用）…");
const annoPath = join(dataDir, "ChartArena.jsonl");
const licensePath = join(dataDir, "LICENSE");
await ensureFile(annoPath, "ChartArena.jsonl");
await ensureFile(licensePath, "LICENSE");
const rows = (await readFile(annoPath, "utf-8"))
  .split("\n")
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l) as ArenaRow);

// 选择子集：三类图 × 三种场景 × 指定语言，每格按 img_path 排序取前 n 张（确定性）
const byCell = new Map<string, ArenaRow[]>();
for (const row of rows) {
  if (!(row.chart_type in TYPE_MAP)) continue;
  if (row.lang_type !== langLabel) continue;
  const key = `${TYPE_MAP[row.chart_type]}|${row.img_type}`;
  const arr = byCell.get(key) ?? [];
  arr.push(row);
  byCell.set(key, arr);
}
const selected: { row: ArenaRow; chartType: "bar" | "line" | "pie"; id: string }[] = [];
for (const key of [...byCell.keys()].sort()) {
  const [ct, imgType] = key.split("|") as ["bar" | "line" | "pie", string];
  const picks = byCell
    .get(key)!
    .slice()
    .sort((a, b) => (a.img_path < b.img_path ? -1 : a.img_path > b.img_path ? 1 : 0))
    .slice(0, perCell);
  for (const row of picks) {
    const hash = row.img_path.replace(/^images\//, "").replace(/\.[a-z0-9]+$/i, "");
    selected.push({ row, chartType: ct, id: `${ct}-${imgType}-${hash.slice(0, 8)}` });
  }
}
const tasks = limit !== undefined ? selected.slice(0, limit) : selected;
console.log(
  `子集：${tasks.length} 张（${langLabel}，柱/折线/饼 × 扫描印刷/随拍印刷/随拍手绘，每格 ${perCell} 张）`,
);

console.log("下载图片（本地缓存，不入库）…");
{
  let cursor = 0;
  let done = 0;
  const workers = Array.from({ length: Math.min(4, tasks.length) }, async () => {
    for (;;) {
      const i = cursor;
      cursor += 1;
      const task = tasks[i];
      if (!task) return;
      const hash = task.row.img_path.replace(/^images\//, "");
      await ensureFile(join(dataDir, "images", hash), task.row.img_path);
      done += 1;
      if (done % 10 === 0 || done === tasks.length) console.log(`  进度 ${done}/${tasks.length}`);
    }
  });
  await Promise.all(workers);
}

let server: ChildProcess | null = null;
let browser: Browser | null = null;
let exitCode = 0;

async function cleanup(): Promise<void> {
  try {
    await browser?.close();
  } catch {
    // 忽略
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
  const vitePort = parsed.values.port
    ? Number(parsed.values.port)
    : 5800 + Math.floor(Math.random() * 400);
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
      "找不到 Chromium/Chrome。请运行 `pnpm exec playwright-core install chromium-headless-shell`，或设置 CHROME_PATH。",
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
  for (let i = 0; i < Math.min(concurrency, tasks.length); i += 1) {
    const page = await browser.newPage();
    page.on("pageerror", (error) => {
      if (pageErrors.length < 5) pageErrors.push(error.message);
    });
    await page.goto(`${baseUrl}/bench.html`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => (window as { __benchReady?: boolean }).__benchReady === true,
      undefined,
      {
        timeout: 30_000,
      },
    );
    pages.push(page);
  }

  const startedAt = Date.now();
  const results: (CaseOutcome | null)[] = new Array(tasks.length).fill(null);
  let cursor = 0;
  let done = 0;
  console.log(`开始跑分：${tasks.length} 例，并发 ${pages.length} 页面`);
  await Promise.all(
    pages.map(async (page) => {
      for (;;) {
        const index = cursor;
        cursor += 1;
        const task = tasks[index];
        if (!task) return;
        const hash = task.row.img_path.replace(/^images\//, "");
        const bytes = await readFile(join(dataDir, "images", hash));
        const dataUrl = `data:${mimeOf(bytes)};base64,${bytes.toString("base64")}`;
        const res = (await page.evaluate(
          (input) => {
            const run = (
              window as { __benchRunRaster?: (s: string, q: string) => Promise<unknown> }
            ).__benchRunRaster;
            if (!run) throw new Error("bench harness 未就绪（缺少 __benchRunRaster）");
            return run(input.dataUrl, "最高的是哪一项？");
          },
          { dataUrl },
        )) as RasterResult;
        const gold = parseGoldNumbers(task.row.anno);
        const predVals = (res.prediction?.points ?? [])
          .flatMap((p) => [p.value, ...(p.segments ?? [])])
          .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
        const rec = res.ok ? matchRecall(gold, predVals) : { gold: gold.length, matched: 0 };
        results[index] = {
          id: task.id,
          detail: res,
          chartType: task.chartType,
          imgType: task.row.img_type,
          lang: task.row.lang_type,
          ok: res.ok,
          ms: res.ms,
          predType: res.prediction?.chartType ?? null,
          status: res.verification,
          ...(res.error ? { error: res.error } : {}),
          goldCount: rec.gold,
          matchedCount: rec.matched,
          points: predVals.length,
        };
        done += 1;
        if (done % 5 === 0 || done === tasks.length) {
          console.log(
            `  进度 ${done}/${tasks.length}（${((Date.now() - startedAt) / 1000).toFixed(0)}s）`,
          );
        }
        if (parsed.values.verbose) {
          console.log(
            `[${task.id}] gold=${task.chartType} pred=${res.prediction?.chartType ?? "∅"} status=${res.verification ?? "-"} match=${rec.matched}/${rec.gold} predN=${predVals.length}${res.error ? ` err=${res.error}` : ""}`,
          );
        }
      }
    }),
  );
  if (pageErrors.length > 0) console.warn(`页面异常：${pageErrors.join(" | ")}`);

  const outcomes = results.filter((r): r is CaseOutcome => r !== null);
  if (outcomes.length !== tasks.length) throw new Error("结果数量不符");

  const n = outcomes.length;
  const okRate = outcomes.filter((o) => o.ok).length / n;
  const classAcc = outcomes.filter((o) => o.predType === o.chartType).length / n;
  const statusCount = { pass: 0, warn: 0, fail: 0, none: 0 };
  for (const o of outcomes) {
    if (o.status === "pass") statusCount.pass += 1;
    else if (o.status === "warn") statusCount.warn += 1;
    else if (o.status === "fail") statusCount.fail += 1;
    else statusCount.none += 1;
  }
  const passWithGold = outcomes.filter((o) => o.status === "pass" && o.goldCount > 0);
  const passClean = passWithGold.filter(
    (o) => o.predType === o.chartType && o.points > 0 && o.matchedCount === o.points,
  ).length;
  const passMismatch = outcomes.filter(
    (o) => o.status === "pass" && o.predType !== o.chartType,
  ).length;
  const totalGold = outcomes.reduce((s, o) => s + o.goldCount, 0);
  const totalMatched = outcomes.reduce((s, o) => s + o.matchedCount, 0);
  const microRecall = totalGold > 0 ? totalMatched / totalGold : 0;
  const caseRecalls = outcomes.map((o) => (o.goldCount > 0 ? o.matchedCount / o.goldCount : 0));
  const macroRecall = caseRecalls.reduce((s, v) => s + v, 0) / n;
  const sortedMs = outcomes.map((o) => o.ms).sort((a, b) => a - b);
  const medianMs = sortedMs[Math.floor(n / 2)] ?? 0;
  const p90Ms = sortedMs[Math.min(n - 1, Math.floor(n * 0.9))] ?? 0;

  const confRows = (["bar", "line", "pie"] as const).map((ct) => {
    const cells = (["bar", "line", "pie"] as const).map(
      (pred) => outcomes.filter((o) => o.chartType === ct && o.predType === pred).length,
    );
    return `| ${ct} | ${cells.join(" | ")} |`;
  });
  const perType = (["bar", "line", "pie"] as const).map((ct) => {
    const sub = outcomes.filter((o) => o.chartType === ct);
    const m = sub.length || 1;
    const g = sub.reduce((s, o) => s + o.goldCount, 0);
    const mt = sub.reduce((s, o) => s + o.matchedCount, 0);
    return `| ${ct} | ${sub.length} | ${((sub.filter((o) => o.predType === ct).length / m) * 100).toFixed(1)}% | ${g > 0 ? ((mt / g) * 100).toFixed(1) : "—"}% | ${sub.filter((o) => o.status === "pass").length}/${sub.filter((o) => o.status === "warn").length}/${sub.filter((o) => o.status === "fail").length}/${sub.filter((o) => !o.status).length} |`;
  });
  const perImgType = [...new Set(outcomes.map((o) => o.imgType))].sort().map((it) => {
    const sub = outcomes.filter((o) => o.imgType === it);
    const m = sub.length || 1;
    const g = sub.reduce((s, o) => s + o.goldCount, 0);
    const mt = sub.reduce((s, o) => s + o.matchedCount, 0);
    return `| ${it} | ${sub.length} | ${((sub.filter((o) => o.predType === o.chartType).length / m) * 100).toFixed(1)}% | ${g > 0 ? ((mt / g) * 100).toFixed(1) : "—"}% |`;
  });
  const failures = outcomes
    .filter((o) => !o.ok || o.predType !== o.chartType || o.status === "fail")
    .slice(0, 8)
    .map(
      (o) =>
        `- \`${o.id}\`（${o.imgType}）：预测 ${o.predType ?? "∅"}、核验 ${o.status ?? "无"}、数值匹配 ${o.matchedCount}/${o.goldCount}${o.error ? `、错误 ${o.error}` : ""}`,
    );

  const lineRec = (
    (outcomes.filter((o) => o.chartType === "line").reduce((s, o) => s + o.matchedCount, 0) /
      Math.max(
        1,
        outcomes.filter((o) => o.chartType === "line").reduce((s, o) => s + o.goldCount, 0),
      )) *
    100
  ).toFixed(1);
  const barRec = (
    (outcomes.filter((o) => o.chartType === "bar").reduce((s, o) => s + o.matchedCount, 0) /
      Math.max(
        1,
        outcomes.filter((o) => o.chartType === "bar").reduce((s, o) => s + o.goldCount, 0),
      )) *
    100
  ).toFixed(1);
  const pieRec = (
    (outcomes.filter((o) => o.chartType === "pie").reduce((s, o) => s + o.matchedCount, 0) /
      Math.max(
        1,
        outcomes.filter((o) => o.chartType === "pie").reduce((s, o) => s + o.goldCount, 0),
      )) *
    100
  ).toFixed(1);
  const report = `# ChartArena 真实照片子集评测（外部基准，本地运行）

> 数据来源：ModelScope \`pspdada/ChartArena\`（<https://modelscope.cn/datasets/pspdada/ChartArena>）；仓库内 \`LICENSE\` 为 Apache-2.0，数据集页面同时标注「仅供学术研究使用」。**图片与标注不复制进本仓库**，本报告只保留聚合指标与哈希前缀；复现需本地运行 \`pnpm bench:chartarena\`（脚本会按需下载到 \`.cache/chartarena\`，已 gitignore）。
> 生成时间：${new Date().toISOString()}；子集：${langLabel}，柱/折线/饼 × 扫描印刷/随拍印刷/随拍手绘，每格 ${perCell} 张，共 ${n} 张；总耗时 ${Math.round((Date.now() - startedAt) / 100) / 10}s。
> 口径：无头 Chromium 里把原图（长边 >1600 px 时等比缩到 1600）直接喂真实管线（透视校正 → 几何 + Tesseract OCR → 融合 → 核验），不启用 Tier 1 VLM。**这是外部真实照片集，非本仓库合成集**；不在 CI 里跑。

## 指标

| 指标 | 数值 | 说明 |
| --- | --- | --- |
| 样本数 | ${n} | ${langLabel}；每格 ${perCell} 张 |
| 管线成功产出 IR | ${(okRate * 100).toFixed(1)}% | 未抛异常即计入 |
| 图型分类准确率 | ${(classAcc * 100).toFixed(1)}% | 预测 bar/line/pie vs 数据集 chart_type |
| 核验状态 pass / warn / fail / 无 | ${statusCount.pass} / ${statusCount.warn} / ${statusCount.fail} / ${statusCount.none} | 真实照片上的自检状态分布 |
| pass 中「分类正确且预测值全部命中金标」 | ${passClean} / ${passWithGold.length} | 有金标数值的 pass 例里，没有一条预测值落在金标 ±5% 之外；其余 pass 为折线标注误读/多系列未覆盖全部曲线（pass 只表示有对照证据且未触发冲突，不等于完整正确） |
| 宽松数值召回（micro） | ${(microRecall * 100).toFixed(1)}% | anno 表格跳过首列类别后抽纯数值单元，同值 ±5%（下限 0.02）贪心一对一匹配 |
| 宽松数值召回（macro 平均） | ${(macroRecall * 100).toFixed(1)}% | 每张图召回率的平均值 |
| 单例耗时（中位 / P90） | ${medianMs} ms / ${p90Ms} ms | 桌面无头 Chromium 客户端口径 |

## 图型细分

| 图型 | 例数 | 分类准确率 | 数值召回（micro） | pass/warn/fail/无 |
| --- | --- | --- | --- | --- |
${perType.join("\n")}

## 场景细分

| 场景 | 例数 | 分类准确率 | 数值召回（micro） |
| --- | --- | --- | --- |
${perImgType.join("\n")}

## 混淆矩阵（行=金标，列=预测）

| 金标 \\ 预测 | bar | line | pie |
| --- | --- | --- | --- |
${confRows.join("\n")}

## 典型未过案例（最多 8 条）

${failures.length > 0 ? failures.join("\n") : "无"}

## 已知局限

- 外部数据集，图片为扫描印刷/随拍印刷/随拍手绘三类真实场景，含中文图表；只取中文子集，英文未测；每格 ${perCell} 张为确定性取排序靠前，非随机抽样，指标只作参考。
- 数值召回为宽松启发式：anno 的 Markdown 表格解析仅跳过每行首列并收集其余单元中的纯数值（复合表头、合并单元、单位混写与多系列排列可能与管线输出口径不一致），故只报「召回」不报精确率/结构匹配；核验状态与分类准确率口径明确。
- 本产品只支持柱/折线/饼，ChartArena 的雷达图/箱线图/组合图/流程图/思维导图不在范围内；未启用 Tier 1 VLM。
- 核验层 \`pass\` 口径已收紧为「至少有一路独立对照证据且未触发冲突」：柱/折线须刻度标定（未标定报 \`no_calibration\`），饼图须全部扇区都有百分比图注且合计 100±2（缺图注的饼图不再按几何角度恒为 100% 判过，改报 \`label_missing\` 警告），所有点都没读出数值也报 \`label_missing\`、置信度上限 0.4；本次 ${passWithGold.length} 个带金标数值的 pass 例中有 ${passClean} 个预测值全部命中、${passMismatch} 个连图型都分错，其余 ${passWithGold.length - passClean - passMismatch} 个为折线标注误读/多系列只覆盖一条曲线（几何与标注同向一致但金标另有其值）。pass 仍不等于完整正确，与合成集的 300/300 不能等同。
- 结果未人工逐图核验；真实手机翻拍与 ChartArena 的扫描/印刷照片仍非同一分布。
- 几何层图型分类 ${(classAcc * 100).toFixed(1)}%，但仍有残留问题：紫边手绘斜线柱（\`2181436b\`）第 4 根右侧被照片裁掉；深蓝渐变亮柱（\`07158db1\`）10 根只分出 8 根；第十六轮堆叠柱/分组柱/饼图扇区重写后 \`189e4045\` 3→15 pass、\`04ad9a5c\` 14/20、\`2b2ed07d\` 8→14、\`0ddfa99c\` 8→15、\`1d26c339\` 5→10，饼图召回 24.7%→43.4%，刻度数字碎片合并后 \`21269f28\`/\`0feb67b2\` 改善；多色折线已按主色/中性灰/图例色点拆分（\`102774a8\` 3 条、\`0e654ac0\` 5 条、\`20de364c\` 3 条含灰线）；第十八轮新增黑白/同色线型多系列拆分的通用链路（局部对比度 Otsu 墨迹 + 横竖网格/文字清理 + 种子斜率追踪与交叉穿越 + 虚线短划串链 + 迭代擦除走廊）与融合多系列点数对齐：\`21269f28\` pass 8→14/14（实线+虚线 2 条）、\`00071c7e\` fail 10→pass 19/42（黑粗线+灰细线 2 条）、\`072d9b35\` 6→13（2 条）、\`160a072d\` 5→12（4 条含虚线链）、\`17c79247\` 抬高透视触发阈值 \`MIN_STRENGTH\` 0.012→0.02 后恢复 14 条并经点数对齐 pass 149/224；其余 66 例零回归。第十九轮饼图链路与手绘场景（\`packages/extract-geo\`：彩色饼窄段吸收/同色相笔触合并/深描边分离、灰阶饼旧版严格校验闸门 + RANSAC 椭圆 + 外缘点拟合 + 极坐标脊线/白缝切分 + 多楔块并集；\`packages/ir\`：饼外环绕标注按角度配对（几何过碎时收紧阈值避免假冲突）、单数字碎片不再当百分比、明确「数字%」低行置信兜底；\`packages/verify\`：零图注话术区分完全没读到）：\`077942e4\` 5→8/8、\`1948a4ed\` 8→9/9、\`109c1c06\` 0→4/10、\`11ad3a9f\` 2→7/10、\`271c3df7\` 0→2/5、\`11ebdbb0\` 1→3/5、\`1636bbf5\`/\`18471b85\`/\`0d449eb0\`/\`28131f99\`/\`28206fed\`/\`2b7ea3be\` fail→warn、\`0527eb57\` warn→pass；饼图宽松召回 42.2%→${pieRec}%、饼图 pass/warn/fail 0/12/12→1/23/0（饼图不再有 fail）、整体 micro 50.4%→52.1%、macro 42.6%→45.5%、pass/warn/fail 20/31/21→21/42/9；扫描印刷 70.0%→70.7%、随拍印刷 35.8%→39.2%、随拍手绘 19.5%→21.1%（折线/柱/分类与核验 pass 不变，零跨题型回退）。残留：\`1d4955bc\`/\`13d7a61f\` 低清与网格干扰下仍未拆出；\`072d9b35\` 第三条虚线、\`00071c7e\` 灰线左半、\`160a072d\` 双轴右轴未标定；\`17c79247\` 横轴日期 OCR 缺失仍按 12 类目重采样；手绘彩色饼（\`2c1c93e2\`/\`201ac77a\`）已收敛为实际绘制扇区，但手写百分比 OCR 读不出、绘制角度与手写标注本身差 1–3 个百分点，宽松召回 2→0 / 1→0（核验 fail→warn，已如实标注为几何推断）；灰阶花纹饼（\`10f94e3f\` 5→4/11、\`2600b276\` 4→3/8、\`109c1c06\`/\`25b92d9e\` 等）仍会混入 4–5° 伪分界或把大扇区分碎，且缺百分比图注/手写标注无法判 pass（折线宽松召回 ${lineRec}%、柱 ${barRec}%、饼 ${pieRec}%）。 第二十一轮（v0.38，2027-01-02，饼图微小伪分界合并 + 折线中文类目重采样兜底）：\`packages/extract-geo\` 新增 \`collapseTinyPieSlices\`（把夹在两个 ≥2% 扇区之间的 <2%（7.2°）伪分界并入更大邻扇区，保留首尾与真实小扇区，总覆盖角度不变）并在 \`analyzePixels\` 饼图分支应用；\`packages/ir\` 的 \`resampleLineByCategoryTicks\` 在无数字类目行时允许紧贴绘图区下方的等距中文类目行（多系列强制重采样用，数字类目仍优先）。ChartArena 72 张复跑：IR 100.0%、图型分类 100.0%、宽松召回 micro 52.1%→52.9% / macro 45.5%→46.7%、核验 pass 21 / warn 42 / fail 9 / 无 0（不变）；饼图 52.4%→57.2%、随拍印刷 39.2%→41.9%（柱 53.3%、折线 51.6%、扫描印刷 70.7%、随拍手绘 21.1% 不变）；逐例零回退：\`109c1c06\` 4→6/10、\`10f94e3f\` 4→5/11、\`25b92d9e\` 4→5/10、\`2600b276\` 3→5/8、\`28131f99\` 2→4/10（\`0d1e25d3\`/\`0d449eb0\` 匹配数不变，其余 65 例逐例不变）。残留：\`17c79247\` 横轴日期 OCR 缺失仍按 12 类目重采样；手绘/低清未标定 18 例（184 个金标数值）与 \`160a072d\` 右轴未标定未解；\`143ac331\`/\`20de364c\` 金标数值已全中但标签配对假冲突仍 fail。
`;

  if (writeReport) {
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, report, "utf-8");
  }
  if (parsed.values.json) {
    const jsonPath = resolve(process.cwd(), parsed.values.json);
    const detailRows = outcomes.map((o) => ({
      id: o.id,
      goldType: o.chartType,
      imgType: o.imgType,
      ok: o.ok,
      status: o.status,
      reachedPass: o.status === "pass",
      goldCount: o.goldCount,
      matchedCount: o.matchedCount,
      prediction: o.detail?.prediction ?? null,
      conflicts: o.detail?.conflicts ?? [],
      confidence: o.detail?.confidence ?? null,
      rightCalibrated: o.detail?.rightCalibrated ?? false,
      error: o.detail?.error ?? null,
    }));
    await mkdir(dirname(jsonPath), { recursive: true });
    await writeFile(jsonPath, JSON.stringify(detailRows, null, 2), "utf-8");
    console.log(`已写入逐例明细：${jsonPath}`);
  }
  console.log(`数据集：${n} 例（ChartArena ${langLabel}子集，真实照片）`);
  console.log(`管线成功产出 IR    ${(okRate * 100).toFixed(1)}%`);
  console.log(`图型分类准确率      ${(classAcc * 100).toFixed(1)}%`);
  console.log(
    `核验 pass/warn/fail/无  ${statusCount.pass}/${statusCount.warn}/${statusCount.fail}/${statusCount.none}`,
  );
  console.log(
    `数值召回 micro/macro  ${(microRecall * 100).toFixed(1)}% / ${(macroRecall * 100).toFixed(1)}%`,
  );
  console.log(`耗时（中位 / P90）  ${medianMs} ms / ${p90Ms} ms`);
  if (writeReport) console.log(`已写入：${outPath}`);
  if (exitCode !== 0) process.exitCode = exitCode;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  exitCode = 1;
  process.exitCode = 1;
} finally {
  await cleanup();
}
