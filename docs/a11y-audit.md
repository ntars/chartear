# 无障碍自动化审计报告（axe-core · WCAG 2.2 A/AA）

> 生成时间：2027-01-01T07:52:39.732Z（UTC）。本文件由 `scripts/check-a11y.ts` 自动生成，请勿手工修改统计数字。
> 审计入口：`pnpm check:a11y`（PWA 构建）；`pnpm check:a11y --all` 同时审计离线包；`pnpm check:a11y --offline` 只审离线包；`pnpm check:a11y --no-write` 只做门禁不改报告（CI 使用）。
> 审计对象：PWA 构建（apps/web/dist，base=/chartear/）；离线包（apps/web/dist-offline，单文件入口 /chartear.html）。
> 审计引擎：axe-core 4.14.1（devDependency）+ playwright-core 无头 Chromium。

> **口径声明：自动化审计 ≠ VoiceOver / TalkBack 人工走查。**
> 本报告只证明 DOM / ARIA / 可访问名称 / 对比度 / 标题层级 / 表单标签 / live region 等 axe-core 能在浏览器里自动判定的 WCAG 2.2 A/AA 规则；真实读屏软件的朗读顺序、语速、打断、手势冲突、焦点陷阱与系统级交互仍须按 [`docs/a11y-walkthrough.md`](./a11y-walkthrough.md) 在 iPhone VoiceOver、Android TalkBack 等真机上人工走查（该人工走查当前**仍未完成**）。

## 1. 执行方式

```sh
pnpm fetch:ocr          # 准备 OCR 资源（本地已有可跳过）
pnpm build              # 构建 PWA 到 apps/web/dist
pnpm check:a11y         # 审计 PWA 并重写 docs/a11y-audit.md
# 可选：同时审计离线包（先打包）
pnpm package:offline
pnpm check:a11y --all
```

- 脚本用本地静态服务器托管构建产物，无头 Chromium 打开真实页面并拦截所有外网请求（Tier 1 可选模型请求静默中止，不影响 Tier 0 路径）。
- 视口与配色：桌面 1280×900（浅色 + `prefers-color-scheme: dark` 深色）、窄屏 390×844（Chromium 移动视口仿真，`deviceScaleFactor=2`、`isMobile`、`hasTouch`；**非真机**）；语音场景另建 1280×900 上下文（固定移除 `SpeechRecognition` 验证不支持降级，注入 mock 验证聆听中与识别结果自动提交），避免无头宿主自带语音构造器造成环境差异。
- 多系列场景通过向本机最近记录写入两系列折线 IR（含第 2 条线一处数值冲突）后打开，不依赖多系列示例图识别，保证可重复。
- 退出码：存在 `critical` / `serious` 违规或页面未捕获异常时为 1，否则为 0；`moderate` / `minor` 如实记录但不阻断门禁。
- 依赖：`axe-core`（仅 devDependency，Mozilla Public License 2.0；见 `THIRD-PARTY.md`）。

## 2. 审计口径

- 规则集：axe-core 规则标签 `wcag2a`、`wcag2aa`、`wcag21a`、`wcag21aa`、`wcag22a`、`wcag22aa`，即 WCAG 2.2 A/AA（含 2.0 / 2.1 / 2.2 的 A、AA 规则）；不启用 best-practice 规则。
- 每次扫描对整页 `document` 运行一次 `axe.run`，覆盖当前可见状态（`hidden` 页签内容不算可见页面）；页面切换后等待两帧落定再扫描。
- 通过（passes）：该规则在该次扫描中有元素被判定通过；违规（violations）：按违规元素实例计数；待人工复核（incomplete）：axe 无法自动判定、需人工确认的项，单独列出，既不算通过也不算违规。
- 影响级别沿用 axe-core 的 `impact`：critical / serious / moderate / minor；门禁只拦截 critical / serious。
- 自动化审计不覆盖：真实读屏软件朗读顺序与语速、VoiceOver 转子/手势、TalkBack 焦点导航、系统级打断、颜色/图形可理解性的人工判断；这些在人工走查清单里逐项验收。

