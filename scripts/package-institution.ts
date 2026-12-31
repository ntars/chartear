/**
 * 机构分发打包：在离线包（`apps/web/dist-offline/`）基础上生成可核验的机构分发目录与 zip。
 *
 * 产物：
 * - `apps/web/dist-institution/`：`chartear.html`、`ocr/`、`samples/`、`README.txt`（机构版）、
 *   `manifest.json`（版本/构建时间/文件清单+大小+SHA-256/内核与模型说明）、`SHA256SUMS`。
 * - `apps/web/dist-institution.zip`：与目录内容逐字节一致的存储型 zip。
 *
 * 前置：`pnpm package:offline`（`pnpm package:institution` 会先自动执行）。
 * 本脚本只在开发/发布时运行，不引入任何运行时依赖或服务器。
 */
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ENTRY_FILE,
  MANIFEST_FILE,
  README_FILE,
  SHA256SUMS_FILE,
  buildInstitutionReadme,
  buildManifest,
  buildSha256Sums,
  digestFile,
  sha256Hex,
  verifyInstitutionPackage,
  type InstitutionKernelInfo,
  type InstitutionModelsInfo,
  type PackageFile,
} from "./lib/institution";
import { buildZip, type ZipEntry } from "./lib/zip";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST_OFFLINE = join(ROOT, "apps/web/dist-offline");
const OUT_DIR = join(ROOT, "apps/web/dist-institution");
const OUT_ZIP = join(ROOT, "apps/web/dist-institution.zip");
const encoder = new TextEncoder();

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function readVersion(): string {
  const raw = readFileSync(join(ROOT, "package.json"), "utf8");
  const parsed = JSON.parse(raw) as { version?: unknown };
  if (typeof parsed.version !== "string" || parsed.version.trim().length === 0) {
    fail("package.json 缺少有效的 version 字段");
  }
  return parsed.version.trim();
}

function resolveBuiltAt(): string {
  const epoch = process.env.SOURCE_DATE_EPOCH;
  if (epoch !== undefined && epoch.trim() !== "") {
    const seconds = Number(epoch);
    if (!Number.isFinite(seconds)) fail(`SOURCE_DATE_EPOCH 不是有效数字：${epoch}`);
    return new Date(seconds * 1000).toISOString();
  }
  return new Date().toISOString();
}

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

if (!existsSync(join(DIST_OFFLINE, ENTRY_FILE))) {
  fail(`找不到 ${relative(ROOT, DIST_OFFLINE)}/${ENTRY_FILE}，请先运行 pnpm package:offline`);
}
if (!existsSync(join(DIST_OFFLINE, "ocr/tessdata/chi_sim.traineddata.gz"))) {
  fail(
    `找不到 ${relative(ROOT, DIST_OFFLINE)}/ocr 资源，请先运行 pnpm fetch:ocr 再 pnpm package:institution`,
  );
}

const version = readVersion();
const builtAt = resolveBuiltAt();

// 读入离线包文件本体；README.txt 由机构版说明替换，保留其他全部文件（含 ocr/tessdata/.chi_sim-model）。
const sourceFiles = collectFiles(DIST_OFFLINE).filter((file) => file.path !== README_FILE);
for (const reserved of [MANIFEST_FILE, SHA256SUMS_FILE]) {
  if (sourceFiles.some((file) => file.path === reserved)) {
    fail(`离线包中不应包含 ${reserved}，请清理后重试`);
  }
}

const chiStampPath = join(DIST_OFFLINE, "ocr/tessdata/.chi_sim-model");
const chiSimModel =
  (existsSync(chiStampPath) ? readFileSync(chiStampPath, "utf8").trim() : "") || "4.0.0_fast";

const ocrFiles = sourceFiles
  .filter((file) => file.path.startsWith("ocr/"))
  .map((file) => file.path)
  .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

const kernel: InstitutionKernelInfo = {
  chartIrSchema: "0.1",
  runtime: "静态单文件页面（HTML/CSS/JS 内联）+ ocr/ 静态资源；零后端、零账号、零 API Key",
  tier0:
    "Canvas 几何提取 + Tesseract.js 7.0.0 OCR + Chart-IR 融合 + 规则核验 + 中文模板播报 + 探索 + 规则问答",
  tier1: "可选 WebGPU VLM 增强（不随包分发；无 WebGPU/断网/失败/超时静默回退 Tier 0）",
};

const models: InstitutionModelsInfo = {
  tier0Ocr: {
    engine: "Tesseract.js 7.0.0（tesseract.js-core WASM）",
    bundled: true,
    languageModels: { eng: "4.0.0_fast", chi_sim: chiSimModel },
    files: ocrFiles,
    note: "OCR 资源随包提供在 ocr/，首次识别时由本机浏览器加载，图片与文字不上传。",
  },
  tier1Vlm: {
    bundled: false,
    optional: true,
    model: "SmolVLM-500M-Instruct（q4，WebGPU）",
    defaultHost:
      "https://hf-mirror.com/（推理库 @huggingface/transformers@3.8.1 从 cdn.jsdelivr.net 动态加载）",
    fallback: "无 WebGPU / 断网 / 加载失败 / 20 秒推理超时均静默回退 Tier 0",
    note: "不随包分发，仅作补缺参考（vlm_only，置信度上限 0.6，不接入核验自检）；开发机 13 样本对照 Tier 0 数值命中 63/70 vs Tier 1 原始读数 4/70、补缺净增益 +0。",
  },
};

