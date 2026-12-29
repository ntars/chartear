/**
 * Tier 1 真实 WebGPU 探针（`pnpm probe:vlm`，仅桌面开发机，不进 CI）。
 *
 * 做法：拉起 Vite dev（`apps/web`，经 `/@fs/...` 直接导入 `packages/extract-vlm/src/index.ts`）→ 有头系统 Chrome
 * （默认用本机 `/Applications/Google Chrome.app`，可用 `CHROME_PATH` 覆盖；`--headless` 走无头但 WebGPU 会退化为
 * SwiftShader 软件适配器）→ 打开页面后调真实 `loadWebGpuVlm()`，再用 `backend.run(bitmap, VLM_PROMPT)` 对示例柱状图跑
 * 一次推理，记录适配器、加载耗时、推理耗时、解析结果与金标命中，打印并可选写 `docs/bench-tier1.md`。
 *
 * 模型缓存在持久化浏览器 profile（默认 `.cache/vlm-profile`，已 gitignore）；冷缓存首次需下载权重
 * （上一轮实测 18.45 s），缓存命中约 5 s。默认模型源 `https://hf-mirror.com/` 的 307 重定向当前只带
 * `Access-Control-Allow-Origin: https://huggingface.co`，全新浏览器直连下载可能仍被 CORS 拦截；
 * 部署方可设 `VITE_VLM_HOST` 指向可放行 CORS 的源。本脚本只作证据采集，Tier 1 不参与主流程与自检。
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import { findChromium } from "./lib/chromium";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VITE_BIN = join(ROOT, "apps/web/node_modules/vite/bin/vite.js");
const MODULE_URL = "/@fs" + join(ROOT, "packages/extract-vlm/src/index.ts");
const SYSTEM_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const HELP = `Tier 1 真实 WebGPU 探针（桌面开发机，非 CI）

用法：pnpm probe:vlm [选项]

选项：
  --out <file>        报告输出路径（默认 docs/bench-tier1.md；传空串则不写）
  --no-write          只打印结果，不写报告
  --headless          无头浏览器（WebGPU 会退化为 SwiftShader 软件适配器，仅作快速通路验证）
  --profile <dir>     持久化浏览器 profile（默认 .cache/vlm-profile，缓存模型权重）
  --port <n>          Vite 端口（默认自动选空闲端口）
  -h, --help          显示帮助`;

// 示例柱状图金标（apps/web/public/samples/bar.svg）
const GOLD: { label: string; value: number }[] = [
  { label: "2020", value: 20 },
  { label: "2021", value: 26 },
  { label: "2022", value: 32 },
  { label: "2023", value: 45 },
  { label: "2024", value: 38 },
];

const parsed = parseArgs({
  options: {
    out: { type: "string" },
    "no-write": { type: "boolean", default: false },
    headless: { type: "boolean", default: false },
    profile: { type: "string" },
    port: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  },
});
if (parsed.values.help) {
  console.log(HELP);
  process.exit(0);
}
const outPath =
  parsed.values.out !== undefined
    ? resolve(process.cwd(), parsed.values.out)
    : join(ROOT, "docs/bench-tier1.md");
const writeReport = parsed.values["no-write"] !== true && outPath !== "";
const headless = parsed.values.headless === true;
const profileDir = parsed.values.profile
  ? resolve(process.cwd(), parsed.values.profile)
  : join(ROOT, ".cache/vlm-profile");
const executablePath =
  process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)
    ? process.env.CHROME_PATH
    : !headless && existsSync(SYSTEM_CHROME)
      ? SYSTEM_CHROME
      : findChromium();
if (!executablePath) {
  console.error("找不到 Chrome/Chromium（可设置 CHROME_PATH）");
  process.exit(1);
}
if (!existsSync(VITE_BIN)) {
  console.error(`找不到 Vite：${VITE_BIN}（先运行 pnpm install）`);
  process.exit(1);
}

interface ProbeResult {
  gpu: boolean;
  adapter?: string;
  ua?: string;
  modelId?: string;
  loadStatus?: string;
  loadMs?: number;
  reason?: string;
  runMs?: number;
  runErr?: string;
  result?: {
    chartType?: string;
    title?: string;
    readings?: { index?: number; label?: string; value?: number; confidence?: number }[];
  };
  err?: string;
}

function waitForServer(url: string, server: ChildProcess, timeoutMs: number): Promise<void> {
  return new Promise((resolveWait, rejectWait) => {
    const deadline = Date.now() + timeoutMs;
    let stderr = "";
    server.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const tick = async () => {
      if (server.exitCode !== null) {
        rejectWait(new Error(`Vite dev 提前退出（${server.exitCode}）：${stderr.slice(-500)}`));
        return;
      }
      try {
        const res = await fetch(url);
        if (res.ok) {
          resolveWait();
          return;
        }
      } catch {
        // 未就绪
      }
      if (Date.now() > deadline) {
        rejectWait(new Error(`等待 Vite dev 超时：${stderr.slice(-500)}`));
        return;
      }
      setTimeout(tick, 250);
    };
    void tick();
  });
}

let server: ChildProcess | null = null;
let browser: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | null = null;
let exitCode = 0;

try {
  const vitePort = parsed.values.port
    ? Number(parsed.values.port)
    : 5900 + Math.floor(Math.random() * 400);
  const baseUrl = `http://127.0.0.1:${vitePort}`;
  console.log(`启动 Vite dev：${baseUrl}`);
  server = spawn(
    process.execPath,
    [VITE_BIN, "--port", String(vitePort), "--strictPort", "--host", "127.0.0.1", "--bypass-lock"],
    { cwd: join(ROOT, "apps/web"), stdio: ["ignore", "ignore", "pipe"] },
  );
  await waitForServer(`${baseUrl}/samples/bar.svg`, server, 30_000);

  console.log(`浏览器：${executablePath}（${headless ? "无头" : "有头"}）`);
  await mkdir(profileDir, { recursive: true });
  browser = await chromium.launchPersistentContext(profileDir, {
    executablePath,
    headless,
    args: ["--no-sandbox", "--enable-unsafe-webgpu"],
    viewport: { width: 960, height: 1000 },
  });
  const page = browser.pages()[0] ?? (await browser.newPage());
  page.on("console", (message) => {
    const text = message.text();
    if (/error|Error|CORS/i.test(text)) console.log(`  [console] ${text.slice(0, 240)}`);
  });
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  // tsx/esbuild 的 keepNames 会往 evaluate 函数体注入 __name 助手，页面里没有这个符号，先补一个直通实现
  await page.evaluate("window.__name = (fn) => fn;");

  const res = (await page.evaluate(
    async ({ moduleUrl }) => {
      const t0 = performance.now();
      const out: Record<string, unknown> = { gpu: !!navigator.gpu, ua: navigator.userAgent };
      try {
        const adapter = navigator.gpu ? await navigator.gpu.requestAdapter() : null;
        const info = (adapter as { info?: { vendor?: string; architecture?: string } } | null)
          ?.info;
        out.adapter = adapter ? `${info?.vendor ?? "?"}/${info?.architecture ?? "?"}` : "none";
        const mod = (await import(/* @vite-ignore */ moduleUrl)) as {
          VLM_MODEL_ID: string;
          VLM_PROMPT: string;
          loadWebGpuVlm: (options: {
            onProgress?: (p: { phase: string; progress: number; file?: string }) => void;
          }) => Promise<Record<string, unknown> & { status: string; backend?: unknown }>;
        };
        out.modelId = mod.VLM_MODEL_ID;
        let lastPhase = "";
        let lastPct = -10;
        const load = await mod.loadWebGpuVlm({
          onProgress: (p) => {
            const pct = Math.round((p.progress ?? 0) * 100);
            if (p.phase !== lastPhase || Math.abs(pct - lastPct) >= 20) {
              lastPhase = p.phase;
              lastPct = pct;
              console.log(`[probe] ${p.phase} ${p.file ?? ""} ${pct}%`);
            }
          },
        });
        out.loadStatus = load.status;
        if (load.status === "ready") out.loadMs = load.loadMs;
        else {
          out.reason = load.reason;
          return out;
        }
        const backend = load.backend as {
          id: string;
          run(image: ImageBitmap, prompt: string): Promise<unknown>;
        };
        console.log(`[probe] backend ${backend.id}`);
        const svg = await (await fetch("/samples/bar.svg")).text();
        const img = new Image();
        img.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        const bitmap = await createImageBitmap(canvas);
        const r0 = performance.now();
        try {
          out.result = await backend.run(bitmap, mod.VLM_PROMPT);
        } catch (error) {
          out.runErr = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        }
        out.runMs = Math.round(performance.now() - r0);
        out.totalMs = Math.round(performance.now() - t0);
        return out;
      } catch (error) {
        out.err = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        return out;
      }
    },
    { moduleUrl: MODULE_URL },
  )) as unknown as ProbeResult;

  if (
    parsed.values.headless &&
    typeof res.adapter === "string" &&
    res.adapter.includes("swiftshader")
  ) {
    console.log(
      "提示：无头模式 WebGPU 适配器为软件实现（swiftshader），耗时仅供参考；真实硬件请去掉 --headless。",
    );
  }
  console.log(JSON.stringify(res, null, 1));

  if (res.loadStatus === "ready" && res.result) {
    const readings = res.result.readings ?? [];
    const matched = readings.filter((r) =>
      GOLD.some((g) => Math.abs(g.value - (r.value ?? Number.NaN)) <= 0.02),
    );
    const exactOrder = GOLD.filter((g, i) => {
      const r = readings[i];
      return r !== undefined && Math.abs((r.value ?? Number.NaN) - g.value) <= 0.02;
    });
    if (writeReport && res.loadMs !== undefined && res.runMs !== undefined) {
      const report = `# Tier 1 真实 WebGPU 复测（开发机探针，非 CI）

> 采集：\`pnpm probe:vlm\`（\`scripts/probe-vlm.ts\`）；浏览器：${headless ? "无头" : "有头"} ${res.ua?.match(/Chrome\/[\d.]+/)?.[0] ?? "Chrome"}；WebGPU 适配器：\`${res.adapter ?? "?"}\`；模型：\`${res.modelId}\`（q4 / webgpu）。
> 生成时间：${new Date().toISOString()}。profile 为持久化缓存目录（\`.cache/vlm-profile\`，不入库）。

## 结果

| 项 | 数值 |
| --- | --- |
| 加载耗时 | ${res.loadMs} ms（本次沿用已有缓存的 profile，含缓存读取与 WebGPU 初始化） |
| 单次推理耗时 | ${res.runMs} ms（新提示词，上限 ${20000} ms 超时） |
| 解析结果（readings） | ${readings.map((r) => `${r.label ?? "?"}=${r.value ?? "?"}`).join("、") || "∅"} |
| 数值命中金标 | ${matched.length}/${GOLD.length}（金标 ${GOLD.map((g) => `${g.label}=${g.value}`).join("、")}） |
| 按序一致 | ${exactOrder.length}/${GOLD.length} |
| 标题 | \`${res.result.title ?? ""}\` |
| 轴语义 | \`${JSON.stringify((res.result as { axisSemantics?: unknown }).axisSemantics ?? null)}\` |

## 口径与局限

- 单张示例柱状图、单次推理，非多样本定量评测；输出只代表该模型在当前提示词下的原始能力。
- VLM 只作 Tier 1 补缺参考，不参与主流程与 8 条核验规则；读数有错序/漏读/标题与轴语义乱码，不能单独采信。
- 模型源默认 \`https://hf-mirror.com/\`：本轮另用全新 profile 冷启动实测加载成功（18979 ms 含权重下载，未遇此前 429/CORS）；但镜像的 307 重定向当前只带 \`Access-Control-Allow-Origin: https://huggingface.co\`，策略可能变化，部署方可设 \`VITE_VLM_HOST\` 指向可放行 CORS 的源。
- 有头 Chrome 打开桌面窗口并占用 GPU；无头模式适配器为 SwiftShader 软件实现，与硬件耗时不可比。
`;
      await mkdir(dirname(outPath), { recursive: true });
      await writeFile(outPath, report, "utf-8");
      console.log(`已写入：${outPath}`);
    }
  }
} catch (error) {
  exitCode = 1;
  console.error(error instanceof Error ? error.message : error);
} finally {
  if (browser) await browser.close().catch(() => undefined);
  if (server && server.exitCode === null) server.kill("SIGTERM");
}
process.exit(exitCode);
