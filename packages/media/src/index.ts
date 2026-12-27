import type { ChartIR } from "@chartear/ir";

/** 手册 §18 的参数常量（实现时直接引用，避免魔法数）。 */
export const PITCH_MIN_MIDI = 60; // C4
export const PITCH_MAX_MIDI = 100; // E7
export const DWELL_MS = 450;
export const DWELL_MS_LOW_VISION = 600;
export const DEBOUNCE_PX = 6;
export const DEDUPE_WINDOW_MS = 1200;
export const VIBRATE_MS = 15;
export const HAPTIC_FALLBACK_HZ = 220;

export interface AudioEngine {
  /** 数值 → 音高（MIDI note）。 */
  setPitch(midi: number): void;
  /** 横向位置 → 声像（-1..+1）。 */
  setPan(pan: number): void;
  /** 无振动设备上的短脉冲替代。 */
  pulse(hz: number, ms: number): void;
  stop(): void;
}

export interface Haptics {
  vibrate(ms: number): void;
}

export interface HoverInfo {
  seriesIndex: number;
  pointIndex: number;
}

export interface ExplorerCallbacks {
  onHover?(info: HoverInfo): void;
  onSpeak?(text: string): void;
  onModeChange?(mode: "overview" | "explore" | "ask" | "verify"): void;
}

export interface ExplorerOptions {
  audio: AudioEngine;
  haptics?: Haptics;
  callbacks?: ExplorerCallbacks;
  dwellMs?: number;
}

export interface Explorer {
  destroy(): void;
}

/** 探索器（W1 实现柱状图；接口与手册 §18 一致）。 */
export function createExplorer(
  _canvas: HTMLCanvasElement,
  _ir: ChartIR,
  _options: ExplorerOptions,
): Explorer {
  throw new Error("TODO(media): 探索器尚未实现，见手册 §18");
}
