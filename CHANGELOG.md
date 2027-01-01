# 变更日志

本文件记录所有面向使用者的变更。格式依据 Keep a Changelog，版本遵循语义化版本。1.0.0 之前为预发布，不打 tag。

## [Unreleased]

### 1.0.0 第二十二轮：横轴类目旋转 OCR 与刻度位置对齐（2027-01-02，版本仍固定 `1.0.0`）

### Added

- **旋转区域 OCR**（`packages/extract-ocr`）：新增 `recognizeRotatedRegion`（裁剪 → 旋转去白边 → 自适应放大/反锐化/二值化 → PSM 11 稀疏文字 → 同行相邻词合并 → 坐标反旋折回），`recognizeRegion` 支持可选放大倍数，`recognizeVariant` 漂白后几乎无深色墨迹时退回未漂白像素（白底彩色数据标签可读）。
- **横轴类目与刻度对齐**（`apps/web/src/pipeline.ts`、`packages/ir/src/fuse.ts`）：新增 `recheckXAxisLabels`（底部横向区域 OCR + 轴下 ±45° 旋转 OCR）与 `detectCategoryTicksFromBitmap`（局部自适应墨迹 + 固定阈值列峰、等距正则化、曲线范围过滤）；`FuseLineGeo.xTicks` 直接按刻度像素采样，同行相邻词合并、缺刻度等距补全、隔点类目展开容忍个别误读、候选行逐行尝试与宽度上限、重采样防变稀闸门；`recheckDisputedLabels` 覆盖全部系列并清理圆点标记伪标签。
- 新增 5 条单测（34 文件 278 条）。

### Verified

- ChartArena 中文 72 张复跑：IR 100.0%、图型分类 100.0%、micro 52.9%→57.8% / macro 46.7%→47.1%、核验 pass 21 / warn 42 / fail 9 / 无 0 不变；折线 51.6%→59.8%、扫描印刷 70.7%→79.5%、随拍印刷 41.9%→42.9%（柱 53.3%、饼 57.2%、随拍手绘 21.1% 不变）；逐例 `17c79247` 149→195/224、`00071c7e` 19→22/42，其余 70 例零回退；中位 1541 ms / P90 5043 ms。
- 同环境对照 main 基线：合成 300 例 5 例未通过（误报率 0.4%）、降质 60 例 13 例未通过（误报率 11.7%）、透视 30 例 0 例未通过（误报率 0%），三项与 main 一致、无新增回归；旧归档 `docs/bench.md`/`docs/bench-degraded.md` 未覆盖。
- 门禁 `format:check` / `lint` / `typecheck` / `test`（34 文件 278 条）/ `build` 与 `pnpm e2e` 全通过。

### Known limitations

- `17c79247` 仍因斜排日期锚点与个别误读丢 29 个匹配；`20de364c`/`143ac331` 金标数值全中但标签配对假冲突仍 fail；`1d4955bc`/`160a072d` 双轴/低清多系列未解；手绘/低清未标定 18 例（184 个金标数值）保持未标定。
- 外部 ChartArena 口径与自建合成/降质/透视集分开，不进 CI；真实手机翻拍/相机样本仍未验证。

### 1.0.0 第二十一轮：饼图微小伪分界合并与折线中文类目重采样兜底（2027-01-02，版本仍固定 `1.0.0`）

### Added

- **饼图微小伪分界合并**（`packages/extract-geo`）：新增 `collapseTinyPieSlices`，把夹在两个 ≥2% 扇区之间的 <2%（7.2°）内部伪分界并入更大邻扇区，保留首尾与真实小扇区、总覆盖角度不变。
- **折线中文类目重采样兜底**（`packages/ir`）：`resampleLineByCategoryTicks` 在无数字类目行时允许紧贴绘图区下方的等距中文类目行参与重采样，数字类目仍优先。
- 新增 6 条单测。

### Verified

- ChartArena 中文 72 张复跑：micro 52.1%→52.9% / macro 45.5%→46.7%、核验 pass 21 / warn 42 / fail 9 / 无 0 不变；饼图 52.4%→57.2%、随拍印刷 39.2%→41.9%（柱 53.3%、折线 51.6%、扫描印刷 70.7%、随拍手绘 21.1% 不变）；`109c1c06` 4→6/10、`10f94e3f` 4→5/11、`25b92d9e` 4→5/10、`2600b276` 3→5/8、`28131f99` 2→4/10，其余 65 例零回退。
- 同环境对照 main：合成 5 / 降质 13 / 透视 0 例未通过（误报率 0.4% / 11.7% / 0%），与 main 一致、无新增回归。

### Known limitations

- 手绘/低清未标定 18 例（184 个金标数值）与 `160a072d` 右轴未标定未解；`143ac331`/`20de364c` 金标数值全中但标签配对假冲突仍 fail；`17c79247` 横轴日期缺失仍按 12 类目重采样。

### 1.0.0 第二十轮：折线双轴右轴标定与手绘/低清刻度标定增强（2027-01-02，版本仍固定 `1.0.0`）

### Added

- **折线双轴右轴标定**（`packages/ir`）：折线图复用右轴刻度列检测与 `calibrateY` 标定，写入 `yAxisRight` 并按标签更接近哪组刻度归属右轴、标 `right_axis`；标定失败才明示 `dual_axis`（封顶 0.6），无标签点默认左轴。
- **手绘/低清刻度标定增强**（`packages/ir`、`apps/web/src/pipeline.ts`）：柱纵轴刻度栏上方候选放宽；刻度可疑且已有 ≥3 个刻度时先对左刻度栏做区域 OCR 复核再重建模型；`rebuildTickModel` 支持 3/4/6/8 整数步长；未标定图增加左侧刻度列裁剪多候选 + 圆整步长模型重建（证据不足保持未标定）。
- 新增 5 条单测。

### Verified

- ChartArena 中文 72 张复跑指标持平：micro 52.1% / macro 45.5%、pass 21 / warn 42 / fail 9 / 无 0、柱 53.3% / 折线 51.6% / 饼 52.4%、扫描印刷 70.7% / 随拍印刷 39.2% / 随拍手绘 21.1%，逐例零回退（`1d4955bc` 刻度由 18/30/42 重建为 12..42 步长 6，其余 71 例不变）。
- 同环境对照 main 基线：合成 5 / 降质 13 / 透视 0 例未通过（误报率 0.4% / 11.7% / 0%），无新增回归。

### Known limitations

- 外部集 `160a072d` 右轴刻度 OCR 读残仍只按左轴读；手绘柱/折线纵轴手写刻度读不出保持未标定；`1d4955bc`/`13d7a61f` 多系列未拆、`17c79247` 横轴日期缺失。

### 1.0.0 第十九轮：饼图链路与手绘场景改进（2027-01-01，版本仍固定 `1.0.0`）

### Added

- **手绘/灰阶饼图与标注匹配**（`packages/extract-geo`、`packages/ir`、`packages/verify`）：彩色饼窄段吸收/同色相笔触合并/深描边分离；灰阶/花纹/爆炸饼旧版严格校验闸门 + RANSAC 椭圆 + 外缘点拟合 + 极坐标脊线/白缝切分 + 多楔块并集；饼外环绕标注按角度配对、单数字碎片不再当百分比、低置信明确「数字%」可作候选、零图注话术区分完全没读到。
- 新增 5 条单测。

### Verified

- ChartArena 中文 72 张复跑：IR 100.0%、图型分类 100.0%、micro 50.4%→52.1% / macro 42.6%→45.5%、核验 pass/warn/fail/无 20/31/21/0→21/42/9/0；饼图 42.2%→52.4%（pass/warn/fail 0/12/12→1/23/0）、柱 53.3%、折线 51.6%；扫描印刷 70.0%→70.7%、随拍印刷 35.8%→39.2%、随拍手绘 19.5%→21.1%；`077942e4` 5→8/8、`1948a4ed` 8→9/9、`109c1c06` 0→4/10、`11ad3a9f` 2→7/10、`0527eb57` warn→pass，其余零跨题型回退。
- 同环境对照 main：合成 5 / 降质 13 / 透视 0 例未通过（误报率 0.4% / 11.7% / 0%），无新增回归。

### Known limitations

- `1d4955bc`/`13d7a61f` 低清与网格干扰下仍未拆出；`072d9b35` 第三条虚线、`00071c7e` 灰线左半、`160a072d` 双轴右轴未标定；`17c79247` 横轴日期 OCR 缺失；手绘彩色饼手写百分比 OCR 读不出、绘制角度与标注差 1–3pp 无法判 pass。

### 1.0.0 第十八轮：黑白线型/虚线多系列拆分、多系列点数对齐与透视阈值放宽（2026-12-31，版本仍固定 `1.0.0`）

### Added

- **黑白/同色线型多系列拆分**（`packages/extract-geo`）：新增 `labelComponents8`、`buildNeutralLineMask`（局部对比度 Otsu + 网格/横线/文字清理）、`traceNeutralCurve`（种子斜率追踪 + 交叉穿越）、`extractDashedNeutralCurves`（虚线短划串链）、`extractNeutralLineSeries`（迭代取种子 → 追踪 → 验收 → 擦除走廊）并在彩色系列不足 2 条时回退调用。
- **多系列点数对齐与类目解析**（`packages/ir`）：`resampleLineByCategoryTicks` 支持小数与前后缀类目（`1998.6`、`23日`、`第1天`）；`fuseLineChart` 多系列点数/x 不一致时按参考 x 序列在各自 trace 上线性插值对齐（越界按端点夹紧），消除 `point_count` 误报。
- **透视触发阈值**（`apps/web/src/perspective.ts`）：`MIN_STRENGTH` 0.012→0.02，避免扫描/印刷边缘噪声误拉正。
- 新增 4 条单测。

### Verified

- ChartArena 中文 72 张复跑：IR 100.0%、图型分类 100.0%、核验 pass 20 / warn 31 / fail 21 / 无 0（前 18/32/22/0）、micro 50.4% / macro 42.6%（前 32.8% / 40.1%）；柱 53.3% / 折线 51.6% / 饼 42.2%；扫描印刷 70.0% / 随拍印刷 35.8% / 随拍手绘 19.5%；`17c79247` warn 0/224、9 条 → pass 149/224、14 条，`21269f28` pass 8/14→14/14，`00071c7e` fail 10/42→pass 19/42，`072d9b35` pass 6/24→13/24，`160a072d` fail 5/32→12/32，其余 66 例零回归。
- 同环境对照 main：合成 5 / 降质 13 / 透视 0 例未通过（误报率 0.4% / 11.7% / 0%），无新增回归。

### Known limitations

- `1d4955bc`/`13d7a61f` 低清/网格干扰下仍只出单序列或未拆出；`072d9b35` 第三条虚线、`00071c7e` 细灰线左半、`160a072d` 双轴未按右轴标定；`17c79247` 各系列已对齐但横轴日期 OCR 缺失仍按 12 类目重采样（149/224）；手绘未标定与爆炸/灰度饼仍低。

### 1.0.0 机构离线包分发与可复现校验（2027-01-02，版本仍固定 `1.0.0`）

### Added

- **机构离线包**（`scripts/package-institution.ts`、`scripts/lib/institution.ts`、`scripts/lib/zip.ts`）：`pnpm package:institution` 在离线包之上产出 `apps/web/dist-institution/`（13 文件 10.44 MB，含 `chartear.html`、`ocr/`、`samples/`、机构版 `README.txt`、`manifest.json` 版本/构建时间/文件清单+SHA-256、`SHA256SUMS`）与 zip，支持 `SOURCE_DATE_EPOCH` 固定构建时间可复现。
- **校验与冒烟**（`scripts/check-institution.ts`）：`pnpm check:institution` 校验 manifest / 大小 / SHA-256 / zip 逐字节一致，并用无头 Chromium 从 `dist-institution/` 静态托管打开 `chartear.html` 冒烟（概览出现、页面异常 0、非预期外网请求 0）；CI 已纳入打包+校验；部署与手工校验说明见 `docs/offline-deploy.md`。
- 新增 8 条单测。

### Verified

- `pnpm package:institution` 实测：`dist-institution/` 13 文件 10.44 MB，`SHA256SUMS` 覆盖除自身外全部 12 个文件，zip 逐项一致；`pnpm check:institution` 通过（含无头冒烟）。
- 门禁 `format:check` / `lint` / `typecheck` / `test` / `build` 与 `pnpm e2e` 全通过。

### Known limitations

- 直接 `file://` 双击打开只能降级（浏览器限制 Worker 与跨文件 fetch），完整功能需本机/内网 HTTP；`manifest.json` 的 `builtAt` 默认取当前时间，需逐字节复现 zip 时设置 `SOURCE_DATE_EPOCH`；未验证三设备/真机兼容矩阵。

### 1.0.0 探索画布多系列覆盖（2027-01-02，版本仍固定 `1.0.0`）

### Added

- **系列切换与叠加层**（`apps/web/src/explore/series.ts`、`apps/web/src/ui/ExplorePanel.tsx`、`packages/media`）：`createExplorer` 维护当前系列状态，`[`/`]`、Shift+←→ 或按钮循环切换（保持类目位置，切换播报「第 2 条线（华南），2021 年，10」）；叠加层/冲突圈按当前系列绘制；`point()` 多系列自然措辞、单系列不回归。
- **定位与问答联动**（`apps/web/src/ui/VerifyPanel.tsx`、`apps/web/src/app.tsx`、`apps/web/src/ui/AskPanel.tsx`、`packages/narrate`）：核验「在图上定位」按 `seriesId` 定位对应系列点；AskPanel 钉住提示带系列。
- 新增 11 条单测与多系列无头 E2E。

### Verified

- `pnpm e2e` 覆盖多系列探索（系列切换/叠加层/定位/播报）；门禁 `format:check` / `lint` / `typecheck` / `test` / `build` 全通过。

### Known limitations

- 手势命中不自动识别系列；axe 多系列状态未单扫；多系列折线仍受外部集残留限制。

### 1.0.0 规则问答与播报多系列/不确定数据增强（2027-01-01，版本仍固定 `1.0.0`）

### Added

- **多系列问答与播报**（`packages/narrate`、`apps/web/src/qa`、`apps/web/src/ui/AskPanel.tsx`）：未点名系列时逐系列概括（极值/求和/趋势/差值/排名/占比/点数），点名系列只答该系列且引用带系列名，预设问句同步适配；多系列 `overview`/`answer` 与系列名提示。
- **不确定数据如实表达**（`packages/narrate`、`apps/web/src/ui/AskPanel.tsx`）：缺值/未标定不编数字改说相对位置并提醒只能相对比较；饼图 `label_missing` 按角度估标并指出缺标注块；`vlm_only`/低置信点提示只作参考；「哪些不确定/为什么」逐条读 `VerifyReport` 带目标点与具体原因。
- 新增 `packages/narrate/test/uncertain-multi.test.ts` 13 条单测。

### Verified

- 门禁 `format:check` / `lint` / `typecheck` / `test` / `build` 与 `pnpm e2e` 全通过。

### Known limitations

- 问答仍为规则问答（10 类意图），不做开放式推理；多系列手势命中不自动识别系列；低置信点只作参考、不覆盖几何/OCR 读数。

### 1.0.0 Tier 1 VLM 多样本定量对照（2027-01-01，版本仍固定 `1.0.0`）

### Added

- **多样本探针**（`scripts/probe-vlm.ts`、`scripts/lib/vlm-suite.ts`、`scripts/lib/vlm-report.ts`）：`pnpm probe:vlm` 扩为 13 样本（示例 3 + 合成干净 3 + 注入故障 5 + 缺值 1 + 降质 1），对比 Tier 0 真实管线、Tier 1 原始读数与补缺消融，并输出耗时/回退/逐样本明细；新增 `scripts/vlm-suite.test.ts`。
- **截断 JSON 解析修复**（`packages/extract-vlm`）：`parseVlmOutput` 在每个 `{` 起点先试尾切片补全再收缩右花括号，修复 `max_new_tokens=160` 截断数字数组时直接返回空读数的问题，并补单测。

### Verified

- 有头 Chrome 159 + Apple Metal-3 实跑（`docs/bench-tier1.md`）：Tier 0 图型 13/13、数值命中 63/70（按序 59/70、全对 10/13）vs Tier 1 原始读数 4/70（按序 2/70、图型 0/13，解析成功 2/13、为空 10、超时回退 1）；补缺净增益 +0（仅 1 例补标题/轴名）；单例耗时中位 772 ms vs 7785 ms。
- 结论：Tier 1 仍只作 `vlm_only` 补缺参考、不接入自检；仅单机型 13 样本，非统计显著。

### Known limitations

- 样本量固定 13 例、每样本单次推理无重复方差；模型 0.5B 级中文标题/轴语义常乱码、读数漏读/错序/空输出；仅单机型有头 Chrome + Apple Metal-3，不代表其他设备/模型。

### 1.0.0 无障碍自动化审计（axe-core WCAG 2.2 A/AA）（2026-12-31，版本仍固定 `1.0.0`）

### Added

- **审计脚本与报告**（`scripts/check-a11y.ts`、`docs/a11y-audit.md`）：`pnpm check:a11y` 用 axe-core 4.14.1（MPL-2.0，仅 devDependency）+ 无头 Chromium 对 PWA 构建与离线包在 1280×900（浅色+深色）与 390×844 视口按 WCAG 2.2 A/AA 扫描 66 次（教程、空闲、三张示例图四页签、设置、最近记录、读屏接管、冲突核验、错误态）；支持 `--all` / `--offline` / `--no-write`；CI 已纳入 `check:a11y --all --no-write`。
- **修复首次基线问题**（`apps/web/src/styles.css`、`apps/web/src/ui/VerifyPanel.tsx`）：窄屏滚动区键盘不可达（`scrollable-region-focusable`）、证据芯片容器 `aria-label` 无效（`aria-prohibited-attr`）、深色徽章 2 处对比度不足（`color-contrast`）、窄屏表头背景不可判定（`color-contrast` incomplete）。

### Verified

- 66 次扫描通过规则/实例 926 / 8705（每种构建），**0 违规（critical/serious/moderate/minor 全 0）/ 0 待复核**；`docs/a11y-audit.md` 由脚本生成。
- 口径声明：**自动化审计 ≠ VoiceOver / TalkBack 人工走查**；`docs/a11y-walkthrough.md` 人工清单仍待填。

### Known limitations

