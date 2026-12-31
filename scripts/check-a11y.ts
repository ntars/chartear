/**
 * 自动化无障碍审计（axe-core · WCAG 2.2 A/AA）。
 *
 * 用无头 Chromium 静态托管构建产物，按真实用户路径走查并扫描：教程、空闲态、三张示例图、
 * 概览 / 探索（画布与点选）/ 提问 / 核验四个页签、设置、最近记录（含空列表与有记录），
 * 并在 390×844 窄屏视口仿真下重复关键路径；默认审计 PWA 构建（`apps/web/dist`），
 * `--offline` 审计离线包（`apps/web/dist-offline`），`--all` 两者都审。
 *
 * 输出 `docs/a11y-audit.md`（`--out` 可改路径，`--no-write` 不写文件）。
 * 退出码：存在 critical / serious 违规或页面未捕获异常时为 1，否则为 0。
 *
 * 口径：自动化审计只覆盖 axe-core 能判定的 WCAG 2.2 A/AA 规则，**不等于** VoiceOver / TalkBack
 * 真机人工走查（人工清单见 `docs/a11y-walkthrough.md`，仍待填）。
 *
 * 用法：
 *   pnpm check:a11y                  审计 PWA 构建并写报告
 *   pnpm check:a11y --all            同时审计 PWA 与离线包（前置 pnpm package:offline）
 *   pnpm check:a11y --offline        只审离线包
 *   pnpm check:a11y --no-write       只做门禁，不改报告（CI 用）
 *   pnpm check:a11y --verbose        打印每次扫描与违规明细
 */
import { createServer, type Server } from "node:http";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { findChromium } from "./lib/chromium";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const AXE_PATH = join(ROOT, "node_modules/axe-core/axe.min.js");
const DEFAULT_REPORT = join(ROOT, "docs/a11y-audit.md");

const { values } = parseArgs({
  options: {
    offline: { type: "boolean", default: false },
    all: { type: "boolean", default: false },
    out: { type: "string" },
    "no-write": { type: "boolean", default: false },
    verbose: { type: "boolean", default: false },
  },
});

type TargetKind = "pwa" | "offline";
type Impact = "minor" | "moderate" | "serious" | "critical";

interface AxeNodeResult {
  target: string;
  html: string;
  failureSummary: string;
  impact: Impact;
}

interface AxeRuleResult {
  id: string;
  impact: Impact;
  help: string;
  description: string;
  helpUrl: string;
  nodes: AxeNodeResult[];
}

interface AxeScanRaw {
  engine: string;
  violations: AxeRuleResult[];
  incomplete: AxeRuleResult[];
  passes: { id: string; nodeCount: number }[];
}

interface ScanRecord {
  id: string;
  target: TargetKind;
  viewport: string;
  state: string;
  sample: string;
  route: string;
  engine: string;
  passRules: number;
  passNodes: number;
  violations: AxeRuleResult[];
  incomplete: AxeRuleResult[];
}

interface FixedIssue {
  rule: string;
  impact: Impact;
  selector: string;
  summary: string;
  status: "已修复" | "豁免" | "保留（已说明）";
  resolution: string;
}

/** 2026-12 本轮审计首次基线运行发现并修复的问题（修复后当前违规为 0，保留历史记录供追溯）。 */
const FIXED_ISSUES: FixedIssue[] = [
  {
    rule: "scrollable-region-focusable",
    impact: "serious",
    selector: ".table-wrap",
    summary:
      "Scrollable region must have keyboard access（390×844 核验态逐点数据表横向滚动区不可键盘聚焦）",
    status: "已修复",
    resolution:
      '逐点数据表容器增加 role="region"、aria-labelledby="data-title"、tabIndex={0} 与 :focus-visible 描边，键盘可聚焦并横向滚动。',
  },
  {
    rule: "aria-prohibited-attr",
    impact: "serious",
    selector: ".src-chips",
    summary:
      "aria-label attribute is not well supported on span elements with no valid role attribute（基线为 incomplete：冲突证据芯片容器）",
    status: "已修复",
    resolution:
      '证据芯片容器 <span> 增加 role="group"，使 aria-label 合法且可被读屏聚合朗读；修复后规则通过、无 incomplete。',
  },
  {
    rule: "color-contrast",
    impact: "serious",
    selector: ".badge",
    summary: "深色配色「通过」徽章 #15803d on #0b1020 对比度 3.77:1（低于 4.5:1）",
    status: "已修复",
    resolution:
      "状态色抽为 CSS 变量并在 prefers-color-scheme: dark 下改用浅色：pass=#86efac、warn=#fbbf24、fail=#fca5a5，均满足 ≥4.5:1；浅色配色保持原值。",
  },
  {
    rule: "color-contrast",
    impact: "serious",
    selector: ".badge",
    summary: "深色配色「有冲突」徽章 #b91c1c on #0b1020 对比度 2.92:1（低于 4.5:1）",
    status: "已修复",
    resolution:
      "同上方状态色变量修复；深色 fail=#fca5a5 on #0b1020，浅色 fail=#b91c1c on #ffffff 保持 ≥4.5:1。",
  },
  {
    rule: "color-contrast",
    impact: "serious",
    selector: "th:nth-child(6)",
    summary:
      "390×844 核验态窄屏下 axe 无法判定第 6 列表头背景（基线为 incomplete：被滚动容器/粘性栏部分遮挡）",
    status: "已修复",
    resolution:
      "表头 th 显式设置 background: var(--bg)，避免遮挡导致背景不可判定；表头文字 --fg on --bg 对比度 17.74:1，修复后规则通过、无 incomplete。",
  },
];

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
const IMPACT_ORDER: Impact[] = ["critical", "serious", "moderate", "minor"];
const IMPACT_LABEL: Record<Impact, string> = {
  critical: "critical（阻断）",
  serious: "serious（严重）",
  moderate: "moderate（中等）",
  minor: "minor（轻微）",
};

