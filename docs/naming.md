# 命名与元数据

> 本文件约定 ChartEar 的仓库名、仓库描述、话题标签与版本口径，保证 README 首屏、GitHub 仓库 About 与本文件三处一致。

## 1. 项目名称

| 项 | 值 | 说明 |
| --- | --- | --- |
| 中文名 | 听图 | 展示名，不进入仓库名 |
| 英文名 | ChartEar | Chart + Ear，读音 `chart-ear`；品牌名保留驼峰 |
| 仓库名 | `chartear` | 全小写，2–25 字符；2026-12-27 查 GitHub、npm、PyPI 均无同名占用 |
| npm 包前缀 | `@chartear/*` | `@chartear/ir`、`@chartear/verify`、`@chartear/narrate` 等 8 个包 |
| CLI / 嵌入件 | 暂无 CLI；规划中的 Web Component 标签为 `<chart-reader>` | 1.0.0 前不发布 |

## 2. 仓库描述（与 GitHub About 逐字一致）

```text
听图 ChartEar：纯浏览器图表阅读器，为视障用户把图表转成可听、可摸、可问、可核验的信息。 | ChartEar: a browser-only chart reader for blind users — sonified, haptic, queryable and cross-verified.
```

- 主语言为中文（48 字符），第二语言为英文（103 字符），均不超过 120 字符，合计不超过 350 字符。
- 三要素：是什么（纯浏览器图表阅读器）、给谁（视障用户）、产出（可听、可摸、可问、可核验的信息）。
- 不含换行、Markdown 与 Emoji。
- 核对命令：`gh repo view ntars/chartear --json description`。

## 3. 话题标签（18 个，英文小写）

> accessibility, a11y, assistive-technology, blind, low-vision, screen-reader, chart, chart-reader, data-visualization, sonification, haptics, pwa, offline-first, web-accessibility, typescript, preact, vite, mit-license

| 类别 | 标签 |
| --- | --- |
| 语言 | `typescript` |
| 领域 | `accessibility`、`data-visualization` |
| 形态 | `pwa`、`offline-first`、`web-accessibility` |
| 生态 | `vite`、`preact` |
| 场景 | `a11y`、`assistive-technology`、`blind`、`low-vision`、`screen-reader`、`chart`、`chart-reader`、`sonification`、`haptics`、`mit-license` |

只挂仓库内已存在的技术与能力；未接入 WebGPU VLM 前不挂 `webgpu`、`ai` 类标签。核对命令：`gh repo view ntars/chartear --json repositoryTopics`。

## 4. 语言版本

- 主语言为简体中文，`README.md` 为主版；英文版为 `README.en.md`，章节数、顺序、表格列数与代码块与主版一致。
- 两个版本首行均为语言切换链接，主语言在前：`[简体中文](./README.md) | [English](./README.en.md)`。
- 单侧修改 README 时须同步另一语言版本，并在 `CHANGELOG.md` 记录。
- 开发手册 `docs/handbook.md` 与其余法律/流程文档当前仅中文；英文版 README 中对这些文件的引用标注 `(Chinese)`。

## 5. 版本与分支

- 版本号 `1.0.0-alpha.0`（根 `package.json` 与各包一致），遵循语义化版本；`1.0.0` 之前不发布 tag。
- 分支只保留 `main` 单一主干，不建 `feat/*`、`fix/*`、`develop`。
- 变更记录见 [../CHANGELOG.md](../CHANGELOG.md)。

## 6. 三处一致性

修改仓库描述或话题时，同时改本文件第 2–3 节、README 首屏与 GitHub About，并在同一次提交中完成。
