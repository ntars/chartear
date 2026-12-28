import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEGRADATIONS,
  DEGRADED_COUNT,
  PERSPECTIVE_COUNT,
  PERSPECTIVE_DEGRADATIONS,
  SYNTHETIC_COUNT,
  SYNTHETIC_FAULTS,
  computeBenchReport,
  generateDegradedTasks,
  generatePerspectiveTasks,
  generateSyntheticCases,
  loadDataset,
  parseDataset,
  renderBenchMarkdown,
  renderSyntheticSvg,
  runBench,
  type BenchCase,
} from "../src/index";

const FIXTURE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../datasets/skeleton");

describe("@chartear/bench 骨架", () => {
  it("内置样例集可加载，6 例格式合法", async () => {
    const dataset = await loadDataset(FIXTURE_DIR);
    expect(dataset.name).toBe("skeleton-fixture");
    expect(dataset.cases).toHaveLength(6);
    expect(dataset.cases[0]?.prediction?.chartType).toBe("bar");
  });

  it("computeBenchReport 指标与失败清单符合口径", () => {
    const cases: BenchCase[] = [
      {
        id: "ok",
        gold: {
          chartType: "bar",
          points: [
            { label: "A", value: 10 },
            { label: "B", value: 20 },
          ],
        },
        prediction: {
          chartType: "bar",
          points: [
            { label: "A", value: 10 },
            { label: "B", value: 20 },
          ],
        },
        qa: { question: "最大", expected: "B", answered: "B" },
      },
      {
        id: "wrong-type",
        gold: { chartType: "line", points: [{ label: "A", value: 5 }] },
        prediction: { chartType: "bar", points: [{ label: "A", value: 5 }] },
      },
      {
        id: "fault-missed",
        faultInjected: true,
        gold: { chartType: "bar", points: [{ label: "A", value: 100 }] },
        prediction: { chartType: "bar", points: [{ label: "A", value: 110 }] },
      },
      {
        id: "fault-found",
        faultInjected: true,
        gold: { chartType: "bar", points: [{ label: "A", value: 50 }] },
        prediction: {
          chartType: "bar",
          conflictReported: true,
          points: [{ label: "A", value: 50 }],
        },
      },
      {
        id: "clean-false-positive",
        gold: { chartType: "bar", points: [{ label: "A", value: 10 }] },
        prediction: {
          chartType: "bar",
          conflictReported: true,
          points: [{ label: "A", value: 10 }],
        },
      },
      {
        id: "no-prediction",
        gold: { chartType: "pie", points: [{ label: "A", value: 100 }] },
        prediction: null,
      },
    ];

    const report = computeBenchReport(cases, { dataset: "inline", note: "单元测试" });

    // 分类正确：ok / fault-missed / fault-found / clean-false-positive = 4 / 6
    expect(report.metrics.classificationAccuracy).toBeCloseTo(0.6667, 4);
    // 结构完全匹配：同图型 + 同点数 + 同标签 = 4 / 6
    expect(report.metrics.structureExactMatch).toBeCloseTo(0.6667, 4);
    // 数值误差：0,0,5/5=1,0.1,0,0 → 中位 0，P90 = 0.1
    expect(report.metrics.valueRelativeErrorMedian).toBe(0);
    expect(report.metrics.valueRelativeErrorP90).toBeCloseTo(0.1, 4);
    // 故障召回 1/2；正常图误报 1/4；问答 1/1
    expect(report.metrics.conflictRecall).toBe(0.5);
    expect(report.metrics.conflictFalsePositiveRate).toBe(0.25);
    expect(report.metrics.qaAccuracy).toBe(1);
    expect(report.totalCases).toBe(6);
    expect(report.failures.map((f) => f.caseId)).toContain("wrong-type");
    expect(report.failures.map((f) => f.caseId)).toContain("fault-missed");
    expect(report.failures.map((f) => f.caseId)).toContain("clean-false-positive");
    expect(report.failures.map((f) => f.caseId)).toContain("no-prediction");
    expect(report.failures.some((f) => f.caseId === "ok")).toBe(false);
  });

  it("parseDataset 拒绝非法数据集", () => {
    expect(() => parseDataset(null)).toThrow(/顶层/);
    expect(() => parseDataset({ cases: [] })).toThrow(/cases 为空/);
    expect(() =>
      parseDataset({
        cases: [{ id: "x", gold: { chartType: "bar", points: [{ value: "1" }] } }],
      }),
    ).toThrow(/有限数字/);
    expect(() =>
      parseDataset({
        cases: [
          { id: "dup", gold: { chartType: "bar", points: [{ value: 1 }] } },
          { id: "dup", gold: { chartType: "bar", points: [{ value: 1 }] } },
        ],
      }),
    ).toThrow(/重复的 id/);
  });

  it("runBench 读取内置样例集并产出指标（不写文件）", async () => {
    const report = await runBench({ write: false });
    expect(report.totalCases).toBe(6);
    expect(report.metrics.classificationAccuracy).toBeCloseTo(0.8333, 4);
    expect(report.metrics.structureExactMatch).toBeCloseTo(0.8333, 4);
    expect(report.metrics.valueRelativeErrorMedian).toBe(0);
    expect(report.metrics.valueRelativeErrorP90).toBeCloseTo(0.0857, 4);
    expect(report.metrics.conflictRecall).toBe(0.5);
    expect(report.metrics.conflictFalsePositiveRate).toBe(0);
    expect(report.metrics.qaAccuracy).toBe(1);
    expect(report.failures).toHaveLength(3);
    expect(report.failures[0]?.caseId).toBe("bar-fault-label");
    expect(report.failures.map((f) => f.caseId)).toContain("line-clean-temp");
    expect(report.failures.map((f) => f.caseId)).toContain("bar-fault-missed");
  });

  it("runBench 支持 limit 与写出 Markdown 报告", async () => {
    const dir = await mkdtemp(join(tmpdir(), "chartear-bench-"));
    try {
      const output = join(dir, "bench.md");
      const report = await runBench({ limit: 3, output });
      expect(report.totalCases).toBe(3);
      expect(report.metrics.classificationAccuracy).toBeCloseTo(0.6667, 4);
      const markdown = await readFile(output, "utf-8");
      expect(markdown).toContain("# 评测报告（骨架基线）");
      expect(markdown).toContain("line-clean-temp");
      expect(markdown).toContain("分类准确率");
      expect(markdown).toContain("预存预测");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("renderBenchMarkdown 无失败案例时给出明确说明", () => {
    const md = renderBenchMarkdown({
      generatedAt: "2026-12-28T00:00:00.000Z",
      totalCases: 1,
      metrics: {
        classificationAccuracy: 1,
        structureExactMatch: 1,
        valueRelativeErrorMedian: 0,
        valueRelativeErrorP90: 0,
        conflictRecall: 1,
        conflictFalsePositiveRate: 0,
        qaAccuracy: 1,
      },
      failures: [],
    });
    expect(md).toContain("无失败案例。");
    expect(md).toContain("packages/bench/datasets/skeleton");
  });
});

describe("@chartear/bench 合成集（300 张）", () => {
  it("确定性生成 300 张：柱/折线/饼各 100，故障 60 张", () => {
    const specs = generateSyntheticCases();
    expect(specs).toHaveLength(SYNTHETIC_COUNT);
    expect(SYNTHETIC_COUNT).toBe(300);
    expect(specs.filter((s) => s.chartType === "bar")).toHaveLength(100);
    expect(specs.filter((s) => s.chartType === "line")).toHaveLength(100);
    expect(specs.filter((s) => s.chartType === "pie")).toHaveLength(100);
    const faults = specs.filter((s) => s.fault);
    expect(faults).toHaveLength(SYNTHETIC_FAULTS);
    expect(faults).toHaveLength(60);
    expect(faults.filter((s) => s.fault === "pie_sum")).toHaveLength(10);
    expect(faults.filter((s) => s.fault === "pie_transfer")).toHaveLength(10);
    expect(faults.filter((s) => s.fault === "no_calibration")).toHaveLength(10);
    expect(faults.filter((s) => s.fault === "label_mismatch")).toHaveLength(30);
    expect(new Set(specs.map((s) => s.id)).size).toBe(300);
    // 同 seed 可复现
    expect(generateSyntheticCases()).toEqual(specs);
    // SVG 可渲染
    for (const type of ["bar", "line", "pie"] as const) {
      const svg = renderSyntheticSvg(specs.find((s) => s.chartType === type)!);
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg).toContain("</svg>");
    }
  });

  it("金标自洽：饼图占比合计 100、故障图标注与金标不一致、问答模板对齐", () => {
    const specs = generateSyntheticCases();
    for (const spec of specs) {
      expect(spec.gold.chartType).toBe(spec.chartType);
      expect(spec.gold.points.map((p) => p.label)).toEqual(spec.labels);
      expect(spec.gold.points.map((p) => p.value)).toEqual(spec.values);
      expect(spec.qa.expected).toContain(`一共 ${spec.labels.length}`);
      if (spec.chartType === "pie") {
        expect(spec.values.reduce((a, b) => a + b, 0)).toBe(100);
        expect(spec.values.every((v) => v > 0)).toBe(true);
      }
      if (spec.fault && spec.fault !== "no_calibration") {
        expect(spec.shownValues).not.toEqual(spec.values);
      } else {
        expect(spec.shownValues).toEqual(spec.values);
      }
      if (spec.fault === "pie_transfer") {
        expect(spec.shownValues.reduce((a, b) => a + b, 0)).toBe(100);
        expect(spec.shownValues.every((v) => v > 0)).toBe(true);
      }
      if (spec.fault === "no_calibration") {
        // 缺刻度：整张图不渲染纵轴刻度数字
        const svg = renderSyntheticSvg(spec);
        const tickLabels = [...svg.matchAll(/text-anchor="end"[^>]*>(\d+)<\/text>/g)];
        expect(tickLabels).toHaveLength(0);
      }
    }
  });
});

describe("@chartear/bench 真实报告扩展", () => {
  it("未读出数值（null）按最大误差计；分图型、混淆矩阵、耗时与失败分布均有输出", () => {
    const cases: BenchCase[] = [
      {
        id: "bar-ok",
        gold: { chartType: "bar", points: [{ label: "A", value: 10 }] },
        prediction: { chartType: "bar", points: [{ label: "A", value: 10 }] },
        durationMs: 100,
      },
      {
        id: "bar-null",
        gold: { chartType: "bar", points: [{ label: "A", value: 10 }] },
        prediction: { chartType: "bar", points: [{ label: "A", value: null }] },
        durationMs: 300,
      },
      {
        id: "pie-missed",
        gold: { chartType: "pie", points: [{ label: "A", value: 100 }] },
        prediction: null,
        durationMs: 200,
      },
    ];
    const report = computeBenchReport(cases, { dataset: "inline", pipeline: "real" });
    expect(report.pipeline).toBe("real");
    expect(report.timingMedianMs).toBe(200);
    expect(report.timingP90Ms).toBe(300);
    expect(report.byChartType?.bar?.total).toBe(2);
    expect(report.byChartType?.bar?.structureExactMatch).toBe(1);
    expect(report.byChartType?.pie?.total).toBe(1);
    expect(report.confusion?.bar?.bar).toBe(2);
    expect(report.confusion?.pie?.none).toBe(1);
    expect(report.failingCases).toBe(2);
    expect(report.failureCounts?.some((c) => c.category === "数值偏差")).toBe(true);
    expect(report.failureCounts?.some((c) => c.category === "未产出预测")).toBe(true);
    expect(report.failures.find((f) => f.caseId === "bar-null")?.reason).toContain("未读出");
    expect(report.failures.find((f) => f.caseId === "bar-null")?.reason).toContain("100.0%");
  });

  it("parseDataset 接受 null 读数与耗时字段", () => {
    const dataset = parseDataset({
      cases: [
        {
          id: "x",
          gold: { chartType: "bar", points: [{ label: "A", value: 5 }] },
          prediction: { chartType: "bar", points: [{ label: "A", value: null }] },
          durationMs: 123,
        },
      ],
    });
    expect(dataset.cases[0]?.prediction?.points[0]?.value).toBeNull();
    expect(dataset.cases[0]?.durationMs).toBe(123);
  });

  it("真实管线报告渲染分图型、混淆矩阵与复现命令", () => {
    const report = computeBenchReport(
      [
        {
          id: "ok",
          gold: { chartType: "bar", points: [{ label: "A", value: 10 }] },
          prediction: { chartType: "bar", points: [{ label: "A", value: 10 }] },
          durationMs: 250,
        },
      ],
      {
        dataset: "packages/bench/datasets/synthetic-300",
        pipeline: "real",
        knownIssues: ["合成集是程序生成的干净 SVG 渲染。"],
      },
    );
    const md = renderBenchMarkdown(report);
    expect(md).toContain("# 评测报告（真实管线）");
    expect(md).toContain("pnpm bench:real");
    expect(md).toContain("## 按图型细分");
    expect(md).toContain("## 混淆矩阵");
    expect(md).toContain("单例耗时");
    expect(md).toContain("合成集是程序生成的干净 SVG 渲染。");
  });
});

describe("@chartear/bench 降质集", () => {
  it("确定性生成 60 张：每类 20、六种退化各 10、只用干净图、id 唯一", () => {
    const tasks = generateDegradedTasks();
    expect(tasks).toHaveLength(DEGRADED_COUNT);
    expect(tasks.filter((t) => t.base.chartType === "bar")).toHaveLength(20);
    expect(tasks.filter((t) => t.base.chartType === "line")).toHaveLength(20);
    expect(tasks.filter((t) => t.base.chartType === "pie")).toHaveLength(20);
    for (const kind of DEGRADATIONS) {
      expect(tasks.filter((t) => t.degradation === kind)).toHaveLength(10);
    }
    for (const type of ["bar", "line", "pie"] as const) {
      const kinds = new Set(
        tasks.filter((t) => t.base.chartType === type).map((t) => t.degradation),
      );
      expect(kinds.size).toBe(DEGRADATIONS.length);
    }
    expect(tasks.every((t) => !t.base.fault)).toBe(true);
    expect(new Set(tasks.map((t) => t.id)).size).toBe(60);
    expect(tasks.every((t) => t.gold === t.base.gold)).toBe(true);
    expect(generateDegradedTasks()).toEqual(tasks);
  });
});

describe("@chartear/bench 透视压力集", () => {
  it("确定性生成 30 张：每类 10、两种透视各 15 且每类各 5、只用干净图、id 唯一", () => {
    const tasks = generatePerspectiveTasks();
    expect(tasks).toHaveLength(PERSPECTIVE_COUNT);
    for (const type of ["bar", "line", "pie"] as const) {
      const subset = tasks.filter((t) => t.base.chartType === type);
      expect(subset).toHaveLength(10);
      for (const kind of PERSPECTIVE_DEGRADATIONS) {
        expect(subset.filter((t) => t.perspective === kind)).toHaveLength(5);
      }
    }
    expect(tasks.every((t) => !t.base.fault)).toBe(true);
    expect(new Set(tasks.map((t) => t.id)).size).toBe(30);
    expect(tasks.every((t) => t.id.endsWith("@" + t.perspective))).toBe(true);
    expect(tasks.every((t) => t.gold === t.base.gold)).toBe(true);
    expect(generatePerspectiveTasks()).toEqual(tasks);
  });
});
