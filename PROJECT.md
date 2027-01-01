# 听图 · ChartEar —— 项目说明

> 版本 `1.0.0`（2026-12-28，只做当前版本，不再递增版本号）· 在线体验 <https://ntars.github.io/chartear/> · 仓库 <https://github.com/ntars/chartear> · MIT
>
> 本文按「解决什么问题 → 怎么做的 → 用了哪些技术 → 做到哪一步 → 关键文件在哪 → 系统自检到哪一步 → 下一步验证什么」组织，供导师、评委与人工核对使用。开发周报见 [docs/weekly/](./docs/weekly/)。
>
> **2026-12-29 补充交付（版本仍固定 `1.0.0`）**：内核 8 包 tarball 独立安装 demo、一行 iframe 与 `<chart-reader>` Web Component 嵌入冒烟（`docs/npm-kernel.md`）、浏览器性能打点（`docs/perf.md`）、1 页说明（`docs/one-pager.md`）、5 张界面截图与 `docs/assets/demo.gif`、约 1′37″ 脚本化演示视频底稿（`docs/demo/`）、标签 `v1.0.0` 已推送到当前 `main`，GitHub Release `v1.0.0` 已发布（单文件 / 离线包 / 内核 tarball 三资产）。npm registry 公开发布仍需账号凭据；视频为底稿非真机实拍。

## 1. 解决什么问题

图形是人类获取信息的重要方式，但视障读者面对一张柱状图、折线图或饼图时，读屏软件往往只念出一声「image」：既不知道整体讲了什么，也不能逐点探索细节、开口追问，更无法判断读到的数字可不可信。现有 AI 描述工具只给一段一次性概括，读者只能被动接受，出了错也无从察觉。

听图 ChartEar 要在浏览器里把一张图变成**可听、可摸、可问、可核验**的结构化信息：先听懂整体，再用手指导航细节，随时提问，并且系统主动说出「哪里可能错了、更信哪一路证据、为什么」。

## 2. 怎么做的

1. **读出来**：图像先做透视校正（`apps/web/src/perspective.ts`：中性深色墨迹霍夫直线 + PCA 精修 → 水平线族消失点与竖轴交点 1D 投影拟合单应 → 双线性反向重采样，仅在明显梯形/斜四边形即边长比偏离 1 超过 1.2% 时触发），再做小角度倾斜估计与纠偏（`apps/web/src/deskew.ts`，±6° 剪切投影纠偏），然后三路独立提取——像素几何（`extract-geo`：柱高/折线点位/饼图扇区角度 + 纵轴刻度标定）、图上文字 OCR（`extract-ocr`：Tesseract.js 双遍识别 + 模糊图条件反锐化；退化图另对纵轴刻度栏做区域复核、对争议标签做多候选裁剪复核、刻度可疑时逐位置裁剪复核并按等差步长重建刻度模型）、可选的 Tier 1 小模型 VLM（`extract-vlm`：`SmolVLM-500M-Instruct` q4，仅补缺；提示词改为 SmolVLM 友好的单行 JSON 示例，解析器容错重写并以 11 条单测锁定；2026-12-29 有头 Chrome + Apple Metal-3 真实 WebGPU 单样本复测已取到输出，见 `docs/bench-tier1.md`，示例柱状图 5 个值命中 4 个、按序 3/5，仍只作补缺参考、不参与自检）。三路结果在 `packages/ir/src/fuse.ts` 融合为统一的 **Chart-IR**（图型、轴、刻度、系列、每个点的值/像素位置/来源 `source`/置信度 `confidence`/标记 `flags`），刻度标定用两两刻度假设一致集重拟合，标签与几何差在末位精度内时采信印刷标签；检测到右侧刻度列（双轴）或分段柱（堆叠）时在 IR `unsupported` 标注。
2. **摸出来**：前端（`apps/web`，Preact + Vite）把 Chart-IR 变成语音播报（`narrate`：先整体后局部）、手指/键盘探索（`explore`：音高随数值、声像随位置、停住播报、轻点钉住；折线连续滑音、饼图按扇区）、规则问答与语音听写（`qa`：10 类意图，带引用点）。
3. **验出来**：`packages/verify` 用 8 条规则交叉核验几何、标签与图注（含点数—横轴刻度一致、对数轴回归判据），产出 `VerificationReport`（通过/注意、冲突列表、每条冲突的「给用户听的话术」与「处理方式」、整体置信度）。核验发现标签与几何冲突或刻度可疑时，管线会做定向裁剪复核并重新融合；只有复核仍与几何不一致（真实错标）才保留冲突。堆叠柱已拆段求和：几何层给各段、融合层按段标定、核验层比对段和 vs 整柱（阈值 5%，超差报 `sum_mismatch`）；双轴柱状图解析右轴刻度写 `yAxisRight`，点位按标签更接近哪组刻度归属（命中标 `right_axis`）；饼图须全部扇区有图注且合计 100±2 才算通过（缺图注或全空读数报 `label_missing`）；拆不出段、折线双轴或右轴标定失败仍明示不支持（`stacked_chart` / `dual_axis`，封顶 0.5 / 0.6）。界面「核验」页签、播报与导出文件都直接使用这份报告。
4. **离线和分发**：纯静态 PWA（`pnpm build`）、单文件（`pnpm build:single`）、完整离线包（`pnpm package:offline` → `dist-offline/` 与 `dist-offline.zip`）。零后端、零账号、零 API Key，图片不出设备。内核侧 `pnpm pack:kernel` 把 8 个 `@chartear/*` 包打成 tarball（`dist-npm/*.tgz`）供第三方独立安装，`examples/blank-embed.html` 演示一行 `<iframe>` 嵌入，`examples/chart-reader.js` + `chart-reader.html` 提供 `<chart-reader>` Web Component（Shadow DOM iframe + 属性 + `chartear-result` 事件），`pnpm check:embed` 自动冒烟覆盖两种嵌入形态；内核包尚未发布到公共 npm registry。

## 3. 用了哪些技术

| 层 | 技术 | 说明 |
| --- | --- | --- |
| 语言与工程 | TypeScript 6.0.x、pnpm workspace（`apps/web` + 8 个包）、Node ≥ 22 | 单一 `main` 主干；Chart-IR v0.1 是唯一数据契约 |
| 前端 | Preact、Vite、PWA（Service Worker 预缓存）、Web Audio、Vibration API、IndexedDB、`SpeechRecognition`（可选） | 静态托管即可运行；无服务端代码 |
| OCR | Tesseract.js 7.0.0（worker + WASM，本地 `public/ocr` 资源） | `eng 4.0.0_fast` + `chi_sim 4.0.0_fast`（默认，5 个文件约 9.7 MB；`CHARTEAR_CHI_SIM_MODEL=best` 可切高精度包） |
| 几何 | 自写 Canvas 像素分析（未引 OpenCV） | 柱：饱和度分割 + 连通域；折线：圆点检测 + 局部厚度抗糊 + RDP；饼：连通域合并扇区；倾斜：剪切投影方差（±6°）+ 透视单应校正（霍夫直线族消失点，`perspective.ts`）；饼图斜拍按彩色像素二阶矩椭圆形状矩阵参数角采样 |
| 核验 | 自写规则引擎（`@chartear/verify`） | 8 条规则 + 冲突话术 + 置信度聚合，不修改数值本身 |
| 可选 VLM | `@huggingface/transformers` 3.8.1（CDN ESM 动态加载）+ `SmolVLM-500M-Instruct` q4 / WebGPU | 懒加载、单次推理 20 秒超时、失败静默回退 Tier 0；提示词与输出解析已重写并单测锁定；2026-12-29 有头 Chrome + Apple Metal-3 真实 WebGPU 单样本复测已取得输出（加载 14.2–15.1 s / 冷启动 18.98 s、推理 7.3–12.9 s，示例柱状图金标命中 4/5、按序 3/5），仅作补缺参考、不参与自检 |
| 评测 | Vitest、playwright-core（无头 Chromium）、自写夹具页 `apps/web/bench.html` | 300 例合成集（含四类注入故障）+ 60 例降质集 + 30 例合成透视压力集（keystone/oblique 各 15）+ 有/无核验层对照实验 + 外部 ChartArena 真实照片子集（中文 72 张，本地按需下载，不进 CI）；报告、版本归档与快照可离线复算 |

## 4. 做到哪一步

当前版本 `1.0.0`（只做当前版本，不再递增版本号）。三类图（柱状图 / 折线图 / 饼图）在 **Tier 0（不上大模型）** 下已走通：上传或示例图 → 几何 + 中文 OCR → Chart-IR → 核验 → 语音播报 → 探索 → 规则问答，并在桌面 Chromium 上通过浏览器端到端测试（PWA 与离线包两种形态，含自动化无障碍与 390×844 窄屏仿真）。

