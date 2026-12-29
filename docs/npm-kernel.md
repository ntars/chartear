# 内核包独立安装与嵌入（1.0.0）

对应手册 §4.2 第 8 条「全仓 MIT，内核包可被第三方独立安装使用」与「嵌入件在空白 HTML 中一行可用」。

## 8 个 `@chartear/*` 包

| 包 | 作用 |
| --- | --- |
| `@chartear/ir` | Chart-IR v0.1 schema（zod）、不变量、融合与刻度重建 |
| `@chartear/verify` | 8 条核验规则 + 冲突话术 + 置信度聚合 |
| `@chartear/narrate` | 中文模板 NLG：概览、逐点、规则问答（10 类意图） |
| `@chartear/media` | 音高/声像映射、探索器、触觉常量 |
| `@chartear/extract-geo` | Canvas 像素几何提取（柱/折线/饼 + 倾斜估计） |
| `@chartear/extract-ocr` | Tesseract.js OCR 封装与定向复核辅助 |
| `@chartear/extract-vlm` | 可选 Tier 1 WebGPU VLM 懒加载与容错输出解析 |
| `@chartear/bench` | 合成/降质/透视压测集生成器与指标计算 |

## 打包（不污染仓库内源码入口）

```bash
pnpm pack:kernel    # scripts/pack-kernel.mjs → dist-npm/*.tgz（8 个，约 80 KB 合计）
```

脚本做的事：用 `tsc` 把每个包编成 ESM `dist/*.js + *.d.ts`（相对导入补 `.js` 扩展名）；在暂存目录把 `main/types/exports` 指向 `dist`、把 `workspace:*` 依赖替换为 `1.0.0`；`npm pack` 产出 `chartear-<name>-1.0.0.tgz`。仓库内 `packages/*/package.json` 的 `.ts` 入口保持不变，Vite/Vitest/tsx 照旧直接消费源码。

## 第三方独立安装 demo

`examples/npm-consumer/` 是一个不含任何仓库源码引用的空项目，只依赖三个 tarball：

```bash
cd examples/npm-consumer
npm install && npm start
```

实测输出（2026-12-29）：

```text
— Chart-IR 校验通过 —
图型： bar 标题： 2024 年季度销售额
— 核验 —
状态： pass 整体置信度： 0.95
规则通过： 8 / 8
— 播报 —
《2024 年季度销售额》是一张柱状图，共 3 根柱。最高是 Q2，55；最低是 Q1，30。整体从 Q1 的 30 升到 Q3 的 42。很有把握。
— 规则问答 —
问：最高的是哪一项？
答： 最高是 Q2，55。
```

## 尚未做的部分

- 未发布到公共 npm registry（需要 npm 账号与凭据；当前以 tarball 独立安装验证「可被第三方使用」）。发包时执行 `node scripts/pack-kernel.mjs` 后逐个 `npm publish dist-npm/*.tgz` 即可。
- `@chartear/extract-ocr` / `extract-vlm` 的浏览器运行时资源（Tesseract wasm、模型 CDN）仍由宿主页面提供，npm 包只给 JS 逻辑。

## 空白 HTML 一行嵌入

`examples/blank-embed.html` 全文只有一行：

```html
<iframe title="听图 ChartEar：图表可听、可摸、可问、可核验" src="./chartear.html" style="width:100vw;height:100vh;border:0" allow="microphone"></iframe>
```

把 `apps/web/dist-offline/` 里的 `chartear.html`（以及 `ocr/`、`samples/`，或直接放整个离线包目录）与这行 HTML 放在同一目录即可；也可把 `src` 换成在线地址 `https://ntars.github.io/chartear/`。

验证：`pnpm check:embed`（`scripts/check-embed.ts`，前置 `pnpm package:offline`）把离线包与示例页放进临时目录托管，无头 Chromium 打开后在 iframe 内点「示例柱状图」，断言概览出现、页面异常 0、非预期外网请求 0（可选 Tier 1 请求被拦截并静默回退）。

## `<chart-reader>` Web Component

`examples/chart-reader.js`（无依赖 ES module，约 110 行，导入即 `customElements.define("chart-reader", ...)`）把离线单文件包封装成可嵌入元素；示例页 `examples/chart-reader.html`：

```html
<script type="module" src="./chart-reader.js"></script>
<chart-reader src="./chartear.html" height="600" title="听图 ChartEar 图表阅读器"></chart-reader>
```

- 属性：`src`（离线包入口，默认 `./chartear.html`）、`height`（px，默认 640，同步为宿主内联高度）、`title`（iframe 可访问名称，默认「听图 ChartEar 图表阅读器」）；变化时同步到 Shadow DOM 内的 iframe。
- 事件（`bubbles` + `composed`，从元素冒泡）：`chartear-ready`（iframe 加载完成，`detail.src`）、`chartear-result`（分析完成，`detail = { type: "chartear:result", chartType, pointCount, summary, verification: { status, overallConfidence, conflictCount } }`）、`chartear-error`（失败，`detail = { type: "chartear:error", message }`）。结果由离线包内 `window.parent.postMessage` 发出（仅在嵌入形态发送，独立打开不发；`targetOrigin` 为 `"*"`，父页面无需与离线包同源；若宿主拦截或移走 iframe 则无事件）。
- 验证：`pnpm check:embed` 在同一轮里另开页面加载 `examples/chart-reader.html`，断言：Shadow DOM 存在、iframe `title` 为设定值、宿主高度 `height="600"` → 计算高度 600px、点示例柱状图后概览出现、收到 `chartear-result` 且 `chartType=bar` / `pointCount=5` / `summary` 含「柱状图」与「共 5 根」/ `verification.status=pass` / `overallConfidence=0.95` / `conflictCount=0`、页面异常 0、非预期外网请求 0。
- 口径：当前是「包装离线包的 Web Component」（Shadow DOM iframe + 属性 + 事件回传），不是把内核重写成组件内直接调用；宿主可用 CSS 覆盖边框/圆角/高度。
