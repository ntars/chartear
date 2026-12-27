import type { ChartIR } from "@chartear/ir";
import { createExplorer, type Explorer, type ExplorerOptions } from "@chartear/media";

/** 在画布上挂载探索模式（手册 §10.4 / §18）。 */
export function mountExplorer(
  canvas: HTMLCanvasElement,
  ir: ChartIR,
  options: ExplorerOptions,
): Explorer {
  return createExplorer(canvas, ir, options);
}
