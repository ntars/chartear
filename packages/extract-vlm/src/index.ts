import type { ChartType } from "@chartear/ir";

/** C 路单点置信度上限（手册 §13.3 / §14.2）。 */
export const VLM_CONFIDENCE_MAX = 0.6;

const CHART_TYPES: readonly ChartType[] = ["bar", "line", "pie", "unknown"];

/** 骨架阶段固定的提示词；W3 接入真实模型时再按模型模板细化。 */
export const VLM_PROMPT =
  "Read the chart image. Reply with JSON only: " +
  '{"chartType":"bar|line|pie|unknown","title":"...","axisSemantics":{"x":"...","y":"..."},' +
  '"readings":[{"index":0,"label":"...","value":0,"confidence":0.5}]}. ' +
  "Only estimate readings that are missing; confidence must be <= 0.6.";

/**
 * 可插拔推理后端（手册 §13.3）。
 * 骨架阶段只定义契约：真实 WebGPU 模型加载与提示词适配在 W3 接入。
 */
export interface VlmBackend {
  /** 模型标识（用于日志与缓存键），可与 ModelHandle.id 相同。 */
  id: string;
  /** 运行一次推理，返回未校验的原始结果。 */
  run(image: ImageBitmap, prompt: string): Promise<unknown>;
}

export interface ModelHandle {
  id: string;
  /** 未提供后端时 describeChart 静默返回空结果，Tier 0 不受影响。 */
  backend?: VlmBackend;
}

export interface VlmPointReading {
  index: number;
  label?: string;
  value: number;
  /** 上限 0.6（手册 §13.3）。 */
  confidence: number;
}

/** C 路输出（手册 §13.3）：只做类型/主题、轴语义、缺失点粗读。 */
export interface VlmResult {
  chartType?: ChartType;
  title?: string;
  axisSemantics?: { x?: string; y?: string };
  readings: VlmPointReading[];
}

const EMPTY_RESULT: VlmResult = { readings: [] };

/** 手册 §15.1：按设备能力探测档位；首帧失败/无 gpu 一律回退 Tier 0。 */
export function detectTier(): "tier0" | "tier1" {
  const nav = globalThis.navigator as
    (Navigator & { gpu?: unknown; deviceMemory?: number }) | undefined;
  const gpu = nav?.gpu;
  const mem = nav?.deviceMemory ?? 4;
  return gpu && mem >= 4 ? "tier1" : "tier0";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text.length > 0 ? text : undefined;
}

function normalizeReading(raw: unknown): VlmPointReading | null {
  if (!isRecord(raw)) return null;
  const index = raw.index;
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0) return null;
  const value = raw.value;
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rawConfidence = typeof raw.confidence === "number" ? raw.confidence : 0;
  const confidence = Number.isFinite(rawConfidence)
    ? Math.min(VLM_CONFIDENCE_MAX, Math.max(0, rawConfidence))
    : 0;
  const label = nonEmptyString(raw.label);
  const reading: VlmPointReading = { index, value, confidence };
  if (label) reading.label = label;
  return reading;
}

/** 把后端原始输出归一化为 VlmResult：丢弃非法项、置信度封顶 0.6。 */
export function normalizeVlmResult(raw: unknown): VlmResult {
  if (!isRecord(raw)) return { ...EMPTY_RESULT };
  const result: VlmResult = { readings: [] };

  if (typeof raw.chartType === "string" && CHART_TYPES.includes(raw.chartType as ChartType)) {
    result.chartType = raw.chartType as ChartType;
  }
  const title = nonEmptyString(raw.title);
  if (title) result.title = title;

  if (isRecord(raw.axisSemantics)) {
    const x = nonEmptyString(raw.axisSemantics.x);
    const y = nonEmptyString(raw.axisSemantics.y);
    if (x || y) {
      result.axisSemantics = {};
      if (x) result.axisSemantics.x = x;
      if (y) result.axisSemantics.y = y;
    }
  }

  if (Array.isArray(raw.readings)) {
    const seen = new Set<number>();
    raw.readings.forEach((item) => {
      const reading = normalizeReading(item);
      if (!reading || seen.has(reading.index)) return;
      seen.add(reading.index);
      result.readings.push(reading);
    });
    result.readings.sort((a, b) => a.index - b.index);
  }

  return result;
}

/**
 * C 路 VLM 增强（手册 §13.3）骨架实现：
 * 懒加载、可取消、不得覆盖 A/B；模型不可用或调用失败时静默返回空结果。
 */
