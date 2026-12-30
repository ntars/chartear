import { describe, expect, it } from "vitest";
import type { ChartIR, PointIR } from "@chartear/ir";
import { verify } from "../src/index";

function multiIr(lens: [number, number]): ChartIR {
  const mk = (id: string, n: number, offset: number): ChartIR["series"][number] => ({
    id,
    kind: "line",
    points: Array.from({ length: n }, (_, i) => {
      const p: PointIR = {
        index: i,
        value: 10 + offset + i,
        source: "fused",
        confidence: 0.95,
        pixel: { x: 0.1 + i * 0.1, y: 0.5 },
      };
      return p;
    }),
  });
  return {
    version: "0.1",
    id: "multi",
    source: { imageHash: "sha256:multi", width: 640, height: 400 },
    chartType: "line",
    typeConfidence: 0.9,
    xAxis: {
      kind: "category",
      calibrated: true,
      ticks: Array.from({ length: lens[0] }, (_, i) => ({
        value: i,
        label: String(i),
        pixel: 0.1 + i * 0.1,
      })),
    },
    yAxis: {
      kind: "linear",
      calibrated: true,
      ticks: [
        { value: 0, label: "0", pixel: 0.8 },
        { value: 50, label: "50", pixel: 0.2 },
      ],
    },
    series: [mk("s1", lens[0], 0), mk("s2", lens[1], 5)],
    verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.9 },
  };
}

describe("@chartear/verify 多系列折线", () => {
  it("每条系列点数都与横轴刻度一致 → point_count 通过", () => {
    const report = verify(multiIr([3, 3]));
    const pc = report.checks.find((c) => c.id === "point_count");
    expect(pc?.passed).toBe(true);
    expect(report.status).toBe("pass");
  });

  it("某条系列点数不一致 → point_count 失败且冲突指向该系列", () => {
    const report = verify(multiIr([3, 4]));
    const pc = report.checks.find((c) => c.id === "point_count");
    expect(pc?.passed).toBe(false);
    const conflict = report.conflicts.find(
      (c) => c.kind === "value_mismatch" && c.target.seriesId === "s2",
    );
    expect(conflict).toBeDefined();
    expect(conflict?.messageToUser).toContain("第 2 条折线");
    expect(report.status).toBe("fail");
  });
});
