import { describe, expect, it } from "vitest";
import type { ChartIR } from "@chartear/ir";
import { answer, overview, point, presetQuestions } from "../src/index";

function lineIr(): ChartIR {
  const labels = ["2015", "2016", "2017", "2018", "2019"];
  const values = [13.2, 14.1, 13, 14.6, 15.4];
  return {
    version: "0.1",
    id: "line",
    source: { imageHash: "sha256:line", width: 640, height: 400 },
    chartType: "line",
    typeConfidence: 0.9,
    title: { text: "2015–2019 年年均气温（℃）", source: "ocr", confidence: 0.9 },
    xAxis: {
      kind: "time",
      calibrated: true,
      ticks: labels.map((label, i) => ({ value: i, label, pixel: 0.15 + i * 0.15 })),
    },
    yAxis: {
      kind: "linear",
      calibrated: true,
      unit: { text: "℃", source: "ocr", confidence: 0.9 },
      ticks: [
        { value: 12, label: "12", pixel: 0.82 },
        { value: 16, label: "16", pixel: 0.2 },
      ],
    },
    series: [
      {
        id: "s1",
        kind: "line",
        points: values.map((value, i) => ({
          index: i,
          label: labels[i]!,
          value,
          valueText: String(value),
          pixel: { x: 0.15 + i * 0.15, y: 0.5 },
          source: "fused" as const,
          confidence: 0.95,
        })),
      },
    ],
    verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.95 },
  };
}

function pieIr(): ChartIR {
  const slices = [
    { label: "研发", value: 40 },
    { label: "市场", value: 25 },
    { label: "销售", value: 20 },
    { label: "管理", value: 15 },
  ];
  let angle = 0;
  return {
    version: "0.1",
    id: "pie",
    source: { imageHash: "sha256:pie", width: 640, height: 400 },
    chartType: "pie",
    typeConfidence: 0.9,
    title: { text: "2024 年费用结构", source: "ocr", confidence: 0.9 },
    pie: {
      center: { x: 0.4, y: 0.5 },
      radius: 0.18,
      slices: slices.map((s) => {
        const startAngle = angle;
        angle += s.value * 3.6;
        return { startAngle, endAngle: angle };
      }),
    },
    series: [
      {
        id: "s1",
        kind: "pie",
        points: slices.map((s, i) => ({
          index: i,
          label: s.label,
          value: s.value,
          valueText: `${s.label} ${s.value}%`,
          pixel: { x: 0.3 + i * 0.05, y: 0.5 },
          source: "fused" as const,
          confidence: 0.95,
        })),
      },
    ],
    verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.95 },
  };
}

describe("@chartear/narrate 折线图", () => {
  it("overview：折线、点数、极值、趋势、单位与标题", () => {
    const text = overview(lineIr());
    expect(text).toContain("折线图");
    expect(text).toContain("共 5 个点");
    expect(text).toContain("最高是 2019，15.4℃");
    expect(text).toContain("最低是 2017，13℃");
    expect(text).toContain("整体从 2015 的 13.2℃ 升到 2019 的 15.4℃");
  });

  it("point：第 N 个点 + 标签 + 值 + 来源", () => {
    const text = point(lineIr(), 0, 3);
    expect(text).toContain("第 4 个点，2018");
    expect(text).toContain("14.6℃");
    expect(text).toContain("折线位置");
  });

  it("answer：10 类意图均可答", () => {
    const ir = lineIr();
    expect(answer(ir, "最高是哪年").text).toContain("2019");
    expect(answer(ir, "最低是哪年").text).toContain("2017");
    expect(answer(ir, "2016 年多少").text).toContain("14.1℃");
    expect(answer(ir, "2015 到 2019 涨了多少").text).toContain("涨了 2.2");
    expect(answer(ir, "整体趋势").text).toContain("上升");
    expect(answer(ir, "最高比最低多多少").text).toContain("2.4");
    expect(answer(ir, "总和是多少").text).toContain("70.3");
    expect(answer(ir, "平均是多少").text).toContain("14.06");
    expect(answer(ir, "2019 占多少").text).toContain("21.91%");
    expect(answer(ir, "2018 排第几").text).toContain("排第 2 高");
    expect(answer(ir, "一共几个点").text).toContain("共 5 个点".replace("共 ", "一共 "));
    expect(answer(ir, "哪些不确定").text).toContain("没有发现冲突");
    expect(presetQuestions(ir).length).toBeGreaterThanOrEqual(5);
    expect(presetQuestions(ir).length).toBeLessThanOrEqual(8);
  });
});

describe("@chartear/narrate 饼图", () => {
  it("overview：块数、最大/最小占比", () => {
    const text = overview(pieIr());
    expect(text).toContain("饼图");
    expect(text).toContain("共 4 块");
    expect(text).toContain("最高是 研发，40%");
    expect(text).toContain("最低是 管理，15%");
    expect(text).not.toContain("整体从");
  });

  it("point：块名、百分比与扇形角度来源", () => {
    const text = point(pieIr(), 0, 0);
    expect(text).toContain("第 1 块，研发");
    expect(text).toContain("40%");
    expect(text).toContain("扇形角度");
  });

  it("answer：饼图语义（占比、比较、求和、排名、计数、单点）", () => {
    const ir = pieIr();
    expect(answer(ir, "最大的是哪块").text).toContain("研发");
    expect(answer(ir, "最小的是哪块").text).toContain("管理");
    expect(answer(ir, "研发占多少").text).toContain("40%");
    expect(answer(ir, "市场是多少").text).toContain("25%");
    expect(answer(ir, "研发比市场多多少").text).toContain("多 15 个百分点");
    expect(answer(ir, "一共几块").text).toContain("一共 4 块");
    expect(answer(ir, "总和是多少").text).toContain("合计 100%");
    expect(answer(ir, "排名").text).toContain("研发 40%");
    expect(answer(ir, "整体趋势").text).toContain("没有时间趋势");
    expect(answer(ir, "哪些不确定").text).toContain("没有发现冲突");
    expect(answer(ir, "天气怎么样").text).toContain("没有这个信息");
  });
});
