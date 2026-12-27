import type { ChartIR } from "@chartear/ir";

export interface Answer {
  text: string;
  /** 被引用的点 index（用于「带来源的回答」）。 */
  cites: number[];
}

/** 手册 §10.2：首句播报（概览）。W1 实现柱状图模板。 */
export function overview(_ir: ChartIR): string {
  throw new Error("TODO(narrate): 概览模板尚未实现，见手册 §10.2");
}

/** 手册 §10.4：某一点的详情播报（标签、值、单位、置信度、来源）。 */
export function point(_ir: ChartIR, _seriesIndex: number, _pointIndex: number): string {
  throw new Error("TODO(narrate): 点详情模板尚未实现，见手册 §10.4");
}

/** 手册 §10.5：规则问答（10 类意图）。 */
export function answer(_ir: ChartIR, _question: string): Answer {
  throw new Error("TODO(narrate): 规则问答尚未实现，见手册 §10.5");
}
