/**
 * 嵌入件冒烟：验证 `examples/blank-embed.html` 这一行 iframe 放进空白 HTML 即可用。
 * 做法：把离线包文件与示例 HTML 复制到临时目录并用本地静态服务器托管，无头 Chromium 打开后
 * 在 iframe 内点「示例柱状图」，确认概览出现、零页面异常、零非预期外网请求。
 *
 * 用法：pnpm check:embed（前置 pnpm package:offline）
 */
import { createServer, type Server } from "node:http";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Route } from "playwright-core";
import { findChromium } from "./lib/chromium";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(ROOT, "apps/web/dist-offline");
const embedSrc = join(ROOT, "examples/blank-embed.html");
const readerScript = join(ROOT, "examples/chart-reader.js");
const readerDemo = join(ROOT, "examples/chart-reader.html");

if (!existsSync(join(distDir, "chartear.html"))) {
  console.error(`找不到 ${distDir}/chartear.html，请先运行 pnpm package:offline`);
  process.exit(1);
}

const embedLines = readFileSync(embedSrc, "utf8")
  .split("\n")
  .filter((line) => line.trim().length > 0);
if (embedLines.length !== 1 || !embedLines[0]?.startsWith("<iframe")) {
  console.error("examples/blank-embed.html 应只有一行 <iframe>");
  process.exit(1);
}

