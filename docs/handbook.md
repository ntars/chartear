# 听图 · ChartEar 开发手册

> 版本 v0.1 · 2026-12-27 · 项目代号 `chartear` · 手册负责人：开发队长
> 参赛：Hackbridge × neXus AI Hackathon 2027 · 赛道 04 语音与多模态
> 一句话：**把一张图表变成可听、可摸、可问、可核验的结构化对象——纯浏览器运行，无服务器、无安装、无硬件门槛。**

---

## 0. 命名与标识

| 项 | 值 | 说明 |
|---|---|---|
| 中文名 | **听图** | 用户第一眼就懂：听一张图 |
| 英文名 | **ChartEar** | Chart + Ear，读音 `chart-ear` |
| 仓库 / 组织 | `chartear` | 2026-12-27 查：`github.com/chartear` 与 npm `chartear` 均为空 |
| npm 包 | `@chartear/ir`、`@chartear/verify`、`@chartear/narrate` | 内核 MIT 开源，供第三方嵌入 |
| 备用名 | 声图 / Soniplot、Sonigraph、PlotVoice | 中文商标未查，注册前先查 |
| 禁用 | `tingtu` | `github.com/tingtu` 已被占（npm 空） |

许可：**全仓 MIT**（文档 CC BY 4.0）。模型权重沿用各自许可（见 §9）。

---

## 1. 定位

**问题**：图表承载了数据与论证，但对视障用户来说是一张“没有文字的图”。现有工具（Seeing AI、Lookout、Be My Eyes 等）只能“一次性描述”，不能逐点探索、不能追问、不能说明“这个数为什么可信”。

**方案**：上传一张图 → 3 秒内语音读懂整体 → 手指在图上滑动，用音高/立体声/振动感受结构与数值 → 停下即播报当前点 → 语音/文字追问 → 系统对自身提取结果做**多路交叉核验**，主动报出冲突与不确定。

**一句话给评委**：**图表的屏幕阅读器**。

**三条不可让步的原则**
1. **不挑设备**：无服务器、无账号、无安装、无 GPU 要求；纯浏览器，最低档不用大模型也能完整工作。
2. **先说整体再讲局部**：先概览后探索，尊重用户自主选择，不做“AI 替你下结论”。
3. **可信可核验**：每个数字都带来源、方法与置信度；冲突要明说，不猜、不圆场。

---

## 2. 用户与场景

| 角色 | 场景 | 关键诉求 |
|---|---|---|
| 视障大学生 | 教材/论文里的柱状图、折线图、饼图 | 先知道图讲什么，再能逐点读数和比较 |
| 视障职场人 | 财报、汇报材料里的图表 | 能问“同比多少”“最高是哪年” |
| 低视力老人 | 手机上的健康数据、账单图 | 大触控区、语速可调、操作只有“滑”和“说” |
| 老师/志愿者（陪跑） | 需要一份可读的核验报告 | 能看懂系统哪里不确定 |

**不做**：地图、数学公式、流程图、工程图、3D 图（v1 不支持，页面明说）。

---

## 3. 产品形态（无服务器）

| 交付物 | 形态 | 说明 |
|---|---|---|
| 主产品 | **静态 PWA**（Vite 构建，部署 GitHub Pages / Cloudflare Pages） | 扫码/点链接即用；可“添加到主屏” |
| 离线包 | **单文件 HTML**（vite-plugin-singlefile）+ 可选模型目录 | 拷 U 盘/内网共享/完全离线 |
| 嵌入件 | `<chart-reader>` Web Component + RESTless JS API | 课件、题库、图表网站一行引入 |
| 内核 | npm 包：`@chartear/ir`、`@chartear/verify`、`@chartear/narrate` | MIT，第三方可单用 |
| 资产托管 | 模型、字体、示例图走静态 CDN（Hugging Face / ModelScope / Cloudflare R2 免费额度） | **不是服务器，零运维** |

**硬约束**：零后端、零账号、零 API Key、零费用；**图片不出设备**；断网可用（首次加载后）。

**隐私文案（页面原话）**：所有识别、核验与语音都在你的浏览器里完成；图片不上传、不保存、不用于训练。

---

## 4. 体验流程与交互规范

