import { describe, expect, it } from "vitest";
import {
  axisTicksSuspicious,
  rebuildTickModel,
  type TickCandidateGroup,
} from "../src/axis-rebuild";

function group(pixel: number, rawValues: number[], cropValues: number[] = []): TickCandidateGroup {
  return { pixel, rawValues, cropValues };
}

describe("@chartear/ir axisTicksSuspicious", () => {
  it("刻度不足 2 个不算可疑；只有 2 个刻度没有冗余验证，算可疑", () => {
    expect(axisTicksSuspicious([])).toBe(false);
    expect(axisTicksSuspicious([{ value: 10, pixel: 100 }])).toBe(false);
    expect(
      axisTicksSuspicious([
        { value: 100, pixel: 100 },
        { value: 50, pixel: 200 },
      ]),
    ).toBe(true);
  });

  it("间隔均匀、步长圆整、读数都是步长的整数倍时不可疑", () => {
    expect(
      axisTicksSuspicious([
        { value: 100, pixel: 100 },
        { value: 80, pixel: 140 },
        { value: 60, pixel: 180 },
        { value: 40, pixel: 220 },
        { value: 20, pixel: 260 },
      ]),
    ).toBe(false);
  });

  it("相邻刻度差值明显不均时可疑", () => {
    expect(
      axisTicksSuspicious([
        { value: 100, pixel: 100 },
        { value: 80, pixel: 140 },
        { value: 70, pixel: 180 },
        { value: 60, pixel: 220 },
      ]),
    ).toBe(true);
  });

  it("步长非圆整（如 7、11、0.3）时可疑", () => {
    expect(
      axisTicksSuspicious([
        { value: 28, pixel: 100 },
        { value: 21, pixel: 140 },
        { value: 14, pixel: 180 },
        { value: 7, pixel: 220 },
      ]),
    ).toBe(true);
    expect(
      axisTicksSuspicious([
        { value: 55, pixel: 100 },
        { value: 44, pixel: 140 },
        { value: 33, pixel: 180 },
        { value: 22, pixel: 220 },
      ]),
    ).toBe(true);
  });

  it("读数不是步长整数倍（错读截断）时可疑", () => {
    // 100/80/60/4/2：步长中位数仍为 20，但 4、2 不是 20 的整数倍
    expect(
      axisTicksSuspicious([
        { value: 100, pixel: 100 },
        { value: 80, pixel: 140 },
        { value: 60, pixel: 180 },
        { value: 4, pixel: 220 },
        { value: 2, pixel: 260 },
      ]),
    ).toBe(true);
  });
});

describe("@chartear/ir rebuildTickModel", () => {
  it("由整页残读 + 裁剪候选重建等差刻度模型", () => {
    const model = rebuildTickModel([
      group(100, [103], [100]),
      group(140, [], [80]),
      group(180, [69], [60]),
      group(220, [40], [40]),
      group(260, [29], [20]),
    ]);
    expect(model).not.toBeNull();
    expect(model?.values).toEqual([100, 80, 60, 40, 20]);
    expect(model?.step).toBe(-20);
    expect(model?.exact).toBe(5);
  });

  it("截尾读数（8 ↔ 80）按 ×10/÷10 记半支持", () => {
    // 低清图「80」「60」「40」被截成「8」「6」「4」：模型靠 scaled 命中后两位
    const scaled = rebuildTickModel([
      group(100, [100], [100]),
      group(140, [80], []),
      group(180, [6], []),
      group(220, [4], []),
    ]);
    expect(scaled?.values).toEqual([100, 80, 60, 40]);
    expect(scaled?.exact).toBe(2);
    expect(scaled?.scaled).toBe(2);
  });

  it("刻度数不足或有效位置不足时返回 null", () => {
    expect(rebuildTickModel([])).toBeNull();
    expect(rebuildTickModel([group(100, [100])])).toBeNull();
    expect(
      rebuildTickModel([group(100, [100]), group(140, []), group(180, []), group(220, [40])]),
    ).toBeNull();
  });

  it("原始读数自洽（解释多数位置）时不做重建，防止截尾候选拼出小 10 倍模型", () => {
    // 全读大/小一成但彼此自洽：110、99、77、44 不是等差；用真实回归场景 110/88/66/44
    // （等差但步长 22 不圆整），不应被截尾候选 10/8/6/4 拼出的模型顶掉
    const model = rebuildTickModel([
      group(100, [110, 10], [10]),
      group(140, [88, 8], [8]),
      group(180, [66, 6], [6]),
      group(220, [44, 4], [4]),
    ]);
    expect(model).toBeNull();
  });

  it("模型必须解释绝大多数有候选的位置，不能只挑巧合读数", () => {
    const model = rebuildTickModel([
      group(100, [100], [100]),
      group(140, [80], [80]),
      group(180, [37], [37]),
      group(220, [19], [19]),
    ]);
    expect(model).toBeNull();
  });

  it("候选无法组成圆整步长等差序列时返回 null", () => {
    const model = rebuildTickModel([
      group(100, [10], [10]),
      group(140, [25], [25]),
      group(180, [41], [41]),
    ]);
    expect(model).toBeNull();
  });

  it("只接受自上而下递减（y 越大刻度值越小）", () => {
    const model = rebuildTickModel([
      group(100, [0], [0]),
      group(140, [20], [20]),
      group(180, [40], [40]),
    ]);
    expect(model).toBeNull();
  });

  it("分组乱序时按 pixel 升序排列输出", () => {
    const model = rebuildTickModel([
      group(220, [4]),
      group(140, [80]),
      group(100, [100]),
      group(180, [6]),
    ]);
    expect(model?.values).toEqual([100, 80, 60, 40]);
    expect(model?.step).toBe(-20);
    expect(model?.exact).toBe(2);
  });
});

