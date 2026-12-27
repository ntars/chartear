import { describe, expect, it } from "vitest";
import {
  CHART_IR_VERSION,
  ChartIRSchema,
  checkInvariants,
  parseChartIR,
  type ChartIR,
} from "../src/index";

export function makeValidIr(): ChartIR {
  return {
    version: CHART_IR_VERSION,
    id: "demo-1",
    source: { imageHash: "sha256:demo", width: 1200, height: 800 },
    chartType: "bar",
    typeConfidence: 0.97,
    title: { text: "2020–2024 年营收（亿元）", source: "ocr", confidence: 0.93 },
    xAxis: {
      kind: "category",
      ticks: [],
      calibrated: true,
      calibSource: "ticks",
    },
    yAxis: {
      kind: "linear",
      calibrated: true,
      calibSource: "ticks",
      ticks: [
        { value: 50, label: "50", pixel: 0.08 },
        { value: 0, label: "0", pixel: 0.92 },
      ],
    },
    series: [
      {
        id: "s0",
        name: "营收",
        kind: "bar",
        points: [
          {
            index: 0,
            label: "2021",
            value: 20,
            pixel: { x: 0.3, y: 0.6 },
            source: "fused",
            confidence: 0.85,
          },
          {
            index: 1,
            label: "2022",
            value: 32,
            pixel: { x: 0.55, y: 0.42 },
            source: "geometry",
            confidence: 0.6,
            flags: ["ocr_missing"],
          },
        ],
      },
    ],
    verification: {
      status: "warn",
      overallConfidence: 0.81,
      checks: [{ id: "axis_linear", name: "刻度线性", passed: true, detail: "R²=0.999" }],
      conflicts: [
        {
          target: { seriesId: "s0", pointIndex: 1 },
          kind: "ocr_lowconf",
          sources: [{ path: "B.geometry", value: 32 }],
          messageToUser: "2022 年的标签被遮住了，我按坐标轴量出来是 32，把握六成。",
          resolution: "geometry(calibrated) 采信，vlm 读数与几何一致但无原文佐证",
        },
      ],
    },
  };
}

describe("Chart-IR v0.1 schema", () => {
  it("接受手册 §12.3 的合法示例", () => {
    const ir = makeValidIr();
    expect(ChartIRSchema.parse(ir)).toEqual(ir);
    expect(checkInvariants(ir)).toEqual([]);
    expect(parseChartIR(ir).id).toBe("demo-1");
  });

  it("拒绝未知字段（strict）", () => {
    const bad = { ...makeValidIr(), extra: true };
    expect(() => ChartIRSchema.parse(bad)).toThrow();
  });

  it("拒绝错误版本号", () => {
    const bad = { ...makeValidIr(), version: "0.2" };
    expect(() => ChartIRSchema.parse(bad)).toThrow();
  });

  it("拒绝超过上限的置信度", () => {
    const ir = makeValidIr();
    ir.series[0]!.points[0]!.confidence = 0.99;
    expect(() => ChartIRSchema.parse(ir)).toThrow();
  });

  it("拒绝非单调的刻度 pixel", () => {
    const ir = makeValidIr();
    ir.yAxis!.ticks = [
      { value: 0, label: "0", pixel: 0.2 },
      { value: 50, label: "50", pixel: 0.8 },
      { value: 100, label: "100", pixel: 0.5 },
    ];
    expect(() => parseChartIR(ir)).toThrow(/刻度 pixel 必须单调/);
  });

  it("拒绝不连续的 index", () => {
    const ir = makeValidIr();
    ir.series[0]!.points[1]!.index = 2;
    expect(() => parseChartIR(ir)).toThrow(/index 必须从 0 连续递增/);
  });

  it("允许 value 为 null（读不出不等于 0）", () => {
    const ir = makeValidIr();
    ir.series[0]!.points[1]!.value = null;
    expect(parseChartIR(ir).series[0]!.points[1]!.value).toBeNull();
  });
});
