# ADR-0004：降质鲁棒性、OCR 资源预算修订、离线包与浏览器 E2E

- 状态：已接受
- 日期：2026-12-28
- 决策者：项目组

## 背景

`1.0.0-alpha.4` 之后暴露五个缺口：

1. 合成集只有干净 SVG，倾斜、模糊、JPEG 压缩、低清、反光、偏色下的读数鲁棒性没有量化；故障图也只有 `label_mismatch` 与 `pie_sum` 两类。
2. OCR 资源 5 个文件约 19.9 MB（`chi_sim 4.0.0_best` 11.43 MB），超出手册 §21「OCR 模型 ≤ 15 MB」预算。
3. 单文件 `chartear.html` 不内联 OCR 资源，单独拷走只能降级为几何（无数值），离线分发不完整。
4. 浏览器 E2E 是本地脚本，未进 CI；CI 只做静态门禁。
5. Tier 1 VLM 生成步骤在无头 Chromium 卡死，尚无硬件 WebGPU 实测数据。

## 决策

1. **OCR 语言包默认 `chi_sim 4.0.0_fast`**（1.73 MB）：5 个文件合计约 9.7 MB，回到 15 MB 预算内。`CHARTEAR_CHI_SIM_MODEL=best pnpm fetch:ocr` 可切回 `4.0.0_best`（11.43 MB），`tessdata/.chi_sim-model` 戳文件在切换时触发自动重下。代价是合成集 1 例标签误读（`pie-025`「市场」→「市」），可接受。
2. **降质鲁棒性只对低质输入生效，干净图零回归**：
   - 倾斜纠偏（`apps/web/src/deskew.ts`）：剪切投影方差评分，墨迹只取中性深色像素（`chroma < 50 && lum < 185`），排除彩色柱/饼块与浅灰网格；±6° 粗搜 0.25°、细搜 0.05°；最佳分需 ≥ 0° 分 × 1.15 且 `|角度| ≥ 0.3°` 才旋转，否则不改图。无 DOM 环境返回 `null`。
   - 刻度一致集（`packages/ir/src/fuse.ts` `calibrateY`）：先枚举两两刻度的线性/对数假设，以像素残差 ≤ 2.5 px 取内点最多的假设重拟合 `fitAxis`，再走原有数值残差剔除。
   - 折线圆点抗糊（`packages/extract-geo/src/index.ts` `pickLinePoints`）：新增每列垂直厚度的局部中位数 `thickBase`，要求 `vThick ≥ 5 && vThick ≥ thickBase + 3`，避免模糊/JPEG 把整条线误当圆点导致点数膨胀。
   - 饼图融合取值（`fusePieChart`）：名称匹配（`|label − geo| ≤ 2`）时 `value` 取标签百分比而非几何小数（如 24.6），避免核验误报。
   - OCR 条件反锐化（`packages/extract-ocr/src/index.ts`）：拉普拉斯能量均值 `< 5.5` 才在放大后做 `unsharpCanvas(amount = 0.55)`；`amount = 1.0` 过锐会吃掉刻度，已回退。干净图实测 6.2–6.8，不触发。
3. **降质集 60 张**（`packages/bench/src/degraded.ts`）：`blur(1.2px) / rotate(3°) / jpeg(0.42) / lowres(55%) / glare / tint` 六种退化各 10 张，柱/折线/饼各 20 张且每种图型覆盖全部六种退化（`DEGRADATIONS[(i + t * 2) % 6]`），由 `scripts/bench-real.ts --suite degraded` 在无头 Chromium 现场施加并跑真实管线，写 `docs/bench-degraded.md` 与快照。降质集不注入故障，报告与 CLI 的「冲突检出召回」显示「不适用（无注入故障）」，图型细分列显示「—」；误报率以 60 张正常图为分母。合成集故障扩为四类：`label_mismatch`、`no_calibration`、`pie_sum`、`pie_transfer`。
4. **离线包**（`scripts/package-offline.ts` + `scripts/lib/zip.ts`）：`pnpm package:offline` = `pnpm build:single` + 复制 `dist-single/{chartear.html,ocr/,samples/}` 到 `apps/web/dist-offline/` + 写入 `README.txt`（ASCII 文件名，规避 macOS `unzip` 对 UTF-8 中文名的显示问题）+ 纯 JS 存储型 zip 生成 `apps/web/dist-offline.zip`（固定 DOS 时间 1980-01-01、UTF-8 文件名位 0x0800，不引第三方压缩依赖）。
5. **浏览器 E2E 入 CI**（`scripts/e2e.ts`，共享 `scripts/lib/chromium.ts` 的 `findChromium()`）：内置 `node:http` 静态服务器，`pnpm e2e` 映射 `apps/web/dist`（base `/chartear/`），`pnpm e2e:offline` 映射 `apps/web/dist-offline`（入口 `/chartear.html`）；无头 Chromium 依次验证三张示例图概览、规则问答与核验面板；`page.route` 拦截外网，可选 Tier 1 的 jsDelivr / HF 域只记数，其他外网请求或 `.error-box` / 页面异常即失败。CI 增加 `fetch:ocr`、`package:offline`、安装 `chromium-headless-shell`、两条 E2E、`bench:real` 与 `bench:degraded` 的 3 例冒烟，以及两份快照的离线复算。
6. **Tier 1 VLM 实测与边界**：有头 Chrome（macOS，Apple M5 Max，Metal-3 WebGPU）下 `loadWebGpuVlm` 18.45 s 完成、`describeChart` 单次推理 3.25 s，返回空读数（`{ readings: [] }`，通用提示词下输出未解析出 JSON）；无头环境 `model.generate` 仍会卡住并由 20 s 超时回退 Tier 0。结论：Tier 1 保持可选增强，不阻塞 Tier 0；提示词按 SmolVLM 模板细化留待后续。
7. **文档与报告同步**：`docs/bench.md`、`docs/bench-degraded.md` 由真实跑分重新生成；README 中英文、开发手册、THIRD-PARTY、`scripts/README.md` 同步版本与数据；`packages/bench` 的报告渲染与 CLI 摘要在无注入故障时输出「不适用（无注入故障）」。

## 影响

- 最终数据（`chi_sim 4.0.0_fast`）：合成集 300 例分类 100.0%、结构 99.7%、数值中位 0.0% / P90 0.0%、冲突召回 100.0%、误报 0.0%、问答 99.7%，单例中位 366 ms / P90 412 ms，1 例未通过；降质集 60 例分类 100.0%、结构 98.3%、数值中位 0.0% / P90 5.6%、问答 98.3%、误报 15.0%，13 例未通过（均为模糊/低清小字 OCR 误读）。
- 离线包 11 个文件 10.31 MB、zip 10.32 MB；单文件 222.46 kB（gzip 75.42 kB）；PWA 首屏 JS 214.98 kB（gzip 73.10 kB）；OCR 资源 5 个文件约 9.7 MB。
- 测试 20 个文件 94 条；E2E 两种形态均通过（非预期外网请求 0、页面异常 0）。
- 遗留：真实手机翻拍/透视未验证、降质集误报 15.0% 未达 ≤ 10% 目标、Tier 1 提示词未调优、读屏软件全流程与三设备 E2E 未做。
