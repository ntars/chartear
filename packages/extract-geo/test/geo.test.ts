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

describe("@chartear/extract-geo 堆叠柱识别", () => {
  function canvasWithSegments(
    width: number,
    height: number,
    segments: [number, number, number, number, [number, number, number]][],
  ): Uint8ClampedArray {
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    for (let i = 0; i < width * height; i += 1) data[i * 4 + 3] = 255;
    for (const [x0, x1, yTop, yBottom, [r, g, b]] of segments) {
      for (let y = yTop; y < yBottom; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const o = (y * width + x) * 4;
          data[o] = r;
          data[o + 1] = g;
          data[o + 2] = b;
          data[o + 3] = 255;
        }
      }
    }
    return data;
  }

  it("柱身多种颜色上下分层 → stacked=true（连成整柱时按整柱外框取几何）", () => {
    const w = 400;
    const h = 300;
    const blue: [number, number, number] = [37, 99, 235];
    const green: [number, number, number] = [16, 185, 129];
    const data = canvasWithSegments(w, h, [
      // 柱 1：底段 150–250 + 上段 90–150
      [50, 100, 150, 250, blue],
      [50, 100, 90, 150, green],
      // 柱 2：底段 180–250 + 上段 110–180
      [140, 190, 180, 250, blue],
      [140, 190, 110, 180, green],
      // 柱 3：底段 170–250 + 上段 100–170
      [230, 280, 170, 250, blue],
      [230, 280, 100, 170, green],
    ]);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("bar");
    expect(geo.bars).toHaveLength(3);
    expect(geo.bars.map((b) => b.yBottom)).toEqual([250, 250, 250]);
    // 同色饱和度掩膜把相邻分段并成一个连通域，几何读到整柱高度
    expect(geo.bars.map((b) => b.yTop)).toEqual([90, 110, 100]);
    expect(geo.stacked).toBe(true);
    // 中轴颜色分层切出各段（自上而下）
    expect(geo.bars[0]!.segments).toEqual([
      { yTop: 90, yBottom: 150 },
      { yTop: 150, yBottom: 250 },
    ]);
    expect(geo.bars[1]!.segments).toEqual([
      { yTop: 110, yBottom: 180 },
      { yTop: 180, yBottom: 250 },
    ]);
  });

  it("普通单段柱 → 不标 stacked", () => {
    const w = 400;
    const h = 300;
    const geo = analyzePixels(
      canvasWithBars(w, h, [
        [50, 100, 100, 250],
        [140, 190, 60, 250],
        [230, 280, 150, 250],
      ]),
      w,
      h,
    );
    expect(geo.chartType).toBe("bar");
    expect(geo.stacked).toBeUndefined();
    expect(geo.bars[0]!.segments).toBeUndefined();
  });
});