### 4.1 主流程
```
打开 → （首次 30 秒教程：摸一摸、听一听）
     → [拍照/上传/示例]
     → 首句播报（≤3s）：图类型 + 主题 + 最大/最小/趋势
     → 探索（手指在图上滑动）
     → 提问（语音按钮 / 系统听写 / 预设问句）
     → 核验（随时可听："这张图有 1 处不确定"）
     → 可导出/分享「无障碍图表说明」（JSON + 可读 HTML）
```

### 4.2 屏障自由交互（借鉴 PictureSensation 范式）
- 不做必须“看见”才能点的按钮；**所有操作可用双指手势 + 语音完成**：
  - 双指左/右滑：切换模式（概览 → 探索 → 提问 → 核验），播报模式名
  - 双指下滑：打开相册/最近记录
  - 单指在图上滑动：探索；**停 450ms 自动播报当前点**；轻点：钉住详情；长按 1s：重听核验
  - 轻点屏幕任意处：打断当前播报（barge-in）
- 控件 ≥ 44×44px；焦点顺序线性；状态用 `aria-live="polite"` 播报。
- 语音通道二选一：调 **系统 TTS**（`speechSynthesis`，iOS/Android 本机语音）或交给读屏接管（设置里开关）；语速 0.8–2.0。

### 4.3 首次教程（必须做）
30 秒，用一张 3 根柱的示例图教会“滑 = 听高低、停 = 读数字、点 = 钉住”。可跳过、可重播。

---

## 5. 系统架构（全部在浏览器内）

```
┌────────────────────────────── 浏览器 / PWA ──────────────────────────────┐
│  UI 层       上传/相机 · 探索画布 · 问答 · 核验面板 · 设置               │
│  交互层      手势(Swipe/Dwell) · WebAudio(音高/声像) · Vibration · TTS    │
│  叙述层      narrate：模板 NLG（概览/点/比较/问答）                       │
│  核验层      verify：规则引擎 + 置信度 + 冲突定位                          │
│  中间表示    Chart-IR（zod schema，一切模块只认它）                       │
│  提取层      A 几何(OpenCV.js) ──┐                                        │
│              B OCR(RapidOCR onnx) ┼─→ 融合与刻度标定                      │
│              C VLM(可选，WebGPU，Tier1) ──┘                               │
│  存储        Cache Storage / OPFS（模型、历史仅本机）                     │
└──────────────────────────────────────────────────────────────────────────┘
   静态资产：模型(CDN/R2) · 示例图 · 字体 · 文档      无任何自有后端
```

**关键设计**：A/B/C 三路互不依赖；**Tier 0 = A+B+规则** 就必须完整可用；C 只是增强。

---

## 6. Chart-IR 规范（v0.1）

所有模块的契约。`packages/ir/src/schema.ts`（zod → TS 类型）。

```ts
export type ChartType = "bar" | "line" | "pie" | "unknown";

export interface TextField { text: string; source: "ocr" | "vlm"; confidence: number; }

export interface Tick { value: number; label: string; pixel: number; }

export interface AxisIR {
  label?: TextField;
  unit?: TextField;
  kind: "category" | "linear" | "log" | "time";
  ticks: Tick[];
  calibrated: boolean;            // 是否完成像素↔数值标定
  calibSource?: "ticks" | "gridline" | "ocr" | "vlm";
}

export interface PointIR {
  index: number;
  label?: string;                 // 类目名 / 年份
  value: number | null;           // 融合后的最优值
  valueText?: string;             // 图上原文（可能被遮挡）
  pixel: { x: number; y: number };// 归一化 0..1
  source: "geometry" | "ocr" | "vlm" | "fused";
  confidence: number;             // 0..1
  flags?: string[];               // e.g. "ocr_missing","vlm_geometry_mismatch"
}

export interface SeriesIR {
  id: string;
  name?: string;
  kind: "bar" | "line" | "pie" | "point";
  points: PointIR[];
}

export interface Conflict {
  target: { seriesId?: string; pointIndex?: number };
  kind: "value_mismatch" | "tick_irregular" | "sum_mismatch" | "pie_sum"
      | "ocr_lowconf" | "no_calibration" | "vlm_only";
  sources: { path: string; value: string | number | null }[];
  messageToUser: string;          // 给用户听的一句话，不堆术语
  resolution: string;             // 系统采信了谁、为什么
}

export interface CheckResult { id: string; name: string; passed: boolean; detail: string; }

export interface VerificationReport {
  status: "pass" | "warn" | "fail";
  checks: CheckResult[];
  conflicts: Conflict[];
  overallConfidence: number;
}

export interface ChartIR {
  version: "0.1";
  id: string;
  source: { imageHash: string; width: number; height: number };
  chartType: ChartType;
  typeConfidence: number;
  title?: TextField;
  xAxis?: AxisIR;
  yAxis?: AxisIR;
  series: SeriesIR[];
  unsupported?: string[];
  verification: VerificationReport;
}
```

