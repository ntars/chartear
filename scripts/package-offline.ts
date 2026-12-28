/**
 * 打离线包：把 `dist-single`（单文件 HTML + ocr/ + samples/）整理成可直接分发的目录与 zip。
 * 前置：`pnpm fetch:ocr && pnpm build:single`（本脚本会检查 dist-single 内容是否齐全）。
 * 输出：`apps/web/dist-offline/` 与 `apps/web/dist-offline.zip`。
 */
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { cp, mkdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildZip, type ZipEntry } from "./lib/zip";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST_SINGLE = join(ROOT, "apps/web/dist-single");
const OUT_DIR = join(ROOT, "apps/web/dist-offline");
const OUT_ZIP = join(ROOT, "apps/web/dist-offline.zip");
const REL_OCR = "apps/web/public/ocr";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!existsSync(join(DIST_SINGLE, "chartear.html"))) {
  fail("找不到 apps/web/dist-single/chartear.html，请先运行 pnpm build:single");
}
if (!existsSync(join(DIST_SINGLE, "ocr/tessdata/chi_sim.traineddata.gz"))) {
  fail(`找不到 ${REL_OCR} 的 OCR 资源，请先运行 pnpm fetch:ocr 再 pnpm build:single`);
}

function readme(): string {
  return `听图 ChartEar 离线包
====================

本目录是完整的离线可用版本：
- chartear.html  单文件页面（HTML/CSS/JS 已内联，约 200 KB）
- ocr/           OCR 资源（Tesseract worker、WASM 核心、eng 与 chi_sim 语言包）
- samples/       三张示例图（柱状图 / 折线图 / 饼图）

使用方法
--------
1. 解压本压缩包（或拷贝整个文件夹）到电脑 / 平板 / U 盘。
2. 用任意静态文件服务打开本目录，例如：
   - 在本目录运行 \`python3 -m http.server 8080\`，然后浏览器访问 http://localhost:8080/chartear.html
   - 或把整个目录放到内网静态服务器 / 任意静态托管（不需要后端、不需要联网）。
3. 首次识别时浏览器会加载 ocr/ 下的 OCR 资源，全部在本机完成，图片与文字不会上传。

为什么不能直接双击打开？
------------------------
浏览器对 file:// 页面限制 Worker 与跨文件 fetch，直接双击只能降级为几何（无数值/文字）。
通过本机或内网 HTTP 打开即可使用完整功能。全流程不需要外网与账号。

许可
----
本项目代码 MIT；第三方组件与语言包许可见仓库 THIRD-PARTY.md。
`;
}

async function collectEntries(dir: string, base = dir): Promise<ZipEntry[]> {
  const entries: ZipEntry[] = [];
  const names = readdirSync(dir).sort();
  for (const name of names) {
    const abs = join(dir, name);
    const stat = statSync(abs);
    if (stat.isDirectory()) {
      entries.push(...(await collectEntries(abs, base)));
    } else {
      entries.push({
        name: relative(base, abs).split("\\").join("/"),
        data: new Uint8Array(readFileSync(abs)),
      });
    }
  }
  return entries;
}

rmSync(OUT_DIR, { recursive: true, force: true });
rmSync(OUT_ZIP, { force: true });
await mkdir(OUT_DIR, { recursive: true });
await cp(join(DIST_SINGLE, "chartear.html"), join(OUT_DIR, "chartear.html"));
await cp(join(DIST_SINGLE, "ocr"), join(OUT_DIR, "ocr"), { recursive: true });
if (existsSync(join(DIST_SINGLE, "samples"))) {
  await cp(join(DIST_SINGLE, "samples"), join(OUT_DIR, "samples"), { recursive: true });
}
await writeFile(join(OUT_DIR, "README.txt"), readme(), "utf-8");

const entries = await collectEntries(OUT_DIR);
const zip = buildZip(entries);
await writeFile(OUT_ZIP, zip);

const dirBytes = entries.reduce((sum, entry) => sum + entry.data.length, 0);
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
console.log(
  `离线包已生成：${relative(ROOT, OUT_DIR)}（${entries.length} 个文件，${mb(dirBytes)}）\n` +
    `压缩包：${relative(ROOT, OUT_ZIP)}（${mb(zip.length)}）`,
);
