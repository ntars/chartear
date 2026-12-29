/**
 * 演示视频录制（约 2 分钟）：无头 Chromium 跑离线包真实流程，CDP screencast 抓帧 + `say` 合成中文旁白，
 * ffmpeg 合成 mp4 并写同名 .srt 字幕。产物：docs/demo/chartear-demo-1.0.0.mp4 / .srt
 *
 * 口径声明：画面是桌面无头 Chromium 的脚本化操作截帧（不是真机/手机实拍），旁白是 macOS `say` 合成语音，
 * 不含真实读屏软件与真实手指操作；作为初赛 Demo 的视频底稿/占位，真人实拍版仍需人工录制替换。
 *
 * 用法：pnpm video（前置 pnpm package:offline；需要本机 say 与可用的 ffmpeg）
 */
import { createServer, type Server } from "node:http";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type CDPSession, type Page } from "playwright-core";
import { findChromium } from "./lib/chromium";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(ROOT, "apps/web/dist-offline");
const outDir = join(ROOT, "docs/demo");
if (!existsSync(join(distDir, "chartear.html"))) {
  console.error(`找不到 ${distDir}/chartear.html，请先运行 pnpm package:offline`);
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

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

function ff(args: string[], cwd?: string): string {
  const r = spawnSync("ffmpeg", ["-hide_banner", ...args], { encoding: "utf8", env: ffEnv, cwd });
  if (r.status !== 0) throw new Error(`ffmpeg 失败：${(r.stderr ?? "").slice(-500)}`);
  return r.stderr ?? "";
}

function mediaDuration(file: string): number {
  const r = spawnSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file],
    { encoding: "utf8", env: ffEnv },
  );
  const d = Number.parseFloat((r.stdout ?? "").trim());
  if (!Number.isFinite(d)) throw new Error(`ffprobe 读取时长失败：${r.stderr}`);
  return d;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Segment {
  text: string;
  action: (page: Page, badSvg: string) => Promise<void>;
}

const segments: Segment[] = [
  {
    text: "读屏软件遇到一张图表，往往只会念一声：图像。听图 ChartEar，在浏览器里把图表变成可听、可摸、可问、可核验的信息。",
    action: async () => {
      // 落地页
    },
  },
  {
    text: "上传或选择一张图，几何和文字识别全部在本机浏览器完成。首句先给整体：这是一张柱状图，共五根柱，最高是 2023 年 45，最低是 2020 年 20。",
    action: async (page) => {
      await page.getByRole("button", { name: "示例柱状图", exact: true }).click();
      await page.waitForFunction(
        () =>
          (document.querySelector("#overview-panel .summary")?.textContent ?? "").includes(
            "柱状图",
          ),
        undefined,
        { timeout: 30_000 },
      );
      await page.locator("#overview-panel").scrollIntoViewIfNeeded();
      await sleep(800);
    },
  },
  {
    text: "进入探索页，手指滑动或按方向键，音高随数值变化，声像随左右位置变化。停住，读出当前这一点。轻点或按空格钉住，再点一次取消。",
    action: async (page) => {
      await page.getByRole("tab", { name: "探索" }).click();
      await page.waitForSelector("#explore-panel canvas.chart-canvas", { state: "visible" });
      await page.locator("#explore-panel canvas.chart-canvas").focus();
      await page.locator("#explore-panel .transcript").scrollIntoViewIfNeeded();
      for (let i = 0; i < 4; i += 1) {
        await page.keyboard.press("ArrowRight");
        await sleep(1100);
      }
      await page.keyboard.press(" ");
      await sleep(900);
    },
  },
  {
    text: "有疑问就直接问。规则问答按读数计算，并给出引用点。答不了的会直说，不编数字。",
    action: async (page) => {
      await page.getByRole("tab", { name: "提问" }).click();
      await page.locator("#ask-panel .presets .chip").first().click();
      await page.waitForFunction(
        () => (document.querySelector("#ask-panel p.answer")?.textContent ?? "").trim().length > 0,
        undefined,
        { timeout: 10_000 },
      );
      await sleep(600);
      await page.locator("#ask-panel .text-input").fill("2024 年比 2023 年涨了多少");
      await page.locator("#ask-panel button[type=submit]").click();
      await page.waitForFunction(
        () => {
          const text = (document.querySelector("#ask-panel p.answer")?.textContent ?? "").trim();
          return text.length > 8 && text.includes("2024");
        },
        undefined,
        { timeout: 10_000 },
      );
      await page.locator("#ask-panel").scrollIntoViewIfNeeded();
      await sleep(900);
    },
  },
  {
    text: "故意放一张坏图：柱子上印的数字，和按坐标轴量出来的高度不一致。核验层会主动说出冲突、更信哪一路，以及为什么。这是听图和其他图表描述工具最大的不同。",
    action: async (page, badSvg) => {
      await page.locator('input[type="file"]').setInputFiles(badSvg);
      await sleep(6500);
      await page.getByRole("tab", { name: "核验" }).click();
      await page.waitForSelector("#verify-panel", { state: "visible", timeout: 10_000 });
      await page.locator("#verify-panel").scrollIntoViewIfNeeded();
      await sleep(800);
      const text = (await page.textContent("#verify-panel")) ?? "";
      console.log(`    坏图核验面板摘要：${text.replace(/\s+/g, " ").slice(0, 140)}…`);
    },
  },
  {
    text: "八条规则逐条给出通过或注意，每个数值都带来源和置信度。发现冲突时，该点置信度减半，并用日常说法讲清楚采信哪一路、为什么。",
    action: async () => {
      // 停留在核验面板
    },
  },
  {
    text: "纯静态网页，零服务器、零账号、零 API Key，飞行模式也能跑。合成集、降质集与透视压力集的结果全部公开，可一键复现。听图，让每个读数都有据可查。",
    action: async (page) => {
      await page.getByRole("tab", { name: "概览" }).click();
      await sleep(500);
    },
  },
];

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

