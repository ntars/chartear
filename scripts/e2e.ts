/**
 * 浏览器端到端冒烟：用无头 Chromium 打开构建产物，走真实页面流程（教程关闭 → 三张示例图识别 →
 * 概览/提问/核验页签），全程拦截外网请求，验证零服务器与离线可用。
 *
 * 用法：
 *   pnpm e2e              测 PWA 构建（apps/web/dist，base=/chartear/）
 *   pnpm e2e --offline    测离线包（apps/web/dist-offline，单文件入口 /chartear.html）
 * 前置：pnpm fetch:ocr 且 pnpm build（或 pnpm package:offline）。
 */
import { createServer, type Server } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium, type Browser, type Page } from "playwright-core";
import { findChromium } from "./lib/chromium";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { values } = parseArgs({
  options: {
    offline: { type: "boolean", default: false },
  },
});
const offline = values.offline === true;
const distDir = join(ROOT, offline ? "apps/web/dist-offline" : "apps/web/dist");
const entryPath = offline ? "/chartear.html" : "/chartear/";
const basePath = offline ? "/" : "/chartear/";

if (!existsSync(offline ? join(distDir, "chartear.html") : join(distDir, "index.html"))) {
  console.error(
    `找不到构建产物：${distDir}\n请先运行 ${offline ? "pnpm package:offline" : "pnpm fetch:ocr && pnpm build"}`,
  );
  process.exit(1);
}
if (!existsSync(join(distDir, "ocr/tessdata/chi_sim.traineddata.gz"))) {
  console.error(`找不到 ${distDir}/ocr 资源，请先运行 pnpm fetch:ocr 再构建`);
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
    let pathname = decodeURIComponent(url.pathname);
    if (!offline && pathname === "/") {
      res.writeHead(302, { location: basePath });
      res.end();
      return;
    }
    if (!offline) {
      if (!pathname.startsWith(basePath)) {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      pathname = pathname.slice(basePath.length - 1); // 保留开头的 /
      if (pathname === "/" || pathname === "") pathname = "/index.html";
    }
    const rel = normalize(pathname).replace(/^([/\\])+/, "");
    const file = join(distDir, rel);
    if (!file.startsWith(distDir) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    const data = readFileSync(file);
    res.writeHead(200, {
      "content-type": MIME[extname(file)] ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    res.end(data);
  } catch (error) {
    res.writeHead(500);
    res.end(String(error));
  }
});

function listen(srv: Server): Promise<number> {
  return new Promise((resolvePort, reject) => {
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      if (address && typeof address === "object") resolvePort(address.port);
      else reject(new Error("无法获取监听端口"));
    });
  });
}

/** 收集当前可见的交互控件里没有可访问名称的项（按 aria-label / aria-labelledby / label / 文本 兜底）。 */
async function collectUnnamedControls(page: Page): Promise<string[]> {
  // 注意：evaluate 回调内不要定义具名局部函数（tsx 的 keepNames 会注入 __name，页面侧不存在）。
  return page.evaluate(() => {
    const selector =
      'button, [role="tab"], [role="button"], input:not([type="hidden"]), select, textarea, a[href], canvas[tabindex]';
    const unnamed: string[] = [];
    for (const el of Array.from(document.querySelectorAll(selector))) {
      if (el.closest("[hidden]") || el.closest(".visually-hidden")) continue;
      let name = (el.getAttribute("aria-label") ?? "").trim();
      if (!name) {
        const ids = el.getAttribute("aria-labelledby");
        if (ids) {
          name = ids
            .split(/\s+/)
            .map((id) =>
              (document.getElementById(id)?.textContent ?? "").replace(/\s+/g, " ").trim(),
            )
            .filter(Boolean)
            .join(" ");
        }
      }
      if (!name) {
        const labels = (el as HTMLInputElement).labels;
        if (labels && labels.length > 0) {
          name = Array.from(labels)
            .map((label) => (label.textContent ?? "").replace(/\s+/g, " ").trim())
            .join(" ");
        }
      }
      if (!name && el.tagName === "INPUT") name = (el.getAttribute("placeholder") ?? "").trim();
      if (!name) name = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (!name) unnamed.push(el.outerHTML.slice(0, 120));
    }
    return unnamed;
  });
}