- 不覆盖真实读屏软件的朗读顺序/语速/手势/焦点陷阱与系统级交互；不验证 TTS 实际发声与语音听写权限流程；390×844 为 Chromium 视口仿真，非真机；axe 多系列状态未单扫。

### 1.0.0 几何/融合第十七轮：图例色点原型拆多色折线与彩色水平直线放宽（2026-12-30，版本仍固定 `1.0.0`）

### Added

- **图例色点检测**（`packages/extract-geo`）：新增 `detectLegendSwatches`（饱和连通域 `chroma>=40`、尺寸 8–36px、填充率 ≥0.45、宽高比 0.55–1.85、核心像素 ≥16；至少 3 个中心落在同一行 `|Δcy|<=12` 或同一列 `|Δcx|<=12` 且成员尺寸两两 ≤1.8 倍才算图例，多行图例按行并入；图例色距 <14 去重）。
- **图例主色原型拆分**（`packages/extract-geo`）：`extractColorLineSeries` 检到 ≥3 个图例色点后改用图例主色作彩色原型（`tightColored`：射线归属残差上限 42→22，聚类色只补「距所有图例色 >45」的额外色，原型上限 24），追踪时用 `swatchMask` 屏蔽图例块外扩 2px 的像素，系列去重色距 42→14；图例色彼此可只差 30–40（多种蓝/多种黄绿），旧聚类无法分开。
- **彩色宽扁平直水平线**（`pickLinePoints`）：新增第 4 个可选参数 `allowFlat`，`flatOk = allowFlat && ch<=10 && cw>=ch*8` 时放宽填充率上限 0.35→1.001、跳过「边框像素 >70%」剔除与每列像素上限，并允许 `ch>=2` 的薄线与 2 点系列；`allowFlat` 仅对彩色主色（chroma≥50）启用，中性灰主色仍走原门槛，避免网格线/坐标轴被拆成假系列。

### Verified

- ChartArena 72 张复跑（`pnpm bench:chartarena`）：管线成功产出 IR 100.0%、图型分类 100.0%、核验 pass 20 / warn 29 / fail 23 / 无 0、宽松数值召回 micro 49.2% / macro 40.8%（前 41.2% / 40.3%）、中位 1502 ms / P90 4666 ms；柱 24 例 52.4%（11/9/4）、折线 24 例 49.4%（前 36.0%，8/9/7）、饼 24 例 43.4%（1/11/12）；场景：扫描印刷 71.7%（前 56.4%）、随拍印刷 29.1%、随拍手绘 18.4%；带金标数值的 pass 例 9/20 预测值全中。
- 逐例：`17c79247` 14 系列多色折线 11→14 条、85→165/224（+80 命中）；其余 71 例命中与核验状态零回归（`102774a8` 仍 pass 28/33、`0e654ac0` pass 24/30、`20de364c` 24/24 仍 fail）。
- 新增 1 条单测（合成图例色点 + 彩色水平直线），合计 30 文件 209 条；`format:check` / `lint` / `typecheck` / `test` / `build` 与 `pnpm e2e` 全通过。

### Known limitations

- 黑白线型/线宽多线（`072d9b35`、`1d4955bc`、双轴 `160a072d`）与照片双系列（`00071c7e`、`160a072d`、`13d7a61f`）仍未拆分；`17c79247` 已拆 14 条但各系列点数与横轴刻度数不一致、横轴日期 OCR 缺失，仍 165/224 fail。
- 手绘未标定（`147405ad`、`063a03ca`、`22761175`、`149352ff`）与爆炸/灰度饼（`28131f99`、`11ad3a9f`、`2b7ea3be`、`25b92d9e`）召回仍低；`102a32ef` 低饱和紫/绿书页翻拍只检出 2 根；`0f3f365e` 上下双图未标定；`07158db1` 10 根只检出 8 根。
- `recheckDisputedLabels`/`recheckUncalibratedAxis`、Web 验证/探索/问答面板、`packages/media` 与导出仍主要按 `series[0]`。

### 1.0.0 几何/融合第十六轮：堆叠柱分段与分组柱拆列、饼图扇区切分重写、刻度去重与碎片合并（2026-12-30，版本仍固定 `1.0.0`）

### Added

- **堆叠柱按行中位色分段**（`packages/extract-geo`）：`stackedSegmentsByColor` 改为逐行取柱内（`x0+2..x1-2`）RGB 中位色抗水印/文字污染，色差 >42 切 run、相邻色差 ≤46 合并，短于 `max(4, floor(height*0.12))`（首末段 `max(3, floor(height*0.015))`）的 run 并入颜色更近的邻段；`04ad9a5c` 5 根柱全部拆出 3–4 段。
- **分组柱拆列与浅黄柱检测**（`packages/extract-geo`）：新增 `splitMultiColorColumns`（宽≥18、高≥15、填充率 0.42–0.98 的连通域逐列中位色，左右 3 列均值色差 >48 处在 1px 缺口切开后重标连通域）；`pickBars` 实心门槛放宽为 `cw<7 || ch<15 || area<80`；`analyzePixels` 新增仅用于柱检测的 `barMask`（在 `satMask` 上补入亮且偏黄淡色 `chroma>=25 && r>=170 && g>=160 && r-b>=22 && g-b>=16`，全局 `satMask` 仍 `chroma>=40`）；`pickBrightBars` 检出数多于常规柱时优先亮柱。
- **饼图扇区切分重写**（`packages/extract-geo`）：`tryPieFromSeed` 改为 6 半径中值采样 + `isSliceInk` + 暗色兜底 + 侧向窗口边界检测 + 合并 + 离群覆盖层剔除，饼图召回 24.7%→43.4%。
- **刻度标定补强**（`packages/ir/src/fuse.ts`）：`calibrateAxis` 按刻度像素间距自适应内点容差 `pixelTol = max(2.5, min(5, median(pixelGaps)*0.5))`（离群剔除仍固定 1.5），同像素（4px 内）同槽位（框宽/高比 ≤1.8、横向中心差 ≤ max(size)*0.35）重复刻度取高置信度者并按值升序进入拟合；`calibrationPlausible` 下侧外推放宽为一整个刻度跨度（`lowPad = log ? span*0.5 : span`）。
- **OCR 数字碎片合并**（`apps/web/src/pipeline.ts`）：新增 `mergeNumericFragments`（同行紧邻数字碎片如 `"1"+"000"`→`"1000"`、`"50,"+"00"`→`"50.00"`，守卫：双框置信度 ≥0.35、高度比 ≤2.2、水平间隙 ∈[−0.5×minH, max(6, 0.7×minH)]、纵向重叠 ≥0.55×minH、中心差 ≤0.4×minH；饼图跳过）。
- **核验时间轴**（`packages/verify`）：`monotonic_time` 允许严格递增或严格递减（降序年份同样通过）。
- **多色折线去重收紧**（`packages/extract-geo`）：`extractColorLineSeries` 同色系射线去重残差 ≤22 且 t∈[0.55,1.5]/[0.65,1.35]，彩色去重色距 40→26、彩色原型上限 12→16，`17c79247` 拆出 9→11 条。
- **评测口径**（`apps/web/src/bench-harness.ts`、`scripts/bench-chartarena.ts`）：预测点输出 `segments`，堆叠柱各段读数计入宽松数值召回。
- **新增 10 条单测**（4 文件）：几何 3（紧贴异色分组柱拆 6 根 / 三色堆叠柱切 3 段且边界正确 / 低饱和浅黄柱补回）、融合 2（同像素重复刻度保留高置信度 / 最低刻度在 0 之上且柱底落 0 线仍可标定）、核验 2（降序年份 `monotonic_time` 通过 / 乱序报 `tick_irregular`）、管线 3（数字碎片拼回 / 低置信度碎字符不合并 / 纵向不重叠或尺寸悬殊不合并），合计 30 文件 208 条。

### Verified

- ChartArena 72 张复跑（`pnpm bench:chartarena`）：管线成功产出 IR 100.0%、图型分类 100.0%、核验 pass 20 / warn 29 / fail 23 / 无 0（前 13 / 36 / 23 / 0）、宽松数值召回 micro 41.2% / macro 40.3%（前 30.4% / 26.4%）、中位 1504 ms / P90 4608 ms；带金标数值的 pass 例 9/20 预测值全中。柱 24 例召回 52.4%（前 32.1%，pass/warn/fail 11/9/4）、折线 24 例 36.0%（前 31.3%，8/9/7）、饼图 24 例 43.4%（前 24.7%，1/11/12）；场景：扫描印刷 56.4%、随拍印刷 29.1%、随拍手绘 18.4%。
- 逐例净收益：`189e4045` 3→15 pass、`04ad9a5c` 0→14 pass、`2b2ed07d` 8→14、`0ddfa99c` 8→15、`1d26c339` 5→10、`0b969601` 0→4、`21269f28` pass 8/14、`0feb67b2` 6/6、`17c79247` 72→85/224。
- 门禁 `format:check` / `lint` / `typecheck` / `test`（30 文件 208 条）/ `build` 与 `pnpm e2e` 全通过。

### Known limitations

- 黑白线型/线宽多线（`072d9b35`、`1d4955bc`、双轴 `160a072d`）、照片双系列（`00071c7e`、`160a072d`、`13d7a61f`）与暗底/手绘多线仍未拆分；`17c79247` 14 系列只拆 11 条（85/224）。
- 手绘未标定（`147405ad`、`063a03ca`、`22761175`、`149352ff`）与爆炸/灰度饼（`28131f99`、`11ad3a9f`、`2b7ea3be`、`25b92d9e`）召回仍低；`102a32ef` 低饱和紫/绿书页翻拍只检出 2 根；`0f3f365e` 上下双图未标定。
- `recheckDisputedLabels`/`recheckUncalibratedAxis`、Web 验证/探索/问答面板、`packages/media` 与导出仍主要按 `series[0]`。

### 1.0.0 几何/融合第十五轮：多系列折线按主色/中性灰拆分与全链路多 `series` 适配（2026-12-30，版本仍固定 `1.0.0`）

### Added

- **多系列折线按主色拆分**（`packages/extract-geo`）：新增 `clusterInkColors`（饱和色核心像素 + 中性墨迹，16 级色箱累计、权重≥4 贪心入簇 + 0.85×半径二次合并，`INK_COLOR_RADIUS=22`）、`rayFit`（沿白底混合射线 `(p−255)` 投影归类，抗锯齿/扫描变浅像素归主色）、`extractColorLineSeries`（同色系去重：欧氏距 < sep 或双向射线残差 ≤32 且 t 合理；彩色主色 chroma≥50、sep 40、前 12 条；中性灰 chroma≤25、lum 110–185、sep 30、前 4 条，且仅当彩色已拆出 ≥2 条时参与）、`traceOf`（掩膜连通域 → 交叉处断开的同色线段按缺口 ≤ `max(10, 0.08W)`、纵向偏移 ≤ `max(26, gap*1.6)` 桥接 → 跨度降序试前 8 连通域 → `pickLinePoints` 新增可选 `maxGapPx` → `buildMaskTrace` 整张掩膜逐列追踪补全 → 简化 3–26 拐点）、`tracesCoincide`（重叠 ≥50% 且平均 y 差 ≤5 去重）。仅当拆出 ≥2 条（跨度 ≥0.45W 且色距 ≥42 去重）才写入 `GeoResult.series`，否则保持原单序列路径。
- **融合层多系列适配**（`packages/ir/src/fuse.ts`）：`FuseLineGeo` 增 `series?: { points; trace? }[]`；`resampleLineByCategoryTicks` 新增可选 `force`（跳过 1.5 倍点数差门槛，上限 `n×6`）、`expandCategories`（横轴刻度数值等差步长 2–4 且严格等距时线性插值补回中间类目，总数 ≤31）、`bottom`（统一绘图区最低点，`below` 过滤阈降为 `max(2, 0.004H)`；相邻重复刻度值保留更靠右者，防纵轴原点 `0` 混入横轴刻度）；`fuseLineChart` 多系列时每条系列按同一横轴类目重采样并输出 `series: s1..sN`；多系列标注（`labelMaxY = min(xMinY, bottom − 6)`、`plausibleLabelValue` 过滤超出纵轴标定范围的 OCR 碎片）改为全局一对一贪心分配（`dx ≤ max(14, spacing×0.32)`、`dy ∈ (−24, 4]`、score `dx+|dy|×0.6`）。
- **核验/播报多系列**（`packages/verify`、`packages/narrate`）：`value_agree`/`data_label_agree` 逐系列遍历，冲突带 `target.seriesId`；`point_count` 要求每条系列点数都等于横轴刻度数，失败指向首个不一致系列并报「横轴有 N 个刻度，但第 K 条折线读到 M 个数据点，可能漏了一个；建议听逐点数据核对。」；`overview` 报「共 N 条折线，每条 M 个点。」、最高/最低在全部系列中查找并标「第 X 条线」、`answer` 多系列前缀「图里有 N 条线，以下按第 1 条线回答：」。
- **管线透传与评测**（`apps/web/src/pipeline.ts`、`apps/web/src/bench-harness.ts`、`scripts/bench-chartarena.ts`）：管线把 `geo.series` 传入 `fuseLineChart`；基准夹具数值匹配改为 `ir.series.flatMap(s => s.points)`；报告局限文案与图型召回百分比改为动态计算。
- **新增 8 条单测**（4 文件）：几何 2（三条彩线拆多系列且去重 / 单条彩线不输出 `series`）；融合 2（两条系列按 4 类目对齐、走向相反且 `parseChartIR` 通过 / `force+expandCategories` 把 0/2/4 补回 5 类目）；核验 2（两条 3 点对各 3 刻度通过 / `[3,4]` 报 `point_count` 失败且 `target.seriesId === "s2"`）；播报 2（`overview` 多系列文案 / `answer` 最高年带多线前缀），合计 30 文件 198 条。

### Changed

- **`pickLinePoints` 新增可选第 6 参数 `maxGapPx`**（默认 `max(4, round(width×0.02))`），单系列调用不受影响。

### Verified

- ChartArena 72 张复跑（`pnpm bench:chartarena`）：管线成功产出 IR 100.0%、图型分类 100.0%、核验 pass 13 / warn 36 / fail 23 / 无 0（前 14 / 36 / 22 / 0）、宽松数值召回 micro 30.4% / macro 26.4%（前 19.3% / 23.4%）、中位 1560 ms / P90 4614 ms；带金标数值的 pass 例 8/13 预测值全中。折线 24 例：召回 31.3%（前 12.6%）、pass/warn/fail 6/12/6（前 7/12/5）；场景：扫描印刷 44.2%（前 22.8%）、随拍印刷 19.3%、随拍手绘 10.0%；柱 32.1%、饼 24.7% 零回归。逐例：`102774a8`（三系列）pass 10/33 → pass 30/33；`0e654ac0`（五系列）fail 6/30 → pass 24/30；`20de364c`（气泡折线）预测值 24/24 但因气泡标注与几何冲突仍 fail；`17c79247`（14 系列）预测值 15/224 → 72/224，因各系列点数不一且横轴刻度 OCR 缺失仍 fail。
- 门禁 `format:check` / `lint` / `typecheck` / `test`（30 文件 198 条）/ `build` 与 `pnpm e2e` 全通过。

### Known limitations

- 多系列只拆彩色主色与中性灰（且灰线仅在 ≥2 条彩色时启用）：`0e654ac0` 灰线未拆出、4 条彩线其余三条归到同一组值；黑白印刷靠线型/线宽区分的多线（`072d9b35`、`1d4955bc`、双轴 `160a072d`）与暗底/手绘多线仍未拆分。
- `20de364c` 数值 24/24 但气泡数字标注与几何读数冲突（`value_mismatch`/`ocr_lowconf`）仍 fail；`17c79247` 14 系列只拆 9 条、点数不齐且横轴刻度 OCR 缺失（72/224）。
- `recheckDisputedLabels`/`recheckUncalibratedAxis`、Web 验证/探索/问答面板（`VerifyPanel`/`ExplorePanel`/`AskPanel`）、`packages/media` 与导出仍主要按 `series[0]`。
- 真实手机翻拍样本、VoiceOver/TalkBack 人工走查、三设备真机 E2E、≥2 位视障用户试用、npm registry 发布仍待人工/凭据。

### 1.0.0 几何/融合第十四轮：多系列折线合并域、图框排除与按横轴类目重采样（2026-12-30，版本仍固定 `1.0.0`）

### Added

- **折线几何选种修复**（`packages/extract-geo`）：`pickLinePoints` 每列像素上限从 `max(18, 0.06H)` 改为分层判断——仅当连通域**跨 ≥60% 图宽且每列中位段数 ≥2**（多系列交叉合并域）时才放宽到 `max(36, 0.1H)`，避免手绘图坐标轴/局部墨迹团块被误选；新增图框外框排除（包围盒最外两圈像素占连通域面积 >70% 即跳过，折线轨迹不沿四边分布）；`GeoResult` 增 `trace?: GeoPoint[]`（逐列中心线，供融合层按类目位置重采样）。
- **折线按横轴类目重采样**（`packages/ir/src/fuse.ts` 新增导出 `resampleLineByCategoryTicks`，`fuseLineChart` 调用）：几何层在圆点标记/手绘抖动/多系列合并时给出多于类目数的拐点时，取最低点下方同一行等距排列的**数字类目**（年份/序号）中心 x，在 `trace` 上插值取 y 替换数据点。护栏：类目 2..30 个、与现有点数相差 >1.5 倍、点数 ≤ 类目数 ×2.5（防刻度被稀疏抽样）、类目值随 x 单调（≥75% 相邻对同向，防 OCR 误读年份）、间距中位 ≥6px 且各间距在 `[0.45×, 1.9×]` 中位内、≥80% 类目落在 trace 范围；非数字类目行不触发。
- **管线透传**（`apps/web/src/pipeline.ts`）：折线融合调用带入 `geo.trace`。
- **新增 7 条单测**：融合 5 条（重采样命中 / 稀疏刻度不触发 / 类目非单调不触发 / 非数字行不触发 / 点数接近或缺失 trace 不触发）；几何 2 条（深色图框被排除取框内折线 / 彩色多系列交叉合并域放宽后仍判折线且输出 trace），合计 26 文件 190 条。

### Verified

