import { describe, expect, it } from "vitest";
import type { ChartIR } from "@chartear/ir";
import { answer, overview, point } from "../src/index";

function makeIr(): ChartIR {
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
      ticks: [0, 50].map((v) => ({ value: v, label: String(v), pixel: (330 - v * 5) / 400 })),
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
    verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.95 },
  };
}

describe("@chartear/narrate", () => {
  it("overview: 类型、柱数、最高最低、趋势与置信度", () => {
    const text = overview(makeIr());
    expect(text).toContain("柱状图");
    expect(text).toContain("共 5 根柱");
    expect(text).toContain("最高是 2023，45");
    expect(text).toContain("最低是 2020，20");
    expect(text).toContain("很有把握");
  });

  it("point: 序号、标签、值、置信度与来源", () => {
    const text = point(makeIr(), 0, 1);
    expect(text).toContain("第 2 根，2021");
    expect(text).toContain("26");
    expect(text).toContain("很有把握");
    expect(text).toContain("一致");
  });

  it("answer: 极值、计数、差值、求和、不确定与未知问题", () => {
    const ir = makeIr();
    expect(answer(ir, "最高是哪年").cites).toEqual([3]);
    expect(answer(ir, "最高是哪年").text).toContain("2023");
    expect(answer(ir, "最低是哪年").text).toContain("2020");
    expect(answer(ir, "一共几根").cites).toHaveLength(5);
    expect(answer(ir, "2021 到 2023 涨了多少").text).toContain("涨了 19");
    expect(answer(ir, "总和是多少").text).toContain("161");
    expect(answer(ir, "哪些不确定").text).toContain("没有发现冲突");
    expect(answer(ir, "今天天气怎么样").text).toContain("没有这个信息");
  });
});
