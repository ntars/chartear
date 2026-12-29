/**
 * 第三方独立安装示例：只用 @chartear/ir / @chartear/verify / @chartear/narrate 的 npm 包，
 * 不 import 仓库内任何源码，走完 Chart-IR 校验 → 核验 → 播报 → 规则问答。
 *
 * 运行：先在仓库根 `node scripts/pack-kernel.mjs` 产出 dist-npm/*.tgz，再在本目录 `npm install && npm start`。
 */
import { ChartIRSchema, CHART_IR_VERSION } from "@chartear/ir";
import { overview, answer, presetQuestions } from "@chartear/narrate";
import { verify } from "@chartear/verify";

const text = (t) => ({ text: t, source: "ocr", confidence: 0.9 });
const tick = (value, label, pixel) => ({ value, label, pixel });

/** 一张 3 根柱的销售额小图（坐标归一化 0–1，纵轴 0–100）。 */
const baseIr = {
  version: CHART_IR_VERSION,
  id: "demo-bar-2024",
  source: { imageHash: "demo", width: 640, height: 400 },
  chartType: "bar",
  typeConfidence: 0.95,
  title: text("2024 年季度销售额"),
  xAxis: {
    kind: "category",
    ticks: [tick(0, "Q1", 0.25), tick(1, "Q2", 0.5), tick(2, "Q3", 0.75)],
    calibrated: true,
  },
  yAxis: {
    label: text("万元"),
    kind: "linear",
    ticks: [tick(0, "0", 0.85), tick(50, "50", 0.45), tick(100, "100", 0.05)],
    calibrated: true,
    calibSource: "ticks",
  },
  series: [
    {
      id: "s0",
      name: "销售额",
      kind: "bar",
      points: [
        {
          index: 0,
          label: "Q1",
          value: 30,
          valueText: "30",
          pixel: { x: 0.25, y: 0.61 },
          source: "fused",
          confidence: 0.9,
        },
        {
          index: 1,
          label: "Q2",
          value: 55,
          valueText: "55",
          pixel: { x: 0.5, y: 0.41 },
          source: "fused",
          confidence: 0.92,
        },
        {
          index: 2,
          label: "Q3",
          value: 42,
          valueText: "42",
          pixel: { x: 0.75, y: 0.51 },
          source: "fused",
          confidence: 0.9,
        },
      ],
    },
  ],
  verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.9 },
};

const ir = ChartIRSchema.parse(baseIr);
const report = verify(ir);
const fullIr = { ...ir, verification: report };

console.log("— Chart-IR 校验通过 —");
console.log("图型：", fullIr.chartType, "标题：", fullIr.title?.text);
console.log("— 核验 —");
console.log("状态：", report.status, "整体置信度：", report.overallConfidence.toFixed(2));
console.log("规则通过：", report.checks.filter((c) => c.passed).length, "/", report.checks.length);
console.log("— 播报 —");
console.log(overview(fullIr));
console.log("— 规则问答 —");
console.log("可问问题：", presetQuestions(fullIr).slice(0, 3).join(" / "));
const a = answer(fullIr, "最高的是哪一项？");
console.log("问：最高的是哪一项？");
console.log("答：", a.text);