| 实测项（2026-12-28，`chi_sim 4.0.0_fast`） | 结果 |
| --- | --- |
| 300 例合成集（`pnpm bench:real`，含 60 张四类注入故障） | 分类 100.0%、结构 100.0%、数值误差中位 0.0% / P90 0.0%、冲突召回 100.0%、误报 0.0%、问答 100.0%；单例中位 440 ms / P90 615 ms；0 例未通过 |
| 60 例降质集（`pnpm bench:degraded`，模糊/旋转/JPEG/低清/反光/偏色各 10 张） | 分类 100.0%、结构 100.0%、数值误差中位 0.0% / P90 0.0%、问答 100.0%、误报 0.0%；单例中位 803 ms / P90 1838 ms（同轮机器负载偏高，alpha.7 归档 648 / 1285）；0 例未通过 |
| 30 例合成透视压力集（`pnpm bench:perspective`，keystone/oblique 各 15） | 分类 100.0%、结构 100.0%、数值误差中位 0.0% / P90 1.8%、误报 0.0%、问答 100.0%；中位 766 ms / P90 1162 ms；**0 例未通过**（已启用浏览器内透视校正与斜拍饼图椭圆参数角采样）；本集为合成单应变形，不等同真实手机翻拍 |
| 对照实验（`pnpm bench:compare`，`docs/bench-compare.md`） | 有核验层 0 例未通过 vs 无核验层 64 例（合成 61 + 降质 3）；注入故障召回/可解释率 100% vs 0%；干净图 240 张误报 0.0%、故障图 60 张 warn 10 / fail 50 |
| 外部真实照片子集（`pnpm bench:chartarena`，ChartArena 中文 72 张，2026-12-31） | 管线成功产出 IR 100.0%、图型分类 100.0%、宽松数值召回 micro 52.1% / macro 45.5%、核验 pass 21 / warn 42 / fail 9 / 无 0（pass 口径已收紧：饼图须全扇区图注核对、缺图注报 `label_missing`；带金标数值的 pass 例 7/21 预测值全部命中）；中位 1682 ms / P90 5100 ms；柱 24 例 53.3%（9/12/3）、折线 24 例 51.6%（11/7/6）、饼 24 例 52.4%（1/23/0，0 fail；召回 42.2%→52.4%）；扫描印刷 70.7%、随拍印刷 39.2%、随拍手绘 21.1%；几何/融合第十九轮（饼图彩色窄段/笔触/描边合并与灰阶 RANSAC 椭圆/极坐标脊线、饼外标注角度配对与低置信「数字%」兜底）后复跑，`077942e4` 5→8/8、`1948a4ed` 8→9/9、`109c1c06` 0→4/10、`11ad3a9f` 2→7/10、`0527eb57` warn→pass；第二十轮（v0.36，折线双轴右轴标定、柱纵轴刻度栏上方候选放宽、标定可疑时左刻度栏区域 OCR 复核、`rebuildTickModel` 支持 3/4/6/8 步长）后复跑指标持平：micro 52.1% / macro 45.5%、pass 21 / warn 42 / fail 9 / 无 0、柱 53.3% / 折线 51.6% / 饼 52.4%、扫描印刷 70.7% / 随拍印刷 39.2% / 随拍手绘 21.1%，逐例零回退（`1d4955bc` 刻度由 18/30/42 重建为 12..42 步长 6，其余 71 例不变）；第二十一轮（v0.38，2027-01-02，饼图微小伪分界合并 `collapseTinyPieSlices` <2% 并入更大邻扇区 + 折线中文类目行重采样兜底）后复跑：**micro 52.1%→52.9% / macro 45.5%→46.7%**，核验 pass 21 / warn 42 / fail 9 / 无 0 不变；**饼 52.4%→57.2%、随拍印刷 39.2%→41.9%**（柱 53.3%、折线 51.6%、扫描印刷 70.7%、随拍手绘 21.1% 不变）；逐例零回退：`109c1c06` 4→6/10、`10f94e3f` 4→5/11、`25b92d9e` 4→5/10、`2600b276` 3→5/8、`28131f99` 2→4/10，其余 65 例逐例不变；残留：手绘柱/折线纵轴刻度手写/低清 OCR 读不出仍保持未标定、`160a072d` 右轴刻度读残仍只按左轴、`1d4955bc`/`13d7a61f` 多系列未拆、`17c79247` 横轴日期缺失；外部数据集只报聚合指标、图片/标注不入库、不进 CI；外部真实照片口径，不与合成/降质/透视集混报 |
| 外部真实照片第二十二轮（`pnpm bench:chartarena`，ChartArena 中文 72 张，2027-01-02，v0.40） | 横轴类目 OCR 与刻度位置对齐：`extract-ocr` 新增 `recognizeRotatedRegion`（旋转去白边 + PSM 11 稀疏文字 + 相邻词合并 + 坐标反旋）、`recognizeRegion` 可选放大倍数、`recognizeVariant` 漂白空结果退回未漂白（白底彩字可读）；`pipeline` 新增 `recheckXAxisLabels`（底部横向区域 OCR + 轴下 ±45° 旋转 OCR）与 `detectCategoryTicksFromBitmap`（局部墨迹 + 固定阈值列峰刻度检测、等距正则化、曲线范围过滤），`recheckDisputedLabels` 覆盖全部系列并清理圆点标记伪标签；`ir/fuse` 支持 `xTicks` 直接按刻度采样、同行相邻词合并、缺刻度等距补全、隔点类目展开容忍个别误读、候选行逐行尝试与宽度上限、重采样防变稀闸门。ChartArena 72 张复跑：IR 100.0%、图型分类 100.0%、**micro 52.9%→57.8% / macro 46.7%→47.1%**、核验 pass 21 / warn 42 / fail 9 / 无 0 不变；**折线 51.6%→59.8%、扫描印刷 70.7%→79.5%、随拍印刷 41.9%→42.9%**（柱 53.3%、饼 57.2%、随拍手绘 21.1% 不变）；逐例仅 `17c79247` 149→195/224、`00071c7e` 19→22/42 上升，其余 70 例逐例零回退；中位 1541 ms / P90 5043 ms；新增 5 条单测（34 文件 278 条） |
| 外部真实照片第二十三轮（`pnpm bench:chartarena`，ChartArena 中文 72 张，2027-01-01，v0.41） | 深底亮柱切分与柱顶亮字标签定向复核 + 低对比标签裁剪兜底：`extract-geo` 的 `pickBrightBars` 按列亮像素数切分被高光细线连成一块的亮柱、`pickBars` 同时评估严格轮与放宽轮取柱数更多者；`extract-ocr` 新增 `stretchContrastInPlace` 与 `recognizeBrightLabelCandidates`（深底亮字多阈值反相二值化投票），`recognizeCropCandidates` 常规路径无数值候选时追加对比度拉伸兜底；`pipeline` 新增 `recheckBarLabels`（未标定竖向柱状图柱顶亮字标签定向复核），`recheckDisputedLabels` 清理极扁/极窄低置信单字碎片。ChartArena 72 张复跑：IR 100.0%、图型分类 100.0%、**micro 57.8%→58.6% / macro 47.1%→48.2%**、核验 pass/warn/fail/无 21/42/9/0→**23/42/7/0**；**柱 53.3%→56.5%**、扫描印刷 79.5%→81.1%（折线 59.8%、饼 57.2%、随拍印刷 42.9%、随拍手绘 21.1% 不变）；逐例 `07158db1` 2→10/10（+8 匹配，10 根亮柱与柱顶亮字全读出）、`0ddfa99c` fail→pass（15/16，306→360 与几何融合）、`1d7130d4` fail→pass（9/12，删除 9×5px 低置信「7」碎片），其余 69 例逐例零回退、零状态回退；中位 1588 ms / P90 5368 ms；新增 3 条单测（34 文件 281 条） |
| 虚拟读屏器冒烟（`pnpm check:screenreader`，2026-12-29） | `@guidepup/virtual-screen-reader` 0.36.0（MIT，仅 devDependency，自包含浏览器包注入离线包页面）从 `document.body` 逐节点遍历：概览态朗读 136 个短语并读到 `end of document`；概览摘要、三张示例按钮可访问名称、模式页签 tab 角色被读到；未命名按钮 0；读屏接管状态区播报文本可被读到；页面异常 0；**虚拟读屏器 ≠ 人工 VoiceOver / TalkBack 走查**（人工清单仍待填） |
| 机构离线包与分发校验（2027-01-02，`3626d0a`） | `pnpm package:institution` 产出 `apps/web/dist-institution/`（13 文件 10.44 MB，含 `chartear.html`、`ocr/`、`samples/`、机构版 `README.txt`、`manifest.json` 版本/构建时间/文件清单+SHA-256、`SHA256SUMS`）与 zip；`pnpm check:institution` 校验 manifest/大小/SHA-256/zip 一致并无头 Chromium 冒烟（概览出现、页面异常 0、非预期外网请求 0），支持 `SOURCE_DATE_EPOCH` 可复现，CI 已纳入打包+校验；`docs/offline-deploy.md` 含部署与校验说明；测试 33 文件 256 条 |
| 探索画布多系列覆盖（2027-01-02，`ae8ad16`） | `createExplorer` 当前系列状态，`[`/`]`、Shift+←→ 或按钮循环切换（保持类目位置，切换播报「第 2 条线（华南），2021 年，10」）；叠加层/冲突圈按当前系列绘制；核验「在图上定位」按 `seriesId` 定位对应系列点；AskPanel 钉住提示带系列；`point()` 多系列自然措辞、单系列不回归；新增 11 条单测 + 多系列无头 E2E（测试现为 34 文件 273 条）；残留：手势命中不自动识别系列、axe 多系列未单扫 |
| 语音输入正式化（2027-01-02，`e29df2c`） | 新增 `apps/web/src/qa/voice.ts`（能力检测、错误分类映射、可重试状态机、15 秒超时、点击才创建识别器、zh-CN 可配置）与 16 条单测；AskPanel 常驻 `role=status`、`aria-pressed`、隐私说明与不支持提示；覆盖 not-allowed/service-not-allowed/no-speech/audio-capture/network/aborted/language-not-supported/timeout/empty-result/start-failed/unknown；mock SpeechRecognition E2E；`check:a11y --all` 66 次 0 违规；真机 SpeechRecognition 与人工读屏走查未做 |
| 规则问答与播报增强（2027-01-01，`3190521`） | 多系列：未点名系列时逐系列概括（极值/求和/趋势/差值/排名/占比/点数），点名系列只答该系列且引用带系列名，预设问句同步适配；缺值/未标定不编数字改说相对位置并提醒只能相对比较；饼图 `label_missing` 按角度估标不确定并指出缺标注块；`vlm_only`/低置信点提示只作参考；「哪些不确定/为什么」逐条读 VerifyReport 带目标点与具体原因；新增 `packages/narrate/test/uncertain-multi.test.ts` 13 条单测 |
| 单元测试 | 35 个文件 297 条通过（语音输入 16 条、探索多系列 11 条、机构离线包 8 条、问答/播报多系列与不确定数据 13 条、第二十二轮 5 条、第二十三轮 3 条、第二十一轮新增 6 条：饼图微小伪分界合并 3、折线中文类目行重采样兜底 3；第二十轮新增 5 条：折线双轴右轴标定 2、3/4/6/8 步长刻度重建 2、柱纵轴刻度栏上方候选 1；新增 Tier 1 解析 11 条、透视压力集 1 条、透视校正 3 条、ChartArena 抽数/匹配 5 条、几何层误判回归 13 条（第一/二轮各 3 条、第四/五/六/七轮各 2/2/2/1 条）、横向条形图 4 条、探索画布冲突高亮 4 条、核验证据芯片 4 条、冲突定位联动 1 条、等比（对数）刻度重建 3 条、堆叠柱分段求和 4 条、双轴右轴解析 2 条、核验 pass 口径收紧 4 条、标定聚类/可信度/放宽回退 3 条、几何/融合第十四轮 7 条（多系列合并域放宽与图框排除 2 条、按类目重采样 5 条）、几何/融合第十五轮 8 条（多系列主色拆分 2 条、多系列融合 2 条、多系列核验 2 条、多系列播报 2 条）、几何/融合第十六轮 10 条（堆叠柱分段 1 条、分组柱拆列与浅黄柱 2 条、标定去重与外推 2 条、时间轴降序 2 条、数字碎片合并 3 条）、几何/融合第十七轮 1 条（图例色点 + 彩色水平直线）、几何/融合第十八轮 4 条（黑白/同色线型多系列拆分与点数对齐）、几何/融合第十九轮 5 条（手绘彩色饼描边+笔触 1、灰阶白缝饼图 1、饼外环绕标注角度配对 1、单数字碎片与两位裸数字 1、低置信明确百分比候选 1）；其中核验包含双轴/堆叠/标注缺失/多系列 12 条） |
| 浏览器 E2E | `pnpm e2e`（PWA）与 `pnpm e2e:offline`（离线包）通过：三张示例图、规则问答、核验；交互控件均有可访问名称；模式页签方向键且焦点跟随；探索画布方向键与空格钉住；读屏接管常驻状态区非空；390×844 窄屏仿真无横向溢出且主按钮 ≥44px；非预期外网请求 0、页面异常 0 |
| 构建产物 | PWA 首屏 JS 241.67 kB（gzip 82.97 kB）；单文件 `chartear.html` 249.15 kB（gzip 85.33 kB）；完整离线包 11 个文件 10.34 MB（zip 10.34 MB） |
| CI（`.github/workflows/ci.yml`） | 格式、lint、类型、单测、构建、单文件、离线包、两条 E2E、`check:a11y --all --no-write`（axe-core 审计）、`bench:real`/`bench:degraded`/`bench:perspective` 各 3 例冒烟、三份快照离线复算（含 perspective-30） |
| Tier 1 VLM | 提示词为单行 JSON 示例 + 解析器容错重写并以单测锁定（新增截断 JSON 修复与 vlm-suite 单测）；**2027-01-01 多样本定量对照**（`pnpm probe:vlm`，13 样本，`docs/bench-tier1.md`，有头 Chrome 159 + Apple Metal-3）：Tier 0 图型 13/13、数值命中 63/70（按序 59/70，全对 10/13）；Tier 1 原始读数 4/70（按序 2/70，图型 0/13，解析成功 2/13、为空 10、推理超时 1 静默回退）；补缺消融净增益 +0（仅 1 例补标题/轴名）；单例耗时中位 772 ms vs 7785 ms；仍只作 `vlm_only` 补缺参考，**不参与主流程与自检** |
| 内核包独立安装（2026-12-29，`pnpm pack:kernel`） | 8 个 `@chartear/*` 包编译为 ESM 并 `npm pack` 到 `dist-npm/*.tgz`（约 80 KB 合计）；不含仓库源码的空项目 `examples/npm-consumer` 只装 `ir`/`verify`/`narrate` 三个 tarball 即跑通：Chart-IR 校验通过、核验状态 pass / 置信度 0.95 / 规则通过 **8 / 8**、播报与规则问答输出正确（`docs/npm-kernel.md`） |
| 一行 iframe 嵌入（2026-12-29，`pnpm check:embed`） | `examples/blank-embed.html` 全文一行 `<iframe>` 嵌入离线包；无头 Chromium 实测 iframe 内示例柱状图概览出现（柱状图 / 共 5 根）、页面异常 0、非预期外网请求 0（可选 Tier 1 请求 1 次，已拦截并静默回退） |
| `<chart-reader>` Web Component 嵌入（2026-12-29，`pnpm check:embed`） | `examples/chart-reader.js`（无依赖 ES module，`customElements.define("chart-reader", …)`）把离线包封装为 Shadow DOM 内一个 iframe，属性 `src`（默认 `./chartear.html`）/`height`（默认 640）/`title`（默认「听图 ChartEar 图表阅读器」）；`examples/chart-reader.html` 无头 Chromium 实测 Shadow DOM 挂载、iframe `title` 正确、宿主计算高度 600px、`chartear-result` 回传 `bar` · 5 点 · 核验 pass / 置信度 0.95 / 冲突 0；页面异常 0、非预期外网请求 0 |
| 浏览器性能打点（2026-12-29，`pnpm perf` → `docs/perf.md`） | 桌面无头 Chromium（M5 Max）首句文本就绪：柱状图 956.5 ms、折线图 434.6 ms、饼图 396.7 ms；探索按键→transcript 文本更新 n=33：中位 0.6 ms / P90 0.9 ms / 最大 1.1 ms。**口径**：桌面机、键盘路径，不含系统 TTS 起播、Web Audio 起音与振动，**不是中端 Android 真机** |
| 无障碍自动化审计（2027-01-01，`pnpm check:a11y` → `docs/a11y-audit.md`） | axe-core 4.14.1（MPL-2.0，仅 devDependency）+ 无头 Chromium：对 PWA 构建与离线包在 1280×900（浅色+深色）与 390×844 视口按 WCAG 2.2 A/AA 扫描 66 次（教程、空闲、三张示例图四页签、设置、最近记录、读屏接管、冲突核验、错误态）：通过 926 规则 / 8705 实例（每种构建），**0 违规（critical/serious/moderate/minor 全 0），0 待复核**；首次基线发现并修复 5 项 serious/incomplete（窄屏滚动区键盘不可达、证据芯片容器 aria-label 无效、深色徽章 2 处对比度不足 4.5:1、窄屏表头背景不可判定）；已入 CI（`check:a11y --all --no-write`）；**自动化审计 ≠ VoiceOver/TalkBack 人工走查**（人工清单仍待填） |
| 交付文档与演示素材（2026-12-29） | `docs/one-pager.md`（1 页说明）；`docs/npm-kernel.md`；`docs/assets/` 5 张真实界面截图（overview/explore/ask/verify/mobile）+ 10 秒 `demo.gif`（`pnpm assets`）；`docs/demo/chartear-demo-1.0.0.mp4`（约 1′37″、1.8 MB、无头脚本截帧 + 系统合成中文旁白）与 `.srt`（`pnpm video`，**底稿非真机实拍**，口径见 `docs/demo/README.md`）；标签 `v1.0.0` 已推送 |

