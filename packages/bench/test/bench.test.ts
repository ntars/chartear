import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  computeBenchReport,
  loadDataset,
  parseDataset,
  renderBenchMarkdown,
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
