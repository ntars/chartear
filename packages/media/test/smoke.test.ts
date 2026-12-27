import { describe, expect, it, vi } from "vitest";
import type { ChartIR } from "@chartear/ir";
import {
  createExplorer,
  DEBOUNCE_PX,
  DEDUPE_WINDOW_MS,
  DWELL_MS,
  PITCH_MAX_MIDI,
  PITCH_MIN_MIDI,
  VIBRATE_MS,
  type AudioEngine,
} from "../src/index";

function makeIr(): ChartIR {
  return {
    version: "0.1",
    id: "demo",
    source: { imageHash: "sha256:demo", width: 400, height: 300 },
    chartType: "bar",
    typeConfidence: 0.9,
    yAxis: {
      kind: "linear",
      calibrated: true,
      ticks: [
        { value: 0, label: "0", pixel: 0.8 },
        { value: 50, label: "50", pixel: 0.2 },
      ],
    },
    series: [
      {
        id: "s1",
        kind: "bar",
        points: [
          {
            index: 0,
            label: "2020",
            value: 20,
            pixel: { x: 0.2, y: 0.68 },
            source: "fused",
            confidence: 0.9,
          },
          {
            index: 1,
            label: "2021",
            value: 45,
            pixel: { x: 0.5, y: 0.32 },
            source: "fused",
            confidence: 0.9,
          },
          {
            index: 2,
            label: "2022",
            value: 30,
            pixel: { x: 0.8, y: 0.56 },
            source: "fused",
            confidence: 0.9,
          },
        ],
      },
    ],
    verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.9 },
  };
}

describe("@chartear/media", () => {
  it("映射参数与手册 §18 一致", () => {
    expect(PITCH_MIN_MIDI).toBe(60);
    expect(PITCH_MAX_MIDI).toBe(100);
    expect(DWELL_MS).toBe(450);
    expect(DEBOUNCE_PX).toBe(6);
    expect(DEDUPE_WINDOW_MS).toBe(1200);
    expect(VIBRATE_MS).toBe(15);
  });

  it("指针进入柱 → 调音高/声像/振动，停住 Dwell 后播报", () => {
    vi.useFakeTimers();
    const listeners = new Map<string, ((ev: unknown) => void)[]>();
    const canvas = {
      addEventListener(type: string, fn: (ev: unknown) => void) {
        const list = listeners.get(type) ?? [];
        list.push(fn);
        listeners.set(type, list);
      },
      removeEventListener() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }),
      setPointerCapture() {},
      releasePointerCapture() {},
    } as unknown as HTMLCanvasElement;

    const audio: AudioEngine & { pitches: number[]; pans: number[] } = {
      pitches: [],
      pans: [],
      setPitch(midi: number) {
        this.pitches.push(midi);
      },
      setPan(pan: number) {
        this.pans.push(pan);
      },
      pulse() {},
      stop() {},
    };
    const spoken: string[] = [];
    const explorer = createExplorer(canvas, makeIr(), {
      audio,
      describePoint: (_s, i) => `第 ${i + 1} 根`,
      callbacks: { onSpeak: (t) => spoken.push(t) },
    });

    const fire = (type: string, ev: Record<string, unknown>) => {
      for (const fn of listeners.get(type) ?? []) fn(ev);
    };
    fire("pointerdown", {
      clientX: 80,
      clientY: 204,
      pointerId: 1,
      pointerType: "touch",
      buttons: 1,
      preventDefault() {},
    });
    expect(audio.pitches.length).toBeGreaterThan(0);
    expect(audio.pitches[0]).toBe(60);
    expect(audio.pans[0]).toBeCloseTo(-0.6, 5);

    vi.advanceTimersByTime(DWELL_MS + 10);
    expect(spoken).toContain("第 1 根");

    fire("pointerup", { clientX: 80, clientY: 204, pointerId: 1, preventDefault() {} });
    explorer.destroy();
    vi.useRealTimers();
  });
});