export async function describeChart(img: ImageBitmap, model: ModelHandle): Promise<VlmResult> {
  const backend = model?.backend;
  if (!backend) return { ...EMPTY_RESULT };
  try {
    const raw = await backend.run(img, VLM_PROMPT);
    return normalizeVlmResult(raw);
  } catch {
    return { ...EMPTY_RESULT };
  }
}

/** Tier 1 默认模型：SmolVLM-500M-Instruct（Apache-2.0，q4 量化）。 */
export const VLM_MODEL_ID = "HuggingFaceTB/SmolVLM-500M-Instruct";
/** 浏览器 ESM 分发（jsDelivr 打包版，不进入本站 bundle；可由部署方覆盖）。 */
export const VLM_CDN_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/+esm";
/** 模型文件默认来源：hf-mirror 镜像（中国大陆可直连）；官方源可用 VITE_VLM_HOST=https://huggingface.co/ 覆盖。 */
export const VLM_DEFAULT_REMOTE_HOST = "https://hf-mirror.com/";

export type VlmDtype = "q4" | "q4f16" | "fp16" | "q8" | "int8" | "uint8";

export interface VlmLoadProgress {
  phase: "library" | "processor" | "model";
  /** 0..1（按阶段近似进度）。 */
  progress: number;
  status: string;
  file?: string;
}

export interface VlmLoadOptions {
  modelId?: string;
  cdnUrl?: string;
  remoteHost?: string;
  /** 默认 webgpu；测试或降级可显式指定 wasm。 */
  device?: "webgpu" | "wasm";
  dtype?: VlmDtype;
  signal?: AbortSignal;
  onProgress?: (progress: VlmLoadProgress) => void;
}

export type VlmLoadResult =
  | { status: "ready"; backend: VlmBackend; modelId: string; loadMs: number }
  | { status: "unavailable"; reason: string };

interface TfTensor {
  dims: number[];
  slice(...args: unknown[]): TfTensor;
}

type TfProcessorInputs = { input_ids?: TfTensor } & Record<string, unknown>;

interface TfProcessor {
  apply_chat_template(messages: unknown, options?: unknown): string;
  (text: string, images: unknown[]): Promise<TfProcessorInputs>;
  batch_decode(batch: TfTensor, options?: unknown): string[];
}

interface TfModel {
  generate(options: Record<string, unknown>): Promise<TfTensor>;
}

interface TfModule {
  env: {
    remoteHost: string;
    allowRemoteModels: boolean;
    allowLocalModels: boolean;
    useBrowserCache: boolean;
  };
  AutoProcessor: {
    from_pretrained(modelId: string, options?: Record<string, unknown>): Promise<TfProcessor>;
  };
  AutoModelForImageTextToText: {
    from_pretrained(modelId: string, options?: Record<string, unknown>): Promise<TfModel>;
  };
  RawImage: {
    fromCanvas(canvas: OffscreenCanvas | HTMLCanvasElement): unknown;
  };
}

function abortError(): Error {
  if (typeof DOMException !== "undefined") {
    return new DOMException("VLM load aborted", "AbortError");
  }
  const err = new Error("VLM load aborted");
  err.name = "AbortError";
  return err;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

function imageToCanvas(image: ImageBitmap): OffscreenCanvas | HTMLCanvasElement {
  let canvas: OffscreenCanvas | HTMLCanvasElement;
  if (typeof OffscreenCanvas !== "undefined") {
    canvas = new OffscreenCanvas(image.width, image.height);
  } else {
    const el = document.createElement("canvas");
    el.width = image.width;
    el.height = image.height;
    canvas = el;
  }
  const ctx = canvas.getContext("2d") as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error("无法创建 VLM 图像画布");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, image.width, image.height);
  ctx.drawImage(image, 0, 0);
  return canvas;
}

