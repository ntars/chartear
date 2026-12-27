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
