/**
 * 浏览器内性能打点（无头 Chromium，桌面机）：测首句文本就绪与探索按键响应，写 docs/perf.md。
 * 口径限制：不是中端 Android 真机，不含系统 TTS 起播与音频输出起音，不含 Web Audio/振动延迟。
 * 用法：pnpm perf（前置 pnpm package:offline）
 */
import { createServer, type Server } from "node:http";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { cpus, platform, release, arch } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright-core";
import { findChromium } from "./lib/chromium";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(ROOT, "apps/web/dist-offline");
if (!existsSync(join(distDir, "chartear.html"))) {
  console.error(`找不到 ${distDir}/chartear.html，请先运行 pnpm package:offline`);
  process.exit(1);
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".wasm": "application/wasm",
  ".gz": "application/gzip",
  ".txt": "text/plain; charset=utf-8",
};

const server: Server = createServer((req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = decodeURIComponent(url.pathname);
    const target = resolve(join(distDir, normalize(pathname)));
    if (!target.startsWith(distDir) || !existsSync(target) || !statSync(target).isFile()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, {
      "content-type": MIME[extname(target)] ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    res.end(readFileSync(target));
  } catch {
    res.writeHead(500);
    res.end("error");
  }
});

function listen(srv: Server): Promise<number> {
  return new Promise((resolveListen) => {
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      resolveListen(typeof addr === "object" && addr ? addr.port : 0);
    });
  });
}

function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[idx] ?? 0;
}

function stat(values: number[]): { n: number; median: number; p90: number; max: number } {
  return {
    n: values.length,
    median: quantile(values, 0.5),
    p90: quantile(values, 0.9),
    max: Math.max(...values),
  };
}

const round = (n: number) => Math.round(n * 10) / 10;

async function routeExternal(page: Page, origin: string, external: string[]) {
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(origin) || url.startsWith("data:") || url.startsWith("blob:")) {
      return route.continue();
    }
    let host = "";
    try {
      host = new URL(url).hostname;
    } catch {
      // ignore
    }
    const optionalTier1 =
      host === "cdn.jsdelivr.net" ||
      host === "hf-mirror.com" ||
      host.endsWith(".hf-mirror.com") ||
      host === "huggingface.co" ||
      host.endsWith(".huggingface.co");
    if (!optionalTier1) external.push(url);
    return route.abort();
  });
}

