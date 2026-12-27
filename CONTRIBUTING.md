# 贡献指南

## 开始之前

- 先读 [开发手册](./docs/handbook.md)，尤其是 §6 Chart-IR 规范与 §14 无障碍要求。
- 重要设计变更先写 ADR（`docs/adr/NNNN-*.md`），再改代码。

## 分支与提交

- 分支：**只维护 `main` 单一主干**；不建 `feat/*`、`fix/*`、`develop` 等工作分支，所有改动直接提交到 `main`。
- 提交：Conventional Commits，例：`feat(verify): 柱状图刻度线性自检`。
- 一次提交只做一件事；必须能过测试再推 `main`。

## 本地开发

```bash
pnpm i
pnpm dev          # http://localhost:5173
pnpm test         # vitest
pnpm bench        # 生成合成集并跑指标
pnpm e2e          # Playwright
pnpm build        # dist/
pnpm build:single # 单文件离线包
```

## 质量门禁

- TypeScript `strict`；ESLint + Prettier。
- 新功能必须带测试；核验规则必须有正例与反例。
- 无障碍：键盘可操作、焦点可见、屏幕阅读器语义完整；颜色不作为唯一信息载体（WCAG 2.2 AA）。
- 不新增服务器、账号、遥测、第三方私有 API；不引入 GPL/AGPL 依赖。

## 许可

提交即表示同意以 MIT（代码）与 CC BY 4.0（文档）授权。新增依赖须更新手册附录 C 的许可清单。