- ChartArena 72 张复跑（`pnpm bench:chartarena`）：管线成功产出 IR 100.0%、图型分类 100.0%、核验 pass 14 / warn 36 / fail 22 / 无 0（前 11 / 37 / 24 / 0）、宽松数值召回 micro 19.3% / macro 23.4%（前 18.7% / 23.5%）、中位 1569 ms / P90 4606 ms；带金标数值的 pass 例 10/14 预测值全部命中。折线 24 例：召回 12.6%（前 11.6%）、pass/warn/fail 7/12/5（前 4/13/7）。逐例变化：`102774a8`（三系列交叉折线，几何从 2 点/未标定恢复为 21 点）warn 0/33 → pass 10/33；`143ac331`（20 拐点按 10 个年份重采样为 8 点）fail 10/10 → pass 8/10；`17df6109` warn 0/6 → pass 1/6；`0c6cf721`（手绘）fail 3/8 → warn 0/8。
- 门禁 `format:check` / `lint` / `typecheck` / `test`（26 文件 190 条）/ `build` 与 `pnpm e2e` 全通过。

### Known limitations

- 手绘折线 `0c6cf721` 在几何层改动后失去标定（fail 3/8 → warn 0/8）；手绘 8 例仍全部未标定，刻度/标注 OCR 召回低。
- 多系列折线仍只输出合并域上的一条轨迹（`102774a8` 的 21 点含三条曲线的交错拐点），未按颜色拆分多曲线。
- 真实手机翻拍样本、VoiceOver/TalkBack 人工走查、三设备真机 E2E、≥2 位视障用户试用、npm registry 发布仍待人工/凭据。

### 1.0.0 发布物：GitHub Release `v1.0.0` 与标签对齐当前 main（2026-12-30，版本仍固定 `1.0.0`）

### Added

- **GitHub Release `v1.0.0` 已发布**（<https://github.com/ntars/chartear/releases/tag/v1.0.0>），三个资产：`chartear-1.0.0.html`（单文件，275.48 kB）、`chartear-offline-1.0.0.zip`（完整离线包，10.37 MB）、`chartear-kernel-1.0.0.zip`（8 个 `@chartear/*` tarball，103 kB）。
- **标签 `v1.0.0` 指向当前 `main`**（`6286991`），与 1.0.0 固定版本一致。

### Known limitations

- 公共 npm registry 发布仍需 npm 账号凭据（`npm publish dist-npm/*.tgz`）；Release 打包仍为手动步骤，自动打包脚本尚未实现。

### 1.0.0 核验层第十三轮：外部集核验 `pass` 口径收紧与未标定刻度栏定向复核（2026-12-30，版本仍固定 `1.0.0`）

### Added

- **核验 `pass` 口径收紧**（`packages/verify`、`packages/ir/src/schema.ts`）：`ConflictKind` 新增 `label_missing`（Web 导出标签「图上标注缺失」，证据芯片采信 `geometry_sum`）。饼图 `pie_total` 只有在**全部扇区都有可解析的百分比/数字图注且合计 100±2** 时才算通过；缺图注（含 `ocr_missing`）不再按几何角度恒为 100% 判过，改报 `label_missing`（warn，整体置信度上限 0.7）；纯数字图注（无 `%`）也纳入合计核对；所有点都没读出数值时 `point_count` 不通过并报 `label_missing`（置信度上限 0.4）。柱/折线仍以「刻度已标定 + 无冲突」为 pass。
- **刻度列聚类改为相邻间距断簇**（`packages/ir/src/fuse.ts`）：`calibrateAxis` 不再按固定桶（y 右边缘 `/12`、x 中心 `/8`）分桶，改为排序后相邻间距 > `gapTol`（y=10、x=8）才断簇，OCR 框宽差 2–4px 不再把同一列刻度劈成两桶。
- **标定可信度校验 `calibrationPlausible`**（`packages/ir/src/fuse.ts`）：用标定外推数据点时若超出刻度值范围半个跨度（对数感知）即判标定不可信、宁可不标定，把只读到残刻度（`9/12/15/27`、`1.8/1.3`、`3.8` 后一串 `0.1`）的假标定降级为 `no_calibration`。
- **未标定刻度栏定向复核**（`apps/web/src/pipeline.ts` 新增 `recheckUncalibratedAxis`）：柱/折线未标定时对绘图区左侧刻度栏用 `recognizeRegion`（5× 放大）单独识别并并入 OCR 观测重新融合；折线刻度搜索放宽到 `left + max(12, 12%W)`，靠按列聚类 + 一致集剔除数据标签。
- **基准明细导出**（`apps/web/src/bench-harness.ts`、`scripts/bench-chartarena.ts`）：逐例明细增 `source/flags/unsupported/seriesCount/calibrated/calibSource/rightCalibrated/conflicts`，`--json <file>` 输出逐例 JSON；报告「已知局限」改写 pass 口径说明。
- **新增 7 条单测**（核验 4：饼图全缺标注 / 部分缺标注 / 纯数字图注 / 全空读数；融合 3：刻度列右边缘抖动 10px 聚类、残刻度标定不可信、折线刻度放宽回退），合计 26 文件 183 条。

### Verified

- ChartArena 72 张复跑（`pnpm bench:chartarena`）：管线成功产出 IR 100.0%、图型分类 100.0%、核验 pass 11 / warn 37 / fail 24 / 无 0（前 14 / 34 / 24 / 0；原 7 例缺图注饼图的 `pie_sum` fail 改判 `label_missing` warn、2 例无图注饼图 pass 降 warn）、宽松数值召回 micro 18.7% / macro 23.5%（前 15.1% / 19.2%）、中位 1538 ms / P90 4499 ms；带金标数值的 pass 例 9/11 预测值全部命中。
- 门禁 `format:check` / `lint` / `typecheck` / `test`（26 文件 183 条）/ `build` 与 `pnpm e2e` 全通过。

### Known limitations

- 外部集 pass 中仍有 2 例（`line-随拍印刷-00f335ea`、`line-随拍印刷-072d9b35`）为折线标注误读/多系列只覆盖一条曲线；柱/折线在「已标定但完全无图上标签」时仍可判 pass（几何读数由刻度独立支撑）。
- 双系列/多系列折线仍通常只提取一条曲线，手绘与随拍印刷的刻度/标注 OCR 召回仍低（折线宽松召回 11.6%、柱 32.1%）。
- 真实手机翻拍样本、VoiceOver/TalkBack 人工走查、三设备真机 E2E、≥2 位视障用户试用、npm registry 发布仍待人工/凭据（GitHub Release `v1.0.0` 已于 2026-12-30 发布，含单文件 / 离线包 / 内核 tarball 三资产）。

### 1.0.0 核验层第十二轮：双轴图右轴刻度解析与点位归属（2026-12-30，版本仍固定 `1.0.0`）

### Added

- **右轴刻度标定**（`packages/ir`）：`ChartIRSchema` 新增可选 `yAxisRight?: AxisSchema`；`fuse.ts` 的 `detectRightAxisColumn` 改为 `rightAxisTicks`（返回右轴刻度 OCR 项），用 `calibrateY` 标定右轴——成功时写入 `yAxisRight` 且不再写 `unsupported: ["dual-axis"]`，标定失败才保留明示不支持。
- **点位按轴归属**（`packages/ir/src/fuse.ts`）：双轴柱状图逐点比较左/右轴几何读数与图上标签，右轴误差 ≤2% 且小于左轴时按右轴读数并标 `right_axis`；左轴缺刻度时只能用右轴；无标签点默认左轴。
- **核验配合**（`packages/verify`）：`no_calibration` 在左轴未标定但右轴已标定时视为已标定。
- **新增 2 条单测**（融合右轴归属 1、核验右轴标定 1；原 dual-axis 用例改为断言 `yAxisRight`），合计 26 文件 183 条。

### Verified

- 门禁 `format:check` / `lint` / `typecheck` / `test`（26 文件 183 条）/ `build` 与 `pnpm e2e` 全通过；ChartArena 未重跑。

### Known limitations

- 双轴仅柱状图解析右轴；折线图仍只检测并明示 `dual-axis`（不解析右轴、按左轴读数）。
- 无标签的柱无法判断属于哪根轴，默认按左轴读；左右刻度同比例时不区分。
- 外部集核验 `pass` 口径与 S1 OCR 召回仍未处理。

### 1.0.0 核验层第十一轮：堆叠柱分段解析与求和核验（2026-12-30，版本仍固定 `1.0.0`）

### Added

- **几何层拆段**（`packages/extract-geo/src/index.ts`）：`GeoBar` 新增 `segments?: { yTop, yBottom }[]`（自上而下）；`pickBars` 堆叠分支沿上方把同宽紧贴（间隙 −2–8px、横向重叠 ≥65%）的实心块串成各段，并重建整柱外框（此前只取底段）；中轴颜色分层拆为 `stackedSegmentsByColor`，为合并连通域的堆叠柱补出各段。
- **融合层分段读数**（`packages/ir`）：`PointSchema` 新增 `segments: [{ value }]`；`FuseBar` 新增 `segments`；`fuseBarChart` 用段顶/段底标定值之差算各段读数（自上而下，未标定时为 `null`）；每根堆叠柱都拆出段时不再写 `unsupported: ["stacked"]`，整柱读数改为整柱外框（总量），标签匹配随柱顶对齐。
- **核验层求和比对**（`packages/verify`）：`stacked_sum` 规则对有 `segments` 的点逐根比对「各段之和 vs 整柱（阈值 5%）」，超阈值报 `sum_mismatch`（`sources`: `segment_sum` / `geometry`，指向该点，判 fail）；仍标 `stacked` 但未拆段的保持不通过 + `stacked_chart` + 置信度封顶 0.5；无堆叠则「不适用」。Web 证据芯片新增 `segment_sum` =「各段合计」，`sum_mismatch` 采信 `geometry`。
- **新增 4 条单测**（融合 1、核验 2、Web 芯片 1；几何层堆叠用例扩断言），合计 26 文件 183 条。

### Verified

- 无头 Chromium 上传堆叠柱 SVG（3 根各两段，A 50 / B 40 / C 55）：概览「最高是 C，55；最低是 B，40」、整体置信度 95% · 未发现冲突；核验明细「通过 · 堆叠总和：拆出 3 根堆叠柱，3 根各段之和与整柱比对，0 处冲突（阈值 5%）」，逐点 50 / 40 / 55。
- 门禁 `format:check` / `lint` / `typecheck` / `test`（26 文件 183 条）/ `build` 与 `pnpm e2e` 全通过；ChartArena 未重跑。

### Known limitations

- 分段求和依赖标定刻度与段边界；未标定时分段为 `null`，规则只报「拆出 N 根但缺刻度无法核验」。
- 仅垂直堆叠柱；横向堆叠条与跨基线的正负段不拆段。
- 双轴右轴刻度解析、外部集核验 `pass` 口径与 S1 OCR 召回仍未处理。

### 1.0.0 核验层第十轮：对数（等比）刻度模型重建（2026-12-30，版本仍固定 `1.0.0`）

### Added

- **等比刻度重建**（`packages/ir/src/axis-rebuild.ts`）：`TickModel` 新增 `log?: boolean`；`rebuildTickModel` 在等差模型之外并行搜索相邻倍率恒定且圆整（×10 权重 2，×2 / ×2.5 / ×4 / ×5 权重 1）的等比模型——十倍档刻度（1 / 10 / 100 / 1000 或 1 / 2 / 4 / 8）里某个刻度被 OCR 读成乱码或末位截断（20 读成 2）时按等比补全；与原等差模型按同一评分公式取更优者，`step` 记录倍率（如 0.1）。配合既有 `fuse` 的 log/linear 回归择优（`log.r2 - linear.r2 > 0.05` 选 `kind: "log"`）与 `verify` 的 `axis_linear` 对数判据（只认对数回归 R² ≥ 0.98），对数轴读数在刻度个别误读时不再退化为 `tick_irregular`。
- **新增 3 条单测**（`packages/ir/test/axis-rebuild.test.ts`）：十倍档缺一个读数补全、等比 ×2 刻度末位截断补回、读对的十倍档重建结果与原值一致且仍选等比模型。

### Verified

- 门禁：`format:check` / `lint` / `typecheck` / `test`（26 文件 183 条）/ `build` 通过；未动几何层，ChartArena 未重跑。

### Known limitations

- 只重建「相邻倍率恒定」的等比刻度；1 / 2 / 5 / 10 这种倍率交替的对数刻度依赖 `fuse` 的对数回归（刻度读错一个时不会重建）。
- 横轴（时间/对数）不重标定；时间轴仍只做 `monotonic_time` 递增检查。

### 1.0.0 体验层第九轮：核验冲突点选 → 探索画布定位联动（2026-12-30，版本仍固定 `1.0.0`）

### Added

- **核验 → 探索定位联动**：`packages/media` 的 `Explorer` 接口新增 `pinPoint(index)`——外部直接定位并钉住某点（等同手指点中后钉住：音高/声像、`onPin` 回调、`announce`、朗读、重绘绿圈；越界忽略）。`VerifyPanel` 中带 `target.pointIndex` 且在点位范围内的冲突条目后新增「在图上定位」按钮（`aria-label="在图上定位并钉住{标签或第 N 根/点/块}"`），点击后由 `app.tsx` 的 `handleLocatePoint` 设置 `pinnedIndex`/`hoverIndex`、切到探索页签并递增 `locate.seq`；`ExplorePanel` 监听 `locate` 调 `pinPoint` 并把焦点移到 `#explore-canvas`（画布新增 `id`），按钮与样式 `.locate-btn`。
- **新增 1 条单测**：`packages/media/test/explorer-types.test.ts` 增 `pinPoint` 用例（钉住回调、播报、越界/负值忽略）。
- 文档同步：`docs/handbook.md`（v0.22：版本表、§1.2、§13.1、§17 计数、附录 D）、`CHANGELOG.md`、`README.md`、`README.en.md`、`PROJECT.md`（§4 测试计数、§6.2 该行改已完成）、`docs/one-pager.md`、`docs/weekly/2026-12-28.md`。

### Verified

- 无头 Chromium + 构建产物上传冲突图（2022 柱标签 50、柱高 32）：核验面板 1 枚「在图上定位」按钮（`aria-label`「在图上定位并钉住2022」）；点击后活动页签变为「探索」，状态行「已钉住第 3 根（2022），再点一次取消（该点核验有冲突，图上红圈标出）」，播报「第 3 根，2022：32。只作参考，建议换一张更清晰的图，按坐标轴量出来的。」，焦点在 `explore-canvas`，截图见外红 / 中绿 / 内蓝三圈同心。
- `pnpm e2e` 通过；门禁 `format:check` / `lint` / `typecheck` / `test`（26 文件 167 条）/ `build` 通过。ChartArena 未重跑（未动几何层）。

### Known limitations

- 定位按钮只出现在带点位索引的冲突上；系列级冲突（缺刻度、双轴、堆叠、饼图合计）没有单点可定位，仍只有朗读与芯片。
- 红圈/绿圈/蓝圈与图例只对低视力用户可见；读屏用户靠按钮的 `aria-label`、状态行文字与播报确认定位结果。
- 外部集核验 `pass` 口径偏宽松与 S1 OCR 标签/数值召回（15.1%）未在本轮处理。

### 1.0.0 体验层第八轮：探索画布冲突点高亮与三路证据芯片（2026-12-30，版本仍固定 `1.0.0`）

### Added

- **探索画布冲突逐点高亮**（`packages/media/src/index.ts`）：新增 `drawExplorerOverlay(ctx, ir, state)`、`conflictPointIndices(ir, conflicts)`、`overlayRingRadius(width, height)`、`OVERLAY_COLORS`。在已画好的底图上叠同心圈，三种状态半径错开、同一像素三态共存不遮挡：内圈蓝 = 当前指向（半径 r）、中圈绿 = 已钉住（r+6）、外圈红 = 核验冲突（r+12）；每圈先白边衬底再彩色圈；只有带 `target.pointIndex` 且不越界的冲突才画圈，系列级冲突不画点（`no_calibration` / `dual_axis` / `stacked_chart` 等）。`createExplorer` 新增可选 `bitmap` 与 `conflicts`：提供底图后在初始化、悬停变化、钉住切换、键盘选点、离开画布时重绘「底图 + 高亮层」；无 2D 上下文的环境静默跳过。
- **探索面板**（`apps/web/src/ui/ExplorePanel.tsx`）：传入底图与冲突；画布下新增图例（红圈「核验有冲突的点（N 个）」/ 蓝圈「当前指向」/ 绿圈「已钉住」，仅在存在冲突点时显示并进 `aria-describedby`）；当前指向或钉住的点有冲突时状态行追加「该点核验有冲突，图上红圈标出」。
- **核验面板「三路芯片」**（`apps/web/src/verify/index.ts` 新增 `conflictChips(conflict)`，`VerifyPanel.tsx` 每条冲突下渲染证据芯片）：把 `conflict.sources` 按 几何 / 图上标注 / 模型 / 合计 / 角度合计 / 纵轴刻度 等来源拆成芯片，系统最终采信的一路描边高亮（`value_mismatch` / `ocr_lowconf` → 几何，`vlm_only` → 模型，`no_calibration` → 图上标注），并写入 `aria-label`「证据：…（采信）」；有哪路显示哪路，不凭空补第三路。
- **样式**（`apps/web/src/styles.css`）：`.overlay-legend` / `.swatch`（红/蓝/绿）、`.src-chips` / `.src-chip(.adopted)`。
- **新增 8 条单测**：`packages/media/test/overlay.test.ts` 4 条（索引过滤去重与越界、同心圈位置/半径/线宽、无冲突不画、`createExplorer` 带 `bitmap` 时悬停重绘底图并出现蓝圈）；`apps/web/src/verify/verify.test.ts` 4 条（数值冲突两枚芯片采信几何、仅模型读数、缺刻度/堆叠无采信芯片与 `null` 显示 `—`、摘要话术）。
- 文档同步：`docs/handbook.md`（v0.21：§1.2、§14.3、§17 相关计数、附录 D）、`CHANGELOG.md`、`README.md`、`README.en.md`、`PROJECT.md`（§4 测试计数、§6.2 该设想转为已完成）、`docs/one-pager.md`、`docs/weekly/2026-12-28.md`。

### Verified

- 无头 Chromium + 构建产物（`apps/web/dist`）端到端（本地脚本上传一张把 2022 柱标签改为 50、柱高实为 32 的柱子图）：核验 `fail` 1 条 `value_mismatch`，核验面板渲染「几何 32（采信）」「图上标注 50」两枚芯片；探索面板出现图例「红圈：核验有冲突的点（1 个）」，指向该柱时画布同时出现外红内蓝同心圈，状态行显示「第 3 根（该点核验有冲突，图上红圈标出）」。
- `pnpm e2e`（PWA 构建：三张示例图、概览、规则问答、核验、探索画布方向键与空格钉住、读屏接管、窄屏仿真）通过。
- 门禁：`format:check`、`lint`、`typecheck`、`test`（26 文件 166 条）、`build` 通过。几何层未改动，ChartArena 指标同第七轮（IR 100.0%、分类 100.0%、核验 14/34/24/0、宽松召回 15.1% / 19.2%，未重跑）。

