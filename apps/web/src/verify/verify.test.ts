import { describe, expect, it } from "vitest";
import type { Conflict } from "@chartear/ir";
import { conflictChips, summarizeVerification } from "./index";

describe("核验面板辅助：三路芯片与摘要", () => {
  it("数值冲突：几何 / 图上标注两枚芯片，采信几何", () => {
    const c: Conflict = {
      target: { seriesId: "s1", pointIndex: 1 },
      kind: "value_mismatch",
      sources: [
        { path: "geometry", value: 42.333 },
        { path: "ocr_label", value: 50 },
      ],
      messageToUser: "图上标注和按坐标轴量出来的数对不上。",
      resolution: "采信几何测量值（刻度标定）；该点置信度已减半",
    };
    expect(conflictChips(c)).toEqual([
      { path: "geometry", label: "几何", value: "42.33", adopted: true },
      { path: "ocr_label", label: "图上标注", value: "50", adopted: false },
    ]);
  });

  it("仅模型读数：模型芯片被标为参考（采信模型这一路不被标成几何）", () => {
    const c: Conflict = {
      target: { seriesId: "s1", pointIndex: 0 },
      kind: "vlm_only",
      sources: [{ path: "vlm", value: 12.5 }],
      messageToUser: "这一点没读到刻度或标注，是模型估的，只作参考。",
      resolution: "仅 VLM 读数，置信度上限 0.6",
    };
    expect(conflictChips(c)).toEqual([
      { path: "vlm", label: "模型", value: "12.5", adopted: true },
    ]);
  });

  it("缺少刻度：无采信芯片；堆叠/双轴：保留 unsupported 证据且无采信芯片；null 显示为 —", () => {
    const noCal: Conflict = {
      target: { seriesId: "s1" },
      kind: "no_calibration",
      sources: [{ path: "yAxis", value: null }],
      messageToUser: "",
      resolution: "置信度上限 0.45；数值只采用图上标签",
    };
    expect(conflictChips(noCal)).toEqual([
      { path: "yAxis", label: "纵轴刻度", value: "—", adopted: false },
    ]);

    const stacked: Conflict = {
      target: { seriesId: "s1" },
      kind: "stacked_chart",
      sources: [{ path: "unsupported", value: "stacked" }],
      messageToUser: "",
      resolution: "不拆分各段、不核验堆叠总和；整体置信度上限 0.5",
    };
    expect(conflictChips(stacked)).toEqual([
      { path: "unsupported", label: "图表类型", value: "stacked", adopted: false },
    ]);
  });

  it("摘要：通过 / 有冲突", () => {
    const base = { checks: [], overallConfidence: 0.9 };
    expect(summarizeVerification({ ...base, status: "pass", conflicts: [] })).toBe(
      "各点读数一致，没有发现冲突。",
    );
    const report = {
      ...base,
      status: "warn" as const,
      conflicts: [
        {
          target: { seriesId: "s1" },
          kind: "no_calibration" as const,
          sources: [],
          messageToUser: "",
          resolution: "",
        },
      ],
    };
    expect(summarizeVerification(report)).toBe("这张图有 1 处不确定，建议听核验详情。");
  });
});

describe("conflictChips 堆叠总和不符", () => {
  it("各段合计 vs 整柱：芯片标签「各段合计」「几何」，采信整柱读数", () => {
    const chips = conflictChips({
      target: { seriesId: "s1", pointIndex: 0 },
      kind: "sum_mismatch",
      sources: [
        { path: "segment_sum", value: 13 },
        { path: "geometry", value: 20 },
      ],
      messageToUser: "",
      resolution: "",
    });
    expect(chips).toEqual([
      { path: "segment_sum", label: "各段合计", value: "13", adopted: false },
      { path: "geometry", label: "几何", value: "20", adopted: true },
    ]);
  });
});