**本轮三集复跑环境说明（2027-01-01，第二十轮）**：`pnpm bench:perspective` 30/30 零未通过、误报 0.0%；`pnpm bench:real` 合成 300 例 5 例未通过（数值偏差 3、正常图误报 1、结构/问答 1，误报率 0.4%）、`pnpm bench:degraded` 降质 60 例 13 例未通过（误报率 11.7%，前值 14 例 / 13.3%）；同环境对 main 基线 3190521 独立复测为合成 5 例 / 降质 14 例 / 透视 0 例（当前 Chrome/OCR 渲染环境差异，非本轮改动回归，本轮降质误报率 13.3%→11.7% 无回归），因此保留原归档报告 `docs/bench.md`/`docs/bench-degraded.md` 不覆盖，待环境对齐后复跑；ChartArena 前后对比为同一环境实测。

**第二十一轮三集复跑同环境对照（2027-01-02）**：`pnpm bench:real` 合成 300 例 5 例未通过（数值偏差 3、正常图误报 1、结构/问答 1，误报率 0.4%）、`pnpm bench:degraded` 降质 60 例 13 例未通过（误报率 11.7%）、`pnpm bench:perspective` 透视 30 例 0 例未通过（误报率 0%）；同环境对 main 基线 `57ad867` 独立复测逐项一致（合成 5 例 / 降质 13 例 / 透视 0 例，误报率同为 0.4% / 11.7% / 0%），无新增未通过、误报不升；旧归档 `docs/bench.md`/`docs/bench-degraded.md` 未覆盖。ChartArena 72 张同环境前后对比 micro 52.1%→52.9% / macro 45.5%→46.7%、逐例零回退。

