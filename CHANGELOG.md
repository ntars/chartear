# 变更日志

本文件记录所有面向使用者的变更。格式依据 Keep a Changelog，版本遵循语义化版本。1.0.0 之前为预发布，不打 tag。

## [Unreleased]

### Added

- 暂无。

## [1.0.0-alpha.4] - 2026-12-28

三类图完整提取、中文 OCR、Tier 1 VLM 接入、Web 完整功能与 300 例合成集真实跑分。

### Added

- **折线图与饼图全链路**：几何（`pickLinePoints` 折线含圆点标记检测、`detectPie` 扇区连通域合并，识别优先级 饼 → 柱 → 折线）；融合（折线/饼图 `fuse`、饼图图例与扇区按序对齐、名称三级补全、图例前缀碎片清理）；核验（按图型阈值：柱 5%、折线 8%、饼 5 个百分点，饼图合计归一项与对应话术）；播报（折线趋势/极值/拐点、饼图扇区与占比）；探索（折线滑音、饼图扇区、可调音高）。
- **中文 OCR**：默认语言 `eng+chi_sim`；`chi_sim` 使用 `4.0.0_best` 高精度语言包（`pnpm fetch:ocr` 下载，`apps/web/public/ocr` 共 5 个文件约 19.9 MB，不入库）；新增彩色漂白双遍识别与合并（`bleachSaturatedPixels` / `mergeOcrItems`），不依赖单一阈值，图例色块与扇区底色不再干扰中文与百分比识别。
- **Tier 1 VLM**：`loadWebGpuVlm` 懒加载 CDN ESM `@huggingface/transformers@3.8.1`（不进主包）与 `SmolVLM-500M-Instruct` q4（默认 `hf-mirror.com`，可用 `VITE_VLM_HOST` 覆盖）；`makeVlmBackend` / `parseVlmOutput` 完成后处理、生成、解码；无 WebGPU、断网、取消或单次推理超时（`VLM_RUN_TIMEOUT_MS = 20000`）时静默返回空结果，回退 Tier 0；`enrichWithVlm` 只补标题、轴名与缺失点（`source: "vlm"`，置信度 ≤ 0.6，标 `vlm_only`），不覆盖几何/OCR 结果。
- **Web 完整功能**：概览 / 探索 / 提问 / 核验四个模式页签（双指滑动切换）、30 秒上手教程、识别取消、最近记录（IndexedDB 本机保存最多 20 条，可清空）、设置（语速、停住延迟、探索音高范围、仅基础模式）、Chart-IR JSON 与单文件 HTML 报告导出、语音听写提问（浏览器 `SpeechRecognition`，不可用时提示直接输入）。
- **评测**：`packages/bench/src/synthetic.ts` 生成 300 例合成集（柱 / 折线 / 饼各 100 例，故障图 60 例：`label_mismatch`、`pie_sum`）；`scripts/bench-real.ts`（`pnpm bench:real`）拉起 Vite dev 与无头 Chromium，调用真实 `analyzeChart` 现场产出预测；报告新增按图型细分、混淆矩阵、失败分类、单例耗时、`pipeline` 与已知缺陷；快照 `packages/bench/datasets/synthetic-300/cases.json`（300 例，含 gold / prediction / 问答 / 耗时）可用 `pnpm bench --dataset packages/bench/datasets/synthetic-300` 复算；根 devDependencies 新增 `playwright-core ^1.66.1`（Apache-2.0）。

### Changed

- 版本号 `1.0.0-alpha.3` → `1.0.0-alpha.4`（根、`apps/web` 与 8 个包）。
- `docs/bench.md` 切换为真实管线报告（`pnpm bench:real` 生成）。
- 测试由 11 个文件 37 条扩展到 18 个文件 87 条；单测覆盖三类图形状、双遍 OCR 合并、年份修复与图例对齐、VLM 后端适配与超时、合成集自洽与真实报告指标。

### Fixed

- 饼图连通域合并改为包围盒相交（各扇区都含圆心，原「中心落在盒内」会漏并小扇区）；`analyzePixels` 识别顺序改为饼先于柱（>90° 大扇区曾被当柱）。
- 折线数据点近似共线时被 RDP 删除：新增圆点标记检测（列厚与水平连续段双条件），≥3 个标记时替代 RDP 拐点并补漏点。
- 折线纵轴刻度数字被当成最左数据标签，导致正常图误报 `ocr_lowconf`。
- 柱/折线年份标签带句点或乱码（`2025.`、`zo11`、`ao7`）：`cleanLabelText` 清洗、`fillYearLabels` 两点拟合等差修复、`yearsFromTitle` 从标题区间兜底。
- 饼图图例百分比读错（如 `10%` 读成 `1%`）抢邻扇区：图例与扇区按序号对齐优先，扇区内标签可覆盖相差 > 5 的图例百分比。

### Verified