## 3. 覆盖范围

| # | 审计对象 | 视口 | 页面 / 状态 | 示例图 | 路由 / 覆盖点 | 通过规则 / 实例 | 违规实例 | 待复核实例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| pwa-1280×900-01 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 教程态（首次打开，30 秒上手） | — | 入口 / 教程 / 设置 / 最近（空） | 24 / 155 | 0 | 0 |
| pwa-1280×900-02 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 空闲态（无图，最近记录为空） | — | 入口 / 设置 / 最近（空） | 22 / 129 | 0 | 0 |
| pwa-1280×900-03 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 概览态 | 示例柱状图 | 概览页签 | 28 / 252 | 0 | 0 |
| pwa-1280×900-04 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 探索态（画布聚焦 + 方向键选中 + 空格钉住） | 示例柱状图 | 探索页签 | 28 / 253 | 0 | 0 |
| pwa-1280×900-05 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 提问态（预设问答 + 输入框提问） | 示例柱状图 | 提问页签 | 28 / 293 | 0 | 0 |
| pwa-1280×900-06 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 核验态 | 示例柱状图 | 核验页签 | 31 / 315 | 0 | 0 |
| pwa-1280×900-07 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 概览态 | 示例折线图 | 概览页签 | 28 / 259 | 0 | 0 |
| pwa-1280×900-08 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 探索态（画布聚焦 + 方向键选中 + 空格钉住） | 示例折线图 | 探索页签 | 28 / 260 | 0 | 0 |
| pwa-1280×900-09 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 提问态（预设问答 + 输入框提问） | 示例折线图 | 提问页签 | 28 / 300 | 0 | 0 |
| pwa-1280×900-10 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 核验态 | 示例折线图 | 核验页签 | 31 / 342 | 0 | 0 |
| pwa-1280×900-11 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 概览态 | 示例饼图 | 概览页签 | 28 / 266 | 0 | 0 |
| pwa-1280×900-12 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 探索态（画布聚焦 + 方向键选中 + 空格钉住） | 示例饼图 | 探索页签 | 28 / 267 | 0 | 0 |
| pwa-1280×900-13 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 提问态（预设问答 + 输入框提问） | 示例饼图 | 提问页签 | 28 / 307 | 0 | 0 |
| pwa-1280×900-14 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 核验态 | 示例饼图 | 核验页签 | 31 / 324 | 0 | 0 |
| pwa-1280×900-15 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 读屏接管概览（常驻状态区有播报 + 最近记录 3 条 + 设置） | 示例饼图 | 概览页签 / 设置 / 最近（有记录） | 28 / 266 | 0 | 0 |
| pwa-1280×900-16 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 核验态（存在冲突：冲突列表 + 证据芯片 + 在图上定位） | 上传冲突柱状图 | 核验页签 / 冲突列表 | 32 / 375 | 0 | 0 |
| pwa-1280×900-17 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 错误态（浅色配色）（role=alert 错误提示 + 重试/换一张/听示例） | 上传非图片文件 | 错误提示 | 32 / 391 | 0 | 0 |
| pwa-1280×900-18 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 概览态（多系列：两条折线摘要（浅色配色）） | 多系列折线测试 | 概览页签 / 最近（有记录） | 27 / 273 | 0 | 0 |
| pwa-1280×900-19 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 探索态（多系列：系列切换条 + ] 切到第 2 条线 + 方向键 + 空格钉住 + 状态区播报（浅色配色）） | 多系列折线测试 | 探索页签 | 29 / 317 | 0 | 0 |
| pwa-1280×900-20 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 提问态（多系列：逐系列回答 + 点名第 2 条线 + 语音按钮与隐私说明（浅色配色）） | 多系列折线测试 | 提问页签 | 28 / 318 | 0 | 0 |
| pwa-1280×900-21 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 核验态（多系列：冲突列表 + 证据芯片 + 定位按钮带系列名（浅色配色）） | 多系列折线测试 | 核验页签 / 冲突列表 | 32 / 348 | 0 | 0 |
| pwa-1280×900-22 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 | 探索态（多系列：核验「在图上定位」钉住第 2 条线对应点（浅色配色）） | 多系列折线测试 | 探索页签 / 核验联动 | 29 / 317 | 0 | 0 |
| pwa-1280×900 深色-23 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 深色 | 教程态（深色配色） | — | 入口 / 教程 / 设置 / 最近（空） | 24 / 155 | 0 | 0 |
| pwa-1280×900 深色-24 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 深色 | 空闲态（深色配色） | — | 入口 / 设置 / 最近（空） | 22 / 129 | 0 | 0 |
| pwa-1280×900 深色-25 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 深色 | 概览态 | 示例柱状图 | 概览页签 | 28 / 252 | 0 | 0 |
| pwa-1280×900 深色-26 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 深色 | 探索态（画布聚焦 + 方向键选中 + 空格钉住） | 示例柱状图 | 探索页签 | 28 / 253 | 0 | 0 |
| pwa-1280×900 深色-27 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 深色 | 提问态（预设问答 + 输入框提问） | 示例柱状图 | 提问页签 | 28 / 293 | 0 | 0 |
| pwa-1280×900 深色-28 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 深色 | 核验态 | 示例柱状图 | 核验页签 | 31 / 315 | 0 | 0 |
| pwa-1280×900 深色-29 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 深色 | 核验态（深色配色，存在冲突） | 上传冲突柱状图 | 核验页签 / 冲突列表 | 32 / 361 | 0 | 0 |
| pwa-1280×900 深色-30 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 深色 | 错误态（深色配色）（role=alert 错误提示 + 重试/换一张/听示例） | 上传非图片文件 | 错误提示 | 32 / 377 | 0 | 0 |
| pwa-1280×900 深色-31 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 深色 | 概览态（多系列：两条折线摘要（深色配色）） | 多系列折线测试 | 概览页签 / 最近（有记录） | 27 / 259 | 0 | 0 |
| pwa-1280×900 深色-32 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 深色 | 探索态（多系列：系列切换条 + ] 切到第 2 条线 + 方向键 + 空格钉住 + 状态区播报（深色配色）） | 多系列折线测试 | 探索页签 | 29 / 303 | 0 | 0 |
| pwa-1280×900 深色-33 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 深色 | 提问态（多系列：逐系列回答 + 点名第 2 条线 + 语音按钮与隐私说明（深色配色）） | 多系列折线测试 | 提问页签 | 28 / 304 | 0 | 0 |
| pwa-1280×900 深色-34 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 深色 | 核验态（多系列：冲突列表 + 证据芯片 + 定位按钮带系列名（深色配色）） | 多系列折线测试 | 核验页签 / 冲突列表 | 32 / 334 | 0 | 0 |
| pwa-1280×900 深色-35 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 深色 | 探索态（多系列：核验「在图上定位」钉住第 2 条线对应点（深色配色）） | 多系列折线测试 | 探索页签 / 核验联动 | 29 / 303 | 0 | 0 |
| pwa-390×844-36 | PWA 构建（apps/web/dist，base=/chartear/） | 390×844 | 教程态（首次打开，30 秒上手） | — | 入口 / 教程 / 设置 / 最近（空） | 24 / 155 | 0 | 0 |
| pwa-390×844-37 | PWA 构建（apps/web/dist，base=/chartear/） | 390×844 | 空闲态（无图，最近记录为空） | — | 入口 / 设置 / 最近（空） | 22 / 129 | 0 | 0 |
| pwa-390×844-38 | PWA 构建（apps/web/dist，base=/chartear/） | 390×844 | 概览态 | 示例柱状图 | 概览页签 | 28 / 252 | 0 | 0 |
| pwa-390×844-39 | PWA 构建（apps/web/dist，base=/chartear/） | 390×844 | 探索态（画布聚焦 + 方向键选中 + 空格钉住） | 示例柱状图 | 探索页签 | 28 / 253 | 0 | 0 |
| pwa-390×844-40 | PWA 构建（apps/web/dist，base=/chartear/） | 390×844 | 提问态（预设问答 + 输入框提问） | 示例柱状图 | 提问页签 | 28 / 293 | 0 | 0 |
| pwa-390×844-41 | PWA 构建（apps/web/dist，base=/chartear/） | 390×844 | 核验态 | 示例柱状图 | 核验页签 | 32 / 316 | 0 | 0 |
| pwa-390×844-42 | PWA 构建（apps/web/dist，base=/chartear/） | 390×844 | 概览态 | 示例折线图 | 概览页签 | 28 / 259 | 0 | 0 |
| pwa-390×844-43 | PWA 构建（apps/web/dist，base=/chartear/） | 390×844 | 概览态 | 示例饼图 | 概览页签 | 28 / 266 | 0 | 0 |
| pwa-390×844-44 | PWA 构建（apps/web/dist，base=/chartear/） | 390×844 | 概览态（多系列：两条折线摘要（390×844 窄屏）） | 多系列折线测试 | 概览页签 / 最近（有记录） | 27 / 266 | 0 | 0 |
| pwa-390×844-45 | PWA 构建（apps/web/dist，base=/chartear/） | 390×844 | 探索态（多系列：系列切换条 + ] 切到第 2 条线 + 方向键 + 空格钉住 + 状态区播报（390×844 窄屏）） | 多系列折线测试 | 探索页签 | 29 / 310 | 0 | 0 |
| pwa-390×844-46 | PWA 构建（apps/web/dist，base=/chartear/） | 390×844 | 提问态（多系列：逐系列回答 + 点名第 2 条线 + 语音按钮与隐私说明（390×844 窄屏）） | 多系列折线测试 | 提问页签 | 28 / 311 | 0 | 0 |
| pwa-390×844-47 | PWA 构建（apps/web/dist，base=/chartear/） | 390×844 | 核验态（多系列：冲突列表 + 证据芯片 + 定位按钮带系列名（390×844 窄屏）） | 多系列折线测试 | 核验页签 / 冲突列表 | 33 / 342 | 0 | 0 |
| pwa-390×844-48 | PWA 构建（apps/web/dist，base=/chartear/） | 390×844 | 探索态（多系列：核验「在图上定位」钉住第 2 条线对应点（390×844 窄屏）） | 多系列折线测试 | 探索页签 / 核验联动 | 29 / 310 | 0 | 0 |
| pwa-1280×900 语音不支持-49 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 语音不支持 | 提问态（语音输入不支持：按钮可发现/有可访问名称与隐私说明 + 点击降级提示） | 示例柱状图 | 提问页签 / 语音状态区 | 28 / 319 | 0 | 0 |
| pwa-1280×900 语音 mock-50 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 语音 mock | 提问态（语音输入 mock：聆听中 aria-pressed=true + 状态区播报） | 示例柱状图 | 提问页签 / 语音状态区 | 28 / 318 | 0 | 0 |
| pwa-1280×900 语音 mock-51 | PWA 构建（apps/web/dist，base=/chartear/） | 1280×900 语音 mock | 提问态（语音输入 mock：识别结果自动填入并提问 + 状态区回空闲） | 示例柱状图 | 提问页签 / 语音状态区 | 28 / 319 | 0 | 0 |
| offline-1280×900-01 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 教程态（首次打开，30 秒上手） | — | 入口 / 教程 / 设置 / 最近（空） | 24 / 155 | 0 | 0 |
| offline-1280×900-02 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 空闲态（无图，最近记录为空） | — | 入口 / 设置 / 最近（空） | 22 / 129 | 0 | 0 |
| offline-1280×900-03 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 概览态 | 示例柱状图 | 概览页签 | 28 / 252 | 0 | 0 |
| offline-1280×900-04 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 探索态（画布聚焦 + 方向键选中 + 空格钉住） | 示例柱状图 | 探索页签 | 28 / 253 | 0 | 0 |
| offline-1280×900-05 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 提问态（预设问答 + 输入框提问） | 示例柱状图 | 提问页签 | 28 / 293 | 0 | 0 |
| offline-1280×900-06 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 核验态 | 示例柱状图 | 核验页签 | 31 / 315 | 0 | 0 |
| offline-1280×900-07 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 概览态 | 示例折线图 | 概览页签 | 28 / 259 | 0 | 0 |
| offline-1280×900-08 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 探索态（画布聚焦 + 方向键选中 + 空格钉住） | 示例折线图 | 探索页签 | 28 / 260 | 0 | 0 |
| offline-1280×900-09 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 提问态（预设问答 + 输入框提问） | 示例折线图 | 提问页签 | 28 / 300 | 0 | 0 |
| offline-1280×900-10 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 核验态 | 示例折线图 | 核验页签 | 31 / 342 | 0 | 0 |
| offline-1280×900-11 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 概览态 | 示例饼图 | 概览页签 | 28 / 266 | 0 | 0 |
| offline-1280×900-12 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 探索态（画布聚焦 + 方向键选中 + 空格钉住） | 示例饼图 | 探索页签 | 28 / 267 | 0 | 0 |
| offline-1280×900-13 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 提问态（预设问答 + 输入框提问） | 示例饼图 | 提问页签 | 28 / 307 | 0 | 0 |
| offline-1280×900-14 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 核验态 | 示例饼图 | 核验页签 | 31 / 324 | 0 | 0 |
| offline-1280×900-15 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 读屏接管概览（常驻状态区有播报 + 最近记录 3 条 + 设置） | 示例饼图 | 概览页签 / 设置 / 最近（有记录） | 28 / 266 | 0 | 0 |
| offline-1280×900-16 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 核验态（存在冲突：冲突列表 + 证据芯片 + 在图上定位） | 上传冲突柱状图 | 核验页签 / 冲突列表 | 32 / 375 | 0 | 0 |
| offline-1280×900-17 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 错误态（浅色配色）（role=alert 错误提示 + 重试/换一张/听示例） | 上传非图片文件 | 错误提示 | 32 / 391 | 0 | 0 |
| offline-1280×900-18 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 概览态（多系列：两条折线摘要（浅色配色）） | 多系列折线测试 | 概览页签 / 最近（有记录） | 27 / 273 | 0 | 0 |
| offline-1280×900-19 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 探索态（多系列：系列切换条 + ] 切到第 2 条线 + 方向键 + 空格钉住 + 状态区播报（浅色配色）） | 多系列折线测试 | 探索页签 | 29 / 317 | 0 | 0 |
| offline-1280×900-20 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 提问态（多系列：逐系列回答 + 点名第 2 条线 + 语音按钮与隐私说明（浅色配色）） | 多系列折线测试 | 提问页签 | 28 / 318 | 0 | 0 |
| offline-1280×900-21 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 核验态（多系列：冲突列表 + 证据芯片 + 定位按钮带系列名（浅色配色）） | 多系列折线测试 | 核验页签 / 冲突列表 | 32 / 348 | 0 | 0 |
| offline-1280×900-22 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 | 探索态（多系列：核验「在图上定位」钉住第 2 条线对应点（浅色配色）） | 多系列折线测试 | 探索页签 / 核验联动 | 29 / 317 | 0 | 0 |
| offline-1280×900 深色-23 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 深色 | 教程态（深色配色） | — | 入口 / 教程 / 设置 / 最近（空） | 24 / 155 | 0 | 0 |
| offline-1280×900 深色-24 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 深色 | 空闲态（深色配色） | — | 入口 / 设置 / 最近（空） | 22 / 129 | 0 | 0 |
| offline-1280×900 深色-25 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 深色 | 概览态 | 示例柱状图 | 概览页签 | 28 / 252 | 0 | 0 |
| offline-1280×900 深色-26 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 深色 | 探索态（画布聚焦 + 方向键选中 + 空格钉住） | 示例柱状图 | 探索页签 | 28 / 253 | 0 | 0 |
| offline-1280×900 深色-27 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 深色 | 提问态（预设问答 + 输入框提问） | 示例柱状图 | 提问页签 | 28 / 293 | 0 | 0 |
| offline-1280×900 深色-28 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 深色 | 核验态 | 示例柱状图 | 核验页签 | 31 / 315 | 0 | 0 |
| offline-1280×900 深色-29 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 深色 | 核验态（深色配色，存在冲突） | 上传冲突柱状图 | 核验页签 / 冲突列表 | 32 / 361 | 0 | 0 |
| offline-1280×900 深色-30 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 深色 | 错误态（深色配色）（role=alert 错误提示 + 重试/换一张/听示例） | 上传非图片文件 | 错误提示 | 32 / 377 | 0 | 0 |
| offline-1280×900 深色-31 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 深色 | 概览态（多系列：两条折线摘要（深色配色）） | 多系列折线测试 | 概览页签 / 最近（有记录） | 27 / 259 | 0 | 0 |
| offline-1280×900 深色-32 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 深色 | 探索态（多系列：系列切换条 + ] 切到第 2 条线 + 方向键 + 空格钉住 + 状态区播报（深色配色）） | 多系列折线测试 | 探索页签 | 29 / 303 | 0 | 0 |
| offline-1280×900 深色-33 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 深色 | 提问态（多系列：逐系列回答 + 点名第 2 条线 + 语音按钮与隐私说明（深色配色）） | 多系列折线测试 | 提问页签 | 28 / 304 | 0 | 0 |
| offline-1280×900 深色-34 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 深色 | 核验态（多系列：冲突列表 + 证据芯片 + 定位按钮带系列名（深色配色）） | 多系列折线测试 | 核验页签 / 冲突列表 | 32 / 334 | 0 | 0 |
| offline-1280×900 深色-35 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 深色 | 探索态（多系列：核验「在图上定位」钉住第 2 条线对应点（深色配色）） | 多系列折线测试 | 探索页签 / 核验联动 | 29 / 303 | 0 | 0 |
| offline-390×844-36 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 390×844 | 教程态（首次打开，30 秒上手） | — | 入口 / 教程 / 设置 / 最近（空） | 24 / 155 | 0 | 0 |
| offline-390×844-37 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 390×844 | 空闲态（无图，最近记录为空） | — | 入口 / 设置 / 最近（空） | 22 / 129 | 0 | 0 |
| offline-390×844-38 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 390×844 | 概览态 | 示例柱状图 | 概览页签 | 28 / 252 | 0 | 0 |
| offline-390×844-39 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 390×844 | 探索态（画布聚焦 + 方向键选中 + 空格钉住） | 示例柱状图 | 探索页签 | 28 / 253 | 0 | 0 |
| offline-390×844-40 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 390×844 | 提问态（预设问答 + 输入框提问） | 示例柱状图 | 提问页签 | 28 / 293 | 0 | 0 |
| offline-390×844-41 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 390×844 | 核验态 | 示例柱状图 | 核验页签 | 32 / 316 | 0 | 0 |
| offline-390×844-42 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 390×844 | 概览态 | 示例折线图 | 概览页签 | 28 / 259 | 0 | 0 |
| offline-390×844-43 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 390×844 | 概览态 | 示例饼图 | 概览页签 | 28 / 266 | 0 | 0 |
| offline-390×844-44 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 390×844 | 概览态（多系列：两条折线摘要（390×844 窄屏）） | 多系列折线测试 | 概览页签 / 最近（有记录） | 27 / 266 | 0 | 0 |
| offline-390×844-45 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 390×844 | 探索态（多系列：系列切换条 + ] 切到第 2 条线 + 方向键 + 空格钉住 + 状态区播报（390×844 窄屏）） | 多系列折线测试 | 探索页签 | 29 / 310 | 0 | 0 |
| offline-390×844-46 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 390×844 | 提问态（多系列：逐系列回答 + 点名第 2 条线 + 语音按钮与隐私说明（390×844 窄屏）） | 多系列折线测试 | 提问页签 | 28 / 311 | 0 | 0 |
| offline-390×844-47 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 390×844 | 核验态（多系列：冲突列表 + 证据芯片 + 定位按钮带系列名（390×844 窄屏）） | 多系列折线测试 | 核验页签 / 冲突列表 | 33 / 342 | 0 | 0 |
| offline-390×844-48 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 390×844 | 探索态（多系列：核验「在图上定位」钉住第 2 条线对应点（390×844 窄屏）） | 多系列折线测试 | 探索页签 / 核验联动 | 29 / 310 | 0 | 0 |
| offline-1280×900 语音不支持-49 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 语音不支持 | 提问态（语音输入不支持：按钮可发现/有可访问名称与隐私说明 + 点击降级提示） | 示例柱状图 | 提问页签 / 语音状态区 | 28 / 319 | 0 | 0 |
| offline-1280×900 语音 mock-50 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 语音 mock | 提问态（语音输入 mock：聆听中 aria-pressed=true + 状态区播报） | 示例柱状图 | 提问页签 / 语音状态区 | 28 / 318 | 0 | 0 |
| offline-1280×900 语音 mock-51 | 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 1280×900 语音 mock | 提问态（语音输入 mock：识别结果自动填入并提问 + 状态区回空闲） | 示例柱状图 | 提问页签 / 语音状态区 | 28 / 319 | 0 | 0 |