let browser: Browser | null = null;
let exitCode = 0;
const samples = [
  { name: "柱状图", kind: "bar", expected: "柱状图" },
  { name: "折线图", kind: "line", expected: "折线图" },
  { name: "饼图", kind: "pie", expected: "饼图" },
];
const firstUtterance: Record<string, number> = {};
const exploreSamples: number[] = [];
const exploreByKind: Record<string, number[]> = {};
try {
  const executablePath = findChromium();
  if (!executablePath) throw new Error("找不到 Chromium/Chrome，请设置 CHROME_PATH");
  const port = await listen(server);
  const origin = `http://127.0.0.1:${port}`;
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = await browser.newContext({
    viewport: { width: 1024, height: 800 },
    locale: "zh-CN",
  });
  const page = await context.newPage();
  const external: string[] = [];
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await routeExternal(page, origin, external);
  await page.goto(`${origin}/chartear.html`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#app-title", { timeout: 15_000 });
  const tutorial = page.locator("#tutorial");
  if (await tutorial.isVisible().catch(() => false)) {
    await page.getByRole("button", { name: "知道了" }).click();
  }

  for (const sample of samples) {
    // 页面内记录「点击前」与「概览区首次出现目标类型文本」两个时刻，避免把 CDP 往返算进去
    await page.evaluate((expected) => {
      const w = window as unknown as { __perfT0: number; __perfReady: number };
      w.__perfT0 = performance.now();
      w.__perfReady = -1;
      const panel = document.querySelector("#overview-panel");
      if (!panel) return;
      const ob = new MutationObserver(() => {
        if (w.__perfReady >= 0) return;
        const text = document.querySelector("#overview-panel .summary")?.textContent ?? "";
        if (text.includes(expected)) {
          w.__perfReady = performance.now() - w.__perfT0;
          ob.disconnect();
        }
      });
      ob.observe(panel, { subtree: true, childList: true, characterData: true });
      setTimeout(() => ob.disconnect(), 30_000);
    }, sample.expected);
    await page.getByRole("button", { name: `示例${sample.name}`, exact: true }).click();
    await page.waitForFunction(
      (expected) => {
        const el = document.querySelector("#overview-panel .summary");
        return Boolean(el && (el.textContent ?? "").includes(expected));
      },
      sample.expected,
      { polling: "raf", timeout: 30_000 },
    );
    const measured = await page.evaluate(
      () => (window as unknown as { __perfReady: number; __perfT0: number }).__perfReady,
    );
    const ready =
      measured >= 0
        ? measured
        : await page.evaluate(
            () => performance.now() - (window as unknown as { __perfT0: number }).__perfT0,
          );
    firstUtterance[sample.kind] = ready;

    await page.getByRole("tab", { name: "探索" }).click();
    await page.waitForSelector("#explore-panel canvas.chart-canvas", { state: "visible" });

    // evaluate 回调内不定义具名局部函数（tsx keepNames 会注入 __name，页面侧不存在）
    const latencies = await page.evaluate(async () => {
      const canvas = document.querySelector<HTMLCanvasElement>(
        "#explore-panel canvas.chart-canvas",
      );
      const el = document.querySelector("#explore-panel .transcript");
      if (!canvas || !el) return [];
      canvas.focus();
      // 先向右走一步离开起点（起点 transcript 为空），之后左右交替保证每次都变
      await new Promise((resolveWarm) => {
        const prev = (el.textContent ?? "").trim();
        const t0 = performance.now();
        const ob = new MutationObserver(() => {
          if ((el.textContent ?? "").trim() !== prev) {
            ob.disconnect();
            resolveWarm(performance.now() - t0);
          }
        });
        ob.observe(el, { subtree: true, childList: true, characterData: true });
        canvas.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
        );
        setTimeout(() => {
          ob.disconnect();
          resolveWarm(-1);
        }, 2000);
      });
      await new Promise((r) => setTimeout(r, 120));
      const out: number[] = [];
      for (let i = 0; i < 12; i += 1) {
        const prev = (el.textContent ?? "").trim();
        const key = i % 2 === 0 ? "ArrowLeft" : "ArrowRight";
        const dt = await new Promise<number>((resolveChange) => {
          const t0 = performance.now();
          const ob = new MutationObserver(() => {
            if ((el.textContent ?? "").trim() !== prev) {
              ob.disconnect();
              resolveChange(performance.now() - t0);
            }
          });
          ob.observe(el, { subtree: true, childList: true, characterData: true });
          canvas.dispatchEvent(
            new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
          );
          setTimeout(() => {
            ob.disconnect();
            resolveChange(-1);
          }, 2000);
        });
        if (dt >= 0) out.push(dt);
        await new Promise((r) => setTimeout(r, 80));
      }
      return out;
    });
    for (const v of latencies) {
      if (v >= 0) {
        exploreSamples.push(v);
        (exploreByKind[sample.kind] ??= []).push(v);
      }
    }
    const s = stat(latencies.filter((v) => v >= 0));
    console.log(
      `  ✓ ${sample.name}：首句文本就绪 ${ready.toFixed(0)} ms；探索 ${s.n} 次 中位 ${s.median.toFixed(1)} ms / P90 ${s.p90.toFixed(1)} ms`,
    );
  }
  if (pageErrors.length > 0) throw new Error(`页面异常：${pageErrors.join(" | ")}`);
  if (external.length > 0) throw new Error(`非预期外网请求：${external.join(", ")}`);

  const exploreAll = stat(exploreSamples);
  const iso = new Date().toISOString();
  const cpu = cpus()[0]?.model ?? "unknown";
  const lines: string[] = [];
  lines.push("# 浏览器内性能打点（无头 Chromium，桌面机）");
  lines.push("");
  lines.push(`> 生成时间 ${iso} · 由 \`pnpm perf\`（\`scripts/perf.ts\`）自动写入。`);
  lines.push(
    "> 口径限制：**桌面机无头 Chromium，不是中端 Android 真机**；首句为「概览文本渲染到页面」的时刻，**不含系统 TTS 起播与音频输出起音**；探索为键盘路径「按键 → transcript 文本更新」，**不含 Web Audio 起音与振动**。手册 §4.2 指标 2/3/6 的真机实测仍属 1.0 后续。",
  );
  lines.push("");
  lines.push("## 环境");
  lines.push("");
  lines.push(`- 机器：${cpu} · ${platform()} ${release()} ${arch()}`);
  lines.push(`- 浏览器：无头 Chromium（playwright-core，viewport 1024×800，locale zh-CN）`);
  lines.push(
    `- 页面：离线包单文件 \`apps/web/dist-offline/chartear.html\`（Tier 0，无 VLM；外网请求全部拦截）`,
  );
  lines.push("");
  lines.push("## 首句文本就绪（点击示例图 → 概览区出现首句类型/极值文本）");
  lines.push("");
  lines.push("| 示例图 | 耗时 (ms) |");
  lines.push("| --- | --- |");
  for (const sample of samples) {
    lines.push(`| ${sample.name} | ${round(firstUtterance[sample.kind] ?? 0)} |`);
  }
  lines.push("");
  lines.push(
    "## 探索按键响应（画布聚焦后 ←/→ → transcript 文本更新，每类图 Direction 交替 12 次）",
  );
  lines.push("");
  lines.push("| 图型 | 次数 | 中位 (ms) | P90 (ms) | 最大 (ms) |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const sample of samples) {
    const s = stat(exploreByKind[sample.kind] ?? []);
    lines.push(
      `| ${sample.name} | ${s.n} | ${round(s.median)} | ${round(s.p90)} | ${round(s.max)} |`,
    );
  }
  lines.push(
    `| 合计 | ${exploreAll.n} | ${round(exploreAll.median)} | ${round(exploreAll.p90)} | ${round(exploreAll.max)} |`,
  );
  lines.push("");
  lines.push("## 对照目标与差距");
  lines.push("");
  lines.push(
    "- 手册 §4.2 指标 3：手指滑动响应 ≤ 150 ms、停 450 ms 播报当前点。本表为键盘路径的渲染响应中位与 P90，可作桌面机参考；真机触摸与音频起音未测。",
  );
  lines.push(
    "- 手册 §4.2 指标 2：首句播报 ≤ 3 秒（中端 Android、有网/无网一致）。本表为桌面机「文本就绪」，未含 TTS 引擎起播，不能替代真机录屏打点。",
  );
  lines.push(
    "- 每次分析的端到端耗时见 `docs/bench.md`（合成集）、`docs/bench-degraded.md`（降质集）、`docs/bench-perspective.md`（透视压力集）。",
  );
  lines.push("");
  lines.push("## 复现");
  lines.push("");
  lines.push("```bash");
  lines.push("pnpm package:offline   # 先产出 apps/web/dist-offline");
  lines.push("pnpm perf              # 无头 Chromium 重跑并覆写本文件");
  lines.push("```");
  lines.push("");
  writeFileSync(join(ROOT, "docs/perf.md"), lines.join("\n"));
  console.log(
    `\n已写 docs/perf.md（探索合计 n=${exploreAll.n}，中位 ${exploreAll.median.toFixed(1)} ms / P90 ${exploreAll.p90.toFixed(1)} ms）`,
  );
} catch (error) {
  exitCode = 1;
  console.error(error instanceof Error ? error.message : error);
} finally {
  if (browser) await browser.close();
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
}
process.exit(exitCode);
