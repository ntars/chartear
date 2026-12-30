import { describe, expect, it } from "vitest";
import type { ChartIR } from "@chartear/ir";
import { answer, overview } from "../src/index";

function multiIr(): ChartIR {
  const labels = ["2020", "2021", "2022"];
  const mk = (id: string, values: number[]): ChartIR["series"][number] => ({
    id,
    kind: "line",
    points: values.map((value, i) => ({
      index: i,
      label: labels[i]!,
      value,
      pixel: { x: 0.2 + i * 0.25, y: 0.5 },
      source: "geometry" as const,
      confidence: 0.85,
    })),
  });
  return {
    version: "0.1",
    id: "multi",
    source: { imageHash: "sha256:multi", width: 640, height: 400 },
    chartType: "line",
    typeConfidence: 0.9,
    xAxis: {
      kind: "time",
      calibrated: true,
      ticks: labels.map((label, i) => ({ value: i, label, pixel: 0.2 + i * 0.25 })),
    },
    yAxis: {
      kind: "linear",
      calibrated: true,
      ticks: [
        { value: 0, label: "0", pixel: 0.85 },
        { value: 100, label: "100", pixel: 0.15 },
      ],
    },
    series: [mk("s1", [20, 40, 60]), mk("s2", [30, 10, 50])],
    verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.9 },
  };
}

describe("@chartear/narrate 多系列折线", () => {
  it("overview 说明共几条折线，并在全部折线里找最高/最低", () => {
    const text = overview(multiIr());
    expect(text).toContain("共 2 条折线");
    expect(text).toContain("每条 3 个点");
    expect(text).toContain("第 1 条线");
  });

  it("answer 多系列时先说明按第 1 条线回答", () => {
    const res = answer(multiIr(), "最高是哪年");
    expect(res.text).toMatch(/^图里有 2 条线/);
    expect(res.text).toContain("2022");
  });
});
