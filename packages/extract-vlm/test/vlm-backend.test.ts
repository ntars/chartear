import { afterEach, describe, expect, it, vi } from "vitest";
import {
  VLM_CONFIDENCE_MAX,
  describeChart,
  loadWebGpuVlm,
  makeVlmBackend,
  parseVlmOutput,
  type VlmPointReading,
} from "../src/index";

const fakeImage = { width: 10, height: 10 } as ImageBitmap;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("@chartear/extract-vlm 后端适配", () => {
  it("从代码块/前后说明中抽取 JSON 并封顶置信度", () => {
    const text =
      'Here is the result:\n```json\n{"chartType":"bar","title":"2024 收入","yUnit":"亿元","readings":[{"index":0,"label":"甲","value":12,"confidence":0.95},{"index":1,"value":"bad"}]}\n```';
    const result = parseVlmOutput(text);
    expect(result.chartType).toBe("bar");
    expect(result.title).toBe("2024 收入");
    expect(result.readings).toEqual([{ index: 0, label: "甲", value: 12, confidence: 0.6 }]);
    expect(result.readings[0]!.confidence).toBeLessThanOrEqual(VLM_CONFIDENCE_MAX);
  });

  it("非 JSON 输出不猜：返回空读数", () => {
    expect(parseVlmOutput("I think this chart is about sales.")).toEqual({ readings: [] });
  });

  it("makeVlmBackend 走完处理器/生成/解码并只解码新生成 token", async () => {
    const calls: string[] = [];
    interface FakeTensor {
      dims: number[];
      slice(...args: unknown[]): FakeTensor;
    }
    const tensor = (dims: number[]): FakeTensor => ({
      dims,
      slice(...args: unknown[]) {
        calls.push(`slice:${JSON.stringify(args)}`);
        return tensor(args[0] === null ? [1, 5] : []);
      },
    });
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        width: number;
        height: number;
        constructor(width: number, height: number) {
          this.width = width;
          this.height = height;
        }
        getContext() {
          return { fillStyle: "", fillRect: () => undefined, drawImage: () => undefined };
        }
      },
    );
    const backend = makeVlmBackend(
      { RawImage: { fromCanvas: () => "raw-image" } },
      Object.assign(
        (text: string, images: unknown[]) => {
          calls.push(`processor:${text}:${images.length}`);
          return Promise.resolve({ input_ids: tensor([1, 7]), pixel_values: "px" });
        },
        {
          apply_chat_template: (messages: unknown, opts: unknown) => {
            calls.push(`template:${JSON.stringify(opts)}`);
            return "TEMPLATE";
          },
          batch_decode: (batch: unknown, opts: unknown) => {
            calls.push(`decode:${JSON.stringify(opts)}`);
            void batch;
            return ['{"title":"{not json}","readings":[{"index":2,"value":7.5,"confidence":0.8}]}'];
          },
        },
      ),
      {
        generate: (options: Record<string, unknown>) => {
          calls.push(`generate:${String(options.max_new_tokens)}:${String(options.do_sample)}`);
          expect(options.pixel_values).toBe("px");
          return Promise.resolve(tensor([1, 12]));
        },
      },
      "fake-model",
    );
    const raw = (await backend.run(fakeImage, "PROMPT")) as {
      title?: string;
      readings: VlmPointReading[];
    };
    expect(backend.id).toBe("fake-model");
    expect(raw.title).toBe("{not json}");
    expect(raw.readings[0]).toEqual({ index: 2, value: 7.5, confidence: 0.6 });
    expect((raw as { rawText?: string }).rawText).toContain('"readings"');
    expect(
      calls.some((c) => c.startsWith("template:") && c.includes("add_generation_prompt")),
    ).toBe(true);
    expect(calls.some((c) => c === "processor:TEMPLATE:1")).toBe(true);
    expect(calls.some((c) => c === "generate:160:false")).toBe(true);
    expect(calls.some((c) => c.startsWith("slice:"))).toBe(true);
    expect(calls.some((c) => c.startsWith("decode:") && c.includes("skip_special_tokens"))).toBe(
      true,
    );
  });

  it("生成卡住时超时放弃，describeChart 静默返回空结果", async () => {
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        width: number;
        height: number;
        constructor(width: number, height: number) {
          this.width = width;
          this.height = height;
        }
        getContext() {
          return { fillStyle: "", fillRect: () => undefined, drawImage: () => undefined };
        }
      },
    );
    const fakeTensor = {
      dims: [1, 4],
      slice: () => fakeTensor,
    };
    const backend = makeVlmBackend(
      { RawImage: { fromCanvas: () => "raw-image" } },
      Object.assign(() => Promise.resolve({ input_ids: fakeTensor }), {
        apply_chat_template: () => "TEMPLATE",
        batch_decode: () => [""],
      }),
      { generate: () => new Promise(() => undefined) },
      "hanging-model",
      20,
    );
    const result = await describeChart(fakeImage, { id: "hanging-model", backend });
    expect(result).toEqual({ readings: [] });
  });

  it("无 WebGPU 设备时直接返回 unavailable，不加载模型", async () => {
    const res = await loadWebGpuVlm();
    expect(res.status).toBe("unavailable");
    if (res.status === "unavailable") expect(res.reason).toContain("WebGPU");
  });
});
