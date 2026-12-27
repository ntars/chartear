import { describe, expect, it } from "vitest";
import { parseNumberText } from "../src/index";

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
