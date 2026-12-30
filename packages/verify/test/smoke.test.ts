import { describe, expect, it } from "vitest";
import type { ChartIR } from "@chartear/ir";
import { RULE_IDS, verify } from "../src/index";

function makeIr(overrides: Partial<ChartIR> = {}): ChartIR {
  const values = [20, 26, 32, 45, 38];
  const labels = ["2020", "2021", "2022", "2023", "2024"];
  return {
    version: "0.1",
    id: "demo",
    source: { imageHash: "sha256:demo", width: 640, height: 400 },
    chartType: "bar",
    typeConfidence: 0.9,
    xAxis: {
      kind: "time",
      calibrated: true,
      ticks: labels.map((label, i) => ({ value: i, label, pixel: 0.2 + i * 0.1 })),
    },
    yAxis: {
      kind: "linear",
      calibrated: true,
      ticks: [0, 10, 20, 30, 40, 50].map((v) => ({
        value: v,
        label: String(v),
        pixel: (330 - v * 5) / 400,
      })),
    },
    series: [
      {
        id: "s1",
        kind: "bar",
        points: values.map((v, i) => ({
          index: i,
          label: labels[i]!,
          value: v,
          valueText: String(v),
          pixel: { x: 0.2 + i * 0.1, y: (330 - v * 5) / 400 },
          source: "fused" as const,
          confidence: 0.95,
        })),
      },
    ],
    verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.9 },
    ...overrides,
  };
}

describe("@chartear/verify", () => {
  it("导出 8 条规则 id", () => {
    expect(RULE_IDS).toHaveLength(8);
    expect(RULE_IDS).toContain("value_agree");
  });

  it("一致的数据 → pass，8 条检查齐全", () => {
    const report = verify(makeIr());
    expect(report.status).toBe("pass");
    expect(report.checks).toHaveLength(8);
    expect(report.conflicts).toHaveLength(0);
    expect(report.overallConfidence).toBeGreaterThan(0.85);
  });

  it("图上标签与几何冲突 → fail + value_mismatch 冲突", () => {
    const ir = makeIr();
    ir.series[0]!.points[3]!.valueText = "30";
    const report = verify(ir);
    expect(report.status).toBe("fail");
    const conflict = report.conflicts.find((c) => c.kind === "value_mismatch");
    expect(conflict).toBeDefined();
    expect(conflict?.messageToUser).toContain("2023");
    expect(report.checks.find((c) => c.id === "value_agree")?.passed).toBe(false);
  });

  it("未标定 → warn + no_calibration，整体置信度 ≤ 0.45", () => {
    const ir = makeIr();
    ir.yAxis = { kind: "linear", calibrated: false, ticks: [] };
    ir.series[0]!.points.forEach((p) => {
      p.confidence = 0.4;
      p.source = "ocr";
    });
    const report = verify(ir);
    expect(report.status).toBe("warn");
    expect(report.conflicts.some((c) => c.kind === "no_calibration")).toBe(true);
    expect(report.overallConfidence).toBeLessThanOrEqual(0.45);
  });
});

describe("@chartear/verify 规则补强（对数轴 / 点数一致）", () => {
  it("对数轴刻度不等距不算 tick_irregular", () => {
    const ir = makeIr();
    ir.yAxis = {
      kind: "log",
      calibrated: true,
      ticks: [10, 20, 50, 100].map((v) => ({
        value: v,
        label: String(v),
        pixel: 0.9 - (Math.log10(v) - 1) * 0.3,
      })),
    };
    const report = verify(ir);
    expect(report.checks.find((c) => c.id === "axis_linear")?.passed).toBe(true);
    expect(report.conflicts.some((c) => c.kind === "tick_irregular")).toBe(false);
  });

  it("点数与横轴刻度数不一致 → point_count 失败并报冲突", () => {
    const ir = makeIr();
    ir.xAxis!.ticks = ir.xAxis!.ticks.slice(0, 3);
    const report = verify(ir);
    expect(report.checks.find((c) => c.id === "point_count")?.passed).toBe(false);
    expect(report.conflicts.some((c) => c.sources.some((s) => s.path === "xAxis.ticks"))).toBe(
      true,
    );
    expect(report.status).toBe("fail");
  });
});

