[简体中文](./README.md) | [English](./README.en.md)

<div align="center">

  <h1>听图 · ChartEar</h1>

  [![license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)
  [![status](https://img.shields.io/badge/status-1.0.0-brightgreen?style=flat-square)](./CHANGELOG.md)
  [![node](https://img.shields.io/badge/node-%3E%3D22-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)

  **仓库描述**：听图 ChartEar：纯浏览器图表阅读器，为视障用户把图表转成可听、可摸、可问、可核验的信息。 | ChartEar: a browser-only chart reader for blind users — sonified, haptic, queryable and cross-verified.

  **话题标签**：`accessibility` `a11y` `assistive-technology` `blind` `low-vision` `screen-reader` `chart` `chart-reader` `data-visualization` `sonification` `haptics` `pwa` `offline-first` `web-accessibility` `typescript` `preact` `vite` `mit-license`

  **一句话定位**：纯浏览器运行的图表阅读器，为视障用户把图表转成可听、可摸、可问、可核验的结构化信息。

  [在线使用](https://ntars.github.io/chartear/) · [1 页说明](./docs/one-pager.md) · [项目说明](./PROJECT.md) · [项目简介](#2-项目简介) · [核心特性](#4-核心特性) · [快速开始](#8-快速开始) · [已知问题与限制](#15-已知问题与限制) · [后续路线图](#17-后续路线图) · [开发手册](./docs/handbook.md) · [每周进度](./docs/weekly/) · [参与贡献](#18-参与贡献)

</div>

<div align="center">

  ![听图 ChartEar 演示：示例柱状图 → 概览 → 探索 → 提问 → 核验](./docs/assets/demo.gif)

  <sub>演示动图（10 秒，`docs/assets/demo.gif`）· [演示视频底稿 1′37″](./docs/demo/chartear-demo-1.0.0.mp4)（脚本化截帧 + 合成旁白，口径见 [docs/demo/README.md](./docs/demo/README.md)）· [界面截图](./docs/assets/)</sub>

</div>

> **当前状态（2027-01-02）**：版本固定 `1.0.0`。三类图（柱状图 / 折线图 / 饼图）Tier 0 全链路 + 中文 OCR + 可选 Tier 1 VLM + 完整 Web（四模式页签、教程、最近记录、设置、JSON/HTML 导出、语音听写）+ 离线包 / 机构离线包 / 内核 tarball / 嵌入件。**合成 / 降质 / 透视**（自建集，分开看）：归档口径 300/300、60/60、30/30 全通过（`docs/bench/v1.0.0.md`）；2027-01-02 同环境对照 main：合成 300 例 5 例未通过（误报率 0.4%）、降质 60 例 13 例未通过（误报率 11.7%）、透视 30 例 0 例未通过（误报率 0%），三项与 main 基线逐项一致、非本轮回归（当前 Chrome/OCR 渲染环境与旧归档存在既有差异，旧归档 `docs/bench.md` / `docs/bench-degraded.md` 保留未覆盖）。**外部真实照片子集**（`pnpm bench:chartarena`，ChartArena 中文 72 张，本地按需下载、不入库、不进 CI）：IR 100.0%、图型分类 100.0%、宽松数值召回 micro 57.8% / macro 47.1%、核验 pass 21 / warn 42 / fail 9 / 无 0（带金标数值的 pass 例 7/21 预测值全中）；柱 53.3% / 折线 59.8% / 饼 57.2%；扫描印刷 79.5% / 随拍印刷 42.9% / 随拍手绘 21.1%；中位 1541 ms / P90 5043 ms（第二十二轮横轴类目旋转 OCR 与刻度位置对齐后复跑，见 [docs/bench-chartarena.md](./docs/bench-chartarena.md)）。**Tier 1 VLM**：13 样本多样本定量对照（`pnpm probe:vlm`，有头 Chrome 159 + Apple Metal-3，单机型）：Tier 0 图型 13/13、数值命中 63/70（按序 59/70、全对 10/13）vs Tier 1 原始读数 4/70（按序 2/70、图型 0/13），补缺净增益 +0，单例耗时中位 772 ms vs 7785 ms；仍只作补缺参考、不参与主流程与自检（[docs/bench-tier1.md](./docs/bench-tier1.md)）。**无障碍**：`pnpm check:a11y`（axe-core 4.14.1，WCAG 2.2 A/AA）对 PWA 构建与离线包扫描 66 次，0 违规 / 0 待复核，已入 CI（[docs/a11y-audit.md](./docs/a11y-audit.md)）；虚拟读屏器冒烟 `pnpm check:screenreader` 通过；**自动化审计与虚拟读屏器 ≠ VoiceOver / TalkBack 人工走查**，人工清单仍待填。**近期新增能力**：规则问答与播报支持多系列与不确定数据（缺值/未标定不编数字、饼图缺标注按角度估标并明示、低置信只作参考）；探索画布多系列覆盖（`[`/`]`、Shift+←→ 或按钮循环切换当前系列，叠加层/冲突圈按当前系列绘制，核验「在图上定位」按 `seriesId` 定位，切换播报带系列名）；机构离线包 `pnpm package:institution` / `pnpm check:institution`（`apps/web/dist-institution/` 13 文件 10.44 MB，含 `manifest.json`、`SHA256SUMS`、机构版 `README.txt` 与 zip，无头 Chromium 冒烟，支持 `SOURCE_DATE_EPOCH` 可复现，[docs/offline-deploy.md](./docs/offline-deploy.md)）；饼图微小伪分界合并、横轴类目旋转 OCR 与刻度位置对齐；离线包 `pnpm package:offline`（11 文件 10.34 MB）与内核/嵌入交付同前。**已知未验证/边界**：真实手机翻拍与相机样本、VoiceOver / TalkBack 人工走查、三设备真机、中端 Android 性能、真实视障用户测试（owner 已约定暂缓）、公共 npm registry 发布；Tier 1 仅单机型 13 样本；折线双轴已支持右轴标定（`yAxisRight`/`right_axis`），但右轴标定失败或右轴 OCR 读残（外部集 `160a072d` 等）仍明示只按左轴读；手绘/低清纵轴刻度读不出时保持未标定（不猜）。详见第 15 章、[PROJECT.md](./PROJECT.md) 与 [CHANGELOG.md](./CHANGELOG.md)。

> **1.0.0 补充交付（2026-12-29）**：**内核 npm 独立安装**——`pnpm pack:kernel` 把 8 个 `@chartear/*` 包编成 ESM 并 `npm pack` 到 `dist-npm/*.tgz`（约 80 KB 合计），不含仓库源码的 `examples/npm-consumer/` 只装三个 tarball 即跑通 Chart-IR 校验 → 核验 `8 / 8` → 播报 → 问答（`docs/npm-kernel.md`）。**一行嵌入**——`examples/blank-embed.html` 全文一行 `<iframe>`，`pnpm check:embed` 在无头 Chromium 断言 iframe 内示例柱状图概览出现、页面异常 0、非预期外网请求 0（可选 Tier 1 请求被拦截并静默回退）。**浏览器性能打点**——`pnpm perf` 写 `docs/perf.md`：桌面无头 Chromium 首句文本就绪 柱 956.5 / 折线 434.6 / 饼 396.7 ms，探索按键→文本更新中位 0.6 ms、P90 0.9 ms、最大 1.1 ms（33 次，键盘路径；不含 TTS 起播、Web Audio 起音与振动，非中端 Android 真机）。**交付物**——[1 页说明](./docs/one-pager.md)；5 张真实界面截图与 10 秒 `docs/assets/demo.gif`（`pnpm assets`）；约 1′37″ 演示视频底稿 `docs/demo/chartear-demo-1.0.0.mp4` + 外挂 `.srt`（`pnpm video`，无头脚本截帧 + 系统合成中文旁白，非真机实拍，口径见 `docs/demo/README.md`）。标签 `v1.0.0` 已推送到当前 `main`，GitHub Release `v1.0.0` 已发布（`chartear-1.0.0.html`、`chartear-offline-1.0.0.zip`、`chartear-kernel-1.0.0.zip` 三资产）。**`<chart-reader>` Web Component**——`examples/chart-reader.js` 封装离线包为自定义元素（Shadow DOM iframe + `src`/`height`/`title` 属性，`chartear-result` / `chartear-error` 事件回传），`examples/chart-reader.html` 为示例，`pnpm check:embed` 同轮验证两种嵌入形态。**仍未完成**：npm registry 公开发布（需 npm 账号凭据）、真实设备与人工项（同下方“已知未验证”）。

> **2027-01-02 更新（版本仍固定 `1.0.0`）**：无障碍自动化审计 `pnpm check:a11y`（axe-core WCAG 2.2 A/AA，PWA+离线包 66 次扫描 0 违规 / 0 待复核，`docs/a11y-audit.md`）；Tier 1 多样本定量对照（13 样本，Tier 0 数值命中 63/70 vs Tier 1 4/70，补缺净增益 +0，`docs/bench-tier1.md`）；规则问答与播报多系列/不确定数据增强；探索画布多系列覆盖；机构离线包 `pnpm package:institution` / `pnpm check:institution`（`docs/offline-deploy.md`）；ChartArena 第十九至二十二轮改进（饼图微小伪分界合并、横轴类目旋转 OCR 与刻度位置对齐等，见 [docs/bench-chartarena.md](./docs/bench-chartarena.md)）；单元测试 34 文件 278 条通过。**仍未完成**：真实手机翻拍/相机样本、VoiceOver/TalkBack 人工走查、三设备真机、中端 Android 真机性能、真实视障用户测试（owner 已约定暂缓）、公共 npm registry 发布；Tier 1 仅单机型 13 样本，仍只作补缺参考。

---

## 1. 项目名称与定位

| 项 | 内容 |
| --- | --- |
| 中文名 | 听图 |
| 英文名 | ChartEar（仓库与 npm 包前缀 `chartear`） |
| 项目类型 | 无障碍阅读器（PWA）与可复用内核（npm 包） |
| 面向谁 | 视障与低视力读者；以及需要让图表可被读屏理解的教师、编辑、数据工作者 |
| 产出 | Chart-IR 结构化对象、按整体到局部的语音播报、声音与触觉探索索引、带来源与置信度的核验结果 |
| 当前版本 | `1.0.0`（`package.json`），只做当前版本，不再递增版本号 |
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
| 单文件离线包 | 可拷贝到 U 盘或内网共享，断网可用 | `pnpm build:single` 产出 `apps/web/dist-single/chartear.html`（2026-12-29 实测 249.15 kB，gzip 85.33 kB）；`pnpm package:offline` 另打包完整离线包（`dist-offline/` 与 `dist-offline.zip`，11 个文件 10.34 MB，含 OCR 与示例图） |
| 降质鲁棒性 | 倾斜、模糊、压缩、低清、反光、偏色六类退化下仍保持主流程可用，失败如实报冲突；自检发现争议后做定向复核（含刻度模型重建与饼图图例补全），复核仍不一致才保留冲突 | 归档口径：`pnpm bench:degraded` 60 例 0 例未通过（分类 100%、结构 100%、数值 P90 0.0%、误报 0.0%、问答 100%）、`pnpm bench:perspective` 30 例合成透视压力集 0/30 未通过（数值 P90 1.8%，中位 766 ms / P90 1162 ms）；2027-01-02 当前机器环境同环境对照 main：合成 5 例、降质 13 例、透视 0 例未通过（误报率 0.4% / 11.7% / 0%），与 main 基线逐项一致、非新回归（旧归档未覆盖）；外部 ChartArena 72 张见 [docs/bench-chartarena.md](./docs/bench-chartarena.md)，与自建集合分开报告 |
| 分层降级设计 | Tier 0 只靠 OCR、几何与规则即可完整工作，大模型为可选增强 | [ADR-0002](./docs/adr/0002-tier0-without-vlm.md)；`detectTier()` 分档，WebGPU 设备懒加载 `SmolVLM-500M-Instruct`，失败或超时回退 Tier 0 |
| 无障碍自动化审计 | axe-core WCAG 2.2 A/AA 自动扫描 PWA 与离线包，0 违规并纳入 CI；自动化审计不等于人工走查 | `pnpm check:a11y`（PWA+离线包 66 次扫描 0 违规 / 0 待复核，[docs/a11y-audit.md](./docs/a11y-audit.md)）；`pnpm check:screenreader` 虚拟读屏器冒烟通过；人工 VoiceOver/TalkBack 清单待填 |
| 机构离线包 | 在离线包之上加可核验分发包装（manifest / SHA-256 / zip / 无头冒烟），适合 U 盘或内网分发 | `pnpm package:institution` / `pnpm check:institution`（13 文件 10.44 MB，支持 `SOURCE_DATE_EPOCH` 可复现，[docs/offline-deploy.md](./docs/offline-deploy.md)） |

**局限**

| 局限 | 影响范围 | 临时规避方式 |
| --- | --- | --- |
| 尚未在真实手机翻拍/相机照片上验证（合成退化集 60 例、合成透视压力集 30 例已通过；外部 ChartArena 中文 72 张真实照片子集单独报告：micro 57.8% / macro 47.1%，pass 21 / warn 42 / fail 9，仍不等同真实手机翻拍） | 手机拍照场景可能识别失败或数值偏差 | 优先用清晰截图或扫描件；真实翻拍尚未量化（外部集与自建集合分开报告） |
| 双轴与堆叠仍可能失败：堆叠柱已分段求和（拆不出段时明示并封顶 0.5）；双轴柱/折线已支持右轴刻度标定与点位归属，但右轴标定失败或右轴 OCR 读残（如外部集 `160a072d`）仍明示只按左轴读（封顶 0.6） | 读错轴或拆不出段时数值不可靠 | 核验会明确告知「右边那组数可能对不上」或「各段分别是多少读不出来」并降置信度（双轴 ≤0.6、堆叠 ≤0.5）；手绘/低清刻度读不出保持未标定，不猜 |
| Tier 1 VLM 原始读数仍不可靠：13 样本多样本对照（单机型有头 Chrome + Apple Metal-3）Tier 1 数值命中 4/70（按序 2/70、图型 0/13、解析成功 2/13），补缺净增益 +0 | 提示词与解析器已重写并用单测锁定；`pnpm probe:vlm` 输出见 `docs/bench-tier1.md`（Tier 0 63/70 vs Tier 1 4/70，中位耗时 772 ms vs 7785 ms）；仍只作补缺参考 | VLM 仅作可选增强，失败/超时 20 秒自动回退 Tier 0；不接入自检；样本仅单机型 13 例，不代表其他设备/模型 |
| 尚无真实视障用户测试记录（owner 已约定等识别指标更高后再做），读屏人工全流程走查未完成（清单见 `docs/a11y-walkthrough.md`）；自动化无障碍审计 66 次扫描 0 违规、虚拟读屏器冒烟通过，但均不等于人工走查 | 手势、声音映射、话术与读屏播报仍含设计与自动化假设 | 按清单在 iPhone VoiceOver / Android TalkBack 人工走查并填表；真实用户测试暂缓 |
| 规划只覆盖柱状图、折线图、饼图 | 其他图型不在 1.0 范围 | 无；遇到不支持的图型应明确告知用户（规划行为） |
| 仅中文界面与中文播报 | 非中文用户不可用 | 无；英文及其他语言不在 1.0 范围 |
| 仅 `main` 单一主干，无并发分支 | 多人同时开发者需在建分支时自行协调 | 提交前在本地跑完整门禁，小步提交 |

---

## 3. 核心功能

当前版本（`1.0.0`）已可用功能（2027-01-02）：

- 上传或选择示例图并播报整体：上传 PNG/JPG/SVG 或点柱状图 / 折线图 / 饼图示例，播报图型、点数、最高/最低、趋势或占比与中文标题。状态：已实现（柱状图、折线图、饼图；Tier 0 几何 + 中文 OCR）。
- 手指探索：在图上滑动，音高随数值、声像随横向位置变化；折线经过数据点连续滑音，饼图按扇区探索；停住播报当前点；轻点钉住；方向键 + 空格等价可用；音高范围可在设置中切换；探索画布把核验冲突点画红圈（外环），当前指向蓝圈、已钉住绿圈，画布下显示图例，当前点有冲突时状态行提示「该点核验有冲突，图上红圈标出」。状态：已实现（三类图）。
- 文字与语音提问：预设问句与输入框，返回带引用点的回答；支持浏览器语音听写（不可用时提示直接输入）。状态：已实现（规则问答 10 类意图）。
- 自我核验：8 条规则按图型生效（柱 5%、折线 8%、饼 5 个百分点阈值，饼图合计归一项；`point_count` 核对点数与横轴刻度数，`axis_linear` 对对数轴只认对数回归 R²），输出通过/注意、冲突一句话解释与整体置信度；退化图另对纵轴刻度栏做区域复核、对争议标签做多候选裁剪复核，复核仍不一致才保留冲突。状态：已实现（三类图）；堆叠柱已分段并做段和核验（`sum_mismatch`，拆不出段仍明示 `stacked_chart` 并封顶 0.5）；双轴柱/折线已支持右轴刻度标定（`yAxisRight`/`right_axis`），右轴标定失败或右轴 OCR 读残仍明示 `dual_axis` 并封顶 0.6；核验面板每条冲突附证据芯片（几何 / 图上标注 / 模型，系统采信的一路描边高亮）。
- Tier 1 VLM 增强：支持 WebGPU 的设备在后台懒加载 `SmolVLM-500M-Instruct`（q4），只补标题、轴名与缺失点，不覆盖几何/OCR；无 WebGPU、失败或超时 20 秒回退 Tier 0。状态：提示词改为单行 JSON 示例（`chartType` / `title` / `axisSemantics` / `readings` 左到右，置信度 0.1–0.6），`parseVlmOutput` 支持全角折叠、截断补全、单引号/无引号键修复、别名键、位置读数与数字数组，散文或无关内容返回空读数不猜；提示词示例自解析单测防漂移。真实 WebGPU 多样本对照已完成（`docs/bench-tier1.md`，13 样本，有头 Chrome 159 + Apple Metal-3，Tier 0 数值命中 63/70 vs Tier 1 原始读数 4/70、按序 2/70，补缺净增益 +0，单例耗时中位 772 ms vs 7785 ms），仍只作补缺参考、不接入自检；无头环境生成步骤仍会卡住并超时回退。
- 核验报告导出：导出 Chart-IR JSON 与单文件可读 HTML（概览、核验、逐点表、规则明细）。状态：已实现。
- 设置与最近记录：语速（0.8–2.0）、停住朗读延迟（300–800 ms）、探索音高范围、仅基础模式；最近记录存本机 IndexedDB（最多 20 条，可清空）；30 秒上手教程。状态：已实现。
- 评测脚本：`pnpm bench:real` 用无头 Chromium 驱动真实管线跑 300 例合成集（柱 / 折线 / 饼各 100、故障 60，含 `label_mismatch` / `no_calibration` / `pie_sum` / `pie_transfer` 四类），输出 `docs/bench.md`（含分图型、混淆矩阵、耗时、失败分类）与 `cases.json` 快照；`pnpm bench:degraded` 跑 60 例降质集（模糊/旋转/JPEG/低清/反光/偏色）并写 `docs/bench-degraded.md`；`pnpm bench:perspective` 跑 30 例合成透视压力集（keystone / oblique 单应变换）并写 `docs/bench-perspective.md`；`pnpm bench:compare` 跑有/无核验层对照实验写 `docs/bench-compare.md`；`pnpm bench:chartarena` 跑外部 ChartArena 真实照片子集（中文 72 张，本地按需下载到 `.cache/chartarena`，不入库、不进 CI）写 `docs/bench-chartarena.md`；`pnpm bench:all` 一次重跑并归档到 `docs/bench/v<版本>.md`（当前 `docs/bench/v1.0.0.md`）；`pnpm bench` 读取快照离线复算；ChartArena 外部集当前 micro 57.8% / macro 47.1%（第二十二轮后）。状态：已实现。
- 单文件与离线包：`pnpm build:single` 产出单个 HTML（249.15 kB，gzip 85.33 kB）；`pnpm package:offline` 打包 `apps/web/dist-offline/` 与 `dist-offline.zip`（11 个文件 10.34 MB，含 `chartear.html`、`ocr/`、`samples/`、`README.txt`），解压后打开 `chartear.html` 即可完整运行（含中文 OCR）。状态：已实现；浏览器 E2E 覆盖 PWA 与离线包两种形态，并含交互控件可访问名称、页签/画布方向键、读屏状态区与 390×844 窄屏仿真检查；机构离线包 `pnpm package:institution` / `pnpm check:institution`（`docs/offline-deploy.md`）。
- 内核包独立安装与嵌入（补充交付）：`pnpm pack:kernel` 产出 8 个 `chartear-*-1.0.0.tgz`（`dist-npm/`），第三方空项目 `examples/npm-consumer` 只装 `ir` / `verify` / `narrate` 三个 tarball 即完成校验、核验（8/8）、播报与问答；`examples/blank-embed.html` 一行 `<iframe>` 嵌入离线包，`examples/chart-reader.js` 提供 `<chart-reader>` Web Component（Shadow DOM iframe + 属性 + `chartear-result` 事件），`pnpm check:embed` 自动冒烟覆盖两种形态。状态：已实现并验证 tarball 独立安装、一行 iframe 与 Web Component 嵌入；未发布到公共 npm registry（需 npm 账号凭据）。
- 性能打点与演示素材（补充交付）：`pnpm perf` 写 `docs/perf.md`（桌面无头首句文本就绪 956.5 / 434.6 / 396.7 ms，探索按键响应中位 0.6 ms）；`pnpm assets` 截 5 张界面图与 10 秒 `demo.gif`；`pnpm video` 录约 1′37″ 演示底稿（脚本化截帧 + 合成旁白）。状态：已实现；口径为桌面无头 Chromium，非真机，详见 `docs/perf.md` 与 `docs/demo/README.md`。
- 无障碍自动化审计与虚拟读屏器（补充交付）：`pnpm check:a11y` 用 axe-core 4.14.1（WCAG 2.2 A/AA）对 PWA 构建与离线包在 1280×900（浅色+深色）与 390×844 视口扫描 66 次，0 违规 / 0 待复核，已入 CI；`pnpm check:screenreader` 用 `@guidepup/virtual-screen-reader` 0.36.0 对离线包做整树遍历（概览态 136 个短语、未命名按钮 0）。状态：已实现；**自动化审计与虚拟读屏器 ≠ VoiceOver/TalkBack 人工走查**，人工清单仍待填。
- 多系列与不确定数据（补充交付）：规则问答与播报支持多系列（未点名系列逐系列概括、点名只答该系列并带系列名、缺值/未标定不编数字改说相对位置并提醒只能相对比较、饼图缺标注按角度估标并明示、`vlm_only`/低置信点只作参考、「哪些不确定/为什么」逐条读核验报告）；探索画布多系列覆盖（`[`/`]`、Shift+←→ 或按钮循环切换当前系列，叠加层/冲突圈按当前系列绘制，核验「在图上定位」按 `seriesId` 定位，切换播报带系列名）；新增问答/播报 13 条、探索多系列 11 条单测与多系列无头 E2E。状态：已实现；残留：手势命中不自动识别系列、axe 多系列未单扫。
- 机构离线包（补充交付）：`pnpm package:institution` 在离线包之上生成 `apps/web/dist-institution/`（13 文件 10.44 MB，含 `chartear.html`、`ocr/`、`samples/`、机构版 `README.txt`、`manifest.json` 与 `SHA256SUMS`）与 zip；`pnpm check:institution` 校验 manifest/大小/SHA-256/zip 并用无头 Chromium 冒烟（概览出现、页面异常 0、非预期外网请求 0），支持 `SOURCE_DATE_EPOCH` 可复现，已入 CI（[docs/offline-deploy.md](./docs/offline-deploy.md)）。状态：已实现。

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
- **证据**：`pnpm build` 2026-12-29 产出 PWA（首屏 JS 241.67 kB / gzip 82.97 kB，预缓存 8 项 / 243.68 KiB）；`pnpm build:single` 产出 249.15 kB 单文件；`pnpm package:offline` 产出 10.34 MB 离线包（11 个文件）与 10.34 MB zip；仓库内无服务端代码。

### 4.3 可访问性写入入口页基线

- **价值**：读屏用户拿到链接即可定位标题、说明与按钮状态，不会落到一个只有图片和空白的页面；状态变化通过 `role="status"` 播报。
- **实现方式**：语义化 `main`、`header`、`section`、`h1`/`h2`、`aria-labelledby`、`aria-describedby`，按钮使用原生 `button`、焦点样式可见，状态变化通过 `role="status"`/`role="alert"` 播报。
- **差异化**：多数同类原型把可访问性留到末尾补齐；本项目把无障碍语义作为入口页的第一版内容，后续组件在 [开发手册 §19](./docs/handbook.md) 的验收清单下扩展。
- **证据**：[apps/web/src/app.tsx](./apps/web/src/app.tsx)、[apps/web/index.html](./apps/web/index.html)；`pnpm dev` 后页面标题为「听图 ChartEar」，状态说明可被读屏读出；`pnpm check:a11y` axe-core WCAG 2.2 A/AA 66 次扫描 0 违规（[docs/a11y-audit.md](./docs/a11y-audit.md)），`pnpm check:screenreader` 虚拟读屏器冒烟通过；**自动化 ≠ 人工 VoiceOver/TalkBack 走查**。

### 4.4 分层降级，硬件门槛可选

- **价值**：低端手机与老浏览器不因缺少 WebGPU 被拒之门外；设备有算力时才加载多模态模型，避免把所有用户都绑在大模型上。
- **实现方式**：`detectTier()` 检测 WebGPU 与内存（≥4 GB）决定 `tier0`/`tier1`；Tier 0 用 OCR、像素几何与规则完成三类图全文流程；Tier 1 在后台懒加载 transformers.js（CDN ESM，不进主包）与 `SmolVLM-500M-Instruct` q4，仅补缺失字段，失败/超时静默回退。
- **差异化**：浏览器内 VLM 方案（transformers.js 类）通常默认用户有较好显卡与网络；本项目把 VLM 定义为增强层而非必需层，Tier 0 独立可用。
- **证据**：[packages/extract-vlm/src/index.ts](./packages/extract-vlm/src/index.ts) 与 [ADR-0002](./docs/adr/0002-tier0-without-vlm.md)；无 WebGPU 时 `loadWebGpuVlm()` 返回 `unavailable` 且不加载模型；单次推理超时 20 秒回退（`VLM_RUN_TIMEOUT_MS`）；300 例合成集在不启用 VLM 的 Tier 0 下分类 100%、结构 100%；60 例降质集分类 100%、结构 100%；对照实验中 Tier 0 单独成立；Tier 1 多样本定量对照 13 样本：Tier 0 数值命中 63/70 vs Tier 1 原始读数 4/70、补缺净增益 +0（`docs/bench-tier1.md`）。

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
| OCR | tesseract.js `^7.0.0`（本地资源，`eng 4.0.0_fast` + `chi_sim 4.0.0_fast`；`CHARTEAR_CHI_SIM_MODEL=best` 可切回 `4.0.0_best`） | 按 `apps/web/package.json` | 浏览器内 OCR |
| VLM（可选） | `@huggingface/transformers@3.8.1`（CDN 运行时加载）+ `SmolVLM-500M-Instruct` q4 | 不随包分发 | Tier 1 懒加载增强 |
| 评测与 E2E 驱动 | playwright-core | `^1.66.1`（devDependency） | `pnpm bench:real`、`pnpm bench:degraded` 与 `pnpm e2e` / `pnpm e2e:offline` 的无头 Chromium |
| 测试 | Vitest | `^5.1.2` | 单元测试（34 文件 278 条测试） |
| 无障碍审计 | axe-core `^4.14.1`（MPL-2.0，仅 devDependency）+ `@guidepup/virtual-screen-reader` 0.36.0（MIT，仅 devDependency） | 按根 `package.json` | `pnpm check:a11y`（WCAG 2.2 A/AA 自动扫描）与 `pnpm check:screenreader`（虚拟读屏器整树遍历冒烟） |
| 静态检查 | ESLint `^10.17.0`、typescript-eslint `^8.77.0`、Prettier `^3.10.3` | 按根 `package.json` | lint 与格式 |
| 脚本执行 | tsx | `^4.23.16` | 运行 `scripts/*.ts` |
| 内核打包 | npm `pack`（随 Node 22）+ `tsc` | 本机 | `pnpm pack:kernel` 产出 `dist-npm/*.tgz` |
| 演示素材 | macOS `say` + ffmpeg | 本机可选工具，非构建依赖 | `pnpm assets` 合成 GIF、`pnpm video` 录屏 + 合成中文旁白（缺失时跳过，不影响构建） |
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

预期输出（2027-01-02 实测）：

```text
 Test Files  34 passed (34)
      Tests  278 passed (278)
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
- **OCR 资源准备**：`pnpm fetch:ocr` 把 `tesseract.js` 的 worker 与 wasm 核心从本地 `node_modules` 复制到 `apps/web/public/ocr`（离线、可复现），联网下载 `eng 4.0.0_fast` 与 `chi_sim` 两个语言包（3 个镜像回退 + gzip 校验，重复运行跳过有效文件）；默认 `chi_sim 4.0.0_fast`（1.73 MB），共 5 个文件约 9.7 MB；`CHARTEAR_CHI_SIM_MODEL=best pnpm fetch:ocr` 可切回 `4.0.0_best`（11.43 MB，按 `tessdata/.chi_sim-model` 戳自动重下）。OCR 资源不入库、不进 Service Worker 预缓存，随 `dist/ocr/` 一起发布。
- **本地验证**：`pnpm build && pnpm preview` 后访问 `http://localhost:4173/chartear/`；`VITE_BASE=/ pnpm build && VITE_BASE=/ pnpm preview` 模拟根路径部署。
- **离线分发**：`pnpm build:single` 产出 `apps/web/dist-single/chartear.html`（不含 OCR 资源）；`pnpm package:offline` 产出 `apps/web/dist-offline/` 目录与 `apps/web/dist-offline.zip`（11 个文件 10.34 MB，含 `chartear.html`、`ocr/`、`samples/` 与 `README.txt`），解压后打开 `chartear.html` 即完整可用；机构离线包 `pnpm package:institution` 产出 `apps/web/dist-institution/`（13 文件 10.44 MB，含 `manifest.json`/`SHA256SUMS`/机构版 `README.txt`）与 zip，`pnpm check:institution` 自动校验并无头冒烟（[docs/offline-deploy.md](./docs/offline-deploy.md)）。两种分发方式都不需要容器或后端。

---

## 8. 快速开始

### 8.1 本地运行入口页

启动开发服务器，打开页面后可见标题「听图 ChartEar」、上传/示例图入口、设置面板（语速、停住延迟、仅基础模式）与隐私说明。

首次运行前先下载本地 OCR 资源（worker、WASM 核心、`eng` 与 `chi_sim` 语言包，约 9.7 MB，共 5 个文件，已 gitignore）：

```bash
pnpm fetch:ocr
```

```bash
pnpm dev
```

打开页面后点「柱状图 / 折线图 / 饼图」任一示例，数秒内会出现识别结果、探索画布、核验面板、问答与逐点数据表。预期终端输出（2026-12-28 实测）：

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

### 8.3 运行评测

```bash
pnpm bench:real
```

用无头 Chromium 打开 Vite dev 夹具页 `apps/web/bench.html`，把 300 例合成集（`packages/bench/src/synthetic.ts` 生成：柱 100 / 折线 100 / 饼 100，故障图 60）逐张栅格化后交给真实 `analyzeChart` 管线现场跑出预测，再写 `docs/bench.md` 与 `packages/bench/datasets/synthetic-300/cases.json`。需要本机有 Chromium/Chrome（自动探测缓存目录，或用 `CHROME_PATH` 指定）。`--limit <n>` 抽前 n 例，`--no-write` 不写文件，`--concurrency <n>` 调并发。

```bash
pnpm bench
```

离线复算：读取已保存的 `cases.json` 快照并只计算指标，不跑浏览器。真实跑分快照用：

```bash
pnpm bench --dataset packages/bench/datasets/synthetic-300 --no-write
```

不带 `--dataset` 时读 6 例骨架样例集（`packages/bench/datasets/skeleton`），用于验证「数据集 → 指标 → 报告」链路；`--out <文件>` 可改输出路径（默认 `docs/bench.md`）。合成集是程序生成的干净 SVG，不代表真实翻拍照片的准确率。

60 例降质集（模糊/旋转/JPEG/低清/反光/偏色各 10 张，三种图型各 20 张且均覆盖六种退化）：

```bash
pnpm bench:degraded
```

同一驱动在无头 Chromium 中现场对合成图施加退化并跑真实管线，写 `docs/bench-degraded.md` 与 `packages/bench/datasets/degraded-60/cases.json`；支持 `--limit <n>`、`--no-write`、`--concurrency <n>`、`--only <id,...>`。降质集无注入故障，报告与 CLI 的「冲突检出召回」显示「不适用（无注入故障）」；离线复算用 `pnpm bench --dataset packages/bench/datasets/degraded-60 --no-write`。

### 8.4 离线包与浏览器端到端

```bash
pnpm package:offline      # build:single + 打包 dist-offline/ 与 dist-offline.zip
pnpm package:institution  # 机构离线包：dist-institution/ + zip（含 manifest/SHA-256）
pnpm check:institution    # 校验 manifest/SHA-256/zip + 无头 Chromium 冒烟
pnpm e2e                  # 无头 Chromium 打开 PWA 构建（PWA 模式）
pnpm e2e:offline          # 无头 Chromium 打开离线包
```

`pnpm package:offline` 先执行 `pnpm build:single`，再把 `dist-single/` 的 `chartear.html`、`ocr/`、`samples/` 复制到 `apps/web/dist-offline/`，写入 `README.txt`，并用纯 JS 存储型 zip（`scripts/lib/zip.ts`）生成 `apps/web/dist-offline.zip`。`pnpm e2e` 与 `pnpm e2e:offline` 各自启动内置静态服务器，分别映射 `apps/web/dist`（base `/chartear/`）与 `apps/web/dist-offline`（入口 `/chartear.html`），依次验证三张示例图概览、规则问答与核验面板，并拦截外网请求：可选 Tier 1 的 jsDelivr / HF 域只记数，其他外网请求即失败。两条 E2E 与机构离线包打包/校验（`package:institution` + `check:institution`）都已纳入 `.github/workflows/ci.yml`；机构离线包的部署、SHA-256 手工校验与离线自检步骤见 [docs/offline-deploy.md](./docs/offline-deploy.md)。

### 8.5 内核包独立安装与嵌入

```bash
pnpm pack:kernel                          # 把 8 个 @chartear/* 包编成 ESM 并 npm pack 到 dist-npm/*.tgz
cd examples/npm-consumer && npm install && npm start   # 空项目只依赖 tarball：校验 → 核验 8/8 → 播报 → 问答
pnpm package:offline && pnpm check:embed  # 空白 HTML 一行 iframe 嵌入冒烟（无头 Chromium）
```

`examples/npm-consumer/` 不引用仓库源码，只依赖 `dist-npm/` 三个 tarball（`ir` / `verify` / `narrate`），实测输出见 [docs/npm-kernel.md](./docs/npm-kernel.md)。`examples/blank-embed.html` 全文一行 `<iframe>`，与 `apps/web/dist-offline/` 的离线包文件放在同一目录即可使用。`<chart-reader>` Web Component 见 `examples/chart-reader.js`（导入即注册自定义元素，Shadow DOM 内一个 iframe；属性 `src` 默认 `./chartear.html`、`height` 默认 640、`title` 为可访问名称；分析完成后把 `chartear:result` 转发为元素的 `chartear-result` 事件，失败为 `chartear-error`，iframe 加载完为 `chartear-ready`），示例页 `examples/chart-reader.html`：

```html
<script type="module" src="./chart-reader.js"></script>
<chart-reader src="./chartear.html" height="600" title="听图 ChartEar 图表阅读器"></chart-reader>
```

`pnpm check:embed` 在无头 Chromium 中同时验证两种形态：一行 iframe 与 `<chart-reader>` 均断言示例柱状图概览出现、页面异常 0、非预期外网请求 0；Web Component 另断言 Shadow DOM、iframe 标题、宿主计算高度 600px 与 `chartear-result` 事件内容（`bar` / 5 点 / 核验 pass / 0.95 / 0 冲突）。内核包尚未发布到公共 npm registry（需 npm 账号凭据）。

### 8.6 性能打点与演示素材

```bash
pnpm package:offline   # 前置：产出 apps/web/dist-offline
pnpm perf              # 浏览器内性能打点 → docs/perf.md
pnpm assets            # 5 张界面截图 + docs/assets/demo.gif（需 ffmpeg，缺失时跳过 GIF）
pnpm video             # docs/demo/chartear-demo-1.0.0.mp4 与 .srt（需 macOS say 与可用 ffmpeg）
```

`pnpm perf` 口径为桌面无头 Chromium（M5 Max）：首句文本就绪 柱 956.5 / 折线 434.6 / 饼 396.7 ms，探索按键响应中位 0.6 ms / P90 0.9 ms / 最大 1.1 ms；不含系统 TTS 起播、Web Audio 起音与振动，不是中端 Android 真机。`pnpm assets` 的 GIF 合成在 ffmpeg 不可用时跳过；`pnpm video` 产出约 1′37″ 演示底稿（无头脚本截帧 + 系统合成中文旁白），口径与限制见 [docs/demo/README.md](./docs/demo/README.md)。

### 8.7 无障碍自动化审计与 Tier 1 探针

```bash
pnpm build && pnpm check:a11y                        # PWA 构建审计 → docs/a11y-audit.md（--all 另需 package:offline）
pnpm package:offline && pnpm check:a11y --all --no-write   # CI 门禁口径：PWA + 离线包
pnpm check:screenreader                              # 前置 package:offline；虚拟读屏器整树遍历（非人工走查）
pnpm probe:vlm                                       # 前置 fetch:ocr + 有头 Chrome/WebGPU；13 样本 Tier 0 vs Tier 1，写 docs/bench-tier1.md（非 CI）
```

`pnpm check:a11y` 使用 axe-core 4.14.1 按 WCAG 2.2 A/AA 扫描 PWA 与离线包 66 次，当前 0 违规 / 0 待复核（[docs/a11y-audit.md](./docs/a11y-audit.md)）；`pnpm check:screenreader` 是虚拟读屏器自动化冒烟，**两者都不等同于 VoiceOver / TalkBack 人工走查**。`pnpm probe:vlm` 需要本机有头 Chrome 与可用 WebGPU/模型源（13 样本：Tier 0 数值命中 63/70 vs Tier 1 4/70，补缺净增益 +0，[docs/bench-tier1.md](./docs/bench-tier1.md)），失败/超时静默回退 Tier 0，仅作补缺参考。

---

## 9. 配置说明

构建期有两个环境变量，另有一个仅用于 `pnpm fetch:ocr` 的 OCR 资源变量；其余行为由构建命令与 `apps/web/vite.config.ts` 决定。

| 环境变量 | 默认值 | 作用 | 示例 |
| --- | --- | --- | --- |
| `VITE_BASE` | 构建/预览 `/chartear/`；开发 `/`；单文件 `./` | 站点部署基路径，决定资源引用、Service Worker 作用域、manifest `start_url` 与 OCR 资源路径 | `VITE_BASE=/ pnpm build`（根域名部署，如 EdgeOne Pages） |
| `VITE_VLM_HOST` | 空（使用 `https://hf-mirror.com/`） | Tier 1 模型权重下载源；设置后覆盖默认镜像与 `localStorage["chartear.vlmHost"]` | `VITE_VLM_HOST=https://huggingface.co/ pnpm build` |
| `CHARTEAR_CHI_SIM_MODEL` | 空（`chi_sim 4.0.0_fast`，1.73 MB） | 仅 `pnpm fetch:ocr` 使用；设为 `best` 切换为 `4.0.0_best`（11.43 MB），并按 `tessdata/.chi_sim-model` 戳自动重下 | `CHARTEAR_CHI_SIM_MODEL=best pnpm fetch:ocr` |

| 构建模式 | 命令 | 产物 | 路径基准 |
| --- | --- | --- | --- |
| PWA（项目页） | `pnpm build` | `apps/web/dist/` | `/chartear/` |
| PWA（根路径） | `VITE_BASE=/ pnpm build` | `apps/web/dist/` | `/` |
| 单文件 | `pnpm build:single` | `apps/web/dist-single/chartear.html` | `./` |
| 离线包 | `pnpm package:offline` | `apps/web/dist-offline/` 与 `apps/web/dist-offline.zip` | `./` |
| 开发 | `pnpm dev` | 内存服务 | `/` |

配置优先级：`VITE_BASE` 环境变量 > 构建模式默认值。热更新：不支持；后续引入配置项（如核验阈值、模型清单）时在此登记键名、默认值与优先级。

---

## 10. API 或模块说明

八个内核包均已可用（导出见各包 `src/index.ts`）；下面以最基础的 `@chartear/ir` 为例。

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

各模块状态（2027-01-02，`1.0.0`）：`@chartear/ir`、`@chartear/verify`、`@chartear/narrate`、`@chartear/extract-geo`、`@chartear/extract-ocr`、`@chartear/media` 已具备柱状图、折线图、饼图三类图的真实实现（中文 OCR、按图型核验阈值、折线滑音与饼图扇区探索；另有纵轴刻度模型重建、饼图图例定向补全、双轴/堆叠柱检测与核验明示降权，以及退化图刻度栏区域复核、争议标签多候选裁剪复核、融合标签末位精度采信）；`@chartear/extract-vlm` 具备 `loadWebGpuVlm` 真实模型懒加载（CDN ESM + `SmolVLM-500M-Instruct` q4，单次推理 20 秒超时，失败静默回退）、SmolVLM 友好提示词与容错输出解析器（`parseVlmOutput` / `normalizeVlmResult`，单测 11 条）及可插拔后端契约；`@chartear/bench` 具备 300 例合成集（四类故障）、60 例降质集、30 例合成透视压力集、真实管线报告指标（分图型、混淆矩阵、失败分类、耗时）与离线快照复算；多系列与不确定数据支持已覆盖规则问答、播报、核验与探索画布；`@chartear/extract-ocr` 支持旋转区域识别（`recognizeRotatedRegion`）与漂白空结果回退；`@chartear/extract-vlm` 已完成 13 样本多样本定量对照（仅补缺参考）。接口签名以各包 `src/index.ts` 为准，完整规划见 [开发手册 §11–§14](./docs/handbook.md)。

npm 内核形态（补充交付）：`pnpm pack:kernel` 产出 8 个 `chartear-*-1.0.0.tgz`（`dist-npm/`，已 gitignore；仓库内 `packages/*/package.json` 仍以 `.ts` 为入口，Vite/Vitest/tsx 直接消费源码），第三方空项目 `examples/npm-consumer` 只装 tarball 即可完成 Chart-IR 校验、核验（8/8）、播报与规则问答，实测输出见 [docs/npm-kernel.md](./docs/npm-kernel.md)。浏览器运行时资源（OCR wasm 与语言包、Tier 1 模型）仍由宿主页面提供；尚未发布公共 npm registry。

---

## 11. 目录结构

```text
chartear/
├── apps/web/                    # PWA（Vite + Preact）：上传、四模式、探索、问答、核验、设置、导出、最近记录
│   ├── bench.html               # 评测夹具页（仅 vite dev 用，不进产品构建）
│   ├── public/samples/          # 自制示例图 bar.svg / line.svg / pie.svg（MIT）
│   ├── src/deskew.ts            # 倾斜估计（剪切投影方差）与纠偏位图
│   └── src/{ui,explore,qa,verify,settings,export}/  # 界面组件、设置与导出
├── packages/
│   ├── ir/                      # Chart-IR v0.1 schema + 不变量 + fuse（三类图）+ 单测
│   ├── verify/                  # 8 条规则按图型阈值 + 置信度聚合 + 冲突话术 + 单测
│   ├── narrate/                 # 中文模板：overview / point / answer（三类图）+ 单测
│   ├── extract-geo/             # 像素几何：柱 / 折线（含圆点标记）/ 饼图扇区 + 单测
│   ├── extract-ocr/             # Tesseract.js 本地 OCR（eng+chi_sim 双遍漂白合并、旋转区域识别）+ 单测
│   ├── extract-vlm/             # loadWebGpuVlm 懒加载 + describeChart + 超时回退 + 单测
│   ├── media/                   # WebAudio 音高/声像/脉冲 + 探索器（柱/折线/饼）+ 单测
│   └── bench/                   # 合成集生成 / 指标 / 真实管线报告 / 离线快照 / CLI + 样例集 + 单测
├── docs/
│   ├── handbook.md              # 开发手册（唯一总纲）
│   ├── bench.md                 # 合成集评测报告（pnpm bench:real 生成，真实管线 300 例）
│   ├── bench-degraded.md        # 降质集评测报告（pnpm bench:degraded 生成，真实管线 60 例）
│   ├── bench-perspective.md     # 合成透视压力集评测报告（pnpm bench:perspective 生成，真实管线 30 例）
│   ├── bench-compare.md         # 有/无核验层对照实验（pnpm bench:compare 生成）
│   ├── bench-chartarena.md      # 外部 ChartArena 真实照片子集（本地按需下载、不进 CI；当前 micro 57.8% / macro 47.1%）
│   ├── bench-tier1.md           # Tier 1 多样本定量对照（13 样本，开发机探针，非 CI）
│   ├── a11y-audit.md            # axe-core WCAG 2.2 A/AA 自动化审计报告（PWA+离线包 66 次扫描 0 违规）
│   ├── offline-deploy.md        # 机构离线包生成、校验与部署说明
│   ├── a11y-walkthrough.md      # 读屏人工走查清单（自动化已覆盖项 + 13 屏走查表 + 记录表，待人工填写）
│   ├── one-pager.md             # 1 页说明（问题/方案/创新/数据/路线/链接/未验证声明）
│   ├── perf.md                  # 浏览器内性能打点（pnpm perf 生成，桌面无头口径）
│   ├── npm-kernel.md            # 8 个内核包 tarball 独立安装 demo 与一行 iframe 嵌入验证
│   ├── assets/                  # 5 张界面截图 overview/explore/ask/verify/mobile + demo.gif
│   ├── demo/                    # 演示视频底稿 chartear-demo-1.0.0.mp4 / .srt 与 README（口径声明）
│   ├── weekly/                  # 每周进度（最新 2027-01-04.md）
│   ├── naming.md                # 命名、仓库描述与话题口径
│   └── adr/                     # 架构决策记录（0001–0004）
├── examples/                    # blank-embed.html（一行 iframe 嵌入）、chart-reader.js / chart-reader.html（Web Component）与 npm-consumer/（空项目只装 tarball 的独立安装 demo）
├── scripts/                     # demo-ir.ts、bench-real.ts、e2e.ts、package-offline.ts、package-institution.ts、pack-kernel.mjs、check-embed.ts、check-institution.ts、check-a11y.ts、screen-reader-smoke.ts、probe-vlm.ts、perf.ts、capture-assets.ts、record-demo-video.ts、fetch-ocr-assets.mjs、lib/ 与脚本说明
├── .github/                     # Issue 模板与 CI / Deploy Pages 工作流
├── CHANGELOG.md / THIRD-PARTY.md / SECURITY.md / CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
└── LICENSE                      # MIT
```

---

## 12. 性能表现

运行时性能目前只有桌面无头浏览器下的端到端计时（合成集 300 例与示例图）；手机翻拍与移动真机时延尚未测量，不填估算值。以下为当前可复现的构建、测试与评测测量。

测试环境：Apple M5 Max、macOS（darwin）、Node.js v22.23.4、pnpm 12.31.0；日期 2027-01-02（构建/性能/外部集数据为 2026-12-29 至 2027-01-02 期间实测）。

测试方法：`pnpm test`、`pnpm build`、`pnpm build:single`、`pnpm package:offline`、`pnpm package:institution`、`pnpm check:institution`、`pnpm e2e`、`pnpm e2e:offline`、`pnpm check:embed`、`pnpm pack:kernel`（及 `examples/npm-consumer` 独立安装）、`pnpm perf`、`pnpm bench:real`、`pnpm bench:degraded`、`pnpm bench:perspective`、`pnpm bench:compare`、`pnpm bench:chartarena`（本地可选，不进 CI）、`pnpm check:screenreader`（虚拟读屏器冒烟，CI 已纳入）、`pnpm check:a11y`（axe-core 审计，CI 已纳入）、`pnpm probe:vlm`（Tier 1 多样本探针，开发机有头 Chrome，非 CI）、`pnpm bench --no-write`，读取 Vite 输出、报告与快照。

**环境说明**：以下 300 / 60 / 30 三集为 1.0.0 归档口径；2027-01-02 当前机器环境复跑与同环境 main 基线一致（合成 5 例未通过 / 误报率 0.4%、降质 13 例 / 11.7%、透视 0 例 / 0%），旧归档 `docs/bench.md` / `docs/bench-degraded.md` 未覆盖，不视为新回归。外部 ChartArena 与自建集合分开报告。

| 指标 | 数值 | 对比基线 |
| --- | --- | --- |
| 单元测试 | 34 个文件 / 278 条测试全部通过 | 无 |
| 无障碍自动化审计 | axe-core 4.14.1 + 无头 Chromium：PWA 与离线包各 33 次扫描（共 66 次），通过规则 / 实例 926 / 8705（每种构建），0 违规（critical/serious/moderate/minor 全 0）、0 待复核；自动化 ≠ 人工 VoiceOver/TalkBack 走查（[docs/a11y-audit.md](./docs/a11y-audit.md)） | 已入 CI（`check:a11y --all --no-write`） |
| 机构离线包 | `dist-institution/` 13 文件 10.44 MB + zip；manifest / SHA-256 / zip 校验一致，无头 Chromium 冒烟概览出现、页面异常 0、非预期外网请求 0（[docs/offline-deploy.md](./docs/offline-deploy.md)） | 已入 CI |
| PWA 首屏资源 | JS 241.67 kB（gzip 82.97 kB）、CSS 6.92 kB（gzip 1.98 kB） | 首屏 JS ≤ 500 kB |
| 单文件离线包 | `chartear.html` 249.15 kB（gzip 85.33 kB） | 无 |
| 完整离线包 | `dist-offline/` 11 个文件 10.34 MB；`dist-offline.zip` 10.34 MB（含 OCR 资源与示例图） | 无 |
| OCR 资源 | 5 个文件约 9.7 MB（`chi_sim 4.0.0_fast` 1.73 MB）；手动切 `best` 时约 19.9 MB | 手册 §21「OCR 模型 ≤ 15 MB」 |
| PWA 预缓存 | 8 项 / 243.68 KiB（OCR 资源不入预缓存） | 无 |
| 构建耗时 | 单文件约 105 ms；PWA 约 0.1–0.3 s（Vite 输出） | 无 |
| 浏览器内首句文本就绪（`pnpm perf`，桌面无头，离线单文件） | 柱状图 956.5 ms、折线图 434.6 ms、饼图 396.7 ms（点击示例 → 概览区出现首句类型/极值文本） | 首句 ≤ 3s 目标（不含系统 TTS 起播；中端 Android 真机未测） |
| 探索按键响应（`pnpm perf`，键盘路径 ←/→ → transcript 更新） | n=33（每类图预热后 11 次）：中位 0.6 ms、P90 0.9 ms、最大 1.1 ms | 探索响应 ≤ 150 ms（不含 Web Audio 起音与振动；触摸真机未测） |
| 内核包 tarball（`pnpm pack:kernel`） | 8 个 `chartear-*-1.0.0.tgz`（约 80 KB 合计）；空项目 `examples/npm-consumer` 只装 tarball 独立运行通过（规则 8/8、置信度 0.95） | 无 |
| 嵌入（`pnpm check:embed`） | 离线包 + `examples/blank-embed.html` 托管于本地：iframe 内示例柱状图概览出现（柱状图 / 共 5 根），页面异常 0、非预期外网请求 0（可选 Tier 1 请求 1 次，已拦截并静默回退）；`examples/chart-reader.html` 的 `<chart-reader>` Web Component：Shadow DOM iframe、`title`「听图 ChartEar 图表阅读器」、宿主高 600px、`chartear-result` 回传 `bar` · 5 点 · 核验 pass / 置信度 0.95 / 冲突 0 | 自动冒烟通过；非真机 |
| 单例端到端（合成集，客户端） | 中位 440 ms，P90 615 ms（几何 + OCR + 融合 + 核验 + 问答；无头 Chromium，含 OCR Worker 复用）；降质集同轮中位 803 ms / P90 1838 ms（随机器负载波动，alpha.7 归档为 648 / 1285 ms）；透视压力集中位 766 ms / P90 1162 ms（含透视校正重采样） | 首句 ≤ 3s 目标 |
| 300 例合成集真实跑分 | 分类 100.0%、结构 100.0%、数值误差中位 0.0% / P90 0.0%、冲突召回 100.0%、误报 0.0%、问答 100.0%；总耗时约 48 s；0 例未通过 | 手册 §20.2 初赛目标全部达标 |
| 60 例降质集真实跑分 | 分类 100.0%、结构 100.0%、数值误差中位 0.0% / P90 0.0%、召回不适用（无注入故障）、误报 0.0%、问答 100.0%；中位 803 ms / P90 1838 ms；0 例未通过 | 全部初赛目标达标（数值 P90 ≤ 8%、结构 ≥ 85%、问答 ≥ 90%、误报 ≤ 10%） |
| 30 例合成透视压力集 | 分类 100.0%、结构 100.0%、数值误差中位 0.0% / P90 1.8%、误报 0.0%、问答 100.0%；中位 766 ms / P90 1162 ms；0 例未通过 | 全部初赛目标达标（含浏览器内透视校正与斜拍饼图椭圆参数角采样） |
| 外部真实照片子集（`pnpm bench:chartarena`，ChartArena 中文 72 张，本地运行，不进 CI） | IR 100.0%、图型分类 100.0%、宽松数值召回 micro 57.8% / macro 47.1%、核验 pass 21 / warn 42 / fail 9 / 无 0（带金标数值的 pass 例 7/21 预测值全中）；柱 53.3% / 折线 59.8% / 饼 57.2%；扫描印刷 79.5% / 随拍印刷 42.9% / 随拍手绘 21.1%；中位 1541 ms / P90 5043 ms | 外部真实照片口径，与自建合成/降质/透视集分开报告（[docs/bench-chartarena.md](./docs/bench-chartarena.md)） |
| Tier 1 多样本定量对照（`pnpm probe:vlm`，13 样本，开发机有头 Chrome + Apple Metal-3，非 CI） | Tier 0 图型 13/13、数值命中 63/70（按序 59/70、全对 10/13）vs Tier 1 原始读数 4/70（按序 2/70、图型 0/13、解析成功 2/13）；补缺净增益 +0；单例耗时中位 772 ms vs 7785 ms | 仅单机型 13 样本；Tier 1 只作补缺参考、不接入自检（[docs/bench-tier1.md](./docs/bench-tier1.md)） |
| 对照实验（`docs/bench-compare.md`） | 有核验层 0 例未通过 vs 无核验层 64 例（合成 61 + 降质 3）；注入故障召回/可解释率 100% vs 0%；降质无核验层超阈值点数 3.0%，有核验层 0.0% | 证明核验层不是装饰（手册 §20.3） |
| 浏览器 E2E | `pnpm e2e` 与 `pnpm e2e:offline` 均通过：三张示例图、规则问答、核验；交互控件均有可访问名称；模式页签方向键切换且焦点跟随；探索画布方向键选中播报、空格钉住；读屏接管常驻 aria-live 状态区可读到播报；390×844 窄屏视口仿真（非真机）无横向溢出、主按钮最小高度 44px；非预期外网请求 0、页面异常 0 | 已纳入 CI |
| 评测离线复算 | `pnpm bench --dataset packages/bench/datasets/synthetic-300 --no-write`、`--dataset packages/bench/datasets/degraded-60 --no-write` 与 `--dataset packages/bench/datasets/perspective-30 --no-write` 复现以上指标 | 无 |

瓶颈分析：单文件产物 249.15 kB、PWA 首屏 JS 241.67 kB 均远低于 500 kB 首屏预算；主要运行时开销是 OCR 首次加载 Worker、WASM 与两个语言包（约 9.7 MB，之后由浏览器缓存复用），以及退化图上额外一次的刻度栏区域复核、刻度可疑时的逐位置裁剪多候选复核与争议标签复核（同轮降质集单例中位 803 ms、P90 1838 ms，仍低于 3 s 目标）。归档口径降质集 60/60、合成透视压力集 30/30 通过（已启用透视校正，斜拍饼图走椭圆参数角采样；真实翻拍样本未建立），2027-01-02 同环境对照 main 为合成 5 / 降质 13 / 透视 0 例未通过（0.4% / 11.7% / 0%，非新回归）；外部 ChartArena 中文 72 张 micro 57.8% / macro 47.1%（pass 21 / warn 42 / fail 9）；Tier 1 13 样本多样本对照 Tier 0 63/70 vs Tier 1 4/70、补缺净增益 +0（仅补缺参考）；桌面无头首句文本就绪实测 397–957 ms（柱状图 956.5 ms 最高，含首次 OCR 资源初始化），低于 3 s 目标但未含 TTS 起播与中端 Android 折算；探索按键→文本更新中位 0.6 ms / P90 0.9 ms（33 次），远低于 150 ms 目标但未含 Web Audio 起音与触摸真机手感（`docs/perf.md`）；包体与模型加载预算按 [开发手册 §21](./docs/handbook.md) 跟踪。

---

## 13. 安全与隐私

数据收集与存储：项目自身不收集、不上传、不保存任何图片、文本或个人信息；没有账号、Cookie、分析脚本或遥测；仓库不包含服务端组件。设置保存在本机 `localStorage`，最近记录（含缩略图与 Chart-IR）与可选 VLM 模型缓存保存在本机浏览器存储（IndexedDB / Cache Storage），可在设置面板清空。

网络请求：

| 场景 | 目标 | 说明 |
| --- | --- | --- |
| 加载地址与 OCR 资源 | 站点自身（同源） | `/ocr/` 下的 worker、WASM 与 `eng`/`chi_sim` 语言包，由部署方随静态站点托管 |
| Tier 1 VLM（仅在支持 WebGPU 且未开「仅基础模式」时） | `cdn.jsdelivr.net`（transformers.js 库）与 `hf-mirror.com`（模型权重） | 下载推理库与模型权重，图片只在浏览器内推理，不上传；无 WebGPU 或超时 20 秒回退 Tier 0；模型源可用 `VITE_VLM_HOST` 或本机 `localStorage["chartear.vlmHost"]` 覆盖 |
| 语音听写提问（用户主动点击时） | 由浏览器 `SpeechRecognition` 实现决定（如 Chrome / Edge 可能将录音发往浏览器厂商的语音服务） | 本项目代码不发送音频；无法保证离线，界面会提示；可改用键盘或系统输入法的语音输入 |

传输加密：由部署方通过 HTTPS 提供静态站点；VLM 依赖从 HTTPS CDN 下载。

权限模型：仅在用户点击「语音提问」时申请麦克风权限，用于本次听写；相机或文件选择权限在上传时按需申请，仅用于本次识别。

已知风险：浏览器内解析外部图片，畸形图片可能导致解析失败或内存占用升高，已限制输入尺寸与处理流程；Tier 1 依赖第三方 CDN（可用设置改为自建镜像）；依赖供应链风险通过 `pnpm-lock.yaml` 锁定版本并在新增依赖时登记到 [THIRD-PARTY.md](./THIRD-PARTY.md)。

漏洞上报渠道：通过 GitHub Security Advisories 私密上报，流程见 [SECURITY.md](./SECURITY.md)。

---

## 14. 兼容性说明

| 维度 | 支持范围 | 验证状态 |
| --- | --- | --- |
| 操作系统（开发与构建） | macOS、Linux、Windows | macOS 已验证（2026-12-28）；Linux、Windows 未验证 |
| Node.js | `>=22` | v22.23.4 已验证；其他 22.x 未验证 |
| 包管理 | pnpm `12.31.0` | 已验证 |
| 浏览器（构建产物） | 支持 ES2022 的现代浏览器（近两年的 Chrome、Edge、Safari、Firefox） | 无头 Chromium 桌面验证（PWA 与离线包 E2E），以及有头 Chrome（macOS）硬件 WebGPU 验证；Safari/Firefox 与移动端未验证 |
| 语音听写 | 实现 Web Speech API 的浏览器（Chrome、Edge 等） | 不支持时界面提示直接输入；未做跨浏览器验证 |
| Tier 1 VLM（可选） | 支持 WebGPU 的桌面 Chrome / Edge 等 | 13 样本多样本对照（`pnpm probe:vlm`，单机型有头 Chrome macOS + Apple Metal-3）：Tier 0 数值命中 63/70（按序 59/70、全对 10/13）vs Tier 1 原始读数 4/70（按序 2/70、图型 0/13、解析成功 2/13），补缺净增益 +0，单例耗时中位 772 ms vs 7785 ms；无头 Chromium 下生成步骤仍会卡住（20 秒超时回退 Tier 0）；不支持时自动回退 Tier 0；仅作补缺参考、不接入自检；样本仅单机型 13 例 |
| 读屏软件 | VoiceOver（iOS、macOS）、TalkBack（Android） | 未验证；验收清单见开发手册 §19 |
| 数据库 | 不适用 | 无服务端与数据库；本机使用 `localStorage` 与 IndexedDB |

明确不支持：Internet Explorer；不支持 WebAssembly 的旧版浏览器（具体版本下限待 W1 实测后确定）；无 WebGPU 的设备不会启用 Tier 1 增强（按设计降级为 Tier 0，而非不可用）。

---

## 15. 已知问题与限制

**已知问题**

| 问题描述 | 影响范围 | 临时规避方案 | 跟踪链接 |
| --- | --- | --- | --- |
| 真实手机翻拍/相机照片未验证；现有样本是合成图、60 例合成退化集、30 例合成透视压力集与外部 ChartArena 中文 72 张真实照片子集（micro 57.8% / macro 47.1%） | 真实拍照可能出现构图裁切、透视、强反光等问题 | 优先用清晰截图/扫描件；降质集、透视集与外部集指标均不代表真实手机翻拍表现 | [issues](https://github.com/ntars/chartear/issues) |
| 透视校正仅覆盖以直线族估计单应的工况：无坐标轴网格的饼图不做单应（靠椭圆参数角近似），强透视+缺线/强反光可能估计失败回退，未做镜头畸变与卷曲校正 | 极端视角/反光下仍有偏差 | 尽量正拍、让整张图表入镜并避免强反光；失败时核验会如实报冲突 | [issues](https://github.com/ntars/chartear/issues) |
| 中文 OCR 默认 `chi_sim 4.0.0_fast`（1.73 MB，5 个 OCR 文件约 9.7 MB），仍有少量标签识别错（如 `pie-025` 的「市场」读成「市」） | 个别标签 | 首次后由浏览器缓存；可用 `CHARTEAR_CHI_SIM_MODEL=best pnpm fetch:ocr` 切高精度包；标签缺失时核验会提示需确认 | [issues](https://github.com/ntars/chartear/issues) |
| 单文件 `chartear.html` 不含 OCR 资源，单独拷走时只能降级为几何（无数值） | 离线分发 | 用 `pnpm package:offline` 取完整离线包（`dist-offline/` 或 `dist-offline.zip`，含 `ocr/`） | [issues](https://github.com/ntars/chartear/issues) |
| Tier 1 VLM 原始读数仍不可靠（13 样本：Tier 1 4/70、按序 2/70、图型 0/13，补缺净增益 +0）；无头环境 `model.generate` 仍卡住 | VLM 增强质量 | `pnpm probe:vlm` 实取真实输出（`docs/bench-tier1.md`：Tier 0 63/70 vs Tier 1 4/70，中位 772 ms vs 7785 ms）；失败/超时 20 秒自动回退 Tier 0；不接入自检 | [issues](https://github.com/ntars/chartear/issues) |
| 300 例合成集故障覆盖 `label_mismatch` / `no_calibration` / `pie_sum` / `pie_transfer` 四类；堆叠柱已分段求和，双轴柱/折线已支持右轴标定，但右轴标定失败或读残仍明示只按左轴读 | 评测覆盖 | 降质集与透视集故障召回不适用（无注入故障）；外部集 `160a072d` 等右轴读残按左轴读并明示 | [issues](https://github.com/ntars/chartear/issues) |
| 语音听写依赖浏览器 `SpeechRecognition`（部分实现会把录音发往厂商服务） | 隐私与可用性 | 不点语音提问即不申请麦克风；可改为键盘或系统输入法语音输入 | [issues](https://github.com/ntars/chartear/issues) |

**当前限制**

界面与播报只支持中文；只支持柱状图、折线图、饼图三类图（其他图型会明确提示不支持）；OCR 语言包为 `eng+chi_sim`，其他语言不识别；中文标题/轴名已可识别，但图例名称偶有误读；设置与最近记录只保存在本机浏览器，不同步；导出为本地生成的单文件；核验结果只表示多路证据是否一致，不构成专业结论。

**未实现功能**

| 功能 | 状态说明 | 计划状态 |
| --- | --- | --- |
| 真实手机翻拍（相机实拍）与裁切鲁棒性 | 部分实现；透视校正已实现（30 例合成透视压力集 30/30 通过），已有 60 例合成退化集与外部 ChartArena 72 张真实照片子集（micro 57.8% / macro 47.1%），尚缺真实手机翻拍样本 | 需用户提供 20–30 张真实翻拍样本 |
| Tier 1 提示词调优（按 SmolVLM 模板约束 JSON 输出） | 提示词与容错解析器已重写、单测 21 条通过；13 样本多样本定量对照已完成（`docs/bench-tier1.md`：Tier 0 63/70 vs Tier 1 4/70，补缺净增益 +0），原始读数仍漏读/错序，仅单机型 13 样本 | 以真实输出为基线迭代提示词 / 解码策略，并扩到多机型/更多样本 |
| 读屏软件全流程验收（VoiceOver / TalkBack） | 自动化已覆盖可访问名称、键盘路径、读屏状态区、窄屏仿真、axe-core WCAG 2.2 A/AA 审计（`pnpm check:a11y`，PWA+离线包 66 次扫描 0 违规，`docs/a11y-audit.md`）与虚拟读屏器整树遍历（`pnpm check:screenreader`）；人工走查清单见 `docs/a11y-walkthrough.md`，尚未人工走查；自动化 ≠ 人工走查 | 需人工在 iPhone / Android 设备上走查填表 |
| 三设备 E2E（Safari/Firefox/移动端） | 目前仅无头 Chromium 的 PWA 与离线包 E2E，已纳入 CI | 未排期 |
| 更多故障类型（遮挡等）与降质集 | 合成集已覆盖四类注入故障；降质集归档口径 0/60 未通过、误报 0.0%（2027-01-02 当前机器环境同环境对照 main 为 13/60、误报率 11.7%，与 main 基线一致、非新回归）；双轴/堆叠已部分解析但仍有残留 | 未排期 |
| npm 内核发布到公共 registry | 8 个 `@chartear/*` 包已打成 tarball，由空项目 `examples/npm-consumer` 独立安装运行验证（`docs/npm-kernel.md`）；嵌入两种形态（一行 iframe 与 `<chart-reader>` Web Component）均经 `pnpm check:embed` 自动验证；**未发布到公共 npm registry**（需 npm 账号凭据） | 有 npm 凭据后 `npm publish dist-npm/*.tgz` |
| 真人实拍版 Demo 视频（2′30″） | 已有 `docs/demo/chartear-demo-1.0.0.mp4`（约 1′37″，无头脚本截帧 + 系统合成旁白，**底稿**，本次未重录）；缺真人手指特写、真实读屏画面、真实播报音频与飞行模式实拍，字幕为外挂 `.srt` 未烧录 | 1.0 后续（不递增版本号） |
| 真实视障用户测试 | 未开始；owner 已约定等识别指标更高后再做（测试方案与记录表模板已备） | 1.0 后续（不递增版本号） |
| 中端 Android 真机性能 | 未做；当前只有桌面无头 Chromium 口径（首句 397–957 ms、探索按键中位 0.6 ms，`docs/perf.md`） | 1.0 后续（不递增版本号） |
| Tier 1 多机型 / 更多样本 | 仅单机型（Apple Metal-3）13 样本，Tier 1 只作补缺参考 | 1.0 后续（不递增版本号） |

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
| 折线图与饼图全链路、中文 OCR（chi_sim 高精度包 + 双遍漂白）、Tier 1 VLM 懒加载接入、Web 完整功能（四模式 / 教程 / 取消 / 历史 / 导出 / 语音听写）、300 例合成集真实跑分 | 已完成 | 1.0.0-alpha.4 |
| 降质鲁棒性（倾斜纠偏、刻度一致集、圆点抗糊、模糊图条件反锐化）、四类故障、60 例降质集跑分、OCR 资源瘦身至 9.7 MB、完整离线包、浏览器 E2E 入 CI、有头硬件 WebGPU VLM 实测 | 已完成 | 1.0.0-alpha.5 |
| 自检驱动的定向复核（刻度栏区域复核、争议标签多候选裁剪复核、融合末位精度采信）、核验规则补强（点数—横轴刻度交叉核对、对数轴判据）、降质集 13→4 例未通过、误报 15.0%→1.7%、P90 5.6%→0.0% | 已完成 | 1.0.0-alpha.6 |
| 降质集剩余 4 例清零（纵轴刻度模型重建、饼图图例单汉字/拉丁乱码补全）、双轴/堆叠柱检测与核验明示降权、有/无核验层对照实验、`docs/bench/` 版本归档 | 已完成 | 1.0.0-alpha.7 |
| Tier 1 提示词与输出解析重写（SmolVLM 单行 JSON 示例 + 容错解析）、读屏接管常驻 aria-live 状态区与键盘/窄屏自动化、合成透视压力集 30 例基线、评测归档 `docs/bench/v1.0.0.md` | 已完成（真实 WebGPU 已复测：`docs/bench-tier1.md`；读屏人工走查未做） | 1.0.0 |
| 透视校正落地（浏览器内霍夫直线 + 消失点单应估计 + 双线性重采样，`apps/web/src/perspective.ts` + 3 条单测）、饼图斜拍椭圆参数角采样、首块跨 0° 图例对齐修复；透视压力集 20/30 → 0/30 未通过，降质集 60/60 与合成集 300/300 不回归 | 已完成 | 1.0.0 |
| 1.0.0 补充交付：内核 8 包 tarball 独立安装 demo、空白 HTML 一行 iframe 嵌入冒烟、浏览器性能打点 `docs/perf.md`、1 页说明、5 张界面截图与 `demo.gif`、约 1′37″ 脚本化演示视频底稿、标签 `v1.0.0` | 已完成（GitHub Release `v1.0.0` 已发布三资产；npm registry 发布仍需账号凭据；视频为底稿非真人实拍） | 1.0.0 |
| 无障碍自动化审计（axe-core WCAG 2.2 A/AA，PWA+离线包 66 次扫描 0 违规）、Tier 1 多样本定量对照（13 样本，Tier 0 63/70 vs Tier 1 4/70，净增益 +0）、虚拟读屏器冒烟 | 已完成（自动化 ≠ 人工走查；Tier 1 仍只作补缺参考） | 1.0.0 |
| 规则问答与播报多系列/不确定数据、探索画布多系列覆盖、机构离线包（`package:institution` / `check:institution`） | 已完成 | 1.0.0 |
| ChartArena 第十九至二十二轮（饼图微小伪分界合并、横轴类目旋转 OCR 与刻度位置对齐等）：中文 72 张 micro 57.8% / macro 47.1%，pass 21 / warn 42 / fail 9 | 已完成（外部集口径，单列报告） | 1.0.0 |
| 真实手机翻拍样本、读屏人工验收（VoiceOver / TalkBack）、三设备真机 E2E、中端 Android 性能、真实视障用户测试 | 未完成（owner 已约定真实用户测试暂缓；自动化审计 0 违规 ≠ 人工走查） | 1.0 后续（不递增版本号） |
| npm registry 公开发布、真人实拍版 Demo 视频 | 未完成（GitHub Release `v1.0.0` 三资产已发布；tarball 与两种嵌入形态已验证；npm 发布需账号凭据） | 1.0 后续（不递增版本号） |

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

- [项目说明 `PROJECT.md`](./PROJECT.md) —— 解决什么问题、怎么做的、用了哪些技术、做到哪一步、关键文件与目录、系统自检现状与下一步验证
- [1 页说明 `docs/one-pager.md`](./docs/one-pager.md) —— 问题 / 方案 / 创新 / 数据 / 路线 / 链接 / 未验证声明，一页可读完
- [无障碍自动化审计 `docs/a11y-audit.md`](./docs/a11y-audit.md) —— axe-core WCAG 2.2 A/AA 审计（PWA+离线包 66 次扫描 0 违规；自动化 ≠ 人工 VoiceOver/TalkBack 走查）
- [机构离线包部署与校验 `docs/offline-deploy.md`](./docs/offline-deploy.md) —— `pnpm package:institution` / `pnpm check:institution`、manifest / SHA-256 / zip / 无头冒烟
- [ChartArena 外部集 `docs/bench-chartarena.md`](./docs/bench-chartarena.md) 与 [Tier 1 多样本对照 `docs/bench-tier1.md`](./docs/bench-tier1.md) —— 外部真实照片口径（中文 72 张，micro 57.8% / macro 47.1%）与 Tier 1 13 样本对照（仅补缺参考）
- [性能打点 `docs/perf.md`](./docs/perf.md) —— 浏览器内首句文本就绪与探索按键响应（桌面无头 Chromium 口径，`pnpm perf` 生成）
- [内核包与嵌入 `docs/npm-kernel.md`](./docs/npm-kernel.md) —— 8 个 `@chartear/*` 包 tarball 独立安装 demo、一行 iframe 与 `<chart-reader>` Web Component 嵌入验证
- [演示素材 `docs/assets/`](./docs/assets/) 与 [演示视频底稿 `docs/demo/`](./docs/demo/README.md) —— 5 张界面截图、10 秒 `demo.gif`、约 1′37″ 脚本化录屏 + 合成旁白（非真机实拍，口径见 README）
- [每周进度 `docs/weekly/`](./docs/weekly/) —— 每周记录做了什么、卡在哪里、系统自检到哪一步、下周计划（最新 [2027-01-04.md](./docs/weekly/2027-01-04.md)）
- [开发手册 `docs/handbook.md`](./docs/handbook.md) —— 产品定义、交互规范、Chart-IR、三路提取、核验规则、评测体系、排期与分工（唯一总纲）
- [命名与元数据 `docs/naming.md`](./docs/naming.md) —— 仓库名、仓库描述、话题与版本口径
- [架构决策记录](./docs/adr/) —— ADR-0001 纯浏览器零服务器、ADR-0002 Tier 0 不依赖大模型、ADR-0003 monorepo 骨架、ADR-0004 降质鲁棒性与离线包修订
- [贡献指南](./CONTRIBUTING.md) · [变更日志](./CHANGELOG.md) · [安全政策](./SECURITY.md) · [行为准则](./CODE_OF_CONDUCT.md) · [第三方声明](./THIRD-PARTY.md)
- 其他语言版本：[English](./README.en.md)
