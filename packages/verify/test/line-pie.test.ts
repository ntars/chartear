import { describe, expect, it } from "vitest";
import type { ChartIR, PointIR } from "@chartear/ir";
import { verify } from "../src/index";

function base(type: ChartIR["chartType"], points: Partial<PointIR>[]): ChartIR {
  return {
    version: "0.1",
    id: "t",
    source: { imageHash: "sha256:t", width: 640, height: 400 },
    chartType: type,
    typeConfidence: 0.9,
    xAxis: {
      kind: type === "pie" ? ("category" as const) : ("time" as const),
      calibrated: true,
      ticks: points.map((p, i) => ({
        value: i,
        label: p.label ?? String(i),
        pixel: 0.1 + i * 0.1,
      })),
    },
    ...(type === "pie"
      ? {
          pie: {
            center: { x: 0.5, y: 0.5 },
            radius: 0.2,
            slices: points.map((_, i) => ({ startAngle: i * 30, endAngle: (i + 1) * 30 })),
          },
        }
      : {
          yAxis: {
            kind: "linear" as const,
            calibrated: true,
            ticks: [
              { value: 0, label: "0", pixel: 0.8 },
              { value: 50, label: "50", pixel: 0.2 },
            ],
          },
        }),
    series: [
      {
        id: "s1",
        kind: type === "unknown" ? "bar" : type,
        points: points.map((p, i) => ({
          index: i,
          value: 10,
          source: "fused" as const,
          confidence: 0.95,
          pixel: { x: 0.1 + i * 0.1, y: 0.5 },
          ...p,
        })),
      },
    ],
    verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.9 },
  };
}

describe("@chartear/verify 折线/饼图", () => {
  it("折线：2%–8% 标签偏差记 ocr_lowconf（warn），不阻断", () => {
    const ir = base("line", [
      { label: "2019", value: 100, valueText: "100" },
      { label: "2020", value: 105, valueText: "100" },
    ]);
    const report = verify(ir);
    expect(report.status).toBe("warn");
    expect(report.conflicts.some((c) => c.kind === "ocr_lowconf")).toBe(true);
    expect(report.conflicts.some((c) => c.kind === "value_mismatch")).toBe(false);
    expect(report.checks).toHaveLength(8);
    expect(report.checks.find((c) => c.id === "no_calibration")?.passed).toBe(true);
  });

  it("折线：>8% 标签偏差 → fail value_mismatch，话术用折线", () => {
    const ir = base("line", [
      { label: "2019", value: 100, valueText: "100" },
      { label: "2020", value: 120, valueText: "100" },
    ]);
    const report = verify(ir);
    expect(report.status).toBe("fail");
    const conflict = report.conflicts.find((c) => c.kind === "value_mismatch");
    expect(conflict?.messageToUser).toContain("折线");
    expect(conflict?.messageToUser).toContain("2020");
  });

  it("饼图：一致 → pass；不需要纵轴刻度（no_calibration 不适用）", () => {
    const ir = base("pie", [
      { label: "研发", value: 40, valueText: "研发 40%" },
      { label: "市场", value: 25, valueText: "市场 25%" },
      { label: "销售", value: 20, valueText: "销售 20%" },
      { label: "管理", value: 15, valueText: "管理 15%" },
    ]);
    const report = verify(ir);
    expect(report.status).toBe("pass");
    expect(report.conflicts).toHaveLength(0);
    expect(report.checks.find((c) => c.id === "no_calibration")?.passed).toBe(true);
    expect(report.checks.find((c) => c.id === "pie_total")?.passed).toBe(true);
  });

  it("饼图：图注合计不等于 100% → fail pie_sum", () => {
    const ir = base("pie", [
      { label: "研发", value: 40, valueText: "研发 40%" },
      { label: "市场", value: 25, valueText: "市场 25%" },
      { label: "销售", value: 20, valueText: "销售 20%" },
      { label: "管理", value: 15, valueText: "管理 10%" },
    ]);
    const report = verify(ir);
    expect(report.status).toBe("fail");
    const conflict = report.conflicts.find((c) => c.kind === "pie_sum");
    expect(conflict?.messageToUser).toContain("95%");
    expect(report.checks.find((c) => c.id === "pie_total")?.passed).toBe(false);
  });

  it("饼图：方向与角度差 >5 个百分点 → value_mismatch 且话术用扇形角度", () => {
    const ir = base("pie", [
      { label: "研发", value: 40, valueText: "研发 60%" },
      { label: "市场", value: 60, valueText: "市场 40%" },
    ]);
    const report = verify(ir);
    expect(report.status).toBe("fail");
    const conflict = report.conflicts.find((c) => c.kind === "value_mismatch");
    expect(conflict?.messageToUser).toContain("扇形角度");
  });

  it("仅 VLM 读数的点产生 vlm_only 冲突并提示", () => {
    const ir = base("bar", [
      { label: "A", value: 10, source: "vlm", confidence: 0.55 },
      { label: "B", value: 20, source: "fused", confidence: 0.9 },
    ]);
    const report = verify(ir);
    expect(report.status).toBe("warn");
    expect(report.conflicts.some((c) => c.kind === "vlm_only")).toBe(true);
  });
});

