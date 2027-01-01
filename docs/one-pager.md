# 听图 ChartEar · 项目说明（1 页）

> 版本 `1.0.0`（固定版本，不再递增）· MIT · [在线体验](https://ntars.github.io/chartear/) · [仓库](https://github.com/ntars/chartear) · [项目说明全文](../PROJECT.md) · [最新周报](./weekly/2027-01-04.md)

## 问题（3 行）

- 视障读者遇到论文、教材、财报里的图表，读屏软件往往只念一声「image」。
- 现有 AI 描述工具只给一段一次性概括：不能逐点探索、不能追问，出了错也无从察觉。
- 图表里的数字有没有错、更信哪一路证据，读者无法核验。

## 方案（3 行）

- 任意柱状图 / 折线图 / 饼图截图 → **3 秒内首句概览**（图型、主题、极值、趋势）。
- 手指或方向键**探索**（多系列可切换当前系列）：音高随数值、声像随位置、停住播报、空格/轻点钉住；**语音/文字提问**给带引用点的回答，多系列与不确定数据按系列与证据如实作答。
- **自核验**：每个数值带来源与置信度，8 条规则交叉核验（含堆叠柱分段求和、双轴右轴标定），冲突用日常说法讲清楚（例：图上标注 63，按坐标轴量出来 26，更相信坐标轴）。

## 创新（3 行）

- **三路独立提取 + 8 条规则交叉核验 + 自检驱动定向复核**：像素几何、中文 OCR、可选 Tier 1 小模型 VLM（仅补缺，不依赖）；复核含刻度模型重建、争议标签多候选、横轴类目旋转 OCR 与刻度位置对齐、饼图微小伪分界合并。
- **Tier 0 无大模型保底**：无 WebGPU、无网络、模型失败或超时 20 秒均静默回退，仍可完成全流程；Tier 1 已做 13 样本对照，仍只作补缺参考、不参与自检。
- **纯浏览器、零服务器、零账号、零 API Key**：图片不出设备，PWA / 单文件 / 离线包 / 机构离线包 / 内核 tarball / 嵌入件同一套代码。

## 数据（3 行）

- 自建三集（归档口径，分开列）：300 例合成集（含 60 张四类注入故障）分类 100%、结构 100%、数值误差中位 0%、冲突召回 100%、误报 0%、0 例未通过；60 例降质集（模糊/旋转/JPEG/低清/反光/偏色）同上 100%、0 例未通过；30 例合成透视压力集透视校正后 30/30、数值 P90 1.8%、误报 0%。2027-01-02 当前机器环境同环境对照 main：合成 5 / 降质 13 / 透视 0 例未通过（误报率 0.4% / 11.7% / 0%），与 main 基线逐项一致、非新回归（旧归档 `docs/bench.md` / `docs/bench-degraded.md` 未覆盖）。
- 消融对照：有核验层 0 例未通过 vs 无核验层 64 例；Tier 1 多样本对照 13 样本（单机型）：Tier 0 数值命中 63/70（按序 59/70）vs Tier 1 原始读数 4/70（按序 2/70），补缺净增益 +0；单元测试 34 个文件 278 条通过；无障碍自动化审计 `pnpm check:a11y`（axe-core WCAG 2.2 A/AA）对 PWA+离线包 66 次扫描 0 违规 / 0 待复核（自动化 ≠ 人工 VoiceOver/TalkBack 走查）。
- 外部 ChartArena 中文 72 张真实照片子集（单列口径，不进 CI）：IR 100.0%、图型分类 100.0%、宽松数值召回 micro 57.8% / macro 47.1%、核验 pass 21 / warn 42 / fail 9 / 无 0（带金标数值的 pass 例 7/21 预测值全中）；柱 53.3% / 折线 59.8% / 饼 57.2%；扫描印刷 79.5% / 随拍印刷 42.9% / 随拍手绘 21.1%；中位 1541 ms / P90 5043 ms。
- 归档：[`docs/bench/v1.0.0.md`](./bench/v1.0.0.md) · 报告：`bench.md` / `bench-degraded.md` / `bench-perspective.md` / `bench-compare.md` / `bench-chartarena.md` / `bench-tier1.md` · 无障碍：`a11y-audit.md` · 分发：`offline-deploy.md` · 时延：`perf.md`

## 路线（2 行）

- `1.0.0`（当前）：柱/折线/饼 Tier 0 全链路 + 8 条规则核验（含堆叠段和、双轴右轴标定）+ 规则问答/播报多系列与不确定数据 + 探索画布多系列 + 可选 Tier 1（仅补缺）+ PWA / 单文件 / 离线包 / 机构离线包 + 内核 tarball / 嵌入 + 指标与无障碍审计报告；版本固定不再递增。
- 1.0 后续（不递增版本号）：真实手机翻拍/相机样本、VoiceOver/TalkBack 人工走查、三设备真机、中端 Android 性能、真实视障用户测试（owner 已约定暂缓）、公共 npm registry 发布、Tier 1 多机型/更多样本；更长期：6–10 类图、真人实拍版 Demo 视频。

## 链接

- GitHub：<https://github.com/ntars/chartear> · Pages：<https://ntars.github.io/chartear/> · Release：<https://github.com/ntars/chartear/releases/tag/v1.0.0>（单文件 / 离线包 / 内核 tarball）
- 单文件：`pnpm build:single` → `apps/web/dist-single/chartear.html`（构建产物 249.15 kB，可拷走离线用；Release 资产 `chartear-1.0.0.html` 为 275.48 kB）
- 离线与机构分发：`pnpm package:offline`（11 文件 10.34 MB）；`pnpm package:institution` / `pnpm check:institution`（13 文件 10.44 MB，含 `manifest.json`/`SHA256SUMS`/机构版 `README.txt` 与 zip，无头 Chromium 冒烟，支持 `SOURCE_DATE_EPOCH` 可复现，见 [`docs/offline-deploy.md`](./offline-deploy.md)）
- 演示：[`docs/assets/demo.gif`](./assets/demo.gif)（10 秒动图）· [`docs/demo/chartear-demo-1.0.0.mp4`](./demo/chartear-demo-1.0.0.mp4)（约 1′37″ 脚本化录屏 + 合成旁白，视频底稿，非真机实拍，口径见 [`docs/demo/README.md`](./demo/README.md)）
- 内核：[`docs/npm-kernel.md`](./npm-kernel.md)（8 个 `@chartear/*` 包 tarball 独立安装 demo；一行 iframe 与 `<chart-reader>` Web Component 嵌入示例 `examples/blank-embed.html` / `examples/chart-reader.html`，`pnpm check:embed` 自动验证）
- 文档：[无障碍审计 `a11y-audit.md`](./a11y-audit.md) · [Tier 1 对照 `bench-tier1.md`](./bench-tier1.md) · [ChartArena 外部集 `bench-chartarena.md`](./bench-chartarena.md) · [机构离线包 `offline-deploy.md`](./offline-deploy.md) · [最新周报 `weekly/2027-01-04.md`](./weekly/2027-01-04.md)

## 如实声明（未验证项）

真实手机翻拍/相机照片（合成透视校正已实现并 30/30 通过；外部 ChartArena 真实照片子集分类 100.0% / 宽松数值召回 micro 57.8% / macro 47.1%，真实翻拍与扫描照片仍远难于合成集且未验证）、读屏软件人工走查（VoiceOver / TalkBack；axe-core 66 次扫描 0 违规与虚拟读屏器冒烟均为自动化，不等于人工走查）、三设备真机 E2E、中端 Android 真机性能、真实视障用户测试（owner 已约定暂缓）、公共 npm registry 发布尚未完成；Tier 1 已做有头 Chrome + Apple Metal-3 13 样本多样本对照（`docs/bench-tier1.md`：Tier 0 数值命中 63/70 vs Tier 1 原始读数 4/70，补缺净增益 +0），只作补缺参考、不参与自检；折线双轴已支持右轴标定，但右轴标定失败或右轴 OCR 读残（如外部集 `160a072d`）仍明示只按左轴读；手绘/低清刻度读不出保持未标定不猜；390×844 为浏览器视口仿真，不是真机。所有未完成项记为「1.0 后续（不递增版本号）」。
