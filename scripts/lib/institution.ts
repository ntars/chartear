/**
 * 机构离线包清单、SHA-256 校验和与校验逻辑（纯函数，供打包/校验脚本与单测复用）。
 *
 * 约定：
 * - manifest.json 的 `files` 列出除 `manifest.json` 与 `SHA256SUMS` 之外的全部载荷文件（路径/大小/SHA-256）。
 * - `SHA256SUMS` 以 `<sha256><两个空格><相对路径>` 每行一项，覆盖除自身外的全部文件（含 manifest.json）。
 * - 所有路径使用 `/` 分隔、相对包根目录，不允许绝对路径或 `..`。
 */
import { createHash } from "node:crypto";

export const INSTITUTION_MANIFEST_SCHEMA = "chartear.institution.manifest/v1";
export const MANIFEST_FILE = "manifest.json";
export const SHA256SUMS_FILE = "SHA256SUMS";
export const README_FILE = "README.txt";
export const ENTRY_FILE = "chartear.html";
export const OCR_REQUIRED_FILES = [
  "ocr/worker.min.js",
  "ocr/tessdata/eng.traineddata.gz",
  "ocr/tessdata/chi_sim.traineddata.gz",
] as const;

export interface PackageFile {
  path: string;
  data: Uint8Array;
}

export interface FileDigest {
  path: string;
  size: number;
  sha256: string;
}

export interface InstitutionChecksums {
  algorithm: "sha256";
  file: typeof SHA256SUMS_FILE;
  format: string;
  covers: string;
}

export interface InstitutionKernelInfo {
  chartIrSchema: string;
  runtime: string;
  tier0: string;
  tier1: string;
}

export interface InstitutionModelsInfo {
  tier0Ocr: {
    engine: string;
    bundled: true;
    languageModels: Record<string, string>;
    files: string[];
    note: string;
  };
  tier1Vlm: {
    bundled: false;
    optional: true;
    model: string;
    defaultHost: string;
    fallback: string;
    note: string;
  };
}

export interface InstitutionManifest {
  schema: typeof INSTITUTION_MANIFEST_SCHEMA;
  product: string;
  package: string;
  version: string;
  builtAt: string;
  entry: string;
  fileCount: number;
  totalBytes: number;
  checksums: InstitutionChecksums;
  files: FileDigest[];
  kernel: InstitutionKernelInfo;
  models: InstitutionModelsInfo;
  privacy: string[];
  usage: string[];
  limits: string[];
}

export interface ChecksumLine {
  path: string;
  sha256: string;
}

const decoder = new TextDecoder();

export function sha256Hex(data: Uint8Array | string): string {
  return createHash("sha256")
    .update(typeof data === "string" ? data : Buffer.from(data))
    .digest("hex");
}

export function digestFile(path: string, data: Uint8Array): FileDigest {
  return { path, size: data.length, sha256: sha256Hex(data) };
}

export function isSafeRelativePath(path: string): boolean {
  if (!path || path.startsWith("/") || path.includes("\\") || path.includes("\0")) return false;
  if (/^[A-Za-z]:/.test(path)) return false;
  return path.split("/").every((part) => part.length > 0 && part !== "." && part !== "..");
}