**第二十二轮三集复跑同环境对照（2027-01-02，main 基线 d060243）**：`pnpm bench:real` 合成 300 例 5 例未通过（误报率 0.4%）、`pnpm bench:degraded` 降质 60 例 13 例未通过（误报率 11.7%）、`pnpm bench:perspective` 透视 30 例 0 例未通过（误报率 0%）；三项与同环境 main 基线逐项一致（main 复测同为 5 / 13 / 0 例），无新增未通过、误报不升；旧归档 `docs/bench.md`/`docs/bench-degraded.md` 未覆盖。ChartArena 72 张同环境前后对比 micro 52.9%→57.8% / macro 46.7%→47.1%，核验 pass 21 / warn 42 / fail 9 / 无 0 不变；逐例仅 `17c79247` 149→195/224、`00071c7e` 19→22/42 上升，其余 70 例逐例零回退。

**第二十三轮三集复跑同环境对照（2027-01-01，main 基线 69b5993）**：`pnpm bench:real` 合成 300 例 5 例未通过（数值偏差 3、正常图误报 1、结构/问答 1，误报率 0.4%）、`pnpm bench:degraded` 降质 60 例 5 例未通过（误报率 11.7%）、`pnpm bench:perspective` 透视 30 例 0 例未通过（误报率 0%）；三项与同环境 main 基线逐项一致（同为 5 / 5 / 0 例，误报率同为 0.4% / 11.7% / 0%），无新增未通过、误报不升；合成 60 张故障图冲突召回 100%、误报率 0.4% 不退化；旧归档 `docs/bench.md`/`docs/bench-degraded.md` 未覆盖。ChartArena 72 张同环境前后对比 micro 57.8%→58.6% / macro 47.1%→48.2%，核验 pass 21 / warn 42 / fail 9 → 23 / 42 / 7；逐例 `07158db1` 2→10/10、`0ddfa99c` fail→pass、`1d7130d4` fail→pass，其余 69 例零回退。残留：`143ac331`/`20de364c` 标签配对/几何偏差仍 fail；`1d4955bc`/`13d7a61f`/`160a072d` 低清/双轴多系列未解；`17c79247` 斜排日期锚点仍丢 29 个匹配；未标定柱/折线 17 例（176 个金标未命中）按不猜保持未标定。
**还没有做到的**：真实手机翻拍与相机照片（目前是合成退化集与 30 例合成透视压力集，合成透视集已 30/30 通过但不等同真实翻拍）、读屏软件人工全流程走查（VoiceOver / TalkBack，清单见 `docs/a11y-walkthrough.md`，尚未人工走查；自动化审计已 0 违规）、三设备真机 E2E（自动化已含 390×844 窄屏仿真，非真机）、真实视障用户测试（item 44 已与 owner 约定等识别指标更高后再做）、Safari/Firefox 与移动端；折线双轴已支持右轴刻度标定（`yAxisRight`/`right_axis`）与标定失败时明示 `dual-axis`（第二十轮推广），但外部集 `160a072d` 右轴刻度 OCR 读残仍只按左轴读；手绘柱/折线纵轴手写刻度 OCR 读不出仍保持未标定（不猜刻度）；npm 内核发布到公共 registry（tarball 独立安装、两种嵌入形态与 GitHub Release `v1.0.0` 三资产均已验证，npm 发布需账号凭据）；中端 Android 真机的首句与探索手感打点（当前只有桌面无头口径）；真人实拍版 2′30″ Demo 视频（当前 1′37″ 脚本化底稿）。**以上均属 1.0 后续，不递增版本号。**

## 5. 关键文件与目录（方便人工核对）

