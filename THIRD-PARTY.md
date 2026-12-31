# 第三方组件声明

> 本文件记录 ChartEar 使用的第三方组件、素材与许可证。与 README 第 6 章、第 19 章、第 20 章保持一致。

## 1. 项目自身声明

- 项目：听图 ChartEar（`ntars/chartear`）
- 著作权人：ChartEar contributors
- 年份：2026
- 许可证：MIT（SPDX：`MIT`），全文见 [LICENSE](./LICENSE)

## 2. 第三方组件清单

以下为根 `package.json`、`apps/web/package.json`、`packages/*/package.json` 中声明的直接依赖（2026-12-28 查 npm registry 的 `license` 字段）。版本约束以各 `package.json` 为准。

| 组件 | 版本约束 | 许可证 | 用途 | 版权方 |
| --- | --- | --- | --- | --- |
| zod | `^4.6.7` | MIT | Chart-IR 结构与字段校验 | Colin O'Donnell 等贡献者 |
| preact | `^11.3.0` | MIT | 前端 UI | Preact 贡献者 |
| vite | `^8.4.6` | MIT | 开发服务器与构建 | VoidZero 及 Vite 贡献者 |
| vite-plugin-pwa | `^2.0.0` | MIT | Service Worker 与 manifest | Anthony Fu 等贡献者 |
| vite-plugin-singlefile | `^2.3.4` | MIT | 单文件 HTML 构建 | Richard T. Knaggs |
| @preact/preset-vite | `^2.10.6` | MIT | Preact 的 Vite 预设 | Preact 贡献者 |
| typescript | `^6.0.3` | Apache-2.0 | 类型检查 | Microsoft Corporation |
| vitest | `^5.1.2` | MIT | 单元测试 | VoidZero 及 Vitest 贡献者 |
| eslint | `^10.17.0` | MIT | 代码检查 | OpenJS Foundation |
| typescript-eslint | `^8.77.0` | MIT | TypeScript 的 ESLint 规则 | typescript-eslint 贡献者 |
| prettier | `^3.10.3` | MIT | 代码格式化 | Prettier 贡献者 |
| tsx | `^4.23.16` | MIT | 运行 TypeScript 脚本 | tsx 贡献者 |
| playwright-core | `^1.66.1` | Apache-2.0 | 无头 Chromium 驱动真实管线评测（`pnpm bench:real` / `pnpm bench:degraded`）与浏览器 E2E（`pnpm e2e` / `pnpm e2e:offline`，仅开发/评测，不进产品包） | Microsoft Corporation |
| @guidepup/virtual-screen-reader | `0.36.0` | MIT | 虚拟读屏器冒烟（`pnpm check:screenreader`，无硬件按无障碍树遍历；仅 devDependency，用其自包含浏览器包注入页面，不进产品包；该包声明 `engines node >= 24`，仓库 Node 22 下 pnpm 仅提示引擎不匹配，实测脚本可跑） | Guidepup 贡献者 |
| axe-core | `^4.14.1` | MPL-2.0 | 自动化无障碍审计（`pnpm check:a11y`，按 WCAG 2.2 A/AA 规则扫描构建产物并生成 `docs/a11y-audit.md`；仅 devDependency，由审计脚本注入无头浏览器页面运行，不进产品包，未修改源码） | Deque Systems, Inc. |
| @types/node | `^26.6.12` | MIT | Node.js 类型定义 | DefinitelyTyped 贡献者 |
| tesseract.js | `^7.0.0` | Apache-2.0 | 浏览器内 OCR（Tier 0 B 路） | Tesseract.js 贡献者 |
| tesseract.js-core（经 `pnpm fetch:ocr` 下载） | `7.0.0`（simd-lstm） | Apache-2.0 | Tesseract WASM 核心 | Tesseract.js 贡献者 |
| tessdata_fast `eng`（经 `pnpm fetch:ocr` 下载） | `4.0.0_fast` | Apache-2.0 | 英文/数字识别语言包 | Tesseract OCR 贡献者 |
| tessdata_fast `chi_sim`（经 `pnpm fetch:ocr` 下载，默认） | `4.0.0_fast` | Apache-2.0 | 简体中文识别语言包（约 1.73 MB，OCR 资源 5 个文件合计约 9.7 MB）；`CHARTEAR_CHI_SIM_MODEL=best pnpm fetch:ocr` 可改选 `tessdata_best 4.0.0_best`（约 11.43 MB） | Tesseract OCR 贡献者 |
| @huggingface/transformers（运行时从 jsDelivr CDN 动态加载，不进产品包） | `3.8.1` | Apache-2.0 | Tier 1 VLM 浏览器推理（WebGPU） | Hugging Face, Inc. |
| SmolVLM-500M-Instruct（运行时从 HF 镜像下载并缓存于浏览器） | `HuggingFaceTB/SmolVLM-500M-Instruct`（q4 ONNX） | Apache-2.0 | Tier 1 侧读模型权重 | Hugging Face, Inc. |

