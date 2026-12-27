/**
 * 下载 Tier 0 OCR 所需静态资源到 apps/web/public/ocr（不入库，运行 pnpm fetch:ocr）。
 * 依赖：tesseract.js（worker）、tesseract.js-core（simd-lstm 核心）、eng fast 语言包。
 */
import { createWriteStream, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "apps/web/public/ocr");
mkdirSync(join(out, "tessdata"), { recursive: true });

async function download(url, dest) {
  if (existsSync(dest)) {
    console.log("skip", dest.replace(root + "/", ""));
    return;
  }
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`下载失败 ${res.status}: ${url}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
  console.log("ok  ", dest.replace(root + "/", ""));
}

await download(
  "https://tessdata.projectnaptha.com/4.0.0_fast/eng.traineddata.gz",
  join(out, "tessdata/eng.traineddata.gz"),
);
await download(
  "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js",
  join(out, "worker.min.js"),
);
await download(
  "https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0/tesseract-core-simd-lstm.wasm.js",
  join(out, "tesseract-core-simd-lstm.wasm.js"),
);
await download(
  "https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0/tesseract-core-simd-lstm.wasm",
  join(out, "tesseract-core-simd-lstm.wasm"),
);

console.log("OCR 资源就绪:", out);
