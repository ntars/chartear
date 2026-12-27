import type { ChartIR } from "@chartear/ir";
import { answer as answerIr } from "@chartear/narrate";

export interface QaViewAnswer {
  text: string;
  cites: number[];
}

/** 提问入口：调用 @chartear/narrate 的规则问答（手册 §10.5）。 */
export function ask(ir: ChartIR, question: string): QaViewAnswer {
  return answerIr(ir, question);
}