- 真实管线 300 例合成集（`pnpm bench:real`，总耗时 36.3s）：分类准确率 100.0%、结构完全匹配 99.0%、数值误差中位 0.0% / P90 2.3%、冲突召回 98.3%、误报 3.8%、问答 99.0%；单例耗时中位 343 ms / P90 458 ms；14 例未通过（正常图误报 9、结构不一致 3、问答不一致 3、故障漏报 1、数值偏差 1）。
- VLM 真实模型（无头 Chromium + 缓存 profile，`--enable-unsafe-webgpu`）：transforms.js 从 CDN 加载成功，处理器就绪 1.8s、`SmolVLM-500M-Instruct` q4 加载 19.2s，提示词与图片经处理器产出 `[1, 915]` 输入张量；`model.generate` 在无头软件 WebGPU 下 3 分 40 秒未返回，判定生成步骤未在无头环境完成实测，需在带硬件 WebGPU 的桌面浏览器复验（代码已加 20s 超时保护）。
- 18 个测试文件 87 条测试全部通过；`pnpm lint`、`pnpm typecheck`、`pnpm format:check` 通过（完整门禁输出见本次提交说明）。

## [1.0.0-alpha.3] - 2026-12-28

自动部署与可配置部署基路径。

### Added

- `.github/workflows/deploy-pages.yml`：push `main`（或手动触发）→ 安装依赖 → `pnpm fetch:ocr` → `pnpm build` → 上传并部署 GitHub Pages，地址 `https://ntars.github.io/chartear/`。
- 仓库根 `edgeone.json`：EdgeOne Pages（Makers）Git 自动部署配置——Node `22.21.1`、全局安装 pnpm `12.31.0`、`pnpm fetch:ocr && VITE_BASE=/ pnpm build`、输出 `apps/web/dist`。
- `VITE_BASE` 构建期环境变量：默认构建/预览 `/chartear/`，`VITE_BASE=/` 用于根域名部署；`index.html` 资源引用、Service Worker 作用域、manifest `start_url` 与 OCR 资源路径都随 base 变化。
- `scripts/fetch-ocr-assets.mjs`：worker 与 wasm 核心改为从本地 `node_modules`（tesseract.js 7.0.0 / tesseract.js-core 7.0.0）复制，仅 `eng.traineddata.gz` 联网下载，带 3 个镜像回退与 gzip 校验。

### Changed

- 版本号 `1.0.0-alpha.2` → `1.0.0-alpha.3`（根、`apps/web` 与 8 个包）。
- `vite preview` 跟随构建 base（修复默认构建下 `pnpm preview` 资源 404）；开发服务器仍为 `/`。
- 中英文 README 新增「自动部署」小节与 `VITE_BASE` 配置表；开发手册同步版本与分发方式。

### Fixed

- `.github/workflows/ci.yml`：bench 步骤参数 `pnpm bench -- --no-write` 改为 `pnpm bench --no-write`（前者会把 `--` 原样传给 CLI 导致失败；此前的 CI 运行因此报错）。

### Verified

- 线上 GitHub Pages（<https://ntars.github.io/chartear/>，v1.0.0-alpha.3）：示例图 5/5 点、置信度 95%、OCR 三个资源 200、Service Worker 作用域 `/chartear/`、零页面错误；推送 `main` 自动触发 `Deploy Pages` 成功。
- 本地模拟 GitHub Pages 子路径（`http://127.0.0.1:5200/chartear/`）与 EdgeOne 根路径（`http://127.0.0.1:5201/`）：示例图 5/5 点、置信度 95%、OCR 资源 200、Service Worker 作用域分别为 `/chartear/` 与 `/`、零页面错误。
- 11 个测试文件 37 条测试通过；单文件 165.21 kB（gzip 55.27 kB）、PWA 预缓存 8 项 161.70 KiB 不变。

## [1.0.0-alpha.2] - 2026-12-28

骨架基础功能补齐：不新增完整图表能力，只把各模块的骨架从「抛 TODO 的桩」补成可运行的最小实现。

### Added

- `@chartear/extract-vlm`：`describeChart()` 骨架——可插拔 `VlmBackend` 接口、`VLM_PROMPT`、`normalizeVlmResult()`（丢弃非法读数、按 index 排序去重、置信度封顶 0.6）；无后端或后端失败时静默返回 `{ readings: [] }`，不影响 Tier 0。
- `@chartear/bench`：`runBench()` / `loadDataset()` / `parseDataset()` / `computeBenchReport()` / `renderBenchMarkdown()` / `resolveBenchPaths()` 骨架；内置 6 例样例集 `packages/bench/datasets/skeleton/cases.json`；CLI 支持 `--dataset`、`--out`、`--limit`、`--no-write`、`--json`、`--help`；`pnpm bench` 生成 `docs/bench.md`（样例数据，非正式指标）。
- `apps/web`：设置面板（朗读语速 0.8–2.0、停住朗读延迟 300–800 ms、仅基础模式、档位显示），`localStorage` 持久化；导出 Chart-IR JSON 与单文件无障碍 HTML 报告；`__APP_VERSION__` 注入页脚版本号。
- `.github/workflows/ci.yml`：GitHub Actions CI 骨架（typecheck、lint、format:check、test、build、build:single、bench --no-write）。
- 单测：新增 `packages/bench/test/bench.test.ts`、`apps/web/src/settings/settings.test.ts`、`apps/web/src/export/export.test.ts`，并重写 `packages/extract-vlm/test/smoke.test.ts`（11 文件 37 测试）。

