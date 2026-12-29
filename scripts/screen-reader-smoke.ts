/**
 * 虚拟读屏器冒烟（`@guidepup/virtual-screen-reader` 0.36.0，MIT，仅 devDependency）。
 *
 * 在无头 Chromium 里把离线包（`apps/web/dist-offline/chartear.html`，前置 `pnpm package:offline`）与服务端的
 * 读屏器浏览器包一起托管，往页面注入 ESM 模块后启动虚拟读屏器，从 document.body 起逐节点遍历并记录
 * 朗读短语，检查：概览文本与三张示例图按钮有可访问名称、模式页签有角色、读屏接管状态区文本可被读屏器读到。
 *
 * 口径：虚拟读屏器是「按无障碍树模拟朗读顺序」的无硬件实现，不等于人工 VoiceOver / TalkBack 真机走查
 * （人工清单见 `docs/a11y-walkthrough.md`，仍待填）。
 *
 * 用法：pnpm check:screenreader（前置 pnpm package:offline）；`--verbose` 打印全部朗读短语。
 */
import { createServer, type Server } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright-core";
import { findChromium } from "./lib/chromium";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(ROOT, "apps/web/dist-offline");
const VSR_PATH = join(
  ROOT,
  "node_modules/@guidepup/virtual-screen-reader/lib/esm/index.browser.js",
);
const verbose = process.argv.includes("--verbose");

if (!existsSync(join(distDir, "chartear.html"))) {
  console.error(`找不到 ${distDir}/chartear.html，请先运行 pnpm package:offline`);
  process.exit(1);
}
if (!existsSync(VSR_PATH)) {
  console.error(`找不到虚拟读屏器浏览器包：${VSR_PATH}（先运行 pnpm install）`);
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

// 读屏器浏览器包单独以 /__vsr.browser.js 暴露（ESM，自包含 438 KB，不依赖其他模块）
const vsrBytes = readFileSync(VSR_PATH);

const server: Server = createServer((req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = decodeURIComponent(url.pathname);
    if (pathname === "/__vsr.browser.js") {
      res.writeHead(200, {
        "content-type": "text/javascript; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(vsrBytes);
      return;
    }
    if (pathname === "/") {
      res.writeHead(302, { location: "/chartear.html" });
      res.end();
      return;
    }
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

/** 在当前页面里启动虚拟读屏器，从 document.body 起 next() 到 end of document，返回朗读短语序列。 */
async function readTree(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    type Vsr = {
      start(opts: { container: Node }): Promise<void>;
      stop(): Promise<void>;
      next(): Promise<void>;
      lastSpokenPhrase(): Promise<string>;
    };
    const vsrUrl: string = "/__vsr.browser.js";
    const mod = (await import(/* @vite-ignore */ vsrUrl)) as { virtual: Vsr };
    const vsr = mod.virtual;
    await vsr.start({ container: document.body });
    const phrases: string[] = [];
    for (let i = 0; i < 800; i += 1) {
      await vsr.next();
      const phrase = await vsr.lastSpokenPhrase();
      phrases.push(phrase);
      if (phrase === "end of document") break;
    }
    await vsr.stop();
    return phrases;
  });
}

const failures: string[] = [];
function check(ok: boolean, message: string): void {
  if (ok) console.log(`  ✓ ${message}`);
  else {
    console.log(`  ✗ ${message}`);
    failures.push(message);
  }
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
    viewport: { width: 1120, height: 1000 },
    locale: "zh-CN",
  });
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(`${origin}/chartear.html`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#app-title", { timeout: 15_000 });
  const tutorial = page.locator("#tutorial");
  if (await tutorial.isVisible().catch(() => false)) {
    await page.getByRole("button", { name: "知道了" }).click();
  }
  await page.getByRole("button", { name: "示例柱状图", exact: true }).click();
  await page
    .locator("#overview-panel .summary")
    .filter({ hasText: "柱状图" })
    .waitFor({ timeout: 30_000 });
  const summary = ((await page.locator("#overview-panel .summary").textContent()) ?? "").trim();

  // ① 识别后：整页无障碍树遍历
  const overviewPhrases = await readTree(page);
  if (verbose) for (const p of overviewPhrases) console.log(`    · ${p}`);
  check(
    overviewPhrases.length > 10 &&
      overviewPhrases[overviewPhrases.length - 1] === "end of document",
    `概览态朗读 ${overviewPhrases.length} 个短语并读到「end of document」`,
  );
  const digest = (s: string) => s.replace(/[，。；、\s]/g, "");
  check(
    overviewPhrases.some((p) => digest(p).includes(digest(summary).slice(0, 12))),
    `读屏器读到概览摘要：${summary.slice(0, 38)}…`,
  );
  for (const name of ["示例柱状图", "示例折线图", "示例饼图"]) {
    check(
      overviewPhrases.some((p) => p.includes(name)),
      `示例按钮可访问名称「${name}」被朗读`,
    );
  }
  check(
    overviewPhrases.some((p) => p.includes("tab") || p.includes("标签") || p.includes("页签")),
    "模式页签以 tab 角色被朗读",
  );
  const namelessButtons = overviewPhrases.filter((p) => /^(button|按钮)$/i.test(p.trim()));
  check(namelessButtons.length === 0, `未命名的按钮朗读 0 条（实际 ${namelessButtons.length}）`);

  // ② 读屏接管 + 重听概览：常驻 aria-live 状态区文本可被读屏器读到
  await page.selectOption("#setting-voice", "screen-reader");
  const liveText = (
    (await page.locator("main > p.visually-hidden[role='status']").textContent()) ?? ""
  ).trim();
  await page.locator("#overview-panel button", { hasText: "重听概览" }).click();
  await page.waitForFunction(
    () => {
      const el = document.querySelector("main > p.visually-hidden[role='status']");
      return !!el && (el.textContent ?? "").trim().length > 0;
    },
    undefined,
    { timeout: 5000 },
  );
  const takeoverText = (
    (await page.locator("main > p.visually-hidden[role='status']").textContent()) ?? ""
  ).trim();
  const takeoverPhrases = await readTree(page);
  if (verbose) for (const p of takeoverPhrases) console.log(`    · ${p}`);
  check(
    /柱状图|折线图|饼图|共\s*\d+/.test(takeoverText),
    `读屏接管状态区有播报文本：${takeoverText.slice(0, 40)}…`,
  );
  check(
    takeoverPhrases.some((p) => digest(p).includes(digest(takeoverText).slice(0, 12))),
    "虚拟读屏器遍历树时读到状态区播报文本",
  );

  check(pageErrors.length === 0, `页面异常 0（实际 ${pageErrors.length}）`);
  if (liveText && liveText === takeoverText) {
    console.log("  · 提示：接管后状态区文本与接管前相同（重听概览可能未刷新文本）");
  }
  console.log(
    failures.length === 0
      ? "虚拟读屏器冒烟通过（口径：无硬件虚拟读屏器按无障碍树遍历，不等于人工 VoiceOver / TalkBack 走查）。"
      : `虚拟读屏器冒烟失败 ${failures.length} 项：${failures.join("；")}`,
  );
  if (failures.length > 0) exitCode = 1;
} catch (error) {
  exitCode = 1;
  console.error(error instanceof Error ? error.message : error);
} finally {
  if (browser) await browser.close();
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
}
process.exit(exitCode);