export function sortPaths(paths: readonly string[]): string[] {
  return [...paths].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function hashFiles(files: readonly PackageFile[]): FileDigest[] {
  return files
    .map((file) => digestFile(file.path, file.data))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

export interface BuildManifestOptions {
  version: string;
  builtAt: string;
  files: readonly PackageFile[];
  kernel: InstitutionKernelInfo;
  models: InstitutionModelsInfo;
  privacy: readonly string[];
  usage: readonly string[];
  limits: readonly string[];
}

export function buildManifest(options: BuildManifestOptions): InstitutionManifest {
  if (!options.version.trim()) throw new Error("manifest 版本号不能为空");
  if (Number.isNaN(Date.parse(options.builtAt))) {
    throw new Error(`manifest builtAt 不是有效时间：${options.builtAt}`);
  }
  const seen = new Set<string>();
  for (const file of options.files) {
    if (!isSafeRelativePath(file.path)) throw new Error(`非法路径：${file.path}`);
    if (file.path === MANIFEST_FILE || file.path === SHA256SUMS_FILE) {
      throw new Error(`载荷文件不能包含保留名：${file.path}`);
    }
    if (seen.has(file.path)) throw new Error(`载荷文件重复：${file.path}`);
    seen.add(file.path);
  }
  const files = hashFiles(options.files);
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  return {
    schema: INSTITUTION_MANIFEST_SCHEMA,
    product: "听图 ChartEar",
    package: "institution-offline",
    version: options.version,
    builtAt: options.builtAt,
    entry: ENTRY_FILE,
    fileCount: files.length,
    totalBytes,
    checksums: {
      algorithm: "sha256",
      file: SHA256SUMS_FILE,
      format: "<sha256><两个空格><相对路径>，每行一项，按路径排序，UTF-8 换行",
      covers: "除 SHA256SUMS 自身外的全部文件（含 manifest.json）",
    },
    files,
    kernel: options.kernel,
    models: options.models,
    privacy: [...options.privacy],
    usage: [...options.usage],
    limits: [...options.limits],
  };
}

export function buildSha256Sums(files: readonly FileDigest[]): string {
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return `${sorted.map((file) => `${file.sha256}  ${file.path}`).join("\n")}\n`;
}

export function parseSha256Sums(text: string): { entries: ChecksumLine[]; errors: string[] } {
  const entries: ChecksumLine[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (line === "") {
      if (index !== lines.length - 1) errors.push(`SHA256SUMS 第 ${index + 1} 行为空行`);
      continue;
    }
    const match = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (!match) {
      errors.push(`SHA256SUMS 第 ${index + 1} 行格式无效（应为 <sha256><两个空格><路径>）`);
      continue;
    }
    const sha256 = match[1]!;
    const path = match[2]!;
    if (!isSafeRelativePath(path)) {
      errors.push(`SHA256SUMS 第 ${index + 1} 行路径非法：${path}`);
      continue;
    }
    if (path === SHA256SUMS_FILE) {
      errors.push("SHA256SUMS 不应列出自身");
      continue;
    }
    if (seen.has(path)) {
      errors.push(`SHA256SUMS 路径重复：${path}`);
      continue;
    }
    seen.add(path);
    entries.push({ path, sha256 });
  }
  if (entries.length === 0 && errors.length === 0) errors.push("SHA256SUMS 为空");
  return { entries, errors };
}

export function verifySha256Sums(text: string, files: readonly PackageFile[]): string[] {
  const { entries, errors } = parseSha256Sums(text);
  if (errors.length > 0) return errors;
  const expected = new Map<string, string>();
  for (const file of files) {
    if (file.path === SHA256SUMS_FILE) continue;
    if (!isSafeRelativePath(file.path)) {
      errors.push(`待校验文件路径非法：${file.path}`);
      continue;
    }
    expected.set(file.path, sha256Hex(file.data));
  }
  const actualPaths = new Set(entries.map((entry) => entry.path));
  for (const entry of entries) {
    const expectedHash = expected.get(entry.path);
    if (expectedHash === undefined) {
      errors.push(`SHA256SUMS 列出了不存在的文件：${entry.path}`);
    } else if (expectedHash !== entry.sha256) {
      errors.push(`SHA256SUMS 哈希不一致：${entry.path}`);
    }
  }
  for (const path of expected.keys()) {
    if (!actualPaths.has(path)) errors.push(`SHA256SUMS 缺少文件：${path}`);
  }
  return errors;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function checkStringFields(
  value: Record<string, unknown>,
  fields: readonly string[],
  prefix: string,
  errors: string[],
): void {
  for (const field of fields) {
    if (!isNonEmptyString(value[field])) errors.push(`${prefix}.${field} 应为非空字符串`);
  }
}

export function parseManifest(text: string): {
  manifest: InstitutionManifest | null;
  errors: string[];
} {
  const errors: string[] = [];
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { manifest: null, errors: [`manifest.json 不是有效 JSON：${String(error)}`] };
  }
  if (!isRecord(raw)) return { manifest: null, errors: ["manifest.json 顶层应为对象"] };

  if (raw.schema !== INSTITUTION_MANIFEST_SCHEMA) {
    errors.push(`manifest.schema 应为 ${INSTITUTION_MANIFEST_SCHEMA}`);
  }
  checkStringFields(raw, ["product", "package", "version", "builtAt", "entry"], "manifest", errors);
  if (typeof raw.builtAt === "string" && Number.isNaN(Date.parse(raw.builtAt))) {
    errors.push("manifest.builtAt 不是有效时间");
  }
  if (raw.entry !== ENTRY_FILE) errors.push(`manifest.entry 应为 ${ENTRY_FILE}`);
  if (!Number.isInteger(raw.fileCount) || (raw.fileCount as number) < 0) {
    errors.push("manifest.fileCount 应为非负整数");
  }
  if (!Number.isInteger(raw.totalBytes) || (raw.totalBytes as number) < 0) {
    errors.push("manifest.totalBytes 应为非负整数");
  }

  const checksums = raw.checksums;
  if (!isRecord(checksums)) {
    errors.push("manifest.checksums 应为对象");
  } else {
    if (checksums.algorithm !== "sha256") errors.push("manifest.checksums.algorithm 应为 sha256");
    if (checksums.file !== SHA256SUMS_FILE) {
      errors.push(`manifest.checksums.file 应为 ${SHA256SUMS_FILE}`);
    }
    checkStringFields(checksums, ["format", "covers"], "manifest.checksums", errors);
  }

  const filesValue = raw.files;
  const parsedFiles: FileDigest[] = [];
  if (!Array.isArray(filesValue)) {
    errors.push("manifest.files 应为数组");
  } else {
    const seen = new Set<string>();
    for (let index = 0; index < filesValue.length; index += 1) {
      const item = filesValue[index];
      if (!isRecord(item)) {
        errors.push(`manifest.files[${index}] 应为对象`);
        continue;
      }
      const path = item.path;
      const size = item.size;
      const sha256 = item.sha256;
      if (!isNonEmptyString(path)) {
        errors.push(`manifest.files[${index}].path 应为非空字符串`);
        continue;
      }
      if (!isSafeRelativePath(path)) {
        errors.push(`manifest.files[${index}].path 路径非法：${path}`);
        continue;
      }
      if (path === MANIFEST_FILE || path === SHA256SUMS_FILE) {
        errors.push(`manifest.files 不应列出保留文件：${path}`);
      }
      if (seen.has(path)) errors.push(`manifest.files 路径重复：${path}`);
      seen.add(path);
      if (!Number.isInteger(size) || (size as number) < 0) {
        errors.push(`manifest.files[${index}].size 应为非负整数`);
        continue;
      }
      if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256)) {
        errors.push(`manifest.files[${index}].sha256 应为 64 位小写十六进制`);
        continue;
      }
      parsedFiles.push({ path, size: size as number, sha256 });
    }
  }

  if (Array.isArray(filesValue) && parsedFiles.length === filesValue.length) {
    if (raw.fileCount !== parsedFiles.length) errors.push("manifest.fileCount 与 files 数量不一致");
    const total = parsedFiles.reduce((sum, file) => sum + file.size, 0);
    if (raw.totalBytes !== total) errors.push("manifest.totalBytes 与 files 大小求和不一致");
  }

  const kernel = raw.kernel;
  if (!isRecord(kernel)) {
    errors.push("manifest.kernel 应为对象");
  } else {
    checkStringFields(
      kernel,
      ["chartIrSchema", "runtime", "tier0", "tier1"],
      "manifest.kernel",
      errors,
    );
  }

  const models = raw.models;
  if (!isRecord(models)) {
    errors.push("manifest.models 应为对象");
  } else {
    const ocr = models.tier0Ocr;
    if (!isRecord(ocr)) {
      errors.push("manifest.models.tier0Ocr 应为对象");
    } else {
      checkStringFields(ocr, ["engine", "note"], "manifest.models.tier0Ocr", errors);
      if (ocr.bundled !== true) errors.push("manifest.models.tier0Ocr.bundled 应为 true");
      if (!isStringArray(ocr.files)) {
        errors.push("manifest.models.tier0Ocr.files 应为字符串数组");
      } else if (ocr.files.length === 0) {
        errors.push("manifest.models.tier0Ocr.files 不能为空");
      }
      if (
        !isRecord(ocr.languageModels) ||
        !Object.values(ocr.languageModels).every((item) => isNonEmptyString(item))
      ) {
        errors.push("manifest.models.tier0Ocr.languageModels 应为非空字符串映射");
      }
    }
    const vlm = models.tier1Vlm;
    if (!isRecord(vlm)) {
      errors.push("manifest.models.tier1Vlm 应为对象");
    } else {
      checkStringFields(
        vlm,
        ["model", "defaultHost", "fallback", "note"],
        "manifest.models.tier1Vlm",
        errors,
      );
      if (vlm.bundled !== false) errors.push("manifest.models.tier1Vlm.bundled 应为 false");
      if (vlm.optional !== true) errors.push("manifest.models.tier1Vlm.optional 应为 true");
    }
  }

  for (const field of ["privacy", "usage", "limits"] as const) {
    if (!isStringArray(raw[field])) {
      errors.push(`manifest.${field} 应为字符串数组`);
    } else if (raw[field].length === 0) {
      errors.push(`manifest.${field} 不能为空`);
    }
  }

  if (errors.length > 0) return { manifest: null, errors };
  return { manifest: raw as unknown as InstitutionManifest, errors };
}

