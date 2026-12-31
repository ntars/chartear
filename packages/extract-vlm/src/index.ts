import type { ChartType } from "@chartear/ir";

/** C 路单点置信度上限（手册 §13.3 / §14.2）。 */
export const VLM_CONFIDENCE_MAX = 0.6;

const CHART_TYPES: readonly ChartType[] = ["bar", "line", "pie", "unknown"];

/**
 * SmolVLM-500M-Instruct 友好的提示词：英文短句 + 明确禁止解释 + 单行 JSON 例子。
 * 小模型不擅长照抄复杂 schema，因此字段顺序固定、只要求左到右的值与 0.1–0.6 的置信度，
 * 输出解析由 parseVlmOutput 容错（代码块、截断、尾逗号、位置读数等都能救回）。
 */
export const VLM_PROMPT =
  "Read the chart image. Reply with one JSON object only. No markdown, no explanation. " +
  'Keys: "chartType" (bar, line, pie or unknown), "title" (string or empty), ' +
  '"axisSemantics" ({"x":"...","y":"..."}), "readings" (array of ' +
  '{"label":"...","value":0,"confidence":0.5} in left-to-right order, or []). ' +
  "Use numbers only for values you can see; confidence from 0.1 to 0.6. " +
  'Example: {"chartType":"bar","title":"Monthly sales","axisSemantics":{"x":"Month","y":"Sales"},' +
  '"readings":[{"label":"Jan","value":12,"confidence":0.5}]}';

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

/** 全角 ASCII 与中文引号折成半角，便于 JSON 解析；汉字本身不受影响。 */
function foldFullWidth(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0xff01 && code <= 0xff5e) out += String.fromCharCode(code - 0xfee0);
    else if (code === 0x3000) out += " ";
    else if (ch === "“" || ch === "”") out += '"';
    else if (ch === "‘" || ch === "’") out += "'";
    else out += ch;
  }
  return out;
}

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return undefined;
  const text = foldFullWidth(value).trim();
  if (text.length === 0) return undefined;
  // 小模型常把「没有」写成占位词，按缺失处理
  if (/^(?:n\/?a|none|null|nil|unknown|undefined|-|—)$/i.test(text)) return undefined;
  return text;
}

/** 数值容错：数字字符串、千分位、货币/百分号、全角数字都接受；其余返回 null（不猜）。 */
function parseValueNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const cleaned = foldFullWidth(value)
    .trim()
    .replace(/[\s,]/g, "")
    .replace(/[¥￥$€£%]/g, "");
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** 置信度缺失时取 0.5（模型给出了读数即视为中等可信），并封顶 0.6。 */
function parseConfidence(raw: unknown): number {
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? parseValueNumber(raw) : null;
  if (n === null || !Number.isFinite(n)) return 0.5;
  return Math.min(VLM_CONFIDENCE_MAX, Math.max(0, n));
}

/**
 * 单条读数归一化：也接受纯数字条目（`readings:[12,18]`）与数字字符串；
 * 没写 index 的条目返回 index = -1，由 normalizeVlmResult 按出现顺序补位。
 */
function normalizeReading(raw: unknown): VlmPointReading | null {
  if (typeof raw === "number" || typeof raw === "string") {
    const value = parseValueNumber(raw);
    if (value === null) return null;
    return { index: -1, value, confidence: 0.5 };
  }
  if (!isRecord(raw)) return null;
  const value = parseValueNumber(raw.value ?? raw.val ?? raw.number);
  if (value === null) return null;
  // 省略 index → 位置补位（-1）；显式写了但非法（负数/非整数）→ 丢弃该条
  const rawIndex = raw.index ?? raw.idx ?? raw.i;
  let index = -1;
  if (rawIndex !== undefined && rawIndex !== null) {
    if (typeof rawIndex === "number" && Number.isInteger(rawIndex) && rawIndex >= 0) {
      index = rawIndex;
    } else if (typeof rawIndex === "string" && /^\d+$/.test(rawIndex.trim())) {
      index = Number(rawIndex.trim());
    } else {
      return null;
    }
  }
  const confidence = parseConfidence(raw.confidence ?? raw.conf ?? raw.certainty);
  const label = nonEmptyString(raw.label ?? raw.name ?? raw.x);
  const reading: VlmPointReading = { index, value, confidence };
  if (label) reading.label = label;
  return reading;
}