function srtTime(sec: number): string {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const r = ms % 1000;
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
}

const work = mkdtempSync(join(tmpdir(), "chartear-video-"));
let browser: Browser | null = null;
let exitCode = 0;
try {
  const executablePath = findChromium();
  if (!executablePath) throw new Error("找不到 Chromium/Chrome，请设置 CHROME_PATH");

  // 1. 合成旁白（每段 aiff → wav）
  const clips: string[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const aiff = join(work, `s${i}.aiff`);
    const wav = join(work, `s${i}.wav`);
    const r = spawnSync("say", ["-v", "Tingting", "-r", "190", "-o", aiff, segments[i]!.text], {
      encoding: "utf8",
    });
    if (r.status !== 0) throw new Error(`say 失败：${r.stderr}`);
    ff(["-y", "-i", aiff, "-ar", "44100", "-ac", "2", wav]);
    clips.push(wav);
    console.log(`  · 旁白 ${i + 1}/${segments.length}: ${mediaDuration(wav).toFixed(1)} s`);
  }

  // 2. 录制 screencast
  const port = await listen(server);
  const origin = `http://127.0.0.1:${port}`;
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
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
  // 内容区较窄：整体缩到 0.85，保证 720 高度内能同时看到画布与 transcript
  await page.evaluate(() => {
    document.body.style.zoom = "1.15";
  });

  // 坏图样本：复制示例柱状图，把 2021 的标签 26 改成 63（与几何高度冲突）
  const goodSvg = readFileSync(join(ROOT, "apps/web/public/samples/bar.svg"), "utf8");
  if (!goodSvg.includes(">26<")) throw new Error("bar.svg 标签锚点变化，无法生成坏图样本");
  const badSvg = join(work, "bad-label.svg");
  writeFileSync(badSvg, goodSvg.replace(">26<", ">63<"));

  const client: CDPSession = await context.newCDPSession(page);
  const frames: { t: number; data: string }[] = [];
  client.on("Page.screencastFrame", (event) => {
    frames.push({ t: Date.now(), data: event.data });
    void client.send("Page.screencastFrameAck", { sessionId: event.sessionId }).catch(() => {});
  });
  await client.send("Page.startScreencast", {
    format: "jpeg",
    quality: 80,
    maxWidth: 1280,
    maxHeight: 720,
    everyNthFrame: 1,
  });
  await sleep(300);

  const t0 = Date.now();
  const bounds: number[] = [0];
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const segStart = Date.now();
    console.log(`  ▶ 段 ${i + 1}/${segments.length}`);
    await seg.action(page, badSvg);
    const actMs = Date.now() - segStart;
    const narrMs = mediaDuration(clips[i]!) * 1000;
    const target = Math.max(narrMs + 400, actMs + 700);
    const remain = target - (Date.now() - segStart);
    if (remain > 0) await sleep(remain);
    bounds.push((Date.now() - t0) / 1000);
  }
  await client.send("Page.stopScreencast");
  const totalDur = (Date.now() - t0) / 1000;
  console.log(`  录到 ${frames.length} 帧，总时长 ${totalDur.toFixed(1)} s`);

  // 3. 帧序列 → 无声视频
  const framesDir = join(work, "frames");
  mkdirSync(framesDir, { recursive: true });
  const relTimes = frames
    .map((f) => Math.max(0, (f.t - t0) / 1000))
    .map((t) => Math.min(t, totalDur));
  // 保证时间单调
  for (let i = 1; i < relTimes.length; i += 1) {
    if (relTimes[i]! < relTimes[i - 1]!) relTimes[i] = relTimes[i - 1]!;
  }
  let list = "";
  let lastT = 0;
  for (let i = 0; i < frames.length; i += 1) {
    const file = `f${String(i).padStart(5, "0")}.jpg`;
    writeFileSync(join(framesDir, file), Buffer.from(frames[i]!.data, "base64"));
    const tEnd = i + 1 < frames.length ? relTimes[i + 1]! : totalDur;
    const dur = Math.max(0.04, tEnd - relTimes[i]!);
    list += `file 'frames/${file}'\nduration ${dur.toFixed(3)}\n`;
    lastT = tEnd;
  }
  void lastT;
  writeFileSync(join(work, "list.txt"), list);
  const silent = join(work, "silent.mp4");
  ff(
    [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      "list.txt",
      "-vf",
      "fps=25,format=yuv420p",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "26",
      "-movflags",
      "+faststart",
      silent,
    ],
    work,
  );

  // 4. 旁白按段时间轴补齐并拼接（每段补静音到实际段长）
  const inputs: string[] = [];
  const filters: string[] = [];
  const labels: string[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const segDur = (bounds[i + 1] ?? totalDur) - (bounds[i] ?? 0);
    inputs.push("-i", clips[i]!);
    filters.push(`[${i}:a]apad=whole_dur=${segDur.toFixed(3)}[a${i}]`);
    labels.push(`[a${i}]`);
  }
  const audio = join(work, "audio.m4a");
  ff([
    "-y",
    ...inputs,
    "-filter_complex",
    `${filters.join(";")};${labels.join("")}concat=n=${segments.length}:v=0:a=1[out]`,
    "-map",
    "[out]",
    "-c:a",
    "aac",
    "-b:a",
    "96k",
    audio,
  ]);

  // 5. 合成 mp4 + 字幕
  const mp4 = join(outDir, "chartear-demo-1.0.0.mp4");
  ff([
    "-y",
    "-i",
    silent,
    "-i",
    audio,
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-c:v",
    "copy",
    "-c:a",
    "copy",
    "-shortest",
    "-movflags",
    "+faststart",
    mp4,
  ]);
  let srt = "";
  segments.forEach((seg, i) => {
    srt += `${i + 1}\n${srtTime(bounds[i] ?? 0)} --> ${srtTime(bounds[i + 1] ?? totalDur)}\n${seg.text}\n\n`;
  });
  writeFileSync(join(outDir, "chartear-demo-1.0.0.srt"), srt);
  const vd = mediaDuration(mp4);
  console.log(
    `\n✓ ${mp4}（${vd.toFixed(1)} s，${(statSync(mp4).size / 1024 / 1024).toFixed(1)} MB）+ .srt 字幕`,
  );
  void readdirSync;
} catch (error) {
  exitCode = 1;
  console.error(error instanceof Error ? error.message : error);
} finally {
  if (browser) await browser.close();
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  rmSync(work, { recursive: true, force: true });
}
process.exit(exitCode);
