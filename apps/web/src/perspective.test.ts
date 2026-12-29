import { describe, expect, it } from "vitest";
import {
  detectLines,
  estimateHomography,
  inkPoints,
  type HoughLine,
  type PerspectiveEstimate,
} from "./perspective";

const W = 720;
const H = 480;

/** 理想坐标 (u∈[0,1], v=k 行) → 像素；gy>0 表示俯拍梯形（底边水平收窄）。 */
function project(u: number, v: number, gx: number, gy: number): [number, number] {
  const z = 1 + gx * u + gy * v;
  return [(96 + 580 * u) / z, (92 + 60 * v) / z];
}

function makeLine(x0: number, y0: number, x1: number, y1: number): HoughLine {
  let dx = x1 - x0;
  let dy = y1 - y0;
  // 与检测器同口径的规范方向：dx>0，或 dx≈0 时 dy>0（竖线朝下）
  if (dx < -1e-6 || (Math.abs(dx) <= 1e-6 && dy < 0)) {
    dx = -dx;
    dy = -dy;
    [x0, x1] = [x1, x0];
    [y0, y1] = [y1, y0];
  }
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const theta = (Math.atan2(uy, ux) * 180) / Math.PI;
  // 法线 (a,b)=(uy,-ux) 与方向 (-b,a)=(ux,uy) 垂直
  const a = uy;
  const b = -ux;
  const c = -(a * x0 + b * y0);
  return {
    theta,
    a,
    b,
    c,
    support: Math.round(len * 1.2),
    span: len,
    coverage: 1,
    xmin: x0,
    ymin: y0,
    xmax: x1,
    ymax: y1,
  };
}

function buildLines(gx: number, gy: number): HoughLine[] {
  const lines: HoughLine[] = [];
  for (let k = 0; k < 6; k += 1) {
    const [x0, y0] = project(0, k, gx, gy);
    const [x1, y1] = project(1, k, gx, gy);
    lines.push(makeLine(x0, y0, x1, y1));
  }
  // 竖轴 u=0：从顶 (v=0) 到底 (v=5)
  const top = project(0, 0, gx, gy);
  const bottom = project(0, 5, gx, gy);
  lines.push(makeLine(top[0], top[1], bottom[0], bottom[1]));
  return lines;
}

function mapIdeal(est: PerspectiveEstimate, u: number, v: number): [number, number] {
  const h = est.hom;
  const px = h[0]! * u + h[1]! * v + h[2]!;
  const py = h[3]! * u + h[4]! * v + h[5]!;
  const pz = h[6]! * u + h[7]! * v + h[8]!;
  return [px / pz, py / pz];
}

/** 在 RGBA 缓冲上画线（RGB 同值的中性深色 → 进入墨迹掩码）。 */
function drawLine(
  data: Uint8ClampedArray,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  shade = 55,
): void {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
  for (let i = 0; i <= steps; i += 1) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps);
    const y = Math.round(y0 + ((y1 - y0) * i) / steps);
    for (let dy = 0; dy <= 1; dy += 1) {
      const xx = Math.min(W - 1, Math.max(0, x));
      const yy = Math.min(H - 1, Math.max(0, y + dy));
      const o = (yy * W + xx) * 4;
      data[o] = shade;
      data[o + 1] = shade;
      data[o + 2] = shade;
      data[o + 3] = 255;
    }
  }
}

describe("perspective 直线检测与单应估计", () => {
  it("inkPoints 把白底上的中性深色轴/网格计入墨迹，彩色柱不计入", () => {
    const data = new Uint8ClampedArray(W * H * 4).fill(255);
    drawLine(data, 96, 92, 690, 92);
    // 一根彩色柱（蓝色）
    for (let y = 200; y < 398; y += 1) {
      for (let x = 120; x < 160; x += 1) {
        const o = (y * W + x) * 4;
        data[o] = 37;
        data[o + 1] = 99;
        data[o + 2] = 235;
      }
    }
    const pts = inkPoints(data, W, H);
    expect(pts.length).toBeGreaterThan(500);
    expect(pts.some((p) => p.y < 100 && p.x > 300 && p.x < 400)).toBe(true);
    // 蓝色柱不应出现在墨迹点里
    expect(pts.some((p) => p.x >= 120 && p.x < 160 && p.y >= 200 && p.y < 398)).toBe(false);
  });

  it("detectLines 在干净合成网格图上检出 6 条水平线 + 竖轴，且不误触发透视（null）", () => {
    const data = new Uint8ClampedArray(W * H * 4).fill(255);
    const lines = buildLines(0, 0);
    for (const l of lines) drawLine(data, l.xmin, l.ymin, l.xmax, l.ymax, 90);
    const pts = inkPoints(data, W, H);
    const xs = Float64Array.from(pts.map((p) => p.x));
    const ys = Float64Array.from(pts.map((p) => p.y));
    const detected = detectLines(xs, ys, W, H);
    const horiz = detected.filter((l) => Math.abs(l.theta) <= 22);
    const vert = detected.filter((l) => Math.abs(l.theta) >= 68);
    expect(horiz.length).toBeGreaterThanOrEqual(5);
    expect(vert.length).toBeGreaterThanOrEqual(1);
    // 已方正的图：单应退化为仿射，强度低于阈值 → 不做透视重采样
    expect(estimateHomography(detected, W, H)).toBeNull();
  });

  it("透视梯形的水平线族 + 竖轴可估计单应，并复现已知投影", () => {
    const gx = 0;
    const gy = 0.015;
    const lines = buildLines(gx, gy);
    const est = estimateHomography(lines, W, H);
    expect(est).not.toBeNull();
    if (!est) return;
    expect(est.m).toBe(6);
    expect(est.residual).toBeLessThan(1e-3);
    expect(est.strength).toBeGreaterThan(0.05);
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 5],
      [0, 5],
      [0.5, 2.5],
    ] as const) {
      const [px, py] = mapIdeal(est, u, v);
      const [ex, ey] = project(u, v, gx, gy);
      expect(Math.abs(px - ex)).toBeLessThan(2);
      expect(Math.abs(py - ey)).toBeLessThan(2);
    }
  });
});