if (!existsSync(AXE_PATH)) {
  console.error(`找不到 axe-core：${AXE_PATH}，请先运行 pnpm install`);
  process.exit(1);
}
const axeSource = readFileSync(AXE_PATH, "utf8");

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

interface TargetSpec {
  kind: TargetKind;
  label: string;
  distDir: string;
  entryPath: string;
  basePath: string;
  marker: string;
}

const TARGETS: Record<TargetKind, TargetSpec> = {
  pwa: {
    kind: "pwa",
    label: "PWA 构建（apps/web/dist，base=/chartear/）",
    distDir: join(ROOT, "apps/web/dist"),
    entryPath: "/chartear/",
    basePath: "/chartear/",
    marker: "index.html",
  },
  offline: {
    kind: "offline",
    label: "离线包（apps/web/dist-offline，单文件入口 /chartear.html）",
    distDir: join(ROOT, "apps/web/dist-offline"),
    entryPath: "/chartear.html",
    basePath: "/",
    marker: "chartear.html",
  },
};

function startStaticServer(spec: TargetSpec): Promise<{ server: Server; port: number }> {
  const server: Server = createServer((req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      let pathname = decodeURIComponent(url.pathname);
      if (spec.kind === "pwa") {
        if (pathname === "/") {
          res.writeHead(302, { location: spec.basePath });
          res.end();
          return;
        }
        if (!pathname.startsWith(spec.basePath)) {
          res.writeHead(404);
          res.end("not found");
          return;
        }
        pathname = pathname.slice(spec.basePath.length - 1); // 保留开头的 /
        if (pathname === "/" || pathname === "") pathname = "/index.html";
      } else if (pathname === "/") {
        res.writeHead(302, { location: spec.entryPath });
        res.end();
        return;
      }
      const rel = normalize(pathname).replace(/^([/\\])+/, "");
      const file = join(spec.distDir, rel);
      if (!file.startsWith(spec.distDir) || !existsSync(file) || !statSync(file).isFile()) {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      res.writeHead(200, {
        "content-type": MIME[extname(file)] ?? "application/octet-stream",
        "cache-control": "no-store",
      });
      res.end(readFileSync(file));
    } catch (error) {
      res.writeHead(500);
      res.end(String(error));
    }
  });
  return new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address && typeof address === "object") resolveListen({ server, port: address.port });
      else reject(new Error("无法获取监听端口"));
    });
  });
}

/** 等待两帧渲染落定，避免在面板切换的中间态扫描。 */
async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolveFrame) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolveFrame()));
      }),
  );
}

async function injectAxe(page: Page): Promise<void> {
  await page.addScriptTag({ content: axeSource });
  await page.waitForFunction(
    () => Boolean((window as unknown as { axe?: unknown }).axe),
    undefined,
    { timeout: 5000 },
  );
}

async function runAxe(page: Page): Promise<AxeScanRaw> {
  const rawJson = await page.evaluate(async (tags: string[]) => {
    const w = window as unknown as {
      axe: {
        run: (
          node: Document,
          options: Record<string, unknown>,
        ) => Promise<{
          testEngine?: { version?: string };
          violations: Array<{
            id: string;
            impact?: string | null;
            help?: string;
            description?: string;
            helpUrl?: string;
            nodes: Array<{
              target: unknown[];
              html?: string;
              failureSummary?: string;
              impact?: string | null;
            }>;
          }>;
          incomplete: Array<{
            id: string;
            impact?: string | null;
            help?: string;
            description?: string;
            helpUrl?: string;
            nodes: Array<{
              target: unknown[];
              html?: string;
              failureSummary?: string;
              impact?: string | null;
            }>;
          }>;
          passes: Array<{ id: string; nodes: unknown[] }>;
        }>;
      };
    };
    const res = await w.axe.run(document, {
      runOnly: { type: "tag", values: tags },
      resultTypes: ["violations", "incomplete", "passes"],
    });
    return JSON.stringify({
      engine: res.testEngine?.version ?? "",
      violations: res.violations.map((v) => ({
        id: v.id,
        impact: v.impact ?? "minor",
        help: v.help ?? "",
        description: v.description ?? "",
        helpUrl: v.helpUrl ?? "",
        nodes: v.nodes.map((n) => ({
          target: n.target.map((t) => String(t)).join(" "),
          html: (n.html ?? "").replace(/\s+/g, " ").slice(0, 240),
          failureSummary: (n.failureSummary ?? "").replace(/\s+/g, " "),
          impact: n.impact ?? v.impact ?? "minor",
        })),
      })),
      incomplete: res.incomplete.map((v) => ({
        id: v.id,
        impact: v.impact ?? "minor",
        help: v.help ?? "",
        description: v.description ?? "",
        helpUrl: v.helpUrl ?? "",
        nodes: v.nodes.map((n) => ({
          target: n.target.map((t) => String(t)).join(" "),
          html: (n.html ?? "").replace(/\s+/g, " ").slice(0, 240),
          failureSummary: (n.failureSummary ?? "").replace(/\s+/g, " "),
          impact: n.impact ?? v.impact ?? "minor",
        })),
      })),
      passes: res.passes.map((p) => ({ id: p.id, nodeCount: p.nodes.length })),
    });
  }, AXE_TAGS);
  return JSON.parse(rawJson) as AxeScanRaw;
}

