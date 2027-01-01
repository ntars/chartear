import { describe, expect, it } from "vitest";
import {
  binarizeCanvasInPlace,
  bleachSaturatedPixels,
  mergeOcrItems,
  parseNumberText,
  stretchContrastInPlace,
  type OcrItem,
} from "../src/index";

describe("@chartear/extract-ocr parseNumberText", () => {
  it("解析常见数字与单位", () => {
    expect(parseNumberText("45")).toBe(45);
    expect(parseNumberText("1,234")).toBe(1234);
    expect(parseNumberText("3.5")).toBe(3.5);
    expect(parseNumberText("-12")).toBe(-12);
    expect(parseNumberText("(12)")).toBe(-12);
    expect(parseNumberText("40%")).toBe(40);
    expect(parseNumberText("1.2万")).toBe(12000);
    expect(parseNumberText("3亿")).toBe(300000000);
    expect(parseNumberText("４５")).toBe(45);
    expect(parseNumberText("¥ 88")).toBe(88);
  });

  it("区间与非数字返回 null", () => {
    expect(parseNumberText("30–35")).toBeNull();
    expect(parseNumberText("abc")).toBeNull();
    expect(parseNumberText("")).toBeNull();
    expect(parseNumberText("—")).toBeNull();
  });
});

function box(
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  confidence: number,
): OcrItem {
  return { text, bbox: { x, y, width, height }, confidence };
}

describe("@chartear/extract-ocr 双遍 OCR 合并", () => {
  it("bleachSaturatedPixels 只漂白高饱和彩色像素", () => {
    const data = new Uint8ClampedArray([
      255,
      255,
      255,
      255, // 白
      100,
      100,
      100,
      255, // 灰（坐标轴/网格）
      37,
      99,
      235,
      255, // 蓝（图例色块/柱/扇区）
    ]);
    expect(bleachSaturatedPixels(data)).toBe(true);
    expect(Array.from(data.slice(0, 4))).toEqual([255, 255, 255, 255]);
    expect(Array.from(data.slice(4, 8))).toEqual([100, 100, 100, 255]);
    expect(Array.from(data.slice(8, 12))).toEqual([255, 255, 255, 255]);
    const plain = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]);
    expect(bleachSaturatedPixels(plain)).toBe(false);
  });

  it("重叠项取高置信度、不误并贴边分块，并去掉被包住的重复碎片", () => {
    const merged = mergeOcrItems(
      [
        box("TR", 470, 233, 30, 16, 0.63),
        box("市", 470, 269, 32, 16, 0.9),
        box("31%", 510, 271, 31, 12, 0.65),
        box("服务", 470, 305, 32, 16, 0.94),
        box("服", 470, 305, 16, 16, 0.9),
      ],
      [
        box("研发", 470, 233, 30, 16, 0.94),
        box("市", 470, 269, 32, 16, 0.93),
        box("场", 496, 267, 18, 14, 0.91),
        box("31%", 510, 271, 31, 12, 0.96),
      ],
    );
    expect(merged.map((m) => m.text)).toEqual(["研发", "场", "市", "31%", "服务"]);
    expect(merged.find((m) => m.text === "研发")?.confidence).toBe(0.94);
    expect(merged.find((m) => m.text === "服务")).toBeDefined();
  });
});

describe("@chartear/extract-ocr binarizeCanvasInPlace", () => {
  function rgba(lum: number): number[] {
    return [lum, lum, lum, 255];
  }

  it("固定阈值：低于阈值的像素变黑、高于变白（模糊图 25 的分离阈值 165/180）", () => {
    const data = new Uint8ClampedArray([...rgba(120), ...rgba(200), ...rgba(170)]);
    binarizeCanvasInPlace(data, 165);
    expect(data[0]).toBe(0);
    expect(data[4]).toBe(255);
    expect(data[8]).toBe(255);
    binarizeCanvasInPlace(new Uint8ClampedArray([...rgba(170)]), 180);
    // 固定阈值下 170 < 180 → 黑
    const d2 = new Uint8ClampedArray([...rgba(170), ...rgba(190)]);
    binarizeCanvasInPlace(d2, 180);
    expect(d2[0]).toBe(0);
    expect(d2[4]).toBe(255);
  });

  it("Otsu 自适应：白底黑字（含少量深色像素）自动分成两值", () => {
    const pixels: number[] = [];
    for (let i = 0; i < 400; i += 1) pixels.push(...rgba(250));
    for (let i = 0; i < 40; i += 1) pixels.push(...rgba(30));
    const data = new Uint8ClampedArray(pixels);
    binarizeCanvasInPlace(data);
    expect(data[0]).toBe(255); // 白底
    expect(data[400 * 4]).toBe(0); // 黑字
    expect(data[400 * 4 + 3]).toBe(255);
  });
});

describe("@chartear/extract-ocr stretchContrastInPlace（低对比手写/翻拍增强）", () => {
  it("低对比灰底手写笔迹被拉伸到接近全动态范围，均匀白底保持不变", () => {
    const pixels: number[] = [];
    for (let i = 0; i < 80; i += 1) pixels.push(200, 200, 200, 255); // 灰纸底
    for (let i = 0; i < 10; i += 1) pixels.push(160, 160, 160, 255); // 浅铅笔字
    const data = new Uint8ClampedArray(pixels);
    stretchContrastInPlace(data);
    expect(data[0]).toBeGreaterThanOrEqual(240); // 纸底拉白
    expect(data[80 * 4]).toBeLessThanOrEqual(40); // 笔迹拉黑
    const uniform = new Uint8ClampedArray(
      Array.from({ length: 40 }, () => [200, 200, 200, 255]).flat(),
    );
    stretchContrastInPlace(uniform);
    expect(Array.from(uniform.slice(0, 4))).toEqual([200, 200, 200, 255]);
  });
});