/** 从模型自由文本里抽出 JSON 对象；无法解析时返回空结果（不抢答）。 */
export function parseVlmOutput(text: string): VlmResult {
  const cleaned = text
    .replace(/```(?:json)?/gi, "")
    .replace(/<\|.*?\|>/g, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const parsed: unknown = JSON.parse(cleaned.slice(start, end + 1));
      return normalizeVlmResult(parsed);
    } catch {
      // 落到空结果
    }
  }
  return { readings: [] };
}

/** 单次推理默认超时：无头/软件 WebGPU 上生成可能卡死，超时后放弃并回退 Tier 0。 */
export const VLM_RUN_TIMEOUT_MS = 20000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  if (!(ms > 0)) return promise;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`VLM 推理超时（${ms}ms）`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

/**
 * 由已加载的 transformers 模块、处理器与模型构造后端（导出以便单测注入伪造模型）。
 */
export function makeVlmBackend(
  tf: Pick<TfModule, "RawImage">,
  processor: TfProcessor,
  model: TfModel,
  id: string,
  timeoutMs: number = VLM_RUN_TIMEOUT_MS,
): VlmBackend {
  return {
    id,
    async run(image: ImageBitmap, prompt: string): Promise<unknown> {
      const raw = tf.RawImage.fromCanvas(imageToCanvas(image));
      const messages = [
        { role: "user", content: [{ type: "image" }, { type: "text", text: prompt }] },
      ];
      const text = processor.apply_chat_template(messages, {
        add_generation_prompt: true,
        tokenize: false,
      });
      const inputs = await processor(text, [raw]);
      const promptLen = inputs.input_ids?.dims[1] ?? 0;
      const outputs = await withTimeout(
        model.generate({
          ...inputs,
          max_new_tokens: 160,
          do_sample: false,
        }),
        timeoutMs,
      );
      const generated =
        promptLen > 0 && outputs.dims[1] !== undefined
          ? outputs.slice(null, [promptLen, outputs.dims[1]])
          : outputs;
      const decoded = processor.batch_decode(generated, { skip_special_tokens: true });
      return parseVlmOutput(decoded[0] ?? "");
    },
  };
}

/**
 * 懒加载真实 WebGPU VLM（SmolVLM-500M-Instruct q4）：
 * - 动态 import CDN 上的 @huggingface/transformers，不进入主包；
 * - 模型权重由浏览器按需下载并缓存在 Cache Storage；
 * - 无 WebGPU / 断网 / 超时 / 被取消时返回 unavailable，调用方静默回退 Tier 0。
 */
export async function loadWebGpuVlm(options: VlmLoadOptions = {}): Promise<VlmLoadResult> {
  const t0 = performance.now();
  const modelId = options.modelId ?? VLM_MODEL_ID;
  const cdnUrl = options.cdnUrl ?? VLM_CDN_URL;
  const remoteHost = options.remoteHost ?? VLM_DEFAULT_REMOTE_HOST;
  const device = options.device ?? "webgpu";
  const dtype = options.dtype ?? "q4";
  const signal = options.signal;
  const emit = (progress: VlmLoadProgress) => options.onProgress?.(progress);

  if (device === "webgpu") {
    const nav = globalThis.navigator as (Navigator & { gpu?: unknown }) | undefined;
    if (!nav?.gpu) return { status: "unavailable", reason: "此设备不支持 WebGPU" };
  }
  try {
    throwIfAborted(signal);
    emit({ phase: "library", progress: 0, status: "下载推理库" });
    const mod = (await import(/* @vite-ignore */ cdnUrl)) as TfModule;
    throwIfAborted(signal);
    mod.env.remoteHost = remoteHost.endsWith("/") ? remoteHost : `${remoteHost}/`;
    mod.env.allowRemoteModels = true;
    mod.env.allowLocalModels = false;
    mod.env.useBrowserCache = true;
    emit({ phase: "library", progress: 1, status: "推理库就绪" });

    const onTfProgress =
      (phase: "processor" | "model") =>
      (event: { status?: string; file?: string; progress?: number }) => {
        const value =
          typeof event.progress === "number" ? Math.min(1, Math.max(0, event.progress)) : 0;
        emit({
          phase,
          progress: value,
          status: event.status ?? phase,
          ...(event.file ? { file: event.file } : {}),
        });
      };

    const processor = await mod.AutoProcessor.from_pretrained(modelId, {
      progress_callback: onTfProgress("processor"),
    });
    throwIfAborted(signal);
    const model = await mod.AutoModelForImageTextToText.from_pretrained(modelId, {
      device,
      dtype,
      progress_callback: onTfProgress("model"),
    });
    throwIfAborted(signal);
    const backend = makeVlmBackend(mod, processor, model, `${modelId}@${dtype}/${device}`);
    return { status: "ready", backend, modelId, loadMs: Math.round(performance.now() - t0) };
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
      return { status: "unavailable", reason: "已取消" };
    }
    const message = error instanceof Error ? error.message : String(error);
    return { status: "unavailable", reason: `模型加载失败：${message.slice(0, 80)}` };
  }
}
