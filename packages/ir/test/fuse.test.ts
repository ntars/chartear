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