const privacy = [
  "图片不出设备：识别、核验与语音全部在浏览器内完成，不上传图片、不保存、不用于训练。",
  "零后端、零账号、零 API Key：无需注册与服务器；不含统计/追踪脚本。",
  "历史记录仅存本机 IndexedDB（上限 20 条），可在设置中一键清空。",
  "可选 Tier 1 仅从外部 CDN/模型镜像下载推理库与模型权重到浏览器缓存，推理在本机进行，不随本包分发。",
];

const usage = [
  "解压 zip 或拷贝整个目录到 U 盘/内网共享目录。",
  "通过本机/内网静态 HTTP 服务打开 chartear.html（如 python3 -m http.server 8080）；不要依赖 file:// 双击获得完整 OCR 功能。",
  "浏览器需支持 Web Worker、WebAssembly 与 ES2022；Tier 0 不要求 GPU。",
  "断网自检：打开 chartear.html → 关闭教程 → 点示例柱状图 → 看概览 → 试探索/提问/核验；除本机/内网外不应有必需请求。",
];

const limits = [
  "直接 file:// 双击打开时浏览器限制 Worker 与跨文件 fetch，OCR 与部分功能降级（仅几何路径，读不到数字/文字）；完整功能需通过本机或内网 HTTP 静态服务。",
  "Tier 1 可选 VLM 不随包；无 WebGPU/断网/失败/20 秒超时会静默回退 Tier 0；其输出仅作补缺参考、不接入核验自检。",
  "自动化检查（无头 Chromium 冒烟、axe-core 审计、虚拟读屏器）不等于人工 VoiceOver/TalkBack 走查，也不等于三设备真机验证。",
  "真实手机翻拍/相机样本、三设备真机、中端 Android 性能尚未验证；双轴、堆叠柱、复杂手绘/低清/强透视等场景可能标注不确定或低置信度。",
  `当前随包 OCR 语言包为 eng 4.0.0_fast + chi_sim ${chiSimModel}；可按 CHARTEAR_CHI_SIM_MODEL=best pnpm fetch:ocr 重新打包切换高精度包（体积更大）。`,
];

const readmeData = encoder.encode(buildInstitutionReadme({ version, builtAt, chiSimModel }));
const payloadFiles: PackageFile[] = [...sourceFiles, { path: README_FILE, data: readmeData }];

const manifest = buildManifest({
  version,
  builtAt,
  files: payloadFiles,
  kernel,
  models,
  privacy,
  usage,
  limits,
});
const manifestBytes = encoder.encode(`${JSON.stringify(manifest, null, 2)}\n`);
const manifestDigest = digestFile(MANIFEST_FILE, manifestBytes);
const sumsText = buildSha256Sums([...manifest.files, manifestDigest]);
const sumsBytes = encoder.encode(sumsText);

const allFiles: PackageFile[] = [
  ...payloadFiles,
  { path: MANIFEST_FILE, data: manifestBytes },
  { path: SHA256SUMS_FILE, data: sumsBytes },
];
const sortedFiles = [...allFiles].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

const selfCheck = verifyInstitutionPackage({ files: allFiles, packageVersion: version });
if (selfCheck.errors.length > 0) {
  fail(`机构包自校验失败：\n- ${selfCheck.errors.join("\n- ")}`);
}

rmSync(OUT_DIR, { recursive: true, force: true });
rmSync(OUT_ZIP, { force: true });
await mkdir(OUT_DIR, { recursive: true });
for (const file of sortedFiles) {
  const target = join(OUT_DIR, file.path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, file.data);
}

const zipEntries: ZipEntry[] = sortedFiles.map((file) => ({ name: file.path, data: file.data }));
const zipBytes = buildZip(zipEntries);
await writeFile(OUT_ZIP, zipBytes);

const dirBytes = sortedFiles.reduce((sum, file) => sum + file.data.length, 0);
const payloadBytes = payloadFiles.reduce((sum, file) => sum + file.data.length, 0);
console.log(
  `机构离线包已生成：${relative(ROOT, OUT_DIR)}（${sortedFiles.length} 个文件，${mb(dirBytes)}）\n` +
    `  版本 ${version}，构建时间 ${builtAt}；载荷 ${payloadFiles.length} 个文件 ${mb(payloadBytes)}\n` +
    `  清单：${MANIFEST_FILE}（${manifest.fileCount} 项文件清单+大小+SHA-256）；` +
    `${SHA256SUMS_FILE}（${sortedFiles.length - 1} 条，含 ${MANIFEST_FILE}，不含自身）\n` +
    `压缩包：${relative(ROOT, OUT_ZIP)}（${mb(zipBytes.length)}，SHA-256 ${sha256Hex(zipBytes)}）`,
);
