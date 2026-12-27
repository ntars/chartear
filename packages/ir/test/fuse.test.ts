import { describe, expect, it } from "vitest";
import { fuseBarChart, type FuseOcrItem } from "../src/index";

function ocrItem(text: string, value: number | null, cx: number, cy: number): FuseOcrItem {
  return {
    text,
    value,
    bbox: { x: cx - 8, y: cy - 8, width: 16, height: 16 },
    confidence: 0.9,
  };
}

describe("@chartear/ir fuseBarChart", () => {
  it("标定 + 标签一致 → fused；标签冲突 → geometry + label_mismatch", () => {
    const ir = fuseBarChart({
      imageHash: "sha256:demo",
      geo: {
        imageWidth: 400,
        imageHeight: 400,
        plotBox: null,
        bars: [
          { x0: 60, x1: 110, yTop: 130, yBottom: 330 },
          { x0: 160, x1: 210, yTop: 180, yBottom: 330 },
          { x0: 260, x1: 310, yTop: 80, yBottom: 330 },
        ],
      },
      ocr: [
        ocrItem("0", 0, 30, 330),
        ocrItem("50", 50, 30, 80),
        ocrItem("40", 40, 85, 114),
        ocrItem("25", 25, 185, 164),
        ocrItem("50", 50, 285, 64),
        ocrItem("2020", 2020, 85, 350),
        ocrItem("2021", 2021, 185, 350),
        ocrItem("2022", 2022, 285, 350),
      ],
    });

    expect(ir.chartType).toBe("bar");
    expect(ir.yAxis?.calibrated).toBe(true);
    expect(ir.yAxis?.ticks).toHaveLength(2);
    const points = ir.series[0]!.points;
    expect(points).toHaveLength(3);
    expect(points[0]!.value).toBe(40);
    expect(points[0]!.source).toBe("fused");
    expect(points[0]!.confidence).toBe(0.95);
    expect(points[0]!.label).toBe("2020");

    expect(points[1]!.value).toBe(30);
    expect(points[1]!.source).toBe("geometry");
    expect(points[1]!.flags).toContain("label_mismatch");
    expect(points[1]!.confidence).toBeLessThan(0.5);

    expect(points[2]!.value).toBe(50);
    expect(points[2]!.source).toBe("fused");
  });
});

describe("@chartear/ir fuseBarChart 刻度误读", () => {
  it("单个刻度被 OCR 误读（20 → 7）时剔除离群刻度，不产出非单调 IR", () => {
    const ocr: FuseOcrItem[] = [
      ocrItem("0", 0, 30, 330),
      ocrItem("10", 10, 30, 280),
      ocrItem("7", 7, 30, 230),
      ocrItem("30", 30, 30, 180),
      ocrItem("40", 40, 30, 130),
      ocrItem("50", 50, 30, 80),
      ocrItem("2020", 2020, 85, 350),
      ocrItem("2021", 2021, 185, 350),
    ];
    const ir = fuseBarChart({
      imageHash: "sha256:outlier-tick",
      geo: {
        imageWidth: 400,
        imageHeight: 400,
        plotBox: null,
        bars: [
          { x0: 60, x1: 110, yTop: 230, yBottom: 330 },
          { x0: 160, x1: 210, yTop: 130, yBottom: 330 },
        ],
      },
      ocr,
    });
    const ticks = ir.yAxis?.ticks ?? [];
    expect(ticks.map((t) => t.value)).toEqual([0, 10, 30, 40, 50]);
    const pixels = ticks.map((t) => t.pixel);
    for (let i = 1; i < pixels.length; i += 1) expect(pixels[i]!).toBeLessThan(pixels[i - 1]!);
  });
});