describe("@chartear/verify 双轴/堆叠明示与降权", () => {
  it("标注 dual-axis → dual_axis 冲突、仅按左轴、整体置信度上限 0.6", () => {
    const ir = makeIr({ unsupported: ["dual-axis"] });
    const report = verify(ir);
    expect(report.status).toBe("warn");
    const conflict = report.conflicts.find((c) => c.kind === "dual_axis");
    expect(conflict).toBeDefined();
    expect(conflict?.messageToUser).toContain("左边这组刻度");
    expect(report.overallConfidence).toBeLessThanOrEqual(0.6);
    expect(report.checks).toHaveLength(8);
  });

  it("标注 dual-axis 但本已未标定 → 置信度仍按更低的 0.45 封顶", () => {
    const ir = makeIr({ unsupported: ["dual-axis"] });
    ir.yAxis = { kind: "linear", calibrated: false, ticks: [] };
    const report = verify(ir);
    expect(report.overallConfidence).toBeLessThanOrEqual(0.45);
  });

  it("标注 stacked → stacked_sum 不通过、stacked_chart 冲突、置信度上限 0.5", () => {
    const ir = makeIr({ unsupported: ["stacked"] });
    const report = verify(ir);
    expect(report.status).toBe("warn");
    expect(report.checks.find((c) => c.id === "stacked_sum")?.passed).toBe(false);
    expect(report.checks.find((c) => c.id === "stacked_sum")?.detail).toContain("没能拆出各段");
    const conflict = report.conflicts.find((c) => c.kind === "stacked_chart");
    expect(conflict).toBeDefined();
    expect(conflict?.messageToUser).toContain("堆叠柱状图");
    expect(report.overallConfidence).toBeLessThanOrEqual(0.5);
  });

  it("左轴未标定但右轴已标定 → 不报 no_calibration", () => {
    const ir = makeIr();
    ir.yAxis = { kind: "linear", calibrated: false, ticks: [] };
    ir.yAxisRight = {
      kind: "linear",
      calibrated: true,
      ticks: [
        { value: 0, label: "0", pixel: 0.8 },
        { value: 100, label: "100", pixel: 0.2 },
      ],
    };
    const report = verify(ir);
    expect(report.checks.find((c) => c.id === "no_calibration")?.passed).toBe(true);
    expect(report.conflicts.some((c) => c.kind === "no_calibration")).toBe(false);
  });

  it("堆叠柱拆出各段：段和与整柱一致 → stacked_sum 通过、无 stacked_chart", () => {
    const ir = makeIr();
    ir.series[0]!.points[0]!.segments = [{ value: 8 }, { value: 12 }];
    const report = verify(ir);
    expect(report.status).toBe("pass");
    expect(report.checks.find((c) => c.id === "stacked_sum")?.passed).toBe(true);
    expect(report.conflicts.some((c) => c.kind === "stacked_chart")).toBe(false);
  });

  it("堆叠柱段和与整柱不符 → fail + sum_mismatch（指向该点）", () => {
    const ir = makeIr();
    ir.series[0]!.points[0]!.segments = [{ value: 8 }, { value: 5 }];
    const report = verify(ir);
    expect(report.status).toBe("fail");
    const conflict = report.conflicts.find((c) => c.kind === "sum_mismatch");
    expect(conflict?.target.pointIndex).toBe(0);
    expect(conflict?.sources.map((s) => s.path)).toEqual(["segment_sum", "geometry"]);
    expect(report.checks.find((c) => c.id === "stacked_sum")?.passed).toBe(false);
  });
});

describe("@chartear/verify 时间轴单调（第十六轮：降序年份同样通过）", () => {
  it("时间标签严格递减 → monotonic_time 通过且不报 tick_irregular", () => {
    const ir = makeIr();
    ir.xAxis = {
      kind: "time",
      calibrated: true,
      ticks: ["2024", "2023", "2022", "2021", "2020"].map((label, i) => ({
        value: i,
        label,
        pixel: 0.2 + i * 0.1,
      })),
    };
    const report = verify(ir);
    expect(report.checks.find((c) => c.id === "monotonic_time")?.passed).toBe(true);
    expect(report.conflicts.some((c) => c.kind === "tick_irregular")).toBe(false);
  });

  it("时间标签乱序 → monotonic_time 失败并报 tick_irregular", () => {
    const ir = makeIr();
    ir.xAxis = {
      kind: "time",
      calibrated: true,
      ticks: ["2022", "2024", "2021", "2023", "2020"].map((label, i) => ({
        value: i,
        label,
        pixel: 0.2 + i * 0.1,
      })),
    };
    const report = verify(ir);
    expect(report.checks.find((c) => c.id === "monotonic_time")?.passed).toBe(false);
    expect(report.conflicts.some((c) => c.kind === "tick_irregular")).toBe(true);
  });
});
