/**
 * 演示素材采集：用无头 Chromium 打开离线包，走真实流程截取界面图（概览/探索/提问/核验/窄屏），
 * 并用 ffmpeg 合成 docs/assets/demo.gif。画面为真实界面渲染，不是真机实拍。
 *
 * 用法：pnpm assets（前置 pnpm package:offline；GIF 需要本机 ffmpeg，缺失时只出截图）
 */
import { createServer, type Server } from "node:http";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "playwright-core";
import { findChromium } from "./lib/chromium";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(ROOT, "apps/web/dist-offline");
const outDir = join(ROOT, "docs/assets");
if (!existsSync(join(distDir, "chartear.html"))) {
  console.error(`找不到 ${distDir}/chartear.html，请先运行 pnpm package:offline`);
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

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
    const target = resolve(
      join(distDir, normalize(pathname === "/" ? "/chartear.html" : pathname)),
    );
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

let browser: Browser | null = null;
let exitCode = 0;
const framesDir = mkdtempSync(join(tmpdir(), "chartear-assets-"));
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
    viewport: { width: 1120, height: 1000 },
    locale: "zh-CN",
  });
  const page = await context.newPage();
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(origin) || url.startsWith("data:") || url.startsWith("blob:")) {
      return route.continue();
    }
    return route.abort();
  });
  await page.goto(`${origin}/chartear.html`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#app-title", { timeout: 15_000 });
  const tutorial = page.locator("#tutorial");
  if (await tutorial.isVisible().catch(() => false)) {
    await page.getByRole("button", { name: "知道了" }).click();
  }

  // 1. 概览：示例柱状图识别完成
  await page.getByRole("button", { name: "示例柱状图", exact: true }).click();
  await page.waitForFunction(
    () =>
      (document.querySelector("#overview-panel .summary")?.textContent ?? "").includes("柱状图"),
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(300);
  await page.locator("#overview-panel").scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(outDir, "overview.png") });
  copyFileSync(join(outDir, "overview.png"), join(framesDir, "f1.png"));
  console.log("  ✓ overview.png");

  // 2. 探索：键盘移到第二根柱并钉住
  await page.getByRole("tab", { name: "探索" }).click();
  await page.waitForSelector("#explore-panel canvas.chart-canvas", { state: "visible" });
  await page.locator("#explore-panel canvas.chart-canvas").focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(200);
  await page.keyboard.press(" ");
  await page.waitForTimeout(300);
  await page.locator("#explore-panel .transcript").scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(outDir, "explore.png") });
  copyFileSync(join(outDir, "explore.png"), join(framesDir, "f2.png"));
  console.log("  ✓ explore.png");

  // 3. 提问：预置问题 + 自定义问题
  await page.getByRole("tab", { name: "提问" }).click();
  await page.locator("#ask-panel .presets .chip").first().click();
  await page.waitForFunction(
    () => (document.querySelector("#ask-panel p.answer")?.textContent ?? "").trim().length > 0,
    undefined,
    { timeout: 10_000 },
  );
  await page.locator("#ask-panel .text-input").fill("2024 年比 2023 年涨了多少");
  await page.locator("#ask-panel button[type=submit]").click();
  await page.waitForFunction(
    () => {
      const text = (document.querySelector("#ask-panel p.answer")?.textContent ?? "").trim();
      return text.length > 10 && !text.includes("暂不支持");
    },
    undefined,
    { timeout: 10_000 },
  );
  await page.waitForTimeout(300);
  await page.locator("#ask-panel").scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(outDir, "ask.png") });
  copyFileSync(join(outDir, "ask.png"), join(framesDir, "f3.png"));
  console.log("  ✓ ask.png");

  // 4. 核验：8 条规则明细
  await page.getByRole("tab", { name: "核验" }).click();
  await page.waitForSelector("#verify-panel", { state: "visible", timeout: 10_000 });
  await page.waitForTimeout(300);
  await page.locator("#verify-panel").scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(outDir, "verify.png") });
  copyFileSync(join(outDir, "verify.png"), join(framesDir, "f4.png"));
  console.log("  ✓ verify.png");

  // 5. 窄屏视口（390×844 仿真，非真机）
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "zh-CN",
  });
  try {
    const mp = await mobile.newPage();
    await mp.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(origin) || url.startsWith("data:") || url.startsWith("blob:")) {
        return route.continue();
      }
      return route.abort();
    });
    await mp.goto(`${origin}/chartear.html`, { waitUntil: "domcontentloaded" });
    await mp.waitForSelector("#app-title", { timeout: 15_000 });
    const mt = mp.locator("#tutorial");
    if (await mt.isVisible().catch(() => false)) {
      await mp.getByRole("button", { name: "知道了" }).click();
    }
    await mp.getByRole("button", { name: "示例折线图", exact: true }).click();
    await mp.waitForFunction(
      () =>
        (document.querySelector("#overview-panel .summary")?.textContent ?? "").includes("折线图"),
      undefined,
      { timeout: 30_000 },
    );
    await mp.waitForTimeout(300);
    await mp.screenshot({ path: join(outDir, "mobile.png") });
    console.log("  ✓ mobile.png（390×844 仿真）");
  } finally {
    await mobile.close();
  }

  // 6. 合成 GIF（ffmpeg 可用时；homebrew 的 x265 升级后旧 dylib 路径断链，用 DYLD_LIBRARY_PATH 兜底）
  const ffEnv = {
    ...process.env,
    DYLD_LIBRARY_PATH: [
      process.env.DYLD_LIBRARY_PATH,
      "/opt/homebrew/Cellar/x265/4.3/lib",
      "/opt/homebrew/opt/x265/lib",
    ]
      .filter(Boolean)
      .join(":"),
  };
  const ffmpeg = spawnSync("ffmpeg", ["-version"], { encoding: "utf8", env: ffEnv });
  if (ffmpeg.status === 0) {
    const durations = [2.4, 2.4, 2.8, 2.4, 2.6];
    const list = framesDir + "/frames.txt";
    let content = "";
    durations.forEach((d, i) => {
      content += `file 'f${i + 1}.png'\nduration ${d}\n`;
    });
    content += `file 'f${durations.length}.png'\n`;
    writeFileSync(list, content);
    const gifPath = join(outDir, "demo.gif");
    const r = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        list,
        "-vf",
        "fps=8,scale=840:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=160:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3",
        "-loop",
        "0",
        gifPath,
      ],
      { encoding: "utf8", env: ffEnv },
    );
    if (r.status !== 0) throw new Error(`ffmpeg gif 失败：${(r.stderr ?? "").slice(-400)}`);
    console.log(`  ✓ demo.gif（${(statSync(gifPath).size / 1024).toFixed(0)} KB）`);
  } else {
    console.log("  · 未找到 ffmpeg，跳过 demo.gif");
  }
  console.log("素材已写入 docs/assets/");
} catch (error) {
  exitCode = 1;
  console.error(error instanceof Error ? error.message : error);
} finally {
  if (browser) await browser.close();
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  rmSync(framesDir, { recursive: true, force: true });
}
process.exit(exitCode);
