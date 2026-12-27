import { checkInvariants, parseChartIR } from "@chartear/ir";

/**
 * README §8 / §10 的最小可运行示例：
 * 构造一份柱状图 Chart-IR，过 zod 结构校验与语义不变量，打印摘要。
 * 运行：pnpm demo:ir
 */
const ir = parseChartIR({
  version: "0.1",
  id: "demo-bar",
  source: { imageHash: "sha256:demo", width: 640, height: 400 },
  chartType: "bar",
  typeConfidence: 0.9,
  xAxis: {
    kind: "category",
    calibrated: true,
    ticks: [
      { value: 0, label: "2023", pixel: 0.2 },
      { value: 1, label: "2024", pixel: 0.4 },
    ],
  },
  yAxis: {
    kind: "linear",
    calibrated: true,
    ticks: [
      { value: 0, label: "0", pixel: 0.75 },
      { value: 50, label: "50", pixel: 0.2 },
    ],
  },
  series: [
    {
      id: "s1",
      kind: "bar",
      points: [
        {
          index: 0,
          label: "2023",
          value: 45,
          pixel: { x: 0.2, y: 0.5 },
          source: "fused",
          confidence: 0.9,
        },
        {
          index: 1,
          label: "2024",
          value: 38,
          pixel: { x: 0.4, y: 0.6 },
          source: "fused",
          confidence: 0.9,
        },
      ],
    },
  ],
  verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.9 },
});

console.log(ir.chartType, ir.series[0]?.points.length ?? 0, checkInvariants(ir).length);
