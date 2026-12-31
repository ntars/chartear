# 机构离线包：部署与校验（1.0.0）

对应手册 §9.1「离线包」、§9.3「隐私承诺」、§9.4「分发方式」与最终目标中的「机构离线包」（断网场景 / 线下赛 / 机构：拷 U 盘或内网共享即可用）。

本文件说明如何生成、校验并通过本机/内网静态服务分发「机构离线包」。它是在现有离线包（`apps/web/dist-offline/`，11 个文件约 10.42 MB）之上增加一层**可核验的分发包装**，不改识别/核验内核，不引入任何运行时依赖或服务器。

## 一键命令

```bash
pnpm fetch:ocr            # 仅首次/清理后需要（OCR 资源不入库）
pnpm package:institution  # 自动先执行 pnpm package:offline，再生成机构包
pnpm check:institution    # 校验 manifest/SHA-256/zip + 无头 Chromium 冒烟
```

- `pnpm package:institution` = `pnpm package:offline`（`build:single` + `package-offline.ts`）→ `scripts/package-institution.ts`。
- `pnpm check:institution` 默认做完整校验（含浏览器冒烟）；`pnpm check:institution --no-smoke` 只做文件与 zip 校验（无 Chromium 环境可用）。
- 可选 `SOURCE_DATE_EPOCH=<Unix 秒>` 固定 `manifest.json` 的构建时间，便于复现同一份 zip。

### 实测输出示例（2027-01-01，本机 macOS，热构建）

```text
$ pnpm package:institution
离线包已生成：apps/web/dist-offline（11 个文件，10.42 MB）
压缩包：apps/web/dist-offline.zip（10.42 MB）
机构离线包已生成：apps/web/dist-institution（13 个文件，10.44 MB）
  版本 1.0.0，构建时间 2026-12-31T18:45:11.001Z；载荷 11 个文件 10.43 MB
  清单：manifest.json（11 项文件清单+大小+SHA-256）；SHA256SUMS（12 条，含 manifest.json，不含自身）
压缩包：apps/web/dist-institution.zip（10.44 MB，SHA-256 864dc19b…d2dda257）

$ pnpm check:institution
  ✓ manifest.json（版本 1.0.0，构建时间 2026-12-31T18:45:11.001Z）：11 个载荷文件、大小与 SHA-256 全部一致（目录共 13 个文件，10.44 MB）
  ✓ SHA256SUMS：覆盖除自身外全部 12 个文件（含 manifest.json）逐项一致
  ✓ zip（apps/web/dist-institution.zip，10.44 MB）：13 项与目录逐字节一致
  ✓ 无头 Chromium 从 apps/web/dist-institution 静态托管打开 chartear.html：概览「《2020—2024年营收(元)》是一张柱状图，共 5 根柱。最高是 2023，45元；最低…」；页面异常 0，非预期外网请求 0，可选 Tier 1 请求 1（已拦截，静默回退），本机 OCR 资源请求 4
机构离线包校验通过。
```

耗时（本机实测，较快的机器；CI 同类环境为秒级）：`pnpm package:institution` 约 1.6 s（含单文件重建与离线包重打），`pnpm check:institution` 约 2.2 s（含无头 Chromium 冒烟）。已纳入 `.github/workflows/ci.yml`（`Package institution bundle` + `Verify institution bundle`）。

## 产物结构

`apps/web/dist-institution/`（13 个文件，约 10.44 MB）与 `apps/web/dist-institution.zip`（存储型 zip，约 10.44 MB）：

```text
apps/web/dist-institution/
├─ chartear.html                         # 单文件页面（HTML/CSS/JS 已内联）
├─ ocr/                                  # OCR 资源（worker、WASM 核心、eng/chi_sim 语言包与模型戳）
├─ samples/                              # 三张示例图（柱状图 / 折线图 / 饼图）
├─ README.txt                            # 机构管理员中文说明（使用、断网自检、隐私、限制、校验方法）
├─ manifest.json                         # 版本/构建时间/文件清单+大小+SHA-256/内核与模型说明
└─ SHA256SUMS                            # 除自身外全部文件的 SHA-256（含 manifest.json）
```