let browser: Browser | null = null;
let exitCode = 0;
try {
  const executablePath = findChromium();
  if (!executablePath) {
    throw new Error(
      "找不到 Chromium/Chrome。请运行 `pnpm exec playwright-core install chromium-headless-shell`，或设置 CHROME_PATH。",
    );
  }
  const port = await listen(server);
  const origin = `http://127.0.0.1:${port}`;
  const baseUrl = `${origin}${entryPath}`;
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
  const optionalTier1Requests: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(origin) || url.startsWith("data:") || url.startsWith("blob:")) {
      return route.continue();
    }
    // Tier 1（可选 VLM）按设计会在有 WebGPU 时尝试从 CDN / 模型镜像懒加载；断网时静默回退 Tier 0。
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
      optionalTier1Requests.push(url);
    } else {
      externalRequests.push(url);
    }
    return route.abort();
  });

  console.log(`打开 ${baseUrl}`);
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#app-title", { timeout: 15_000 });
  const title = (await page.textContent("#app-title")) ?? "";
  if (!title.includes("听图")) throw new Error(`页面标题异常：${title}`);

  const tutorial = page.locator("#tutorial");
  if (await tutorial.isVisible().catch(() => false)) {
    await page.getByRole("button", { name: "知道了" }).click();
  }

  const unnamed = await collectUnnamedControls(page);
  if (unnamed.length > 0) {
    throw new Error(`存在没有可访问名称的控件：${unnamed.join(" | ")}`);
  }
  console.log("  ✓ 交互控件均有可访问名称");

  const samples: { kind: "bar" | "line" | "pie"; label: string; expected: string }[] = [
    { kind: "bar", label: "示例柱状图", expected: "柱状图" },
    { kind: "line", label: "示例折线图", expected: "折线图" },
    { kind: "pie", label: "示例饼图", expected: "饼图" },
  ];
  for (const sample of samples) {
    await page.getByRole("button", { name: sample.label, exact: true }).click();
    await page.waitForFunction(
      (expected) => {
        const el = document.querySelector("#overview-panel .summary");
        return Boolean(el && (el.textContent ?? "").includes(expected));
      },
      sample.expected,
      { timeout: 30_000 },
    );
    const summary = (await page.textContent("#overview-panel .summary"))?.trim() ?? "";
    if (!/共\s*\d+\s*(根|个点|块)/.test(summary)) {
      throw new Error(`${sample.label} 概览异常：${summary}`);
    }
    console.log(`  ✓ ${sample.label}：${summary.slice(0, 46)}…`);

    if (sample.kind === "bar") {
      await page.getByRole("tab", { name: "提问" }).click();
      const answer = page.locator("#ask-panel p.answer");
      await page.locator("#ask-panel .presets .chip").first().click();
      await page.waitForFunction(
        () => {
          const el = document.querySelector("#ask-panel p.answer");
          return Boolean(el && (el.textContent ?? "").trim().length > 0);
        },
        undefined,
        { timeout: 10_000 },
      );
      const presetAnswer = (await answer.textContent())?.trim() ?? "";
      await page.locator("#ask-panel .text-input").fill("最低的是哪一项");
      await page.locator("#ask-panel button[type=submit]").click();
      await page.waitForFunction(
        (prev) => {
          const el = document.querySelector("#ask-panel p.answer");
          const text = (el?.textContent ?? "").trim();
          return text.length > 0 && text !== prev;
        },
        presetAnswer,
        { timeout: 10_000 },
      );
      console.log(`  ✓ 规则问答：${(await answer.textContent())?.trim().slice(0, 40)}…`);

      await page.getByRole("tab", { name: "核验" }).click();
      await page.waitForSelector("#verify-panel", { state: "visible", timeout: 10_000 });
      const verifyText = (await page.textContent("#verify-panel")) ?? "";
      if (!verifyText.includes("核验") && !verifyText.includes("规则")) {
        throw new Error("核验面板未渲染预期内容");
      }
      console.log("  ✓ 核验面板可见");
    }
  }

  // ---- 无障碍与键盘路径自动化检查（读屏软件人工走查清单见 docs/a11y-walkthrough.md）----
  await page.getByRole("tab", { name: "概览" }).click();
  await page.getByRole("tab", { name: "概览" }).focus();
  await page.keyboard.press("ArrowRight");
  const tabState = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    return { id: active?.id ?? "", selected: active?.getAttribute("aria-selected") ?? "" };
  });
  if (tabState.id !== "mode-explore" || tabState.selected !== "true") {
    throw new Error(`模式页签方向键切换异常：${JSON.stringify(tabState)}`);
  }
  console.log("  ✓ 模式页签：方向键切换并把焦点移到新页签");

  await page.getByRole("tab", { name: "探索" }).click();
  await page.waitForSelector("#explore-panel canvas.chart-canvas", { state: "visible" });
  const beforeMove = (await page.textContent("#explore-panel .transcript"))?.trim() ?? "";
  await page.locator("#explore-panel canvas.chart-canvas").focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(
    (prev) => {
      const el = document.querySelector("#explore-panel .transcript");
      const text = (el?.textContent ?? "").trim();
      return text.length > 0 && text !== prev;
    },
    beforeMove,
    { timeout: 10_000 },
  );
  await page.keyboard.press(" ");
  await page.waitForFunction(
    () =>
      (document.querySelector("#explore-panel .meta-line")?.textContent ?? "").includes("已钉住"),
    undefined,
    { timeout: 5_000 },
  );
  console.log("  ✓ 探索画布：方向键选中播报、空格钉住");

  // 读屏接管：播报写到 <main> 顶部常驻 aria-live 状态区（不藏在 hidden 页签里）
  await page.selectOption("#setting-voice", "screen-reader");
  await page.locator("#explore-panel button", { hasText: "重听概览" }).click();
  await page.waitForFunction(
    () => {
      const live = document.querySelector("main > p.visually-hidden[role='status']");
      return Boolean(live && (live.textContent ?? "").trim().length > 0);
    },
    undefined,
    { timeout: 10_000 },
  );
  const liveText =
    (await page.textContent("main > p.visually-hidden[role='status']"))?.trim() ?? "";
  if (!/饼图|折线图|柱状图|共\s*\d+/.test(liveText)) {
    throw new Error(`读屏状态区内容异常：${liveText.slice(0, 80)}`);
  }
  await page.selectOption("#setting-voice", "system-tts");
  console.log(`  ✓ 读屏接管：常驻 aria-live 状态区可读到播报（${liveText.slice(0, 24)}…）`);

  // 多系列探索：用本机最近记录注入一份两系列折线 IR（避免依赖多系列示例图识别）
  const multiIr = {
    version: "0.1",
    id: "e2e-multi",
    source: { imageHash: "sha256:e2e-multi", width: 400, height: 400 },
    chartType: "line",
    typeConfidence: 0.9,
    title: { text: "多系列折线测试", source: "ocr", confidence: 0.9 },
    xAxis: {
      kind: "time",
      calibrated: true,
      ticks: [
        { value: 0, label: "2020", pixel: 0.2 },
        { value: 1, label: "2021", pixel: 0.5 },
        { value: 2, label: "2022", pixel: 0.8 },
      ],
    },
    yAxis: {
      kind: "linear",
      calibrated: true,
      ticks: [
        { value: 0, label: "0", pixel: 0.9 },
        { value: 100, label: "100", pixel: 0.1 },
      ],
    },
    series: [
      {
        id: "s1",
        kind: "line",
        points: [
          {
            index: 0,
            label: "2020",
            value: 20,
            pixel: { x: 0.2, y: 0.7 },
            source: "fused",
            confidence: 0.85,
          },
          {
            index: 1,
            label: "2021",
            value: 40,
            pixel: { x: 0.5, y: 0.5 },
            source: "fused",
            confidence: 0.85,
          },
          {
            index: 2,
            label: "2022",
            value: 60,
            pixel: { x: 0.8, y: 0.3 },
            source: "fused",
            confidence: 0.85,
          },
        ],
      },
      {
        id: "s2",
        name: "华南",
        kind: "line",
        points: [
          {
            index: 0,
            label: "2020",
            value: 30,
            pixel: { x: 0.2, y: 0.8 },
            source: "fused",
            confidence: 0.85,
          },
          {
            index: 1,
            label: "2021",
            value: 10,
            pixel: { x: 0.5, y: 0.6 },
            source: "fused",
            confidence: 0.85,
          },
          {
            index: 2,
            label: "2022",
            value: 50,
            pixel: { x: 0.8, y: 0.4 },
            source: "fused",
            confidence: 0.85,
          },
        ],
      },
    ],
    verification: {
      status: "warn",
      checks: [],
      conflicts: [
        {
          target: { seriesId: "s2", pointIndex: 1 },
          kind: "value_mismatch",
          sources: [
            { path: "geometry", value: 10 },
            { path: "ocr_label", value: 18 },
          ],
          messageToUser: "2021：图上标注和按坐标轴量出来的数对不上。",
          resolution: "采信几何测量值（刻度标定）；该点置信度已减半",
        },
      ],
      overallConfidence: 0.8,
    },
  };
  await page.evaluate(async (ir) => {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 400;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 400, 400);
      ctx.strokeStyle = "#1d4ed8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(80, 280);
      ctx.lineTo(200, 200);
      ctx.lineTo(320, 120);
      ctx.stroke();
      ctx.strokeStyle = "#b91c1c";
      ctx.beginPath();
      ctx.moveTo(80, 320);
      ctx.lineTo(200, 240);
      ctx.lineTo(320, 160);
      ctx.stroke();
    }
    const thumbnail = canvas.toDataURL("image/png");
    const record = {
      id: "r-e2e-multi",
      createdAt: Date.now(),
      title: "多系列折线测试",
      chartType: "line",
      thumbnail,
      ir,
    };
    await new Promise((resolve, reject) => {
      const req = indexedDB.open("chartear", 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("recent")) {
          db.createObjectStore("recent", { keyPath: "id" });
        }
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("recent", "readwrite");
        tx.objectStore("recent").put(record);
        tx.oncomplete = () => {
          db.close();
          resolve(undefined);
        };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });
  }, multiIr);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#app-title", { timeout: 15_000 });
  const reloadedTutorial = page.locator("#tutorial");
  if (await reloadedTutorial.isVisible().catch(() => false)) {
    await page.getByRole("button", { name: "知道了" }).click();
  }
  const multiRecent = page.locator("#recent-panel button", { hasText: "多系列折线测试" });
  await multiRecent.waitFor({ state: "visible", timeout: 10_000 });
  await multiRecent.click();
  await page.getByRole("tab", { name: "探索" }).click();
  await page.waitForSelector("#explore-panel canvas.chart-canvas", { state: "visible" });
  const seriesStatus = page.locator("#explore-series-status");
  await seriesStatus.waitFor({ state: "visible", timeout: 10_000 });
  if (!((await seriesStatus.textContent()) ?? "").includes("第 1 条线")) {
    throw new Error(`多系列探索状态异常：${await seriesStatus.textContent()}`);
  }
  const multiCanvas = page.locator("#explore-panel canvas.chart-canvas");
  await multiCanvas.focus();
  await page.keyboard.press("]");
  await page.waitForFunction(
    () => {
      const transcript = document.querySelector("#explore-panel .transcript")?.textContent ?? "";
      const meta = document.querySelector("#explore-panel .meta-line")?.textContent ?? "";
      return transcript.includes("第 2 条线") && meta.includes("第 2 条线");
    },
    undefined,
    { timeout: 10_000 },
  );
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(
    () => {
      const transcript = document.querySelector("#explore-panel .transcript")?.textContent ?? "";
      return transcript.includes("第 2 条线") && transcript.includes("2021 年");
    },
    undefined,
    { timeout: 10_000 },
  );
  await page.keyboard.press(" ");
  await page.waitForFunction(
    () =>
      (document.querySelector("#explore-panel .meta-line")?.textContent ?? "").includes("已钉住") &&
      (document.querySelector("#explore-panel .meta-line")?.textContent ?? "").includes(
        "第 2 条线",
      ),
    undefined,
    { timeout: 5_000 },
  );
  console.log("  ✓ 多系列探索：] 切到第 2 条线，方向键在当前系列内移动，空格钉住带系列信息");

  await page.getByRole("tab", { name: "核验" }).click();
  await page.waitForSelector("#verify-panel .conflict-list", { timeout: 10_000 });
  const locateBtn = page.locator("#verify-panel .locate-btn").first();
  const locateAria = (await locateBtn.getAttribute("aria-label")) ?? "";
  if (!locateAria.includes("第 2 条线")) {
    throw new Error(`多系列冲突定位按钮未带系列名：${locateAria}`);
  }
  await locateBtn.click();
  await page.waitForFunction(
    () => {
      const active = document.querySelector('[role="tab"][aria-selected="true"]');
      const meta = document.querySelector("#explore-panel .meta-line")?.textContent ?? "";
      return active?.id === "mode-explore" && meta.includes("第 2 条线") && meta.includes("已钉住");
    },
    undefined,
    { timeout: 10_000 },
  );
  console.log("  ✓ 核验面板「在图上定位」切到探索并钉住第 2 条线的对应点");

  // 语音提问（mock SpeechRecognition）：验证隐私说明、点击才启动、中文配置、结果自动提交、错误提示与重试
  const voice = await browser.newContext({
    viewport: { width: 1024, height: 800 },
    locale: "zh-CN",
  });
  try {
    await voice.addInitScript(`
      (() => {
        window.__voiceMock = { created: 0, starts: 0, lang: "", interim: null, continuous: null, nextError: null };
        class MockSpeechRecognition {
          constructor() {
            window.__voiceMock.created += 1;
            this.lang = "";
            this.interimResults = true;
            this.continuous = true;
            this.onresult = null;
            this.onerror = null;
            this.onend = null;
          }
          start() {
            window.__voiceMock.starts += 1;
            window.__voiceMock.lang = this.lang;
            window.__voiceMock.interim = this.interimResults;
            window.__voiceMock.continuous = this.continuous;
            const mock = window.__voiceMock;
            if (mock.nextError) {
              const code = mock.nextError;
              mock.nextError = null;
              setTimeout(() => {
                if (this.onerror) this.onerror({ error: code });
                if (this.onend) this.onend();
              }, 30);
            } else {
              setTimeout(() => {
                if (this.onresult) {
                  this.onresult({
                    results: [{ 0: { transcript: "最高是哪年" }, isFinal: true }],
                    resultIndex: 0,
                  });
                }
                if (this.onend) this.onend();
              }, 30);
            }
          }
          stop() {}
          abort() {}
        }
        window.SpeechRecognition = MockSpeechRecognition;
      })();
    `);
    const vpage = await voice.newPage();
    const vErrors: string[] = [];
    vpage.on("pageerror", (error) => vErrors.push(error.message));
    await vpage.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(origin) || url.startsWith("data:") || url.startsWith("blob:")) {
        return route.continue();
      }
      return route.abort();
    });
    await vpage.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await vpage.waitForSelector("#app-title", { timeout: 15_000 });
    const vtutorial = vpage.locator("#tutorial");
    if (await vtutorial.isVisible().catch(() => false)) {
      await vpage.getByRole("button", { name: "知道了" }).click();
    }
    await vpage.getByRole("button", { name: "示例柱状图", exact: true }).click();
    await vpage.waitForFunction(
      () => {
        const el = document.querySelector("#overview-panel .summary");
        return Boolean(el && (el.textContent ?? "").includes("柱状图"));
      },
      undefined,
      { timeout: 30_000 },
    );
    await vpage.getByRole("tab", { name: "提问" }).click();
    await vpage.waitForSelector("#ask-panel", { state: "visible", timeout: 10_000 });
    const privacyNote = (await vpage.textContent("#ask-panel #voice-privacy-note")) ?? "";
    if (
      !privacyNote.includes("厂商识别服务") ||
      !privacyNote.includes("不点语音按钮就不会使用麦克风")
    ) {
      throw new Error(`语音隐私说明缺失：${privacyNote}`);
    }
    const createdBeforeClick = await vpage.evaluate(
      () => (window as unknown as { __voiceMock: { created: number } }).__voiceMock.created,
    );
    if (createdBeforeClick !== 0) {
      throw new Error(`未点击语音按钮就创建了识别器：${createdBeforeClick}`);
    }
    const voiceBtn = vpage.locator("#ask-panel .voice-btn");
    await voiceBtn.click();
    await vpage.waitForFunction(
      () => {
        const btn = document.querySelector("#ask-panel .voice-btn");
        const status = document.querySelector("#ask-panel .voice-status");
        return (
          btn?.getAttribute("aria-pressed") === "true" &&
          (status?.textContent ?? "").includes("正在聆听")
        );
      },
      undefined,
      { timeout: 5000 },
    );
    await vpage.waitForFunction(
      () => {
        const input = document.querySelector("#ask-panel .text-input") as HTMLInputElement | null;
        const answer = document.querySelector("#ask-panel p.answer");
        return (
          input?.value === "最高是哪年" &&
          Boolean(answer && (answer.textContent ?? "").trim().length > 0)
        );
      },
      undefined,
      { timeout: 10_000 },
    );
    await vpage.waitForFunction(
      () =>
        document.querySelector("#ask-panel .voice-btn")?.getAttribute("aria-pressed") === "false",
      undefined,
      { timeout: 5000 },
    );
    const voiceMock = await vpage.evaluate(() => {
      const mock = (
        window as unknown as {
          __voiceMock: {
            created: number;
            starts: number;
            lang: string;
            interim: boolean;
            continuous: boolean;
          };
        }
      ).__voiceMock;
      return {
        created: mock.created,
        starts: mock.starts,
        lang: mock.lang,
        interim: mock.interim,
        continuous: mock.continuous,
      };
    });
    if (
      voiceMock.created !== 1 ||
      voiceMock.starts !== 1 ||
      voiceMock.lang !== "zh-CN" ||
      voiceMock.interim !== false ||
      voiceMock.continuous !== false
    ) {
      throw new Error(`语音识别配置异常：${JSON.stringify(voiceMock)}`);
    }
    await vpage.evaluate(() => {
      (window as unknown as { __voiceMock: { nextError: string | null } }).__voiceMock.nextError =
        "not-allowed";
    });
    await voiceBtn.click();
    await vpage.waitForFunction(
      () => {
        const status = document.querySelector("#ask-panel .voice-status");
        const btn = document.querySelector("#ask-panel .voice-btn");
        return (
          (status?.textContent ?? "").includes("麦克风权限") &&
          btn?.getAttribute("aria-pressed") === "false"
        );
      },
      undefined,
      { timeout: 5000 },
    );
    await voiceBtn.click();
    await vpage.waitForFunction(
      () =>
        document.querySelector("#ask-panel .voice-btn")?.getAttribute("aria-pressed") === "true",
      undefined,
      { timeout: 5000 },
    );
    await vpage.waitForFunction(
      () =>
        document.querySelector("#ask-panel .voice-btn")?.getAttribute("aria-pressed") === "false",
      undefined,
      { timeout: 10_000 },
    );
    if (vErrors.length > 0) throw new Error(`语音提问页面异常：${vErrors.join(" | ")}`);
    console.log(
      "  ✓ 语音提问（mock SpeechRecognition）：隐私说明、点击才启动、中文配置、结果自动提交、权限错误提示与重试",
    );
  } finally {
    await voice.close().catch(() => undefined);
  }

  // 窄屏视口仿真（390×844，非真机）：示例图能识别、无横向溢出、主按钮高度 ≥ 44px
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "zh-CN",
  });
  try {
    const mpage = await mobile.newPage();
    const mErrors: string[] = [];
    mpage.on("pageerror", (error) => mErrors.push(error.message));
    await mpage.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(origin) || url.startsWith("data:") || url.startsWith("blob:")) {
        return route.continue();
      }
      return route.abort();
    });
    await mpage.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await mpage.waitForSelector("#app-title", { timeout: 15_000 });
    const mtutorial = mpage.locator("#tutorial");
    if (await mtutorial.isVisible().catch(() => false)) {
      await mpage.getByRole("button", { name: "知道了" }).click();
    }
    await mpage.getByRole("button", { name: "示例柱状图", exact: true }).click();
    await mpage.waitForFunction(
      () => {
        const el = document.querySelector("#overview-panel .summary");
        return Boolean(el && (el.textContent ?? "").includes("柱状图"));
      },
      undefined,
      { timeout: 30_000 },
    );
    const layout = await mpage.evaluate(() => {
      const heights = Array.from(document.querySelectorAll("button.action"))
        .filter((el) => !el.closest("[hidden]"))
        .map((el) => Math.round(el.getBoundingClientRect().height));
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        minButton: heights.length > 0 ? Math.min(...heights) : 0,
      };
    });
    if (layout.overflow > 2) {
      throw new Error(`窄屏（390×844 仿真）出现横向溢出 ${layout.overflow}px`);
    }
    if (layout.minButton < 44) {
      throw new Error(`窄屏（390×844 仿真）主按钮高度不足 44px：${layout.minButton}px`);
    }
    if (mErrors.length > 0) throw new Error(`窄屏页面异常：${mErrors.join(" | ")}`);
    console.log(
      `  ✓ 窄屏视口仿真（390×844，非真机）：示例柱状图可识别，无横向溢出，主按钮最小高度 ${layout.minButton}px`,
    );
  } finally {
    await mobile.close().catch(() => undefined);
  }

  const errorBox = page.locator(".error-box");
  if (await errorBox.isVisible().catch(() => false)) {
    throw new Error(`页面出现错误提示：${(await errorBox.textContent())?.trim()}`);
  }
  if (pageErrors.length > 0) throw new Error(`页面未捕获异常：${pageErrors.join(" | ")}`);
  if (externalRequests.length > 0) {
    throw new Error(`页面发起了外网请求：${externalRequests.slice(0, 5).join(", ")}`);
  }
  if (optionalTier1Requests.length > 0) {
    console.log(
      `  · 已拦截可选 Tier 1 外网请求 ${optionalTier1Requests.length} 条（不影响 Tier 0 离线流程）`,
    );
  }
  console.log(
    `E2E 通过（${offline ? "离线包" : "PWA"}）：三张示例图、概览、规则问答、核验；非预期外网请求 0，页面异常 0。`,
  );
} catch (error) {
  exitCode = 1;
  console.error(`E2E 失败：${error instanceof Error ? error.message : String(error)}`);
} finally {
  await browser?.close().catch(() => undefined);
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
}
process.exit(exitCode);