const siteDir = mkdtempSync(join(tmpdir(), "chartear-embed-"));
cpSync(distDir, siteDir, { recursive: true });
cpSync(embedSrc, join(siteDir, "blank.html"));
cpSync(readerScript, join(siteDir, "chart-reader.js"));
cpSync(readerDemo, join(siteDir, "chart-reader.html"));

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
    if (pathname === "/") {
      res.writeHead(302, { location: "/blank.html" });
      res.end();
      return;
    }
    const target = resolve(join(siteDir, normalize(pathname)));
    if (!target.startsWith(siteDir) || !existsSync(target) || !statSync(target).isFile()) {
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

let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
let exitCode = 0;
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
  const pageErrors: string[] = [];
  const externalRequests: string[] = [];
  let tier1Requests = 0;
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const routeHandler = (route: Route) => {
    const url = route.request().url();
    if (url.startsWith(origin) || url.startsWith("data:") || url.startsWith("blob:")) {
      return route.continue();
    }
    // Tier 1（可选 VLM）可能尝试从 CDN/镜像懒加载；断网时静默回退 Tier 0
    let host = "";
    try {
      host = new URL(url).hostname;
    } catch {
      // 非法 URL 按非预期外网请求处理
    }
    if (
      host === "cdn.jsdelivr.net" ||
      host === "hf-mirror.com" ||
      host.endsWith(".hf-mirror.com") ||
      host === "huggingface.co" ||
      host.endsWith(".huggingface.co")
    ) {
      tier1Requests += 1;
    } else {
      externalRequests.push(url);
    }
    return route.abort();
  };
  await page.route("**/*", routeHandler);

  await page.goto(`${origin}/blank.html`, { waitUntil: "domcontentloaded" });
  const frame = page.frameLocator("iframe");
  await frame.locator("#app-title").waitFor({ timeout: 15_000 });
  const tutorial = frame.locator("#tutorial");
  if (await tutorial.isVisible().catch(() => false)) {
    await frame.getByRole("button", { name: "知道了" }).click();
  }
  await frame.getByRole("button", { name: "示例柱状图", exact: true }).click();
  await frame
    .locator("#overview-panel .summary")
    .filter({ hasText: "柱状图" })
    .waitFor({ timeout: 30_000 });
  const summary = ((await frame.locator("#overview-panel .summary").textContent()) ?? "").trim();
  if (!/共\s*\d+\s*根/.test(summary)) throw new Error(`iframe 概览异常：${summary}`);
  if (pageErrors.length > 0) throw new Error(`页面异常：${pageErrors.join(" | ")}`);
  if (externalRequests.length > 0)
    throw new Error(`非预期外网请求：${externalRequests.join(", ")}`);
  console.log(`  ✓ 一行 iframe 嵌入空白 HTML：${summary.slice(0, 46)}…`);
  console.log(
    `  ✓ 页面异常 0，非预期外网请求 0，可选 Tier 1 请求 ${tier1Requests}（已拦截，静默回退）`,
  );

  // ② <chart-reader> Web Component：Shadow DOM iframe + 属性 + chartear-result 事件回传
  const page2 = await context.newPage();
  page2.on("pageerror", (error) => pageErrors.push(error.message));
  await page2.route("**/*", routeHandler);
  await page2.goto(`${origin}/chart-reader.html`, { waitUntil: "domcontentloaded" });
  await page2.evaluate(() => {
    const w = window as unknown as { __chartearEvent?: unknown };
    const el = document.querySelector("chart-reader");
    el?.addEventListener("chartear-result", (event) => {
      w.__chartearEvent = (event as CustomEvent).detail;
    });
  });
  const host = page2.locator("chart-reader");
  await host.waitFor({ timeout: 5_000 });
  const shadowInfo = await host.evaluate((el) => {
    const root = (el as HTMLElement).shadowRoot;
    const iframe = root?.querySelector("iframe");
    return {
      hasShadow: Boolean(root),
      title: iframe?.getAttribute("title") ?? "",
      height: Number.parseFloat(getComputedStyle(el as HTMLElement).height),
    };
  });
  if (!shadowInfo.hasShadow) throw new Error("<chart-reader> 未挂载 Shadow DOM");
  if (shadowInfo.title !== "听图 ChartEar 图表阅读器")
    throw new Error(`<chart-reader> iframe 标题异常：${shadowInfo.title}`);
  if (Math.abs(shadowInfo.height - 600) > 0.5)
    throw new Error(`<chart-reader> 高度属性未生效：${shadowInfo.height}`);
  const frame2 = page2.frameLocator("chart-reader iframe");
  await frame2.locator("#app-title").waitFor({ timeout: 15_000 });
  const tutorial2 = frame2.locator("#tutorial");
  if (await tutorial2.isVisible().catch(() => false)) {
    await frame2.getByRole("button", { name: "知道了" }).click();
  }
  await frame2.getByRole("button", { name: "示例柱状图", exact: true }).click();
  await frame2
    .locator("#overview-panel .summary")
    .filter({ hasText: "柱状图" })
    .waitFor({ timeout: 30_000 });
  await page2.waitForFunction(
    () => {
      const w = window as unknown as { __chartearEvent?: { chartType?: string } };
      return w.__chartearEvent?.chartType === "bar";
    },
    undefined,
    { timeout: 10_000 },
  );
  const readerDetail = (await page2.evaluate(
    () => (window as unknown as { __chartearEvent?: unknown }).__chartearEvent,
  )) as
    | {
        type?: string;
        chartType?: string;
        pointCount?: number;
        summary?: string;
        verification?: { status?: string; overallConfidence?: number; conflictCount?: number };
      }
    | undefined;
  if (
    readerDetail?.type !== "chartear:result" ||
    readerDetail.chartType !== "bar" ||
    readerDetail.pointCount !== 5
  ) {
    throw new Error(`<chart-reader> 事件内容异常：${JSON.stringify(readerDetail)}`);
  }
  if (
    !/柱状图/.test(readerDetail.summary ?? "") ||
    !/共\s*5\s*根/.test(readerDetail.summary ?? "")
  ) {
    throw new Error(`<chart-reader> 事件摘要异常：${readerDetail.summary}`);
  }
  if (
    readerDetail.verification?.status !== "pass" ||
    typeof readerDetail.verification.overallConfidence !== "number" ||
    typeof readerDetail.verification.conflictCount !== "number"
  ) {
    throw new Error(`<chart-reader> 核验字段异常：${JSON.stringify(readerDetail.verification)}`);
  }
  console.log(
    `  ✓ <chart-reader> Web Component：Shadow DOM iframe（标题=${shadowInfo.title}、高 ${shadowInfo.height}px），chartear-result 回传 ${readerDetail.chartType} · ${readerDetail.pointCount} 点 · 核验 ${readerDetail.verification.status} / 置信度 ${readerDetail.verification.overallConfidence} / 冲突 ${readerDetail.verification.conflictCount}`,
  );
  if (pageErrors.length > 0) throw new Error(`页面异常：${pageErrors.join(" | ")}`);
  if (externalRequests.length > 0)
    throw new Error(`非预期外网请求：${externalRequests.join(", ")}`);
  console.log("  ✓ 两种嵌入形态合计：页面异常 0，非预期外网请求 0");
} catch (error) {
  exitCode = 1;
  console.error(error instanceof Error ? error.message : error);
} finally {
  if (browser) await browser.close();
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  rmSync(siteDir, { recursive: true, force: true });
}
process.exit(exitCode);
