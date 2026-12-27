import { describe, expect, it } from "vitest";
import { answer, overview, point } from "../src/index";

describe("@chartear/narrate skeleton", () => {
  it("导出 overview / point / answer 三个契约函数且未实现时抛 TODO", () => {
    // @ts-expect-error 骨架阶段：只验证 TODO 行为
    expect(() => overview(undefined)).toThrow(/TODO\(narrate\)/);
    // @ts-expect-error 骨架阶段
    expect(() => point(undefined, 0, 0)).toThrow(/TODO\(narrate\)/);
    // @ts-expect-error 骨架阶段
    expect(() => answer(undefined, "最高是哪年")).toThrow(/TODO\(narrate\)/);
  });
});
