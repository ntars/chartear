import { describe, expect, it } from "vitest";
import { analyzePixels, collapseTinyPieSlices } from "../src/index";

function blank(width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  return data;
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

function fillCircle(
  data: Uint8ClampedArray,
  width: number,
  cx: number,
  cy: number,
  r: number,
  rgb: [number, number, number],
) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y += 1) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x += 1) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) setPx(data, width, x, y, rgb);
    }
  }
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
    fillCircle(data, width, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, thickness / 2, rgb);
  }
}

function drawPie(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  slices: { sweep: number; color: [number, number, number] }[],
) {
  let start = 0;
  for (const slice of slices) {
    const end = start + slice.sweep;
    for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y += 1) {
      for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x += 1) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > radius * radius) continue;
        const ang = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
        const inSlice = ang >= start && ang < end;
        if (inSlice) setPx(data, width, x, y, slice.color);
      }
    }
    // 白色描边分隔扇区
    const rad = (end * Math.PI) / 180;
    for (let r = 0; r <= radius; r += 0.5) {
      setPx(data, width, cx + Math.sin(rad) * r, cy - Math.cos(rad) * r, [255, 255, 255]);
    }
    start = end;
  }
}

describe("extract-geo 折线图", () => {
  it("找出折线拐点，坐标接近真实数据点", () => {
    const w = 400;
    const h = 300;
    const data = blank(w, h);
    const pts = [
      { x: 60, y: 210 },
      { x: 130, y: 150 },
      { x: 200, y: 175 },
      { x: 270, y: 90 },
      { x: 340, y: 120 },
    ];
    for (let i = 1; i < pts.length; i += 1)
      drawLine(data, w, pts[i - 1]!, pts[i]!, 2.5, [220, 38, 38]);
    for (const p of pts) fillCircle(data, w, p.x, p.y, 3.5, [220, 38, 38]);

    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("line");
    expect(geo.points).toHaveLength(5);
    geo.points.forEach((p, i) => {
      expect(Math.abs(p.x - pts[i]!.x)).toBeLessThanOrEqual(2);
      expect(Math.abs(p.y - pts[i]!.y)).toBeLessThanOrEqual(3);
    });
  });

  it("网格线盖在折线上把连通域切断时仍还原整条折线", () => {
    const w = 400;
    const h = 300;
    const data = blank(w, h);
    const pts = [
      { x: 60, y: 210 },
      { x: 130, y: 150 },
      { x: 200, y: 175 },
      { x: 270, y: 90 },
      { x: 340, y: 120 },
    ];
    for (let i = 1; i < pts.length; i += 1)
      drawLine(data, w, pts[i - 1]!, pts[i]!, 2.5, [220, 38, 38]);
    for (const p of pts) fillCircle(data, w, p.x, p.y, 3.5, [220, 38, 38]);
    // 网格线画在折线上方（常见绘图顺序），把红色折线切成几段连通域
    for (const gy of [160, 100]) {
      for (let x = 40; x < 370; x += 1)
        for (let d = 0; d < 2; d += 1) setPx(data, w, x, gy + d, [229, 231, 235]);
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("line");
    expect(geo.points).toHaveLength(5);
    expect(Math.abs(geo.points[0]!.x - pts[0]!.x)).toBeLessThanOrEqual(3);
    expect(Math.abs(geo.points[4]!.x - pts[4]!.x)).toBeLessThanOrEqual(3);
  });

  it("中间点近似共线但带圆点标记时仍找回全部数据点", () => {
    const w = 400;
    const h = 300;
    const data = blank(w, h);
    // 后 4 个点严格共线：RDP 会把 240 / 300 当作直线上的点删掉，只能靠圆点标记找回
    const pts = [
      { x: 60, y: 220 },
      { x: 120, y: 160 },
      { x: 180, y: 200 },
      { x: 240, y: 170 },
      { x: 300, y: 140 },
      { x: 360, y: 110 },
    ];
    for (let i = 1; i < pts.length; i += 1)
      drawLine(data, w, pts[i - 1]!, pts[i]!, 2.5, [220, 38, 38]);
    for (const p of pts) fillCircle(data, w, p.x, p.y, 3.5, [220, 38, 38]);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("line");
    expect(geo.points).toHaveLength(6);
    geo.points.forEach((p, i) => {
      expect(Math.abs(p.x - pts[i]!.x)).toBeLessThanOrEqual(3);
      expect(Math.abs(p.y - pts[i]!.y)).toBeLessThanOrEqual(3);
    });
  });

  it("横轴/网格为灰色时不干扰彩色折线", () => {
    const w = 400;
    const h = 300;
    const data = blank(w, h);
    drawLine(data, w, { x: 60, y: 220 }, { x: 340, y: 80 }, 2.5, [37, 99, 235]);
    for (let x = 40; x < 370; x += 1) setPx(data, w, x, 240, [229, 231, 235]);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("line");
    expect(geo.points).toHaveLength(2);
  });
});

describe("extract-geo 饼图", () => {
  it("按颜色/描边切出 4 个扇区并给出中心与半径", () => {
    const w = 400;
    const h = 320;
    const data = blank(w, h);
    drawPie(data, w, h, 180, 160, 100, [
      { sweep: 144, color: [37, 99, 235] },
      { sweep: 90, color: [22, 163, 74] },
      { sweep: 72, color: [245, 158, 11] },
      { sweep: 54, color: [124, 58, 237] },
    ]);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("pie");
    expect(geo.pie).toBeDefined();
    expect(geo.slices).toHaveLength(4);
    expect(Math.abs((geo.pie?.cx ?? 0) - 180)).toBeLessThanOrEqual(2);
    expect(Math.abs((geo.pie?.cy ?? 0) - 160)).toBeLessThanOrEqual(2);
    expect(Math.abs((geo.pie?.radius ?? 0) - 100)).toBeLessThanOrEqual(2);
    const sweeps = geo.slices.map((s) => Math.round(s.endAngle - s.startAngle));
    expect(sweeps[0]).toBeGreaterThan(140);
    expect(sweeps[0]).toBeLessThan(148);
    expect(sweeps[3]).toBeGreaterThan(50);
    expect(sweeps[3]).toBeLessThan(58);
  });

  it("扇区无描边相邻时按颜色突变切分", () => {
    const w = 260;
    const h = 260;
    const data = blank(w, h);
    const cx = 130;
    const cy = 130;
    const r = 90;
    const slices: { sweep: number; color: [number, number, number] }[] = [
      { sweep: 180, color: [37, 99, 235] },
      { sweep: 180, color: [22, 163, 74] },
    ];
    let start = 0;
    for (const slice of slices) {
      const end = start + slice.sweep;
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const dx = x - cx;
          const dy = y - cy;
          if (dx * dx + dy * dy > r * r) continue;
          const ang = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
          if (ang >= start && ang < end) setPx(data, w, x, y, slice.color);
        }
      }
      start = end;
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("pie");
    expect(geo.slices).toHaveLength(2);
    expect(geo.slices.map((s) => Math.round(s.endAngle - s.startAngle))).toEqual([180, 180]);
  });

  it("柱状图不会被误判成饼图或折线", () => {
    const w = 400;
    const h = 300;
    const data = blank(w, h);
    for (let y = 100; y < 250; y += 1)
      for (let x = 50; x < 100; x += 1) setPx(data, w, x, y, [37, 99, 235]);
    for (let y = 60; y < 250; y += 1)
      for (let x = 140; x < 190; x += 1) setPx(data, w, x, y, [37, 99, 235]);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("bar");
  });
});

