# scripts

手册 §17 辅助脚本目录：

| 脚本 | 用途 | 状态 |
|---|---|---|
| `demo-ir.ts` | 构造最小 Chart-IR 并做 schema 与不变量检查（`pnpm demo:ir`） | 已可用 |
| `fetch-ocr-assets.mjs` | 准备 `apps/web/public/ocr`：从本地 `node_modules` 复制 Tesseract worker 与 wasm 核心，联网下载 `eng 4.0.0_fast` 与 `chi_sim 4.0.0_best` 语言包（`pnpm fetch:ocr`） | 已可用 |
| `bench-real.ts` | 拉起 Vite dev 与无头 Chromium，对 300 例合成集跑真实管线并写 `docs/bench.md` 与 `cases.json` 快照（`pnpm bench:real`） | 已可用 |
| `release.ts` | 打包 Release 资产（单文件 HTML、示例集、校验和） | W4 |
| `check-licenses.ts` | 校验依赖与模型许可，对照手册附录 C | W3 |
| `model-manifest.ts` | 生成/校验模型清单（名称、大小、sha256、许可） | W3 |

约定：脚本用 `tsx` 或纯 Node ESM 运行，不引入额外服务。
