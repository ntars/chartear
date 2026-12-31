/**
 * Tier 1 真实 WebGPU 多样本探针（`pnpm probe:vlm`，仅桌面开发机，不进 CI）。
 *
 * 做法：拉起 Vite dev（`apps/web`）→ 有头系统 Chrome（默认 `/Applications/Google Chrome.app`，可用 `CHROME_PATH`
 * 覆盖；`--headless` 走无头但 WebGPU 会退化为 SwiftShader 软件适配器）→ 打开 `bench.html` 夹具页 →
 * 通过 `/@fs/.../packages/extract-vlm/src/index.ts` 导入真实 `loadWebGpuVlm()`，通过 `/src/pipeline.ts`
 * 导入真实 `analyzeChart` 与 `enrichWithVlm`。
 *
 * 对固定 13 例多样本套件（示例图 3 + 合成集柱/折线/饼干净与故障 + 缺值 gap + 降质 1）：
 * ① 同一张栅格图跑 Tier 0 真实管线（几何 + Tesseract OCR + 融合 + 核验）；
 * ② 同一张栅格图跑 Tier 1 `backend.run(bitmap, VLM_PROMPT)` 原始解析读数；
 * ③ 调 `enrichWithVlm(ir, vlm)` 检验「只在缺值时补缺」是否改变输出、净增益与回退行为；
 * 记录加载/推理耗时、解析成功/失败与回退，写 `docs/bench-tier1.md`。
 *
 * 模型缓存在持久化浏览器 profile（默认 `.cache/vlm-profile`，已 gitignore）；冷缓存首次需下载权重。
 * 本脚本只作证据采集，Tier 1 不参与主流程与自检，VLM 读数不写入自检、不覆盖几何/OCR。
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import { findChromium } from "./lib/chromium";
import { renderVlmReport } from "./lib/vlm-report";
import {
  buildVlmSuite,
  scoreSample,
  summarizeScored,
  type ConflictSnapshot,
  type ProbeMeta,
  type SampleMeasurement,
  type Tier0PointSnapshot,
  type VlmResultSnapshot,
  type VlmSuiteSample,
} from "./lib/vlm-suite";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VITE_BIN = join(ROOT, "apps/web/node_modules/vite/bin/vite.js");
const MODULE_URL = "/@fs" + join(ROOT, "packages/extract-vlm/src/index.ts");
const PIPELINE_URL = "/src/pipeline.ts";
const SYSTEM_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const HELP = `Tier 1 真实 WebGPU 多样本探针（桌面开发机，非 CI）

用法：pnpm probe:vlm [选项]

选项：
  --suite <name>      样本套件：multi（默认，固定 13 例多样本）| single（只跑示例柱状图）
  --only <ids>        只跑指定样本 id（逗号分隔，调试用）
  --limit <n>         只跑前 n 例（冒烟用）
  --host <url>        模型源覆盖（默认 https://hf-mirror.com/；也可用 VITE_VLM_HOST）
  --out <file>        报告输出路径（默认 docs/bench-tier1.md；传空串则不写）
  --no-write          只打印结果，不写报告
  --headless          无头浏览器（WebGPU 会退化为 SwiftShader 软件适配器，仅作快速通路验证）
  --profile <dir>     持久化浏览器 profile（默认 .cache/vlm-profile，缓存模型权重）
  --port <n>          Vite 端口（默认自动选空闲端口）
  -h, --help          显示帮助

前置：pnpm install && pnpm fetch:ocr；有头系统 Chrome 与可用 WebGPU。`;

interface IrPointLike {
  index?: number;
  label?: string;
  value?: number | null;
  source?: string;
  flags?: string[];
  confidence?: number;
}

interface IrTextFieldLike {
  text?: string;
  source?: string;
}

interface IrConflictLike {
  kind: string;
  target?: { pointIndex?: number };
  messageToUser?: string;
}

interface IrLike {
  chartType?: string;
  title?: IrTextFieldLike;
  xAxis?: { label?: IrTextFieldLike };
  yAxis?: { label?: IrTextFieldLike; unit?: IrTextFieldLike; calibrated?: boolean };
  series?: { points?: IrPointLike[] }[];
  verification?: {
    status?: string;
    overallConfidence?: number;
    conflicts?: IrConflictLike[];
  };
}

interface AnalyzeResultLike {
  ir: IrLike;
  timings: { geoMs: number; ocrMs: number; fuseMs: number; totalMs: number };
}

interface ExtractVlmModule {
  VLM_MODEL_ID: string;
  VLM_PROMPT: string;
  loadWebGpuVlm: (options: {
    remoteHost?: string;
    onProgress?: (p: { phase: string; progress: number; file?: string }) => void;
  }) => Promise<
    | {
        status: "ready";
        backend: { id: string; run(img: ImageBitmap, prompt: string): Promise<unknown> };
        loadMs?: number;
      }
    | { status: "unavailable"; reason: string }
  >;
}

interface PageProbeResult {
  gpu: boolean;
  adapter: string;
  ua: string;
  modelId: string | null;
  loadStatus: string;
  loadMs: number | null;
  loadReason: string | null;
  err?: string;
  samples: SampleMeasurement[];
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const parsed = parseArgs({
  options: {
    out: { type: "string" },
    "no-write": { type: "boolean", default: false },
    headless: { type: "boolean", default: false },
    profile: { type: "string" },
    port: { type: "string" },
    suite: { type: "string", default: "multi" },
    only: { type: "string" },
    limit: { type: "string" },
    host: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  },
});
if (parsed.values.help) {
  console.log(HELP);
  process.exit(0);
}
if (parsed.positionals.length > 0) fail(`未知参数：${parsed.positionals.join(" ")}\n\n${HELP}`);

const outPath =
  parsed.values.out !== undefined
    ? resolve(process.cwd(), parsed.values.out)
    : join(ROOT, "docs/bench-tier1.md");
const writeReport = parsed.values["no-write"] !== true && outPath !== "";
const headless = parsed.values.headless === true;
const profileDir = parsed.values.profile
  ? resolve(process.cwd(), parsed.values.profile)
  : join(ROOT, ".cache/vlm-profile");
const remoteHost = parsed.values.host ?? process.env.VITE_VLM_HOST ?? null;
const suite = parsed.values.suite ?? "multi";
if (suite !== "multi" && suite !== "single") {
  fail(`--suite 只能是 multi 或 single，收到：${suite}`);
}
const limit = parsed.values.limit !== undefined ? Number(parsed.values.limit) : undefined;
if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0)) {
  fail(`--limit 必须是正整数，收到：${parsed.values.limit}`);
}
const executablePath =
  process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)
    ? process.env.CHROME_PATH
    : !headless && existsSync(SYSTEM_CHROME)
      ? SYSTEM_CHROME
      : findChromium();
if (!executablePath) {
  fail("找不到 Chrome/Chromium（可设置 CHROME_PATH）");
}
if (!existsSync(VITE_BIN)) {
  fail(`找不到 Vite：${VITE_BIN}（先运行 pnpm install）`);
}
const ocrWorker = join(ROOT, "apps/web/public/ocr/worker.min.js");
if (!existsSync(ocrWorker)) {
  console.warn("提示：未找到 apps/web/public/ocr（先运行 pnpm fetch:ocr）；Tier 0 的 OCR 将降级。");
}

let samples: VlmSuiteSample[];
try {
  samples = buildVlmSuite(ROOT);
} catch (error) {
  fail(`构造多样本套件失败：${error instanceof Error ? error.message : String(error)}`);
}
if (suite === "single") samples = samples.filter((sample) => sample.id === "sample-bar");
if (parsed.values.only) {
  const onlyIds = new Set(
    parsed.values.only
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
  if (onlyIds.size === 0) fail("--only 需要至少一个样本 id");
  const known = new Set(samples.map((sample) => sample.id));
  const missing = [...onlyIds].filter((id) => !known.has(id));
  if (missing.length > 0) fail(`--only 含未知样本 id：${missing.join("、")}`);
  samples = samples.filter((sample) => onlyIds.has(sample.id));
}
if (limit !== undefined) samples = samples.slice(0, limit);
if (samples.length === 0) fail("没有可跑的样本");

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
  await waitForServer(`${baseUrl}/bench.html`, server, 30_000);

  console.log(`浏览器：${executablePath}（${headless ? "无头" : "有头"}）`);
  console.log(`样本：${samples.length} 例（${samples.map((sample) => sample.id).join("、")}）`);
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
    if (text.startsWith("[probe]") || /error|Error|CORS/i.test(text)) {
      console.log(`  [console] ${text.slice(0, 240)}`);
    }
  });
  await page.goto(`${baseUrl}/bench.html`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__benchReady === true, undefined, { timeout: 30_000 });
  // tsx/esbuild 的 keepNames 会往 evaluate 函数体注入 __name 助手，页面里没有这个符号，先补一个直通实现
  await page.evaluate("window.__name = (fn) => fn;");

  const pageResult = (await page.evaluate(
    async ({
      moduleUrl,
      pipelineUrl,
      samples: inputs,
      remoteHost: host,
    }: {
      moduleUrl: string;
      pipelineUrl: string;
      samples: {
        id: string;
        svg: string;
        degradation?: string;
      }[];
      remoteHost: string | null;
    }): Promise<PageProbeResult> => {
      const out: PageProbeResult = {
        gpu: !!navigator.gpu,
        adapter: "none",
        ua: navigator.userAgent,
        modelId: null,
        loadStatus: "unavailable",
        loadMs: null,
        loadReason: null,
        samples: [],
      };
      try {
        const adapter = navigator.gpu ? await navigator.gpu.requestAdapter() : null;
        const info = (adapter as { info?: { vendor?: string; architecture?: string } } | null)
          ?.info;
        out.adapter = adapter ? `${info?.vendor ?? "?"}/${info?.architecture ?? "?"}` : "none";
      } catch (error) {
        out.adapter = `error:${error instanceof Error ? error.message : String(error)}`;
      }

      let pipeline: {
        analyzeChart: (
          bitmap: ImageBitmap,
          options: { assetBase: string },
        ) => Promise<AnalyzeResultLike>;
        enrichWithVlm: (ir: IrLike, vlm: VlmResultSnapshot) => IrLike | null;
      };
      try {
        pipeline = (await import(/* @vite-ignore */ pipelineUrl)) as typeof pipeline;
      } catch (error) {
        out.err = `导入 pipeline 失败：${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`;
        return out;
      }

      let mod: ExtractVlmModule | null = null;
      let backend: { id: string; run(img: ImageBitmap, prompt: string): Promise<unknown> } | null =
        null;
      try {
        const loaded = (await import(/* @vite-ignore */ moduleUrl)) as ExtractVlmModule;
        mod = loaded;
        out.modelId = loaded.VLM_MODEL_ID;
        let lastPhase = "";
        let lastPct = -10;
        const load = await loaded.loadWebGpuVlm({
          ...(host ? { remoteHost: host } : {}),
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
        if (load.status === "ready") {
          out.loadMs = load.loadMs ?? null;
          backend = load.backend;
          console.log(`[probe] backend ${load.backend.id}`);
        } else {
          out.loadReason = load.reason;
        }
      } catch (error) {
        out.loadStatus = "error";
        out.loadReason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      }

      const rasterize = async (svg: string): Promise<HTMLCanvasElement> => {
        const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
        try {
          const img = new Image();
          img.src = url;
          await img.decode();
          const width = img.naturalWidth || 720;
          const height = img.naturalHeight || 480;
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          return canvas;
        } finally {
          URL.revokeObjectURL(url);
        }
      };

      // 与 apps/web/src/bench-harness.ts 的 applyDegradation 同口径（仅用于合成降质样本）
      const degrade = async (canvas: HTMLCanvasElement, kind: string): Promise<void> => {
        const w = canvas.width;
        const h = canvas.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
        const src = await createImageBitmap(canvas);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        if (kind === "rotate") {
          ctx.translate(w / 2, h / 2);
          ctx.rotate((3 * Math.PI) / 180);
          ctx.scale(1.06, 1.06);
          ctx.translate(-w / 2, -h / 2);
          ctx.drawImage(src, 0, 0);
        } else if (kind === "blur") {
          ctx.filter = "blur(1.2px)";
          ctx.drawImage(src, 0, 0);
          ctx.filter = "none";
        } else if (kind === "glare") {
          ctx.drawImage(src, 0, 0);
          const g = ctx.createLinearGradient(0, 0, w, h);
          g.addColorStop(0, "rgba(255,255,255,0)");
          g.addColorStop(0.45, "rgba(255,255,255,0.38)");
          g.addColorStop(0.6, "rgba(255,255,255,0.05)");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        } else if (kind === "tint") {
          ctx.drawImage(src, 0, 0);
          ctx.fillStyle = "rgba(214,176,120,0.28)";
          ctx.fillRect(0, 0, w, h);
        } else if (kind === "lowres") {
          const small = document.createElement("canvas");
          small.width = Math.round(w * 0.55);
          small.height = Math.round(h * 0.55);
          const sctx = small.getContext("2d");
          if (!sctx) throw new Error("无法创建 Canvas 2D 上下文");
          sctx.imageSmoothingEnabled = true;
          sctx.fillStyle = "#ffffff";
          sctx.fillRect(0, 0, small.width, small.height);
          sctx.drawImage(src, 0, 0, small.width, small.height);
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(small, 0, 0, w, h);
        } else if (kind === "jpeg") {
          ctx.drawImage(src, 0, 0);
          const url = canvas.toDataURL("image/jpeg", 0.42);
          const img = new Image();
          img.src = url;
          await img.decode();
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0);
        } else {
          ctx.drawImage(src, 0, 0);
        }
        ctx.restore();
        src.close();
      };

      const snapPoints = (series: IrLike["series"]): Tier0PointSnapshot[] => {
        const points = series?.[0]?.points ?? [];
        return points.map((point, index) => ({
          index: typeof point.index === "number" ? point.index : index,
          label: point.label ?? null,
          value:
            typeof point.value === "number" && Number.isFinite(point.value) ? point.value : null,
          source: point.source ?? null,
          flags: Array.isArray(point.flags) ? [...point.flags] : [],
          confidence: typeof point.confidence === "number" ? point.confidence : null,
        }));
      };

      const snapConflicts = (conflicts: IrConflictLike[] | undefined): ConflictSnapshot[] =>
        (conflicts ?? []).map((conflict) => ({
          kind: conflict.kind,
          ...(conflict.target?.pointIndex !== undefined
            ? { pointIndex: conflict.target.pointIndex }
            : {}),
          ...(conflict.messageToUser ? { message: conflict.messageToUser } : {}),
        }));

      const toVlmResult = (raw: unknown): VlmResultSnapshot => {
        const value = (raw ?? {}) as {
          chartType?: string;
          title?: string;
          axisSemantics?: { x?: string; y?: string };
          readings?: { index?: number; label?: string; value?: number; confidence?: number }[];
          rawText?: string;
        };
        const readings = Array.isArray(value.readings)
          ? value.readings
              .filter((item) => typeof item?.value === "number" && Number.isFinite(item.value))
              .map((item, index) => ({
                index: typeof item.index === "number" ? item.index : index,
                ...(item.label ? { label: item.label } : {}),
                value: item.value as number,
                confidence: typeof item.confidence === "number" ? item.confidence : 0.5,
              }))
          : [];
        return {
          ...(value.chartType ? { chartType: value.chartType } : {}),
          ...(value.title ? { title: value.title } : {}),
          ...(value.axisSemantics ? { axisSemantics: value.axisSemantics } : {}),
          readings,
          ...(typeof value.rawText === "string" ? { rawText: value.rawText } : {}),
        };
      };

      const isParseEmpty = (result: VlmResultSnapshot): boolean =>
        result.readings.length === 0 && !result.chartType && !result.title && !result.axisSemantics;

      for (const input of inputs) {
        const measurement: SampleMeasurement = {
          id: input.id,
          tier0: {
            ok: false,
            ms: 0,
            chartType: null,
            points: [],
            seriesCount: 0,
            verification: null,
            confidence: null,
            conflicts: [],
            title: null,
            xLabel: null,
            yLabel: null,
            calibrated: false,
            timings: null,
          },
          vlm: {
            status: "unavailable",
            ms: null,
            reason: out.loadReason ?? "模型未就绪",
            parseEmpty: true,
          },
          fusion: {
            changed: false,
            filledPoints: [],
            titleAdded: null,
            xLabelAdded: null,
            yLabelAdded: null,
            yUnitAdded: null,
            verification: null,
            confidence: null,
            conflicts: [],
            postPoints: [],
          },
        };

        let canvas: HTMLCanvasElement;
        try {
          canvas = await rasterize(input.svg);
          if (input.degradation) await degrade(canvas, input.degradation);
        } catch (error) {
          measurement.tier0 = {
            ...measurement.tier0,
            error: `栅格化失败：${error instanceof Error ? error.message : String(error)}`,
          };
          out.samples.push(measurement);
          continue;
        }

        let ir: IrLike | null = null;
        const bitmapTier0 = await createImageBitmap(canvas);
        const t0 = performance.now();
        try {
          const result = await pipeline.analyzeChart(bitmapTier0, { assetBase: "/ocr" });
          ir = result.ir;
          measurement.tier0 = {
            ok: true,
            ms: Math.round(performance.now() - t0),
            chartType: result.ir.chartType ?? null,
            points: snapPoints(result.ir.series),
            seriesCount: result.ir.series?.length ?? 0,
            verification: result.ir.verification?.status ?? null,
            confidence:
              typeof result.ir.verification?.overallConfidence === "number"
                ? result.ir.verification.overallConfidence
                : null,
            conflicts: snapConflicts(result.ir.verification?.conflicts),
            title: result.ir.title?.text ?? null,
            xLabel: result.ir.xAxis?.label?.text ?? null,
            yLabel: result.ir.yAxis?.label?.text ?? null,
            calibrated: result.ir.yAxis?.calibrated === true,
            timings: result.timings,
          };
        } catch (error) {
          measurement.tier0 = {
            ...measurement.tier0,
            ok: false,
            ms: Math.round(performance.now() - t0),
            error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
          };
        } finally {
          bitmapTier0.close();
        }

        let vlmResult: VlmResultSnapshot = { readings: [] };
        if (backend && mod) {
          const bitmapVlm = await createImageBitmap(canvas);
          const r0 = performance.now();
          try {
            const raw = await backend.run(bitmapVlm, mod.VLM_PROMPT);
            const result = toVlmResult(raw);
            vlmResult = result;
            measurement.vlm = {
              status: "ok",
              ms: Math.round(performance.now() - r0),
              result,
              parseEmpty: isParseEmpty(result),
            };
          } catch (error) {
            measurement.vlm = {
              status: "error",
              ms: Math.round(performance.now() - r0),
              error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
              parseEmpty: true,
            };
          } finally {
            bitmapVlm.close();
          }
        }

        const baseFusion = {
          changed: false,
          filledPoints: [],
          titleAdded: null,
          xLabelAdded: null,
          yLabelAdded: null,
          yUnitAdded: null,
          verification: measurement.tier0.verification,
          confidence: measurement.tier0.confidence,
          conflicts: measurement.tier0.conflicts,
          postPoints: measurement.tier0.points,
        };
        if (ir) {
          try {
            const enriched = pipeline.enrichWithVlm(ir, vlmResult);
            if (!enriched) {
              measurement.fusion = { ...baseFusion };
            } else {
              const before = new Map(measurement.tier0.points.map((point) => [point.index, point]));
              const postPoints = snapPoints(enriched.series);
              const filledPoints = postPoints
                .filter(
                  (point) =>
                    point.value !== null && (before.get(point.index)?.value ?? null) === null,
                )
                .map((point) => ({
                  index: point.index,
                  value: point.value as number,
                  confidence: point.confidence ?? 0.5,
                  label: point.label,
                }));
              const titleAdded =
                !ir.title && enriched.title?.source === "vlm"
                  ? (enriched.title.text ?? null)
                  : null;
              const xLabelAdded =
                !ir.xAxis?.label && enriched.xAxis?.label?.source === "vlm"
                  ? (enriched.xAxis.label.text ?? null)
                  : null;
              const yLabelAdded =
                !ir.yAxis?.label && enriched.yAxis?.label?.source === "vlm"
                  ? (enriched.yAxis.label.text ?? null)
                  : null;
              const yUnitAdded =
                !ir.yAxis?.unit && enriched.yAxis?.unit?.source === "vlm"
                  ? (enriched.yAxis.unit.text ?? null)
                  : null;
              measurement.fusion = {
                changed: true,
                filledPoints,
                titleAdded,
                xLabelAdded,
                yLabelAdded,
                yUnitAdded,
                verification: enriched.verification?.status ?? null,
                confidence:
                  typeof enriched.verification?.overallConfidence === "number"
                    ? enriched.verification.overallConfidence
                    : null,
                conflicts: snapConflicts(enriched.verification?.conflicts),
                postPoints,
              };
            }
          } catch (error) {
            measurement.fusion = {
              ...baseFusion,
              error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
            };
          }
        }
        out.samples.push(measurement);
      }
      return out;
    },
    {
      moduleUrl: MODULE_URL,
      pipelineUrl: PIPELINE_URL,
      remoteHost,
      samples: samples.map((sample) => ({
        id: sample.id,
        svg: sample.svg,
        ...(sample.degradation ? { degradation: sample.degradation } : {}),
      })),
    },
  )) as unknown as PageProbeResult;

  if (
    headless &&
    typeof pageResult.adapter === "string" &&
    pageResult.adapter.includes("swiftshader")
  ) {
    console.log(
      "提示：无头模式 WebGPU 适配器为软件实现（swiftshader），耗时仅供参考；真实硬件请去掉 --headless。",
    );
  }
  if (pageResult.err) console.error(`页面错误：${pageResult.err}`);
  if (pageResult.loadStatus !== "ready") {
    console.warn(
      `VLM 模型未就绪（${pageResult.loadStatus}${pageResult.loadReason ? `：${pageResult.loadReason}` : ""}）；Tier 0 结果照常记录，报告如实标注回退。`,
    );
  }
  if (pageResult.samples.length === 0) {
    throw new Error(pageResult.err ?? "探针未返回任何样本结果");
  }

  const scored = samples.map((sample) => {
    const measurement = pageResult.samples.find((item) => item.id === sample.id);
    if (!measurement) throw new Error(`缺少样本结果：${sample.id}`);
    return scoreSample(sample, measurement);
  });
  const summary = summarizeScored(scored);
  const meta: ProbeMeta = {
    ua: pageResult.ua ?? null,
    adapter: pageResult.adapter ?? null,
    gpu: pageResult.gpu === true,
    modelId: pageResult.modelId ?? null,
    loadStatus: pageResult.loadStatus,
    loadMs: pageResult.loadMs ?? null,
    loadReason: pageResult.loadReason ?? null,
    headless,
    profileDir,
    remoteHost,
    generatedAt: new Date().toISOString(),
    command:
      "pnpm probe:vlm" +
      (process.argv.slice(2).length > 0 ? ` ${process.argv.slice(2).join(" ")}` : ""),
  };

  for (const item of scored) {
    if (process.env.DEBUG_VLM_RAW) {
      console.log(
        `[raw ${item.sample.id}] ${JSON.stringify(item.measurement.vlm.result?.rawText ?? null)}`,
      );
    }
    const vlmInfo =
      item.measurement.vlm.status === "ok"
        ? `${item.vlm.orderedHits}/${item.vlm.total} (${item.measurement.vlm.ms ?? "?"}ms)`
        : `${item.measurement.vlm.status}${item.measurement.vlm.error ? `: ${item.measurement.vlm.error}` : ""}`;
    console.log(
      `[probe] ${item.sample.id}: T0 ${item.tier0.orderedHits}/${item.tier0.total} ${item.measurement.tier0.ms}ms | T1 ${vlmInfo} | fusion ${item.fusion.changed ? `changed(+${item.fusion.netGain})` : "noop"}`,
    );
  }
  console.log(JSON.stringify({ meta, summary }, null, 2));

  if (writeReport) {
    const report = renderVlmReport(scored, summary, meta);
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, report, "utf-8");
    console.log(`已写入：${outPath}`);
  }
} catch (error) {
  exitCode = 1;
  console.error(error instanceof Error ? error.message : error);
} finally {
  if (browser) await browser.close().catch(() => undefined);
  if (server && server.exitCode === null) server.kill("SIGTERM");
}
process.exit(exitCode);
