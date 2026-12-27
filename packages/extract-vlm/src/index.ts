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