### Known limitations

- 高亮画在探索页签的画布上；未做「在核验面板点一条冲突 → 跳回探索画布定位该点」的联动。
- 红圈与图例只对低视力用户可见；读屏用户仍由状态行文字「该点核验有冲突」与冲突列表的话术承担。
- 外部集核验 `pass` 口径偏宽松与 S1 OCR 标签/数值召回问题未在本轮处理。

### 1.0.0 几何层第七轮：手绘斜线柱基线切分（2026-12-30，版本仍固定 `1.0.0`）

### Changed

- **手绘斜线柱基线切分**（`packages/extract-geo/src/index.ts` 新增 `pickProjectionBars(data, width, height)`）：低饱和铅笔斜线柱与手绘坐标轴/标题/波浪边框在局部墨迹掩膜里粘成一片，整图密度闭包又会把基线下方的类目文字连进来，常规路径找不到共享底线的柱簇。改为按基线切分：① `localInkMask` 后逐行统计墨迹量，在 `y ∈ [0.35H, 0.93H)` 里取落在 `[0.15W, 0.72W]` 的最大行作基线（排除整宽相框线）；② 只保留基线上方像素；③ `stripGridByProjection` 抹掉纵轴线等长横竖线；④ `densityClosed(..., 4, 0.07)` 把稀疏斜线合回实心块并 `labelComponents`；⑤ 候选筛 `cw ≥ max(12, round(0.04×W))`、`ch ≥ 8`、`area ≥ 60`、填充率 ≥ 0.45、不贴左右边，再去掉被更大候选包住 ≥ 60% 宽且 ≥ 60% 高的碎片；⑥ 以 `max(5, round(0.03×H))` 为底边容差调 `pickBars`。柱宽下限避免把折线数据标记、刻度竖线当柱。
- **`analyzePixels` 柱分支**：在 `pickBrightBars` 回退之后、判柱之前接入 `pickProjectionBars`（`bars.length < 2` 时尝试），命中 ≥ 2 根记 `closedBars`；饼图分支在柱分支之前，不受影响。
- **新增 1 条单测**（`packages/extract-geo/test/geo-shapes.test.ts`）：紫边手绘斜线柱（紫色波浪边框 + 低饱和铅笔斜线填充 4 根柱 + 纵轴/基线 + 标题/类目文字块），断言判 bar 且 4 根柱的 x0/x1（≤6px）、柱顶（≤8px）、柱底（≤6px）落位正确。
- 文档同步：`docs/bench-chartarena.md`（重跑刷新，分类 100.0%，已知局限改写为残留问题）、`scripts/bench-chartarena.ts`（局限模板同步）、`README.md`、`README.en.md`、`PROJECT.md`、`docs/handbook.md`（v0.20：§1.2、§13.1、§17、§20、附录 D）、`docs/one-pager.md`、`docs/weekly/2026-12-28.md`。

### Verified

- **ChartArena 72 张复跑**（`pnpm bench:chartarena`）：管线成功产出 IR 100.0%、图型分类准确率 100.0%（前 98.6%）、核验 pass 14 / warn 34 / fail 24 / 无 0（持平）、宽松数值召回 micro 15.1% / macro 19.2%（持平）、带金标数值的 pass 例 8/13 预测值全部命中、中位 1379 ms / P90 4176 ms；图型准确率 bar 24/24（100.0%）、line 24/24（100.0%）、pie 24/24（100.0%），混淆矩阵无错判。
  - 分类修正 1 例：`bar-随拍手绘-2181436b` 由 line 改判 bar（4 根柱，第 4 根右侧被照片裁掉、柱顶 71 估值约 200；核验 warn、预测值 0 个、数值匹配 0/4）；`pie-随拍手绘-11ebdbb0` 仍判 pie（12 扇区），未被新路径抢判。
- **不回归**：合成 300 例分类/结构/冲突召回/问答 100%、误报 0%、0 例未通过（中位 452 ms / P90 617 ms）；降质 60 例 100%、0 例未通过、误报 0（中位 632 / 1118 ms）；透视 30 例 100%、数值 P90 1.8%、0 例未通过、误报 0（中位 672 / 1088 ms，`--no-write` 对照）。
- 门禁：`format:check`、`lint`、`typecheck`、`test`（24 文件 158 条）、`build` 通过。

### Known limitations

- `2181436b` 已判 bar 但第 4 根右侧被照片裁掉，核验 warn、预测值 0 个（无可靠刻度标定）、数值匹配 0/4；`07158db1` 10 根柱只分出 8 根（`419–448` 填充率不足、`339–393` 相邻两根并成一块被填充率校验拒绝）；`03f4256c` 强墨迹掩膜把折线与坐标文字/网格碎片混在一起，提取的 18 个拐点噪声较大；双系列折线目前通常只提取一条曲线。
- 外部集核验 `pass` 口径偏宽松与 S1 OCR 标签/数值召回问题未在本轮处理。

### 1.0.0 几何层第六轮：深色背景亮柱与印刷灰网格折线（2026-12-30，版本仍固定 `1.0.0`）

### Changed

- **深色背景亮柱检出**（`packages/extract-geo/src/index.ts` 新增 `pickBrightBars(data, width, height)`）：整图亮度直方图求中位数，仅在中位数 < 110（整图偏暗的海报/信息图底）时启用；对亮度做 Otsu 阈值取亮区连通域，再以 `max(5, round(0.09×图高))` 为底边聚类容差调用 `pickBars`（亮柱底部随渐变淡出、底边高度参差不齐，默认 5px 容差无法成簇）。`analyzePixels` 柱分支在密度闭包回退（斜线/彩铅填充）之后、判柱之前接入。
- **`pickBars` 增加可选底边容差** `bottomTol?: number`（`const clusterTol = bottomTol ?? 5;`，聚类条件 `Math.abs(c.y1 - mean) <= clusterTol`），其余填充率两轮、`isBarCluster` 校验与堆叠检测不变；已有调用不传该参数、行为不变。
- **强墨迹掩膜**（新增 `strongInkMask(data, width, height)`）：印刷/扫描折线图里网格线常比数据折线浅（灰线 vs 黑线）；统计 `chroma < 40 && lum < 170` 暗像素的亮度直方图，取累计达 18% 时的亮度作阈值并夹紧到 `[60, 150]`，输出 `chroma < 40 && lum <= threshold` 的掩膜，把浅网格排除、保留折线/圆点/文字。
- **折线第五路径与种子宽高比放宽**：`pickLinePoints` 新增可选参数 `minAspectRatio?: number`（默认仍 1.2，种子条件 `cw < ch * minAspect`）；`analyzePixels` 折线分支在局部墨迹掩膜 + 投影抹网格路径之后新增第五路径——`strongInkMask` → `labelComponents` → `pickLinePoints(..., max(14, round(0.05×宽)), 0.5)`，陡峭折线片段宽高比小也能选到种子，选中后仍按颜色向两侧续接成整条折线。
- **新增 2 条单测**（`packages/extract-geo/test/geo-shapes.test.ts`）：深蓝海报底亮色渐变柱（4 根柱，底边 198–216 不齐，断言判 bar 且柱数/柱顶/柱底误差 ≤4px）；断笔陡峭黑折线（8 段，每段宽高比 ~0.56 < 1.2，断言判 line 且首末点落在两端附近）。
- 文档同步：`docs/bench-chartarena.md`（重跑刷新，已知局限更新为残留 1 例）、`scripts/bench-chartarena.ts`（局限模板同步）、`README.md`、`README.en.md`、`PROJECT.md`、`docs/handbook.md`（v0.19：§1.2、§13.1、§17、§20、附录 D）、`docs/one-pager.md`、`docs/weekly/2026-12-28.md`。

### Verified

- **ChartArena 72 张复跑**（`pnpm bench:chartarena`）：管线成功产出 IR 100.0%（前 98.6%）、图型分类准确率 98.6%（前 95.8%）、核验 pass 14 / warn 34 / fail 24 / 无 0（前 14 / 33 / 24 / 1）、宽松数值召回 micro 15.1% / macro 19.2%（前 15.0% / 19.1%）、带金标数值的 pass 例 8/13 预测值全部命中、中位 1318 ms / P90 4190 ms；图型准确率 bar 23/24（95.8%）、line 24/24（100.0%）、pie 24/24（100.0%）。
  - 分类修正 2 例：`bar-扫描印刷-07158db1` 由 line 改判 bar（8 根柱：10 根中 `419–448` 漏检、`339–393` 相邻两根并成一块）；`line-随拍手绘-03f4256c` 由未识别改判 line（18 点）。
- **不回归**：合成 300 例分类/结构/冲突召回/问答 100%、误报 0%、0 例未通过（中位 450 ms / P90 617 ms）；降质 60 例 100%、0 例未通过、误报 0（中位 644 / 1108 ms）；透视 30 例 100%、数值 P90 1.8%、0 例未通过、误报 0（中位 697 / 1102 ms，`--no-write` 对照）。
- 门禁：`format:check`、`lint`、`typecheck`、`test`（24 文件 157 条）、`build` 通过。

### Known limitations

- 外部集残留 1 例误判：紫边手绘斜线柱（`2181436b`）仍判 line——低饱和细笔画、与手绘坐标轴/文字/波浪边框粘连，密度闭包与投影抹线都无法分出共享底线的柱簇。
- `07158db1` 10 根柱只分出 8 根（`419–448` 填充率不足、`339–393` 相邻两根并成一块被填充率校验拒绝）；`03f4256c` 强墨迹掩膜把折线与坐标文字/网格碎片混在一起，提取的 18 个拐点噪声较大；双系列折线目前通常只提取一条曲线。
- 外部集核验 `pass` 口径偏宽松与 S1 OCR 标签/数值召回问题未在本轮处理。

### 1.0.0 几何层第五轮：线稿饼图 Hough 检测与手绘网格折线恢复（2026-12-29，版本仍固定 `1.0.0`）

### Changed

- **局部自适应墨迹掩膜**（`packages/extract-geo/src/index.ts`）：新增 `localInkMask(data, width, height)`——亮度积分图求局部均值（半径 `max(8, min(28, round(0.02×短边)))`），`chroma < 40 && lum < 局部均值 - 12` 判为墨迹；纸面受光不匀（阴影/褶皱/泛黄）时固定阈值 `lum < 170` 会把整片纸面染黑，局部相对阈值可稳定分离墨迹。
- **投影法抹网格**（新增 `stripGridByProjection(mask, width, height)`）：真实照片/手绘网格被抗锯齿、断笔打断成虚线，`stripGridLines` 的「连续长段」抹不掉；改为列（行）滑动窗口覆盖率——窗口长 `max(20, round(0.35×高/宽))`，窗口内墨迹占比 ≥ 0.3 判为网格线并抹掉该窗口段 ±2px。
- **折线恢复路径**（`analyzePixels` 折线分支）：前三条路径均失败后新增第四条——`localInkMask` → `stripGridByProjection` → `pickLinePoints(..., minSeedWidth)`；`pickLinePoints` 新增可选参数 `minSeedWidth`（默认仍为 `max(36, 0.08×宽)`，第四条路径传 `max(14, round(0.05×宽))`），网格把折线切成短段时放宽种子门槛，缺口由原有颜色续接逻辑跨回。
- **共享切扇区函数**（新增 `slicePieFromEllipse(cx, cy, a, b, theta, darkMask, width, height, ringFracs, ringMin)`）：把原 `tryGrayscalePieFromBlob` 内联的环覆盖校验 + 径向长连续段打分 + 环形聚类切扇区抽为公共函数；`tryGrayscalePieFromBlob` 保留质心/二阶矩椭圆拟合与形状校验（`inside ≥ 0.9`、`fill ∈ [0.72, 1.3]`）后调用之（环半径三档 `[0.96, 1.04, 1.12]`、环门槛 0.35）。
- **线稿饼图检测**（`detectPieGrayscale` 新增第三路径 `detectPieOutline`）：无填充、纸面不匀的铅笔/线稿饼——局部墨迹掩膜半分辨率取点 → Hough 直线（180 角度 × rho 累加器，票数门槛 `max(20, round(0.07×短边/2))`，NMS 取前 36 条）→ 两两求交并按 8px 网格聚类求圆心（票数 ≥ 10）→ 径向扇形校验（过圆心线数 ≥ 8 且方向桶 ≥ 8，排除线图/网格的横竖伪圆心）→ 每 1° 沿射线找最远墨迹点 → 固定圆心圆锥曲线 `A·dx² + B·dx·dy + C·dy² = 1` 最小二乘（迭代 5 轮剔除相对误差 ≥ 5% 的外点）→ 尺度校验（`a ≥ max(70, 0.16×短边)`、`b ≥ 30`、`b/a ≥ 0.5`）→ `slicePieFromEllipse(..., [0.94, 0.97, 1.0, 1.03, 1.06], 0.5)`。
- **新增 2 条单测**（`packages/extract-geo/test/geo-shapes.test.ts`）：无填充线稿饼图（横向亮度渐变纸面 + 9 条径向分界线，切出 9 扇区）；手绘断线网格折线（局部墨迹掩膜 + 投影抹网格 + 放宽种子门槛后颜色续接还原 4 个拐点）。
- 文档同步：`docs/bench-chartarena.md`（重跑刷新，已知局限补残留 3 例）、`scripts/bench-chartarena.ts`（局限模板同步）、`README.md`、`README.en.md`、`PROJECT.md`、`docs/handbook.md`（v0.18：§1.2、§13.1、§17、§20、附录 D）、`docs/one-pager.md`、`docs/weekly/2026-12-28.md`。

### Verified

- **ChartArena 72 张复跑**（`pnpm bench:chartarena`）：管线成功产出 IR 98.6%（前 97.2%）、图型分类准确率 95.8%（前 93.1%）、核验 pass 14 / warn 33 / fail 24 / 无 1（前 14 / 33 / 23 / 2）、宽松数值召回 micro 15.0% / macro 19.1%（前 14.7% / 18.8%）、带金标数值的 pass 例 8/13 预测值全部命中、中位 1370 ms / P90 4319 ms；图型准确率 bar 22/24（91.7%）、line 23/24（95.8%）、pie 24/24（100.0%）。
  - 分类修正 2 例：`pie-随拍手绘-2b7ea3be` 由 line 改判 pie（线稿饼，11 扇区，圆心 590,897、半径 528）；`line-随拍手绘-1eac107b` 由未识别改判 line（23 点）。
- **不回归**：合成 300 例分类/结构/冲突召回/问答 100%、误报 0%、0 例未通过；降质 60 例与透视 30 例均 100%、0 例未通过、误报 0（`--no-write` 对照）。
- 门禁：`format:check`、`lint`、`typecheck`、`test`（24 文件 155 条）、`build` 通过。

### Known limitations

- 外部集残留 3 例：深蓝背景亮柱（`07158db1`）与紫边手绘斜线柱（`2181436b`）仍判 line（柱底渐变/基线不齐，柱簇无法成簇）；点阵/手绘网格双系列折线（`03f4256c`）投影抹网格后只剩碎段，仍未被识别；双系列折线目前通常只提取一条曲线（`1eac107b` 只取一条 23 点折线）。
- 外部集核验 `pass` 口径偏宽松与 S1 OCR 标签/数值召回问题未在本轮处理。

### 1.0.0 几何层第四轮：斜线填充手绘柱与花纹灰阶饼（2026-12-29，版本仍固定 `1.0.0`）

### Changed

- **密度闭包**（`packages/extract-geo/src/index.ts`）：新增 `densityClosed(mask, width, height, half, density)`——用积分图求局部窗口前景占比，占比 ≥ `density` 的像素置 1，把斜线/点阵/彩铅填充区域合回实心块（手绘柱、花纹填充饼图），替换原 `detectPieGrayscale` 内联实现。
- **手绘斜线填充柱**（`analyzePixels` 柱分支）：竖向 `pickBars`、横向 `pickHorizontalBars` 均失败后新增密度闭包回退——先对饱和度掩膜、再对深色掩膜做 `half=3, density=0.3` 闭包并重新 `pickBars`，命中后记 `closedBars` 并跳过 `detectStackedByColor`（闭包会把相邻段并成整块，颜色分层不可靠）。
- **花纹/点阵灰阶饼**（`detectPieGrayscale`）：签名新增像素 `data`；无饱和色时先按深色密度闭包 `[0.2, 0.14]` 找块，找不到再走第二路径——算亮度梯度 `|gx| + |gy| ≥ 12` 的边缘掩膜，`densityClosed(edge, width, height, 8, 0.45)` 纹理密度闭包，统一经 `tryBlobs` 做面积/贴边/椭圆拟合校验。
- **径向分界打分**（`tryGrayscalePieFromBlob`）：由「整条半径 `isDarkNear(±1)` 暗点占比」改为沿 0.28–0.94 半径 24 点逐像素（射线法向 ±1px）取「最长连续暗段（允许 1 格断档）/24」，`RAY_THR=0.65`、±2 格环形 max 滤波后环形聚类切扇区——花纹填充只留短段、扇区描边形成长段；圆周描边校验改为沿 0.96 / 1.04 / 1.12 三档半径任一命中即算（纹理闭包会把圆盘外缘收缩约半个窗口）。
- **新增 2 条单测**（`packages/extract-geo/test/geo-shapes.test.ts`）：斜线填充低填充率手绘柱（填充率 ~0.33）靠密度闭包合回实心柱；花纹填充灰阶饼（无饱和色、深色掩膜无实心块）经边缘纹理密度定位并按径向长段切扇区。
- 文档同步：`docs/bench-chartarena.md`（重跑刷新）、`README.md`、`README.en.md`、`PROJECT.md`、`docs/handbook.md`（v0.17：§1.2、§13.1、§17、§20、附录 D）、`docs/one-pager.md`、`docs/weekly/2026-12-28.md`。

### Verified

