import type { ChartType } from "@chartear/ir";

export interface ModelHandle {
  id: string;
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

/** 手册 §15.1：按设备能力探测档位；首帧失败/无 gpu 一律回退 Tier 0。 */
export function detectTier(): "tier0" | "tier1" {
  const nav = globalThis.navigator as
    (Navigator & { gpu?: unknown; deviceMemory?: number }) | undefined;
  const gpu = nav?.gpu;
  const mem = nav?.deviceMemory ?? 4;
  return gpu && mem >= 4 ? "tier1" : "tier0";
}

/** C 路 VLM 增强（W3 实现；懒加载、可取消、不得覆盖 A/B）。 */
export async function describeChart(_img: ImageBitmap, _model: ModelHandle): Promise<VlmResult> {
  throw new Error("TODO(extract-vlm): VLM 适配尚未实现，见手册 §13.3");
}
