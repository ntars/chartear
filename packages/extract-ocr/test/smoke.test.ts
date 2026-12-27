import { describe, expect, it } from "vitest";
import { parseNumberText, runOcr } from "../src/index";

describe("@chartear/extract-ocr skeleton", () => {
  it("未实现时抛出明确 TODO", async () => {
    // @ts-expect-error 骨架阶段：不构造真实 ImageBitmap
    await expect(runOcr(undefined)).rejects.toThrow(/TODO\(extract-ocr\)/);
    expect(() => parseNumberText("1,234")).toThrow(/TODO\(extract-ocr\)/);
  });
});