- **ChartArena 72 张复跑**（`pnpm bench:chartarena`）：管线成功产出 IR 97.2%（前 94.4%）、图型分类准确率 93.1%（前 87.5%）、核验 pass 14 / warn 33 / fail 23 / 无 2（前 13 / 34 / 21 / 4）、宽松数值召回 micro 14.7% / macro 18.8%（前 14.3% / 18.4%）、带金标数值的 pass 例 8/13 预测值全部命中、中位 1346 ms / P90 4254 ms；图型准确率 bar 22/24（91.7%）、line 22/24（91.7%）、pie 23/24（95.8%）。
  - 分类修正 4 例：`bar-随拍手绘-041ec995`、`bar-随拍手绘-0ead6c9c` 由 line 改判 bar（斜线填充手绘柱，后者核验 pass）；`pie-随拍印刷-2600b276`、`pie-随拍印刷-28206fed` 由未识别改判 pie（花纹/点阵灰阶饼，切出 7 / 4 个扇区，核验 fail 1/8、1/4 属 OCR 数值读出问题）。
- **不回归**：合成 300 例分类/结构/冲突召回/问答 100%、误报 0%、0 例未通过；降质 60 例与透视 30 例均 100%、0 例未通过、误报 0（`--no-write` 对照）。
- 门禁：`format:check`、`lint`、`typecheck`、`test`（24 文件 153 条）、`build` 通过。

### Known limitations

- 外部集残留 5 例：深蓝背景亮柱（`07158db1`，亮度掩膜柱底渐变不齐基线）、紫边低饱和手绘细条（`2181436b`）、整页皱灰纸铅笔饼（`2b7ea3be`）仍判 line；点阵/手绘网格折线 2 例（`03f4256c` / `1eac107b`）仍未识别。
- `041ec995` 管线核验 warn 0/6（S1 OCR 把标签读成乱码、值全空），属 OCR 召回问题非几何错误；外部集核验 `pass` 口径仍偏宽松。

### 1.0.0 几何层第三轮：横向条形图检出与融合（2026-12-29，版本仍固定 `1.0.0`）

### Changed

- **横向条形图几何**（`packages/extract-geo/src/index.ts`）：新增 `pickHorizontalBars`，只在竖向 `pickBars`（饱和度/深色两路）都失败后调用——条为宽扁实心块（宽 ≥ 2×厚、`cw ≥ 16`、`ch ≥ 3`、填充率 ≥0.72/0.55 两轮取成员更多者），按 `x0`/`x1` 共享基线（容差 8px）聚类，要求厚度 `max/min ≤ 2.4/2.2`、逐行不重叠、最长条 ≥ `max(40, 0.15×图宽)` 且中位条 ≥ `0.08×图宽`、长度 `max/min ≥ 1.2`（排除图例短线与文字碎片）；`GeoResult` 新增 `horizontal?: boolean`，经 `apps/web/src/pipeline.ts` 透传。
- **横向条形图融合**（`packages/ir/src/fuse.ts`）：新增 `fuseHorizontalBarChart`（`fuseBarChart` 遇 `geo.horizontal` 分派）——按条 `x0/x1` 覆盖最多的一列定基线，离基线近的一端为起点（双向负值条从右基线向左、正值向右）；数值刻度取条区下方一排数字，`calibrateY` 重构为通用 `calibrateAxis` 并新增 `calibrateX`（按行聚类、像素随数值递增、按图宽归一化）；负值条按左端像素、正值按右端像素读值并与条内/条端 ±48px 标签融合（一致 fused、2%–5% `label_soft`、>5% `label_mismatch`）；类目标签取条左侧纵向对齐的最近文字；IR 仍保持 `yAxis` = 数值轴（ticks pixel 沿 x 归一化）、`xAxis` = 类目轴（ticks = 各条，核验 `point_count` 通过）。
- **新增 4 条单测**：`packages/extract-geo/test/geo-shapes.test.ts` 2 条（同基线向右横向条、双向负值/正值共享基线）；`packages/ir/test/fuse.test.ts` 2 条（横向 x 轴标定 + 条端标签 fused/mismatch + 类目标签；负值条从右基线向左读出负值并融合）。
- 文档同步：`docs/bench-chartarena.md`（重跑刷新）、`README.md`、`README.en.md`、`PROJECT.md`、`docs/handbook.md`（v0.16：§1.2、§13.1、§17、§20、附录 D）、`docs/one-pager.md`、`docs/weekly/2026-12-28.md`。

### Verified

- **ChartArena 72 张复跑**（`pnpm bench:chartarena`）：管线成功产出 IR 94.4%（前 93.1%）、图型分类准确率 87.5%（前 83.3%）、核验 pass 13 / warn 34 / fail 21 / 无 4（前 12 / 35 / 20 / 5）、宽松数值召回 micro 14.3% / macro 18.4%（前 13.3% / 16.3%）、带金标数值的 pass 例 8/13 预测值全部命中、中位 1441 ms / P90 4128 ms；图型准确率 bar 20/24（83.3%）、line 22/24（91.7%）、pie 21/24（87.5%）。
  - 横向条：`bar-扫描印刷-20d51c4a`（黑底双向负值条）核验 pass、6/6 数值命中；`bar-随拍印刷-13c33cb5`（双系列横条）检出 7 条、分类正确，但 OCR 把标签 13 读成 43、11 读成 44 且低饱和条右端被截断，核验如实报 `value_mismatch` fail（4/8 命中）；`bar-随拍手绘-273164b9` 由误判 line 改判 bar（5 条、无刻度标定 warn）。
- **不回归**：合成 300 例分类/结构/冲突召回/问答 100%、误报 0%、0 例未通过；降质 60 例与透视 30 例均 100%、0 例未通过、误报 0（`--no-write` 对照）。
- 门禁：`format:check`、`lint`、`typecheck`、`test`（24 文件 151 条）、`build` 通过。

### Known limitations

- 横向条图暂只读单系列（双系列按条逐个读出，不分组命名）；堆叠横条未识别；`13c33cb5` 低饱和条右端被截断时读数偏小，核验会如实报冲突。
- 前轮遗留仍在：深蓝背景印刷柱（`07158db1`）与带装饰花边/满页彩铅手绘柱（`0ead6c9c` / `2181436b` / `041ec995`）仍判 line；灰阶饼 2 例仍无结果（`2600b276` 径向分界峰值不足、`28206fed` 与页面背景粘连），整页铅笔手绘饼（`2b7ea3be`）仍判 line；2 例手绘折线（`03f4256c` / `1eac107b`）仍无结果；外部集核验 `pass` 仍偏宽松。

### 1.0.0 几何层第二轮：彩铅/灰阶饼图与深色网格折线（2026-12-29，版本仍固定 `1.0.0`）

### Changed

- **几何层五处通用改动**（`packages/extract-geo/src/index.ts`）：
  - **彩铅/淡彩饼图采样**（`tryPieFromSeed`）：改为两段式——先走高饱和路径（0.78/0.68/0.86 上首个 `chroma ≥ 40` 的点，印刷/合成图沿用原口径与阈值 90）；高饱和覆盖不足 80% 时改在 5 个半径取 `chroma ≥ 12` 的颜色**中值**，再沿角度 ±2 格中值滤波、参考色随扇区渐变缓慢更新（阈值 55）。
  - **饼图候选校验**：整圈采样需 ≥80% 有彩色，且 0.3–0.75R 四半径同色（容差 150）的角度 ≥75%——柱簇拼出的方盒、空心边框/海报花边不再被误判为饼图；`detectPie` 的 `pieces` 过滤排除贴画面边缘的细长色条（书页边/装饰边）。
  - **灰阶/斜线填充饼图**（新增 `detectPieGrayscale` / `tryGrayscalePieFromBlob`）：饱和色占比 <8% 时启用——亮度积分图算局部深色密度（`half=8`，密度 0.2 / 0.14）→ 密度块连通域（面积 ≥ `max(1500, 1% 总像素)`，跳过贴 ≥2 条画面边界的块）→ 质心 + 二阶矩拟合椭圆（半轴 `2√λ`）→ 校验半轴/长宽比/椭圆内占比 ≥0.9/填充率 0.72–1.3/圆周 180 点命中 ≥0.35 → 沿参数角 16 条射线找整条半径皆深的分界线（`RAY_THR=0.7`），扫角 ≥6° 切扇区、覆盖 ≥300°。
  - **深色网格 + 同色折线**（新增 `stripGridLines`）：深色掩膜找折线失败后的第三层兜底，抹除连续长度 ≥ `max(40, 0.3×宽/高)` 的横/竖线段，缺口由 `pickLinePoints` 的颜色外推续接。
  - **手绘细柱**（`pickBars`）：实心轮（填充率 ≥0.72）找不到柱簇时增加放宽轮（填充率 ≥0.55，额外要求同簇柱宽一致 `max/min ≤1.6` 且互不重叠）。
- **新增 3 条几何回归单测**（`packages/extract-geo/test/geo-shapes.test.ts`）：深色网格与同色折线粘连时仍还原折线、无饱和色灰阶饼图按深色密度检出、彩铅低饱和扇区（`chroma < 40`）仍按颜色中值切出 3 个扇区。
- 文档同步：`docs/bench-chartarena.md`（重跑刷新）、`README.md`、`README.en.md`、`PROJECT.md`、`docs/handbook.md`（v0.15：§1.2、§13.1、§17、§20、附录 D）、`docs/one-pager.md`、`docs/weekly/2026-12-28.md`。

### Verified

- **ChartArena 72 张复跑**（`pnpm bench:chartarena`）：管线成功产出 IR 93.1%（前 73.6%）、图型分类准确率 83.3%（前 58.3%）、核验 pass 12 / warn 35 / fail 20 / 无 5（前 12 / 27 / 14 / 19）、宽松数值召回 micro 13.3% / macro 16.3%（前 11.9% / 14.3%）、带金标数值的 pass 例 7/12 预测值全部命中、中位 1276 ms / P90 4099 ms；图型准确率 bar 17/24（70.8%）、line 22/24（91.7%）、pie 21/24（87.5%）。
- **不回归**：合成 300 例分类/结构/冲突召回/问答 100%、误报 0%、0 例未通过；降质 60 例与透视 30 例均 100%、0 例未通过（`--no-write` 对照）。
- 门禁：`format:check`、`lint`、`typecheck`、`test`（24 文件 147 条）、`build` 通过。

### Known limitations

- 横置条形图（水平柱，`bar-扫描印刷-20d51c4a` / `bar-随拍印刷-13c33cb5`）仍未支持；深蓝背景印刷柱（`07158db1`）与带装饰花边的手绘柱（`0ead6c9c` / `273164b9` / `2181436b`）仍判 line；含柱+饼同页海报（`041ec995`）金标 bar 仍判 line。
- 灰阶饼图 8 例中 6 例正确、2 例仍无结果（`2600b276` 径向分界峰值不足、`28206fed` 与页面背景粘连），整页铅笔手绘饼（`2b7ea3be`）仍判 line；2 例手绘折线（`03f4256c` / `1eac107b`）仍无结果；外部集核验 `pass` 仍偏宽松。

### 1.0.0 外部真实照片几何层修正（2026-12-29，版本仍固定 `1.0.0`）

### Changed

- **几何层三处通用改动**（`packages/extract-geo/src/index.ts`）：
  - `pickBars` 增加簇级高度校验 `isBarCluster`：簇内最高块需 ≥ `max(24, 0.12×图高)` 且中位高 ≥ `max(18, 0.08×图高)`，不再把折线圆点/方块标记、图例色块这类同底线的小实心块簇当作柱（ChartArena 中 4 例 line 被误判 bar 均修复）。
  - 深色掩膜自适应：统计亮度直方图与 `darkCount`，当 `darkCount > 0.35×总像素`（昏暗/灰底照片）时用 Otsu 阈值（上限 170，前景判定 `lum <= 阈值`）重建 `darkMask`，正常白底图阈值保持 170 不变，避免整图塌陷成单个连通域。
  - `detectPie` 拆出 `tryPieFromSeed`，按面积从大到小最多试 6 个种子，取第一个通过圆度/整圈覆盖校验的候选；最大饱和连通域是整条彩色标题横幅时仍能选中真饼（`pie-扫描印刷-077942e4` 由误判 line 恢复为 pie、14 个扇区）。
- **新增 3 条几何回归单测**（`packages/extract-geo/test/geo-shapes.test.ts`）：图例色块/小方块标记不当作柱、顶部整条彩色标题横幅不影响饼图检出、昏暗灰底用 Otsu 分离深色柱。
- 文档同步：`docs/bench-chartarena.md`（重跑刷新）、`README.md`、`README.en.md`、`PROJECT.md`、`docs/handbook.md`（v0.14：§1.2、§13.1、§17、§20、附录 D）、`docs/one-pager.md`、`docs/weekly/2026-12-28.md`。

### Verified

- **ChartArena 72 张复跑**（`pnpm bench:chartarena`）：管线成功产出 IR 73.6%（前 75.0%）、图型分类准确率 58.3%（前 54.2%）、核验 pass 12 / warn 27 / fail 14 / 无 19（前 9 / 32 / 13 / 18）、宽松数值召回 micro 11.9% / macro 14.3%（前 9.6% / 13.3%）、带金标数值的 pass 例 7/12 预测值全部命中（前 5/9）、中位 1276 ms / P90 3947 ms；混淆矩阵 line 15/24（前 10）、pie 12/24（前 11）、bar 15/24（前 18：3 例手绘细柱由「碰巧判 bar」变为 line，其余 4 例 line→bar 误判修复，净增 +3 例分类正确）。
- **不回归**：合成 300 例分类/结构/冲突召回/问答 100%、误报 0%、0 例未通过；降质 60 例与透视 30 例均 100%、0 例未通过（`--no-write` 对照）。
- 门禁：`format:check`、`lint`、`typecheck`、`test`（24 文件 147 条）、`build` 通过。

### Known limitations

- 灰阶/铅笔手绘饼图（`satMask` 为空）与黑网格+黑细线折线仍多为未识别或误判（饼图检测目前只看饱和掩膜）；横置条形图（水平柱）尚未支持；外部集核验 `pass` 仍偏宽松。

### 1.0.0 `<chart-reader>` Web Component 嵌入（2026-12-29，版本仍固定 `1.0.0`）

### Added

- **`<chart-reader>` Web Component**（`examples/chart-reader.js`，无依赖 ES module，导入即 `customElements.define("chart-reader", …)`）：离线单文件包的可嵌入形态。Shadow DOM 内只有一个 iframe（`allow="microphone"`、`referrerpolicy="no-referrer"`）；属性 `src`（默认 `./chartear.html`）、`height`（px，默认 640，同步宿主内联高度）、`title`（iframe 可访问名称，默认「听图 ChartEar 图表阅读器」），变化时同步；事件 `chartear-ready`（iframe 加载完成）、`chartear-result` / `chartear-error`（从 iframe 内 `postMessage` 的 `chartear:*` 消息过滤 `event.source === iframe.contentWindow` 后转发，`bubbles` + `composed`）。
- **示例页**（`examples/chart-reader.html`）：`<script type="module" src="./chart-reader.js"></script>` + `<chart-reader src="./chartear.html" height="600" title="听图 ChartEar 图表阅读器"></chart-reader>`，并把 `chartear-result` 打印到页面 `<pre>`。
- **嵌入结果回传**（`apps/web/src/app.tsx`）：新增 `notifyEmbed`——仅 `window.parent !== window` 时 `postMessage`；分析完成后发 `{ type: "chartear:result", chartType, pointCount, summary, verification: { status, overallConfidence, conflictCount } }`，失败发 `{ type: "chartear:error", message }`；独立打开不发消息、不改变原行为。
- **嵌入冒烟扩为双形态**（`scripts/check-embed.ts`，`pnpm check:embed`）：原有 `examples/blank-embed.html` 一行 iframe 断言保留；另开页加载 `examples/chart-reader.html`，断言 Shadow DOM 存在、iframe `title` 正确、宿主 computed 高度 600px、点示例柱状图后收到 `chartear-result` 且 `chartType=bar` / `pointCount=5` / `summary` 含「柱状图」「共 5 根」/ `verification.status=pass` / `overallConfidence=0.95` / `conflictCount=0`、页面异常 0、非预期外网请求 0。
- 文档同步：`docs/npm-kernel.md`（新增 `<chart-reader>` 一节）、`README.md`、`README.en.md`、`PROJECT.md`、`docs/handbook.md`（v0.13：§1.2、§4.2 第 8 条、§17、§20.4、§21、§24.2、附录 D）、`docs/one-pager.md`、`docs/weekly/2026-12-28.md`、`scripts/README.md`。

### Verified

- `pnpm check:embed`：一行 iframe 通过；`<chart-reader>` 通过——Shadow DOM iframe（标题「听图 ChartEar 图表阅读器」、宿主高 600px），`chartear-result` 回传 `bar` · 5 点 · 核验 pass / 置信度 0.95 / 冲突 0；两种形态合计页面异常 0、非预期外网请求 0（可选 Tier 1 请求 1 次被拦截并静默回退）。
- 构建体积（新增回传桥后）：PWA 首屏 JS 241.67 kB（gzip 82.97 kB）、CSS 6.92 kB（gzip 1.98 kB）、预缓存 8 项 243.68 KiB；单文件 `chartear.html` 249.15 kB（gzip 85.33 kB）；离线包 11 个文件 10.34 MB（zip 10.34 MB）。
- 门禁：`format:check`、`lint`、`typecheck`、`test`（24 文件 141 条）、`build`、`package:offline`、`check:embed` 通过。

### Known limitations

- 组件当前是「包装离线包的 Web Component」（Shadow DOM iframe + 属性 + 事件），不是把内核重写成组件内直接调用；宿主可用 CSS 覆盖边框/圆角，高度由 `height` 属性写为内联样式。
- 事件为 `postMessage` 的异步回传，payload 只含摘要与核验摘要（不含逐点值或 Chart-IR）；需要完整 IR 仍用页面内导出或内核包。
- 未发布到公共 npm registry（需 npm 账号凭据）；未做 Safari/Firefox 真浏览器嵌入测试（仅无头 Chromium）。

### 1.0.0 Tier 1 真实 WebGPU 复测（2026-12-29，版本仍固定 `1.0.0`）

### Added

