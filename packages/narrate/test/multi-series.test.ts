import { describe, expect, it } from "vitest";
import type { ChartIR } from "@chartear/ir";
import { answer, overview, point } from "../src/index";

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

  it("point 多系列：第 N 条线 + 年份 + 数值自然顺口，不再出现「第 1 条线的2021」", () => {
    const ir = multiIr();
    const text = point(ir, 1, 2);
    expect(text).toContain("第 2 条线，2022 年，50。");
    expect(text).toContain("很有把握");
    expect(text).not.toContain("的2022");
    expect(text).not.toContain("第 3 个点");
  });

  it("point 多系列带系列名：第 2 条线（华南）前缀", () => {
    const ir = multiIr();
    ir.series[1] = { ...ir.series[1]!, name: "华南" };
    const text = point(ir, 1, 1);
    expect(text).toContain("第 2 条线（华南），2021 年，10。");
    expect(text).not.toContain("的2021");
  });

  it("point 多系列无类目标签时回退到点序号；单系列保持原有文案不回归", () => {
    const ir = multiIr();
    ir.series[1] = {
      ...ir.series[1]!,
      points: ir.series[1]!.points.map((p) => ({ ...p, label: undefined })),
    };
    expect(point(ir, 1, 1)).toContain("第 2 条线，第 2 个点，10。");

    const single = multiIr();
    single.series = [single.series[0]!];
    const text = point(single, 0, 1);
    expect(text).toContain("第 2 个点，2021：40。");
    expect(text).not.toContain("第 1 条线");
  });
});