覆盖说明：教程（首次打开）、空闲态、三张示例图（柱状图 / 折线图 / 饼图）各自的概览 / 探索（画布聚焦、方向键选中、空格钉住）/ 提问（预设问答 + 输入框提问）/ 核验四个页签；设置面板与最近记录（空列表与 3 条记录）随整页扫描覆盖；桌面视口另扫描读屏接管模式下常驻 `role=status` 状态区有播报、上传改标签冲突图的核验冲突态（冲突列表 + 三路证据芯片 + 在图上定位）与错误态（`role=alert` + 重试 / 换一张 / 听示例）；深色配色重复教程、空闲、柱状图四页签、冲突核验与错误态；390×844 窄屏视口扫描教程、空闲、三张示例图概览与柱状图四页签。多系列折线场景在桌面浅色、桌面深色与 390×844 窄屏各走一遍：概览两条折线摘要 → 探索（系列切换条与可访问名称、`role=status` 当前系列、`]` 切到第 2 条线、方向键在当前系列内移动、空格钉住带系列信息）→ 提问（逐系列回答 + 点名第 2 条线 + 语音按钮存在/可访问名称/`aria-pressed`/隐私说明/状态区）→ 核验（冲突列表 + 证据芯片 + 定位按钮带系列名）→ 点击「在图上定位」切回探索并钉住第 2 条线对应点。语音输入场景（桌面 1280×900）分别扫描：移除 `SpeechRecognition` 后按钮可发现/有名称与隐私说明/点击给出降级提示且 `aria-pressed=false`；注入 mock 后聆听中 `aria-pressed=true` 与状态区播报、识别结果自动填入并提问后回到空闲。