- **Tier 1 真实 WebGPU 探针**（`scripts/probe-vlm.ts`，`pnpm probe:vlm`）：开发机探针（非 CI）。拉起 `apps/web` 的 Vite dev（`cwd: apps/web`，否则 `/samples/bar.svg` 404），以持久化 profile（默认 `.cache/vlm-profile`，已 gitignore；`--profile` 可换）启动有头系统 Chrome（默认 `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`），打开页面经 `/@fs/<repo>/packages/extract-vlm/src/index.ts` 导入真实 `loadWebGpuVlm()`，对示例柱状图（金标 2020=20 / 2021=26 / 2022=32 / 2023=45 / 2024=38）跑一次 `backend.run(bitmap, VLM_PROMPT)`；支持 `--out` / `--no-write` / `--headless` / `--profile` / `--port`；写 `docs/bench-tier1.md`。页面上下文内加 `window.__name = (fn) => fn` 垫片，规避 tsx/esbuild `keepNames` 往函数体注入 `__name` 导致的 `ReferenceError`。
- 根 `package.json` 新增 `probe:vlm`；文档同步：`README.md`、`README.en.md`、`PROJECT.md`、`docs/handbook.md`（v0.12：§1.2、§13.3、§20.4、附录 D）、`docs/one-pager.md`、`docs/weekly/2026-12-28.md`、`scripts/README.md`。

### Verified

- **有头 Chrome 159 + Apple Metal-3（`apple/metal-3`）**：缓存 profile 加载 14.2–15.1 s、单次推理 7.3–12.9 s（早期探针 5.0 s / 12.9 s）；**全新 profile 冷启动**（`/tmp/ce-vlm-cold`）加载成功 18979 ms（含权重下载，未再遇此前 429/CORS）。
- **示例柱状图输出**：readings `2020=20、2021=26、2022=32、2023=38`（漏 2024；2023 错序：index 3 给 38，金标 2023=45）；`title` `2020-2024 (12)`、`axisSemantics` `{"x":"12","y":"12"}`（语义乱码）；数值命中金标 4/5、按序一致 3/5。
- `--headless` 下 WebGPU 适配器退化为 `google/swiftshader`（软件），不可与硬件口径混比。

### Known limitations

- 仅单张示例图单次推理，未做多样本定量对照与 Tier 0 vs Tier 1 消融量化；`docs/bench-compare.md` 与版本归档仍标「Tier 0 vs Tier 1 未量化」。
- 输出仍漏读/错序/标题与轴语义乱码，不足以接入自检；VLM 只作补缺参考（`vlm_only`、置信度 ≤0.6）、不覆盖几何/OCR、不参与主流程。
- `hf-mirror.com` 307 重定向当前只带 `Access-Control-Allow-Origin: https://huggingface.co`（策略可能变化，可用 `VITE_VLM_HOST` 覆盖）；`huggingface.co` 直连 502。
- 探针依赖桌面系统 Chrome 与硬件 WebGPU，不进 CI。

### 1.0.0 虚拟读屏器冒烟（2026-12-29，版本仍固定 `1.0.0`）

### Added

- **虚拟读屏器冒烟**（`scripts/screen-reader-smoke.ts`，`pnpm check:screenreader`）：`@guidepup/virtual-screen-reader` 0.36.0（MIT，新增根 devDependency，仅用其自包含浏览器包 `index.browser.js`，不进产品包；该包声明 `engines node >= 24`，仓库 Node 22 下 pnpm 仅提示引擎不匹配，节点侧不导入它，实测可跑）。本地静态托管离线包 `apps/web/dist-offline/`（前置 `pnpm package:offline`），无头 Chromium 注入 `/__vsr.browser.js` 后从 `document.body` 起 `next()` 到 `end of document`，记录朗读短语并断言：概览摘要被读到、三张示例按钮可访问名称被朗读、模式页签为 tab 角色、无未命名按钮、切到读屏接管并点「重听概览」后状态区播报文本可被读到、页面异常 0；`--verbose` 打印全部短语。**口径：虚拟读屏器是按无障碍树模拟朗读顺序的无硬件实现，不等于人工 VoiceOver / TalkBack 走查（人工清单仍待填）。**
- `.github/workflows/ci.yml` 在 `check:embed` 后新增 `pnpm check:screenreader`；`THIRD-PARTY.md`、`scripts/README.md`、`docs/a11y-walkthrough.md` 顶部说明同步。

### Verified