export interface VerifyPackageOptions {
  files: readonly PackageFile[];
  packageVersion: string;
}

export interface VerifyPackageResult {
  errors: string[];
  manifest: InstitutionManifest | null;
}

export function verifyInstitutionPackage(options: VerifyPackageOptions): VerifyPackageResult {
  const errors: string[] = [];
  const byPath = new Map<string, Uint8Array>();
  for (const file of options.files) {
    if (!isSafeRelativePath(file.path)) {
      errors.push(`包内存在非法路径：${file.path}`);
      continue;
    }
    if (byPath.has(file.path)) {
      errors.push(`包内文件路径重复：${file.path}`);
      continue;
    }
    byPath.set(file.path, file.data);
  }

  const manifestData = byPath.get(MANIFEST_FILE);
  const sumsData = byPath.get(SHA256SUMS_FILE);
  if (!manifestData) errors.push(`缺少 ${MANIFEST_FILE}`);
  if (!sumsData) errors.push(`缺少 ${SHA256SUMS_FILE}`);
  if (!manifestData || !sumsData) return { errors, manifest: null };

  const parsed = parseManifest(decoder.decode(manifestData));
  if (parsed.errors.length > 0 || !parsed.manifest) {
    errors.push(...parsed.errors);
    return { errors, manifest: null };
  }
  const manifest = parsed.manifest;
  if (manifest.version !== options.packageVersion) {
    errors.push(
      `manifest.version（${manifest.version}）与 package.json 版本（${options.packageVersion}）不一致`,
    );
  }

  const actualPayload = new Map<string, Uint8Array>();
  for (const [path, data] of byPath) {
    if (path === MANIFEST_FILE || path === SHA256SUMS_FILE) continue;
    actualPayload.set(path, data);
  }
  const manifestPaths = new Set(manifest.files.map((file) => file.path));
  for (const entry of manifest.files) {
    const data = actualPayload.get(entry.path);
    if (!data) {
      errors.push(`manifest 列出的文件缺失：${entry.path}`);
      continue;
    }
    if (data.length !== entry.size) {
      errors.push(`文件大小不一致：${entry.path}（清单 ${entry.size}，实际 ${data.length}）`);
    }
    const actualHash = sha256Hex(data);
    if (actualHash !== entry.sha256) errors.push(`文件 SHA-256 不一致：${entry.path}`);
  }
  for (const path of actualPayload.keys()) {
    if (!manifestPaths.has(path)) errors.push(`manifest 未列出文件：${path}`);
  }

  for (const required of [ENTRY_FILE, README_FILE, ...OCR_REQUIRED_FILES]) {
    if (!actualPayload.has(required)) errors.push(`缺少必需文件：${required}`);
  }

  errors.push(...verifySha256Sums(decoder.decode(sumsData), options.files));
  return { errors, manifest };
}