## 4. 统计

### 4.1 总览

| 指标 | 数值 |
| --- | --- |
| 审计对象 | PWA（apps/web/dist） + 离线包（apps/web/dist-offline） |
| 扫描次数（整页 × 状态） | 102 |
| 通过规则（各次扫描通过规则数之和） | 2892 |
| 通过检查（各次扫描通过元素实例数之和） | 28766 |
| 违规规则数（去重） | 0 |
| 违规实例数 | 0 |
| — critical（阻断） | 0 |
| — serious（严重） | 0 |
| — moderate（中等） | 0 |
| — minor（轻微） | 0 |
| 待人工复核（incomplete）规则 / 实例 | 0 / 0 |
| 门禁结果（0 critical / 0 serious） | 通过 |
| axe-core 版本 | 4.14.1 |

### 4.2 按审计对象与影响级别

| 审计对象 | 扫描次数 | 通过规则 / 实例 | critical | serious | moderate | minor | 违规实例合计 | 待复核实例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PWA 构建（apps/web/dist，base=/chartear/） | 51 | 1446 / 14383 | 0 | 0 | 0 | 0 | 0 | 0 |
| 离线包（apps/web/dist-offline，单文件入口 /chartear.html） | 51 | 1446 / 14383 | 0 | 0 | 0 | 0 | 0 | 0 |

