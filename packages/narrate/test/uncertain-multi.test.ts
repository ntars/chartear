import { describe, expect, it } from "vitest";
import type { ChartIR, Conflict, PointIR } from "@chartear/ir";
import { answer, overview, point, presetQuestions } from "../src/index";

const LABELS = ["2020", "2021", "2022"];

function lineSeries(
  id: string,
  values: (number | null)[],
  options: {
    name?: string;
    source?: PointIR["source"];
    confidence?: number;
    flags?: string[];
  } = {},
): ChartIR["series"][number] {
  return {
    id,
    ...(options.name ? { name: options.name } : {}),
    kind: "line",
    points: values.map((value, i) => ({
      index: i,
      label: LABELS[i],
      value,
      pixel: { x: 0.2 + i * 0.25, y: 0.7 - i * 0.2 },
      source: options.source ?? "geometry",
      confidence: options.confidence ?? 0.85,
      ...(options.flags ? { flags: options.flags } : {}),
    })),
  };
}

function multiIr(series?: ChartIR["series"], extra?: Partial<ChartIR>): ChartIR {
  return {
    version: "0.1",
    id: "multi",
    source: { imageHash: "sha256:multi", width: 640, height: 400 },
    chartType: "line",
    typeConfidence: 0.9,
    xAxis: {
      kind: "time",
      calibrated: true,
      ticks: LABELS.map((label, i) => ({ value: i, label, pixel: 0.2 + i * 0.25 })),
    },
    yAxis: {
      kind: "linear",
      calibrated: true,
      ticks: [
        { value: 0, label: "0", pixel: 0.85 },
        { value: 100, label: "100", pixel: 0.15 },
      ],
    },
    series: series ?? [lineSeries("s1", [20, 40, 60]), lineSeries("s2", [30, 10, 50])],
    verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.9 },
    ...extra,
  };
}

function barIr(
  points: Partial<PointIR>[],
  options: {
    chartType?: ChartIR["chartType"];
    yCalibrated?: boolean;
    conflicts?: Conflict[];
    overall?: number;
    unit?: string;
  } = {},
): ChartIR {
  const chartType = options.chartType ?? "bar";
  const pts: PointIR[] = points.map((patch, i) => ({
    index: i,
    label: LABELS[i],
    value: 10,
    pixel: { x: 0.2 + i * 0.2, y: 0.5 - i * 0.1 },
    source: "fused",
    confidence: 0.95,
    ...patch,
  }));
  return {
    version: "0.1",
    id: "bar",
    source: { imageHash: "sha256:bar", width: 640, height: 400 },
    chartType,
    typeConfidence: 0.9,
    title: { text: "测试图", source: "ocr", confidence: 0.9 },
    xAxis: { kind: "category", calibrated: true, ticks: [] },
    yAxis: {
      kind: "linear",
      calibrated: options.yCalibrated ?? true,
      ...(options.unit
        ? { unit: { text: options.unit, source: "ocr" as const, confidence: 0.9 } }
        : {}),
      ticks: [],
    },
    series: [
      {
        id: "s1",
        kind: chartType === "pie" ? "pie" : "bar",
        points: pts,
      },
    ],
    verification: {
      status: options.conflicts?.length ? "warn" : "pass",
      checks: [],
      conflicts: options.conflicts ?? [],
      overallConfidence: options.overall ?? 0.9,
    },
  };
}

const NO_CAL_CONFLICT: Conflict = {
  target: {},
  kind: "no_calibration",
  sources: [{ path: "yAxis", value: null }],
  messageToUser: "这张图的刻度我没读全，只能做相对比较，建议换一张更清晰的图。",
  resolution: "置信度上限 0.45；数值只采用图上标签",
};

const PIE_LABEL_MISSING: Conflict = {
  target: { seriesId: "s1" },
  kind: "label_missing",
  sources: [
    { path: "geometry_sum", value: 100 },
    { path: "ocr_label", value: "1/3" },
  ],
  messageToUser: "这张饼图有些块的百分比没读到，只能按扇形角度估，没法用图上标注核对。",
  resolution: "保留几何读数并标注冲突；整体置信度上限 0.7",
};

