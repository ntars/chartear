import type { ChartIR } from "@chartear/ir";
import type { AnalyzeTimings } from "./pipeline";

export interface ChartState {
  ir: ChartIR;
  bitmap: ImageBitmap;
  timings: AnalyzeTimings;
  ocrError?: string;
  fromHistory?: boolean;
}

export type ReadingMode = "overview" | "explore" | "ask" | "verify";