| 路径 | 作用 | 现状 |
| --- | --- | --- |
| `apps/web/` | 产品前端（Preact + Vite）：四模式页签、教程、历史、设置、导出 | 可运行；`pnpm dev` / `pnpm build` / <https://ntars.github.io/chartear/> |
| `apps/web/src/pipeline.ts` | 浏览器端总入口 `analyzeChart`：纠偏 → 三路提取 → 退化图刻度栏区域复核 → 融合 → 饼图图例/争议标签多候选裁剪复核 → 刻度可疑时逐位置复核与刻度模型重建 → 核验 → 问答；`verification?: boolean` 供对照实验消融 | 已实现；评测夹具与 E2E 都走它 |
| `apps/web/src/deskew.ts` | 倾斜估计（剪切投影方差）与纠偏位图（±6°） | 已实现；单测 3 条（`deskew.test.ts`） |
| `apps/web/src/perspective.ts` | 透视校正：墨迹掩码 → 霍夫直线 → PCA 精修 → 水平线族消失点 + 竖轴 1D 投影拟合单应 → 反向双线性重采样（强度 <1.2% 不触发） | 已实现；单测 3 条（`perspective.test.ts`）；接入 `analyzeChart` |
| `apps/web/src/ui/VerifyPanel.tsx` | 「核验」页签：置信度、摘要、冲突列表（可听）、8 条规则明细、逐点表 | 已实现 |
| `apps/web/src/app.tsx` | 应用壳：四模式页签、设置、读屏接管常驻状态区（`<main>` 顶部 `visually-hidden` `role="status" aria-live="polite" aria-atomic="true"`） | 已实现；读屏状态区由 E2E 自动化验证 |
| `apps/web/src/verify/index.ts` | 核验摘要句 | 已实现 |
| `packages/verify/src/index.ts` | 规则引擎：8 条规则（含点数—横轴刻度一致、对数轴判据、堆叠段和核验、双轴明示与降权）、冲突话术、置信度聚合 | 已实现；单测含双轴/堆叠/标注缺失 10 条（`packages/verify/test/`） |
| `packages/ir/src/schema.ts` / `fuse.ts` / `axis-rebuild.ts` | Chart-IR v0.1 契约与三路融合（含刻度一致集、刻度列相邻间距聚类、标定可信度校验、折线刻度放宽回退、饼图匹配、右轴刻度标定与点位归属、堆叠分段读数）；`axis-rebuild.ts` 刻度可疑判定与模型重建 | 已实现；axis-rebuild 单测 13 条 |
| `packages/extract-geo/src/index.ts` | 几何提取：柱/折线/饼图 + 刻度；堆叠柱识别与分段（上段贴合串段 + 中轴颜色分层） | 已实现；单测含堆叠分段 1 条 |
| `packages/extract-ocr/src/index.ts` | Tesseract.js 双遍 OCR、漂白、合并、条件反锐化；退化图刻度栏区域复核（`recognizeRegion`）、争议标签多候选裁剪复核（`recognizeCropCandidates`）、Otsu/固定阈值二值化 | 已实现；单测 6 条 |
| `packages/extract-vlm/src/index.ts` | WebGPU VLM 懒加载与可插拔后端契约；单行 JSON 示例提示词 + 容错解析器（全角/截断/别名键/数字数组/正文夹带花括号） | 提示词与解析器已重写，单测 11 条（`test/parse.test.ts`）；2026-12-29 有头 Chrome + Apple Metal-3 单样本真实 WebGPU 复测已取到输出（`docs/bench-tier1.md`） |
| `packages/narrate/`、`packages/media/`、`packages/bench/` | 播报模板、探索映射、数据集与指标 | 已实现 |
| `packages/bench/src/synthetic.ts` / `degraded.ts` | 300 例合成集（四类故障）、60 例降质集与 30 例合成透视压力集（`PERSPECTIVE_DEGRADATIONS = ["keystone", "oblique"]`）生成器 | 已实现；单测覆盖透视压力集 |
| `packages/bench/datasets/synthetic-300/cases.json`、`degraded-60/cases.json`、`perspective-30/cases.json` | 三份评测快照（金标/预测/问答/耗时） | 可离线复算 |
| `docs/bench.md`、`docs/bench-degraded.md`、`docs/bench-perspective.md`、`docs/bench-compare.md`、`docs/bench-chartarena.md`、`docs/bench-tier1.md` | 真实管线评测报告、合成透视压力集（30/30）、对照实验（有/无核验层）、外部 ChartArena 真实照片子集（本地运行）、Tier 1 真实 WebGPU 复测（开发机探针，非 CI） | 已生成 |
| `docs/bench/v1.0.0.md` | 版本评测归档（合成集 + 降质集 + 透视压力集 + 对照实验四部分，`pnpm bench:all` 生成；历史归档 `v1.0.0-alpha.7.md` 保留） | 已生成 |
| `docs/handbook.md` | 开发总纲（v0.8）：产品定义、Chart-IR、核验规则、评测、排期 | 已同步 |
| `docs/a11y-walkthrough.md` | 读屏人工走查清单（13 屏表、手势/键盘等价、记录表待填；顶部标注未人工走查） | 已建立，人工待填 |
| `docs/a11y-audit.md`、`scripts/check-a11y.ts` | axe-core 自动化无障碍审计报告（PWA+离线包 66 次扫描 0 违规，口径声明自动化≠人工走查）与审计脚本（`pnpm check:a11y`，CI 已纳入） | 已实现并实测 |
| `scripts/probe-vlm.ts`、`scripts/lib/vlm-suite.ts`、`docs/bench-tier1.md` | Tier 1 VLM 多样本定量对照探针（13 样本，Tier 0 vs Tier 1、补缺消融、耗时与回退） | 已实测（开发机有头 Chrome WebGPU，非 CI） |
| `docs/adr/0001`–`0004` | 架构决策：零服务器、Tier 0 不依赖大模型、monorepo、降质鲁棒性与离线包 | 已记录 |
| `scripts/bench-real.ts`、`scripts/bench-compare.ts`、`scripts/bench-chartarena.ts`、`scripts/lib/chartarena.ts` | 无头 Chromium 驱动真实管线：`bench:real` / `bench:degraded` / `bench:perspective` / `bench:compare` / `bench:chartarena`（外部 ChartArena 子集，本地按需下载，不进 CI；`lib/chartarena.ts` 为标注抽数与宽松数值召回纯函数，5 条单测） | 已实现 |
| `scripts/e2e.ts`、`scripts/package-offline.ts`、`scripts/fetch-ocr-assets.mjs` | 浏览器 E2E（含自动化无障碍与窄屏仿真）、离线包打包、OCR 资源准备 | 已实现 |
| `scripts/pack-kernel.mjs`、`examples/npm-consumer/` | 把 8 个 `@chartear/*` 包编译为 ESM 并 `npm pack` 到 `dist-npm/*.tgz`；空项目只依赖三个 tarball 的独立安装 demo（`pnpm pack:kernel`） | 已实现并实测（规则 8/8） |
| `examples/blank-embed.html`、`examples/chart-reader.js`、`examples/chart-reader.html`、`scripts/check-embed.ts` | 空白 HTML 一行 iframe 嵌入示例；`<chart-reader>` Web Component（Shadow DOM iframe + 属性 + `chartear-result`/`chartear-error` 事件，离线包内 `apps/web/src/app.tsx` `notifyEmbed` 回传）；离线包托管 + 无头 Chromium 冒烟（`pnpm check:embed`） | 已实现并实测通过（两种嵌入形态） |
| `scripts/screen-reader-smoke.ts` | 虚拟读屏器整树遍历冒烟（`pnpm check:screenreader`，CI 已纳入；前置 `pnpm package:offline`） | 已实现并实测 |
| `scripts/perf.ts`、`docs/perf.md` | 浏览器内首句文本就绪与探索按键响应打点（`pnpm perf`） | 已实测（桌面无头口径） |
| `scripts/capture-assets.ts`、`docs/assets/` | 5 张真实界面截图 + 10 秒 `demo.gif`（`pnpm assets`，需 ffmpeg） | 已生成 |
| `scripts/record-demo-video.ts`、`docs/demo/` | 无头脚本截帧 + `say -v Tingting` 合成旁白 → `chartear-demo-1.0.0.mp4` / `.srt`（`pnpm video`）；`docs/demo/README.md` 写明口径与未完成项 | 已生成（底稿，非真机实拍） |
| `docs/one-pager.md`、`docs/npm-kernel.md` | 1 页说明；内核包独立安装与两种嵌入（一行 iframe、`<chart-reader>` Web Component）说明 | 已生成 |
| `.github/workflows/ci.yml`、`deploy-pages.yml` | CI 门禁与 GitHub Pages 自动部署 | 已运行通过 |

## 6. 系统自检（检查点 3 重点）

设计原则：**不猜、不圆场、冲突明说**。核验层只判断多路证据是否一致，不改写数值本身；报告页原文写明「这是系统自检，不是事实认定」。每条冲突都有两张话术：`messageToUser` 给用户听（不出现 OCR/VLM/IR 等术语），`resolution` 给陪跑者/开发者看；两者都进入界面与导出 HTML。

### 6.1 已经实现并验证到哪一步

| 规则 id | 实际判据（以 `packages/verify/src/index.ts` 为准） | 状态 |
| --- | --- | --- |
| `axis_linear` | 柱/折线且刻度已标定：线性轴用刻度像素—数值回归 R² ≥ 0.98 或像素间距 CV ≤ 3%；对数轴只认对数回归 R² ≥ 0.98（刻度间距本就按档位变化）；不满足报 `tick_irregular`（warn）；饼图不适用 | 已实现 |
| `value_agree` | 几何值 vs 图上标签：柱相对误差 > 5%、折线 > 8%、饼 > 5 个百分点报 `value_mismatch`（fail）；话术说明「按坐标轴/折线位置/扇形角度量出来是 X，我更相信它」；融合阶段该点置信度已置 0.425（×0.5） | 已实现 |
| `data_label_agree` | 误差介于软阈值（2% / 2 个百分点）与硬阈值之间报 `ocr_lowconf`（warn），采信几何值，不阻断 | 已实现 |
| `stacked_sum` | 点带 `segments` 时逐根比对「各段之和 vs 整柱」（阈值 5%），超阈值报 `sum_mismatch` 冲突并判 fail；标了 `unsupported: ["stacked"]`（未拆出段）时判不通过并报 `stacked_chart`、置信度封顶 0.5；否则明示不适用 | 已实现（分段解析 + 求和核验） |
| `pie_total` | 饼图：有全部百分比图注时核对图注之和，允许 100 ± 2 个百分点；缺任一扇区百分比图注（含全无标注）即报 `label_missing`（warn，上限 0.7），不再按几何角度恒 100% 判过；超差报 `pie_sum`（fail）；第十九轮话术区分「图上完全没读到百分比标注」与「有些块没读到」（规则不变） | 已实现 |
| `monotonic_time` | `xAxis.kind === "time"` 时检查刻度值严格递增；否则不适用；不递增报 `tick_irregular`（warn） | 已实现（仅年份型时间轴） |
| `point_count` | 点数 > 0，且与横轴刻度数一致（漏读/多读一个点即报冲突 `series.points` vs `xAxis.ticks`） | 已实现（与几何对象数为构造性一致，改动为与横轴刻度交叉核对） |
| `no_calibration` | 柱/折线未标定报 `no_calibration`（warn），整体置信度上限 0.45，提示「只能做相对比较，建议换更清晰的图」；饼图不适用 | 已实现 |