## 3. 许可证原文附录

- Apache-2.0 组件：TypeScript（`typescript`）、playwright-core、tesseract.js、tesseract.js-core、tessdata_fast `eng`、tessdata_fast `chi_sim`（可切换 tessdata_best `chi_sim`）、@huggingface/transformers、SmolVLM-500M-Instruct。许可证全文见 <https://www.apache.org/licenses/LICENSE-2.0>；本项目未修改其源码。
- 其余直接依赖均为 MIT，许可证全文见 <https://opensource.org/license/mit>；本项目未修改其源码。
- `axe-core` 为 MPL-2.0，许可证全文见 <https://www.mozilla.org/MPL/2.0/>；仅作为开发依赖由审计脚本注入页面运行，不随产品包分发，本项目未修改其源码。

## 4. 修改声明

本项目未修改任何第三方组件的源码。构建产物中内联或预缓存的内容由上述工具生成。

## 5. 素材与数据来源声明

| 素材 | 来源 | 许可证 | 说明 |
| --- | --- | --- | --- |
| `apps/web/public/samples/bar.svg`、`line.svg`、`pie.svg` | 本项目自制 | MIT | 数据为虚构示例（营收、气温、费用结构），不代表真实统计 |
| `apps/web/public/ocr/*`（不入库，`pnpm fetch:ocr` 获取） | tesseract.js / tesseract.js-core / tessdata_fast（及可选的 tessdata_best）官方发布 | Apache-2.0 | OCR worker、WASM 核心与 `eng`（fast）+ `chi_sim`（默认 fast，可切换 best）语言包，原样分发 |
| `packages/bench/datasets/synthetic-300/cases.json` | 本项目脚本 `generateSyntheticCases()` 生成 | MIT | 300 张合成图的金标/预测/问答快照（含四类注入故障）；SVG 由种子 20261228 确定性生成 |
| `packages/bench/datasets/degraded-60/cases.json` | 本项目脚本 `generateDegradedTasks()` 与 `pnpm bench:degraded` 生成 | MIT | 60 张降质图（模糊/旋转/JPEG/低清/反光/偏色）的金标/预测/问答/耗时快照；退化由浏览器 Canvas 现场施加 |

## 6. 免责声明

本文件仅用于声明第三方组件与许可证信息，不构成法律意见。许可证义务的最终解释以各组件许可证原文为准；使用或分发本项目前，请自行确认适用法律与许可证要求。

## 7. 待确认事项

- 间接依赖（transitive dependencies）及其许可证尚未逐项枚举，待引入许可证检查脚本后补全；当前直接依赖中未发现 GPL/AGPL 或来源不明组件。
- `@huggingface/transformers@3.8.1` 与 `SmolVLM-500M-Instruct` 只在用户开启 Tier 1 时由浏览器从 CDN / HF 镜像加载，不随仓库或构建产物分发；离线环境不加载，Tier 0 不受影响。
- 除上述组件外，规划中的其它 VLM 候选（Moondream2、Qwen2.5-VL-3B-Instruct 等）尚未接入，接入时在本文件第 2 节补登并更新 [开发手册附录 C](./docs/handbook.md)。
