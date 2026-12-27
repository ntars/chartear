import { describe, expect, it } from "vitest";
import {
  createExplorer,
  DEBOUNCE_PX,
  DEDUPE_WINDOW_MS,
  DWELL_MS,
  PITCH_MAX_MIDI,
  PITCH_MIN_MIDI,
  VIBRATE_MS,
} from "../src/index";

describe("@chartear/media skeleton", () => {
  it("映射参数与手册 §18 一致", () => {
    expect(PITCH_MIN_MIDI).toBe(60);
    expect(PITCH_MAX_MIDI).toBe(100);
    expect(DWELL_MS).toBe(450);
    expect(DEBOUNCE_PX).toBe(6);
    expect(DEDUPE_WINDOW_MS).toBe(1200);
    expect(VIBRATE_MS).toBe(15);
  });

  it("createExplorer 未实现时抛出 TODO", () => {
    // @ts-expect-error 骨架阶段：不构造真实 canvas / ChartIR
    expect(() => createExplorer(undefined, undefined, { audio: {} })).toThrow(/TODO\(media\)/);
  });
});
