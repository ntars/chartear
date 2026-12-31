import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { renderVlmReport } from "./lib/vlm-report";
import {
  buildVlmSuite,
  median,
  percentile90,
  removeTicksAndFirstBarLabel,
  scoreSample,
  scoreValues,
  scoreVlmReadings,
  summarizeScored,
  type ProbeMeta,
  type SampleMeasurement,
  type VlmSuiteSample,
} from "./lib/vlm-suite";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

describe("Tier 1 多样本套件", () => {
  it("固定 13 例、id 唯一、覆盖示例图/合成干净/故障/缺值/降质", () => {
    const suite = buildVlmSuite(ROOT);
    expect(suite.length).toBe(13);
    expect(new Set(suite.map((sample) => sample.id)).size).toBe(13);
    expect(suite.filter((sample) => sample.kind === "sample").map((s) => s.id)).toEqual([
      "sample-bar",
      "sample-line",
      "sample-pie",
    ]);
    expect(suite.some((sample) => sample.kind === "synthetic-fault")).toBe(true);
    expect(suite.some((sample) => sample.kind === "synthetic-gap")).toBe(true);
    expect(suite.some((sample) => sample.kind === "synthetic-degraded")).toBe(true);
    expect(suite.every((sample) => sample.gold.points.length >= 4)).toBe(true);
    expect(suite.every((sample) => sample.svg.startsWith("<svg"))).toBe(true);
    // 可复现：两次构造完全相同
    expect(JSON.stringify(buildVlmSuite(ROOT))).toBe(JSON.stringify(suite));
  });

  it("示例图金标与合成案例金标明确", () => {
    const suite = buildVlmSuite(ROOT);
    const bar = suite.find((sample) => sample.id === "sample-bar");
    expect(bar?.gold).toEqual({
      chartType: "bar",
      points: [
        { label: "2020", value: 20 },
        { label: "2021", value: 26 },
        { label: "2022", value: 32 },
        { label: "2023", value: 45 },
        { label: "2024", value: 38 },
      ],
    });
    const fault = suite.find((sample) => sample.id === "synth-bar-fault-label");
    expect(fault?.fault).toBe("label_mismatch");
    expect(fault?.gold.points[3]).toEqual({ label: "2019", value: 29 });
    const pie = suite.find((sample) => sample.id === "synth-pie-fault-sum");
    expect(pie?.fault).toBe("pie_sum");
    const degraded = suite.find((sample) => sample.id === "synth-bar-degraded-rotate");
    expect(degraded?.degradation).toBe("rotate");
    expect(degraded?.source).toContain("@rotate");
  });

  it("gap 样本删掉纵轴刻度与第一根柱标签，保留其余标签", () => {
    const suite = buildVlmSuite(ROOT);
    const gap = suite.find((sample) => sample.id === "synth-bar-gap");
    expect(gap).toBeDefined();
    // 合成柱状图纵轴刻度文字 x="86"，删后不应再有
    expect(gap?.svg).not.toContain('<text x="86"');
    // 金标 5 点，第一根柱 56 的标签被删，其余 86/22/29/45 仍在图上
    expect(gap?.gold.points.map((point) => point.value)).toEqual([56, 86, 22, 29, 45]);
    expect(gap?.svg).not.toContain(">56</text>");
    expect(gap?.svg).toContain(">86</text>");
    expect(gap?.svg).toContain(">45</text>");
    expect(() => removeTicksAndFirstBarLabel("<svg></svg>", 5)).toThrow();
  });
});

