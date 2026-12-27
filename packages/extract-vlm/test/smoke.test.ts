import { describe, expect, it } from "vitest";
import {
  VLM_CONFIDENCE_MAX,
  VLM_PROMPT,
  describeChart,
  detectTier,
  normalizeVlmResult,
  type ModelHandle,
} from "../src/index";

// 骨架阶段不构造真实 ImageBitmap：describeChart 不读取像素，只透传给后端。
const fakeImage = {} as ImageBitmap;

describe("@chartear/extract-vlm 骨架", () => {
  it("Node 环境无 navigator.gpu → Tier 0", () => {
    expect(detectTier()).toBe("tier0");
  });

  it("未提供后端时静默返回空结果，不抛错", async () => {
    await expect(describeChart(fakeImage, { id: "smolvlm-500m" })).resolves.toEqual({
      readings: [],
    });
  });

  it("后端调用失败时回退为空结果（Tier 0 不受影响）", async () => {
    const model: ModelHandle = {
      id: "smolvlm-500m",
      backend: {
        id: "smolvlm-500m",
        run: () => Promise.reject(new Error("webgpu unavailable")),
      },
    };
    await expect(describeChart(fakeImage, model)).resolves.toEqual({ readings: [] });
  });

  it("后端返回结果经归一化：置信度封顶 0.6、丢弃非法读数、按 index 排序", async () => {
    let receivedPrompt = "";
    const model: ModelHandle = {
      id: "smolvlm-500m",
      backend: {
        id: "smolvlm-500m",
        run: (_img, prompt) => {
          receivedPrompt = prompt;
          return Promise.resolve({
            chartType: "bar",
            title: " 年度销量 ",
            axisSemantics: { x: "年份", y: "  " },
            extra: "ignored",
            readings: [
              { index: 2, label: "2024", value: 42, confidence: 0.99 },
              { index: 0, value: 10, confidence: -3 },
              { index: -1, value: 99, confidence: 0.5 },
              { index: 1, value: "bad", confidence: 0.5 },
              { index: 1, value: Number.NaN, confidence: 0.5 },
              { index: 2, value: 77, confidence: 0.5 },
              { index: 3, value: 5, confidence: 0.4, label: " " },
            ],
          });
        },
      },
    };

    const result = await describeChart(fakeImage, model);

    expect(receivedPrompt).toBe(VLM_PROMPT);
    expect(result).toEqual({
      chartType: "bar",
      title: "年度销量",
      axisSemantics: { x: "年份" },
      readings: [
        { index: 0, value: 10, confidence: 0 },
        { index: 2, label: "2024", value: 42, confidence: VLM_CONFIDENCE_MAX },
        { index: 3, value: 5, confidence: 0.4 },
      ],
    });
  });

  it("normalizeVlmResult 拒绝非对象与非法图型", () => {
    expect(normalizeVlmResult(null)).toEqual({ readings: [] });
    expect(normalizeVlmResult("bar")).toEqual({ readings: [] });
    expect(normalizeVlmResult({ chartType: "scatter" })).toEqual({ readings: [] });
  });
});
