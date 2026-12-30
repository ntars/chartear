import { describe, expect, it } from "vitest";
import {
  fuseLineChart,
  parseChartIR,
  resampleLineByCategoryTicks,
  type FuseOcrItem,
} from "../src/index";

function item(
  text: string,
  value: number | null,
  cx: number,
  cy: number,
  w = 16,
  h = 16,
): FuseOcrItem {
  return {
    text,
    value,
    bbox: { x: cx - w / 2, y: cy - h / 2, width: w, height: h },
    confidence: 0.9,
  };
}

function line(x0: number, x1: number, yAt: (x: number) => number) {
  const trace: { x: number; y: number }[] = [];
  for (let x = x0; x <= x1; x += 4) trace.push({ x, y: yAt(x) });
  const points = [x0, x0 + (x1 - x0) / 2, x1].map((x) => ({ x, y: yAt(x) }));
  return { points, trace };
}

const ocr: FuseOcrItem[] = [
  item("0", 0, 40, 250),
  item("100", 100, 40, 60),
  item("0", 0, 100, 275),
  item("1", 1, 160, 275),
  item("2", 2, 220, 275),
  item("3", 3, 280, 275),
];

describe("@chartear/ir 多系列折线融合", () => {
  it("geo.series 两条 → IR 两条 series，各按横轴类目对齐到 4 点", () => {
    const ir = fuseLineChart({
      imageHash: "sha256:multi",
      geo: {
        imageWidth: 400,
        imageHeight: 300,
        plotBox: null,
        points: [
          { x: 100, y: 200 },
          { x: 190, y: 140 },
          { x: 280, y: 180 },
        ],
        series: [
          line(100, 280, (x) => 200 - (x - 100) * 0.4),
          line(100, 280, (x) => 120 + (x - 100) * 0.3),
        ],
      },
      ocr,
    });
    expect(ir.series).toHaveLength(2);
    expect(ir.series[0]!.id).toBe("s1");
    expect(ir.series[1]!.id).toBe("s2");
    for (const s of ir.series) expect(s.points).toHaveLength(4);
    expect(ir.xAxis?.ticks).toHaveLength(4);
    // 两条线整体走向不同：首条随 x 下降（值升高），次条随 x 上升（值降低）
    expect(ir.series[0]!.points[3]!.value!).toBeGreaterThan(ir.series[0]!.points[0]!.value!);
    expect(ir.series[1]!.points[3]!.value!).toBeLessThan(ir.series[1]!.points[0]!.value!);
    // schema 不变量：多系列各自 index 连续可解析
    expect(() => parseChartIR(ir)).not.toThrow();
  });

  it("resampleLineByCategoryTicks：force + expandCategories 把隔点标注（0/2/4）补回 5 个类目", () => {
    const ocr2: FuseOcrItem[] = [
      item("0", 0, 40, 250),
      item("100", 100, 40, 60),
      item("0", 0, 100, 275),
      item("2", 2, 180, 275),
      item("4", 4, 260, 275),
    ];
    const geoLine = line(100, 260, (x) => 200 - (x - 100) * 0.4);
    const out = resampleLineByCategoryTicks({
      points: geoLine.points,
      trace: geoLine.trace,
      ocr: ocr2,
      imageWidth: 400,
      imageHeight: 300,
      force: true,
      expandCategories: true,
    });
    expect(out).toHaveLength(5);
    const xs = out!.map((p) => p.x);
    expect(xs[0]).toBeCloseTo(100, 0);
    expect(xs[4]).toBeCloseTo(260, 0);
  });
});
