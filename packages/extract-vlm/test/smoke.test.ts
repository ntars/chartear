import { describe, expect, it } from "vitest";
import { describeChart, detectTier } from "../src/index";

describe("@chartear/extract-vlm skeleton", () => {
  it("Node 环境无 navigator.gpu → Tier 0", () => {
    expect(detectTier()).toBe("tier0");
  });

  it("describeChart 未实现时抛出 TODO", async () => {
    // @ts-expect-error 骨架阶段：不构造真实 ImageBitmap
    await expect(describeChart(undefined, { id: "smolvlm-500m" })).rejects.toThrow(
      /TODO\(extract-vlm\)/,
    );
  });
});