## 5. 当前违规明细

本次运行 0 条违规（critical / serious / moderate / minor 均为 0）。

### 5.1 待人工复核（incomplete，不计入违规）

本次运行无待人工复核项。

## 6. 历史违规与修复状态（v1.0 无障碍审计轮）

首次基线审计（修复前）发现的违规与待复核项及其处理结果如下；当前运行违规统计见 §4 / §5。

| 规则 id | 影响级别 | 选择器 | 摘要 | 修复状态 | 处理说明 |
| --- | --- | --- | --- | --- | --- |
| `scrollable-region-focusable` | serious（严重） | `.table-wrap` | Scrollable region must have keyboard access（390×844 核验态逐点数据表横向滚动区不可键盘聚焦） | 已修复 | 逐点数据表容器增加 role="region"、aria-labelledby="data-title"、tabIndex={0} 与 :focus-visible 描边，键盘可聚焦并横向滚动。 |
| `aria-prohibited-attr` | serious（严重） | `.src-chips` | aria-label attribute is not well supported on span elements with no valid role attribute（基线为 incomplete：冲突证据芯片容器） | 已修复 | 证据芯片容器 <span> 增加 role="group"，使 aria-label 合法且可被读屏聚合朗读；修复后规则通过、无 incomplete。 |
| `color-contrast` | serious（严重） | `.badge` | 深色配色「通过」徽章 #15803d on #0b1020 对比度 3.77:1（低于 4.5:1） | 已修复 | 状态色抽为 CSS 变量并在 prefers-color-scheme: dark 下改用浅色：pass=#86efac、warn=#fbbf24、fail=#fca5a5，均满足 ≥4.5:1；浅色配色保持原值。 |
| `color-contrast` | serious（严重） | `.badge` | 深色配色「有冲突」徽章 #b91c1c on #0b1020 对比度 2.92:1（低于 4.5:1） | 已修复 | 同上方状态色变量修复；深色 fail=#fca5a5 on #0b1020，浅色 fail=#b91c1c on #ffffff 保持 ≥4.5:1。 |
| `color-contrast` | serious（严重） | `th:nth-child(6)` | 390×844 核验态窄屏下 axe 无法判定第 6 列表头背景（基线为 incomplete：被滚动容器/粘性栏部分遮挡） | 已修复 | 表头 th 显式设置 background: var(--bg)，避免遮挡导致背景不可判定；表头文字 --fg on --bg 对比度 17.74:1，修复后规则通过、无 incomplete。 |

## 7. 结论与残留限制

- 自动化结果：102 次扫描，0 条违规（critical 0 / serious 0 / moderate 0 / minor 0），门禁通过。
- 仍需人工完成：VoiceOver（iOS Safari）/ TalkBack（Android Chrome）真机走查，以及 `docs/a11y-walkthrough.md` 第 2–4 节的 13 条屏幕路径与手势/键盘等价检查；人工走查完成前，任何文档都不得宣称「读屏验收通过」。
- 自动化审计只覆盖构建产物在无头 Chromium 中的 DOM/ARIA/样式语义；不验证系统语音（TTS）实际发声、Web Speech 听写权限流程与真实读屏软件的朗读体验；语音输入按钮/状态区通过移除构造器与 mock 识别器覆盖，不代表真实麦克风与厂商识别服务。
- 窄屏 390×844 为 Chromium 视口仿真，非真机；真机触摸手势与安全区仍需人工走查。