interface AuditSession {
  target: TargetKind;
  viewport: string;
  page: Page;
  pageErrors: string[];
  records: ScanRecord[];
  verbose: boolean;
}

async function scan(
  session: AuditSession,
  state: string,
  sample: string,
  route: string,
): Promise<void> {
  await settle(session.page);
  const raw = await runAxe(session.page);
  const record: ScanRecord = {
    id: `${session.target}-${session.viewport}-${String(session.records.length + 1).padStart(2, "0")}`,
    target: session.target,
    viewport: session.viewport,
    state,
    sample,
    route,
    engine: raw.engine,
    passRules: raw.passes.length,
    passNodes: raw.passes.reduce((sum, p) => sum + p.nodeCount, 0),
    violations: raw.violations,
    incomplete: raw.incomplete,
  };
  session.records.push(record);
  const vNodes = raw.violations.reduce((sum, v) => sum + v.nodes.length, 0);
  const iNodes = raw.incomplete.reduce((sum, v) => sum + v.nodes.length, 0);
  const summary = `${record.id} [${session.viewport}] ${state}（${sample} · ${route}）：通过 ${record.passRules} 规则/${record.passNodes} 实例，违规 ${vNodes} 实例，待复核 ${iNodes} 实例`;
  console.log(`  · ${summary}`);
  if (session.verbose && raw.violations.length > 0) {
    for (const v of raw.violations) {
      for (const n of v.nodes) {
        console.log(`      ✗ [${n.impact}] ${v.id} @ ${n.target} — ${v.help}`);
      }
    }
  }
}

async function waitForOverview(page: Page, expected: string): Promise<void> {
  await page.waitForFunction(
    (word) => {
      const el = document.querySelector("#overview-panel .summary");
      return Boolean(el && (el.textContent ?? "").includes(word));
    },
    expected,
    { timeout: 30_000 },
  );
}

async function scanErrorState(session: AuditSession, labelSuffix: string): Promise<void> {
  await session.page.locator('input[type="file"]').setInputFiles({
    name: "not-an-image.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not an image", "utf8"),
  });
  await session.page.locator(".error-box").waitFor({ timeout: 5000 });
  await scan(
    session,
    `错误态${labelSuffix}（role=alert 错误提示 + 重试/换一张/听示例）`,
    "上传非图片文件",
    "错误提示",
  );
}

async function dismissTutorial(page: Page): Promise<void> {
  const tutorial = page.locator("#tutorial");
  if (await tutorial.isVisible().catch(() => false)) {
    await page.getByRole("button", { name: "知道了" }).click();
  }
}

async function openTab(page: Page, name: string): Promise<void> {
  await page.getByRole("tab", { name, exact: true }).click();
  await settle(page);
}

async function walkChartStates(
  session: AuditSession,
  sample: { label: string; expected: string; full: boolean },
): Promise<void> {
  const { page } = session;
  await page.getByRole("button", { name: sample.label, exact: true }).click();
  await waitForOverview(page, sample.expected);
  await scan(session, "概览态", sample.label, "概览页签");

  if (!sample.full) return;

  await openTab(page, "探索");
  await page.waitForSelector("#explore-panel canvas.chart-canvas", { state: "visible" });
  const canvas = page.locator("#explore-panel canvas.chart-canvas");
  const beforeMove = (await page.textContent("#explore-panel .transcript"))?.trim() ?? "";
  await canvas.focus();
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
    { timeout: 5000 },
  );
  await scan(session, "探索态（画布聚焦 + 方向键选中 + 空格钉住）", sample.label, "探索页签");

  await openTab(page, "提问");
  await page.locator("#ask-panel .presets .chip").first().click();
  await page.waitForFunction(
    () => {
      const el = document.querySelector("#ask-panel p.answer");
      return Boolean(el && (el.textContent ?? "").trim().length > 0);
    },
    undefined,
    { timeout: 10_000 },
  );
  const presetAnswer = (await page.locator("#ask-panel p.answer").textContent())?.trim() ?? "";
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
  await scan(session, "提问态（预设问答 + 输入框提问）", sample.label, "提问页签");

  await openTab(page, "核验");
  await page.waitForSelector("#verify-panel", { state: "visible", timeout: 10_000 });
  await scan(session, "核验态", sample.label, "核验页签");
}

