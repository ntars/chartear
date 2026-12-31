import { describe, expect, it } from "vitest";
import { analyzePixels } from "../src/index";

function blank(width: number, height: number): Uint8ClampedArray {
  return new Uint8ClampedArray(width * height * 4).fill(255);
}

function setPx(
  data: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  rgb: [number, number, number],
) {
  const o = (Math.round(y) * width + Math.round(x)) * 4;
  data[o] = rgb[0];
  data[o + 1] = rgb[1];
  data[o + 2] = rgb[2];
  data[o + 3] = 255;
}

function drawLine(
  data: Uint8ClampedArray,
  width: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
  thickness: number,
  rgb: [number, number, number],
) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2);
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const cx = a.x + (b.x - a.x) * t;
    const cy = a.y + (b.y - a.y) * t;
    for (let y = Math.floor(cy - thickness); y <= Math.ceil(cy + thickness); y += 1) {
      for (let x = Math.floor(cx - thickness); x <= Math.ceil(cx + thickness); x += 1) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= thickness * thickness) setPx(data, width, x, y, rgb);
      }
    }
  }
}

function drawPolyline(
  data: Uint8ClampedArray,
  width: number,
  pts: { x: number; y: number }[],
  thickness: number,
  rgb: [number, number, number],
) {
  for (let i = 1; i < pts.length; i += 1)
    drawLine(data, width, pts[i - 1]!, pts[i]!, thickness, rgb);
}

const W = 480;
const H = 320;
const XS = [70, 150, 230, 310, 400];

function coloredChart(): Uint8ClampedArray {
  const data = blank(W, H);
  drawPolyline(
    data,
    W,
    XS.map((x, i) => ({ x, y: [240, 180, 210, 120, 160][i]! })),
    2.2,
    [30, 110, 185],
  );
  drawPolyline(
    data,
    W,
    XS.map((x, i) => ({ x, y: [120, 200, 140, 220, 100][i]! })),
    2.2,
    [220, 120, 30],
  );
  drawPolyline(
    data,
    W,
    XS.map((x, i) => ({ x, y: [200, 130, 250, 170, 230][i]! })),
    2.2,
    [40, 160, 90],
  );
  return data;
}

describe("@chartear/extract-geo 多系列折线拆分", () => {
  it("三条不同颜色折线 → analyzePixels 返回 ≥2 条 series 且各有点", () => {
    const geo = analyzePixels(coloredChart(), W, H);
    expect(geo.chartType).toBe("line");
    expect(geo.series?.length ?? 0).toBeGreaterThanOrEqual(2);
    for (const s of geo.series!) {
      expect(s.points.length).toBeGreaterThanOrEqual(3);
      expect(s.trace.length).toBeGreaterThan(20);
      expect(s.color).toHaveLength(3);
    }
    const colors = geo.series!.map((s) => s.color.join(","));
    expect(new Set(colors).size).toBe(geo.series!.length);
  });

  it("单条彩色折线不拆系列（避免把抗锯齿边拆成多条）", () => {
    const data = blank(W, H);
    drawPolyline(
      data,
      W,
      XS.map((x, i) => ({ x, y: [240, 180, 210, 120, 160][i]! })),
      2.2,
      [30, 110, 185],
    );
    const geo = analyzePixels(data, W, H);
    expect(geo.chartType).toBe("line");
    expect(geo.series).toBeUndefined();
  });

  it("底部一行图例色点 → 按图例色拆出全部系列（含水平直线，不被边框/填充率过滤）", () => {
    const data = blank(W, H);
    const cols: [number, number, number][] = [
      [30, 110, 185],
      [220, 120, 30],
      [40, 160, 90],
    ];
    drawPolyline(
      data,
      W,
      XS.map((x, i) => ({ x, y: [240, 150, 200, 110, 170][i]! })),
      2.2,
      cols[0]!,
    );
    drawPolyline(
      data,
      W,
      XS.map((x, i) => ({ x, y: [100, 190, 130, 210, 90][i]! })),
      2.2,
      cols[1]!,
    );
    // 第三条是水平直线：包围盒高度只有线宽，旧逻辑会当图框剔除
    drawPolyline(
      data,
      W,
      [
        { x: 70, y: 160 },
        { x: 400, y: 160 },
      ],
      1.6,
      cols[2]!,
    );
    // 图例色点：三个 14×14 实心方块排成一行
    cols.forEach((rgb, i) => {
      const sx = 60 + i * 70;
      for (let y = 292; y < 306; y += 1) {
        for (let x = sx; x < sx + 14; x += 1) setPx(data, W, x, y, rgb);
      }
    });
    const geo = analyzePixels(data, W, H);
    expect(geo.chartType).toBe("line");
    expect(geo.series?.length ?? 0).toBe(3);
    const ysAtMid = geo.series!.map((s) => {
      const mid = s.trace[Math.floor(s.trace.length / 2)]!;
      return Math.round(mid.y);
    });
    expect(ysAtMid.some((y) => Math.abs(y - 160) <= 2)).toBe(true);
  });
});

describe("@chartear/extract-geo 黑白线型多系列拆分（第十八轮）", () => {
  it("同色黑色实线 + 虚线折线 → 拆出 ≥2 条系列", () => {
    const data = blank(W, H);
    // 黑色实线（粗）与黑色虚线（短划 + 缺口），两条都在 x70..400 内
    drawPolyline(
      data,
      W,
      XS.map((x, i) => ({ x, y: [240, 180, 210, 120, 160][i]! })),
      2.4,
      [20, 20, 20],
    );
    const dashedPts = XS.map((x, i) => ({ x, y: [80, 50, 100, 70, 40][i]! }));
    for (let i = 1; i < dashedPts.length; i += 1) {
      const a = dashedPts[i - 1]!;
      const b = dashedPts[i]!;
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
      for (let s = 0; s < steps; s += 1) {
        // 每 18px 画 9px、空 9px
        if (Math.floor(s / 9) % 2 === 1) continue;
        const t = s / steps;
        setPx(data, W, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, [20, 20, 20]);
        setPx(data, W, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + 1, [20, 20, 20]);
      }
    }
    // 实线端点/关键点加小圆点，像素抗锯齿不需要
    for (const x of XS) {
      const p = dashedPts[XS.indexOf(x)]!;
      setPx(data, W, x, p.y, [20, 20, 20]);
    }
    const geo = analyzePixels(data, W, H);
    expect(geo.chartType).toBe("line");
    expect(geo.series?.length ?? 0).toBeGreaterThanOrEqual(2);
    for (const s of geo.series!) {
      expect(s.points.length).toBeGreaterThanOrEqual(2);
      expect(s.trace.length).toBeGreaterThan(20);
    }
  });

  it("单条黑线叠在网格上 → 不误拆系列", () => {
    const data = blank(W, H);
    // 网格线：浅灰横竖线
    for (let x = 40; x <= 440; x += 40) {
      for (let y = 40; y <= 280; y += 1) setPx(data, W, x, y, [170, 170, 170]);
    }
    for (let y = 40; y <= 280; y += 40) {
      for (let x = 40; x <= 440; x += 1) setPx(data, W, x, y, [170, 170, 170]);
    }
    drawPolyline(
      data,
      W,
      XS.map((x, i) => ({ x, y: [240, 180, 210, 120, 160][i]! })),
      2.2,
      [20, 20, 20],
    );
    const geo = analyzePixels(data, W, H);
    expect(geo.chartType).toBe("line");
    expect(geo.series).toBeUndefined();
  });
});
