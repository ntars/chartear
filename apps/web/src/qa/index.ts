import type { ChartIR } from "@chartear/ir";

export interface QaViewAnswer {
  text: string;
  cites: number[];
}

/** W2：提问面板（预设问句 + 系统听写），调用 @chartear/narrate answer()。 */
export function ask(_ir: ChartIR, _question: string): QaViewAnswer {
  throw new Error("TODO(web/qa): 提问面板尚未实现，见手册 §10.5");
}
