import { describe, expect, it } from "vitest";
import { parseChartIR } from "@chartear/ir";
import { enrichWithVlm } from "./pipeline";

function sampleIr() {
  return parseChartIR({
    version: "0.1",
    id: "pipeline-vlm-test",
    source: { imageHash: "hash", width: 400, height: 300 },
    chartType: "bar",
    typeConfidence: 0.9,
    xAxis: { kind: "category", ticks: [], calibrated: true },
    yAxis: {
      kind: "linear",
      calibrated: true,
      ticks: [
        { value: 0, label: "0", pixel: 0.9 },
        { value: 10, label: "10", pixel: 0.2 },
      ],
    },
    series: [
      {
        id: "s1",
        kind: "bar",
        points: [
          { index: 0, value: 5, pixel: { x: 0.5, y: 0.5 }, source: "geometry", confidence: 0.85 },
          {
            index: 1,
            value: null,
            pixel: { x: 0.6, y: 0.4 },
            source: "geometry",
            confidence: 0.45,
            flags: ["ocr_missing"],
          },
        ],
      },
    ],
    verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.9 },
  });
}

describe("enrichWithVlm", () => {
  it("只补缺：补标题/轴语义/空点，不覆盖已有几何值，并重算核验", () => {
    const ir = sampleIr();
    const next = enrichWithVlm(ir, {
      title: "2024 销量",
      axisSemantics: { y: "销量（件）" },
      readings: [
        { index: 0, value: 99, confidence: 0.9 },
        { index: 1, value: 7, confidence: 0.8 },
      ],
    });
    expect(next).not.toBeNull();
    expect(next!.title).toEqual({ text: "2024 销量", source: "vlm", confidence: 0.55 });
    expect(next!.yAxis?.label?.text).toBe("销量（件）");
    expect(next!.yAxis?.unit).toEqual({ text: "件", source: "vlm", confidence: 0.45 });
    const [p0, p1] = next!.series[0]!.points;
    expect(p0!.value).toBe(5);
    expect(p0!.source).toBe("geometry");
    expect(p1!.value).toBe(7);
    expect(p1!.source).toBe("vlm");
    expect(p1!.confidence).toBeLessThanOrEqual(0.6);
    expect(p1!.flags).toContain("vlm_only");
    expect(next!.verification.conflicts.some((c) => c.kind === "vlm_only")).toBe(true);
    expect(next!.verification.status).toBe("warn");
  });

  it("没有可补内容时返回 null", () => {
    const ir = enrichWithVlm(sampleIr(), { readings: [{ index: 0, value: 99, confidence: 0.6 }] });
    expect(ir).toBeNull();
  });
});