describe("@chartear/verify pass 口径收紧（无对照证据不判 pass）", () => {
  it("饼图全部缺百分比标注（仅角度）→ warn + label_missing，pie_total 不通过，置信度 ≤ 0.7", () => {
    const ir = base("pie", [
      { label: "A", value: 40 },
      { label: "B", value: 35 },
      { label: "C", value: 25 },
    ]);
    const report = verify(ir);
    expect(report.status).toBe("warn");
    const conflict = report.conflicts.find((c) => c.kind === "label_missing");
    expect(conflict).toBeDefined();
    expect(conflict?.messageToUser).toContain("没读到百分比标注");
    expect(conflict?.sources.map((s) => s.path)).toEqual(["geometry_sum", "ocr_label"]);
    expect(conflict?.sources[1]?.value).toBe("0/3");
    expect(report.checks.find((c) => c.id === "pie_total")?.passed).toBe(false);
    expect(report.overallConfidence).toBeLessThanOrEqual(0.7);
  });

  it("饼图部分扇区缺百分比标注 → warn label_missing（写明缺几个）", () => {
    const ir = base("pie", [
      { label: "研发", value: 40, valueText: "研发 40%" },
      { label: "市场", value: 25, valueText: "市场 25%" },
      { label: "销售", value: 20, valueText: "销售 20%" },
      { label: "管理", value: 15 },
    ]);
    const report = verify(ir);
    expect(report.status).toBe("warn");
    const conflict = report.conflicts.find((c) => c.kind === "label_missing");
    expect(conflict?.sources[1]?.value).toBe("3/4");
    expect(report.checks.find((c) => c.id === "pie_total")?.passed).toBe(false);
  });

  it("饼图标注齐全但无 % 符号（纯数字图注）→ 仍按图注核对合计并 pass", () => {
    const ir = base("pie", [
      { label: "研发", value: 40, valueText: "研发 40" },
      { label: "市场", value: 25, valueText: "市场 25" },
      { label: "销售", value: 20, valueText: "销售 20" },
      { label: "管理", value: 15, valueText: "管理 15" },
    ]);
    const report = verify(ir);
    expect(report.status).toBe("pass");
    expect(report.checks.find((c) => c.id === "pie_total")?.passed).toBe(true);
  });

  it("柱状图所有点都没读出数值 → warn + label_missing，point_count 不通过，置信度 ≤ 0.4", () => {
    const ir = base("bar", [
      { label: "A", value: null },
      { label: "B", value: null },
    ]);
    const report = verify(ir);
    expect(report.status).toBe("warn");
    const conflict = report.conflicts.find((c) => c.kind === "label_missing");
    expect(conflict).toBeDefined();
    expect(conflict?.sources).toEqual([{ path: "series.points", value: 0 }]);
    expect(report.checks.find((c) => c.id === "point_count")?.passed).toBe(false);
    expect(report.checks.find((c) => c.id === "point_count")?.detail).toContain("有数值 0 个");
    expect(report.overallConfidence).toBeLessThanOrEqual(0.4);
  });
});
