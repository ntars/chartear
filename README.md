[简体中文](./README.md) | [English](./README.en.md)

<div align="center">

  <h1>听图 · ChartEar</h1>

  [![license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)
  [![status](https://img.shields.io/badge/status-pre--alpha-orange?style=flat-square)](./CHANGELOG.md)
  [![node](https://img.shields.io/badge/node-%3E%3D22-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)

  **仓库描述**：听图 ChartEar：纯浏览器图表阅读器，为视障用户把图表转成可听、可摸、可问、可核验的信息。 | ChartEar: a browser-only chart reader for blind users — sonified, haptic, queryable and cross-verified.

  **话题标签**：`accessibility` `a11y` `assistive-technology` `blind` `low-vision` `screen-reader` `chart` `chart-reader` `data-visualization` `sonification` `haptics` `pwa` `offline-first` `web-accessibility` `typescript` `preact` `vite` `mit-license`

  **一句话定位**：纯浏览器运行的图表阅读器，为视障用户把图表转成可听、可摸、可问、可核验的结构化信息。

  [在线使用](https://ntars.github.io/chartear/) · [项目简介](#2-项目简介) · [核心特性](#4-核心特性) · [快速开始](#8-快速开始) · [已知问题与限制](#15-已知问题与限制) · [后续路线图](#17-后续路线图) · [开发手册](./docs/handbook.md) · [参与贡献](#18-参与贡献)

</div>

> **当前状态（2026-12-28）**：W1 演示版 + 骨架补齐 + 自动部署，版本 `1.0.0-alpha.3`。**柱状图 Tier 0 全链路已跑通**：上传或示例图 → 几何 + OCR → Chart-IR → 核验 → 首句播报 → 手指/键盘探索 → 规则问答，全部在浏览器内完成（示例图 5/5 柱数值一致，总耗时约 0.48s）。**骨架基础功能已补齐**：VLM 可插拔后端接口与静默回退、评测脚本（内置 6 例骨架样例集 → 7 项指标 → `docs/bench.md`）、设置面板（语速 / 停住延迟 / 仅基础模式，本机持久化）、JSON/HTML 报告导出、CI 工作流。**自动部署已接通**：push `main` 触发 GitHub Pages（<https://ntars.github.io/chartear/>，`.github/workflows/deploy-pages.yml`）；EdgeOne Pages 读取仓库根 `edgeone.json`，以根路径（`VITE_BASE=/`）构建。折线/饼图、真实 VLM 模型、中文 OCR、手机翻拍鲁棒性与浏览器 E2E 仍待实现，见第 15 章与 [CHANGELOG.md](./CHANGELOG.md)。

---

## 1. 项目名称与定位

| 项 | 内容 |
| --- | --- |
| 中文名 | 听图 |
| 英文名 | ChartEar（仓库与 npm 包前缀 `chartear`） |
| 项目类型 | 无障碍阅读器（PWA）与可复用内核（npm 包） |
| 面向谁 | 视障与低视力读者；以及需要让图表可被读屏理解的教师、编辑、数据工作者 |
| 产出 | Chart-IR 结构化对象、按整体到局部的语音播报、声音与触觉探索索引、带来源与置信度的核验结果 |
| 当前版本 | `1.0.0-alpha.3`（`package.json`），`1.0.0` 之前不发布 tag |
| 维护状态 | 活跃开发，单人维护（参赛期间为 3–5 人团队），只维护 `main` 单一主干 |
| 许可证 | MIT（见第 19 章） |
| 元数据 | 命名、仓库描述与话题见 [docs/naming.md](./docs/naming.md) |

---

## 2. 项目简介

图形是人类获取信息的重要方式，但视障人士目前只能依赖 AI 给出的一段概括文字，既无法自主探索细节，也无法判断读图结果是否可信。

我们开发一套在浏览器内完成全部推理的图形转译与自我验证系统。用户拍照或上传一张图，即可先听到整体描述，再用手指在屏幕上滑动：音高、声像和振动随位置与数值变化，手指停住即可读出该点数据，抬手后可随时语音提问、比较与定位。系统不依赖单一模型：文字识别、像素几何分析和程序计算三路独立提取数据，再由规则引擎交叉核验；出现冲突或无法确认的字段时，系统保留不确定性，明确告诉用户「哪些结论可以回答、哪些还需要确认」，并给出判断依据。

全部识别、核验与语音都在用户设备上完成，不上传图片、不需要服务器与注册，老年机和低端机也能扫码即用；多模态大模型作为按设备能力自动加载的增强层，而非必需项。

我们希望视障人士也能像明眼人一样：先了解整体，再关注局部，在不确定时知道该信什么，形成自己的判断；同时借此研究多模态 AI 在信息转译中的可靠性与可解释性。

> 以上四段为对外统一口径，同 [开发手册 §1.1](./docs/handbook.md)。

**适用场景**

- 数学、统计教材与试卷中的柱状图、折线图、饼图。
- 新闻、报告与论文中需要读出具体数值与趋势的图表截图或照片。
- 需要把图表内容嵌入教学、题库或网页供读屏用户访问的机构。

**不适用场景**

- 地图、流程图、数学公式、工程图、三维可视化：不在规划范围内，不会给出可靠结果。
- 需要账号、云同步、多人协作或在线编辑的功能：零服务器原则明确不支持。
- 需要审计级精度的财务、医疗决策：本项目的核验只说明「三路证据是否一致」，不构成专业审计或诊断意见。

**优势**

| 优势 | 说明 | 验证方式 |
| --- | --- | --- |
| 单一数据契约 | 所有模块只通过 Chart-IR v0.1 交换数据，字段带来源与置信度 | [packages/ir/src/schema.ts](./packages/ir/src/schema.ts)；`packages/ir/test/schema.test.ts` 7 条测试，2026-12-28 通过 |
| 零服务器静态形态 | 无后端、无账号、无 API Key，部署只需静态托管 | 仓库无服务端代码与后端依赖；`apps/web/dist` 为纯静态产物，`pnpm preview` 本地可访问 |
| 单文件离线包 | 可拷贝到 U 盘或内网共享，断网可用 | `pnpm build:single` 产出 `apps/web/dist-single/chartear.html`（2026-12-28 实测 165.21 kB，gzip 55.28 kB） |
| 分层降级设计 | Tier 0 只靠 OCR、几何与规则即可完整工作，大模型为可选增强 | [ADR-0002](./docs/adr/0002-tier0-without-vlm.md)；`detectTier()` 与 `describeChart()` 可插拔后端骨架已实现，真实模型待 W3 |

**局限**

| 局限 | 影响范围 | 临时规避方式 |
| --- | --- | --- |
| 折线图、饼图、中文 OCR 与 Tier 1 真实模型未实现 | 折线/饼图提示换图；中文标题与轴名不读；VLM 后端为空时静默走 Tier 0 | 用柱状图与数字/英文标签；体验设计见 [开发手册](./docs/handbook.md) |
| 尚无真实视障用户测试记录 | 手势、声音映射与话术均为设计假设 | 计划 W3 前邀请 2–3 位真实用户远程试用并记录 |
| 规划只覆盖柱状图、折线图、饼图 | 其他图型不在 1.0 范围 | 无；遇到不支持的图型应明确告知用户（规划行为） |
| 仅中文界面与中文播报 | 非中文用户不可用 | 无；英文及其他语言不在 1.0 范围 |
| 仅 `main` 单一主干，无并发分支 | 多人同时开发者需在建分支时自行协调 | 提交前在本地跑完整门禁，小步提交 |

---

## 3. 核心功能

当前版本（`1.0.0-alpha.3`）已可用功能（2026-12-28）：

- 上传或选择柱状图并播报整体：上传 PNG/JPG/SVG 或点示例图，约 0.5s 后播报图型、柱数、最高/最低与趋势。状态：已实现（柱状图；标题中文暂不识别）。
- 手指探索：在图上滑动，音高随数值、声像随横向位置变化；停住 450 ms 播报当前点；轻点钉住；键盘方向键 + 空格等价可用。状态：已实现（柱状图）。
- 文字提问：预设问句与输入框，返回带引用点的回答。状态：已实现（规则问答 10 类意图）。
- 自我核验：8 条规则输出通过/注意、冲突一句话解释与整体置信度；标签冲突图会报「图上标注是 30，按坐标轴量出来是 45，我更相信坐标轴」。状态：已实现（柱状图规则生效，其余标注不适用）。
- 核验报告导出：导出 Chart-IR JSON 与单文件可读 HTML（概览、核验、逐点表、规则明细）。状态：已实现最小骨架版（版式定稿待 W3）。
- 设置：朗读语速（0.8–2.0）、停住朗读延迟（300–800 ms）、仅基础模式，保存在本机 `localStorage`。状态：已实现（音高范围、语音通道、清空历史待 W3）。
- 评测脚本：`pnpm bench` 读取内置 6 例骨架样例集，计算 7 项指标与最差失败案例并写入 `docs/bench.md`。状态：骨架可用；300 张合成集与真实管线接入待 W3。
- 单文件离线包构建：`pnpm build:single` 产出单个 HTML（165.21 kB）。状态：构建可用；OCR 资源在 `public/ocr` 外部按需加载，不随单文件内联。

---

## 4. 核心特性

以下特性只列已落地的部分；三路提取中的 VLM 与后续扩展列为设计取舍，见第 5 章。

### 4.1 单一数据契约 Chart-IR v0.1

- **价值**：几何、OCR、VLM、核验、播报、前端六个模块只交换一种结构，避免字段口径不一导致的静默错误；每个点自带 `source` 与 `confidence`，让「这个数从哪来、多可信」成为数据本身的一部分，而不是事后补充的说明。
- **实现方式**：`@chartear/ir` 用 zod 4 定义严格对象 schema（`ChartIRSchema`）并导出 `parseChartIR()`、`safeParseChartIR()`、`checkInvariants()`；语义不变量检查刻度 pixel 严格单调、每个系列的 `points[].index` 从 0 连续递增。
- **差异化**：ChartQA、PlotQA 等数据集给出的是问答对，Vega-Lite 等图形语法描述的是绘图意图；Chart-IR 描述的是「从一张位图里测出来的读数及其证据」，字段面向不确定性与冲突，而非面向重绘。
- **证据**：[packages/ir/src/schema.ts](./packages/ir/src/schema.ts)、[packages/ir/test/schema.test.ts](./packages/ir/test/schema.test.ts)；`pnpm test` 中 7 条 schema 测试通过（2026-12-28）。

### 4.2 零服务器、纯静态构建

- **价值**：不必运行服务器或申请 API Key，机构可把产物放到任意静态托管、内网目录或 U 盘；没有服务端即没有图片上传与服务器成本，隐私承诺可被审计。
- **实现方式**：Vite 静态构建；`pnpm build` 生成带 Service Worker 的 PWA（`apps/web/dist`），`pnpm build:single` 通过 `vite-plugin-singlefile` 内联全部脚本与样式，生成单个 `chartear.html`。
- **差异化**：Seeing AI、Lookout、Be My Eyes 等视觉辅助应用把图片发往云端，离线不可用；本项目把推理放在浏览器内，断网时仍可运行基础档。
- **证据**：`pnpm build` 2026-12-28 产出 PWA（预缓存 8 项 / 99.51 KiB）；`pnpm build:single` 产出 100.87 kB 单文件；仓库内无服务端代码。

### 4.3 可访问性写入入口页基线

- **价值**：读屏用户拿到链接即可定位标题、说明与按钮状态，不会落到一个只有图片和空白的页面；状态变化通过 `role="status"` 播报。
- **实现方式**：语义化 `main`、`header`、`section`、`h1`/`h2`、`aria-labelledby`、`aria-describedby`，按钮使用原生 `button`、焦点样式可见，状态变化通过 `role="status"`/`role="alert"` 播报。
- **差异化**：多数同类原型把可访问性留到末尾补齐；本项目把无障碍语义作为入口页的第一版内容，后续组件在 [开发手册 §19](./docs/handbook.md) 的验收清单下扩展。
- **证据**：[apps/web/src/app.tsx](./apps/web/src/app.tsx)、[apps/web/index.html](./apps/web/index.html)；`pnpm dev` 后页面标题为「听图 ChartEar」，状态说明可被读屏读出。

### 4.4 分层降级，硬件门槛可选

- **价值**：低端手机与老浏览器不因缺少 WebGPU 被拒之门外；设备有算力时才加载多模态模型，避免把所有用户都绑在大模型上。
- **实现方式**：`detectTier()` 检测 WebGPU 能力，无 WebGPU 返回 `tier0`，有则规划为 `tier1`；Tier 0 路径设计为 OCR、像素几何与规则的组合，不依赖大模型。
- **差异化**：浏览器内 VLM 方案（transformers.js 类）通常默认用户有较好显卡与网络；本项目把 VLM 定义为增强层而非必需层。
- **证据**：[packages/extract-vlm/src/index.ts](./packages/extract-vlm/src/index.ts) 与 [ADR-0002](./docs/adr/0002-tier0-without-vlm.md)；Tier 0 提取、播报、探索与核验已可用；VLM 完成可插拔后端与静默回退骨架（W3 接入真实模型）。

---

## 5. 设计细节与工程取舍

### 5.1 为什么做成纯浏览器，而不是服务端或本地主机

- **场景**：视障用户可能使用低端手机、老旧系统或不稳定网络；无障碍产品若要求额外硬件或持续在线服务，会把最需要帮助的人排除在外。
- **处理方式**：全部页面与推理在浏览器内完成，仓库不含服务端；图片不出设备；不设账号与计费。
- **原因**：服务器需要持续运维与费用，还会引入图片上传的隐私问题；本地主机模式要求用户自备电脑，不符合「人人可用、开箱即用」。详见 [ADR-0001](./docs/adr/0001-browser-only-zero-server.md)。

### 5.2 为什么 Tier 0 不依赖多模态大模型

- **场景**：柱状图、折线图、饼图的大部分信息是刻度、几何位置与标签文本，可被 OCR 与像素分析稳定读出。
- **处理方式**：Tier 0 用 OCR、几何与规则完成全流程；多模态模型只在设备支持 WebGPU 且需要处理复杂图或自由问答时懒加载。
- **原因**：把基础能力寄托在浏览器加载数十 MB 至数 GB 的权重上，会使首屏时延与机型覆盖不可控；且模型「说错一个数字」时缺少交叉证据。详见 [ADR-0002](./docs/adr/0002-tier0-without-vlm.md)。

### 5.3 为什么用 monorepo 分 8 个包

- **场景**：内核（IR、核验、播报、三路提取、媒体映射、评测）需要能独立测试和单独发布，前端又要与内核同步演进。
- **处理方式**：pnpm workspace，`apps/web` 为应用，`packages/*` 为 8 个包，根目录统一管理 TypeScript、Vitest、ESLint、Prettier。
- **原因**：单一仓库便于共享契约与一次提交完成跨包改动；分包的 `exports` 边界防止前端直接依赖提取内部实现。详见 [ADR-0003](./docs/adr/0003-monorepo-skeleton.md)。

### 5.4 为什么只维护 `main` 单一主干

- **场景**：1–5 人小团队、25 天赛程，分支越多合并与同步成本越高。
- **处理方式**：所有提交直接进入 `main`，提交前本地跑 `pnpm test`、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。
- **原因**：小团队的分支隔离收益低于同步成本；单一主干让每次提交都可部署、可对比。

### 5.5 为什么 TypeScript 固定在 6.0.x

- **场景**：npm 上 TypeScript 最新主版本为 7.x，但 `typescript-eslint` 的 peer 约束为 `<6.1.0`。
- **处理方式**：根 `package.json` 使用 `typescript: ^6.0.3`（解析为 6.0.x）。
- **原因**：在保持 `strict` 类型检查的同时避免 ESLint 与编译器版本不兼容；待 typescript-eslint 放开约束后再评估升级。

### 5.6 为什么手册与代码同仓

- **场景**：产品定义、Chart-IR、核验规则、评测指标与排期需要反复被代码、提交说明和评审材料引用。
- **处理方式**：`docs/handbook.md` 作为唯一总纲随代码提交，决策另写 `docs/adr/NNNN-*.md`。
- **原因**：文档与代码分开存放会各自漂移；同仓后文档改动进入同一提交历史，评审可追溯。

---

## 6. 技术栈与依赖清单

| 类别 | 技术或组件 | 版本约束 | 用途 |
| --- | --- | --- | --- |
| 运行时 | Node.js | `>=22`（实测 v22.23.4） | 开发、构建、测试 |
| 包管理 | pnpm | `12.31.0`（`packageManager` 固定） | workspace 依赖与脚本入口 |
| 语言 | TypeScript | `^6.0.3`（6.0.x），`strict` | 全部源码 |
| 构建 | Vite | `^8.4.6` | 开发服务器与生产构建 |
| UI | Preact | `^11.3.0` | 入口页与后续前端 |
| PWA | vite-plugin-pwa | `^2.0.0` | Service Worker 与 manifest |
| 单文件 | vite-plugin-singlefile | `^2.3.4` | 离线单 HTML |
| 数据校验 | zod | `^4.6.7` | Chart-IR schema |
| 测试 | Vitest | `^5.1.2` | 单元测试（11 文件 37 测试） |
| 静态检查 | ESLint `^10.17.0`、typescript-eslint `^8.77.0`、Prettier `^3.10.3` | 按根 `package.json` | lint 与格式 |
| 脚本执行 | tsx | `^4.23.16` | 运行 `scripts/*.ts` |
| 类型定义 | @types/node | `^26.6.12` | Node API 类型 |

构建预设：`@preact/preset-vite ^2.10.6`（见 `apps/web/package.json`）。第三方依赖许可证与版权明细见 [THIRD-PARTY.md](./THIRD-PARTY.md)。

---

## 7. 安装与部署

环境要求：Node.js `>=22`，corepack（随 Node 22 分发，用于启用 pnpm `12.31.0`）。

```bash
corepack enable
pnpm install
```

验证安装：

```bash
pnpm test
```

预期输出（2026-12-28 实测）：

```text
 Test Files  11 passed (11)
      Tests  37 passed (37)
```

升级：`git pull && pnpm install`。卸载：删除本仓库目录（本项目不做全局安装）。

### 7.1 自动部署（push `main` 即发布）

| 目标 | 触发 | 配置 | 访问路径 | 构建 |
| --- | --- | --- | --- | --- |
| GitHub Pages | push `main` 或手动运行 `Deploy Pages` | `.github/workflows/deploy-pages.yml` | `https://ntars.github.io/chartear/` | `pnpm fetch:ocr` → `pnpm build`（默认 base `/chartear/`）→ 上传 `apps/web/dist` |
| EdgeOne Pages（Makers） | 控制台导入 Git 仓库后，push `main` 自动触发 | 仓库根 `edgeone.json` | 项目默认域名（根路径 `/`） | `pnpm fetch:ocr && VITE_BASE=/ pnpm build` → 输出 `apps/web/dist` |

- **GitHub Pages 首次启用**：仓库 Settings → Pages → Source 选 `GitHub Actions`（工作流里的 `configure-pages` 也会尝试自动开启）；之后每次 push `main` 自动构建发布，无需再操作。
- **EdgeOne Pages 首次启用**：控制台创建项目 → 导入 Git 仓库 → 选 `ntars/chartear`、生产分支 `main`；安装/构建/输出目录由 `edgeone.json` 覆盖（Node `22.21.1`、全局安装 pnpm `12.31.0`、`pnpm fetch:ocr && VITE_BASE=/ pnpm build`、输出 `apps/web/dist`），无需在控制台另填。之后 push `main` 自动触发。
- **基路径**：根域名部署用 `VITE_BASE=/` 构建，`index.html` 资源引用、Service Worker 作用域、manifest `start_url` 与 OCR 资源路径都跟随 base；项目页部署默认 `/chartear/`，无需设置。
- **OCR 资源准备**：`pnpm fetch:ocr` 把 `tesseract.js` 的 worker 与 wasm 核心从本地 `node_modules` 复制到 `apps/web/public/ocr`（离线、可复现），仅 `eng.traineddata.gz` 联网下载（3 个镜像回退 + gzip 校验，重复运行跳过有效文件）。OCR 资源不入库、不进 Service Worker 预缓存，随 `dist/ocr/` 一起发布。
- **本地验证**：`pnpm build && pnpm preview` 后访问 `http://localhost:4173/chartear/`；`VITE_BASE=/ pnpm build && VITE_BASE=/ pnpm preview` 模拟根路径部署。
- **离线分发**：`pnpm build:single` 产出 `apps/web/dist-single/chartear.html`，可直接拷贝或在任意静态目录打开（不含 OCR 资源）。两种分发方式都不需要容器或后端。

---

## 8. 快速开始

### 8.1 本地运行入口页

启动开发服务器，打开页面后可见标题「听图 ChartEar」、上传/示例图入口、设置面板（语速、停住延迟、仅基础模式）与隐私说明。

首次运行前先下载本地 OCR 资源（worker、WASM 核心、eng 语言包，约 8.6 MB，共 4 个文件，已 gitignore）：

```bash
pnpm fetch:ocr
```

```bash
pnpm dev
```

打开页面后点「听示例图（柱状图）」，数秒内会出现识别结果、探索画布、核验面板、问答与逐点数据表。预期终端输出（2026-12-28 实测）：

```text
  VITE v8.4.6  ready in 315 ms

  ➜  Local:   http://127.0.0.1:5199/
```

### 8.2 调用 Chart-IR 契约

运行最小示例：构造一份柱状图 Chart-IR，经 zod 结构校验与语义不变量检查后打印摘要（图型、点数、不变量违反数）。

```bash
pnpm demo:ir
```

预期输出：

```text
bar 2 0
```

示例源码为 [scripts/demo-ir.ts](./scripts/demo-ir.ts)。

### 8.3 运行评测骨架

```bash
pnpm bench
```

读取内置 6 例骨架样例集（`packages/bench/datasets/skeleton/cases.json`），计算分类准确率、结构匹配率、数值误差、冲突召回/误报、问答准确率并写入 `docs/bench.md`；`--no-write` 只打印不写文件，`--dataset <目录>`、`--out <文件>`、`--limit <n>` 可覆盖默认值。骨架阶段读取预存预测，不代表真实识别准确率。

---

## 9. 配置说明

构建期只有一个环境变量；其余行为由构建命令与 `apps/web/vite.config.ts` 决定。无运行时配置键。

| 环境变量 | 默认值 | 作用 | 示例 |
| --- | --- | --- | --- |
| `VITE_BASE` | 构建/预览 `/chartear/`；开发 `/`；单文件 `./` | 站点部署基路径，决定资源引用、Service Worker 作用域、manifest `start_url` 与 OCR 资源路径 | `VITE_BASE=/ pnpm build`（根域名部署，如 EdgeOne Pages） |

| 构建模式 | 命令 | 产物 | 路径基准 |
| --- | --- | --- | --- |
| PWA（项目页） | `pnpm build` | `apps/web/dist/` | `/chartear/` |
| PWA（根路径） | `VITE_BASE=/ pnpm build` | `apps/web/dist/` | `/` |
| 单文件 | `pnpm build:single` | `apps/web/dist-single/chartear.html` | `./` |
| 开发 | `pnpm dev` | 内存服务 | `/` |

配置优先级：`VITE_BASE` 环境变量 > 构建模式默认值。热更新：不支持；后续引入配置项（如核验阈值、模型清单）时在此登记键名、默认值与优先级。

---

## 10. API 或模块说明

唯一已可用模块为 `@chartear/ir`。

```ts
import { parseChartIR, safeParseChartIR, checkInvariants } from "@chartear/ir";
import type { ChartIR, IrInvariantIssue } from "@chartear/ir";

parseChartIR(input: unknown): ChartIR;
safeParseChartIR(input: unknown): { success: boolean; data?: ChartIR; error?: ZodError };
checkInvariants(ir: ChartIR): IrInvariantIssue[];
```

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `input` | `unknown` | 是 | 待校验的 Chart-IR 对象 |
| `ir` | `ChartIR` | 是 | 已通过结构校验的实例 |

返回值：`parseChartIR` 返回校验通过的 `ChartIR`；`safeParseChartIR` 返回 zod 安全解析结果（只做结构与字段范围校验，**不**包含语义不变量）；`checkInvariants` 返回不变量问题数组，空数组表示通过。当前不变量两条：刻度 `pixel` 严格单调、每个系列 `points[].index` 从 0 连续递增。

错误标识：

| 错误标识 | 含义 | 处理方式 |
| --- | --- | --- |
| `ZodError` | 结构不符合 `ChartIRSchema`（缺字段、类型错、多余字段、超范围） | 按 `error.issues` 的路径定位字段 |
| `Chart-IR 不变量失败` | `parseChartIR` 的语义不变量检查失败，消息内含路径与原因 | 读取消息中的 `path` 与原因，修正 IR |
| 模块降级（空结果 / `ocrError`） | 后端未提供或调用失败（如 VLM 无后端、OCR 失败） | VLM 返回 `{ readings: [] }`；OCR 失败降级为仅几何并在结果中给出 `ocrError` |

调用示例：

```ts
import { checkInvariants, parseChartIR } from "@chartear/ir";

const ir = parseChartIR({
  version: "0.1",
  id: "demo-bar",
  source: { imageHash: "sha256:demo", width: 640, height: 400 },
  chartType: "bar",
  typeConfidence: 0.9,
  series: [],
  verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.9 },
});

console.log(ir.chartType, checkInvariants(ir).length); // bar 0
```

完整可运行版本见 [scripts/demo-ir.ts](./scripts/demo-ir.ts)（`pnpm demo:ir`）。限流与配额：无（本地纯函数库）。

各模块状态（2026-12-28，`1.0.0-alpha.3`）：`@chartear/ir`、`@chartear/verify`、`@chartear/narrate`、`@chartear/extract-geo`、`@chartear/extract-ocr`、`@chartear/media` 已具备柱状图真实实现；`@chartear/extract-vlm` 为骨架（`detectTier` + `describeChart` 可插拔后端，无后端/调用失败静默返回空结果，输出归一化且置信度封顶 0.6）；`@chartear/bench` 为骨架（`runBench` 读取 `cases.json` 样例集、计算 7 项指标、生成 Markdown 报告，`pnpm bench` 可运行）。接口签名以各包 `src/index.ts` 为准，完整规划见 [开发手册 §11–§14](./docs/handbook.md)。

---

## 11. 目录结构

```text
chartear/
├── apps/web/                    # PWA（Vite + Preact）：上传、探索、问答、核验、设置、导出
│   ├── public/samples/          # 自制示例图 bar.svg / line.svg / pie.svg（MIT）
│   └── src/{ui,explore,qa,verify,settings,export}/  # 界面封装、设置与导出骨架
├── packages/
│   ├── ir/                      # Chart-IR v0.1 schema + 不变量 + fuseBarChart + 单测
│   ├── verify/                  # 8 条规则 + 置信度聚合 + 冲突话术 + 单测
│   ├── narrate/                 # 中文模板：overview / point / answer + 单测
│   ├── extract-geo/             # 柱状图像素几何（饱和度分割 + 连通域）+ 单测
│   ├── extract-ocr/             # Tesseract.js 本地 OCR + 数字解析 + 单测
│   ├── extract-vlm/             # 骨架：detectTier + describeChart 可插拔后端 + 单测
│   ├── media/                   # WebAudio 音高/声像/脉冲 + 探索器 + 单测
│   └── bench/                   # 骨架：数据集加载 / 指标 / 报告 + CLI + 样例集 + 单测
├── docs/
│   ├── handbook.md              # 开发手册 v0.3（唯一总纲）
│   ├── bench.md                 # 评测报告骨架基线（pnpm bench 生成）
│   ├── naming.md                # 命名、仓库描述与话题口径
│   └── adr/                     # 架构决策记录（0001–0003）
├── scripts/                     # demo-ir.ts、fetch-ocr-assets.mjs 与脚本说明
├── .github/                     # Issue 模板与 CI 工作流（ci.yml）
├── CHANGELOG.md / THIRD-PARTY.md / SECURITY.md / CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
└── LICENSE                      # MIT
```

---

## 12. 性能表现

运行时性能目前只有无头浏览器下柱状图示例的端到端计时；折线/饼图、中文 OCR 与移动真机时延尚未测量，不填估算值。以下为当前可复现的构建、测试与评测测量。

测试环境：Apple M5 Max、macOS（darwin）、Node.js v22.23.4、pnpm 12.31.0；日期 2026-12-28。

测试方法：`pnpm test`、`pnpm build`、`pnpm build:single`、`pnpm bench`，读取 Vite 输出与目录大小。

| 指标 | 数值 | 对比基线 |
| --- | --- | --- |
| 单元测试 | 11 个文件 / 37 条测试全部通过 | 无 |
| 单文件离线包 | `chartear.html` 165.21 kB（gzip 55.28 kB） | 无 |
| PWA 预缓存 | 8 项 / 161.70 KiB（OCR 资源不入预缓存） | 无 |
| 单文件构建耗时 | 62 ms（Vite 输出） | 无 |
| 示例图端到端 | 总耗时 475–488 ms（几何 ~270 ms、OCR ~200 ms、融合核验 ~3 ms；M5 Max 无头 Chrome，含 Worker 首次加载） | 首句 ≤ 3s 目标 |
| 评测骨架 | 6 例样例集生成 `docs/bench.md`（7 项指标 + 3 条失败案例；样例数据，非正式指标） | 无 |

瓶颈分析：单文件产物 165.21 kB 仍远低于 500 kB 的首屏 JS 预算；主要运行时开销是 OCR 首次加载 Worker 与 WASM。调优建议：按 [开发手册 §21](./docs/handbook.md) 的包体预算跟踪中文 OCR（RapidOCR/ONNX）与模型加载对首屏的影响。

---

## 13. 安全与隐私

数据收集与存储：当前版本不收集、不上传、不保存任何图片、文本或个人信息；没有账号、Cookie、分析脚本或遥测；仓库不包含服务端组件。

传输加密：应用自身不发起网络请求（依赖与示例图随构建产物分发）；由部署方通过 HTTPS 提供静态站点即可。

权限模型：当前版本不申请任何浏览器权限。相机或文件选择权限在 W1 接入上传时按需申请，仅用于本次识别。

已知风险：W1 起将在浏览器内解析外部图片，畸形图片可能导致解析失败或内存占用升高，计划限制输入尺寸与处理超时；依赖供应链风险通过 `pnpm-lock.yaml` 锁定版本并在新增依赖时登记到 [THIRD-PARTY.md](./THIRD-PARTY.md)。

漏洞上报渠道：通过 GitHub Security Advisories 私密上报，流程见 [SECURITY.md](./SECURITY.md)。

---

## 14. 兼容性说明

| 维度 | 支持范围 | 验证状态 |
| --- | --- | --- |
| 操作系统（开发与构建） | macOS、Linux、Windows | macOS 已验证（2026-12-28）；Linux、Windows 未验证 |
| Node.js | `>=22` | v22.23.4 已验证；其他 22.x 未验证 |
| 包管理 | pnpm `12.31.0` | 已验证 |
| 浏览器（构建产物） | 支持 ES2022 的现代浏览器（近两年的 Chrome、Edge、Safari、Firefox） | 仅无头 Chrome（桌面）验证；Safari/Firefox 与移动端未验证，W3 建立三设备 E2E 矩阵 |
| 读屏软件 | VoiceOver（iOS、macOS）、TalkBack（Android） | 未验证；验收清单见开发手册 §19 |
| 数据库 | 不适用 | 无服务端与数据库 |

明确不支持：Internet Explorer；不支持 WebAssembly 的旧版浏览器（具体版本下限待 W1 实测后确定）；无 WebGPU 的设备不会启用 Tier 1 增强（按设计降级为 Tier 0，而非不可用）。

---

## 15. 已知问题与限制

**已知问题**

| 问题描述 | 影响范围 | 临时规避方案 | 跟踪链接 |
| --- | --- | --- | --- |
| 仅识别柱状图（彩色/深色实心竖柱）；折线、饼图会提示换图 | 图型范围 | 用柱状图；折线/饼图在 W2 计划中 | [issues](https://github.com/ntars/chartear/issues) |
| OCR 仅加载 eng 语言包（数字/年份/刻度可读）；中文标题、中文轴标签不识别，标题字段为空 | 主题与轴名 | 无；中文识别待换 RapidOCR 或加语言包后补 | [issues](https://github.com/ntars/chartear/issues) |
| 单文件 `chartear.html` 不含 OCR 资源，单独拷走时只能降级为几何（无数值） | 离线分发 | 连同 `ocr/` 目录一起拷贝；或部署完整 `dist/` | [issues](https://github.com/ntars/chartear/issues) |
| `pnpm bench` 骨架阶段只跑内置 6 例样例集（预存预测），指标不代表真实识别准确率 | 评测口径 | 用 `--dataset <目录>` 指向自定义数据集；真实合成集与管线接入待 W3 | [issues](https://github.com/ntars/chartear/issues) |
| 无浏览器端到端测试；CI 只做静态门禁（类型、lint、格式、单测、构建、bench 骨架） | 回归验证 | 提交前本地运行 `pnpm test`、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm build` | [issues](https://github.com/ntars/chartear/issues) |
| Tier 1 VLM 只有接口与回退骨架，未接真实模型 | 增强能力 | 保持 Tier 0 使用；模型接入待 W3 | [issues](https://github.com/ntars/chartear/issues) |

**当前限制**

界面与播报只支持中文；当前只支持柱状图（折线、饼图规划中）；OCR 仅数字/英文，中文标题与轴名不读；设置只保存在本机浏览器，不同步；导出为本地生成的最小版式文件；核验结果只表示多路证据是否一致，不构成专业结论。

**未实现功能**

| 功能 | 状态说明 | 计划状态 |
| --- | --- | --- |
| 折线图、饼图几何与探索 | 未实现；按排期在 W2 | 已排期（W2） |
| 中文标题/轴名 OCR（RapidOCR 或语言包） | 未实现；当前仅 Tesseract eng 语言包 | 已排期（W3） |
| 手机翻拍鲁棒性（倾斜/反光/低清） | 未实现；按排期在 W2–W3 | 已排期（W3） |
| Tier 1 多模态模型懒加载 | 仅完成可插拔后端接口与静默回退骨架，真实模型未接 | 已排期（W3） |
| 合成集与指标脚本 | 骨架已建（6 例样例集 + 指标计算 + 报告 + CLI）；300 张合成集与真实管线未接 | 已排期（W3） |
| 核验报告导出 | 最小 JSON/HTML 导出已建；版式定稿与历史归档未做 | 已排期（W3） |
| 浏览器端到端测试与 CI | CI 静态门禁已建（`.github/workflows/ci.yml`）；浏览器 E2E 未建 | 已排期（W4） |

---

## 16. 更新日志

版本变更遵循语义化版本与 Keep a Changelog 结构，完整记录见 [CHANGELOG.md](./CHANGELOG.md)。

---

## 17. 后续路线图

> 下列内容为计划项，非交付承诺；实际范围与时间以发布记录为准。计划对应 [开发手册 §22](./docs/handbook.md) 的周次。

| 计划项 | 状态 | 目标版本 |
| --- | --- | --- |
| 阶段 0：monorepo 骨架、Chart-IR v0.1、入口页、PWA 与单文件构建 | 已完成 | 1.0.0-alpha.0 |
| 柱状图 Tier 0 全链路（上传 → 几何与 OCR → Chart-IR → 首句播报 → 探索 → 核验 → 规则问答） | 已完成（W1 演示版） | 1.0.0-alpha.1 |
| 骨架补齐：VLM 后端接口、bench 脚本、设置、JSON/HTML 导出、CI 工作流 | 已完成 | 1.0.0-alpha.2 |
| 自动部署：GitHub Pages 工作流、EdgeOne `edgeone.json`、`VITE_BASE` 可配置基路径、可复现 OCR 资源准备 | 已完成 | 1.0.0-alpha.3 |
| 折线图与饼图、核验规则 v1 细化、导出定稿 | 未开始 | 1.0.0-alpha.4 |
| Tier 1 模型懒加载、读屏全流程验收、合成集跑分 | 未开始 | 1.0.0-alpha.5 |
| 单文件离线包完整功能、三设备 E2E、指标报告 | 未开始 | 1.0.0-alpha.6 |
| 3 类图完整、核验与问答、读屏验收通过、公开部署 | 未开始 | 1.0.0 |

---

## 18. 参与贡献

- 开发环境搭建：Node.js `>=22`，执行 `corepack enable && pnpm install`；详见 [CONTRIBUTING.md](./CONTRIBUTING.md)。
- 分支模型：只维护 `main` 单一主干，不建 `feat/*`、`fix/*`、`develop` 等工作分支。
- 提交规范：Conventional Commits，例 `feat(verify): 柱状图刻度线性自检`。
- PR 要求：一次只做一件事；`pnpm test`、`pnpm typecheck`、`pnpm lint`、`pnpm format:check` 全部通过；涉及产品规则或数据契约的改动同步更新 `docs/handbook.md` 或新增 ADR。
- 行为准则：见 [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)。
- Issue 模板：见 [.github/ISSUE_TEMPLATE/](./.github/ISSUE_TEMPLATE/)。

---

## 19. 许可证

Copyright © 2026 ChartEar contributors. Licensed under MIT.

本项目采用 MIT 许可证，全文见 [LICENSE](./LICENSE)。模型权重沿用其各自许可证（见开发手册附录 C）。

---

## 20. THIRD-PARTY.md 合规声明

本项目使用第三方组件，其许可证与版权信息摘要见 [THIRD-PARTY.md](./THIRD-PARTY.md)。本章不替代 THIRD-PARTY.md 文件。

---

## 文档

- [开发手册 `docs/handbook.md`](./docs/handbook.md) —— 产品定义、交互规范、Chart-IR、三路提取、核验规则、评测体系、排期与分工（唯一总纲）
- [命名与元数据 `docs/naming.md`](./docs/naming.md) —— 仓库名、仓库描述、话题与版本口径
- [架构决策记录](./docs/adr/) —— ADR-0001 纯浏览器零服务器、ADR-0002 Tier 0 不依赖大模型、ADR-0003 monorepo 骨架
- [贡献指南](./CONTRIBUTING.md) · [变更日志](./CHANGELOG.md) · [安全政策](./SECURITY.md) · [行为准则](./CODE_OF_CONDUCT.md) · [第三方声明](./THIRD-PARTY.md)
- 其他语言版本：[English](./README.en.md)
