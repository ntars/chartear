# scripts

手册 §17 辅助脚本目录：

| 脚本 | 用途 | 状态 |
|---|---|---|
| `demo-ir.ts` | 构造最小 Chart-IR 并做 schema 与不变量检查（`pnpm demo:ir`） | 可用 |
| `fetch-ocr-assets.mjs` | 准备 `apps/web/public/ocr`：从本地 `node_modules` 复制 Tesseract worker 与 wasm 核心，联网下载 `eng 4.0.0_fast` 与 `chi_sim` 语言包（`pnpm fetch:ocr`）；`chi_sim` 默认 `4.0.0_fast`（约 1.73 MB），`CHARTEAR_CHI_SIM_MODEL=best` 切换为 `4.0.0_best`（按 `tessdata/.chi_sim-model` 戳自动重下） | 可用 |
| `bench-real.ts` | 拉起 Vite dev 与无头 Chromium 跑真实管线：默认 300 例合成集（写 `docs/bench.md` 与 `packages/bench/datasets/synthetic-300`），`--suite degraded` 跑 60 例降质集（写 `docs/bench-degraded.md` 与 `packages/bench/datasets/degraded-60`），`--suite perspective` 跑 30 例合成透视压力集（keystone/oblique 各 15，写 `docs/bench-perspective.md` 与 `packages/bench/datasets/perspective-30`）；支持 `--limit`、`--only`、`--concurrency`、`--no-write`、`--verbose`（`pnpm bench:real` / `bench:degraded` / `bench:perspective`） | 可用 |
| `bench-compare.ts` | 对照实验与版本归档：同批图各跑「有核验层 / 无核验层」（`analyzeChart({ verification:false })`）写 `docs/bench-compare.md`（有/无核验、干净/故障图、合成/降质、Tier 0 vs Tier 1 未量化）；`--archive` 把 `docs/bench.md`、`docs/bench-degraded.md`、`docs/bench-perspective.md`（存在时）与本报告合并归档到 `docs/bench/v1.0.0.md`（文件名版本号取自 `package.json`；存在透视报告时四部分：合成集、降质集、透视压力集、对照实验；`--archive-only` 仅重新归档）；支持 `--concurrency`、`--port`、`--no-write`、`--out`（`pnpm bench:compare` / `pnpm bench:all` = `bench:real && bench:degraded && bench:perspective && bench:compare --archive`） | 可用 |
| `bench-chartarena.ts` | ChartArena 真实照片子集评测（外部数据集，本地按需下载到 `.cache/chartarena`，已 gitignore，不入库、不进 CI）：ModelScope `pspdada/ChartArena`（LICENSE 为 Apache-2.0，页面标注仅供学术研究使用），默认取中文柱/折线/饼 × 扫描印刷/随拍印刷/随拍手绘每格前 8 张共 72 张，无头 Chromium 调 `__benchRunRaster` 跑真实管线，统计管线成功产出 IR 率、图型分类准确率、核验状态分布、±5% 宽松数值召回（micro/macro）、中位/P90 耗时、混淆矩阵与图型/场景细分，写 `docs/bench-chartarena.md`；支持 `--dir`、`--per-cell`、`--lang`、`--limit`、`--out`、`--no-write`、`--verbose`、`--concurrency`、`--port`（`pnpm bench:chartarena`） | 可用 |
| `package-offline.ts` | 打包完整离线包：`pnpm build:single` 后复制 `chartear.html`、`ocr/`、`samples/` 到 `apps/web/dist-offline/`，写 `README.txt`，用 `lib/zip.ts` 生成 `apps/web/dist-offline.zip`（`pnpm package:offline`） | 可用 |
| `e2e.ts` | 无头 Chromium 端到端测试：`pnpm e2e` 打开 PWA 构建（base `/chartear/`），`pnpm e2e:offline` 打开离线包（入口 `/chartear.html`）；验证三张示例图概览、规则问答与核验；自动化无障碍检查（控件可访问名称 `collectUnnamedControls`、模式页签方向键且焦点跟随、探索画布方向键/空格钉住、读屏接管常驻 `role=status` 状态区非空）与 390×844 窄屏仿真（无横向溢出、可见主按钮 ≥44px，非真机）；拦截外网请求（可选 Tier 1 域只记数） | 可用 |
| `lib/chromium.ts` | 共享 Chromium 定位：`CHROME_PATH` → playwright-core 自带 → ms-playwright 缓存 → 系统 Chrome | 可用 |
| `pack-kernel.mjs` | 打包 8 个 `@chartear/*` 包：`tsc` 暂存编 ESM `dist/*.js + *.d.ts`（相对导入补 `.js`、`ir` 优先、`workspace:*` 换 `1.0.0`）→ `npm pack` 到 `dist-npm/chartear-<name>-1.0.0.tgz`；不污染仓库内 `.ts` 入口（`pnpm pack:kernel`；`dist-npm/` 已 gitignore） | 可用 |
| `check-embed.ts` | 一行 iframe 嵌入冒烟：把 `examples/blank-embed.html`（断言仅一行 `<iframe>`）与 `apps/web/dist-offline/` 复制到临时目录本地托管，无头 Chromium 打开后经 `frameLocator("iframe")` 点示例柱状图，断言概览含「柱状图」「共 5 根」、页面异常 0、非预期外网请求 0（可选 Tier 1 域只记数）；前置 `pnpm package:offline`（`pnpm check:embed`） | 可用 |
| `screen-reader-smoke.ts` | 虚拟读屏器冒烟（`@guidepup/virtual-screen-reader` 0.36.0，MIT，仅 devDependency，用其自包含浏览器包 `/__vsr.browser.js`）：本地静态托管离线包 `apps/web/dist-offline/`，无头 Chromium 里从 `document.body` 逐节点 `next()` 遍历并记录朗读短语，断言概览摘要被读到、三张示例按钮有可访问名称、模式页签为 tab 角色、无未命名按钮、读屏接管状态区文本可被读到、页面异常 0；`--verbose` 打印全部短语；**虚拟读屏器不等于人工 VoiceOver / TalkBack 走查**（`pnpm check:screenreader`；前置 `pnpm package:offline`） | 可用 |
| `perf.ts` | 浏览器内性能打点并写 `docs/perf.md`：离线单文件打开后测三张示例图的首句文本就绪（MutationObserver 观测 `#overview-panel .summary`）与探索按键响应（画布派发 `keydown` 观测 `#explore-panel .transcript`，预热后 ←/→ 各 11 次）；桌面无头口径，不含 TTS 起播与音频起音（`pnpm perf`；前置 `pnpm package:offline`） | 可用 |
| `capture-assets.ts` | 截 5 张真实界面图到 `docs/assets/`（overview/explore/ask/verify/mobile，viewport 1120×1000 与 390×844）并用 ffmpeg 合成 10 秒 `docs/assets/demo.gif`（840 宽、8 fps、160 色；ffmpeg 缺失或失败时跳过 GIF；为 spawn 提供 `DYLD_LIBRARY_PATH` 兜底 x265 库路径）；前置 `pnpm package:offline`（`pnpm assets`） | 可用 |
| `record-demo-video.ts` | 录演示视频底稿：无头 Chromium 走真实交互（概览 → 探索方向键 + 空格钉住 → 提问预置/手输 → 上传改标签 26→63 的坏图看核验冲突），CDP `Page.startScreencast` 抓帧，`say -v Tingting -r 190` 合成 7 段中文旁白并经 ffmpeg 转 wav/拼接，输出 `docs/demo/chartear-demo-1.0.0.mp4`（1280×720 H.264+AAC，约 1′37″）与外挂 `.srt`（`pnpm video`；需 macOS `say`、可用 ffmpeg 与前置 `pnpm package:offline`；口径见 `docs/demo/README.md`） | 可用 |
| `lib/zip.ts` | 纯 JS 存储型 ZIP 写入（`crc32`、`buildZip`，固定 DOS 时间与 UTF-8 文件名位），无第三方压缩依赖 | 可用 |
| `lib/zip.test.ts` | `crc32` 标准向量与 zip 结构解析单测 | 可用 |

约定：脚本用 `tsx` 或纯 Node ESM 运行，不引入额外服务。规划中的 `release.ts`（Release 资产打包）、`check-licenses.ts`（许可校验）与 `model-manifest.ts`（模型清单）尚未实现，本表不再列占位行；实现后再登记。
