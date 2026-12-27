<div align="center">

  <h1>听图 · ChartEar</h1>

  [![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)
  [![Status: pre-alpha](https://img.shields.io/badge/status-pre--alpha-orange?style=flat-square)](#路线图)

  **图表的屏幕阅读器。**

  纯浏览器运行 · 零服务器 · 零账号 · 无安装 · 无硬件门槛 · 图片不出设备

  [开发手册](./docs/handbook.md) · [ADR](./docs/adr/) · [贡献指南](./CONTRIBUTING.md)

</div>

## 这是什么

对普通人来说，一张图表是「看」出来的；对视障用户来说，它是一张没有文字可读的图。

现有读屏工具能念出文字，却念不出**柱子的高度、折线的拐点、坐标轴的刻度**。现有视觉辅助工具（Seeing AI、Lookout、Be My Eyes 等）只能「一次性描述整张图」，不能逐点探索、不能追问、更不能说明「这个数为什么可信」。

**ChartEar 把一张图表变成可听、可摸、可问、可核验的结构化对象**：

1. 上传或拍摄一张图表 → 约 3 秒内语音播报整体（图类型、主题、最大/最小、趋势）；
2. 手指在图上滑动 → 音高映射数值，左/右声道映射位置，命中数据点短振动；停住 0.45 秒自动朗读；
3. 自然语言提问（「哪一年最高」「涨了多少」「哪些数你不确定」）→ 带来源的回答；
4. **自我核验**：几何、OCR、VLM 三路独立提取互相校验，冲突与不确定主动说出，并给出置信度与依据。

## 三条不可让步的原则

1. **不挑设备**：无服务器、无账号、无安装、无 GPU 要求；纯浏览器，最低档不依赖大模型也能完整工作。
2. **先说整体再讲局部**：先概览后探索，尊重用户的自主选择，不做「AI 替你下结论」。
3. **可信可核验**：每个数字都带来源、方法与置信度；冲突要明说，不猜、不圆场。

## 产品形态

| 交付物 | 形态 | 说明 |
|---|---|---|
| 主产品 | 静态 PWA（Vite） | 扫码 / 点链接即用；可添加到主屏 |
| 离线包 | 单文件 HTML | 拷 U 盘、内网共享、完全断网可用 |
| 嵌入件 | `<chart-reader>` Web Component | 课件、题库、图表网站一行引入 |
| 内核 | npm 包：`@chartear/ir`、`@chartear/verify`、`@chartear/narrate` | MIT 开源，第三方可单用 |

硬约束：**零后端、零账号、零 API Key、零费用；图片不出设备；首次加载后断网可用。**

## 路线图

**当前状态：阶段 0 骨架已建（2026-12-28）** —— monorepo（`apps/web` + 8 个包）、Chart-IR v0.1 schema 与不变量、入口页、PWA 与单文件构建均已可跑；业务模块为带契约的 TODO 桩，按 W1–W4 实现。

| 周 | 日期 | 交付（DoD） |
|---|---|---|
| W1 | 12/28–1/3 | 脚手架 + Chart-IR + 示例图；柱状图 Tier 0 全链路（上传 → OCR/几何 → IR → 首句 TTS）；探索原型能出声 |
| W2 | 1/4–1/10 | 折线 / 饼图；核验规则 v1 + 冲突面板；规则问答 6 类 |
| W3 | 1/11–1/17 | Tier 1 VLM 懒加载；VoiceOver + TalkBack 全流程；合成集 300 张跑分；故障图召回 |
| W4 | 1/18–1/21 | 单文件离线包；三设备 E2E；数据报告；Demo 视频；提交 |

25 天参赛排期与长期路线见 [开发手册 §22/§26](./docs/handbook.md)。

## 仓库结构

```
chartear/
├─ apps/web/                 # PWA（Vite + Preact），入口骨架 + public/samples 自制示例图
├─ packages/
│  ├─ ir/                    # ✅ Chart-IR v0.1 schema + 不变量 + 单测
│  ├─ verify/                # TODO 桩：8 条规则 id 已定，verify() 待 W2
│  ├─ narrate/               # TODO 桩：overview / point / answer 待 W1–W2
│  ├─ extract-geo/           # TODO 桩：extractGeometry 待 W1
│  ├─ extract-ocr/           # TODO 桩：runOcr / parseNumberText 待 W1
│  ├─ extract-vlm/           # TODO 桩：detectTier 已实现；describeChart 待 W3
│  ├─ media/                 # TODO 桩：映射常量已定；createExplorer 待 W1
│  └─ bench/                 # TODO 桩：runBench / CLI 待 W2–W3
├─ docs/
│  ├─ handbook.md            # 开发手册（产品/技术/验收的唯一依据）
│  └─ adr/                   # 架构决策记录
├─ scripts/                  # 辅助脚本（release / 许可校验 / 模型清单，待 W3–W4）
├─ CONTRIBUTING.md
└─ LICENSE                   # MIT
```

## 开发

```bash
pnpm i               # 安装（corepack enable 后 pnpm 12.31.0）
pnpm dev             # 本地 http://localhost:5173
pnpm test            # Vitest（当前 7 文件 / 16 测试）
pnpm typecheck       # tsc --noEmit
pnpm lint            # ESLint
pnpm format:check    # Prettier
pnpm build           # 常规 PWA 构建 → apps/web/dist（base=/chartear/）
pnpm build:single    # 单文件离线包 → apps/web/dist-single/chartear.html
```

约定：只用 `main` 单一主干；Conventional Commits；重要决策写 ADR（见 [ADR-0003](./docs/adr/0003-monorepo-skeleton.md)）。

## 文档

- [开发手册 `docs/handbook.md`](./docs/handbook.md) —— 项目总纲（v0.2，26 章 + 4 附录）：定位与背景、最终目标与成功判据、意义与作用、面向谁、亮点与反套壳、交互规范、架构与模块拆解、Chart-IR 规范、三路提取、核验与置信度、分档、技术栈、评测体系、按日排期、分工协作、参赛策略、风险、路线图
- [ADR-0001 纯浏览器 / 零服务器](./docs/adr/0001-browser-only-zero-server.md)
- [ADR-0002 Tier 0 不依赖大模型](./docs/adr/0002-tier0-without-vlm.md)
- [ADR-0003 Monorepo 骨架与工具链约定](./docs/adr/0003-monorepo-skeleton.md)

## 许可

代码 [MIT](./LICENSE) © 2026 ChartEar contributors；文档 CC BY 4.0。模型权重沿用各自许可（见手册附录 C）。