**示例（节选）**
```json
{
  "version": "0.1",
  "chartType": "bar",
  "title": { "text": "2020–2024 年营收（亿元）", "source": "ocr", "confidence": 0.93 },
  "yAxis": { "kind": "linear", "calibrated": true, "calibSource": "ticks",
             "ticks": [{ "value": 0, "label": "0", "pixel": 0.92 },
                       { "value": 50, "label": "50", "pixel": 0.08 }] },
  "series": [{ "id": "s0", "name": "营收", "kind": "bar", "points": [
    { "index": 2, "label": "2022", "value": 32, "pixel": { "x": 0.55, "y": 0.42 },
      "source": "fused", "confidence": 0.6, "flags": ["ocr_missing"] } ] }],
  "verification": { "status": "warn", "overallConfidence": 0.81,
    "conflicts": [{ "target": { "pointIndex": 2 }, "kind": "ocr_lowconf",
      "sources": [{ "path": "B.geometry", "value": 32 }],
      "messageToUser": "2022 年的标签被遮住了，我按坐标轴量出来是 32，把握六成。",
      "resolution": "geometry(calibrated) 采信，vlm 读数与几何一致但无原文佐证" }] }
}
```

---

## 7. 三路提取

### A 路 几何（主判据，Tier 0）
1. 预处理：灰度、二值化、去摩尔纹、倾斜校正、长边限 1024px。
2. 图表区定位：找主坐标轴（最长直线对）、绘图区 bbox、标题区。
3. 类型判定：柱（等宽竖矩形 ≥3）、折线（折线连通域）、饼（圆/扇区）——规则 + 小 ONNX 分类器兜底。
4. 元素定位：柱 bbox（轮廓/投影峰值）、折线点（曲率/端点/等距 x）、饼扇角度（半径扫描）。
5. 刻度标定：先读 y 轴刻度线/网格线像素，再与 OCR 刻度数字配对 → 线性/对数回归 → `y_value = f(pixelY)`；x 轴同理（类目时用等距）。

### B 路 OCR（Tier 0）
- 引擎：RapidOCR（PP-OCRv5 onnx，`onnxruntime-web` WASM）；降级 Tesseract.js。
- 目标：标题、轴标签、单位、刻度数字、图例、数据标签、脚注。
- 输出带 bbox + 置信度；对数字做正则校验（含 `%`、`万`、`亿`、千分位）。

### C 路 VLM（Tier 1，可选增强）
- 引擎：transformers.js（WebGPU）加载量化模型（SmolVLM-500M / Moondream / Qwen2.5-VL-3B q4）。
- 只做三件事：①图表类型与主题摘要 ②轴语义/单位 ③对 B 路缺失的点给“粗读数”（标 `source:"vlm"`，置信度上限 0.6）。
- **严禁**：VLM 结果直接覆盖 A/B；必须进核验层。

### 融合
- 每个点：`geometry(标定后) > ocr 数据标签（高置信） > vlm`；两路一致 → `confidence += 0.1`；不一致 → 记冲突并取几何。
- x 类目对齐：按像素 x 排序，OCR 标签就近匹配。

---

## 8. 核验规则与置信度

### 8.1 规则清单（`packages/verify`）
| 规则 | 判据 | 失败时 |
|---|---|---|
| `axis_linear` | 刻度像素间距 CV ≤ 3%，或残差 R² ≥ 0.98 | 尝试 log/时间轴；仍失败 → `tick_irregular`，标定降级 |
| `value_agree` | A vs C 相对误差：柱 ≤5%、折线 ≤8%、饼 ≤5 个百分点 | `value_mismatch`，采信几何，置信度 × 0.5 |
| `data_label_agree` | 图上标签数 vs 几何值 误差 ≤2% | 标签不可信，标 `ocr_lowconf` |
| `stacked_sum` | 堆叠柱各段之和 = 标注总值（±5%） | `sum_mismatch` |
| `pie_total` | 扇区占比之和 100% ±2 个百分点 | `pie_sum` |
| `monotonic_time` | 时间轴单调递增 | 标 `tick_irregular` |
| `point_count` | series 点数 = 柱数/折点数 | `value_mismatch`，告警 |
| `no_calibration` | 刻度缺失/不可读 | 置信度上限 0.45，提示“建议换更清晰的图” |

