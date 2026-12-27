/**
 * 准备 Tier 0 OCR 静态资源到 apps/web/public/ocr（不入库，运行 pnpm fetch:ocr）。
 * 来源：worker 与 wasm 核心直接取自本地 node_modules（tesseract.js / tesseract.js-core，离线可复现），
 * 仅语言包 eng.traineddata.gz 需要联网下载（带备用镜像与 gzip 校验）。
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "apps/web/public/ocr");
const rel = (path) => path.replace(root + "/", "");

mkdirSync(join(out, "tessdata"), { recursive: true });

// 1) worker 与 wasm 核心：从本地依赖复制，构建环境无需访问 CDN
const webRequire = createRequire(join(root, "apps/web/package.json"));
const tessPkg = webRequire.resolve("tesseract.js/package.json");
const coreRequire = createRequire(tessPkg);
const coreDir = dirname(coreRequire.resolve("tesseract.js-core/package.json"));
const tessDir = dirname(tessPkg);

function copyAsset(src, name) {
  const dest = join(out, name);
  if (existsSync(dest) && statSync(dest).size === statSync(src).size) {
    console.log("skip", rel(dest));
    return;
  }
  copyFileSync(src, dest);
  console.log("copy", rel(dest));
}

copyAsset(join(tessDir, "dist/worker.min.js"), "worker.min.js");
copyAsset(join(coreDir, "tesseract-core-simd-lstm.wasm.js"), "tesseract-core-simd-lstm.wasm.js");
copyAsset(join(coreDir, "tesseract-core-simd-lstm.wasm"), "tesseract-core-simd-lstm.wasm");

// 2) 语言包：多镜像回退 + gzip 校验，避免半截文件或错误页被缓存
const tessdataDest = join(out, "tessdata/eng.traineddata.gz");
const MIRRORS = [
  "https://tessdata.projectnaptha.com/4.0.0_fast/eng.traineddata.gz",
  "https://cdn.jsdelivr.net/gh/naptha/tessdata@gh-pages/4.0.0_fast/eng.traineddata.gz",
  "https://raw.githubusercontent.com/naptha/tessdata/gh-pages/4.0.0_fast/eng.traineddata.gz",
];

function isValidLangPack(path) {
  try {
    const buf = readFileSync(path);
    return buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b && gunzipSync(buf).length > 1024;
  } catch {
    return false;
  }
}

if (existsSync(tessdataDest) && isValidLangPack(tessdataDest)) {
  console.log("skip", rel(tessdataDest));
} else {
  let lastError;
  for (const url of MIRRORS) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 2 || buf[0] !== 0x1f || buf[1] !== 0x8b)
        throw new Error("返回内容不是 gzip");
      const size = gunzipSync(buf).length;
      if (size < 1024) throw new Error("解压后过小");
      writeFileSync(tessdataDest, buf);
      console.log("ok  ", rel(tessdataDest), `(${buf.length} B gz / ${size} B raw)`);
      lastError = undefined;
      break;
    } catch (error) {
      lastError = error;
      console.log("fail", url, String(error));
    }
  }
  if (lastError) throw new Error(`语言包下载失败：${String(lastError)}`);
}

console.log("OCR 资源就绪:", rel(out));
