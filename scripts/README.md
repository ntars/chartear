# scripts

手册 §17 规划的辅助脚本目录，随 W1–W4 逐步补齐：

| 脚本 | 用途 | 计划 |
|---|---|---|
| `release.ts` | 打包 Release 资产（单文件 HTML、示例集、校验和） | W4 |
| `check-licenses.ts` | 校验依赖与模型许可，对照手册附录 C | W3 |
| `model-manifest.ts` | 生成/校验模型清单（名称、大小、sha256、许可） | W3 |

约定：脚本用 `tsx` 运行，纯 Node API，不引入额外服务。