补充：
- **仅 VLM 读数的点**（`source === "vlm"`）单独列为 `vlm_only` 冲突，只作参考，不覆盖几何/标签；2026-12-29 单样本真实 WebGPU 复测已取到读数（金标 4/5、按序 3/5，见 `docs/bench-tier1.md`），但仍不足以接入自检，该分支主要由单测覆盖。
- **置信度聚合**：`overall = 1 − Π(1 − conf_i)`，上限 0.95；`typeConfidence < 0.8` 再乘 0.9；`no_calibration` 封顶 0.45、双轴封顶 0.6、堆叠封顶 0.5（同时命中取更低）。状态：出现 `value_mismatch` / `sum_mismatch` / `pie_sum` 判 fail，其他冲突（含 `dual_axis` / `stacked_chart`）判 warn，否则 pass。
- **双轴与堆叠检测（alpha.7）**：右侧刻度列（绘图区外 18px 内聚类 ≥2 项、≥2 个不同数值、纵向跨度 ≥ `max(28, 0.25 × 绘图区高)`）→ `unsupported: ["dual-axis"]`；堆叠柱（上方紧贴同宽实心块，或中轴颜色分段 ≥2 段，且 ≥半数柱满足）→ 几何层拆出 `segments`；每根柱都拆出段时按段标定并比对段和 vs 整柱（`sum_mismatch`），拆不出段才写 `unsupported: ["stacked"]`。核验据此给 `dual_axis`（「左右两边都有刻度，我只按左边这组刻度读，右边那组数可能对不上」）/ `stacked_chart` 冲突与降权；合成集与降质集未出现误判（错判为 0）。
- **界面与导出**：核验页签展示整体置信度与用语档位（「很有把握 / 大致可靠 / 把握不大 / 只作参考，建议换图」）、一句话摘要（「各点读数一致，没有发现冲突」或「这张图有 N 处不确定，建议听核验详情」）、可点击朗读的冲突列表、8 条规则明细、逐点表（数值/置信度/来源/标记）；可导出 Chart-IR JSON 与单文件 HTML 报告。
- **定向复核（alpha.6 → alpha.7）**：退化图（`measureSharpness < 5.5`）先对纵轴刻度栏做区域复核（放大 3×、反锐化/固定阈值 175 二值化、合并结果交给 `calibrateY` 一致集）；核验标记 `label_mismatch` / `label_soft` 的标签再用「OCR 框紧裁 + 几何锚定 ROI × 多尺度 × 多阈值 × 数字白名单」多候选重读，与几何一致则采信、否则取最高置信（无一致候选时只在裁剪候选置信度高于整页条目时才替换）；饼图图例另做拉丁乱码（如「wt」）与单汉字截断（「市」→「市场」）定向补全；纵轴刻度可疑（数值差 CV > 8% / 步长不圆整 / 读数非步长整数倍）时逐位置裁剪复核，用 `rebuildTickModel` 按等差步长重建（允许末位截断，原始读数自洽时不重建）。融合阶段对末位精度内（整数 ±1、小数 ±0.1）或 ≤2% 的差异采信印刷标签。**复核只修正 OCR 误读，不洗掉真实错标**：合成集 60 张注入故障召回 100.0%、误报 0.0%。第二十轮补充：刻度可疑且已有 ≥3 个刻度时先对左侧刻度栏做区域 OCR 复核再重建模型（仅 2 个刻度不触发，避免噪声替换可用两刻度标定）；`rebuildTickModel` 支持 3/4/6/8 整数步长（0/6/12/18 等）；未标定图增加左侧刻度列裁剪多候选 + 圆整步长模型重建（证据不足保持未标定）。
- **横轴类目与刻度对齐（第二十二轮）**：未标定折线先做底部横向区域 OCR（数字类目行 ≥5 才并入），否则按纵轴 0 值像素位置估横轴线，对轴下条带做 ±45° 旋转区域 OCR（PSM 11 稀疏文字 + 相邻词合并 + 坐标反旋折回）；刻度检测用局部自适应墨迹与固定阈值列峰两路，按等距正则化与曲线范围过滤后以 `xTicks` 直接按刻度像素位置重采样；融合层同行相邻词合并（单字中文类目/拆开日期）、缺刻度等距补全、隔点类目展开容忍个别误读、候选行逐行尝试与宽度上限、重采样防变稀闸门（多系列 ≥40% / 单系列 ≥下中位原始拐点数）；争议标签复核覆盖全部系列，仅在裁剪复核无候选时删除 ≤12px 小方块单字圆点标记误认伪标签。**核验阈值与 pass 口径不变**，合成 60 张故障图召回/误报不退化。
- **深底亮柱与亮字标签（第二十三轮）**：`pickBrightBars` 按列亮像素数切分被顶部高光细线连成一块的相邻亮柱，`pickBars` 严格轮/放宽轮取柱数更多者；未标定竖向柱状图的缺标签/低置信/争议柱顶标签用 `recheckBarLabels` + `recognizeBrightLabelCandidates`（深底亮字按 110/130/170/190/210 五阈值反相二值化 + 数字白名单跨阈值投票）定向复核，只补/改柱顶标签条目，仍报 `no_calibration`、置信度上限 0.45；`recognizeCropCandidates` 常规路径无任何数值候选时追加对比度拉伸兜底；`recheckDisputedLabels` 清理极扁/极窄低置信单字碎片（高 ≤6px 或宽 ≤5px、置信度 <0.5 且裁剪复核无与几何一致读数）。核验阈值与 pass 口径不变，合成 60 张故障图召回 100%、误报率 0.4% 不退化；ChartArena 72 张 micro 57.8%→58.6% / macro 47.1%→48.2%、pass 21 / warn 42 / fail 9 → 23 / 42 / 7，`07158db1` 2→10/10、`0ddfa99c` fail→pass、`1d7130d4` fail→pass，其余 69 例零回退。
- **验证证据**：300 例合成集含 60 张四类注入故障，冲突检出召回 100.0%、误报 0.0%、0 例未通过；60 例降质集（无注入故障）误报 0.0%、0/60 未通过（alpha.6 为 4/60、误报 1.7%）；对照实验中有核验层 0 例未通过，无核验层 64 例，故障可解释率 100% vs 0%。核验包单测覆盖 pass、标签冲突、未标定封顶、折线 2%–8% 软冲突、饼图合计、饼图方向冲突、VLM 点、对数轴、点数—刻度一致、双轴/堆叠明示降权等。

### 6.2 尚未实现、目前还只是设想

