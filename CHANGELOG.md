# 变更日志

本文件记录所有面向使用者的变更。格式依据 Keep a Changelog，版本遵循语义化版本。1.0.0 之前为预发布，不打 tag。

## [Unreleased]

### Added

- 英文版 README（`README.en.md`），与中文版 20 章结构一一对应；中文版与英文版首行均提供语言切换链接（`[简体中文](./README.md) | [English](./README.en.md)`）。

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
