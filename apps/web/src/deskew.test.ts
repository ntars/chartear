import { describe, expect, it } from "vitest";
import { estimateSkewAngle } from "./deskew";

function rotatedLines(deg: number): { x: number; y: number }[] {
  const t = Math.tan((deg * Math.PI) / 180);
  const pts: { x: number; y: number }[] = [];
  for (let x = 0; x < 300; x += 2) {
    for (const y0 of [100, 140, 180]) {
      pts.push({ x, y: y0 + Math.round(x * t) });
    }
  }
  return pts;
}

describe("estimateSkewAngle", () => {
  it("水平线束估计为 0°", () => {
    expect(Math.abs(estimateSkewAngle(rotatedLines(0), 300, 300))).toBeLessThanOrEqual(0.05);
  });

  it("顺时针 3° 倾斜估计约 3°", () => {
    const angle = estimateSkewAngle(rotatedLines(3), 300, 300);
    expect(Math.abs(angle - 3)).toBeLessThanOrEqual(0.25);
  });

  it("逆时针 2° 倾斜估计约 -2°", () => {
    const angle = estimateSkewAngle(rotatedLines(-2), 300, 300);
    expect(Math.abs(angle + 2)).toBeLessThanOrEqual(0.25);
  });
});