- `manifest.json` 的 `version` 取自根 `package.json`（当前 `1.0.0`），`builtAt` 为构建时间（UTC ISO 8601）。
- `manifest.json` 的 `files` 列出除 `manifest.json`、`SHA256SUMS` 之外的全部载荷文件（路径、字节数、SHA-256），并汇总 `fileCount` / `totalBytes`；`checksums` 说明校验和文件与覆盖范围。
- `SHA256SUMS` 为 `<sha256><两个空格><相对路径>` 每行一项，按路径排序，覆盖除自身外的全部文件（含 `manifest.json`）。
- `kernel` / `models` 如实记录：Tier 0（几何 + Tesseract.js 7.0.0 OCR + Chart-IR 0.1 + 规则核验 + 中文模板播报，随包离线）；可选 Tier 1 VLM（SmolVLM-500M-Instruct q4，不随包，从 CDN/模型镜像懒加载，失败/断网/20 秒超时静默回退 Tier 0，仅补缺参考、不接入核验自检）；当前随包 `eng` 与 `chi_sim` 语言包版本。
- `privacy` / `usage` / `limits` 写入隐私承诺（图片不出设备、无账号、无服务器、无 API Key）、使用步骤与已知限制。
- 构建产物已被 `.gitignore` / `.prettierignore` / ESLint 忽略，**不提交入库**（`dist-institution/`、`dist-institution.zip`）。

## 如何校验 SHA-256

### 1. 自动校验（推荐）

```bash
pnpm check:institution
```

会校验：

1. `manifest.json` 可解析、`schema`/`version`/`builtAt`/`entry` 等字段有效，`version` 与 `package.json` 一致；`files` 与目录实际载荷文件集合、每个文件大小与 SHA-256 完全一致。
2. `SHA256SUMS` 与除自身外全部文件逐一一致。
3. `apps/web/dist-institution.zip` 可解析（存储型 zip，逐项校验本地头/大小/CRC-32），条目名称与字节内容和 `dist-institution/` 目录逐字节一致。
4. 无头 Chromium 从 `dist-institution/` 静态托管打开 `chartear.html`：点「示例柱状图」后概览出现（柱状图/共 N 根），页面异常 0，非预期外网请求 0（可选 Tier 1 域只记数并拦截，验证静默回退）。
5. 需要找 Chromium：`scripts/lib/chromium.ts` 依次尝试 `CHROME_PATH`、playwright-core 缓存、系统 Chrome。

### 2. 手工校验（交付给机构管理员时）

在 `dist-institution/` 目录内执行：

```bash
# macOS
shasum -a 256 -c SHA256SUMS

# Linux
sha256sum -c SHA256SUMS

# Windows PowerShell
Get-Content SHA256SUMS | ForEach-Object {
  $h, $p = $_ -split '  ', 2
  $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $p).Hash.ToLower()
  if ($actual -ne $h) { Write-Error "校验失败: $p" } else { "OK  $p" }
}
```

校验整包 zip：

```bash
shasum -a 256 dist-institution.zip     # Linux: sha256sum dist-institution.zip
```

`pnpm package:institution` 结束时打印 zip 的 SHA-256，可与发布渠道公布的整包哈希核对。目录内任一文件被修改/缺失/多出，`pnpm check:institution` 与手工 `-c SHA256SUMS` 都会报错。

## 离线自检步骤（机构管理员分发前）

1. 断开外网（飞行模式 / 拔网线），或只接本机/内网。
2. 解压 `dist-institution.zip`（或拷贝整个 `dist-institution/` 文件夹）到 U 盘 / 内网共享目录 / 单机。
3. 本机或内网静态 HTTP 托管该目录：`python3 -m http.server 8080`（Windows 可试 `py -m http.server 8080`），或放到内网静态服务器（Nginx / IIS / 共享目录 HTTP 服务），浏览器打开 `http://localhost:8080/chartear.html` 或内网对应地址。
   - **不要依赖直接双击 `chartear.html`（file://）获得完整功能**：浏览器对 file:// 限制 Worker 与跨文件 fetch，只能降级走几何路径（读不到数字/文字）。