describe("@chartear/ir rebuildTickModel 对数（等比）刻度", () => {
  it("十倍档刻度缺一个读数：按 ×0.1 等比补全（1000 / 乱码 / 10 / 1 → 1000/100/10/1）", () => {
    const model = rebuildTickModel([
      group(100, [1000]),
      group(160, []),
      group(220, [10]),
      group(280, [1]),
    ]);
    expect(model?.log).toBe(true);
    expect(model?.values).toEqual([1000, 100, 10, 1]);
    expect(model?.step).toBeCloseTo(0.1, 6);
  });

  it("等比 ×2 刻度里一个刻度末位被截（20 读成 2）→ 补回 80/40/20/10", () => {
    const model = rebuildTickModel([
      group(100, [80]),
      group(140, [40]),
      group(180, [2]),
      group(220, [10]),
    ]);
    expect(model?.log).toBe(true);
    expect(model?.values).toEqual([80, 40, 20, 10]);
    expect(model?.step).toBeCloseTo(0.5, 6);
  });

  it("读对的十倍档刻度重建结果与原值一致（仍然选等比模型）", () => {
    const model = rebuildTickModel([
      group(100, [1000]),
      group(160, [100]),
      group(220, [10]),
      group(280, [1]),
    ]);
    expect(model?.log).toBe(true);
    expect(model?.values).toEqual([1000, 100, 10, 1]);
  });
});

describe("@chartear/ir rebuildTickModel 常见整数步长（3/4/6/8）", () => {
  it("步长 6（42/36/30/24/18/12，其中 36 被读成 6）可重建", () => {
    const model = rebuildTickModel([
      group(50, [42]),
      group(64, [6]),
      group(78, [30]),
      group(92, [24]),
      group(106, [18]),
      group(120, [12]),
    ]);
    expect(model).not.toBeNull();
    expect(model?.step).toBe(-6);
    expect(model?.values).toEqual([42, 36, 30, 24, 18, 12]);
  });

  it("步长 4（0/4/8/12）可重建，且 1/2/5 模型仍优先", () => {
    // 4 被读成 40（截尾/多写一位），等差步长 -4 的模型仍可解释（40 ÷ 10 = 4）
    const four = rebuildTickModel([
      group(100, [12]),
      group(120, [8]),
      group(140, [40]),
      group(160, [0]),
    ]);
    expect(four?.step).toBe(-4);
    expect(four?.values).toEqual([12, 8, 4, 0]);
    // 原始读数已经自洽（100/50/0 完美等差）时不重建，保持原标定
    const nice = rebuildTickModel([group(100, [100]), group(150, [50]), group(200, [0])]);
    expect(nice).toBeNull();
  });
});
