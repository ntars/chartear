import { describe, expect, it } from "vitest";
import { matchRecall, parseGoldNumbers } from "./chartarena";

describe("parseGoldNumbers", () => {
  it("带前导空序号列的年份 × 系列表：每年取 4 个百分比，表头不计", () => {
    const anno = [
      "### 图表29:全球手机出货量结构",
      "|  | 5G手机出货量 | 4G手机出货量 | 3G手机出货量 | 2G手机出货量 |",
      "| --- | --- | --- | --- | --- |",
      "| 2023 | 80% | 16% | 0% | 4% |",
      "| 2022 | 80% | 17% | 0% | 3% |",
    ].join("\n");
    expect(parseGoldNumbers(anno)).toEqual([80, 16, 0, 4, 80, 17, 0, 3]);
  });

  it("不带序号列的两行两列：跳过首列类别，只取数值列", () => {
    const anno = [
      "<pFig>柱状图1</pFig><quad>(0,0),(0,0)</quad>",
      "### 2011年12月末和2012年6月末网民城乡结构统计图",
      "| 地点 | 2011年12月末-占全国网民总数的百分比 | 2012年6月末-占全国网民总数的百分比 |",
      "| --- | --- | --- |",
      "| 城镇 | 73.5% | 72.9% |",
      "| 农村 | 26.5% | 27.1% |",
    ].join("\n");
    expect(parseGoldNumbers(anno)).toEqual([73.5, 72.9, 26.5, 27.1]);
  });

  it("货币、千分位、负号与纯数字表头分隔行", () => {
    const anno = ["| 月份 | 收入 |", "| --- | --- |", "| 1月 | ¥1,234.5 |", "| 2月 | −20 |"].join(
      "\n",
    );
    expect(parseGoldNumbers(anno)).toEqual([1234.5, -20]);
  });
});

describe("matchRecall", () => {
  it("同值一对一贪心匹配，重复值不重复计", () => {
    expect(matchRecall([80, 16, 16], [80.5, 16, 99])).toEqual({ gold: 3, matched: 2 });
  });

  it("容差为 ±max(5%, 0.02)：0 附近用绝对下限", () => {
    expect(matchRecall([0], [0.015]).matched).toBe(1);
    expect(matchRecall([0], [0.03]).matched).toBe(0);
    expect(matchRecall([100], [104.9]).matched).toBe(1);
    expect(matchRecall([100], [105.5]).matched).toBe(0);
  });
});