4. 关闭 30 秒教程（「知道了」）→ 点「示例柱状图」→ 概览出现（柱状图 / 共 N 根）→ 依次试「探索」「提问」「核验」页签；可再上传本地图表图片确认 OCR 与核验提示。
5. 打开浏览器开发者工具 Network：除本机/内网地址外不应有必需请求。可选 Tier 1 可能尝试访问 `cdn.jsdelivr.net` / `hf-mirror.com`（或 `huggingface.co`），断网/失败时应静默回退 Tier 0，不影响概览、探索、规则问答与核验。
6. 切换页面后仍能离线使用（Tier 0 首次加载 `ocr/` 后完全离线；历史记录仅本机 IndexedDB，最多 20 条，可清空）。

## 机构分发注意事项

- **分发整个 zip 或整个目录**，不要只发 `chartear.html`（单文件不含 `ocr/` 与示例图，OCR 会缺资源）；目录内相对层级不能改（`ocr/`、`samples/` 与 `chartear.html` 同级）。
- **用 HTTP 静态服务，不用 file:// 双击**；机构只有 U 盘时，可在本机起 `python3 -m http.server` 后打开 `http://localhost:8080/chartear.html`，或把目录挂到内网静态服务器。零后端、零账号、零 API Key、无需联网。
- **权限与缓存**：HTTP 服务只需只读权限；`ocr/*.wasm` 需正确 MIME（`application/wasm`）与 `.gz`（`application/gzip`）由常见静态服务器默认提供，若内网服务器未配置，请补上。浏览器站点数据（IndexedDB 历史、Tier 1 模型缓存）保存在本机，清站点数据只清本机记录，不影响包文件。
- **隐私承诺**：图片不出设备，识别、核验、语音都在浏览器内完成；不上传、不保存、不用于训练；无账号、无服务器、无统计/追踪脚本。可选 Tier 1 只会从公网 CDN/模型镜像下载推理库与模型权重到浏览器缓存，推理在本机进行，不随本包分发。
- **不要改包内文件**：`manifest.json` 与 `SHA256SUMS` 针对当前包内容生成；修改/替换任何文件都会导致校验失败。需要更新请重新 `pnpm package:institution` 并重新分发整包与 zip 哈希。
- **浏览器要求**：支持 Web Worker、WebAssembly 与 ES2022 的现代浏览器（近几年的 Chrome / Edge / Firefox / Safari）；Tier 0 不要求 GPU/NPU，Tier 1 才需 WebGPU 且不支持时自动回退 Tier 0。未验证三设备/真机兼容矩阵。
- **Tier 1 说明口径**：不随包；仅补标题/轴名/缺失点（`vlm_only`，置信度 ≤ 0.6，不接入核验自检）；断网/无 WebGPU/加载失败/20 秒超时静默回退 Tier 0；开发机 13 样本对照 Tier 0 数值命中 63/70 vs Tier 1 原始读数 4/70、补缺净增益 +0，不作为可靠主判据。需要纯离线保证时保持断网或开启「仅基础模式」。
- **不宣称未验证能力**：真实手机翻拍/相机样本、三设备真机、中端 Android 真机性能尚未验证；自动化检查（无头 Chromium 冒烟、axe-core 审计、虚拟读屏器）≠ 人工 VoiceOver / TalkBack 全流程走查，也不等于真机验收。

## 已知未验证项

- 真实手机翻拍 / 相机样本、三设备真机、中端 Android 真机性能未验（现有合成/降质/透视基准与 ChartArena 外部照片子集口径见 `docs/bench*.md`，不等于真机验收）。
- VoiceOver / TalkBack 人工全流程走查未完成（`docs/a11y-walkthrough.md` 清单待填）；自动化无障碍审计与虚拟读屏器冒烟不等同人工走查。
- Tier 1 VLM 仅在单台开发机 13 样本上做过定量对照，未做多机型验证；不随包、默认失败静默回退 Tier 0。
- 直接 file:// 双击打开只能降级（浏览器限制 Worker/跨文件 fetch）；完整功能需本机/内网 HTTP。
- `manifest.json` 中的 `builtAt` 每次打包默认取当前时间；需逐字节复现 zip 时请设置 `SOURCE_DATE_EPOCH`（OCR 资源与 `chartear.html` 本身需同环境同输入）。
