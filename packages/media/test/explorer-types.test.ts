import { describe, expect, it, vi } from "vitest";
import type { ChartIR } from "@chartear/ir";
import { createExplorer, type AudioEngine } from "../src/index";

function fakeCanvas() {
  const listeners = new Map<string, ((ev: unknown) => void)[]>();
  const canvas = {
    addEventListener(type: string, fn: (ev: unknown) => void) {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    setPointerCapture() {},
    releasePointerCapture() {},
  } as unknown as HTMLCanvasElement;
  const fire = (type: string, ev: Record<string, unknown>) => {
    for (const fn of listeners.get(type) ?? []) fn(ev);
  };
  return { canvas, fire };
}

function fakeAudio() {
  const events: { type: string; value: number }[] = [];
  const audio: AudioEngine = {
    setPitch(v) {
      events.push({ type: "pitch", value: v });
    },
    setPan(v) {
      events.push({ type: "pan", value: v });
    },
    pulse(hz) {
      events.push({ type: "pulse", value: hz });
    },
    stop() {},
  };
  return { audio, events };
}

function lineIr(): ChartIR {
  return {
    version: "0.1",
    id: "line",
    source: { imageHash: "sha256:line", width: 400, height: 400 },
    chartType: "line",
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
        kind: "line",
        points: [
          {
            index: 0,
            label: "2020",
            value: 10,
            pixel: { x: 0.2, y: 0.68 },
            source: "fused",
            confidence: 0.9,
          },
          {
            index: 1,
            label: "2021",
            value: 40,
            pixel: { x: 0.8, y: 0.32 },
            source: "fused",
            confidence: 0.9,
          },
        ],
      },
    ],
    verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.9 },
  };
}

function pieIr(): ChartIR {
  return {
    version: "0.1",
    id: "pie",
    source: { imageHash: "sha256:pie", width: 400, height: 400 },
    chartType: "pie",
    typeConfidence: 0.9,
    pie: {
      center: { x: 0.5, y: 0.5 },
      radius: 0.3,
      slices: [
        { startAngle: 0, endAngle: 144 },
        { startAngle: 144, endAngle: 360 },
      ],
    },
    series: [
      {
        id: "s1",
        kind: "pie",
        points: [
          {
            index: 0,
            label: "研发",
            value: 40,
            pixel: { x: 0.5, y: 0.3 },
            source: "fused",
            confidence: 0.9,
          },
          {
            index: 1,
            label: "市场",
            value: 60,
            pixel: { x: 0.5, y: 0.7 },
            source: "fused",
            confidence: 0.9,
          },
        ],
      },
    ],
    verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.9 },
  };
}

describe("createExplorer 折线/饼图与音高范围", () => {
  it("折线：靠近点时命中并播报；离开点但仍有效时按 y 连续滑音", () => {
    vi.useFakeTimers();
    const { canvas, fire } = fakeCanvas();
    const { audio, events } = fakeAudio();
    const spoken: string[] = [];
    const explorer = createExplorer(canvas, lineIr(), {
      audio,
      describePoint: (_s, i) => `point-${i}`,
      callbacks: { onSpeak: (t) => spoken.push(t) },
    });
    // 命中第 1 点 (0.2, 0.68) → (80, 272)
    fire("pointermove", { clientX: 80, clientY: 272, pointerType: "touch", buttons: 1 });
    const hitPitch = events.filter((e) => e.type === "pitch").at(-1)?.value ?? 0;
    expect(hitPitch).toBe(60);
    vi.advanceTimersByTime(500);
    expect(spoken).toContain("point-0");

    // 移到折线中段上方（非点位置）：y=0.4 → 值 33.33 → 音高 60 + 40*(33.33-10)/30 ≈ 91.1
    fire("pointermove", { clientX: 200, clientY: 160, pointerType: "touch", buttons: 1 });
    const glide = events.filter((e) => e.type === "pitch").at(-1)?.value ?? 0;
    expect(glide).toBeGreaterThan(88);
    expect(glide).toBeLessThan(94);
    explorer.destroy();
    vi.useRealTimers();
  });

  it("饼图：按角度命中扇区，音高按占比、声像随扇区质心", () => {
    const { canvas, fire } = fakeCanvas();
    const { audio, events } = fakeAudio();
    const spoken: string[] = [];
    const explorer = createExplorer(canvas, pieIr(), {
      audio,
      describePoint: (_s, i) => `slice-${i}`,
      callbacks: { onSpeak: (t) => spoken.push(t) },
    });
    // 12 点方向偏右 → 属于第 0 块（0–144°）；中心 (200,200)，半径 120 → 取 (230,120)
    fire("pointerdown", {
      clientX: 230,
      clientY: 120,
      pointerId: 1,
      pointerType: "touch",
      buttons: 1,
    });
    expect(events.filter((e) => e.type === "pitch").at(-1)?.value).toBe(60);
    expect(events.filter((e) => e.type === "pitch").length).toBeGreaterThan(0);
    // 6 点方向 → 第 1 块（144–360°）
    fire("pointermove", { clientX: 200, clientY: 290, pointerType: "touch", buttons: 1 });
    expect(events.filter((e) => e.type === "pitch").at(-1)?.value).toBe(100);
    fire("pointerup", { clientX: 200, clientY: 290, pointerId: 1, preventDefault() {} });
    expect(spoken.some((s) => s.includes("slice-1"))).toBe(true);
    explorer.destroy();
  });

  it("pinPoint：外部定位并钉住（核验面板「在图上定位」联动），越界忽略", () => {
    const { canvas } = fakeCanvas();
    const { audio } = fakeAudio();
    const spoken: string[] = [];
    const pinned: (number | null)[] = [];
    const explorer = createExplorer(canvas, lineIr(), {
      audio,
      describePoint: (_s, i) => `point-${i}`,
      callbacks: {
        onSpeak: (t) => spoken.push(t),
        onPin: (info) => pinned.push(info ? info.pointIndex : null),
      },
    });
    explorer.pinPoint(1);
    expect(pinned).toEqual([1]);
    expect(spoken.at(-1)).toBe("point-1");
    explorer.pinPoint(3);
    explorer.pinPoint(-1);
    expect(pinned).toEqual([1]);
    explorer.destroy();
  });

  it("可调音高范围（低音 48–96）", () => {
    const { canvas, fire } = fakeCanvas();
    const { audio, events } = fakeAudio();
    const explorer = createExplorer(canvas, lineIr(), {
      audio,
      pitchMinMidi: 48,
      pitchMaxMidi: 96,
      describePoint: () => "",
    });
    fire("pointermove", { clientX: 80, clientY: 272, pointerType: "touch", buttons: 1 });
    expect(events.filter((e) => e.type === "pitch").at(-1)?.value).toBe(48);
    fire("pointermove", { clientX: 320, clientY: 128, pointerType: "touch", buttons: 1 });
    expect(events.filter((e) => e.type === "pitch").at(-1)?.value).toBe(96);
    explorer.destroy();
  });
});
