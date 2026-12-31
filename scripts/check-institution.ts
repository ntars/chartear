/**
 * 机构离线包可复现校验：校验 `apps/web/dist-institution/` 与 zip 的清单/大小/SHA-256/逐字节一致性，
 * 并在无头 Chromium 里从该目录静态托管打开 chartear.html 做离线冒烟。
 *
 * 用法：pnpm check:institution（前置 pnpm package:institution；`--no-smoke` 只做文件与 zip 校验）
 */
import { createServer, type Server } from "node:http";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Route } from "playwright-core";
import { findChromium } from "./lib/chromium";
import {
  ENTRY_FILE,
  MANIFEST_FILE,
  verifyInstitutionPackage,
  type PackageFile,
} from "./lib/institution";
import { readZip } from "./lib/zip";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(ROOT, "apps/web/dist-institution");
const zipPath = join(ROOT, "apps/web/dist-institution.zip");
const noSmoke = process.argv.includes("--no-smoke");

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

function collectFiles(dir: string, base = dir): PackageFile[] {
  const files: PackageFile[] = [];
  const names = readdirSync(dir).sort();
  for (const name of names) {
    const abs = join(dir, name);
    const stat = statSync(abs);
    if (stat.isDirectory()) {
      files.push(...collectFiles(abs, base));
    } else if (stat.isFile()) {
      files.push({
        path: relative(base, abs).split("\\").join("/"),
        data: new Uint8Array(readFileSync(abs)),
      });
    }
  }
  return files;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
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

if (!existsSync(join(distDir, ENTRY_FILE))) {
  console.error(`找不到 ${distDir}/${ENTRY_FILE}，请先运行 pnpm package:institution`);
  process.exit(1);
}
if (!existsSync(zipPath)) {
  console.error(`找不到 ${zipPath}，请先运行 pnpm package:institution`);
  process.exit(1);
}

let exitCode = 0;
try {
  const packageJson = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
    version?: unknown;
  };
  if (typeof packageJson.version !== "string") throw new Error("package.json 缺少 version");

  // ① 目录 / manifest / SHA256SUMS 一致性
  const dirFiles = collectFiles(distDir);
  const verified = verifyInstitutionPackage({
    files: dirFiles,
    packageVersion: packageJson.version,
  });
  if (verified.errors.length > 0 || !verified.manifest) {
    throw new Error(`机构包校验失败：\n- ${verified.errors.join("\n- ")}`);
  }
  const manifest = verified.manifest;
  const totalBytes = dirFiles.reduce((sum, file) => sum + file.data.length, 0);
  console.log(
    `  ✓ manifest.json（版本 ${manifest.version}，构建时间 ${manifest.builtAt}）：` +
      `${manifest.fileCount} 个载荷文件、大小与 SHA-256 全部一致（目录共 ${dirFiles.length} 个文件，${mb(totalBytes)}）`,
  );
  console.log(
    `  ✓ SHA256SUMS：覆盖除自身外全部 ${dirFiles.length - 1} 个文件（含 ${MANIFEST_FILE}）逐项一致`,
  );

  // ② zip 与目录逐字节一致
  const zipBytes = new Uint8Array(readFileSync(zipPath));
  const zipEntries = readZip(zipBytes);
  const dirMap = new Map(dirFiles.map((file) => [file.path, file.data]));
  const zipMap = new Map(zipEntries.map((entry) => [entry.name, entry.data]));
  const zipErrors: string[] = [];
  for (const [name, data] of zipMap) {
    const dirData = dirMap.get(name);
    if (!dirData) zipErrors.push(`zip 多出文件：${name}`);
    else if (!sameBytes(data, dirData)) zipErrors.push(`zip 内容与目录不一致：${name}`);
  }
  for (const path of dirMap.keys()) {
    if (!zipMap.has(path)) zipErrors.push(`zip 缺少文件：${path}`);
  }
  if (zipErrors.length > 0) throw new Error(`zip 校验失败：\n- ${zipErrors.join("\n- ")}`);
  console.log(
    `  ✓ zip（${relative(ROOT, zipPath)}，${mb(zipBytes.length)}）：${zipEntries.length} 项与目录逐字节一致`,
  );

  // ③ 无头 Chromium 从 dist-institution 静态托管打开 chartear.html 冒烟
  if (!noSmoke) {
    if (!existsSync(join(distDir, "ocr/tessdata/chi_sim.traineddata.gz"))) {
      throw new Error("缺少 ocr 资源，无法做页面冒烟");
    }
    const server: Server = createServer((req, res) => {
      try {
        const url = new URL(req.url ?? "/", "http://127.0.0.1");
        const pathname = decodeURIComponent(url.pathname);
        if (pathname === "/") {
          res.writeHead(302, { location: `/${ENTRY_FILE}` });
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
    const listen = (srv: Server): Promise<number> =>
      new Promise((resolveListen, reject) => {
        srv.once("error", reject);
        srv.listen(0, "127.0.0.1", () => {
          const addr = srv.address();
          if (addr && typeof addr === "object") resolveListen(addr.port);
          else reject(new Error("无法获取监听端口"));
        });
      });
    let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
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
      let localOcrRequests = 0;
      page.on("pageerror", (error) => pageErrors.push(error.message));
      page.on("request", (request) => {
        const url = request.url();
        if (url.startsWith(origin) && /\/ocr\//.test(url)) localOcrRequests += 1;
      });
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

      await page.goto(`${origin}/${ENTRY_FILE}`, { waitUntil: "domcontentloaded" });
      await page.locator("#app-title").waitFor({ timeout: 15_000 });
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
      if (!/共\s*\d+\s*根/.test(summary)) throw new Error(`离线包概览异常：${summary}`);
      if (pageErrors.length > 0) throw new Error(`页面异常：${pageErrors.join(" | ")}`);
      if (externalRequests.length > 0) {
        throw new Error(`非预期外网请求：${externalRequests.join(", ")}`);
      }
      console.log(
        `  ✓ 无头 Chromium 从 apps/web/dist-institution 静态托管打开 ${ENTRY_FILE}：` +
          `概览「${summary.slice(0, 46)}…」；页面异常 0，非预期外网请求 0，` +
          `可选 Tier 1 请求 ${tier1Requests}（已拦截，静默回退），本机 OCR 资源请求 ${localOcrRequests}`,
      );
    } finally {
      if (browser) await browser.close();
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    }
  } else {
    console.log("  · 已跳过无头 Chromium 页面冒烟（--no-smoke）");
  }

  console.log("机构离线包校验通过。");
} catch (error) {
  exitCode = 1;
  console.error(error instanceof Error ? error.message : error);
}
process.exit(exitCode);