async function auditTarget(
  browser: Browser,
  spec: TargetSpec,
  verbose: boolean,
): Promise<ScanRecord[]> {
  if (!existsSync(join(spec.distDir, spec.marker))) {
    throw new Error(
      `找不到构建产物：${join(spec.distDir, spec.marker)}（先运行 ${spec.kind === "offline" ? "pnpm package:offline" : "pnpm fetch:ocr && pnpm build"}）`,
    );
  }
  if (!existsSync(join(spec.distDir, "ocr/tessdata/chi_sim.traineddata.gz"))) {
    throw new Error(`找不到 ${spec.distDir}/ocr 资源，请先运行 pnpm fetch:ocr 再构建`);
  }

  const { server, port } = await startStaticServer(spec);
  const origin = `http://127.0.0.1:${port}`;
  const baseUrl = `${origin}${spec.entryPath}`;
  const records: ScanRecord[] = [];
  const contexts: BrowserContext[] = [];
  const sessions: AuditSession[] = [];
  const externalRequests: string[] = [];

  const openPage = async (
    viewport: string,
    options: { width: number; height: number; mobile?: boolean; colorScheme?: "light" | "dark" },
  ): Promise<AuditSession> => {
    const context = await browser.newContext({
      viewport: { width: options.width, height: options.height },
      deviceScaleFactor: options.mobile ? 2 : 1,
      isMobile: options.mobile === true,
      hasTouch: options.mobile === true,
      locale: "zh-CN",
      colorScheme: options.colorScheme ?? "light",
      reducedMotion: "reduce",
    });
    contexts.push(context);
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(origin) || url.startsWith("data:") || url.startsWith("blob:")) {
        return route.continue();
      }
      // Tier 1 可选增强模型会尝试访问 CDN / 模型镜像；断网时静默回退 Tier 0
      let host = "";
      try {
        host = new URL(url).hostname;
      } catch {
        // 非法 URL 按非预期外网请求处理
      }
      const optional =
        host === "cdn.jsdelivr.net" ||
        host === "hf-mirror.com" ||
        host.endsWith(".hf-mirror.com") ||
        host === "huggingface.co" ||
        host.endsWith(".huggingface.co");
      if (!optional) externalRequests.push(url);
      return route.abort();
    });
    const session: AuditSession = {
      target: spec.kind,
      viewport,
      page,
      pageErrors,
      records,
      verbose,
    };
    sessions.push(session);
    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#app-title", { timeout: 15_000 });
    await injectAxe(page);
    return session;
  };

  try {
    console.log(`审计 ${spec.label}`);

    // 桌面视口：教程 → 空闲 → 三张示例图 × 四页签 → 设置 / 最近（有记录）/ 读屏接管
    const desktop = await openPage("1280×900", { width: 1280, height: 900 });
    const tutorial = desktop.page.locator("#tutorial");
    if (await tutorial.isVisible().catch(() => false)) {
      await scan(desktop, "教程态（首次打开，30 秒上手）", "—", "入口 / 教程 / 设置 / 最近（空）");
      await dismissTutorial(desktop.page);
      await scan(desktop, "空闲态（无图，最近记录为空）", "—", "入口 / 设置 / 最近（空）");
    } else {
      await scan(desktop, "空闲态（无图，最近记录为空）", "—", "入口 / 设置 / 最近（空）");
    }
    for (const sample of [
      { label: "示例柱状图", expected: "柱状图", full: true },
      { label: "示例折线图", expected: "折线图", full: true },
      { label: "示例饼图", expected: "饼图", full: true },
    ]) {
      await walkChartStates(desktop, sample);
    }
    // 走完三张图后：最近记录已有 3 条；切到读屏接管并触发常驻 aria-live 状态区
    await openTab(desktop.page, "概览");
    await desktop.page.selectOption("#setting-voice", "screen-reader");
    await desktop.page.locator("#overview-panel button", { hasText: "重听概览" }).click();
    await desktop.page.waitForFunction(
      () => {
        const live = document.querySelector("main > p.visually-hidden[role='status']");
        return Boolean(live && (live.textContent ?? "").trim().length > 0);
      },
      undefined,
      { timeout: 10_000 },
    );
    await scan(
      desktop,
      "读屏接管概览（常驻状态区有播报 + 最近记录 3 条 + 设置）",
      "示例饼图",
      "概览页签 / 设置 / 最近（有记录）",
    );

    // 核验冲突态：把示例柱状图 2021 的标签 26 改成 63（与几何高度冲突），覆盖冲突列表 / 证据芯片 / 定位按钮
    const goodBarSvg = readFileSync(join(ROOT, "apps/web/public/samples/bar.svg"), "utf8");
    if (!goodBarSvg.includes(">26<")) {
      throw new Error("示例柱状图标签锚点变化，无法生成冲突样本");
    }
    const badBarSvg = goodBarSvg.replace(">26<", ">63<");
    await desktop.page.locator('input[type="file"]').setInputFiles({
      name: "conflict-bar.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from(badBarSvg, "utf8"),
    });
    await waitForOverview(desktop.page, "柱状图");
    await openTab(desktop.page, "核验");
    await desktop.page.locator("#verify-panel .conflict-list").waitFor({ timeout: 10_000 });
    await scan(
      desktop,
      "核验态（存在冲突：冲突列表 + 证据芯片 + 在图上定位）",
      "上传冲突柱状图",
      "核验页签 / 冲突列表",
    );
    await scanErrorState(desktop, "（浅色配色）");

    // 深色配色（prefers-color-scheme: dark）：教程 → 空闲 → 柱状图四页签 → 冲突核验
    const dark = await openPage("1280×900 深色", {
      width: 1280,
      height: 900,
      colorScheme: "dark",
    });
    if (
      await dark.page
        .locator("#tutorial")
        .isVisible()
        .catch(() => false)
    ) {
      await scan(dark, "教程态（深色配色）", "—", "入口 / 教程 / 设置 / 最近（空）");
      await dismissTutorial(dark.page);
    }
    await scan(dark, "空闲态（深色配色）", "—", "入口 / 设置 / 最近（空）");
    await walkChartStates(dark, { label: "示例柱状图", expected: "柱状图", full: true });
    await dark.page.locator('input[type="file"]').setInputFiles({
      name: "conflict-bar.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from(badBarSvg, "utf8"),
    });
    await waitForOverview(dark.page, "柱状图");
    await openTab(dark.page, "核验");
    await dark.page.locator("#verify-panel .conflict-list").waitFor({ timeout: 10_000 });
    await scan(dark, "核验态（深色配色，存在冲突）", "上传冲突柱状图", "核验页签 / 冲突列表");
    await scanErrorState(dark, "（深色配色）");

    // 390×844 窄屏视口仿真：教程 → 空闲 → 三张示例图概览 → 柱状图四页签
    const mobile = await openPage("390×844", { width: 390, height: 844, mobile: true });
    const mtutorial = mobile.page.locator("#tutorial");
    if (await mtutorial.isVisible().catch(() => false)) {
      await scan(mobile, "教程态（首次打开，30 秒上手）", "—", "入口 / 教程 / 设置 / 最近（空）");
      await dismissTutorial(mobile.page);
    }
    await scan(mobile, "空闲态（无图，最近记录为空）", "—", "入口 / 设置 / 最近（空）");
    await walkChartStates(mobile, { label: "示例柱状图", expected: "柱状图", full: true });
    await walkChartStates(mobile, { label: "示例折线图", expected: "折线图", full: false });
    await walkChartStates(mobile, { label: "示例饼图", expected: "饼图", full: false });

    const allErrors = sessions.flatMap((session) => session.pageErrors);
    if (allErrors.length > 0) {
      throw new Error(`页面未捕获异常：${allErrors.join(" | ")}`);
    }
    if (externalRequests.length > 0) {
      throw new Error(`页面发起了非预期外网请求：${externalRequests.slice(0, 5).join(", ")}`);
    }
    return records;
  } finally {
    for (const context of contexts) await context.close().catch(() => undefined);
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  }
}