### 8.2 置信度
```
base = geometry(calibrated) ? 0.85 : 0.45
       ocr_digit : 0.80 × ocrConf
       vlm       : 0.60（上限）
agree(≥2 路在容差内)  : +0.10
disagree              : × 0.50
overall = 1 - Π(1 - conf_i)（按点聚合，上限 0.95）
```

### 8.3 给用户的话术
- 只说人话：“2022 年的数字被遮住了，我按坐标轴量出来是 32，把握六成。”
- 永不静默：有冲突就播“这张图有 N 处不确定，按核验键听详情。”
- 核验面板：每点一行 + 三路芯片（绿=一致/黄=单路/红=冲突）。

---

## 9. 分档与模型

```ts
export function detectTier(): "tier1" | "tier0" {
  const gpu = (navigator as any).gpu;
  const mem = (navigator as any).deviceMemory ?? 4;   // GB
  return gpu && mem >= 4 ? "tier1" : "tier0";          // 首帧探测失败则强制 tier0
}
```

| 档 | 需要什么 | 提供什么 | 首次体积 |
|---|---|---|---|
| **Tier 0**（保底，必须完整） | 任意浏览器 + WASM | OCR + 几何 + Chart-IR + 规则核验 + 模板播报 + 探索 + 规则问答 | 运行时 ≤ 6MB；无模型下载 |
| Tier 1 | WebGPU + 内存 ≥4GB | 加 VLM：主题、轴语义、难题粗读 | 0.2–2GB，懒加载、语音报进度、可取消 |
| Tier 2 | 桌面/旗舰 | 3B–7B 量化 VLM | 不纳入 25 天 |

**候选模型**（全部要记录 LICENSE 并复核）：SmolVLM-500M-Instruct（Apache-2.0）、Moondream2（Apache-2.0）、Qwen2.5-VL-3B-Instruct（Apache-2.0）、Florence-2-base（MIT，做检测/定位辅助）；OCR：PP-OCRv5 onnx / RapidOCR（Apache-2.0）、Tesseract.js（Apache-2.0）。

**Tier 0 不用大模型也能“问答”**：规则问答走 Chart-IR——意图（极值/比较/趋势/求和/某点/异常）→ 查 IR → 模板生成；覆盖率目标：常见 10 类问句 ≥90%。

---

## 10. 技术栈

| 层 | 选型 | 许可 | 备注 |
|---|---|---|---|
| 构建 | Vite + TypeScript（strict） | MIT | `vite-plugin-pwa`、`vite-plugin-singlefile` |
| UI | Preact + 原生 CSS（或 SolidJS） | MIT | 不引大 UI 库 |
| 几何 | OpenCV.js（按需裁剪）或自写 Canvas | Apache-2.0 | 只打包用到的 |
| OCR | onnxruntime-web + PP-OCRv5 onnx | MIT / Apache-2.0 | worker 内跑，主线程不卡 |
| VLM | @huggingface/transformers（WebGPU） | Apache-2.0 | 仅 Tier 1 懒加载 |
| 存储 | Cache Storage + OPFS + IndexedDB | — | 模型、历史仅本机 |
| 测试 | Vitest + Playwright | MIT | 合成集回归 + 三设备 E2E |
| 质量 | ESLint + Prettier + lefthook | MIT | 提交前 lint+test |

---

## 11. 仓库结构与命令

```
chartear/
├─ apps/web/                 # PWA
│  ├─ src/{ui,explore,qa,verify,settings}/
│  └─ public/samples/        # 示例图（自制，MIT）
├─ packages/
│  ├─ ir/                    # Chart-IR schema + zod
│  ├─ verify/                # 规则引擎 + 置信度 + 冲突
│  ├─ narrate/               # 模板 NLG（zh）
│  ├─ extract-geo/           # A 路
│  ├─ extract-ocr/           # B 路（worker）
│  ├─ extract-vlm/           # C 路（Tier1）
│  ├─ media/                 # 音高/声像映射、haptics、tts
│  └─ bench/                 # 合成集生成器 + 指标脚本
├─ docs/                     # 本手册、ADR、评测报告
├─ scripts/                  # release、singlefile、模型清单校验
└─ LICENSE (MIT)
```

