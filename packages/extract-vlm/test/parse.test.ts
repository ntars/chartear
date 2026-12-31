import { describe, expect, it } from "vitest";
import {
  VLM_CONFIDENCE_MAX,
  VLM_PROMPT,
  normalizeVlmResult,
  parseVlmOutput,
  parseVlmOutputWithRaw,
} from "../src/index";

describe("@chartear/extract-vlm 输出解析容错", () => {
  it("提示词按 SmolVLM 模板写死 schema：单行 JSON 例子、禁解释、置信度 0.1–0.6", () => {
    expect(VLM_PROMPT).toContain("one JSON object only");
    expect(VLM_PROMPT).toContain("No markdown");
    expect(VLM_PROMPT).toContain("0.1 to 0.6");
    // 例子本身必须能被自己的解析器读回（防止提示词与解析器漂移）
    const example = VLM_PROMPT.slice(VLM_PROMPT.indexOf("Example: ") + "Example: ".length);
    const parsed = parseVlmOutput(example);
    expect(parsed.chartType).toBe("bar");
    expect(parsed.title).toBe("Monthly sales");
    expect(parsed.readings).toEqual([{ index: 0, label: "Jan", value: 12, confidence: 0.5 }]);
  });

  it("代码块 + 尾逗号 + 数值字符串 + 置信度封顶", () => {
    const text =
      "```json\n" +
      '{"chartType":"bar","title":"月销量","axisSemantics":{"x":"月","y":"销量"},' +
      '"readings":[{"label":"1月","value":"12%","confidence":0.98},{"label":"2月","value":18,"confidence":0.5},],' +
      "}\n```";
    const result = parseVlmOutput(text);
    expect(result.chartType).toBe("bar");
    expect(result.title).toBe("月销量");
    expect(result.axisSemantics).toEqual({ x: "月", y: "销量" });
    expect(result.readings).toEqual([
      { index: 0, label: "1月", value: 12, confidence: VLM_CONFIDENCE_MAX },
      { index: 1, label: "2月", value: 18, confidence: 0.5 },
    ]);
  });

  it("读数没写 index 时按出现顺序补位；缺 confidence 取 0.5", () => {
    const text =
      '{"chartType":"line","title":"Temp","readings":[{"value":12,"confidence":0.5},{"label":"B","value":"18"}]}';
    const result = parseVlmOutput(text);
    expect(result.chartType).toBe("line");
    expect(result.readings).toEqual([
      { index: 0, value: 12, confidence: 0.5 },
      { index: 1, label: "B", value: 18, confidence: 0.5 },
    ]);
  });

  it("生成被截断（未闭合括号/尾逗号）时补全后仍能解析", () => {
    const text =
      '{"chartType":"pie","title":"Share","readings":[{"label":"A","value":40,"confidence":0.5},';
    const result = parseVlmOutput(text);
    expect(result.chartType).toBe("pie");
    expect(result.readings).toEqual([{ index: 0, label: "A", value: 40, confidence: 0.5 }]);
  });

  it("截断到没有任何右花括号时也能补全（如 data 数字数组截断）", () => {
    const raw = ` { "data": [${[14, ...Array(13).fill(13)].join(", ")},`;
    const result = parseVlmOutput(raw);
    expect(result.readings).toHaveLength(14);
    expect(result.readings[0]).toEqual({ index: 0, value: 14, confidence: 0.5 });
    expect(result.readings[13]).toEqual({ index: 13, value: 13, confidence: 0.5 });
    // 截断在对象/字符串中途也应补全或安全返回空，不抛错
    expect(() => parseVlmOutput('{"chartType":"bar","title":"abc')).not.toThrow();
    expect(parseVlmOutput('{"chartType":"bar","readings":[{"value":')).toEqual({ readings: [] });
  });

  it("无引号键与单引号 JSON 能修复", () => {
    const text = "{chartType:'bar', title:'Sales', readings:[{value:5, confidence:0.4}]}";
    const result = parseVlmOutput(text);
    expect(result.chartType).toBe("bar");
    expect(result.title).toBe("Sales");
    expect(result.readings).toEqual([{ index: 0, value: 5, confidence: 0.4 }]);
  });

  it("别名键与数字数组读数（values）", () => {
    const text =
      '{"chart_type":"bar chart","chartTitle":"年度销量","axis_semantics":{"xAxis":"年份","yAxis":"收入"},"values":[12,"18%"]}';
    const result = parseVlmOutput(text);
    expect(result.chartType).toBe("bar");
    expect(result.title).toBe("年度销量");
    expect(result.axisSemantics).toEqual({ x: "年份", y: "收入" });
    expect(result.readings).toEqual([
      { index: 0, value: 12, confidence: 0.5 },
      { index: 1, value: 18, confidence: 0.5 },
    ]);
  });

  it("正文夹带多余花括号时仍定位到结果对象", () => {
    const text = 'Sure {note} here: {"chartType":"line","title":"Trend","readings":[]}';
    const result = parseVlmOutput(text);
    expect(result.chartType).toBe("line");
    expect(result.title).toBe("Trend");
    expect(result.readings).toEqual([]);
  });

  it("全角 JSON 与全角数字能解析", () => {
    const text =
      "｛“chartType”：“pie”，“title”：“占比”，“readings”：［｛“value”：１２，“confidence”：０.４｝］｝";
    const result = parseVlmOutput(text);
    expect(result.chartType).toBe("pie");
    expect(result.title).toBe("占比");
    expect(result.readings).toEqual([{ index: 0, value: 12, confidence: 0.4 }]);
  });

  it("缺花括号但带字段名的键值文本补括号后解析", () => {
    const result = parseVlmOutput('chartType: "line", title: "Trend", readings: []');
    expect(result.chartType).toBe("line");
    expect(result.title).toBe("Trend");
  });

  it("parseVlmOutputWithRaw 保留原始输出供探针区分模型乱码与解析器丢弃，归一化后不带 rawText", () => {
    const rawJson = '{"chartType":"bar","readings":[{"value":12}]}';
    const parsed = parseVlmOutputWithRaw(rawJson);
    expect(parsed.chartType).toBe("bar");
    expect(parsed.readings).toEqual([{ index: 0, value: 12, confidence: 0.5 }]);
    expect(parsed.rawText).toBe(rawJson);
    expect(normalizeVlmResult(parsed)).toEqual({
      chartType: "bar",
      readings: [{ index: 0, value: 12, confidence: 0.5 }],
    });

    const prose = parseVlmOutputWithRaw(" 40%");
    expect(prose).toEqual({ readings: [], rawText: " 40%" });
    const garbage = parseVlmOutputWithRaw("b_b_b_b_b");
    expect(garbage).toEqual({ readings: [], rawText: "b_b_b_b_b" });
  });

  it("普通散文仍不猜：返回空读数", () => {
    expect(parseVlmOutput("This chart shows monthly sales from January to June.")).toEqual({
      readings: [],
    });
    expect(parseVlmOutput("")).toEqual({ readings: [] });
  });

  it("占位词与非法 index 被丢弃；显式 index 与位置读数可混用", () => {
    const result = normalizeVlmResult({
      chartType: "unknown",
      title: "N/A",
      axisSemantics: { x: "none", y: " — " },
      readings: [
        { index: 2, value: 30 },
        { index: -1, value: 99 },
        { index: 0, value: 10 },
        { value: 20 },
        { value: "abc" },
      ],
    });
    expect(result.chartType).toBe("unknown");
    expect(result.title).toBeUndefined();
    expect(result.axisSemantics).toBeUndefined();
    expect(result.readings).toEqual([
      { index: 0, value: 10, confidence: 0.5 },
      { index: 1, value: 20, confidence: 0.5 },
      { index: 2, value: 30, confidence: 0.5 },
    ]);
  });
});