function mdEscape(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

interface Totals {
  scans: number;
  passRules: number;
  passNodes: number;
  violationRules: number;
  violationNodes: number;
  incompleteRules: number;
  incompleteNodes: number;
  byImpact: Record<Impact, number>;
  incompleteByImpact: Record<Impact, number>;
  engine: string;
}

function computeTotals(records: ScanRecord[]): Totals {
  const totals: Totals = {
    scans: records.length,
    passRules: 0,
    passNodes: 0,
    violationRules: 0,
    violationNodes: 0,
    incompleteRules: 0,
    incompleteNodes: 0,
    byImpact: { critical: 0, serious: 0, moderate: 0, minor: 0 },
    incompleteByImpact: { critical: 0, serious: 0, moderate: 0, minor: 0 },
    engine: records.find((r) => r.engine)?.engine ?? "",
  };
  const violationRuleIds = new Set<string>();
  const incompleteRuleIds = new Set<string>();
  for (const record of records) {
    totals.passRules += record.passRules;
    totals.passNodes += record.passNodes;
    for (const violation of record.violations) {
      violationRuleIds.add(violation.id);
      for (const node of violation.nodes) {
        totals.violationNodes += 1;
        totals.byImpact[node.impact] += 1;
      }
    }
    for (const incomplete of record.incomplete) {
      incompleteRuleIds.add(incomplete.id);
      for (const node of incomplete.nodes) {
        totals.incompleteNodes += 1;
        totals.incompleteByImpact[node.impact] += 1;
      }
    }
  }
  totals.violationRules = violationRuleIds.size;
  totals.incompleteRules = incompleteRuleIds.size;
  return totals;
}

function buildReport(
  records: ScanRecord[],
  targets: TargetSpec[],
  generatedAt: Date,
  axeVersion: string,
): string {
  const totals = computeTotals(records);
  const engine = totals.engine || axeVersion;
  const gatePassed = totals.byImpact.critical === 0 && totals.byImpact.serious === 0;
  const lines: string[] = [];
  const push = (...rows: string[]) => lines.push(...rows);

  push(
    "# 无障碍自动化审计报告（axe-core · WCAG 2.2 A/AA）",
    "",
    `> 生成时间：${generatedAt.toISOString()}（UTC）。本文件由 \`scripts/check-a11y.ts\` 自动生成，请勿手工修改统计数字。`,
    `> 审计入口：\`pnpm check:a11y\`（PWA 构建）；\`pnpm check:a11y --all\` 同时审计离线包；\`pnpm check:a11y --offline\` 只审离线包；\`pnpm check:a11y --no-write\` 只做门禁不改报告（CI 使用）。`,
    `> 审计对象：${targets.map((t) => t.label).join("；")}。`,
    `> 审计引擎：axe-core ${engine}（devDependency）+ playwright-core 无头 Chromium。`,
    "",
    "> **口径声明：自动化审计 ≠ VoiceOver / TalkBack 人工走查。**",
    "> 本报告只证明 DOM / ARIA / 可访问名称 / 对比度 / 标题层级 / 表单标签 / live region 等 axe-core 能在浏览器里自动判定的 WCAG 2.2 A/AA 规则；真实读屏软件的朗读顺序、语速、打断、手势冲突、焦点陷阱与系统级交互仍须按 [`docs/a11y-walkthrough.md`](./a11y-walkthrough.md) 在 iPhone VoiceOver、Android TalkBack 等真机上人工走查（该人工走查当前**仍未完成**）。",
    "",
    "## 1. 执行方式",
    "",
    "```sh",
    "pnpm fetch:ocr          # 准备 OCR 资源（本地已有可跳过）",
    "pnpm build              # 构建 PWA 到 apps/web/dist",
    "pnpm check:a11y         # 审计 PWA 并重写 docs/a11y-audit.md",
    "# 可选：同时审计离线包（先打包）",
    "pnpm package:offline",
    "pnpm check:a11y --all",
    "```",
    "",
    "- 脚本用本地静态服务器托管构建产物，无头 Chromium 打开真实页面并拦截所有外网请求（Tier 1 可选模型请求静默中止，不影响 Tier 0 路径）。",
    "- 视口与配色：桌面 1280×900（浅色 + `prefers-color-scheme: dark` 深色）、窄屏 390×844（Chromium 移动视口仿真，`deviceScaleFactor=2`、`isMobile`、`hasTouch`；**非真机**）。",
    "- 退出码：存在 `critical` / `serious` 违规或页面未捕获异常时为 1，否则为 0；`moderate` / `minor` 如实记录但不阻断门禁。",
    "- 依赖：`axe-core`（仅 devDependency，Mozilla Public License 2.0；见 `THIRD-PARTY.md`）。",
    "",
    "## 2. 审计口径",
    "",
    `- 规则集：axe-core 规则标签 \`${AXE_TAGS.join("`、`")}\`，即 WCAG 2.2 A/AA（含 2.0 / 2.1 / 2.2 的 A、AA 规则）；不启用 best-practice 规则。`,
    "- 每次扫描对整页 `document` 运行一次 `axe.run`，覆盖当前可见状态（`hidden` 页签内容不算可见页面）；页面切换后等待两帧落定再扫描。",
    "- 通过（passes）：该规则在该次扫描中有元素被判定通过；违规（violations）：按违规元素实例计数；待人工复核（incomplete）：axe 无法自动判定、需人工确认的项，单独列出，既不算通过也不算违规。",
    "- 影响级别沿用 axe-core 的 `impact`：critical / serious / moderate / minor；门禁只拦截 critical / serious。",
    "- 自动化审计不覆盖：真实读屏软件朗读顺序与语速、VoiceOver 转子/手势、TalkBack 焦点导航、系统级打断、颜色/图形可理解性的人工判断；这些在人工走查清单里逐项验收。",
    "",
    "## 3. 覆盖范围",
    "",
    "| # | 审计对象 | 视口 | 页面 / 状态 | 示例图 | 路由 / 覆盖点 | 通过规则 / 实例 | 违规实例 | 待复核实例 |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  );
  for (const record of records) {
    const vNodes = record.violations.reduce((sum, v) => sum + v.nodes.length, 0);
    const iNodes = record.incomplete.reduce((sum, v) => sum + v.nodes.length, 0);
    const targetLabel = targets.find((t) => t.kind === record.target)?.label ?? record.target;
    push(
      `| ${record.id} | ${mdEscape(targetLabel)} | ${record.viewport} | ${mdEscape(record.state)} | ${mdEscape(record.sample)} | ${mdEscape(record.route)} | ${record.passRules} / ${record.passNodes} | ${vNodes} | ${iNodes} |`,
    );
  }
  push(
    "",
    "覆盖说明：教程（首次打开）、空闲态、三张示例图（柱状图 / 折线图 / 饼图）各自的概览 / 探索（画布聚焦、方向键选中、空格钉住）/ 提问（预设问答 + 输入框提问）/ 核验四个页签；设置面板与最近记录（空列表与 3 条记录）随整页扫描覆盖；桌面视口另扫描读屏接管模式下常驻 `role=status` 状态区有播报、上传改标签冲突图的核验冲突态（冲突列表 + 三路证据芯片 + 在图上定位）与错误态（`role=alert` + 重试 / 换一张 / 听示例）；深色配色重复教程、空闲、柱状图四页签、冲突核验与错误态；390×844 窄屏视口扫描教程、空闲、三张示例图概览与柱状图四页签。",
    "",
    "## 4. 统计",
    "",
    "### 4.1 总览",
    "",
    "| 指标 | 数值 |",
    "| --- | --- |",
    `| 审计对象 | ${targets.map((t) => (t.kind === "pwa" ? "PWA（apps/web/dist）" : "离线包（apps/web/dist-offline）")).join(" + ")} |`,
    `| 扫描次数（整页 × 状态） | ${totals.scans} |`,
    `| 通过规则（各次扫描通过规则数之和） | ${totals.passRules} |`,
    `| 通过检查（各次扫描通过元素实例数之和） | ${totals.passNodes} |`,
    `| 违规规则数（去重） | ${totals.violationRules} |`,
    `| 违规实例数 | ${totals.violationNodes} |`,
    `| — critical（阻断） | ${totals.byImpact.critical} |`,
    `| — serious（严重） | ${totals.byImpact.serious} |`,
    `| — moderate（中等） | ${totals.byImpact.moderate} |`,
    `| — minor（轻微） | ${totals.byImpact.minor} |`,
    `| 待人工复核（incomplete）规则 / 实例 | ${totals.incompleteRules} / ${totals.incompleteNodes} |`,
    `| 门禁结果（0 critical / 0 serious） | ${gatePassed ? "通过" : "未通过"} |`,
    `| axe-core 版本 | ${engine} |`,
    "",
    "### 4.2 按审计对象与影响级别",
    "",
    "| 审计对象 | 扫描次数 | 通过规则 / 实例 | critical | serious | moderate | minor | 违规实例合计 | 待复核实例 |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  );
  for (const target of targets) {
    const subset = records.filter((r) => r.target === target.kind);
    const t = computeTotals(subset);
    push(
      `| ${mdEscape(target.label)} | ${t.scans} | ${t.passRules} / ${t.passNodes} | ${t.byImpact.critical} | ${t.byImpact.serious} | ${t.byImpact.moderate} | ${t.byImpact.minor} | ${t.violationNodes} | ${t.incompleteNodes} |`,
    );
  }
  push("", "## 5. 当前违规明细", "");
  if (totals.violationNodes === 0) {
    push("本次运行 0 条违规（critical / serious / moderate / minor 均为 0）。", "");
  } else {
    const rows: { record: ScanRecord; violation: AxeRuleResult; node: AxeNodeResult }[] = [];
    for (const record of records) {
      for (const violation of record.violations) {
        for (const node of violation.nodes) rows.push({ record, violation, node });
      }
    }
    rows.sort(
      (a, b) =>
        IMPACT_ORDER.indexOf(a.node.impact) - IMPACT_ORDER.indexOf(b.node.impact) ||
        a.violation.id.localeCompare(b.violation.id) ||
        a.record.id.localeCompare(b.record.id),
    );
    push("| 规则 id | 影响级别 | 页面 / 状态 | 选择器 | 摘要 |", "| --- | --- | --- | --- | --- |");
    for (const { record, violation, node } of rows) {
      const summary = [violation.help, node.failureSummary].filter(Boolean).join("：");
      push(
        `| \`${violation.id}\` | ${IMPACT_LABEL[node.impact]} | ${mdEscape(`${record.target} / ${record.viewport} / ${record.state}（${record.sample}）`)} | \`${mdEscape(node.target)}\` | ${mdEscape(summary)} |`,
      );
    }
    push("");
  }
  push("### 5.1 待人工复核（incomplete，不计入违规）", "");
  if (totals.incompleteNodes === 0) {
    push("本次运行无待人工复核项。", "");
  } else {
    const rows: { record: ScanRecord; rule: AxeRuleResult; node: AxeNodeResult }[] = [];
    for (const record of records) {
      for (const rule of record.incomplete) {
        for (const node of rule.nodes) rows.push({ record, rule, node });
      }
    }
    rows.sort(
      (a, b) =>
        IMPACT_ORDER.indexOf(a.node.impact) - IMPACT_ORDER.indexOf(b.node.impact) ||
        a.rule.id.localeCompare(b.rule.id) ||
        a.record.id.localeCompare(b.record.id),
    );
    push(
      "| 规则 id | 影响级别 | 页面 / 状态 | 选择器 | 摘要 / 原因 |",
      "| --- | --- | --- | --- | --- |",
    );
    for (const { record, rule, node } of rows) {
      const summary = [rule.help, node.failureSummary].filter(Boolean).join("：");
      push(
        `| \`${rule.id}\` | ${IMPACT_LABEL[node.impact]} | ${mdEscape(`${record.target} / ${record.viewport} / ${record.state}（${record.sample}）`)} | \`${mdEscape(node.target)}\` | ${mdEscape(summary)} |`,
      );
    }
    push(
      "",
      "> incomplete 是 axe-core 因背景图/渐变/伪元素/复杂布局等原因无法自动判定对比度等属性的条目，需要人工目视或用工具复核；不纳入自动门禁。",
      "",
    );
  }
  push("## 6. 历史违规与修复状态（v1.0 无障碍审计轮）", "");
  if (FIXED_ISSUES.length === 0) {
    push("暂无历史修复记录。", "");
  } else {
    push(
      "首次基线审计（修复前）发现的违规与待复核项及其处理结果如下；当前运行违规统计见 §4 / §5。",
      "",
      "| 规则 id | 影响级别 | 选择器 | 摘要 | 修复状态 | 处理说明 |",
      "| --- | --- | --- | --- | --- | --- |",
    );
    for (const issue of FIXED_ISSUES) {
      push(
        `| \`${issue.rule}\` | ${IMPACT_LABEL[issue.impact]} | \`${mdEscape(issue.selector)}\` | ${mdEscape(issue.summary)} | ${issue.status} | ${mdEscape(issue.resolution)} |`,
      );
    }
    push("");
  }
  push(
    "## 7. 结论与残留限制",
    "",
    `- 自动化结果：${totals.scans} 次扫描，${totals.violationNodes} 条违规（critical ${totals.byImpact.critical} / serious ${totals.byImpact.serious} / moderate ${totals.byImpact.moderate} / minor ${totals.byImpact.minor}），门禁${gatePassed ? "通过" : "未通过"}。`,
    "- 仍需人工完成：VoiceOver（iOS Safari）/ TalkBack（Android Chrome）真机走查，以及 `docs/a11y-walkthrough.md` 第 2–4 节的 13 条屏幕路径与手势/键盘等价检查；人工走查完成前，任何文档都不得宣称「读屏验收通过」。",
    "- 自动化审计只覆盖构建产物在无头 Chromium 中的 DOM/ARIA/样式语义；不验证系统语音（TTS）实际发声、Web Speech 听写权限流程与真实读屏软件的朗读体验。",
    "- 窄屏 390×844 为 Chromium 视口仿真，非真机；真机触摸手势与安全区仍需人工走查。",
    "",
  );
  return lines.join("\n");
}

async function main(): Promise<void> {
  const requested: TargetKind[] = values.all
    ? ["pwa", "offline"]
    : values.offline
      ? ["offline"]
      : ["pwa"];
  const targets = requested.map((kind) => TARGETS[kind]);

  const executablePath = findChromium();
  if (!executablePath) {
    throw new Error(
      "找不到 Chromium/Chrome。请运行 `pnpm exec playwright-core install chromium-headless-shell`，或设置 CHROME_PATH。",
    );
  }

  let browser: Browser | null = null;
  const records: ScanRecord[] = [];
  try {
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    for (const target of targets) {
      records.push(...(await auditTarget(browser, target, values.verbose === true)));
    }
  } finally {
    await browser?.close().catch(() => undefined);
  }

  const totals = computeTotals(records);
  const gatePassed = totals.byImpact.critical === 0 && totals.byImpact.serious === 0;
  let axeVersion = "";
  try {
    const pkg = JSON.parse(
      readFileSync(join(ROOT, "node_modules/axe-core/package.json"), "utf8"),
    ) as { version?: string };
    axeVersion = pkg.version ?? "";
  } catch {
    // 忽略版本读取失败，报告里用页面返回的 testEngine.version
  }
  const report = buildReport(records, targets, new Date(), axeVersion);
  if (values["no-write"] !== true) {
    const outPath = values.out ? resolve(process.cwd(), values.out) : DEFAULT_REPORT;
    writeFileSync(outPath, report, "utf8");
    console.log(`报告已写入 ${outPath}`);
  }
  console.log(
    `无障碍审计${gatePassed ? "通过" : "未通过"}（${targets.map((t) => t.kind).join(" + ")}）：${totals.scans} 次扫描；违规 ${totals.violationNodes} 实例（critical ${totals.byImpact.critical} / serious ${totals.byImpact.serious} / moderate ${totals.byImpact.moderate} / minor ${totals.byImpact.minor}），待人工复核 ${totals.incompleteNodes} 实例。`,
  );
  console.log(
    "口径：自动化审计（axe-core WCAG 2.2 A/AA）不等于 VoiceOver / TalkBack 人工走查；人工清单见 docs/a11y-walkthrough.md（仍待填）。",
  );
  if (!gatePassed) process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  console.error(`无障碍审计失败：${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
