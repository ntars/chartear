import { describe, expect, it } from "vitest";
import { parseChartIR } from "@chartear/ir";
import { enrichWithVlm, mergeNumericFragments } from "./pipeline";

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

describe("mergeNumericFragments（OCR 数字碎片合并）", () => {
  const box = (text: string, x: number, y: number, w: number, h: number, confidence = 0.9) => ({
    text,
    value: null,
    x,
    y,
    w,
    h,
    confidence,
  });
  const toItem = (b: ReturnType<typeof box>) => ({
    text: b.text,
    value: null,
    bbox: { x: b.x, y: b.y, width: b.w, height: b.h },
    confidence: b.confidence,
  });
  const texts = (out: { text: string }[]) => out.map((o) => o.text);

  it("同一行被拆开的千分位/小数碎片拼回完整数值", () => {
    const merged = mergeNumericFragments([
      toItem(box("1", 100, 50, 6, 12)),
      toItem(box("000", 107, 50, 22, 12)),
      toItem(box("50,", 200, 50, 18, 12)),
      toItem(box("00", 218, 50, 12, 12)),
    ]);
    expect(texts(merged).sort()).toEqual(["1000", "50.00"].sort());
  });

  it("低置信度孤立碎字符不参与合并（避免吞掉真刻度）", () => {
    const out = mergeNumericFragments([
      toItem(box("1", 100, 50, 5, 10, 0.2)),
      toItem(box("000", 106, 50, 22, 12, 0.9)),
    ]);
    expect(texts(out).sort()).toEqual(["000", "1"].sort());
  });

  it("横轴类目定向复核条目（axisLabel）不参与数字碎片合并", () => {
    const out = mergeNumericFragments([
      { ...toItem(box("9", 100, 50, 20, 20)), axisLabel: true },
      { ...toItem(box("68", 122, 50, 20, 20)), axisLabel: true },
      toItem(box("9", 300, 50, 6, 12)),
      toItem(box("68", 307, 50, 12, 12)),
    ]);
    expect(out.filter((o) => o.axisLabel)).toHaveLength(2);
    expect(texts(out).filter((t) => t === "968")).toHaveLength(1);
  });

  it("纵向不重叠或尺寸悬殊的两框不合并", () => {
    const out = mergeNumericFragments([
      toItem(box("4", 100, 10, 6, 12)),
      toItem(box("000", 107, 60, 22, 12)),
      toItem(box("1", 300, 100, 8, 30)),
      toItem(box("0", 309, 100, 4, 8)),
    ]);
    expect(out).toHaveLength(4);
  });
});
