import { describe, expect, it } from "vitest";
import { extractGeometry } from "../src/index";

describe("@chartear/extract-geo skeleton", () => {
  it("未实现时返回 rejected Promise 且错误含 TODO", async () => {
    // @ts-expect-error 骨架阶段：不构造真实 ImageBitmap
    await expect(extractGeometry(undefined)).rejects.toThrow(/TODO\(extract-geo\)/);
  });
});