describe("@chartear/narrate 多系列问答增强", () => {
  it("overview 多系列说明系列数与各自范围", () => {
    const text = overview(multiIr());
    expect(text).toContain("共 2 条折线");
    expect(text).toContain("第 1 条线范围 20 到 60");
    expect(text).toContain("第 2 条线范围 10 到 50");
  });

  it("未点名系列时，极值/求和/趋势/差值/排名/占比/点数逐系列概括，不再默认只答第 1 条", () => {
    const ir = multiIr();
    const max = answer(ir, "最高是哪年");
    expect(max.text).toMatch(/^图里有 2 条线/);
    expect(max.text).toContain("第 1 条线最高是 2022，60");
    expect(max.text).toContain("第 2 条线最高是 2022，50");
    expect(max.citations?.map((c) => c.series)).toEqual(["第 1 条线", "第 2 条线"]);

    const sum = answer(ir, "总和是多少");
    expect(sum.text).toContain("第 1 条线一共是 120");
    expect(sum.text).toContain("第 2 条线一共是 90");

    const trend = answer(ir, "整体趋势");
    expect(trend.text).toContain("第 1 条线整体上升");
    expect(trend.text).toContain("第 2 条线整体上升");

    const change = answer(ir, "2021 到 2022 涨了多少");
    expect(change.text).toContain("第 1 条线从 2021 到 2022 涨了 20");
    expect(change.text).toContain("第 2 条线从 2021 到 2022 涨了 40");

    const count = answer(ir, "一共几个点");
    expect(count.text).toContain("图里有 2 条线，每条 3 个点");
    expect(count.text).toContain("从左到右是 2020、2021、2022");

    const rank = answer(ir, "2021 排第几");
    expect(rank.text).toContain("第 1 条线的2021 排第 2 高，40");
    expect(rank.text).toContain("第 2 条线的2021 排第 3 高，10");

    const share = answer(ir, "2021 占多少");
    expect(share.text).toContain("第 1 条线的2021 占该线总和的 33.33%");
    expect(share.text).toContain("第 2 条线的2021 占该线总和的 11.11%");
  });

  it("点名单个系列时只答该系列，引用带系列名；支持系列名与中文序数", () => {
    const ir = multiIr([
      lineSeries("s1", [20, 40, 60], { name: "华东" }),
      lineSeries("s2", [30, 10, 50], { name: "华南" }),
    ]);
    const max = answer(ir, "第 2 条线最高是哪年");
    expect(max.text).toContain("第 2 条线（华南）最高是 2022，50");
    expect(max.text).not.toContain("2022，60");
    expect(max.citations).toEqual([
      { seriesIndex: 1, pointIndex: 2, series: "第 2 条线（华南）", label: "2022" },
    ]);

    const named = answer(ir, "华东最高是哪年");
    expect(named.text).toContain("第 1 条线（华东）最高是 2022，60");
    expect(named.text).not.toContain("50");
    expect(named.citations?.[0]?.seriesIndex).toBe(0);

    const singleYear = answer(ir, "第二条线 2021 年多少");
    expect(singleYear.text).toContain("第 2 条线（华南）的2021 是 10");
    expect(singleYear.citations?.[0]?.seriesIndex).toBe(1);
  });

  it("多系列单点与差值按系列逐条回答，不把两条线混算", () => {
    const ir = multiIr();
    const year = answer(ir, "2021 年多少");
    expect(year.text).toContain("图里有 2 条线，2021 分别是");
    expect(year.text).toContain("第 1 条线 40");
    expect(year.text).toContain("第 2 条线 10");
    expect(year.citations?.map((c) => c.seriesIndex)).toEqual([0, 1]);

    const diff = answer(ir, "第 2 条线 2020 到 2022 涨了多少");
    expect(diff.text).toContain("第 2 条线从 2020 到 2022 涨了 20");
    expect(diff.text).toContain("2020 是 30");
    expect(diff.text).toContain("2022 是 50");
  });

  it("多系列预设问句同步适配，每个预设都能答上", () => {
    const ir = multiIr();
    const presets = presetQuestions(ir);
    expect(presets.length).toBeGreaterThanOrEqual(5);
    expect(presets.length).toBeLessThanOrEqual(8);
    expect(presets.some((q) => q.includes("各条线"))).toBe(true);
    expect(presets).toContain("哪些不确定");
    expect(presets.some((q) => q.startsWith("第 2 条线"))).toBe(true);
    for (const q of presets) {
      const res = answer(ir, q);
      expect(res.text).not.toContain("没有这个信息");
      expect(res.text.length).toBeGreaterThan(4);
    }
  });
});