| 设想 | 现状 | 为什么重要 |
| --- | --- | --- |
| 堆叠柱/堆叠图分段求和核验 | **已完成（1.0.0 第十一轮）**：几何层拆出各段（独立块串段 + 中轴颜色分层）、融合层按段顶/段底算分段读数、核验层比对段和 vs 整柱（5%）并报 `sum_mismatch`；未拆出段时仍明示不支持并封顶 0.5。残留：横向堆叠条与跨基线正负段不拆 | 教材与报告中堆叠图常见 |
| 真实照片里的手绘/灰阶/花纹饼图 | **部分完成（2026-12-31 第十九轮；2027-01-02 第二十一轮）**：彩色手绘饼改为同色相笔触合并 + 深描边吸收（`11ebdbb0` 20→5 块、`271c3df7` 22→5 块、`1caf6c5b` 17→6 块）；灰阶/花纹/分离式饼图用旧版严格校验闸门 + RANSAC 椭圆 + 多楔块并集 + 极坐标脊线/白缝打分（`11ad3a9f` 2→7/10、`109c1c06` 0→4/10、`2b7ea3be` 3/13、`28206fed` 0→1/4）；饼外环绕标注按角度配对、低置信明确「数字%」可作候选、零图注话术区分（ChartArena 饼图 pass/warn/fail 0/12/12→1/23/0，`0527eb57` pass）；第二十一轮新增 `collapseTinyPieSlices` 合并夹在两个 ≥2% 扇区之间的 <2%（7.2°）微小伪分界（保留首尾与真实小扇区，总覆盖不变），ChartArena 饼图召回 52.4%→57.2%（`109c1c06` 4→6/10、`10f94e3f` 4→5/11、`25b92d9e` 4→5/10、`2600b276` 3→5/8、`28131f99` 2→4/10），手绘彩色饼仍因手写百分比 OCR 不可读且绘制角度与标注差 1–3pp 无法判 pass |
| 真实照片横轴类目 OCR 与刻度对齐 | **已完成（2027-01-02 第二十二轮）**：`recognizeRotatedRegion` 旋转区域稀疏文字识别 + 底部横向区域 OCR；`detectCategoryTicksFromBitmap` 刻度检测并作为 `xTicks` 直接映射类目位置；融合层同行相邻词合并、缺刻度等距补全、隔点类目展开容忍误读、重采样防变稀闸门；`recheckDisputedLabels` 覆盖全部系列并清理圆点标记伪标签。ChartArena 72 张 micro 52.9%→57.8% / macro 46.7%→47.1%，`17c79247` 149→195/224、`00071c7e` 19→22/42，其余 70 例零回退；残留：`17c79247` 仍丢 29 个匹配，`20de364c`/`143ac331` 标签配对假冲突仍 fail，`160a072d` 双轴/低清多系列未解 | 横轴类目错位会系统性拉低多系列折线召回 |
| 双轴图数值解析 | **柱状图已完成（1.0.0 第十二轮），折线图第二十轮推广**：右轴刻度列标定写入 `yAxisRight`，点位按「标签更接近哪组刻度（右轴 ≤2% 且小于左轴）」归属右轴并标 `right_axis`，标定失败才明示 `dual-axis` 封顶 0.6；折线图复用同一 `rightAxisTicks`/`calibrateY` 标定与归属逻辑，无标签柱/折线点默认左轴；残留：外部集 `160a072d` 右轴刻度 OCR 读残仍只按左轴读 | 双轴图读错轴会系统性偏差 |
| 刻度不规则后自动按 log/时间轴重标定 | **部分完成（1.0.0 第十轮）**：`rebuildTickModel` 新增等比（对数）刻度模型（×10 / ×2 / ×2.5 / ×4 / ×5），个别刻度读错/截断时补全，配合 `fuse` 的 log 回归择优与 `axis_linear` 对数判据；残留：倍率交替的 1/2/5/10 刻度不重建，横轴（时间/对数）不重标定，仍只报 `tick_irregular` | 对数轴图表此前无法正确读数 |
| 冲突逐点图上高亮与「三路芯片」 | **已完成（1.0.0 第八、九轮）**：探索画布把带点位索引的核验冲突画红圈（外环；内圈蓝=当前指向、中圈绿=已钉住，同心错开不遮挡），画布下显示图例，当前点有冲突时状态行文字提示；核验面板每条冲突附 `conflictChips` 证据芯片（几何/图上标注/模型…，采信一路描边高亮）；带点位索引的冲突附「在图上定位」按钮 → 切探索页签、`pinPoint` 钉住该点、聚焦画布并朗读（系列级冲突无单点可定位） | 陪跑者与低视力用户定位更快 |
| VLM 读数参与交叉核验 | 提示词与解析器已重写并单测锁定；**2027-01-01 多样本定量对照已完成**（13 样本，有头 Chrome + Apple Metal-3 真实 WebGPU）：Tier 1 原始读数仅命中 4/70、按序 2/70、图型 0/13，解析成功 2/13、为空 10、超时回退 1，补缺净增益 +0；仍只作 `vlm_only` 参考点 | 三路证据变四路前需先让 VLM 输出可靠 |
| 阈值自校准 / 按退化程度调整 | 现为固定阈值（柱 5%、折线 8%、饼 5 个百分点、软 2%）；末位精度采信已吸收 ±1 量化误差 | 阈值与 OCR 误读叠加可能仍造成个别误报 |
| 真实视障用户对「更信谁、为什么」话术的理解度测试 | 未开始 | 话术是设计假设，需要真人验证 |
| Tier 0 vs Tier 1 定量对照 | **已完成（2027-01-01 多样本）**：13 样本（示例 3 + 合成干净 3 + 注入故障 5 + 缺值 1 + 降质 1），Tier 0 数值命中 63/70（按序 59/70、全对 10/13）vs Tier 1 原始读数 4/70（按序 2/70），补缺净增益 +0、静默回退 11/13，单例耗时中位 772 ms vs 7785 ms（`docs/bench-tier1.md`）；仅单机型 Apple Metal-3 / 13 样本，结论是 Tier 1 当前只作补缺参考、不接入自检 | 手册 §20.3 要求证明 Tier 1 只是增益 |
| 透视校正与真实翻拍 | 合成透视校正已完成（30/30，0 例未通过）；残留：无坐标轴网格的饼图不估计单应（靠椭圆参数角近似）、强透视+缺线/强反光可能估计失败回退、未做镜头畸变与卷曲校正 | 真实翻拍仍缺样本验证（强反光、摩尔纹、阴影、遮挡、镜头畸变） |

### 6.3 下一步打算验证什么（按优先级）

| 验证项 | 方法 | 判据 | 计划 |
| --- | --- | --- | --- |
| 降质集误报收敛 | 针对误读的标签/刻度做定向二次复核；只对低置信或存疑项触发 | 降质集误报 ≤ 10%、未通过 ≤ 5 例 | **已完成（alpha.7）**：误报 0.0%、0/60 未通过（alpha.6 误报 1.7%、4 例；剩余 4 例由刻度模型重建与饼图图例定向复核清零） |
| 内核独立安装与嵌入（§4.2 第 8 条） | `pnpm pack:kernel` 打 8 个 tarball，空项目只装 tarball 跑校验/核验/播报/问答；`examples/blank-embed.html` 一行 iframe 嵌入；`examples/chart-reader.js` `<chart-reader>` Web Component 嵌入 | 不引用仓库源码即可跑通；iframe 内概览出现且无异常/非预期外网请求；组件事件回传正确 | **已完成 tarball 与两种嵌入验证（2026-12-29）**：规则 8/8，`pnpm check:embed` 通过（含组件 Shadow DOM/高度/标题/事件）；GitHub Release `v1.0.0` 已发布三资产；公共 npm registry 发布未做（需 npm 凭据，1.0 后续） |
| 浏览器性能打点与演示素材 | `pnpm perf` 测首句文本就绪与探索按键响应；`pnpm assets` 截图与 GIF；`pnpm video` 录屏 + 合成旁白 | 可复现命令与数字；口径如实标注 | **已完成桌面无头口径（2026-12-29）**：首句 956.5/434.6/396.7 ms、按键中位 0.6 ms；5 图 + GIF；1′37″ 视频底稿；中端 Android 真机与真人实拍视频未做（1.0 后续） |
| 真实手机翻拍样本 | 收集 20–30 张真实手机拍照/扫描件（含透视、反光、阴影），建独立样本集并跑真实管线 | 与降质集分开报告，不混口径 | 未完成（需用户提供样本）；1.0 后续（不递增版本号） |
| 合成透视压力集 | 单应变形 keystone/oblique 各 15 张，跑真实管线 | 如实记录，不隐藏失败样本 | **已通过（1.0.0）**：30/30，0 例未通过；透视校正已实现 |
| 核验规则补强 | 实现 `point_count` 与几何目标数比对；补 `stacked_sum` 或明确标为不支持；`axis_linear` 未标定分支与对数轴判断 | 新增单测覆盖，合成集召回不降、误报不升 | **已完成（alpha.7）**：`point_count` 点数—横轴刻度交叉核对、`axis_linear` 对数轴判据、堆叠柱检测并明示不支持（`stacked_chart` 封顶 0.5）；**后续第十一轮已补堆叠柱分段解析与段和核验（`sum_mismatch`）、第十二轮已补柱状图右轴刻度解析与点位归属（`yAxisRight`）、第十三轮已收紧外部集 `pass` 口径（`label_missing`）** |
| 双轴与图型不确定 | 检测双纵轴并降权或提示 | 遇到双轴图不给出误导性读数 | **已完成（alpha.7）**：右侧刻度列检测 → `dual_axis` 冲突、只按左轴读、置信度封顶 0.6 |
| 视障用户试用 | 邀请 2–3 位视障读者远程试用，记录探索、提问、听冲突话术的理解情况 | 至少 2 份可引用记录；修正明显听不懂的话术 | **已与 owner 约定（2026-12-31）：暂缓，等识别指标更高后再做**；测试方案与记录表模板已备好 |
| Tier 1 提示词与输出解析 | 按 SmolVLM 对话模板约束 JSON 输出，有头硬件 WebGPU 重测 | 能解析出非空读数再谈接入自检；否则保持回退 | **已完成多样本定量对照（2027-01-01）**：13 样本有头 Chrome + Apple Metal-3 实跑，Tier 1 原始读数 4/70（按序 2/70、图型 0/13），解析成功 2/13、为空 10、超时回退 1；补缺净增益 +0，仍只作补缺参考、不接入自检（`docs/bench-tier1.md`） |
| 读屏与多浏览器 | VoiceOver（macOS/iOS）走一遍主流程；Safari/Firefox 冒烟 | 主流程无阻断；记录差异 | **部分完成（1.0.0）**：读屏接管常驻 `aria-live` 状态区 + E2E 自动化无障碍与 390×844 窄屏仿真 + `docs/a11y-walkthrough.md` 清单 + **`pnpm check:a11y` axe-core WCAG 2.2 A/AA 自动化审计**（PWA+离线包 66 次扫描 0 违规，`docs/a11y-audit.md`，已入 CI）；VoiceOver / TalkBack 人工走查与三设备真机未做（owner 暂缓）；1.0 后续（不递增版本号） |