```bash
pnpm i
pnpm dev            # 本地 http://localhost:5173
pnpm test           # vitest
pnpm bench          # 生成合成集并跑指标 → bench/report.md
pnpm e2e            # playwright 三设备
pnpm build          # dist/
pnpm build:single   # dist/chartear.html 单文件
```

分支：**只维护 `main` 单一主干**；不建 `feat/*`、`fix/*`、`develop` 等工作分支，所有改动直接提交到 `main`。提交：Conventional Commits（`feat(verify): ...`）。ADR 放 `docs/adr/NNNN-*.md`（重要决策必写）。

---

## 12. 模块接口

```ts
// packages/extract-geo
export function extractGeometry(img: ImageBitmap): Promise<GeoResult>;
// GeoResult: { chartType, plotBox, bars[], points[], slices[], axisPixels }

// packages/extract-ocr
export function runOcr(img: ImageBitmap): Promise<OcrResult>;   // worker 调用

// packages/extract-vlm
export function describeChart(img: ImageBitmap, md: ModelHandle): Promise<VlmResult>;

// packages/ir
export function fuse(a: GeoResult, b: OcrResult, c?: VlmResult): ChartIR;

// packages/verify
export function verify(ir: ChartIR): VerificationReport;

// packages/narrate
export function overview(ir: ChartIR): string;         // 首句
export function point(ir: ChartIR, s: number, i: number): string;
export function answer(ir: ChartIR, q: string): { text: string; cites: number[] };
```

事件总线：`bus.emit("ir:ready")`、`"verify:conflict"`、`"tts:start"` …… UI 与媒体层解耦。

---

## 13. 声音与触觉映射（`packages/media`）

| 维度 | 映射 | 备注 |
|---|---|---|
| 数值（y） | 音高：`60 + 40 * normalize(y)`（MIDI 60=C4 → 100=E7，对数感） | 柱=持续音，折线=连续滑音 |
| 横向位置（x） | 立体声 pan + 类目计数“第 3 根，2022 年” | 滑入新柱时先报标签 |
| 命中 | `navigator.vibrate(15)`；无振动 → 220Hz 短脉冲 | iOS 无 Vibration API，需降级 |
| 边界 | 绘图区边缘双短脉冲 | 帮助“摸到边” |
| 停住 | Dwell 450ms 触发播报；同一目标 1.2s 内不重复 | 抬手重复最后一点 |
| 音色 | 主音正弦+微分音，避免与语音冲突（语音时 ducking -12dB） | |

**公共接口**：`createExplorer(canvas, ir, {audio, haptics, onHover})`；测试用 `FakeAudio` 断言事件序列。

---

## 14. 无障碍要求（做得起就写进验收）

- WCAG 2.2 AA：对比度、焦点可见、焦点顺序、无键盘陷阱、`prefers-reduced-motion` 可关动效。
- 语义：`role="img"` 提供替代文本；探索画布 `role="application"` + 完整键盘路径（方向键/Enter/Space）。
- 读屏实测：**iOS VoiceOver + Android TalkBack 全流程走查**（清单见 `docs/a11y-walkthrough.md`）。
- 语音规范：语速可调；先“是什么”再“数字”；单位必读；不念分数与术语（“三路一致”改“三个方法都同意”）。
- 错误恢复：所有失败都有语音提示 + “重试/换一张/听示例”三个出口。

---

## 15. 评测体系（`packages/bench`）

**数据集**
1. 合成集（主）：matplotlib 生成柱/折线/饼共 300 张，随机刻度、配色、字号、中文标签、遮挡/缺标签的“故障图” 60 张（用于冲突检出）。
2. 公开集（辅）：ChartQA（问答子集 200 题）、PlotQA（数值误差抽样 100 张）。
3. 真机样本：10 张手机翻拍的屏幕/纸质图（抖动、反光）。

**指标**
| 指标 | 定义 | 初赛目标 |
|---|---|---|
| 分类准确率 | 柱/折线/饼三分类 | ≥ 95% |
| 结构完全匹配率 | 系列数+点数+类型全对 | ≥ 85% |
| 数值相对误差 | 中位 / P90 | ≤ 3% / ≤ 8% |
| 冲突检出 | 注入故障的召回 / 误报率 | ≥ 80% / ≤ 10% |
| 问答准确率 | 规则问答（Tier0） | ≥ 90% |
| 首句时延 | 上传→TTS 起播（中端 Android） | ≤ 3s |
| 探索响应 | 滑动命中→声音变化 | ≤ 150ms |
| 首屏体积 | Tier0 资源传输 | ≤ 2MB（模型除外） |

