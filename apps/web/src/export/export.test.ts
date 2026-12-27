import { describe, expect, it } from "vitest";
import type { ChartIR } from "@chartear/ir";
import { exportHtml, exportJson } from "./index";

const sampleIr: ChartIR = {
  version: "0.1",
  id: "export-test",
  source: { imageHash: "sha256:test", width: 640, height: 400 },
  chartType: "bar",
  typeConfidence: 0.95,
  title: { text: "年度销量 <测试>", source: "ocr", confidence: 0.9 },
  yAxis: {
    kind: "linear",
    calibrated: true,
    ticks: [
      { value: 0, label: "0", pixel: 0.8 },
      { value: 50, label: "50", pixel: 0.2 },
    ],
  },
  series: [
    {
      id: "s1",
      kind: "bar",
      points: [
        {
          index: 0,
          label: "2023",
          value: 30,
          pixel: { x: 0.3, y: 0.5 },
          source: "fused",
          confidence: 0.95,
        },
        {
          index: 1,
          label: "<script>alert(1)</script>",
          value: 45,
          pixel: { x: 0.7, y: 0.3 },
          source: "geometry",
          confidence: 0.85,
          flags: ["label_mismatch"],
        },
      ],
    },
  ],
  verification: {
    status: "warn",
    checks: [{ id: "value_agree", name: "数值一致", passed: false, detail: "1 处冲突" }],
    conflicts: [
      {
        target: { seriesId: "s1", pointIndex: 1 },
        kind: "value_mismatch",
        sources: [{ path: "geometry", value: 45 }],
        messageToUser: "图上标注和按坐标轴量出来的数对不上。",
        resolution: "采信几何测量值",
      },
    ],
    overallConfidence: 0.78,
  },
};

describe("@chartear/web export 骨架", () => {
  it("exportJson 输出可往返的格式化 Chart-IR JSON", () => {
    const text = exportJson(sampleIr);
    expect(text.endsWith("\n")).toBe(true);
    expect(JSON.parse(text)).toEqual(sampleIr);
  });

  it("exportHtml 输出单文件报告并转义动态文本", () => {
    const html = exportHtml(sampleIr);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('lang="zh-CN"');
    expect(html).toContain("听图 ChartEar 核验报告");
    expect(html).toContain("自我核验：有不确定（整体置信度 78%）");
    expect(html).toContain("图上标注和按坐标轴量出来的数对不上。");
    expect(html).toContain("核验规则明细（1 条）");
    expect(html).toContain("不是事实认定");
    // 标题与标签中的尖括号已转义，不产生可执行标签
    expect(html).toContain("年度销量 &lt;测试&gt;");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
  });
});