describe("评分口径", () => {
  const gold = [
    { label: "a", value: 10 },
    { label: "b", value: 20 },
    { label: "c", value: 30 },
  ];

  it("按序命中与不计顺序命中区分错序，容差生效", () => {
    const swapped = scoreValues([30, 20, 10], [30, 20, 10], gold, 0.05);
    expect(swapped.hits).toBe(3);
    expect(swapped.orderedHits).toBe(1);
    expect(swapped.orderedAll).toBe(false);
    expect(swapped.missing).toBe(0);
    const approx = scoreValues([10.1, 20, 30], [10.1, 20, 30], gold, 0.05);
    expect(approx.hits).toBe(2);
    const loose = scoreValues([10.1, 20, 30], [10.1, 20, 30], gold, 0.15);
    expect(loose.hits).toBe(3);
    expect(loose.orderedAll).toBe(true);
  });

  it("缺值与点数不一致如实计入", () => {
    const short = scoreValues([10, null], [10], gold, 0.05);
    expect(short.hits).toBe(1);
    expect(short.orderedHits).toBe(1);
    expect(short.missing).toBe(2);
    expect(short.structureExact).toBe(false);
    expect(short.orderedAll).toBe(false);
  });

  it("VLM 读数按 index 落位，空读数不猜", () => {
    const readings = [
      { index: 0, value: 10, confidence: 0.5 },
      { index: 2, value: 30, confidence: 0.5 },
    ];
    const score = scoreVlmReadings(readings, gold, 0.05);
    expect(score.hits).toBe(2);
    expect(score.orderedHits).toBe(2);
    expect(score.missing).toBe(1);
    expect(score.structureExact).toBe(false);
    expect(scoreVlmReadings([], gold, 0.05)).toMatchObject({
      hits: 0,
      orderedHits: 0,
      missing: 3,
      orderedAll: false,
    });
  });

  it("中位数与 P90 使用最近秩法", () => {
    expect(median([])).toBeNull();
    expect(median([10, 30, 20])).toBe(20);
    expect(median([10, 20, 30, 40])).toBe(25);
    expect(percentile90([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBe(9);
    expect(percentile90([5])).toBe(5);
  });
});

function fakeMeasurement(overrides: Partial<SampleMeasurement> = {}): SampleMeasurement {
  return {
    id: "fake",
    tier0: {
      ok: true,
      ms: 100,
      chartType: "bar",
      points: [
        { index: 0, label: "a", value: 10, source: "fused", flags: [], confidence: 0.9 },
        { index: 1, label: "b", value: 20, source: "fused", flags: [], confidence: 0.9 },
      ],
      seriesCount: 1,
      verification: "pass",
      confidence: 0.9,
      conflicts: [],
      title: "T",
      xLabel: null,
      yLabel: null,
      calibrated: true,
      timings: { geoMs: 10, ocrMs: 20, fuseMs: 5, totalMs: 35 },
    },
    vlm: {
      status: "ok",
      ms: 1000,
      result: {
        chartType: "bar",
        readings: [
          { index: 0, value: 10, confidence: 0.5 },
          { index: 1, value: 20, confidence: 0.5 },
        ],
      },
      parseEmpty: false,
    },
    fusion: {
      changed: false,
      filledPoints: [],
      titleAdded: null,
      xLabelAdded: null,
      yLabelAdded: null,
      yUnitAdded: null,
      verification: "pass",
      confidence: 0.9,
      conflicts: [],
      postPoints: [
        { index: 0, label: "a", value: 10, source: "fused", flags: [], confidence: 0.9 },
        { index: 1, label: "b", value: 20, source: "fused", flags: [], confidence: 0.9 },
      ],
    },
    ...overrides,
  };
}

function fakeSample(): VlmSuiteSample {
  return {
    id: "fake",
    kind: "synthetic-gap",
    chartType: "bar",
    description: "fake",
    source: "fake",
    svg: "<svg/>",
    gold: {
      chartType: "bar",
      points: [
        { label: "a", value: 10 },
        { label: "b", value: 20 },
      ],
    },
    valueTolerance: 0.05,
  };
}

describe("补缺消融与报告", () => {
  it("Tier 0 缺值时 VLM 补缺计入净增益，补错计入 newErrors", () => {
    const sample = fakeSample();
    const measurement = fakeMeasurement();
    measurement.tier0.points[0] = {
      index: 0,
      label: "a",
      value: null,
      source: null,
      flags: [],
      confidence: null,
    };
    measurement.fusion = {
      ...measurement.fusion,
      changed: true,
      filledPoints: [{ index: 0, value: 10, confidence: 0.5, label: "a" }],
      postPoints: [
        { index: 0, label: "a", value: 10, source: "vlm", flags: ["vlm_only"], confidence: 0.5 },
        { index: 1, label: "b", value: 20, source: "fused", flags: [], confidence: 0.9 },
      ],
    };
    const scored = scoreSample(sample, measurement);
    expect(scored.tier0.orderedHits).toBe(1);
    expect(scored.fusion.filled).toHaveLength(1);
    expect(scored.fusion.filled[0]).toMatchObject({ index: 0, value: 10, gold: 10, hit: true });
    expect(scored.fusion.netGain).toBe(1);
    expect(scored.fusion.newErrors).toBe(0);

    const summary = summarizeScored([scored]);
    expect(summary.fusion.changedCount).toBe(1);
    expect(summary.fusion.filledCount).toBe(1);
    expect(summary.fusion.filledHits).toBe(1);
    expect(summary.fusion.netGain).toBe(1);
    expect(summary.tier0.orderedHits).toBe(1);
    expect(summary.fusion.postOrderedHits).toBe(2);
    expect(summary.failures).toEqual([]);
  });

  it("VLM 不可用/解析为空记为回退，Tier 0 输出不变", () => {
    const sample = fakeSample();
    const measurement = fakeMeasurement({
      vlm: { status: "unavailable", ms: null, reason: "此设备不支持 WebGPU", parseEmpty: true },
    });
    measurement.fusion.postPoints = measurement.tier0.points;
    const scored = scoreSample(sample, measurement);
    expect(scored.vlm.parsed).toBe(false);
    expect(scored.vlm.orderedHits).toBe(0);
    expect(scored.fusion.changed).toBe(false);
    expect(scored.fusion.netGain).toBe(0);
    const summary = summarizeScored([scored]);
    expect(summary.fusion.fallbackCount).toBe(1);
    expect(summary.vlm.statusCounts.unavailable).toBe(1);
    expect(summary.failures.some((line) => line.includes("已静默回退 Tier 0"))).toBe(true);
  });

  it("报告包含环境、汇总、补缺消融、每样本表、明细、失败与局限", () => {
    const sample = fakeSample();
    const scored = [scoreSample(sample, fakeMeasurement())];
    const summary = summarizeScored(scored);
    const meta: ProbeMeta = {
      ua: "Mozilla/5.0 Chrome/159.0.0.0 Safari/537.36",
      adapter: "apple/metal-3",
      gpu: true,
      modelId: "fake-model",
      loadStatus: "ready",
      loadMs: 1234,
      loadReason: null,
      headless: false,
      profileDir: ".cache/vlm-profile",
      remoteHost: null,
      generatedAt: "2026-12-31T00:00:00.000Z",
      command: "pnpm probe:vlm",
    };
    const report = renderVlmReport(scored, summary, meta);
    for (const heading of [
      "# Tier 1 多样本定量对照",
      "## 环境与加载",
      "## 汇总",
      "## 补缺消融",
      "## 每样本表",
      "## 逐样本明细",
      "## 未全对与失败样本",
      "## 诚实局限",
      "## 复现",
    ]) {
      expect(report).toContain(heading);
    }
    expect(report).toContain("`fake`");
    expect(report).toContain("apple/metal-3");
    expect(report).toContain("fake-model");
    expect(report).toContain("pnpm probe:vlm");
  });
});
