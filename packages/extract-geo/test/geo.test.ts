import { describe, expect, it } from "vitest";
import { analyzePixels } from "../src/index";

function canvasWithBars(
  width: number,
  height: number,
  bars: [number, number, number, number][],
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 0; i < width * height; i += 1) data[i * 4 + 3] = 255;
  for (const [x0, x1, yTop, yBottom] of bars) {
    for (let y = yTop; y < yBottom; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        const o = (y * width + x) * 4;
        data[o] = 37;
        data[o + 1] = 99;
        data[o + 2] = 235;
        data[o + 3] = 255;
      }
    }
  }
  return data;
}

describe("@chartear/extract-geo analyzePixels", () => {
  it("找出同底线的实心竖柱并按从左到右排序", () => {
    const w = 400;
    const h = 300;
    const bars: [number, number, number, number][] = [
      [50, 100, 100, 250],
      [140, 190, 60, 250],
      [230, 280, 150, 250],
    ];
    const geo = analyzePixels(canvasWithBars(w, h, bars), w, h);
    expect(geo.chartType).toBe("bar");
    expect(geo.bars).toHaveLength(3);
    expect(geo.bars.map((b) => b.x0)).toEqual([50, 140, 230]);
    expect(geo.bars.map((b) => b.yTop)).toEqual([100, 60, 150]);
    expect(geo.bars.every((b) => b.yBottom === 250)).toBe(true);
    expect(geo.plotBox).toEqual({ x: 50, y: 60, width: 230, height: 190 });
  });

  it("纯白图返回 unknown", () => {
    const w = 64;
    const h = 64;
    const data = new Uint8ClampedArray(w * h * 4).fill(255);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("unknown");
    expect(geo.bars).toHaveLength(0);
  });
});
