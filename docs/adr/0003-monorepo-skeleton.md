# ADR-0003：Monorepo 骨架与工具链约定

- 状态：已接受
- 日期：2026-12-28
- 决策者：项目组

## 背景

手册 §11、§16、§17 规定了仓库结构与技术栈（pnpm workspace、Vite + Preact + TypeScript strict、Vitest、ESLint + Prettier、Chart-IR 契约）。阶段 0 需要一套**立刻可跑、可测、可构建**的骨架，同时不把尚未实现的功能伪装成已完成。

## 决策

1. **workspace 结构**照手册 §17：`apps/web`（`@chartear/web`，private）+ 8 个 `packages/*`（`@chartear/ir|verify|narrate|extract-geo|extract-ocr|extract-vlm|media|bench`）；全部版本 `1.0.0-alpha.0`。
2. **包直接导出 TS 源码**：`package.json` 的 `exports` 指向 `./src/index.ts`，由 Vite / Vitest 消费；发布用的构建（dist/、d.ts）到 v1.0 发 npm 时再补。

   - 好处：零构建、单测直接跑源码；坏处：Node 直接 `import` 需要 tsx（仅 bench CLI 使用）。
3. **单一根 tsconfig**：`tsconfig.base.json` 提供 strict 与 `paths`（`@chartear/*` → `packages/*/src/index.ts`）；根 `tsconfig.json` 统一 typecheck；每个包保留一份 `extends` 用的 `tsconfig.json` 供编辑器。暂不用 project references。
4. **TypeScript 固定 `^6.0.3`**：npm 最新为 7.x，但 `typescript-eslint@8.77` 的 peer 为 `>=4.8.4 <6.1.0`；等 typescript-eslint 支持 TS 7 再升。
5. **pnpm 12 的构建许可**：pnpm 12 默认拦截依赖构建脚本，`pnpm-workspace.yaml` 中 `allowBuilds: { esbuild: true }`；包管理器固定 `pnpm@12.31.0`（`packageManager` 字段），用 `corepack enable` 提供 shim。
6. **Chart-IR 先落地**：`packages/ir` 用 zod 4 `strictObject` 实现手册 §12 全部类型 + `checkInvariants()`（ticks 单调、index 连续）+ `parseChartIR()`；这是唯一已有真实实现的包，其余包为有类型、有契约的 **TODO 桩**（调用时抛 `TODO(<pkg>): ... 见手册 §X`），并只为桩的契约写冒烟测试。
7. **前端骨架**：Vite 8 + `@preact/preset-vite` + Preact 11；页面只展示入口骨架与可访问性基线，按钮禁用并明示「阶段 0 骨架」。
   - 常规构建：`base=/chartear/`（GitHub Pages 子路径），启用 `vite-plugin-pwa`（预缓存、manifest）；
   - 单文件构建：`vite build --mode single` → `apps/web/dist-single/chartear.html`（`vite-plugin-singlefile({ outputFileName })`），不启用 PWA 插件；
   - `public/samples/{bar,line,pie}.svg` 为自制示例图（MIT）。
8. **暂缓的项**：Playwright/e2e（手册排期 W3）、CI workflow、`scripts/` 下的具体脚本。三者列入 W1–W4 待办，不在骨架里放占位命令以免 `pnpm e2e` 之类看起来可用却跑不通。
9. **质量门禁**：`pnpm typecheck` / `pnpm lint` / `pnpm test` / `pnpm format:check` / `pnpm build` / `pnpm build:single` 均在本地通过。

## 影响

- 新成员 `pnpm i && pnpm test` 即可验证环境；`pnpm dev` 看到入口骨架。
- 每实现一个模块时，把对应 TODO 桩替换为实现并补真实测试；测试数量从冒烟转向行为（W1 起）。
- 依赖升级注意：TypeScript 受 typescript-eslint 约束；Vite 8（Rolldown）下 `vite-plugin-singlefile` 2.3.4 已实测可用。