**必须做对照实验**（02/04 评审都会问）：同一模型、同一批图，“有核验层 vs 无核验层”的数值错误率与冲突可解释率对比。

---

## 16. 性能与包体预算

- Tier 0 JS+WASM ≤ 2MB（gzip）；OCR 模型 ≤ 15MB 懒加载。
- 主线程零阻塞：OCR/几何全在 Worker；`OffscreenCanvas` 传给 Worker。
- 图片处理：长边 ≤ 1024px；相册压缩 quality 0.85；单次内存峰值 ≤ 256MB。
- 缓存：静态资源 SW 预缓存；模型按需进 OPFS；历史记录只存本机（IndexedDB，上限 20 条，可清空）。

---

## 17. 25 天排期（2026-12-28 → 2027-01-21）

| 周 | 日期 | 交付（DoD） |
|---|---|---|
| W1 | 12/28–1/3 | 脚手架+Chart-IR+示例图；**柱状图 Tier 0 全链路**（上传→OCR/几何→IR→首句 TTS）；探索原型能出声 |
| W2 | 1/4–1/10 | 折线/饼图；核验规则 v1 + 冲突面板；规则问答 6 类；设计 v1 文案 |
| W3 | 1/11–1/17 | Tier 1 VLM 懒加载（SmolVLM 或 Qwen2.5-VL-3B）；VoiceOver + TalkBack 全流程；合成集 300 张跑分；故障图召回 |
| W4 | 1/18–1/21 | 单文件离线包；三设备 E2E；数据报告；2′30″ Demo 视频；README+项目说明；**提交** |
| 现场 | 1/22–1/24 广州 | 现场联调、盲人用户远程连线、擂台演示、答辩 |

**DoD（每项必验）**：能演示、能复现、有数字、有测试、无待补 TODO。

**人员（3 人版 / 5 人版）**
- **A 前端与触觉交互**（PWA、探索画布、WebAudio、haptics、TTS、手势、无障碍标记）
- **B 视觉提取**（几何、OCR、刻度标定、VLM 适配）
- **C 验证与 IR**（Chart-IR、规则引擎、置信度、叙述）
- D 数据与评测（仅 5 人版）——合成集、指标、真机测试矩阵
- E 产品/队长（仅 5 人版）——用户访谈、Demo 视频、材料、现场

---

## 18. 参赛交付物

**初赛提交清单**
- `README.md`（问题、方案、演示 GIF、运行方式、指标、许可）
- 可访问链接（Pages）或单文件 `chartear.html`（放 Release）
- Demo 视频 2′30″（见下）
- 项目说明 1 页（痛点/创新/技术/数据/路线）
- 公开仓库（MIT）+ `docs/bench.md` 评测报告

**Demo 视频脚本**
| 时间 | 内容 |
|---|---|
| 0:00–0:20 | 痛点：视障学生面对论文里一张折线图，读屏只会念“image” |
| 0:20–0:35 | 上传 → 首句播报（图类型/主题/最高点） |
| 0:35–1:05 | 手指滑动探索：音高起伏 + 立体声 + 振动 + 停住读点 |
| 1:05–1:25 | 语音提问：“2021 到 2023 涨了多少？”→ 带来源回答 |
| 1:25–1:50 | **故意放一张坏图**（标签被遮/刻度异常）→ 核验层主动报冲突并解释采信谁 |
| 1:50–2:05 | **飞行模式**全流程复跑（证明无服务器无网络） |
| 2:05–2:30 | 数据：准确率/时延/故障检出；愿景与可信承诺 |

**评委必答（背下）**
1. 和 Seeing AI/Lookout 区别？→ 一次性描述 vs 可逐点探索/可追问/可验真。
2. 和 Highcharts sonification 区别？→ 那是作者手工做成可听；我们是任何截屏都能转，且带核验。
3. VLM 读错怎么办？→ 三路交叉：几何+OCR+VLM，规则判冲突，几何优先，置信度明示。
4. 低端机/无 WebGPU？→ Tier 0 不用大模型，OCR+几何+规则就完整可用。
5. 怎么保证离线？→ 纯静态页面，模型懒加载进 OPFS，飞行模式现场跑。
6. 隐私？→ 图片不出设备，无服务器无账号。
7. 数据哪来、真实吗？→ 合成 300 张 + ChartQA/PlotQA 抽样 + 真机翻拍，全部脚本开源可复现。
8. 核心创新点是？→ **可交互的图形探索 + 多路自核验并解释**，不是“多模态描述”。
9. 商业化/长期？→ MIT 开源内核 + 嵌入件；先冲学校与内容方接入。
10. 局限性？→ 仅 3 类图；手机翻拍反光仍会低置信；v1 无语音模型自研。