- `pnpm check:screenreader`：概览态朗读 136 个短语并读到 `end of document`；概览摘要、`示例柱状图` / `示例折线图` / `示例饼图` 可访问名称、模式页签 `tab, 概览, selected` 等 4 个 tab 均被朗读；未命名按钮 0；读屏接管状态区文本「《2020-2024年营收(亿》是一张柱状图，共 5 根柱…」可被虚拟读屏器读到；页面异常 0。

### 1.0.0 外部真实照片子集评测（ChartArena，2026-12-29，版本仍固定 `1.0.0`）

### Added

- **ChartArena 子集评测脚本**（`scripts/bench-chartarena.ts`，新文件；`pnpm bench:chartarena`）：外部数据集 ModelScope `pspdada/ChartArena`（仓库内 LICENSE 为 Apache-2.0，页面标注「仅供学术研究使用」），**图片与标注不复制进仓库**，首次运行按需下载到 `.cache/chartarena`（已 gitignore），只在本地跑、不进 CI；默认取中文柱/折线/饼 × 扫描印刷/随拍印刷/随拍手绘三类场景每格 8 张（按 `img_path` 排序确定性取前 N），共 72 张；支持 `--dir`、`--per-cell`、`--lang`、`--limit`、`--out`、`--no-write`、`--verbose`、`--concurrency`、`--port`。统计管线成功产出 IR 率、图型分类准确率、核验状态分布、±5% 宽松数值召回（micro/macro）、pass 例中预测值全部命中金标的比例、单例中位/P90 耗时、混淆矩阵、图型/场景细分与最多 8 条典型未过案例，写 `docs/bench-chartarena.md`（只含聚合指标与哈希前缀）。
- **评测夹具栅格入口**（`apps/web/src/bench-harness.ts`）：新增 `window.__benchRunRaster(dataUrl, question)` 与 `runRasterCase`（`Image` 解码 → 超 1600 px 长边等比缩小 → 白底 Canvas → `createImageBitmap` → `analyzeChart({ assetBase: "/ocr" })`），返回与 `runCase` 同形结果，供真实栅格照片走同一条管线（透视校正 → 几何 + Tesseract OCR → 融合 → 核验）。
- **抽数与匹配纯函数 + 单测**（`scripts/lib/chartarena.ts`、`scripts/lib/chartarena.test.ts`，5 条）：`parseGoldNumbers` 统一两种 anno 表格排布（去掉前导空序号列后跳过首列类别/系列名，其余单元中纯数值计入，处理货币/千分位/负号/百分号）；`matchRecall` 一对一贪心匹配，容差 `±max(5%, 0.02)`。
- 根 `package.json` 新增 `bench:chartarena`；`.gitignore` 新增 `.cache/`；`scripts/README.md` 补脚本说明。

### Verified

- **外部真实照片子集**（`pnpm bench:chartarena`，ChartArena 中文 72 张）：管线成功产出 IR 75.0%、图型分类准确率 54.2%、核验 pass 9 / warn 32 / fail 13 / 无 18、宽松数值召回 micro 9.6% / macro 13.3%、带金标数值的 pass 例中 5/9 预测值全部命中（另有 1 例连图型都分错）、单例中位 1288 ms / P90 4016 ms；按图型 bar 分类 75.0% / 召回 20.3%，line 41.7% / 4.9%，pie 45.8% / 10.8%；按场景 扫描印刷 79.2% / 12.0%，随拍印刷 33.3% / 9.5%，随拍手绘 50.0% / 3.2%。
- **单元测试**：24 个文件 141 条通过（新增 ChartArena 抽数/匹配 5 条）。

### Known limitations

- 外部真实照片分布远难于自建合成/降质/透视集：图型分类 54.2%、宽松数值召回 9.6%，且核验 `pass` 只表示未触发自检冲突，9 个带金标数值的 pass 例中仅 5 个预测值全部命中，外部口径与合成集 300/300 不可等同。
- 子集为确定性取排序靠前而非随机抽样，只测中文与柱/折线/饼三类，未测英文子集，未启用 Tier 1 VLM；数值召回为宽松启发式（只报召回不报精确率/结构匹配）；结果未人工逐图核验，且 ChartArena 的扫描/随拍照片与真实手机翻拍仍非同一分布。

### 1.0.0 透视校正（2026-12-29，版本仍固定 `1.0.0`）

### Added

- **浏览器内透视校正**（`apps/web/src/perspective.ts`，新文件，约 600 行，纯 Canvas 2D、无新依赖）：
  - `inkPoints`：中性深色墨迹掩码（`chroma < 60 && lum < p95(lum) − 8`），排除彩色柱/饼与浅色网格，只留坐标轴、刻度、文字与深色线条。
  - `detectLines`：霍夫变换（θ 0–180° step 0.5°、ρ 1 px、3×3 局部极大、阈值 ≥ 55，确定性 LCG 部分洗牌子采样 ≤ 14000 点）取前 40 候选，再对每条线做 3 轮 PCA 精修（band 2.5→2.12→1.8 px），输出方向、法线、支撑点数、跨度、覆盖率、填充率与端点；过滤短于 0.22×长边（排除标题文字伪线）、按水平/竖直族阈值筛选并去重。
  - `estimateHomography`：以最长水平线为锚，取水平族（|Δθ| ≤ 20°、跨度 0.62–1.35×锚、右端 x 差 ≤ 0.08W、去重后 ≤ 8 条且 ≥ 4 条）；水平消失点 `vh` 用 Σ l̂l̂ᵀ 最小特征向量（Jacobi 3×3），竖轴取锚左端附近跨度最大者；沿竖轴 1D 投影拟合 `s_k = (q0 + k q1)/(1 + k p1)`（最小二乘 + 最大残差 ≤ 2.5 px）取最长连续子序列，解出单应列 `c1`（右端点中位 α）、`c2`、`c3`，端点校验误差 ≤ 12 px×（长边/720）；非仿射强度 `max(|topW/botW−1|, |leftH/rightH−1|) ≥ 0.012` 才触发。
  - `rectifyPerspective`：按输出映射 `K = Hom·Maff⁻¹`（目标绘图区 x 0.135W–0.955W、y 0.19H–0.83H）反向重采样，输出上限 1920 px 边，源采样在 ≤ 720 px 估计图上做双线性插值，越界填白；已方正图与纯旋转返回 `null` 走原 ±6° 剪切纠偏。
- **饼图斜拍椭圆参数角采样**（`packages/extract-geo/src/index.ts` `detectPie`）：盒内彩色像素二阶矩 `C` 求对称正定平方根得形状矩阵 `A = 2·C^½`，沿 `(sinθ, −cosθ)` 经 `A` 映射采样（对斜拍压扁的椭圆按参数角而非极角扫描）；门限 `hi ≤ 0.75×长边 && lo ≥ 0.26×长边 && 0.55 ≤ lo/hi < 0.985`，近圆退回正圆采样（避免反光/噪声下矩估计误启用打碎扇区）。
- **饼图首块跨 0° 图例对齐修复**（`packages/ir/src/fuse.ts`）：`sliceAtAngle` 改为模 360 相对偏移；`fusePieChart` 在按起始角排序后把起始边界离 0°（正上方）最近的块旋转到队首，修复首块跨 0° 时图例按序号整体错位一档；`detectPie` 的 `startAngle` 仍归一到 [0, 360)。
- **透视校正单测**（`apps/web/src/perspective.test.ts`，3 条）：墨迹掩码（白底中性深色计入、蓝色柱不计入）；干净合成网格图检出 ≥5 条水平线 + ≥1 条竖轴且 `estimateHomography` 返回 `null`；梯形透视（gx=0, gy=0.015）估计成功（m=6、残差 <1e-3、强度 >0.05），`project(u,v,gx,gy)` 多点重投影误差 < 2 px。

### Changed

- `apps/web/src/pipeline.ts` `analyzeChart`：先 `rectifyPerspective(bitmap)`（仅明显透视时返回新位图），再 `deskewBitmap(base)`，`finally` 中关闭新建位图。
- `scripts/bench-real.ts` 透视集 `knownIssues` 改写为现状（已实现校正算法、残留局限：无网格饼图不估单应、强透视+缺线/反光可能回退、未做镜头畸变与卷曲）。
- `docs/bench-perspective.md` 与 `packages/bench/datasets/perspective-30/cases.json` 由 `pnpm bench:perspective` 重新生成。
- 文档同步：`README.md`、`README.en.md`、`PROJECT.md`、`docs/handbook.md`、`docs/one-pager.md`、`docs/weekly/*`、`docs/bench/v1.0.0.md`（归档）。

### Verified

- **30 例合成透视压力集**（`pnpm bench:perspective`）：分类 100.0%、结构 100.0%、数值误差中位 0.0% / P90 1.8%、误报 0.0%、问答 100.0%；中位 766 ms / P90 1162 ms；**0 例未通过**（此前 20/30 未通过）。
- **60 例降质集**（`pnpm bench:degraded`）：0 例未通过，不回归（反光样本 `pie-009@glare` 因 `lo/hi < 0.985` 门限退回正圆采样恢复）。
- **300 例合成集**（`pnpm bench:real`）：0 例未通过，不回归。
- **单元测试**：23 个文件 136 条通过（新增 3 条透视单测；此后外部评测脚本单测 +5，当前 24 个文件 141 条）。

### Known limitations

- 仍为合成单应变形（keystone 上边收窄约 84%、oblique 单侧斜拍），不是真实手机照片；无坐标轴网格的饼图不估计单应（靠椭圆参数角近似）；强透视叠加缺线/强反光可能估计失败回退；未做镜头畸变与卷曲校正。

## [1.0.0] - 2026-12-28

收尾版本：**Tier 1 提示词与输出解析加固 + 读屏接管常驻状态区与自动化无障碍检查 + 合成透视压力集基线 + 评测归档 `docs/bench/v1.0.0.md`**。版本号固定为 `1.0.0`，此后不再递增版本号；300 例合成集与 60 例降质集保持 0 例未通过，新增 30 例合成透视压力集基线如实记录 20/30 未通过（透视校正未实现）。

### Added

- **Tier 1 提示词与解析器重写**（`packages/extract-vlm/src/index.ts`）：
  - `VLM_PROMPT` 改为 SmolVLM 友好的单行 JSON 示例（「one JSON object only. No markdown, no explanation」，字段顺序 `chartType` → `title` → `axisSemantics` → `readings`，`readings` 左到右、可省 `index`，置信度 0.1–0.6）；提示词内的示例本身可被 `parseVlmOutput` 解析回（单测防漂移）。
  - `parseVlmOutput` 容错分层：`foldFullWidth` 折全角 ASCII/空格/中文引号；`nonEmptyString` 去空白并把 `n/a / none / null / nil / unknown / - / —` 视为缺失；`parseValueNumber` 接受数字、数字字符串、千分位/空格、货币符号 `¥￥$€£`、`%`、全角数字与科学计数法；`parseConfidence` 缺失/非法取 0.5 并 clamp 到 [0, 0.6]；`normalizeReading` 支持纯数字/字符串数组、别名键 `value|val|number`、`index|idx|i`、`confidence|conf|certainty`、`label|name|x`，省 `index` 按出现顺序补位，显式非法 `index`（负数/非整数）丢弃；`normalizeVlmResult` 支持 `chartType|chart_type|type`（去尾部 chart/graph 后缀并小写）、`title|chartTitle|chart_title`、`axisSemantics|axis_semantics|axis`、`readings|values|data|points`，显式 index 去重并与位置读数合并排序。
  - `parseVlmOutput` 预处理：去 ``` 代码块与 `<|...|>` 特殊 token、全角折叠；外层 `{...}` 从最长切片起逐步收缩、失败换下一个 `{`（应对正文夹带多余花括号）；`tryParseObject` 依次试原文、`repairJsonText`（尾逗号/无引号键/成对单引号/Python `True/False/None`）、`closeTruncatedJson`（括号栈与字符串转义状态补未闭合引号与括号并去尾逗号）及两者组合；无花括号但含结果字段名时补 `{}` 再试；`looksLikeResult` 要求含结果键才接受；全失败返回 `{readings: []}` 不猜散文。
  - 新增 `packages/extract-vlm/test/parse.test.ts` 11 条测试；包内 3 文件 21 条通过（既有 smoke/vlm-backend 断言保持）。
- **读屏接管常驻状态区**（`apps/web/src/app.tsx`）：新增 `liveText` 状态，`speak()` 在读屏接管模式（`voiceChannel !== "system-tts"`）写入常驻 `visually-hidden` 状态区且不调用系统 TTS，系统 TTS 模式清空；`announce()` 与取消分析同步写入；状态区位于 `<main>` 顶部（`header` 之前）为 `<p class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">`。`ExplorePanel` 的 `.transcript` 与 `AskPanel` 的 `.answer` 去掉重复的 `role="status" aria-live="polite"`，避免读屏双读。
- **E2E 自动化无障碍与窄屏仿真**（`scripts/e2e.ts`，无头 Chromium）：`collectUnnamedControls` 扫描 `button, [role=tab], [role=button], input:not([type=hidden]), select, textarea, a[href], canvas[tabindex]`（跳过 `[hidden]` 与 `.visually-hidden` 子树），按 aria-label → aria-labelledby → labels → placeholder → 文本兜底，空名即失败；模式页签 ArrowRight 切到 `mode-explore` 且 `aria-selected=true`、焦点跟随；探索画布聚焦后 ArrowRight 使 `.transcript` 变化、空格使 `.meta-line` 含「已钉住」；`#setting-voice=screen-reader` 后点「重听概览」，`main > p.visually-hidden[role='status']` 文本非空且匹配 `/饼图|折线图|柱状图|共\s*\d+/`；另开 `390×844` 视口（`deviceScaleFactor:2, isMobile:true, hasTouch:true, locale:zh-CN`）窄屏仿真（**非真机**）：示例柱状图可识别、`scrollWidth - innerWidth <= 2`、可见 `button.action` 最小高度 ≥ 44px、无页面异常。
- **读屏人工走查清单**（`docs/a11y-walkthrough.md`）：自动化已覆盖项、走查前置（iPhone VoiceOver / Android TalkBack / 桌面）、13 屏「能进入 / 能操作 / 能退出 / 播报不乱序」表、手势与键盘等价清单、人工走查记录表（待填）；顶部明示「当前状态：未人工走查（2026-12-28，v1.0.0 时点）」。
- **合成透视压力集**（透视/翻拍开发项）：
  - `packages/bench/src/degraded.ts` 新增 `PERSPECTIVE_DEGRADATIONS = ["keystone", "oblique"]`、`PERSPECTIVE_COUNT = 30`、`generatePerspectiveTasks()`（每类图 10 张、每类透视各 5 张，只用无注入故障的干净图，id 形如 `bar-002@keystone`）；`packages/bench/test/bench.test.ts` 新增 1 条断言（30 张、每类 10、两种透视各 15 且每类各 5、id 唯一、确定性）。
  - `apps/web/src/bench-harness.ts` 新增单应求解 `solveHomography`（高斯-约当消元）+ 网格三角形仿射裁剪 `warpToQuad`（12×10 网格、目标三角形外扩 0.4px 避免拼接细缝）；`applyDegradation` 新增 `keystone`（俯拍梯形：上边收窄到约 84%）与 `oblique`（单侧斜拍：左边缘略短并内收，右边缘略长，带轻微倾斜）。
  - `scripts/bench-real.ts` 新增 `--suite perspective`（`pnpm bench:perspective`），写 `docs/bench-perspective.md` 与 `packages/bench/datasets/perspective-30/cases.json`；`pnpm bench:all` 改为 `bench:real && bench:degraded && bench:perspective && bench:compare --archive`；`scripts/bench-compare.ts` 归档在存在透视报告时合为四部分（第四部分为对照实验），归档 `docs/bench/v1.0.0.md`。
- `.github/workflows/ci.yml` 增加 `pnpm bench:perspective --limit 3 --no-write` 与 `pnpm bench --dataset packages/bench/datasets/perspective-30 --no-write` 离线复算。

### Changed

- 版本号固定为 `1.0.0`（根、`apps/web` 与 8 个包，共 10 个 `package.json`）；不再递增版本号（此前的 `1.0.0-alpha.7` 归档保留在 `docs/bench/v1.0.0-alpha.7.md`）。`docs/bench/` 新增 `v1.0.0.md`。
- 文档同步到 `1.0.0` 现状：`README.md`、`README.en.md`、`PROJECT.md`、`docs/handbook.md`、`docs/weekly/2026-12-28.md`、`scripts/README.md`、`docs/a11y-walkthrough.md`；未人工验证的项（读屏人工走查、真实手机翻拍、三设备真机）一律如实写「未完成」。
- 构建体积（1.0.0 实测）：PWA 首屏 JS 231.06 kB（gzip 78.55 kB）、CSS 6.92 kB（gzip 1.98 kB）、预缓存 8 项 233.32 KiB；单文件 `chartear.html` 238.54 kB（gzip 80.89 kB）；完整离线包 11 文件 10.33 MB（zip 10.33 MB）。
- 测试 22 文件 133 条通过（新增 `parse.test.ts` 11 条、`bench.test.ts` 透视为 1 条；后续新增合计使总数从 121 → 133）。

### Verified

- **300 例合成集**（`pnpm bench:real`）：分类 100.0%、结构 100.0%、数值误差中位 0.0% / P90 0.0%、冲突召回 100.0%、误报 0.0%、问答 100.0%；单例中位 440 ms / P90 615 ms；0 例未通过。
- **60 例降质集**（`pnpm bench:degraded`）：分类 100.0%、结构 100.0%、数值误差中位 0.0% / P90 0.0%、误报 0.0%、问答 100.0%；单例中位 803 ms / P90 1838 ms（同轮机器负载偏高；alpha.7 归档 648 / 1285 ms）；0 例未通过。
- **30 例合成透视压力集**（`pnpm bench:perspective`，基线）：分类 100.0%、结构 96.7%、数值误差中位 3.9% / P90 100.0%、误报 50.0%、问答 96.7%；中位 722 ms / P90 1660 ms；20 例未通过（数值偏差 20、正常图误报 15、结构不一致 1、问答不一致 1）。现有纠偏仅 ±6° 小角度倾斜，**不做透视校正**；本集为合成单应变形，不等同真实手机翻拍。
- **对照实验**（`pnpm bench:compare`）：有核验层 0 例未通过 vs 无核验层 64 例（合成 61 + 降质 3）；注入故障召回/可解释率 100% vs 0%；干净图误报 0.0%。
- **E2E**（`pnpm e2e` / `pnpm e2e:offline`）：三张示例图、规则问答、核验；交互控件均有可访问名称；模式页签方向键切换且焦点跟随；探索画布方向键选中播报、空格钉住；读屏接管常驻状态区可读到播报；390×844 窄屏仿真无横向溢出、主按钮最小高度 44px；非预期外网请求 0、页面异常 0。
- **Tier 1 真实 WebGPU 复测**：本轮**未完成**——`hf-mirror.com` 对模型配置请求返回限流 429 / CORS 拦截（`huggingface.co` 直连超时），未能取得新原始输出；提示词与解析器改进以单测锁定，真实设备输出留待有网络条件时复测（2026-12-29 已用 `pnpm probe:vlm` 在有头 Chrome + Apple Metal-3 上复测，见上方 [Unreleased] Tier 1 块）。
- **门禁**：`format:check`、`lint`、`typecheck`、`test`、`build`、`build:single`、`package:offline`、`e2e`、`e2e:offline`、`bench --no-write`（含三份快照离线复算）全部通过。
- **未验证（需用户配合）**：真实手机翻拍/透视样本采集、iPhone VoiceOver / Android TalkBack 人工走查（按 `docs/a11y-walkthrough.md` 填表）、三设备真机 E2E。

### 1.0.0 补充交付（2026-12-29，版本仍固定 `1.0.0`）

对应手册 §4.2 第 8 条与 §24.2 初赛清单；标签 `v1.0.0` 已推送（2026-12-28）。

- **内核 8 包打包** `scripts/pack-kernel.mjs`（`pnpm pack:kernel`）：按 `ir` 优先排序，用 `tsc -p` 暂存 tsconfig 把每个 `@chartear/*` 包编成 ESM `dist/*.js + *.d.ts`（`types:["node"]`；`paths` 把 workspace 依赖映射到已编译的 `dist/index.d.ts` 以避免 `TS6059`；`addJsExtensions` 给相对导入补 `.js`）；暂存 `package.json` 改写 `main/types/exports` 到 `dist`、`workspace:*` → `1.0.0`，`npm pack --pack-destination dist-npm` 产出 8 个 `chartear-*-1.0.0.tgz`（约 80 KB 合计）；仓库内 `packages/*/package.json` 的 `.ts` 入口保持不变。`dist-npm/` 已 gitignore。
- **第三方独立安装 demo** `examples/npm-consumer/`：不含任何仓库源码引用，`package.json` 仅依赖 `dist-npm/` 的 `chartear-{ir,verify,narrate}-1.0.0.tgz`；`demo.mjs` 只用 npm 包完成 Chart-IR 构造 → `ChartIRSchema`/`checkInvariants` 校验 → `verify(ir)` → `overview/answer/presetQuestions` 播报与问答。实测输出：`图型 bar · 标题 2024 年季度销售额`、`状态 pass · 置信度 0.95`、`规则通过 8 / 8`、概览与问答文本正确。
- **一行 iframe 嵌入** `examples/blank-embed.html`（全文一行 `<iframe>`）+ `scripts/check-embed.ts`（`pnpm check:embed`）：把 `apps/web/dist-offline/` 离线包与 `blank.html` 放进临时目录本地托管，无头 Chromium 经 `frameLocator("iframe")` 点示例柱状图并断言概览含「柱状图」「共 5 根」；外网拦截按 `scripts/e2e.ts` 同款规则把可选 Tier 1 域只记数，实测「页面异常 0，非预期外网请求 0，可选 Tier 1 请求 1（已拦截，静默回退）」。
- **浏览器性能打点** `scripts/perf.ts`（`pnpm perf` → `docs/perf.md`）：打开 `apps/web/dist-offline/chartear.html`，MutationObserver 观测 `#overview-panel .summary` 得到首句文本就绪时间；探索在画布上派发 `keydown`（ArrowRight 预热一步后 ←/→ 交替 12 次）观测 `#explore-panel .transcript` 变化。实测（Apple M5 Max、无头 Chromium、桌面口径）：首句文本就绪 柱 956.5 / 折线 434.6 / 饼 396.7 ms；探索按键响应 n=33 中位 0.6 ms / P90 0.9 ms / 最大 1.1 ms。口径声明：不含系统 TTS 起播、Web Audio 起音与振动，不是中端 Android 真机。
- **交付文档与素材**：`docs/one-pager.md`（1 页说明：问题/方案/创新/数据/路线/链接/未验证声明）；`docs/npm-kernel.md`（8 包表、打包方式、独立安装 demo 输出、一行嵌入与未做部分）；`scripts/capture-assets.ts`（`pnpm assets`）生成 `docs/assets/{overview,explore,ask,verify,mobile}.png` 与 10 秒 `docs/assets/demo.gif`（840 宽、8 fps、160 色、约 284 KB；ffmpeg 需 `DYLD_LIBRARY_PATH` 兜底 `/opt/homebrew/Cellar/x265/4.3/lib` 以避开本机 x265 动态库版本错配）；`scripts/record-demo-video.ts`（`pnpm video`）用 CDP `Page.startScreencast` 抓帧 + `say -v Tingting` 合成 7 段中文旁白 + ffmpeg 合成 `docs/demo/chartear-demo-1.0.0.mp4`（1280×720 H.264 + AAC，约 1′37″ / 96.5 s，1.8 MB）与外挂 `chartear-demo-1.0.0.srt`，`docs/demo/README.md` 写明口径：桌面无头脚本截帧、非真机实拍、无真人手指特写与真实读屏画面、旁白为合成语音、无真实播报音频、是手册 §24.3 2′30″ 的底稿。坏图段用示例柱状图改标签（2021 标签 26→63）演示核验「图上标注是 63，按坐标轴量出来是 26，更相信坐标轴……该点置信度已减半」。
- **根 `package.json` 脚本**：新增 `pack:kernel`、`check:embed`、`perf`、`assets`、`video`；`.gitignore` 增加 `build/`、`dist-npm/`、`examples/npm-consumer/node_modules/`、`examples/npm-consumer/package-lock.json`。文档同步：`README.md`/`README.en.md`（徽章 `status-1.0.0`、顶部 `demo.gif`、补充交付段、8.5/8.6 节、§10/§11/§12/§15/§17）、`PROJECT.md`、`docs/handbook.md` v0.9（§1.2、§4.2 第 8 条与指标 2/3/6 现状、§9.4、§17、§21、§24.2、附录 D）、`docs/weekly/2026-12-28.md` 与 `docs/weekly/README.md`、`scripts/README.md`。
- **未完成/需凭据或真人**：公共 npm registry 发布（需 npm 账号）、GitHub Release 资产上传（`gh` 未登录；标签已推）、`<chart-reader>` Web Component（2026-12-29 已实现，见上方 [Unreleased] 块）、中端 Android 真机性能打点、真人实拍版 2′30″ Demo 视频，以及既有的真实手机翻拍/透视校正、VoiceOver / TalkBack 人工走查、三设备真机、真实视障用户测试；Tier 1 真实 WebGPU 单样本复测已于 2026-12-29 完成（见上方 [Unreleased] 块），多样本定量对照仍未做。

## [1.0.0-alpha.7] - 2026-12-28

正式开发第二轮：**降质集剩余失败清零 + 双轴/堆叠明示与降权 + 对照实验与版本归档**。降质集未通过 4/60 → 0/60、误报 1.7% → 0.0%、问答 98.3% → 100%；合成集保持 300/300 通过、冲突召回 100%、误报 0%；新增手册 §20.3 对照实验（有核验层 0 例未通过 vs 无核验层 64 例），并建立 `docs/bench/` 版本归档。

### Added

- **纵轴刻度模型重建**（`packages/ir/src/axis-rebuild.ts`，新文件）：
  - `axisTicksSuspicious(ticks)`：相邻刻度数值差的变异系数 > 8%、步长不圆整（如 7、11、0.55/0.44）或读数非步长整数倍时判可疑；
  - `rebuildTickModel(inputs)`：按像素位置分组，用整页读数与裁剪复核候选（`TickCandidateGroup`）枚举等差步长，统计命中数；原始读数已能解释全部有读数位置（或漏一个位置且其步长不圆整）时判为自洽返回 `null`，允许末位截断（`100/80/6/4` 中 8、6、4 恰成步长 −2）重建为 `100/80/60/40`；只接受递减步长，输出按像素升序排列；单测 13 条。
- **刻度逐位置裁剪复核**（`apps/web/src/pipeline.ts` `recheckAxisTicks`）：柱/折线纵轴已标定且 `axisTicksSuspicious` 时，对每个刻度位置取代表 OCR 项做 `recognizeCropCandidates` 多候选放大复核，把整页读数与裁剪读数一起交给 `rebuildTickModel`；重建成功才替换刻度并把该位置置信度抬到 ≥0.85。
- **饼图图例定向复核扩展**（`recheckPieLabels`）：除既有的短拉丁乱码分支外，新增单汉字截断分支——裁剪候选须为纯汉字、以原字开头且更长、置信度 ≥0.7 才补全（「市」→「市场」）；拉丁乱码分支（如「wt」）候选须纯汉字且置信度 ≥0.6（→「生产」）。
- **双轴检测与明示**（`packages/ir/src/fuse.ts`）：`detectRightAxisColumn` 在绘图区右侧（柱：`plotRight + 6` 之外、纵向 `top-60..baseline+40`；折线：右侧按画面高度放宽）取 `value !== null && text.length ≤ 8`、小框（宽 ≤80、高 ≤26）的数字条目，18px 内按 x 聚类；某簇 ≥2 项、≥2 个不同数值、纵向跨度 ≥ `max(28, plotHeight × 0.25)` 即判存在右轴，写入 IR `unsupported: ["dual-axis"]`；单个右侧数字不误报。
- **堆叠柱检测**（`packages/extract-geo/src/index.ts`）：`pickBars` 返回 `{ bars, stacked }`（同规模簇取底边最靠下者；上方紧贴同宽实心块、重叠 ≥65% 且间隙 −2..8px 计入）；新增 `detectStackedByColor` 沿柱中轴按颜色分段（色距 >60、每段高 ≥ `max(4, 柱高 12%)`、≥2 段计一根），≥半数柱满足即 `GeoResult.stacked`，管线写入 IR `unsupported: ["stacked"]`。
- **核验明示不支持与降权**（`packages/verify`）：
  - `ConflictKindSchema` 新增 `dual_axis`、`stacked_chart`；
  - 读取 `ir.unsupported`（非饼图）：堆叠 → `stacked_sum` 判 `passed=false`（「检测到堆叠柱：本版本不拆分各段，只按整柱/底段读值，不做堆叠总和核验」）并给 `stacked_chart` 冲突（「这张图看起来是堆叠柱状图，我只能读出整根柱子的高度，各段分别是多少读不出来。」），整体置信度封顶 0.5；双轴 → `dual_axis` 冲突（「这张图左右两边都有刻度，我只按左边这组刻度读，右边那组数可能对不上。」），置信度封顶 0.6（同时未标定仍取更低 0.45）。新冲突只是 warn（fail 仍仅 `value_mismatch` / `sum_mismatch` / `pie_sum`）；
  - 核验面板 `VerifyPanel.tsx` 与导出 `export/index.ts` 新增中文标签「双轴图（只按左轴读）」「堆叠柱（只读底段）」。
- **对照实验脚本**（`scripts/bench-compare.ts`）：同批图同管线跑「有核验层 vs 无核验层」，输出 `docs/bench-compare.md`（有/无核验对比、干净 vs 故障图的召回/误报/置信度与按注入类型明细、合成 vs 降质集及按退化类型误差分布、Tier 0 vs Tier 1 未量化说明）。`pnpm bench:compare`（`--concurrency` / `--port` / `--out` / `--no-write` / `--archive` / `--archive-only`）。
- **消融开关**（`apps/web/src/pipeline.ts`）：`analyzeChart` 增加 `verification?: boolean`（默认 `true`；评测对照传 `false` 时跳过核验驱动复核与 `verify`，IR 核验用 `status=pass` 空报告占位）；评测夹具 `bench-harness.ts` 增加 `confidence` 返回值与 `options` 参数。
- **版本归档**（手册 §20.4）：`pnpm bench:all` 依次跑合成集、降质集、对照实验并合并三份报告到 `docs/bench/v<版本号>.md`（首份 `docs/bench/v1.0.0-alpha.7.md`）。

### Changed

- **降质集 60 例耗时上升**：默认 `chi_sim 4.0.0_fast`；刻度可疑时对每个位置做裁剪多候选复核，使单例中位由 553 ms 升至 648 ms、P90 由 819 ms 升至 1285 ms（仍远低于首句 ≤3 s 目标）；无刻度异常或无需复核的干净图耗时中位 444 ms（alpha.6 为 408 ms，随机器负载波动）。
- 版本号 `1.0.0-alpha.6` → `1.0.0-alpha.7`（根、`apps/web` 与 8 个包）。
- 评测报告与快照重跑：`docs/bench.md`、`docs/bench-degraded.md`、`packages/bench/datasets/{synthetic-300,degraded-60}/cases.json`；`scripts/bench-real.ts` 的 `knownIssues` 更新为 alpha.7 现状（降质集 60/60 通过；双轴/堆叠明示不解析）。
- 测试 21 文件 121 条通过（新增 `axis-rebuild.test.ts` 13 条、extract-geo 堆叠 1 条、ir 双轴/堆叠 3 条、verify 双轴/堆叠 3 条）。

### Fixed

- `recheckDisputedLabels` 饼图 fallback 回归（开发中曾致合成集 `pie-006-fault` 结构/问答失败）：没有与几何一致的候选读数时，只在替换候选与整页条目不同且 `crop.confidence > item.confidence` 时才替换，避免把真实错标的高置信读数（如「43%」0.93）降级成低置信候选（「438%」0.70）。
- 降质集 4 例失败收敛（`line-003@lowres`、`line-010@lowres` 折线刻度误读；`pie-008@lowres` 图例「生产」→「wt」；`pie-025@tint` 饼图百分比误读）：刻度模型重建、饼图图例定向复核扩展与 fallback 门槛共同修复，降质集 0 例未通过、误报 0.0%。

### Verified

- **300 例合成集**（`pnpm bench:real`，总耗时 47.7 s）：分类 100.0%、结构 100.0%、数值误差中位 0.0% / P90 0.0%、冲突召回 100.0%、误报 0.0%、问答 100.0%；单例中位 444 ms / P90 613 ms；0 例未通过（alpha.6 为 1 例）。
- **60 例降质集**（`pnpm bench:degraded`，总耗时 16.4 s）：分类 100.0%、结构 100.0%、数值误差中位 0.0% / P90 0.0%、冲突召回不适用（无注入故障）、误报 0.0%、问答 100.0%；单例中位 648 ms / P90 1285 ms；0 例未通过（alpha.6 为 4 例、误报 1.7%）。
- **对照实验**（`pnpm bench:compare`，`docs/bench-compare.md`）：有核验层合计 0 例未通过，无核验层 64 例（合成 61 + 降质 3）；合成故障图召回 100.0% / 注入故障可解释率 100.0%，无核验层 0.0% / 0.0%；降质集无核验层超阈值点数占比 3.0%、案例级数值错误率 3.3%，有核验层均为 0.0%；干净图 240 例全 pass、平均整体置信度 0.95，故障图 60 例 warn 10 / fail 50、平均 0.87、自认不确定比例 100%（干净图 0.0%）。Tier 0 vs Tier 1、合成 vs 真实翻拍未量化（无头环境无 VLM 运行时、无真实翻拍样本），已在报告中如实标注。
- **单测**：21 文件 121 条通过。
- **构建体积**（alpha.7 实测）：PWA 首屏 JS 228.37 kB（gzip 77.40 kB）、CSS 6.92 kB（gzip 1.98 kB）、预缓存 8 项 230.69 KiB；单文件 `chartear.html` 235.85 kB（gzip 79.74 kB）；完整离线包 11 个文件 10.33 MB（zip 10.33 MB）；OCR 资源 5 个文件约 9.7 MB 不变。
- **门禁**：`format:check`、`lint`、`typecheck`、`test`、`build`、`build:single`、`package:offline`、`e2e`、`e2e:offline`、`bench --no-write`、`bench:real`、`bench:degraded`、`bench:compare` 与离线复算全部通过；提交并推送 `main`。

## [1.0.0-alpha.6] - 2026-12-28

正式开发第一轮：**自检驱动的定向复核**与核验规则补强。降质集未通过从 13/60 降到 4/60，正常图误报从 15.0% 降到 1.7%，数值 P90 从 5.6% 降到 0.0%（全部初赛指标达标）；300 例合成集保持 1 例未通过、冲突召回 100%、误报 0%。

### Added

- **刻度栏区域复核**（`packages/extract-ocr` `recognizeRegion` + `apps/web/src/pipeline.ts`）：退化图（`measureSharpness < 5.5`）对绘图区左侧纵轴刻度栏单独裁剪、放大（3×）、反锐化/固定阈值（175）二值化后再识别一次，结果并入 OCR 候选交给 `calibrateY` 一致集筛选；不改变干净图管线。
- **争议标签多候选裁剪复核**（`recognizeCropCandidates`）：对核验标记为 `label_mismatch` / `label_soft` 的数据标签，按 OCR 框紧裁与几何锚定 ROI（柱顶/点上方完整标注区域）两种区域、多放大倍数（4–14×）与多增强（低清：漂白 + Otsu 二值化 + 数字白名单；重模糊：3 遍反锐化 + 固定阈值 165/180 + 默认分段/单字分段回退）分别重读，按「与几何一致优先、其次置信度」挑选；只有复核仍与几何不一致（真实错标）才保留冲突，合成集故障召回仍 100%。
- **二值化工具**：`binarizeCanvasInPlace(data, fixedThreshold?)`（Otsu 自适应或固定阈值）；导出 `recognizeRegion`、`recognizeCropCandidates`、`recognizeCrop`（兼容包装）、`binarizeCanvasInPlace`。
- **核验规则补强**（`packages/verify`）：
  - `point_count`：由「点数 > 0」升级为「点数与横轴刻度数一致」，不一致报冲突（`series.points` vs `xAxis.ticks`）；
  - `axis_linear`：对数轴（`kind === "log"`）只认对数回归 R² ≥ 0.98，不再用等距 CV 误判；
  - `stacked_sum`：明细改为「本版本不解析堆叠图（按单段柱读数），不适用」，不再笼统写「非堆叠图」。

- **项目说明与周报**（同日先行提交 da9c711）：`PROJECT.md`（解决什么问题 / 怎么做 / 技术栈 / 做到哪一步 / 关键文件 / 系统自检现状与下一步验证）、`docs/weekly/`（索引、模板与 `2026-12-28.md` 第 1 周记录），README 中英文导航与文档列表加入入口。

### Changed

- **融合末位精度采信**（`packages/ir/src/fuse.ts` 柱/折线）：印刷标签与几何读数差在 1 个标注精度单位内（整数标签 ±1、小数标签 ±0.1）或相对差 ≤ 2% 时，采信标签值（`source: "fused"`，置信度 0.95），不再把几何 ±1 像素量化误差报成冲突；差 2%–5%（柱）/2%–8%（折线）仍记 `label_soft`，超过硬阈值仍记 `label_mismatch`。合成集 `label_mismatch` 注入偏差为 ×0.5 或 ×1.55（≥50%），召回不受影响。
- **折线数据标签位置约束**（`fuseLineChart`）：只匹配位于数据点上方 2–28px 且横向邻近的数字 OCR 项；点下方/侧面的 OCR 噪声不再被误当数据标签（修掉模糊折线图把噪声读成标签而报冲突的问题）。
- 版本号 `1.0.0-alpha.5` → `1.0.0-alpha.6`（根、`apps/web` 与 8 个包）。
- 测试 94 → 100 条：新增 `binarizeCanvasInPlace` 2 条、柱图标签末位精度 1 条、折线标签位置约束 1 条、核验对数轴/点数一致 2 条。

### Fixed

- 模糊/低清图整页 OCR 把标签读错（14→18、7→32、2→25、0→9、7→16）后无法纠正：多候选裁剪复核修正（`bar-005@lowres`、`bar-013@lowres`、`bar-017@blur`、`line-022@blur` 由失败转通过）。
- 模糊/低清折线图纵轴刻度整栏读丢或读错（`line-007@blur` 无标定、`line-025@lowres` 刻度错位）：刻度栏区域复核 + 多阈值/反锐化后恢复正确标定。
- 几何 ±1 量化误差触发误报（`bar-002@blur` 15→16、`bar-024@blur` 40→41、`line-014@blur`、`line-022@blur`）：末位精度采信后消除。
- 低清柱图标签 60 读成 14、87 读成 7 导致冲突（`bar-020@lowres`）：几何锚定 ROI 复核后修正。
- 裁剪复核旧版 `SINGLE_WORD` 分段与不还原的 `setParameters` 问题：改用 `recognize` 临时 options（tesseract.js 内部 Save/Restore），并按「重模糊不走 Otsu、低清走 Otsu」分策略。

### Verified

- **300 例合成集**（`pnpm bench:real`，总耗时 42 s）：分类 100.0%、结构 99.7%、数值误差中位 0.0% / P90 0.0%、冲突召回 100.0%、误报 0.0%、问答 99.7%；单例中位 408 ms / P90 480 ms；1 例未通过（`pie-025`「市场」→「市」），与 alpha.5 基线一致、无回归。
- **60 例降质集**（`pnpm bench:degraded`，总耗时 12–14 s）：分类 100.0%、结构 98.3%、数值误差中位 0.0% / P90 0.0%（整体；折线细分 P90 5.6%，来自 line-010 单点 5.9% 误差）、冲突召回不适用（无注入故障）、误报 1.7%、问答 98.3%；单例中位 553 ms / P90 819 ms；4 例未通过（数值偏差 2：`line-003@lowres` 刻度整体读小 10 倍、`line-010@lowres` 只读到 0/20/100 三个刻度；正常图误报 1：`pie-025@tint`「9%」读成「0%」；结构/问答不一致 1：`pie-008@lowres`「生产」读成「wt」）。相较 alpha.5：13→4 未通过、误报 15.0%→1.7%、P90 5.6%→0.0%。
- **构建体积**（alpha.6 实测）：PWA 首屏 JS 219.74 kB（gzip 74.65 kB）、CSS 6.92 kB（gzip 1.98 kB）、预缓存 8 项 222.26 KiB；单文件 `chartear.html` 227.22 kB（gzip 77.00 kB）；完整离线包 11 个文件 10.32 MB（zip 10.32 MB）；OCR 资源 5 个文件约 9.7 MB 不变。
- **单测**：20 文件 100 条通过。
- **门禁**：`format:check`、`lint`、`typecheck`、`test`、`build`、`build:single`、`package:offline`、`e2e`、`e2e:offline`、`bench --no-write`、`bench:real`、`bench:degraded` 全部通过；CI 与 Deploy Pages 成功。

## [1.0.0-alpha.5] - 2026-12-28 `PROJECT.md`：按「解决什么问题 → 怎么做的 → 用了哪些技术 → 做到哪一步 → 关键文件与目录 → 系统自检到哪一步 → 下一步打算验证什么」组织，逐条列出自检 8 条规则的实际实现状态（已实现 / 仅占位 / 部分实现）与仍属设想的部分，并给出可复现命令与在线体验入口。
- **每周进度记录** `docs/weekly/`：`README.md` 索引与模板，首份 `2026-12-28.md`（第 1 周：12-27 建仓、12-28 从 alpha.0 到 alpha.5，含卡点与下周验证计划）。
- README 中英文顶部导航与文档列表增加 `PROJECT.md` 与 `docs/weekly/` 入口。

## [1.0.0-alpha.5] - 2026-12-28

降质鲁棒性、四类故障与 60 例降质集、OCR 资源回到 15 MB 预算、完整离线包、浏览器 E2E 入 CI、有头硬件 WebGPU VLM 实测。

### Added

- **降质集与报告**：`packages/bench/src/degraded.ts` 生成 60 例降质任务（柱/折线/饼各 20，`blur(1.2px)` / `rotate(3°)` / `jpeg(0.42)` / `lowres(55%)` / `glare` / `tint` 六种退化各 10 张，且每种图型都覆盖六种退化）；`pnpm bench:degraded`（`scripts/bench-real.ts --suite degraded`）在无头 Chromium 中现场施加退化并跑真实管线，写 `docs/bench-degraded.md` 与 `packages/bench/datasets/degraded-60/cases.json`（含 `--limit` / `--only` / `--no-write` / `--json`）。
- **合成集故障扩展**：`packages/bench/src/synthetic.ts` 故障图从两类扩为四类——`label_mismatch`、`no_calibration`（缺刻度/刻度不可用）、`pie_sum`（占比合计不为 100）、`pie_transfer`（两块间转移占比，合计仍 100 但与角度不符）；快照 `packages/bench/datasets/synthetic-300/cases.json` 重新生成。
- **降质鲁棒性**：`apps/web/src/deskew.ts` 倾斜估计与纠偏（只取中性深色墨迹 `chroma < 50 && lum < 185` 做剪切投影方差评分，±6°、粗 0.25°/细 0.05°，最佳分需 ≥ 0° 分 × 1.15 且 |角度| ≥ 0.3° 才旋转；`analyzeChart` 入口先纠偏再走原管线，并释放纠偏位图）；`packages/ir/src/fuse.ts` 的 `calibrateY` 增加两两刻度假设一致集（像素残差 ≤ 2.5 px 内点最多者重拟合）；`packages/extract-geo/src/index.ts` 的 `pickLinePoints` 增加每列厚度局部中位数 `thickBase`，要求 `vThick ≥ 5 && vThick ≥ thickBase + 3` 以抵抗模糊/JPEG 导致的点数膨胀；`fusePieChart` 名称匹配（`|label − geo| ≤ 2`）时 `value` 取标签百分比而非几何小数；`packages/extract-ocr/src/index.ts` 新增 `measureSharpness`（拉普拉斯能量均值）与 `isBlurry`（阈值 5.5），仅对模糊图在放大后附加条件反锐化 `unsharpCanvas(amount = 0.55)`（干净图不触发）。
- **完整离线包**：`scripts/package-offline.ts`（`pnpm package:offline` = `pnpm build:single` + 复制 `chartear.html` / `ocr/` / `samples/` 到 `apps/web/dist-offline/` + 写 `README.txt` + 生成 `apps/web/dist-offline.zip`）与 `scripts/lib/zip.ts`（纯 JS 存储型 ZIP：`crc32`、`buildZip`，固定 DOS 时间 1980-01-01、UTF-8 文件名位 0x0800，无新依赖）；`scripts/lib/zip.test.ts` 2 条单测；`.gitignore`、`.prettierignore`、`eslint.config.js` 忽略 `dist-offline/`。
- **浏览器 E2E**：`scripts/e2e.ts`（`pnpm e2e` / `pnpm e2e:offline`）与 `scripts/lib/chromium.ts`（`findChromium` 共享定位，`bench-real.ts` 同步复用）；内置 `node:http` 静态服务器，PWA 模式映射 `apps/web/dist`（base `/chartear/`），离线模式映射 `apps/web/dist-offline`（入口 `/chartear.html`）；依次验证三张示例图概览、规则问答与核验面板，拦截外网请求（可选 Tier 1 的 jsDelivr / HF 域只记数，其余外网请求或页面异常即失败）。
- **CI 扩展**：`.github/workflows/ci.yml` 新增 `pnpm fetch:ocr`、`pnpm package:offline`、安装 `chromium-headless-shell`、`pnpm e2e`、`pnpm e2e:offline`、`pnpm bench:real --limit 3 --no-write`、`pnpm bench:degraded --limit 3 --no-write`，以及 `synthetic-300` 与 `degraded-60` 两份快照的离线复算。
- **测试**：`apps/web/src/deskew.test.ts` 3 条（0°、3°、−2° 估计误差 ≤ 0.25°）；合成集故障四类与降质集分配（每种图型覆盖全部六种退化）断言；`vitest.config.ts` 纳入 `scripts/**/*.test.ts`。

### Changed

- 版本号 `1.0.0-alpha.4` → `1.0.0-alpha.5`（根、`apps/web` 与 8 个包）。
- **OCR 语言包默认 `chi_sim 4.0.0_fast`**：`scripts/fetch-ocr-assets.mjs` 默认下载 `4.0.0_fast`（1.73 MB），5 个 OCR 文件合计约 9.7 MB，回到手册 §21「OCR 模型 ≤ 15 MB」预算；`CHARTEAR_CHI_SIM_MODEL=best pnpm fetch:ocr` 可切回 `4.0.0_best`（11.43 MB），按 `tessdata/.chi_sim-model` 戳自动重下。
- 评测报告：`BenchReport` / `BenchTypeBreakdown` 增加 `faultCases`，`runBench` 增加 `command`；无注入故障时报告与 CLI 的「冲突检出召回」显示「不适用（无注入故障）」，图型细分列显示「—」；CLI 摘要使用「未通过案例」计数（`failingCases`）；`docs/bench.md` 与 `docs/bench-degraded.md` 均按最终代码重新生成。
- `scripts/bench-real.ts` 的 `knownIssues` 更新为降质集四条（含 OCR 模糊/低清小字误读与召回不适用说明）；`README.md`、`README.en.md`、`docs/handbook.md`、`THIRD-PARTY.md`、`scripts/README.md` 同步 alpha.5 数据，新增 `docs/adr/0004-degraded-robustness-offline-bundle-e2e.md`。
- 测试由 18 个文件 87 条扩展到 20 个文件 94 条。

### Fixed

- 模糊/JPEG 降质图把整条折线误当圆点导致点数膨胀（如 `line-015@rotate` 15→27 点）：圆点检测加局部厚度约束后修正。
- 降质图刻度标定被单个读错的刻度拉偏：`calibrateY` 加两两假设一致集重拟合。
- 降质饼图几何小数（如 24.6）触发核验误报：名称匹配时改取标签百分比。
- 干净图被误判倾斜导致 `pie-055` / `pie-042` / `pie-054` 回归：`readInk` 只取中性深色墨迹，并加增益 1.15 与 0.3° 门槛。
- 反锐化 `amount = 1.0` 过锐吃掉刻度：回退到 0.55 且仅对 `isBlurry` 图启用。
- 离线包 zip 中文文件名在 macOS `unzip` 下乱码：说明文件改用 ASCII 名 `README.txt`。

### Verified

- **300 例合成集真实跑分**（`pnpm bench:real`，`chi_sim fast`，总耗时 37.2 s）：分类 100.0%、结构 99.7%、数值误差中位 0.0% / P90 0.0%、冲突召回 100.0%、误报 0.0%、问答 99.7%；单例中位 366 ms / P90 412 ms；1 例未通过（`pie-025` 标签「市场」读成「市」）。
- **60 例降质集真实跑分**（`pnpm bench:degraded`，总耗时 9.8 s）：分类 100.0%、结构 98.3%、数值误差中位 0.0% / P90 5.6%、冲突召回不适用（无注入故障）、误报 15.0%、问答 98.3%；单例中位 456 ms / P90 624 ms；13 例未通过（正常图误报 9、数值偏差 5、结构不一致 1、问答不一致 1），集中在模糊/低清小字的 OCR 误读；柱 20 例 100%/100%、线 20 例 100%/100%（P90 89.8%）、饼 20 例 100%/95%。
- **离线包**：`pnpm package:offline` 产出 `apps/web/dist-offline/`（11 个文件 10.31 MB）与 `dist-offline.zip`（10.32 MB）；`pnpm e2e:offline` 通过（三张示例图、规则问答、核验；非预期外网请求 0、页面异常 0）。
- **PWA E2E**：`pnpm e2e` 通过（映射 `apps/web/dist`，拦截后无外网依赖，页面异常 0）。
- **构建体积**：PWA 首屏 JS 214.98 kB（gzip 73.10 kB）、CSS 6.92 kB（gzip 1.98 kB）、预缓存 8 项 217.61 KiB；单文件 222.46 kB（gzip 75.42 kB）；OCR 5 个文件约 9.7 MB。
- **有头硬件 WebGPU VLM 实测**（系统 Google Chrome，有头，Apple M5 Max，Metal-3 适配器）：`loadWebGpuVlm` 18.45 s 加载成功（`ready`，`SmolVLM-500M-Instruct@q4/webgpu`），`describeChart` 单次推理 3253 ms 返回空读数 `{ readings: [] }`（通用提示词下模型输出未解析出 JSON）；无头环境 `model.generate` 仍会卡住并由 20 s 超时回退。
- **门禁**：`pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm test`（20 文件 94 条）、`pnpm build`、`pnpm build:single`、`pnpm package:offline`、`pnpm e2e`、`pnpm e2e:offline`、`pnpm bench --no-write`、`pnpm bench:real`、`pnpm bench:degraded` 全部通过。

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