/** 把后端原始输出归一化为 VlmResult：丢弃非法项、置信度封顶 0.6、兼容别名键与位置读数。 */
export function normalizeVlmResult(raw: unknown): VlmResult {
  if (!isRecord(raw)) return { ...EMPTY_RESULT };
  const result: VlmResult = { readings: [] };

  const rawType = raw.chartType ?? raw.chart_type ?? raw.type;
  if (typeof rawType === "string") {
    const type = rawType
      .trim()
      .toLowerCase()
      .replace(/[\s_-]*(?:chart|graph)$/, "");
    if (CHART_TYPES.includes(type as ChartType)) result.chartType = type as ChartType;
  }
  const title = nonEmptyString(raw.title ?? raw.chartTitle ?? raw.chart_title);
  if (title) result.title = title;

  const rawAxes = raw.axisSemantics ?? raw.axis_semantics ?? raw.axis;
  if (isRecord(rawAxes)) {
    const x = nonEmptyString(rawAxes.x ?? rawAxes.xAxis ?? rawAxes.x_axis);
    const y = nonEmptyString(rawAxes.y ?? rawAxes.yAxis ?? rawAxes.y_axis);
    if (x || y) {
      result.axisSemantics = {};
      if (x) result.axisSemantics.x = x;
      if (y) result.axisSemantics.y = y;
    }
  }

  const rawReadings = raw.readings ?? raw.values ?? raw.data ?? raw.points;
  if (Array.isArray(rawReadings)) {
    const seen = new Set<number>();
    const positional: VlmPointReading[] = [];
    rawReadings.forEach((item) => {
      const reading = normalizeReading(item);
      if (!reading) return;
      if (reading.index >= 0) {
        if (seen.has(reading.index)) return;
        seen.add(reading.index);
        result.readings.push(reading);
      } else {
        positional.push(reading);
      }
    });
    // 没写 index 的读数按出现顺序补位（左到右），跳过已被显式 index 占用的位置
    let cursor = 0;
    for (const reading of positional) {
      while (seen.has(cursor)) cursor += 1;
      seen.add(cursor);
      result.readings.push({ ...reading, index: cursor });
      cursor += 1;
    }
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

const RESULT_KEYS = [
  "chartType",
  "chart_type",
  "title",
  "axisSemantics",
  "axis_semantics",
  "readings",
  "values",
  "data",
  "points",
];

function looksLikeResult(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && RESULT_KEYS.some((key) => key in value);
}

/** 常见 JSON 毛病修补：尾逗号、无引号键、单引号 JSON、Python 布尔/空值。 */
function repairJsonText(src: string): string {
  let s = src.trim().replace(/,\s*([}\]])/g, "$1");
  s = s.replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":');
  // 单引号字符串 → 双引号（只替换成对的；双引号文本里的撇号不成对，不受影响）
  s = s.replace(/'([^'\n]*)'/g, '"$1"');
  s = s.replace(
    /:\s*(True|False|None)\b/g,
    (_m, word: string) => `:${word === "True" ? "true" : word === "False" ? "false" : "null"}`,
  );
  return s;
}

/** 截断补全：从首个 `{` 起扫描括号栈与字符串状态，补齐未闭合的引号/方括号/花括号。 */
function closeTruncatedJson(src: string): string | null {
  const start = src.indexOf("{");
  if (start < 0) return null;
  const stack: string[] = [];
  let inString: string | null = null;
  let escaped = false;
  for (let i = start; i < src.length; i += 1) {
    const ch = src[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === inString) inString = null;
      continue;
    }
    if (ch === '"' || ch === "'") inString = ch;
    else if (ch === "{") stack.push("}");
    else if (ch === "[") stack.push("]");
    else if (ch === "}" || ch === "]") stack.pop();
  }
  let out = src.slice(start);
  if (stack.length === 0 && !inString) return out;
  if (inString) out += inString;
  out = out.replace(/,\s*$/, "");
  while (stack.length > 0) out += stack.pop();
  return out;
}

function tryParseObject(src: string): Record<string, unknown> | null {
  const closed = closeTruncatedJson(src);
  const attempts = [src, repairJsonText(src)];
  if (closed) attempts.push(closed, repairJsonText(closed));
  for (const candidate of attempts) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (looksLikeResult(parsed)) return parsed;
    } catch {
      // 试下一种修法
    }
  }
  return null;
}

/** 从模型自由文本里抽出 JSON 对象；无法解析时返回空结果（不抢答）。 */
export function parseVlmOutput(text: string): VlmResult {
  const cleaned = foldFullWidth(text)
    .replace(/```(?:json)?/gi, " ")
    .replace(/<\|[^|]*\|>/g, " ")
    .trim();
  if (!cleaned) return { readings: [] };

  const starts: number[] = [];
  for (let i = 0; i < cleaned.length; i += 1) if (cleaned[i] === "{") starts.push(i);

  if (starts.length === 0) {
    // 无花括号但带了字段名（如 `chartType: bar, title: ...`）时补一层括号再试
    if (/"?chartType"?|"?chart_type"?|"?readings"?/i.test(cleaned)) {
      const wrapped = tryParseObject(`{${cleaned}}`);
      if (wrapped) return normalizeVlmResult(wrapped);
    }
    return { readings: [] };
  }

  // 先试「最外层」最长切片，再逐步收缩右边界，最后换下一个 `{`；
  // 这样正文里夹带多余花括号时仍能定位到真正的 JSON 对象。
  for (const start of starts) {
    // 生成被截断到还没有任何 `}` 时（如 `{"data":[14,13,`），尾切片交给 closeTruncatedJson 补括号
    const tail = tryParseObject(cleaned.slice(start));
    if (tail) return normalizeVlmResult(tail);
    let end = cleaned.lastIndexOf("}");
    while (end > start) {
      const parsed = tryParseObject(cleaned.slice(start, end + 1));
      if (parsed) return normalizeVlmResult(parsed);
      end = cleaned.lastIndexOf("}", end - 1);
    }
  }
  return { readings: [] };
}

/**
 * 与 parseVlmOutput 相同的解析，但额外保留模型原始自由文本（`rawText`），
 * 供开发机探针/诊断区分「模型没按 JSON 输出」与「解析器丢弃了合法 JSON」。
 * 归一化（normalizeVlmResult / describeChart）仍只消费 VlmResult 字段，不把 rawText 带入融合。
 */
export function parseVlmOutputWithRaw(text: string): VlmResult & { rawText: string } {
  return { ...parseVlmOutput(text), rawText: text };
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
      return parseVlmOutputWithRaw(decoded[0] ?? "");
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