> 「计划」是排期，不代表已完成；完成后会写入当周周报与对应版本 CHANGELOG。

## 7. 现在就能跑通（人工核对用）

```bash
corepack enable && pnpm install
pnpm fetch:ocr        # 下载 eng + chi_sim 4.0.0_fast 到 apps/web/public/ocr（约 9.7 MB）
pnpm test             # 35 个文件 297 条测试通过
pnpm build            # PWA 构建（apps/web/dist）
pnpm e2e              # 无头 Chromium：三张示例图、规则问答、核验、无障碍与窄屏仿真、拦截外网
pnpm package:offline  # 产出 apps/web/dist-offline/ 与 dist-offline.zip（11 文件 10.34 MB）
pnpm package:institution # 机构离线包：dist-institution/（含 manifest.json、SHA256SUMS、README.txt）与 zip
pnpm check:institution   # 校验 manifest/SHA-256/zip 一致 + 无头 Chromium 冒烟（CI 已纳入）
pnpm e2e:offline      # 无头 Chromium 验证离线包
pnpm bench:real       # 无头 Chromium 跑 300 例合成集，写 docs/bench.md（约 48 s）
pnpm bench:degraded   # 无头 Chromium 跑 60 例降质集，写 docs/bench-degraded.md（约 20 s）
pnpm bench:perspective # 无头 Chromium 跑 30 例合成透视压力集，写 docs/bench-perspective.md（约 9 s）
pnpm bench:compare    # 有/无核验层对照实验，写 docs/bench-compare.md（约 2 分钟）
pnpm bench:all        # 一次重跑三项基准 + 对照实验并归档 docs/bench/v1.0.0.md（四部分）
pnpm bench:chartarena # 外部 ChartArena 中文 72 张真实照片子集（本地按需下载到 .cache/chartarena，不进 CI），写 docs/bench-chartarena.md
pnpm check:screenreader  # 前置 pnpm package:offline；虚拟读屏器整树遍历离线包（@guidepup/virtual-screen-reader，非人工走查）
pnpm check:a11y       # 前置 pnpm build（--all 另需 package:offline）；axe-core WCAG 2.2 A/AA 自动化审计，写 docs/a11y-audit.md（自动化 ≠ VoiceOver/TalkBack 人工走查）
pnpm probe:vlm        # 有头系统 Chrome + Apple Metal-3 真实 WebGPU 单样本复测，写 docs/bench-tier1.md（dev 由脚本自起；开发机探针，非 CI）
pnpm pack:kernel      # 8 个 @chartear/* 包 → dist-npm/*.tgz（不污染源码入口）
(cd examples/npm-consumer && npm install && npm start)  # 空项目只装 tarball：校验 → 核验 8/8 → 播报 → 问答
pnpm check:embed      # 前置 pnpm package:offline；一行 iframe 与 <chart-reader> Web Component 嵌入冒烟（无头 Chromium）
pnpm perf             # 前置 pnpm package:offline；首句文本就绪与探索按键响应 → docs/perf.md
pnpm assets           # 5 张界面截图 + docs/assets/demo.gif（需 ffmpeg）
pnpm video            # 前置 pnpm package:offline；重录 docs/demo/chartear-demo-1.0.0.mp4 / .srt（需 macOS say 与可用 ffmpeg）
```

在线直接体验：<https://ntars.github.io/chartear/>（打开后点「示例柱状图 / 示例折线图 / 示例饼图」，再切到「核验」页签看自检结果与冲突话术）。

## 8. 边界与诚实声明

- 只支持柱状图、折线图、饼图三类；地图、流程图、公式、工程图、三维图不在范围，会明确提示不支持。
- 只在桌面 Chromium（无头 PWA + 离线包 E2E，含 390×844 窄屏仿真，非真机）与有头 Chrome（macOS 硬件 WebGPU 探针）上实测；Safari、Firefox、三设备真机与读屏软件人工全流程未验证。
- 未在真实手机翻拍/相机照片上验证；降质集为合成 SVG 栅格化后叠加六种退化；透视压力集为合成单应变形（keystone/oblique）且已 30/30 通过，但真实翻拍（强反光、摩尔纹、阴影、遮挡、镜头畸变）仍未量化。
- 读屏接管常驻状态区与窄屏仿真已自动化，`pnpm check:a11y` 的 axe-core WCAG 2.2 A/AA 审计在 PWA 与离线包 66 次扫描中 0 违规（`docs/a11y-audit.md`），但 VoiceOver / TalkBack 人工走查尚未进行（`docs/a11y-walkthrough.md` 记录表待填），自动化审计不能替代真机人工走查；Tier 1 已完成 13 样本有头 Chrome + Apple Metal-3 真实 WebGPU 多样本对照（`docs/bench-tier1.md`：Tier 0 数值命中 63/70 vs Tier 1 4/70，补缺净增益 +0，超时回退 1，仍只作补缺参考、不接入自检），仅单机型、样本量 13。
- 核验只说明「多路证据是否一致」，不判断图表本身对错，不构成审计、医疗或财务结论。
- 性能数字来自桌面无头 Chromium 的脚本打点（首句为「概览文本渲染到页面」、探索为按键→transcript 文本更新，不含系统 TTS 起播、Web Audio 起音与振动），不是中端 Android 真机实测；演示视频为无头脚本截帧 + 系统合成中文旁白，没有真人手指特写、真实读屏画面与真实播报音频，是 2′30″ 正式版的底稿。
- npm 内核当前以 `dist-npm/*.tgz` tarball 独立安装验证，未发布到公共 npm registry；嵌入形态提供整页 iframe（`examples/blank-embed.html`）与 `<chart-reader>` Web Component（`examples/chart-reader.js`，Shadow DOM iframe + 属性 + 事件，仍是包装离线包而非内核重写），两者经 `pnpm check:embed` 自动验证；GitHub Release `v1.0.0` 已发布（标签 `v1.0.0` 指向当前 `main`，资产：`chartear-1.0.0.html`、`chartear-offline-1.0.0.zip`、`chartear-kernel-1.0.0.zip`）。
- 全部识别、核验与语音在本机浏览器完成，不上传图片、无服务器、无账号；语音听写使用浏览器 `SpeechRecognition`（部分实现会把录音发往厂商服务），不点语音输入即不申请麦克风。
- 当前版本固定为 `1.0.0`，此后不再递增版本号；未完成的真实设备/样本项均记为「1.0 后续」，接口与数值在 1.0 内保持稳定。

## 9. 进度与变更

- 每周进度记录：[docs/weekly/](./docs/weekly/)（含本周记录与模板）
- 版本变更：[CHANGELOG.md](./CHANGELOG.md)
- 开发总纲：[docs/handbook.md](./docs/handbook.md)
- 评测报告：[docs/bench.md](./docs/bench.md)（合成集）、[docs/bench-degraded.md](./docs/bench-degraded.md)（降质集）、[docs/bench-perspective.md](./docs/bench-perspective.md)（合成透视压力集）、[docs/bench-compare.md](./docs/bench-compare.md)（对照实验）、版本归档 [docs/bench/v1.0.0.md](./docs/bench/v1.0.0.md)（历史归档 [v1.0.0-alpha.7.md](./docs/bench/v1.0.0-alpha.7.md)）、外部真实照片子集 [docs/bench-chartarena.md](./docs/bench-chartarena.md)、Tier 1 真实 WebGPU 复测 [docs/bench-tier1.md](./docs/bench-tier1.md)
- 机构部署与校验：[docs/offline-deploy.md](./docs/offline-deploy.md)（`pnpm package:institution` / `pnpm check:institution`，manifest/SHA-256/离线自检）
- 无障碍走查：[docs/a11y-walkthrough.md](./docs/a11y-walkthrough.md)（人工清单与记录表，待填）；自动化审计报告：[docs/a11y-audit.md](./docs/a11y-audit.md)（`pnpm check:a11y`，PWA+离线包 66 次扫描 0 违规，自动化 ≠ 人工走查）
- 1 页说明：[docs/one-pager.md](./docs/one-pager.md)
- 性能打点：[docs/perf.md](./docs/perf.md)（桌面无头口径，`pnpm perf` 生成）
- 内核包与嵌入：[docs/npm-kernel.md](./docs/npm-kernel.md)
- 演示素材：[docs/assets/](./docs/assets/)（5 张截图 + `demo.gif`）与 [docs/demo/README.md](./docs/demo/README.md)（`chartear-demo-1.0.0.mp4` 底稿与口径）
- 架构决策：[docs/adr/](./docs/adr/)