describe("extract-geo 评测回归（ChartArena 真实照片暴露的误判）", () => {
  it("图例色块 / 小方块标记不当作柱，折线仍判为折线", () => {
    const w = 400;
    const h = 300;
    const data = blank(w, h);
    const color: [number, number, number] = [220, 38, 38];
    drawLine(data, w, { x: 60, y: 180 }, { x: 340, y: 100 }, 2.5, color);
    // 底部三个 20×20 图例色块：满足旧「实心块」条件（高 ≥15、填充率高、同底线成簇），
    // 但整簇高度仅占图高 6.7%，不是柱
    for (let i = 0; i < 3; i += 1) {
      for (let y = 250; y < 270; y += 1)
        for (let x = 60 + i * 50; x < 80 + i * 50; x += 1) setPx(data, w, x, y, color);
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("line");
    expect(geo.bars).toHaveLength(0);
    expect(geo.points.length).toBeGreaterThanOrEqual(2);
  });

  it("顶部整条彩色标题横幅不影响饼图检出", () => {
    const w = 480;
    const h = 360;
    const data = blank(w, h);
    // 最大饱和连通域是标题横幅（480×45，长宽比 > 10），旧逻辑取最大块直接放弃
    for (let y = 0; y < 45; y += 1)
      for (let x = 0; x < w; x += 1) setPx(data, w, x, y, [37, 99, 235]);
    drawPie(data, w, h, 240, 210, 95, [
      { sweep: 144, color: [37, 99, 235] },
      { sweep: 90, color: [22, 163, 74] },
      { sweep: 72, color: [245, 158, 11] },
      { sweep: 54, color: [124, 58, 237] },
    ]);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("pie");
    expect(geo.slices).toHaveLength(4);
    expect(Math.abs((geo.pie?.cx ?? 0) - 240)).toBeLessThanOrEqual(3);
    expect(Math.abs((geo.pie?.cy ?? 0) - 210)).toBeLessThanOrEqual(3);
  });

  it("昏暗灰底照片用 Otsu 阈值分离深色柱，不因掩膜整图塌陷而漏检", () => {
    const w = 400;
    const h = 300;
    const data = blank(w, h);
    const bg: [number, number, number] = [130, 130, 130];
    const ink: [number, number, number] = [35, 35, 35];
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) setPx(data, w, x, y, bg);
    const bars: [number, number][] = [
      [50, 150],
      [140, 110],
      [230, 180],
    ];
    for (const [x0, yTop] of bars) {
      for (let y = yTop; y < 250; y += 1)
        for (let x = x0; x < x0 + 50; x += 1) setPx(data, w, x, y, ink);
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("bar");
    expect(geo.bars).toHaveLength(3);
    expect(geo.bars[1]!.yTop).toBeCloseTo(110, -1);
  });
});

describe("extract-geo 评测回归（ChartArena 第二轮：彩铅/灰阶饼图与深色网格折线）", () => {
  it("深色网格与同色折线粘连时抹掉长横竖线仍能还原折线", () => {
    const w = 360;
    const h = 240;
    const data = blank(w, h);
    const grid: [number, number, number] = [100, 100, 100];
    const ink: [number, number, number] = [30, 30, 30];
    for (let y = 40; y <= 200; y += 40) drawLine(data, w, { x: 20, y }, { x: 340, y }, 2, grid);
    for (let x = 40; x <= 320; x += 40) drawLine(data, w, { x, y: 20 }, { x, y: 220 }, 2, grid);
    const pts: [number, number][] = [
      [60, 180],
      [120, 110],
      [180, 150],
      [240, 80],
      [300, 120],
    ];
    for (let i = 1; i < pts.length; i += 1) {
      drawLine(
        data,
        w,
        { x: pts[i - 1]![0], y: pts[i - 1]![1] },
        { x: pts[i]![0], y: pts[i]![1] },
        4,
        ink,
      );
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("line");
    expect(geo.points.length).toBeGreaterThanOrEqual(2);
  });

  it("无饱和色的灰阶饼图（深灰扇区 + 浅色分界）按深色密度检出", () => {
    const w = 320;
    const h = 280;
    const data = blank(w, h);
    const cx = 160;
    const cy = 140;
    const r = 90;
    fillCircle(data, w, cx, cy, r, [100, 100, 100]);
    for (const deg of [0, 120, 240]) {
      const rad = (deg * Math.PI) / 180;
      drawLine(
        data,
        w,
        { x: cx, y: cy },
        { x: cx + Math.sin(rad) * r, y: cy - Math.cos(rad) * r },
        8,
        [255, 255, 255],
      );
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("pie");
    expect(geo.slices.length).toBeGreaterThanOrEqual(2);
    expect(Math.abs((geo.pie?.cx ?? 0) - cx)).toBeLessThanOrEqual(4);
    expect(Math.abs((geo.pie?.cy ?? 0) - cy)).toBeLessThanOrEqual(4);
  });

  it("彩铅低饱和扇区（chroma < 40）仍按颜色中值切出扇区", () => {
    const w = 320;
    const h = 300;
    const data = blank(w, h);
    const cx = 160;
    const cy = 150;
    const r = 90;
    // 扇区填充 chroma 20–32（达不到高饱和掩膜的 40），外围一圈饱和描边提供连通域种子
    drawPie(data, w, h, cx, cy, r, [
      { sweep: 140, color: [90, 70, 70] },
      { sweep: 110, color: [220, 200, 190] },
      { sweep: 110, color: [150, 180, 155] },
    ]);
    for (let i = 0; i < 720; i += 1) {
      const rad = (i / 720) * Math.PI * 2;
      for (let t = 0; t < 4; t += 1) {
        setPx(data, w, cx + Math.sin(rad) * (r + t), cy - Math.cos(rad) * (r + t), [210, 50, 50]);
      }
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("pie");
    expect(geo.slices).toHaveLength(3);
  });
});

describe("extract-geo 第十九轮：手绘饼图分段与灰阶椭圆稳健性", () => {
  it("手绘彩色饼：扇区内明暗笔触 + 深色分隔描边仍切出 4 个扇区（描边不被当成扇区、角度不丢）", () => {
    const w = 360;
    const h = 340;
    const data = blank(w, h);
    const cx = 180;
    const cy = 170;
    const r = 110;
    const sectors: { sweep: number; color: [number, number, number] }[] = [
      { sweep: 130, color: [40, 110, 190] },
      { sweep: 100, color: [230, 190, 20] },
      { sweep: 80, color: [50, 150, 60] },
      { sweep: 50, color: [190, 50, 150] },
    ];
    let start = 0;
    for (const slice of sectors) {
      const end = start + slice.sweep;
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y += 1) {
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x += 1) {
          const dx = x - cx;
          const dy = y - cy;
          if (dx * dx + dy * dy > r * r) continue;
          const ang = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
          if (ang < start || ang >= end) continue;
          // 马克笔/彩铅的明暗笔触：同色相、亮度沿角度起伏（不是换扇区）
          const shade = 0.78 + 0.18 * Math.sin(((ang * Math.PI) / 180) * 5 + start);
          setPx(data, w, x, y, [
            Math.round(slice.color[0] * shade),
            Math.round(slice.color[1] * shade),
            Math.round(slice.color[2] * shade),
          ]);
        }
      }
      // 手绘深色分隔描边（3–4px 宽，早期实现会把描边切成独立窄扇区并丢掉覆盖角）
      const rad = (end * Math.PI) / 180;
      drawLine(
        data,
        w,
        { x: cx, y: cy },
        { x: cx + Math.sin(rad) * r, y: cy - Math.cos(rad) * r },
        4,
        [28, 28, 30],
      );
      start = end;
    }
    // 外圈深色描边
    for (let i = 0; i < 720; i += 1) {
      const rad = (i / 720) * Math.PI * 2;
      fillCircle(data, w, cx + Math.sin(rad) * r, cy - Math.cos(rad) * r, 2, [28, 28, 30]);
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("pie");
    expect(geo.pie).toBeDefined();
    expect(Math.abs((geo.pie?.cx ?? 0) - cx)).toBeLessThanOrEqual(6);
    expect(Math.abs((geo.pie?.cy ?? 0) - cy)).toBeLessThanOrEqual(6);
    expect(geo.slices).toHaveLength(4);
    const sweeps = geo.slices
      .map((slice) => Array.from({ length: 1 }, () => slice.endAngle - slice.startAngle)[0]!)
      .sort((a, b) => b - a);
    const expected = [130, 100, 80, 50];
    for (let i = 0; i < expected.length; i += 1) {
      expect(Math.abs(sweeps[i]! - expected[i]!)).toBeLessThanOrEqual(10);
    }
    const total = sweeps.reduce((sum, v) => sum + v, 0);
    expect(total).toBeGreaterThan(359);
    expect(total).toBeLessThan(361);
  });

  it("灰阶白缝饼图：扇区间宽白缝（分离式）按亮缝/暗脊检出 3 个扇区，圆心不被白缝带偏", () => {
    const w = 320;
    const h = 300;
    const data = blank(w, h);
    const cx = 160;
    const cy = 150;
    const r = 95;
    // 均匀灰填充（落在深色掩膜里）
    fillCircle(data, w, cx, cy, r, [105, 105, 105]);
    // 三条宽白缝把圆盘切开，同时外圈保留深色描边（模拟分离式灰阶饼图）
    for (const deg of [0, 120, 240]) {
      const rad = (deg * Math.PI) / 180;
      drawLine(
        data,
        w,
        { x: cx, y: cy },
        { x: cx + Math.sin(rad) * r, y: cy - Math.cos(rad) * r },
        9,
        [252, 252, 252],
      );
    }
    for (let i = 0; i < 720; i += 1) {
      const rad = (i / 720) * Math.PI * 2;
      fillCircle(data, w, cx + Math.sin(rad) * r, cy - Math.cos(rad) * r, 2.5, [60, 60, 60]);
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("pie");
    expect(Math.abs((geo.pie?.cx ?? 0) - cx)).toBeLessThanOrEqual(7);
    expect(Math.abs((geo.pie?.cy ?? 0) - cy)).toBeLessThanOrEqual(7);
    expect(Math.abs((geo.pie?.radius ?? 0) - r)).toBeLessThanOrEqual(10);
    const sweeps = geo.slices
      .map((slice) => slice.endAngle - slice.startAngle)
      .filter((sweep) => sweep >= 60)
      .sort((a, b) => b - a);
    expect(sweeps.length).toBeGreaterThanOrEqual(3);
    for (const sweep of sweeps.slice(0, 3)) {
      expect(Math.abs(sweep - 120)).toBeLessThanOrEqual(12);
    }
  });
});

describe("extract-geo 评测回归（ChartArena 第四轮：斜线填充手绘柱与花纹灰阶饼）", () => {
  it("斜线填充的低填充率手绘柱（填充率 ~0.33）靠密度闭包合回实心柱", () => {
    const w = 320;
    const h = 240;
    const data = blank(w, h);
    const ink: [number, number, number] = [90, 90, 90];
    // 三根 30px 宽手绘柱，内部只画 45° 斜线（间距 6px、线宽 2px），原始掩膜里每根柱碎成多条细线
    const bars: { x0: number; yTop: number }[] = [
      { x0: 40, yTop: 120 },
      { x0: 130, yTop: 80 },
      { x0: 220, yTop: 150 },
    ];
    for (const bar of bars) {
      for (let y = bar.yTop; y < 200; y += 1) {
        for (let x = bar.x0; x < bar.x0 + 30; x += 1) {
          if ((x - bar.x0 + (y - bar.yTop)) % 6 < 2) setPx(data, w, x, y, ink);
        }
      }
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("bar");
    expect(geo.bars).toHaveLength(3);
    expect(geo.bars[0]!.yTop).toBeCloseTo(120, -1);
    expect(geo.bars[2]!.yTop).toBeCloseTo(150, -1);
  });

  it("花纹填充灰阶饼（无饱和色、深色掩膜无实心块）经边缘纹理密度定位并按径向长段切扇区", () => {
    const w = 320;
    const h = 300;
    const data = blank(w, h);
    const cx = 160;
    const cy = 150;
    const r = 90;
    // 饼内用浅灰点阵填充（lum≈190 不进深色掩膜，但亮度梯度 65 形成纹理），三条径向分界用深灰描边
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y += 1) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x += 1) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
        // 斜线排布：间距 4px、线宽 2px，亮度 190（不进深色掩膜），但相邻像素亮度差 65 形成高密度纹理
        const hatch = (x + y) % 4 < 2;
        setPx(data, w, x, y, hatch ? [190, 190, 190] : [255, 255, 255]);
      }
    }
    for (const deg of [0, 120, 240]) {
      const rad = (deg * Math.PI) / 180;
      drawLine(
        data,
        w,
        { x: cx, y: cy },
        { x: cx + Math.sin(rad) * r, y: cy - Math.cos(rad) * r },
        3,
        [60, 60, 60],
      );
    }
    // 外圈深灰描边：只占细环带，深色密度闭合后成环状而非实心圆盘（填充率 < 0.72），
    // 必须靠边缘纹理密度闭合成圆盘才能进入椭圆拟合
    // 描边略厚（向内 6px）：纹理密度闭包会把圆盘边缘收缩几像素，椭圆拟合半径比描边外缘小
    for (let i = 0; i < 1440; i += 1) {
      const rad = (i / 1440) * Math.PI * 2;
      for (let t = -6; t <= 2; t += 1) {
        setPx(data, w, cx + Math.sin(rad) * (r + t), cy - Math.cos(rad) * (r + t), [60, 60, 60]);
      }
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("pie");
    expect(geo.slices.length).toBeGreaterThanOrEqual(2);
    expect(Math.abs((geo.pie?.cx ?? 0) - cx)).toBeLessThanOrEqual(4);
    expect(Math.abs((geo.pie?.cy ?? 0) - cy)).toBeLessThanOrEqual(4);
  });
});

describe("extract-geo 横向条形图", () => {
  it("同基线向右伸出的横向条（宽 ≥ 2×厚、逐行分离）判为 bar 且标 horizontal", () => {
    const w = 320;
    const h = 220;
    const data = blank(w, h);
    const blue: [number, number, number] = [60, 120, 200];
    const rows: { y: number; len: number }[] = [
      { y: 30, len: 180 },
      { y: 70, len: 130 },
      { y: 110, len: 90 },
      { y: 150, len: 50 },
    ];
    for (const row of rows) {
      for (let y = row.y; y < row.y + 12; y += 1) {
        for (let x = 60; x < 60 + row.len; x += 1) setPx(data, w, x, y, blue);
      }
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("bar");
    expect(geo.horizontal).toBe(true);
    expect(geo.bars).toHaveLength(4);
    expect(geo.bars[0]!.yTop).toBeLessThan(geo.bars[3]!.yTop);
  });

  it("双向（负值向左、正值向右）横向条共享中间基线也能成簇", () => {
    const w = 340;
    const h = 220;
    const data = blank(w, h);
    const blue: [number, number, number] = [60, 120, 200];
    const bars: { x0: number; x1: number; y: number }[] = [
      { x0: 90, x1: 170, y: 30 },
      { x0: 170, x1: 290, y: 70 },
      { x0: 110, x1: 170, y: 110 },
      { x0: 170, x1: 240, y: 150 },
    ];
    for (const bar of bars) {
      for (let y = bar.y; y < bar.y + 14; y += 1) {
        for (let x = bar.x0; x < bar.x1; x += 1) setPx(data, w, x, y, blue);
      }
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("bar");
    expect(geo.horizontal).toBe(true);
    expect(geo.bars).toHaveLength(4);
  });
});

describe("extract-geo 评测回归（ChartArena 第五轮：线稿饼图与手绘网格折线）", () => {
  it("无填充线稿饼图（纸面受光不匀）靠 Hough 径向线与外缘椭圆拟合切出扇区", () => {
    const w = 320;
    const h = 300;
    const data = blank(w, h);
    const cx = 160;
    const cy = 150;
    const r = 90;
    // 纸面受光不匀：从左到右亮度 255→150 的横向渐变（右侧低于固定阈值 170，深色掩膜会把整片纸面染黑）
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const v = Math.round(255 - (105 * x) / (w - 1));
        setPx(data, w, x, y, [v, v, v]);
      }
    }
    const ink: [number, number, number] = [40, 40, 40];
    // 外圈描边
    for (let i = 0; i < 1440; i += 1) {
      const rad = (i / 1440) * Math.PI * 2;
      fillCircle(data, w, cx + Math.sin(rad) * r, cy - Math.cos(rad) * r, 1.5, ink);
    }
    // 9 条径向分界线（每 40° 一条）：方向模 180° 有 9 个不同方向，满足扇形校验
    for (let k = 0; k < 9; k += 1) {
      const rad = (k * 40 * Math.PI) / 180;
      drawLine(
        data,
        w,
        { x: cx, y: cy },
        { x: cx + Math.sin(rad) * r, y: cy - Math.cos(rad) * r },
        3,
        ink,
      );
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("pie");
    expect(geo.slices).toHaveLength(9);
    expect(Math.abs((geo.pie?.cx ?? 0) - cx)).toBeLessThanOrEqual(4);
    expect(Math.abs((geo.pie?.cy ?? 0) - cy)).toBeLessThanOrEqual(4);
    expect(Math.abs((geo.pie?.radius ?? 0) - r)).toBeLessThanOrEqual(6);
  });

  it("手绘断线网格折线：局部墨迹掩膜 + 投影抹网格，放宽种子门槛后颜色续接还原整条线", () => {
    const w = 360;
    const h = 200;
    const data = blank(w, h);
    const grid: [number, number, number] = [180, 180, 180];
    const ink: [number, number, number] = [50, 50, 50];
    // 网格只覆盖折线所在的小块区域：竖向 4 条（x=48/88/128/168，y=50..116），横向 2 条（y=50/116，x=48..176）
    // 竖向线长 67 < 0.35 倍图高（70）、横向线长 129 ≈ 0.35 倍图宽（126），投影窗口能整条盖住
    for (const gx of [48, 88, 128, 168]) {
      for (let y = 50; y <= 116; y += 1) setPx(data, w, gx, y, grid);
    }
    for (const gy of [50, 116]) {
      for (let x = 48; x <= 176; x += 1) setPx(data, w, x, gy, grid);
    }
    // 折线被竖向网格切成短段（每段宽 ~35 < 36 的常规种子门槛、且宽 ≥ 1.2×高，面积 ≥ 100），断口由颜色续接跨回
    const pts = [
      { x: 48, y: 104 },
      { x: 88, y: 80 },
      { x: 128, y: 104 },
      { x: 168, y: 80 },
    ];
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2);
      for (let s = 0; s <= steps; s += 1) {
        const t = s / steps;
        const x = a.x + (b.x - a.x) * t;
        // 在竖向网格线 ±2.5px 处留断口（模拟网格压住折线的断笔）
        if ([48, 88, 128, 168].some((gx) => Math.abs(x - gx) <= 2.5)) continue;
        fillCircle(data, w, x, a.y + (b.y - a.y) * t, 1.5, ink);
      }
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("line");
    expect(geo.points).toHaveLength(4);
    geo.points.forEach((p, i) => {
      expect(Math.abs(p.x - pts[i]!.x)).toBeLessThanOrEqual(6);
      expect(Math.abs(p.y - pts[i]!.y)).toBeLessThanOrEqual(6);
    });
  });
});

describe("extract-geo 评测回归（ChartArena 第六轮：深色背景亮柱与断笔陡峭折线）", () => {
  it("深蓝海报底亮色渐变柱（柱底淡出、底边不齐）靠亮度 Otsu 取亮区并放宽底边聚类容差", () => {
    const w = 400;
    const h = 260;
    const data = blank(w, h);
    // 深蓝底整图偏暗（亮度中位数 < 110）：深色掩膜几乎为空、饱和掩膜把整片底色连成一块，常规路径找不到柱
    for (let y = 0; y < h; y += 1)
      for (let x = 0; x < w; x += 1) setPx(data, w, x, y, [15, 35, 80]);
    // 4 根亮柱：自柱顶向下从亮黄渐变到暗橙（底部淡出），底边高度参差（198–216，相差 > 5px）
    const bars: { x0: number; top: number; bottom: number }[] = [
      { x0: 50, top: 110, bottom: 210 },
      { x0: 130, top: 70, bottom: 198 },
      { x0: 210, top: 130, bottom: 216 },
      { x0: 290, top: 60, bottom: 202 },
    ];
    for (const bar of bars) {
      for (let y = bar.top; y < bar.bottom; y += 1) {
        const t = (y - bar.top) / (bar.bottom - bar.top);
        const rgb: [number, number, number] = [
          Math.round(255 - 140 * t),
          Math.round(200 - 110 * t),
          Math.round(70 - 20 * t),
        ];
        for (let x = bar.x0; x < bar.x0 + 44; x += 1) setPx(data, w, x, y, rgb);
      }
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("bar");
    expect(geo.bars).toHaveLength(4);
    geo.bars.forEach((b, i) => {
      expect(Math.abs(b.yTop - bars[i]!.top)).toBeLessThanOrEqual(4);
      expect(Math.abs(b.yBottom - bars[i]!.bottom)).toBeLessThanOrEqual(4);
    });
  });

  it("断笔陡峭黑折线（每段宽高比 0.56 < 1.2）靠强墨迹掩膜放宽种子宽高比仍判为折线", () => {
    const w = 360;
    const h = 240;
    const data = blank(w, h);
    // 8 段陡峭折线（段内 dx=35、dy=55–60），每段两端各缩 6px 留断口：单段宽 ~26 < 36 的常规种子门槛，
    // 宽高比 ~0.56 低于 1.2，前三/四条路径都找不到种子；强墨迹路径把宽高比门槛放宽到 0.5 后选中并续接
    const pts: [number, number][] = [
      [60, 190],
      [95, 130],
      [130, 185],
      [165, 125],
      [200, 180],
      [235, 120],
      [270, 175],
      [305, 115],
    ];
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      const ux = dx / len;
      const uy = dy / len;
      drawLine(
        data,
        w,
        { x: a[0] + ux * 6, y: a[1] + uy * 6 },
        { x: b[0] - ux * 6, y: b[1] - uy * 6 },
        3,
        [25, 25, 25],
      );
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("line");
    expect(geo.points.length).toBeGreaterThanOrEqual(8);
    expect(geo.points.length).toBeLessThanOrEqual(20);
    // 折线整体从左下 (62,184) 蜿蜒升到右上 (304,121)：首末点落在两端附近、中途点都在图内
    expect(Math.abs(geo.points[0]!.x - 62)).toBeLessThanOrEqual(6);
    expect(Math.abs(geo.points[0]!.y - 184)).toBeLessThanOrEqual(6);
    const last = geo.points[geo.points.length - 1]!;
    expect(Math.abs(last.x - 304)).toBeLessThanOrEqual(6);
    expect(Math.abs(last.y - 121)).toBeLessThanOrEqual(6);
  });
});

describe("extract-geo 评测回归（ChartArena 第七轮：手绘斜线填充柱）", () => {
  it("紫边手绘斜线柱（低饱和铅笔斜线 + 纵轴/基线/类目字粘连）按基线切分后仍分出 4 根柱", () => {
    const w = 300;
    const h = 340;
    const data = blank(w, h);
    const pencil: [number, number, number] = [96, 96, 112];
    // 紫色波浪手绘边框：高饱和（chroma > 40），不进入局部墨迹掩膜
    const purple: [number, number, number] = [150, 90, 190];
    for (let x = 10; x < w - 10; x += 1) {
      setPx(data, w, x, Math.round(14 + 5 * Math.sin(x / 14)), purple);
      setPx(data, w, x, Math.round(h - 16 + 5 * Math.sin(x / 11)), purple);
      setPx(data, w, x, Math.round(14 + 5 * Math.sin(x / 14)) + 2, purple);
    }
    // 纵轴 + 基线（细笔画，与柱体、文字在掩膜里相连）
    drawLine(data, w, { x: 62, y: 70 }, { x: 62, y: 270 }, 2, pencil);
    drawLine(data, w, { x: 60, y: 270 }, { x: 272, y: 270 }, 2, pencil);
    // 4 根柱：内部为 45° 铅笔斜线填充（稀疏，单根线宽 1–2px），右侧第 4 根略高
    const bars: { x0: number; x1: number; top: number }[] = [
      { x0: 86, x1: 114, top: 170 },
      { x0: 128, x1: 156, top: 138 },
      { x0: 172, x1: 200, top: 186 },
      { x0: 216, x1: 246, top: 92 },
    ];
    for (const bar of bars) {
      for (let c = bar.x0 - (268 - bar.top); c < bar.x1; c += 5) {
        for (let y = bar.top; y < 268; y += 1) {
          const x = c + (268 - y);
          if (x >= bar.x0 && x <= bar.x1) setPx(data, w, x, y, pencil);
        }
      }
    }
    // 顶部标题与基线下方的类目文字（深色小块，紧贴基线下方）
    const textRow = (y0: number, items: { x: number; len: number }[]) => {
      for (const it of items)
        for (let x = it.x; x < it.x + it.len; x += 1)
          for (let y = y0; y < y0 + 9; y += 1) setPx(data, w, x, y, [40, 40, 40]);
    };
    textRow(34, [
      { x: 80, len: 24 },
      { x: 112, len: 24 },
      { x: 144, len: 24 },
      { x: 176, len: 24 },
      { x: 208, len: 24 },
    ]);
    textRow(278, [
      { x: 82, len: 30 },
      { x: 124, len: 30 },
      { x: 168, len: 30 },
      { x: 214, len: 34 },
    ]);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("bar");
    expect(geo.bars).toHaveLength(4);
    geo.bars.forEach((b, i) => {
      expect(Math.abs(b.x0 - bars[i]!.x0)).toBeLessThanOrEqual(6);
      expect(Math.abs(b.x1 - bars[i]!.x1)).toBeLessThanOrEqual(6);
      expect(Math.abs(b.yTop - bars[i]!.top)).toBeLessThanOrEqual(8);
      expect(Math.abs(b.yBottom - 268)).toBeLessThanOrEqual(6);
    });
  });
});

describe("extract-geo 评测回归（ChartArena 第十四轮：多系列折线合并域与图框排除）", () => {
  it("深色图框（像素全在包围盒四边）被排除，折线取自框内轨迹", () => {
    const w = 420;
    const h = 320;
    const data = blank(w, h);
    const ink: [number, number, number] = [50, 55, 70];
    // 2px 粗的空心矩形框：单连通域、低填充、perCol≈10，但像素全落在四边
    for (let x = 40; x <= 380; x += 1) {
      for (let t = 0; t < 2; t += 1) {
        setPx(data, w, x, 40 + t, ink);
        setPx(data, w, x, 279 - t, ink);
      }
    }
    for (let y = 40; y <= 280; y += 1) {
      for (let t = 0; t < 2; t += 1) {
        setPx(data, w, 40 + t, y, ink);
        setPx(data, w, 379 - t, y, ink);
      }
    }
    const pts = [
      { x: 80, y: 220 },
      { x: 150, y: 130 },
      { x: 220, y: 180 },
      { x: 290, y: 110 },
      { x: 340, y: 150 },
    ];
    for (let i = 1; i < pts.length; i += 1) drawLine(data, w, pts[i - 1]!, pts[i]!, 2.5, ink);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("line");
    expect(geo.points.length).toBeGreaterThanOrEqual(4);
    // 取到的是框内折线而不是矩形四角
    for (const p of geo.points) {
      expect(p.x).toBeGreaterThan(60);
      expect(p.x).toBeLessThan(360);
      expect(p.y).toBeGreaterThan(80);
      expect(p.y).toBeLessThan(240);
    }
  });

  it("彩色多系列交叉合并域（跨大半图宽、每列多段、perCol≈20）放宽每列像素上限后仍判为折线", () => {
    const w = 600;
    const h = 300;
    const data = blank(w, h);
    const red: [number, number, number] = [220, 38, 38];
    const blue: [number, number, number] = [37, 99, 235];
    // 两条 10px 粗的交叉直线在中心相交，饱和掩膜里连成一个域：每列 2 段、约 20 px
    drawLine(data, w, { x: 50, y: 60 }, { x: 550, y: 240 }, 10, red);
    drawLine(data, w, { x: 50, y: 240 }, { x: 550, y: 60 }, 10, blue);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("line");
    expect(geo.points.length).toBeGreaterThanOrEqual(2);
    expect(geo.trace?.length ?? 0).toBeGreaterThan(100);
  });
});

describe("extract-geo 评测回归（第十六轮：分组柱拆列、堆叠柱分段与浅黄柱）", () => {
  it("紧贴的异色分组柱（同一连通域两色）按列色差在 1px 缺口处拆成两根柱", () => {
    const w = 360;
    const h = 260;
    const data = blank(w, h);
    const base = 220;
    // 3 组，每组红/蓝两根紧贴（共享边界，饱和掩膜里连成一块）
    const red: [number, number, number] = [220, 60, 50];
    const blue: [number, number, number] = [50, 90, 210];
    const groups = [
      { x0: 60, hr: 90, hb: 60 },
      { x0: 150, hr: 70, hb: 110 },
      { x0: 240, hr: 100, hb: 80 },
    ];
    for (const g of groups) {
      for (let y = base - g.hr; y < base; y += 1)
        for (let x = g.x0; x < g.x0 + 16; x += 1) setPx(data, w, x, y, red);
      for (let y = base - g.hb; y < base; y += 1)
        for (let x = g.x0 + 16; x < g.x0 + 32; x += 1) setPx(data, w, x, y, blue);
    }
    for (let x = 40; x <= 300; x += 1) setPx(data, w, x, base + 4, [40, 40, 40]);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("bar");
    expect(geo.bars).toHaveLength(6);
    const xs = geo.bars.map((b) => b.x0).sort((a, b) => a - b);
    // 12 个相邻柱位都应有自己的 x0（间隔约 16px）
    for (let i = 1; i < xs.length; i += 1) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(10);
  });

  it("一根柱内三种颜色堆叠：按行中位色切出 3 段，段边界接近真实色块边界", () => {
    const w = 300;
    const h = 280;
    const data = blank(w, h);
    const top = 60;
    const bottom = 220;
    // 无间隙三段：上红 50px、中绿 60px、下蓝 50px
    const segs: { color: [number, number, number]; from: number; to: number }[] = [
      { color: [220, 70, 60], from: top, to: top + 50 },
      { color: [70, 180, 90], from: top + 50, to: top + 110 },
      { color: [60, 100, 210], from: top + 110, to: bottom },
    ];
    for (const s of segs)
      for (let y = s.from; y < s.to; y += 1)
        for (let x = 100; x < 140; x += 1) setPx(data, w, x, y, s.color);
    // 第二根同样是三色堆叠（真实堆叠图整组柱都分层）：整组过半才判 stacked
    const segs2: { color: [number, number, number]; from: number; to: number }[] = [
      { color: [220, 70, 60], from: 110, to: 150 },
      { color: [70, 180, 90], from: 150, to: 190 },
      { color: [60, 100, 210], from: 190, to: bottom },
    ];
    for (const s of segs2)
      for (let y = s.from; y < s.to; y += 1)
        for (let x = 180; x < 220; x += 1) setPx(data, w, x, y, s.color);
    for (let x = 80; x <= 240; x += 1) setPx(data, w, x, bottom + 4, [40, 40, 40]);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("bar");
    const stacked = geo.bars.find((b) => b.x0 < 120)!;
    expect(stacked.segments).toBeDefined();
    expect(stacked.segments!).toHaveLength(3);
    const [s0, s1, s2] = stacked.segments!;
    expect(Math.abs(s0!.yBottom - (top + 50))).toBeLessThanOrEqual(3);
    expect(Math.abs(s1!.yBottom - (top + 110))).toBeLessThanOrEqual(3);
    expect(s2!.yBottom).toBe(stacked.yBottom);
  });

  it("低饱和浅黄柱（chroma≈30，常规饱和掩膜漏掉）由柱检测专用掩膜补回", () => {
    const w = 360;
    const h = 260;
    const data = blank(w, h);
    const base = 220;
    const pale: [number, number, number] = [228, 224, 196];
    for (const x0 of [80, 160, 240]) {
      for (let y = base - 80; y < base; y += 1)
        for (let x = x0; x < x0 + 28; x += 1) setPx(data, w, x, y, pale);
    }
    for (let x = 60; x <= 300; x += 1) setPx(data, w, x, base + 4, [40, 40, 40]);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("bar");
    expect(geo.bars).toHaveLength(3);
  });
});

describe("extract-geo 饼图微小伪分界合并", () => {
  const slice = (start: number, sweep: number) => ({ startAngle: start, endAngle: start + sweep });

  it("夹在两个正常扇区之间的 <2%（7.2°）伪分界并入更大邻扇区，总覆盖角度不变", () => {
    const input = [slice(0, 108), slice(108, 4.3), slice(112.3, 36), slice(148.3, 175.7)];
    const out = collapseTinyPieSlices(input);
    expect(out).toHaveLength(3);
    // 4.3° 并入更大的左邻（108 > 36）
    const sweeps = out.map((s) => s.endAngle - s.startAngle);
    expect(sweeps[0]).toBeCloseTo(112.3, 5);
    expect(sweeps[1]).toBeCloseTo(36, 5);
    expect(sweeps[2]).toBeCloseTo(175.7, 5);
    const total = out.reduce((s, x) => s + (x.endAngle - x.startAngle), 0);
    expect(total).toBeCloseTo(324, 5);
  });

  it("真实小扇区（两侧或自身不小于阈值）与首尾切片不被合并", () => {
    const input = [
      slice(0, 3.6),
      slice(3.6, 72),
      slice(75.6, 10.8),
      slice(86.4, 72),
      slice(158.4, 5.4),
    ];
    const out = collapseTinyPieSlices(input);
    expect(out).toHaveLength(5);
    const sweeps = out.map((s) => s.endAngle - s.startAngle);
    [3.6, 72, 10.8, 72, 5.4].forEach((v, i) => expect(sweeps[i]).toBeCloseTo(v, 5));
  });

  it("相邻扇区也是微小段时不连锁误并（保留原始切片）", () => {
    const input = [
      slice(0, 108),
      slice(108, 4.3),
      slice(112.3, 4),
      slice(116.3, 108),
      slice(224.3, 135.7),
    ];
    const out = collapseTinyPieSlices(input);
    expect(out).toHaveLength(5);
  });
});

describe("extract-geo 第二十三轮：深底亮柱连通域切分与放宽轮择优", () => {
  it("相邻亮柱被顶部高光细线连成一块时按列亮像素数切开，仍分出 2 根独立柱", () => {
    const w = 220;
    const h = 200;
    const data = blank(w, h);
    for (let y = 0; y < h; y += 1)
      for (let x = 0; x < w; x += 1) setPx(data, w, x, y, [15, 35, 80]);
    const bright: [number, number, number] = [235, 245, 255];
    for (const x0 of [50, 110]) {
      for (let y = 40; y < 160; y += 1) {
        for (let x = x0; x < x0 + 24; x += 1) setPx(data, w, x, y, bright);
      }
    }
    // 顶部高光细线把两根柱连成一个连通域（宽 84、填充率 < 0.72）
    for (let x = 50; x < 134; x += 1) setPx(data, w, x, 40, bright);
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("bar");
    expect(geo.bars).toHaveLength(2);
    const xs = geo.bars.map((b) => b.x0).sort((a, b) => a - b);
    expect(xs[0]).toBeGreaterThanOrEqual(48);
    expect(xs[0]).toBeLessThanOrEqual(52);
    expect(xs[1]).toBeGreaterThanOrEqual(108);
    expect(xs[1]).toBeLessThanOrEqual(112);
  });

  it("严格轮（填充率 ≥0.72）漏掉的略低填充亮柱，在放宽轮柱数更多且同宽不重叠时被找回", () => {
    const w = 240;
    const h = 200;
    const data = blank(w, h);
    for (let y = 0; y < h; y += 1)
      for (let x = 0; x < w; x += 1) setPx(data, w, x, y, [15, 35, 80]);
    const bright: [number, number, number] = [235, 245, 255];
    // 两根满填充矩形柱
    for (const x0 of [40, 90]) {
      for (let y = 50; y < 160; y += 1) {
        for (let x = x0; x < x0 + 24; x += 1) setPx(data, w, x, y, bright);
      }
    }
    // 第三根上窄下宽（填充率约 0.65）：严格轮排除，放宽轮同宽（bbox 24）不重叠应纳入
    for (let y = 50; y < 160; y += 1) {
      const t = (y - 50) / 110;
      const half = 3 + t * 9;
      for (let x = Math.round(150 + 12 - half); x <= Math.round(150 + 12 + half); x += 1) {
        setPx(data, w, x, y, bright);
      }
    }
    const geo = analyzePixels(data, w, h);
    expect(geo.chartType).toBe("bar");
    expect(geo.bars).toHaveLength(3);
  });
});