### Changed

- 版本号 `1.0.0-alpha.1` → `1.0.0-alpha.2`（根、`apps/web` 与 8 个包）。
- `apps/web/src/settings/index.ts`：新增 `normalizeSettings()`、`loadSettings()`、`saveSettings()` 与范围常量。
- `vitest.config.ts`：测试范围纳入 `apps/web/src/**/*.test.ts`。
- 中英文 README、开发手册进度与命令同步 alpha.2 状态。

### Known limitations

- bench 仅验证「数据集 → 指标 → 报告」链路，样例预测为预存输出；VLM 无真实模型；折线/饼图、中文 OCR、浏览器 E2E 仍未实现。

## [1.0.0-alpha.1] - 2026-12-28

柱状图 Tier 0 全链路演示版：上传/示例图 → 几何 + OCR 并行 → 融合 → Chart-IR → 核验 → 播报 → 探索 → 规则问答，全部在浏览器内完成。

### Added

- `@chartear/extract-geo`：纯像素柱状图几何提取（饱和度分割 + 连通域 + 同底线聚类）；新增 `analyzePixels()` 单测。
- `@chartear/extract-ocr`：Tesseract.js 本地 WASM 接入（`pnpm fetch:ocr` 下载 worker/core/eng 语言包到 `apps/web/public/ocr`，不入库）；2 倍放大识别；`parseNumberText()` 支持千分位/百分号/万/亿/括号负数；单测。
- `@chartear/ir`：`fuseBarChart()` 融合（刻度右对齐聚类、线性/对数标定、标签比对、置信度、冲突标记）；`fitAxis()` / `applyCalibration()`；单测。
- `@chartear/verify`：8 条规则全量输出（柱状图适用规则生效，其余标注不适用）；冲突话术与整体置信度聚合；单测。
- `@chartear/narrate`：`overview()` / `point()` 中文模板；`answer()` 规则问答（极值、单点、差值、趋势、极值差、求和/均值、占比、排名、点数、不确定）；单测。
- `@chartear/media`：WebAudio 音高/声像/短脉冲引擎；`createExplorer()` 指针与键盘探索（Dwell 450ms、1.2s 去重、6px 去抖、边界脉冲、轻点钉住、抬手重复）；单测。
- `apps/web`：W1 演示界面（上传/示例图、画布探索、核验面板、预设问答、逐点数据表、耗时显示）；`fetch:ocr` 脚本。
- 英文版 README（`README.en.md`），与中文版 20 章一一对应；中英文首行均带语言切换链接。
- 演示验证：`bar.svg` 全链路识别 5/5 柱，数值与标签全部一致（置信度 95%）；标签冲突注入图报出 `value_mismatch` 并给出人话解释。

### Changed

- PWA 构建忽略 `ocr/**` 预缓存（体积 >2MiB），OCR 资源首次按需加载。
- `apps/web/src/{explore,qa,verify}` 由 TODO 桩改为实际封装。

## [1.0.0-alpha.0] - 2026-12-28

阶段 0：仓库骨架与数据契约。本版本不包含可用的图表转译功能。

### Added

- 建立 pnpm monorepo：`apps/web`（Vite + Preact）与 8 个包（`ir`、`verify`、`narrate`、`extract-geo`、`extract-ocr`、`extract-vlm`、`media`、`bench`）。
- 实现 Chart-IR v0.1：zod 严格 schema、`parseChartIR()`、`safeParseChartIR()`、`checkInvariants()`，覆盖柱状图、折线图、饼图与冲突/核验报告结构（7 条单元测试）。
- 入口页与无障碍基线：语义化结构、状态播报、未实现按钮的禁用与原因说明。
- 两种静态构建：`pnpm build` 产出 PWA（`apps/web/dist`），`pnpm build:single` 产出单文件 HTML（`apps/web/dist-single/chartear.html`）。
- 示例图 3 张（柱、折线、饼）随包分发；`pnpm demo:ir` 可运行 Chart-IR 最小示例。
- 工程门禁：TypeScript strict、ESLint、Prettier、Vitest（7 文件 16 测试）。
- 文档：开发手册 v0.3、ADR-0001–0003、README（按 sopbook 20 章结构）、THIRD-PARTY、SECURITY、CODE_OF_CONDUCT、Issue 模板、`docs/naming.md`。

### Changed

- 仓库描述改为 sopbook 双语合并格式：`听图 ChartEar：纯浏览器图表阅读器，为视障用户把图表转成可听、可摸、可问、可核验的信息。 | ChartEar: a browser-only chart reader for blind users — sonified, haptic, queryable and cross-verified.`
- 全文许可统一为 MIT（代码与文档），与 `LICENSE` 一致。

### Known limitations

- 图表上传、几何/OCR 提取、播报、探索、核验、问答、VLM 均未实现，入口页功能按钮为禁用状态。
- 无端到端测试与 CI 工作流。
