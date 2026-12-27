# 贡献指南

## 开始之前

- 先读 [开发手册](./docs/handbook.md)，尤其是 §12 Chart-IR 规范、§14 核验规则与 §19 无障碍要求。
- 重要设计变更先写 ADR（`docs/adr/NNNN-*.md`），再改代码。
- 参与即表示遵守 [行为准则](./CODE_OF_CONDUCT.md)。

## 分支与提交

- 分支：**只维护 `main` 单一主干**；不建 `feat/*`、`fix/*`、`develop` 等工作分支，所有改动直接提交到 `main`。
- 提交：Conventional Commits，例：`feat(verify): 柱状图刻度线性自检`。
- 一次提交只做一件事；必须能过测试再推 `main`。

## 本地开发

```bash
corepack enable
pnpm install
pnpm dev          # http://localhost:5173
pnpm test         # vitest（当前 7 文件 / 16 测试）
pnpm typecheck    # tsc --noEmit
pnpm lint         # eslint
pnpm format:check # prettier 检查
pnpm demo:ir      # Chart-IR 最小示例
pnpm build        # apps/web/dist（PWA）
pnpm build:single # apps/web/dist-single/chartear.html（单文件离线包）
```

待建命令（按排期接入，当前不在 `package.json` 中）：`pnpm e2e`（W3–W4）、`pnpm bench` 的指标输出（CLI 骨架已存在，运行会提示未实现并退出 1）。

## 质量门禁

- TypeScript `strict`；ESLint + Prettier。
- 新功能必须带测试；核验规则必须有正例与反例。
- 无障碍：键盘可操作、焦点可见、屏幕阅读器语义完整；颜色不作为唯一信息载体（WCAG 2.2 AA）。
- 不新增服务器、账号、遥测、第三方私有 API；不引入 GPL/AGPL 依赖。
- 改动 Chart-IR 或核验规则时，同步更新 `docs/handbook.md` 与测试。
- 修改 `README.md` 时同步 `README.en.md`（20 章一一对应），并在 `CHANGELOG.md` 记录。

## 安全

漏洞请按 [SECURITY.md](./SECURITY.md) 私密上报，不要开公开 Issue。

## 许可

提交即表示同意以 MIT 许可证授权（与根目录 [LICENSE](./LICENSE) 一致）。新增依赖须更新 [THIRD-PARTY.md](./THIRD-PARTY.md) 与手册附录 C 的许可清单。