export interface ReadmeOptions {
  version: string;
  builtAt: string;
  chiSimModel: string;
}

export function buildInstitutionReadme(options: ReadmeOptions): string {
  return `听图 ChartEar 机构离线包（版本 ${options.version}）
============================================================

构建时间（UTC）：${options.builtAt}
本目录可直接拷贝到 U 盘或内网共享目录；完整文件清单、大小与 SHA-256 见 manifest.json 与 SHA256SUMS。

一、怎么用（机构管理员）
------------------------
1. 解压 dist-institution.zip（或拷贝整个 dist-institution 目录）到 U 盘 / 内网共享目录 / 单机文件夹。
2. 重要：不要直接双击 chartear.html 期望获得完整功能。浏览器对 file:// 页面限制 Worker 与跨文件 fetch，
   直接双击只能降级走几何路径（读不到数字/文字）。完整功能请通过本机或内网静态 HTTP 服务打开本目录：
   - 在本目录运行：python3 -m http.server 8080（Windows 可试 py -m http.server 8080）
   - 浏览器访问：http://localhost:8080/chartear.html
   - 或把整个目录放到机构内网静态文件服务器（如 Nginx / IIS / 共享目录的 HTTP 服务），
     用浏览器打开对应的 .../chartear.html。
   不需要后端、不需要联网、不需要账号、不需要 API Key。
3. 保持目录结构不变：chartear.html 与 ocr/、samples/ 必须在同一目录层级；不要单独拷走 chartear.html
   （单文件不含 OCR 资源，识别会缺少文字/数字）。
4. 浏览器要求：支持 Web Worker、WebAssembly 与 ES2022 的现代浏览器（近几年的 Chrome / Edge / Firefox /
   Safari）。Tier 0 不要求 GPU/NPU；Tier 1 增强另需 WebGPU，不支持时自动走 Tier 0。
   本包只在桌面无头 Chromium 做过自动化冒烟，未完成三设备/真机兼容矩阵验证。

二、断网自检步骤（建议管理员分发前逐项做一遍）
----------------------------------------------
1. 断开外网（飞行模式/拔网线），或只用能访问本机/内网的网络环境。
2. 用上面的本机/内网 HTTP 地址打开 chartear.html，确认页面能正常出现且不依赖外网。
3. 首次打开可关闭 30 秒教程（点「知道了」），点击「示例柱状图」，确认概览出现（如「柱状图，共 5 根」）。
4. 依次试「探索」「提问」「核验」页签；可再上传一张本地图表图片验证 OCR 读数与核验提示。
5. 打开浏览器开发者工具 Network：除本机/内网地址外不应有必需请求。可选 Tier 1 可能尝试访问 CDN/模型镜像，
   断网或失败时应静默回退 Tier 0，不影响概览、探索、规则问答与核验。
6. 核对文件完整性：见下方「如何校验 SHA-256」，或运行发布方提供的校验命令。

三、隐私承诺
------------
- 图片不出设备：识别、核验与语音全部在浏览器内完成；图片不上传、不保存、不用于训练。
- 无账号、无服务器、无 API Key、无统计/追踪脚本。
- 历史记录仅存在本机 IndexedDB（上限 20 条），可在设置中一键清空。
- 可选 Tier 1 增强不随本包分发；它只会从外部 CDN/模型镜像下载推理库与模型权重到浏览器缓存，
  推理在本机进行，不会把图片发送到这些主机。

四、Tier 0 与 Tier 1（如实说明）
--------------------------------
- Tier 0（随包保底，断网可用）：Canvas 几何提取 + Tesseract.js 7.0.0 OCR（本包 ocr/ 内含 worker、
  WASM 核心、eng 与 chi_sim 语言包，当前 chi_sim 模型 ${options.chiSimModel}）+ Chart-IR 0.1 融合 +
  规则核验 + 中文模板播报 + 探索 + 规则问答。不依赖 GPU 与网络。
- Tier 1（可选增强，不随包）：仅当设备支持 WebGPU 且未开启「仅基础模式」时，页面会在后台懒加载外部
  @huggingface/transformers@3.8.1 与 SmolVLM-500M-Instruct（q4）模型；只补标题/轴名/缺失点
  （vlm_only，置信度上限 0.6，不接入核验自检）。无 WebGPU、断网、请求失败或 20 秒推理超时都会
  「静默回退 Tier 0」，不影响 Tier 0 出结果；核验与确定性只基于几何/OCR/规则。
- Tier 1 目前仅在单台开发机 13 样本上做过对照（Tier 0 数值命中 63/70 vs Tier 1 原始读数 4/70，
  补缺净增益 +0），仍只作补缺参考，不作为可靠主判据。

五、已知限制与回退说明
----------------------
- 直接 file:// 双击打开会因浏览器限制无法加载 OCR Worker/语言包，只能降级走几何路径（无数值/文字）；
  请用本机或内网 HTTP 静态服务。这是浏览器安全限制，不是账号或联网限制。
- 仅覆盖已实现并验证的柱状图、折线图、饼图等；不宣称对所有图表类型都准确。双轴、堆叠柱、复杂手绘、
  低清、强透视或真实手机翻拍等场景可能被核验标注为不确定/低置信度，请以页面核验提示为准。
- 真实手机翻拍/相机样本、三设备真机、中端 Android 真机性能尚未验证；自动化检查（无头 Chromium 冒烟、
  axe-core 审计、虚拟读屏器）不等于人工 VoiceOver / TalkBack 全流程走查，也不等于真机验收。
- Tier 1 未在多种机型验证，结果可能答非所问或漏读；回退方式：保持断网或开启「仅基础模式」即完全走 Tier 0。
- 若文件校验失败或页面打不开：重新从原始 zip 解压并核对 SHA256SUMS；仍失败时回退到上一版离线包，
  并记录浏览器版本、地址与报错信息反馈给发布方。
- 清理浏览器站点数据会删除本机历史记录与 Tier 1 模型缓存，不影响本包文件本体。

六、如何校验 SHA-256
--------------------
- macOS / Linux（在包目录内执行）：
    shasum -a 256 -c SHA256SUMS      # Linux 也可用 sha256sum -c SHA256SUMS
- Windows PowerShell（在包目录内执行）：
    Get-Content SHA256SUMS | ForEach-Object {
      $h, $p = $_ -split '  ', 2
      $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $p).Hash.ToLower()
      if ($actual -ne $h) { Write-Error "校验失败: $p" } else { "OK  $p" }
    }
- 校验整个 zip（发布渠道给出的整包哈希应与此一致）：
    shasum -a 256 dist-institution.zip    # Linux: sha256sum dist-institution.zip
- 说明：SHA256SUMS 覆盖除自身外的全部文件（含 manifest.json）；manifest.json 的 files 列表覆盖除
  manifest.json 与 SHA256SUMS 之外的载荷文件（chartear.html、README.txt、ocr/、samples/）。

七、许可与来源
--------------
本项目代码 MIT；第三方组件与语言包许可见仓库 THIRD-PARTY.md 与原名录。本说明不宣称未验证能力。
`;
}
