import { describe, expect, it } from "vitest";
import { RULE_IDS, verify } from "../src/index";

describe("@chartear/verify skeleton", () => {
  it("导出 8 条规则 id", () => {
    expect(RULE_IDS).toHaveLength(8);
    expect(RULE_IDS).toContain("value_agree");
  });

  it("verify 尚未实现时抛出明确 TODO", () => {
    // @ts-expect-error 骨架阶段：verify 需要 ChartIR，这里只验证 TODO 行为
    expect(() => verify(undefined)).toThrow(/TODO\(verify\)/);
  });
});