describe("@chartear/narrate 缺值与不确定性表达", () => {
  it("缺值：overview/point 不编数字，回答明确说没读出数且不参与计算", () => {
    const ir = barIr(
      [{ value: 20 }, { value: null, source: "geometry", confidence: 0.3 }, { value: 32 }],
      { unit: "亿元" },
    );
    const summary = overview(ir);
    expect(summary).toContain("有 1 个点没读出数（2021）");
    expect(summary).not.toContain("2021，");
    expect(point(ir, 0, 1)).toContain("这个点没读出数");
    expect(answer(ir, "2021 年多少").text).toContain("这个点没读出数");
    expect(answer(ir, "2021 年多少").text).not.toContain("亿元");
    expect(answer(ir, "总和是多少").text).toContain("有 1 个点没读出数");
    expect(answer(ir, "总和是多少").text).toContain("52");
    expect(answer(ir, "2020 到 2021 涨了多少").text).toContain("没读出数");
    expect(answer(ir, "2021 排第几").text).toContain("排不了名");
    expect(answer(ir, "2021 占多少").text).toContain("算不了占比");
  });

  it("全部缺值：overview 改说相对位置，不再猜具体数值", () => {
    const ir = barIr([{ value: null }, { value: null }, { value: null }], {
      conflicts: [PIE_LABEL_MISSING],
      overall: 0.4,
    });
    const summary = overview(ir);
    expect(summary).toContain("没能读出具体数值");
    expect(summary).toContain("按相对位置看");
    expect(summary).toContain("最高的是 2022");
    expect(summary).not.toMatch(/\d+\s*$/);
  });

  it("未标定（no_calibration）几何值不读出猜测数字，改说相对位置", () => {
    const ir = barIr(
      [
        { value: 20, source: "geometry", confidence: 0.85, flags: ["no_calibration"] },
        { value: 30, source: "geometry", confidence: 0.85, flags: ["no_calibration"] },
        { value: 25, source: "geometry", confidence: 0.85, flags: ["no_calibration"] },
      ],
      { yCalibrated: false, conflicts: [NO_CAL_CONFLICT], overall: 0.45 },
    );
    const summary = overview(ir);
    expect(summary).toContain("按相对位置看");
    expect(summary).toContain("刻度没读全");
    expect(summary).not.toContain("最高是 2020，20");
    expect(point(ir, 0, 0)).toContain("刻度没读全");
    expect(point(ir, 0, 0)).toContain("这个点没读出数");
    const max = answer(ir, "最高是哪年");
    expect(max.text).toContain("按相对位置看，最高的是 2022");
    expect(max.text).toContain("刻度没读全，只能做相对比较");
    expect(max.text).not.toContain("25");
  });

  it("未标定但图上标注可读时带「只能做相对比较」提醒", () => {
    const ir = barIr(
      [
        { value: 20, source: "ocr", confidence: 0.45, flags: ["no_calibration"] },
        { value: null, source: "geometry", confidence: 0.3, flags: ["no_calibration"] },
        { value: 25, source: "ocr", confidence: 0.45, flags: ["no_calibration"] },
      ],
      { yCalibrated: false, conflicts: [NO_CAL_CONFLICT], overall: 0.45 },
    );
    const summary = overview(ir);
    expect(summary).toContain("刻度没读全，只能做相对比较");
    expect(summary).toContain("有 1 个点没读出数");
    expect(answer(ir, "最高是哪年").text).toContain("只能做相对比较");
    expect(point(ir, 0, 0)).toContain("这个数不确定，只能做相对比较");
  });

  it("饼图缺图注（label_missing）：按角度估的百分比标不确定，并指出缺标注的块", () => {
    const ir = barIr(
      [
        { label: "研发", value: 40, valueText: "研发 40%", source: "fused", confidence: 0.95 },
        { label: "市场", value: 35, source: "geometry", confidence: 0.8, flags: ["ocr_missing"] },
        { label: "销售", value: 25, source: "geometry", confidence: 0.8, flags: ["ocr_missing"] },
      ],
      { chartType: "pie", conflicts: [PIE_LABEL_MISSING], overall: 0.7 },
    );
    const summary = overview(ir);
    expect(summary).toContain("图上百分比标注没读全");
    expect(summary).toContain("按扇形角度估");
    expect(summary).toContain("不确定");
    expect(point(ir, 0, 1)).toContain("没读到图上标注");
    expect(point(ir, 0, 1)).toContain("按扇形角度估的，不确定");
    const share = answer(ir, "市场占多少");
    expect(share.text).toContain("35%");
    expect(share.text).toContain("不确定");
    expect(share.text).toContain("按扇形角度估");
    const uncertainty = answer(ir, "哪些不确定");
    expect(uncertainty.text).toContain("按扇形角度估");
    expect(uncertainty.text).toContain("市场");
    expect(uncertainty.text).toContain("销售");
  });

  it("vlm_only 与低置信点：回答与点播报都提示只作参考/不确定", () => {
    const valueMismatch: Conflict = {
      target: { seriesId: "s1", pointIndex: 1 },
      kind: "value_mismatch",
      sources: [
        { path: "geometry", value: 10 },
        { path: "ocr_label", value: 50 },
      ],
      messageToUser: "2021：图上标注是 50，按坐标轴量出来是 10，我更相信坐标轴。",
      resolution: "采信几何测量值（刻度标定）；该点置信度已减半",
    };
    const vlmOnly: Conflict = {
      target: { seriesId: "s1", pointIndex: 2 },
      kind: "vlm_only",
      sources: [{ path: "vlm", value: 30 }],
      messageToUser: "2022：这一点没读到刻度或标注，是模型估的，只作参考。",
      resolution: "仅 VLM 读数，置信度上限 0.6",
    };
    const ir = barIr(
      [
        { value: 20, source: "fused", confidence: 0.95 },
        { value: 10, valueText: "50", source: "geometry", confidence: 0.425 },
        { value: 30, source: "vlm", flags: ["vlm_only"], confidence: 0.5 },
      ],
      { conflicts: [valueMismatch, vlmOnly], overall: 0.55 },
    );
    const summary = overview(ir);
    expect(summary).toContain("有 1 个点是模型估的，只作参考，不确定");
    expect(summary).toContain("有 1 个点读数把握不大，不确定");
    expect(point(ir, 0, 2)).toContain("按模型估计的");
    expect(point(ir, 0, 2)).toContain("只作参考");
    expect(point(ir, 0, 1)).toContain("图上标注是 50");
    const max = answer(ir, "最高是哪年");
    expect(max.text).toContain("2022");
    expect(max.text).toContain("只作参考");
    expect(max.text).toContain("不确定");
  });

  it("哪些不确定/为什么：逐条读 VerifyReport，带目标点与具体原因，并给出引用", () => {
    const vlmOnly: Conflict = {
      target: { seriesId: "s1", pointIndex: 2 },
      kind: "vlm_only",
      sources: [{ path: "vlm", value: 30 }],
      messageToUser: "2022：这一点没读到刻度或标注，是模型估的，只作参考。",
      resolution: "仅 VLM 读数，置信度上限 0.6",
    };
    const ir = barIr(
      [
        { value: 20, source: "fused", confidence: 0.95 },
        { value: null, source: "geometry", confidence: 0.3 },
        { value: 30, source: "vlm", flags: ["vlm_only"], confidence: 0.5 },
      ],
      { conflicts: [NO_CAL_CONFLICT, vlmOnly], overall: 0.45 },
    );
    const res = answer(ir, "哪些不确定");
    expect(res.text).toContain("这张图有 2 处不确定");
    expect(res.text).toContain("这张图的刻度我没读全，只能做相对比较");
    expect(res.text).toContain("2021");
    expect(res.text).toContain("2022：这一点没读到刻度或标注，是模型估的，只作参考");
    expect(res.cites.length).toBeGreaterThan(0);
    const why = answer(ir, "为什么不确定");
    expect(why.text).toContain("这个点没读出数");
    expect(why.text).toContain("只能按相对位置比较");
  });

  it("多系列的不确定回答带系列名", () => {
    const ir = multiIr(
      [
        lineSeries("s1", [20, 40, 60]),
        lineSeries("s2", [30, 10, 50], { confidence: 0.5, source: "vlm", flags: ["vlm_only"] }),
      ],
      {
        verification: {
          status: "warn",
          checks: [],
          conflicts: [
            {
              target: { seriesId: "s2", pointIndex: 1 },
              kind: "vlm_only",
              sources: [{ path: "vlm", value: 10 }],
              messageToUser: "2021：这一点没读到刻度或标注，是模型估的，只作参考。",
              resolution: "仅 VLM 读数，置信度上限 0.6",
            },
          ],
          overallConfidence: 0.6,
        },
      },
    );
    const res = answer(ir, "哪些不确定");
    expect(res.text).toContain("第 2 条线的2021：这一点没读到刻度或标注");
    expect(res.citations?.some((c) => c.series === "第 2 条线")).toBe(true);
  });
});
