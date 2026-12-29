# 听图 ChartEar · 项目说明（1 页）

> 版本 `1.0.0`（固定版本，不再递增）· MIT · [在线体验](https://ntars.github.io/chartear/) · [仓库](https://github.com/ntars/chartear) · [项目说明全文](../PROJECT.md)

## 问题（3 行）

- 视障读者遇到论文、教材、财报里的图表，读屏软件往往只念一声「image」。
- 现有 AI 描述工具只给一段一次性概括：不能逐点探索、不能追问，出了错也无从察觉。
- 图表里的数字有没有错、更信哪一路证据，读者无法核验。

## 方案（3 行）

- 任意柱状图 / 折线图 / 饼图截图 → **3 秒内首句概览**（图型、主题、极值、趋势）。
- 手指或方向键**探索**：音高随数值、声像随位置、停住播报、空格/轻点钉住；**语音/文字提问**给带引用点的回答。
- **自核验**：每个数值带来源与置信度，冲突用日常说法讲清楚（例：图上标注 63，按坐标轴量出来 26，更相信坐标轴）。

## 创新（3 行）

- **三路独立提取 + 8 条规则交叉核验**：像素几何、中文 OCR、可选 Tier 1 小模型 VLM（仅补缺，不依赖）。
- **Tier 0 无大模型保底**：无 WebGPU、无网络、模型失败或超时 20 秒均静默回退，仍可完成全流程。
- **纯浏览器、零服务器、零账号、零 API Key**：图片不出设备，PWA / 单文件 / 离线包三种形态同一套代码。

## 数据（3 行）

- 300 例合成集（含 60 张四类注入故障）：分类 100%、结构 100%、数值误差中位 0%、冲突召回 100%、误报 0%。
- 60 例降质集（模糊/旋转/JPEG/低清/反光/偏色）：同上 100%，0 例未通过。
- 消融对照：有核验层 0 例未通过 vs 无核验层 64 例；合成透视压力集 30 例基线 20/30 未通过（如实公开）；22 个测试文件 133 条单测。
- 归档：[`docs/bench/v1.0.0.md`](./bench/v1.0.0.md) · 报告：`bench.md` / `bench-degraded.md` / `bench-perspective.md` / `bench-compare.md` · 时延：`perf.md`

## 路线（2 行）

- `1.0.0`（当前）：柱/折线/饼 Tier 0 全链路 + 核验 + 规则问答 + 可选 Tier 1 + 离线包 + 指标报告；版本固定不再递增。
- 1.0 后续（不递增版本号）：真实手机翻拍样本与透视校正、VoiceOver/TalkBack 人工走查、三设备真机、真实视障用户测试；更长期：6–10 类图、npm 内核发版、嵌入件与机构离线包。

## 链接

- GitHub：<https://github.com/ntars/chartear> · Pages：<https://ntars.github.io/chartear/> · 标签：`v1.0.0`
- 单文件：`pnpm build:single` → `apps/web/dist-single/chartear.html`（238.54 kB，可拷走离线用）
- 演示：[`docs/assets/demo.gif`](./assets/demo.gif)（10 秒动图）· [`docs/demo/chartear-demo-1.0.0.mp4`](./demo/chartear-demo-1.0.0.mp4)（约 1′37″ 脚本化录屏 + 合成旁白，视频底稿）
- 内核：[`docs/npm-kernel.md`](./npm-kernel.md)（8 个 `@chartear/*` 包 tarball 独立安装 demo；一行 iframe 嵌入示例 `examples/blank-embed.html`）

## 如实声明（未验证项）

真实手机翻拍/相机照片与透视校正、读屏软件人工走查（VoiceOver / TalkBack）、三设备真机 E2E、真实视障用户试用、Tier 1 真实 WebGPU 原始输出复测（受镜像 429/CORS 阻塞）尚未完成；390×844 为浏览器视口仿真，不是真机。所有未完成项记为「1.0 后续（不递增版本号）」。