---

## 19. 风险与预案

| 风险 | 概率 | 影响 | 预案 |
|---|---|---|---|
| WebGPU 兼容差/驱动问题 | 中 | Tier1 不可用 | Tier1 永远可跳过；释放候选：SmolVLM-500M 走 WASM 极慢版也可演示 |
| 首次加载模型慢 | 高 | 体验差 | Tier0 不下载模型；进度语音播报；可取消；“仅基础模式”开关 |
| 低端机 OCR 慢 | 中 | 首句超 3s | 降采样到 768px；先出粗概览（柱数/极值）再精修 |
| iOS 无振动 API | 高 | 触觉缺失 | 音频短脉冲 + 声像替代；文档明示 |
| 图型不收敛 | 中 | 准确率低 | 页面明示“不支持”，示例图限定 3 类 |
| 考试/比赛网络差 | 中 | 演示翻车 | 单文件离线包 + 本地 server 兜底（同一构建） |
| 版权/许可 | 低 | 下架风险 | 模型/字体逐项登记 LICENSE；示例图自制 |
| 真实盲人用户约不到 | 中 | 缺用户证据 | 至少 1 位远程连线录屏；低视力/蒙眼代理测试并注明局限 |

---

## 20. 路线图

| 版本 | 时间 | 内容 |
|---|---|---|
| v0.1 参赛版 | 2027-01-21 | 3 类图、Tier0 完整、Tier1 可选 VLM、核验层、语音问答、离线单文件 |
| v0.2 beta | 赛后 30 天 | 6–10 类图（散点/面积/堆叠）、公式/表格初版、语音输入正式化、10 位盲人用户 |
| v1.0 | 赛后 90 天 | 嵌入组件 SDK、npm 内核发版、机构离线包、VoiceOver/TalkBack 无障碍审计报告 |

---

## 附录 A 术语

- **Chart-IR**：图表中间表示，所有模块的契约（§6）。
- **标定**：像素位置 ↔ 数值的换算关系（线性/对数/类目）。
- **Dwell**：手指停住 450ms 触发播报。
- **Tier 0**：不用大模型的保底档，WASM 即可运行。
- **冲突**：两路以上提取结果不一致，由核验层产出 `Conflict`。

## 附录 B 参考（诚实列出，答辩可用）

- PictureSensation（触屏 + 声音探索图像的研究原型，2016/2019）——手势范式来源
- Grafici Accessibili（帕多瓦大学，数学函数图的可听/触探索）
- Seeing AI / Microsoft Lookout / Be My Eyes / Envision——商业对标（一次性描述）
- Highcharts Accessibility（sonification 原生实现）
- ChartQA / PlotQA / DePlot / ChartOCR——图表理解评测与早期管线
- W3C WCAG 2.2 / WAI-ARIA 1.2——无障碍依据

## 附录 C 许可清单（每加一个依赖更新此表）

| 资产 | 许可 | 用途 | 记录日期 |
|---|---|---|---|
| 本项目代码/文档 | MIT / CC BY 4.0 | 全仓 | 2026-12-27 |
| OpenCV.js | Apache-2.0 | 几何 | 待补 |
| onnxruntime-web | MIT | OCR/VLM 运行时 | 待补 |
| PP-OCRv5 / RapidOCR onnx | Apache-2.0 | OCR | 待补 |
| Tesseract.js | Apache-2.0 | OCR 备选 | 待补 |
| SmolVLM-500M-Instruct | Apache-2.0 | Tier1 VLM | 待补 |
| Qwen2.5-VL-3B-Instruct | Apache-2.0 | Tier1 VLM | 待补 |
| Moondream2 | Apache-2.0 | Tier1 VLM 候选 | 待补 |
| Florence-2-base | MIT | 检测辅助候选 | 待补 |

---

*本手册随代码同仓（`docs/handbook.md`）；改版本必须改 §0 的版本号与变更记录。*
