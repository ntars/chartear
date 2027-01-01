import { describe, expect, it } from "vitest";
import type { ChartIR, Conflict } from "@chartear/ir";
import {
  OVERLAY_COLORS,
  conflictPointIndices,
  createExplorer,
  drawExplorerOverlay,
  overlayRingRadius,
  type AudioEngine,
  type HoverInfo,
} from "@chartear/media";
import {
  nextSeriesIndex,
  pointIndexForSeriesSwitch,
  resolveConflictLocateTarget,
  seriesLabel,
  seriesPointLabel,
} from "./series";

interface Arc {
  x: number;
  y: number;
  r: number;
  stroke: string;
  lineWidth: number;
}

function fakeCtx() {
  const arcs: Arc[] = [];
  let current: { x: number; y: number; r: number } | null = null;
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    save() {},
    restore() {},
    beginPath() {},
    arc(x: number, y: number, r: number) {
      current = { x, y, r };
    },
    fill() {},
    stroke() {
      if (current) arcs.push({ ...current, stroke: ctx.strokeStyle, lineWidth: ctx.lineWidth });
    },
    drawImage() {},
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, arcs };
}

function fakeCanvas() {
  const listeners = new Map<string, ((ev: unknown) => void)[]>();
  const { ctx, arcs } = fakeCtx();
  const canvas = {
    width: 0,
    height: 0,
    addEventListener(type: string, fn: (ev: unknown) => void) {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener() {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    setPointerCapture() {},
    releasePointerCapture() {},
  } as unknown as HTMLCanvasElement;
  const fire = (type: string, ev: Record<string, unknown>) => {
    for (const fn of listeners.get(type) ?? []) fn(ev);
  };
  return { canvas, fire, arcs };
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

const CONFLICT_S1_P0: Conflict = {
  target: { seriesId: "s1", pointIndex: 0 },
  kind: "value_mismatch",
  sources: [
    { path: "geometry", value: 20 },
    { path: "ocr_label", value: 28 },
  ],
  messageToUser: "2020：图上标注和按坐标轴量出来的数对不上。",
  resolution: "采信几何测量值",
};

const CONFLICT_S2_P1: Conflict = {
  target: { seriesId: "s2", pointIndex: 1 },
  kind: "value_mismatch",
  sources: [
    { path: "geometry", value: 10 },
    { path: "ocr_label", value: 18 },
  ],
  messageToUser: "2021：图上标注和按坐标轴量出来的数对不上。",
  resolution: "采信几何测量值",
};

function multiLineIr(conflicts: Conflict[] = [CONFLICT_S1_P0, CONFLICT_S2_P1]): ChartIR {
  const labels = ["2020", "2021", "2022"];
  const mk = (
    id: string,
    values: number[],
    ys: number[],
    name?: string,
  ): ChartIR["series"][number] => ({
    id,
    ...(name ? { name } : {}),
    kind: "line",
    points: values.map((value, i) => ({
      index: i,
      label: labels[i]!,
      value,
      pixel: { x: 0.2 + i * 0.3, y: ys[i]! },
      source: "fused" as const,
      confidence: 0.85,
    })),
  });
  return {
    version: "0.1",
    id: "multi",
    source: { imageHash: "sha256:multi", width: 400, height: 400 },
    chartType: "line",
    typeConfidence: 0.9,
    xAxis: {
      kind: "time",
      calibrated: true,
      ticks: labels.map((label, i) => ({ value: i, label, pixel: 0.2 + i * 0.3 })),
    },
    yAxis: {
      kind: "linear",
      calibrated: true,
      ticks: [
        { value: 0, label: "0", pixel: 0.9 },
        { value: 100, label: "100", pixel: 0.1 },
      ],
    },
    series: [
      mk("s1", [20, 40, 60], [0.7, 0.5, 0.3]),
      mk("s2", [30, 10, 50], [0.8, 0.6, 0.4], "华南"),
    ],
    verification: { status: "warn", checks: [], conflicts, overallConfidence: 0.8 },
  };
}

function singleLineIr(): ChartIR {
  const ir = multiLineIr([]);
  return { ...ir, id: "single", series: [ir.series[0]!] };
}

describe("探索画布多系列辅助（系列切换/定位联动）", () => {
  it("系列显示名与切换循环：首尾回绕，单系列停在 0；保持类目位置、点数不足回落到首点", () => {
    const ir = multiLineIr();
    expect(seriesLabel(ir, 0)).toBe("第 1 条线");
    expect(seriesLabel(ir, 1)).toBe("第 2 条线（华南）");
    expect(nextSeriesIndex(0, -1, 2)).toBe(1);
    expect(nextSeriesIndex(1, 1, 2)).toBe(0);
    expect(nextSeriesIndex(0, 1, 1)).toBe(0);
    expect(nextSeriesIndex(0, 1, 0)).toBe(0);
    expect(pointIndexForSeriesSwitch(ir, 1, 1)).toBe(1);
    expect(pointIndexForSeriesSwitch(ir, 2, 1)).toBe(2);
    expect(pointIndexForSeriesSwitch(ir, null, 0)).toBe(0);
    const shorter = multiLineIr();
    shorter.series[1] = { ...shorter.series[1]!, points: shorter.series[1]!.points.slice(0, 2) };
    expect(pointIndexForSeriesSwitch(shorter, 2, 1)).toBe(0);
    shorter.series[1] = { ...shorter.series[1]!, points: [] };
    expect(pointIndexForSeriesSwitch(shorter, 2, 1)).toBeNull();
    expect(seriesPointLabel(ir, 1, 1)).toBe("第 2 条线（华南）的2021");
    expect(seriesPointLabel(singleLineIr(), 0, 1)).toBe("2021");
  });

  it("核验冲突定位目标带系列索引与 seriesId：优先 seriesId，缺失时回退首个有点的系列", () => {
    const ir = multiLineIr();
    expect(resolveConflictLocateTarget(ir, CONFLICT_S2_P1)).toEqual({
      seriesIndex: 1,
      pointIndex: 1,
      seriesId: "s2",
    });
    const noSeriesId: Conflict = { ...CONFLICT_S1_P0, target: { pointIndex: 2 } };
    expect(resolveConflictLocateTarget(ir, noSeriesId)).toEqual({
      seriesIndex: 0,
      pointIndex: 2,
      seriesId: "s1",
    });
    const staleSeriesId: Conflict = {
      ...CONFLICT_S1_P0,
      target: { seriesId: "gone", pointIndex: 1 },
    };
    expect(resolveConflictLocateTarget(ir, staleSeriesId)).toEqual({
      seriesIndex: 0,
      pointIndex: 1,
      seriesId: "gone",
    });
    const outOfRange: Conflict = { ...CONFLICT_S1_P0, target: { seriesId: "s2", pointIndex: 9 } };
    expect(resolveConflictLocateTarget(ir, outOfRange)).toBeNull();
    const seriesLevel: Conflict = { ...CONFLICT_S1_P0, target: { seriesId: "s1" } };
    expect(resolveConflictLocateTarget(ir, seriesLevel)).toBeNull();
  });
});

describe("探索画布多系列叠加层几何", () => {
  it("conflictPointIndices 按当前系列过滤；drawExplorerOverlay 按 seriesIndex 绘制同心三色圈", () => {
    const ir = multiLineIr();
    expect(conflictPointIndices(ir, ir.verification.conflicts, 0)).toEqual([0]);
    expect(conflictPointIndices(ir, ir.verification.conflicts, 1)).toEqual([1]);
    const { ctx, arcs } = fakeCtx();
    const r = overlayRingRadius(400, 400);
    drawExplorerOverlay(ctx, ir, {
      conflicts: ir.verification.conflicts,
      seriesIndex: 1,
      hover: 0,
      pinned: 2,
    });
    // 当前系列 s2：点 0 (80,320) 蓝圈、点 2 (320,160) 绿圈、点 1 (200,240) 红圈
    expect(arcs.some((a) => a.stroke === OVERLAY_COLORS.hover && a.x === 80 && a.y === 320)).toBe(
      true,
    );
    expect(
      arcs.some(
        (a) =>
          a.stroke === OVERLAY_COLORS.pinned &&
          a.x === 320 &&
          a.y === 160 &&
          a.r === r + 6 &&
          a.lineWidth === 4,
      ),
    ).toBe(true);
    expect(
      arcs.some(
        (a) =>
          a.stroke === OVERLAY_COLORS.conflict &&
          a.x === 200 &&
          a.y === 240 &&
          a.r === r + 12 &&
          a.lineWidth === 3,
      ),
    ).toBe(true);
    // 第 1 条线的冲突点 (80,280) 不应出现在第 2 条线的叠加层里
    expect(arcs.some((a) => a.x === 80 && a.y === 280)).toBe(false);
  });
});

describe("createExplorer 多系列状态机", () => {
  it("setSeries 保持类目位置并播报目标系列点；方向键只在当前系列内移动", () => {
    const { canvas } = fakeCanvas();
    const { audio } = fakeAudio();
    const spoken: string[] = [];
    const hovers: HoverInfo[] = [];
    const seriesChanges: { seriesIndex: number; pointIndex: number | null }[] = [];
    const explorer = createExplorer(canvas, multiLineIr(), {
      audio,
      describePoint: (s, i) => `series-${s}-point-${i}`,
      callbacks: {
        onSpeak: (text) => spoken.push(text),
        onHover: (info) => hovers.push(info),
        onSeriesChange: (info) => seriesChanges.push(info),
      },
    });
    explorer.focusPoint(1);
    expect(spoken.at(-1)).toBe("series-0-point-1");
    explorer.setSeries(1, { keepPointIndex: true });
    expect(seriesChanges.at(-1)).toEqual({ seriesIndex: 1, pointIndex: 1 });
    expect(hovers.at(-1)).toEqual({ seriesIndex: 1, pointIndex: 1 });
    expect(spoken.at(-1)).toBe("series-1-point-1");
    explorer.destroy();
  });

  it("方向键在当前系列内逐点移动并夹紧边界，不跨系列；空格钉住带系列信息", () => {
    const { canvas, fire } = fakeCanvas();
    const { audio } = fakeAudio();
    const spoken: string[] = [];
    const pins: (HoverInfo | null)[] = [];
    const explorer = createExplorer(canvas, multiLineIr(), {
      audio,
      describePoint: (s, i) => `series-${s}-point-${i}`,
      callbacks: {
        onSpeak: (text) => spoken.push(text),
        onPin: (info) => pins.push(info),
      },
    });
    explorer.setSeries(1);
    expect(spoken.at(-1)).toBe("series-1-point-0");
    fire("keydown", { key: "ArrowRight", preventDefault() {} });
    expect(spoken.at(-1)).toBe("series-1-point-1");
    fire("keydown", { key: "ArrowRight", preventDefault() {} });
    fire("keydown", { key: "ArrowRight", preventDefault() {} });
    expect(spoken.at(-1)).toBe("series-1-point-2");
    fire("keydown", { key: "ArrowLeft", preventDefault() {} });
    expect(spoken.at(-1)).toBe("series-1-point-1");
    fire("keydown", { key: " ", preventDefault() {} });
    expect(pins.at(-1)).toEqual({ seriesIndex: 1, pointIndex: 1 });
    explorer.destroy();
  });

  it("[ / ] 与 Shift+左右方向键切换系列并保持类目位置；单系列时 [ ] 不改系列", () => {
    const { canvas, fire } = fakeCanvas();
    const { audio } = fakeAudio();
    const spoken: string[] = [];
    const explorer = createExplorer(canvas, multiLineIr(), {
      audio,
      describePoint: (s, i) => `series-${s}-point-${i}`,
      callbacks: { onSpeak: (text) => spoken.push(text) },
    });
    fire("keydown", { key: "ArrowRight", preventDefault() {} });
    expect(spoken.at(-1)).toBe("series-0-point-0");
    fire("keydown", { key: "]", preventDefault() {} });
    expect(spoken.at(-1)).toBe("series-1-point-0");
    fire("keydown", { key: "]", preventDefault() {} });
    expect(spoken.at(-1)).toBe("series-0-point-0");
    fire("keydown", { key: "[", preventDefault() {} });
    expect(spoken.at(-1)).toBe("series-1-point-0");
    fire("keydown", { key: "ArrowRight", shiftKey: true, preventDefault() {} });
    expect(spoken.at(-1)).toBe("series-0-point-0");
    fire("keydown", { key: "ArrowLeft", shiftKey: true, preventDefault() {} });
    expect(spoken.at(-1)).toBe("series-1-point-0");
    explorer.destroy();

    const single = fakeCanvas();
    const singleSpoken: string[] = [];
    const singleExplorer = createExplorer(single.canvas, singleLineIr(), {
      audio,
      describePoint: (s, i) => `series-${s}-point-${i}`,
      callbacks: { onSpeak: (text) => singleSpoken.push(text) },
    });
    single.fire("keydown", { key: "]", preventDefault() {} });
    expect(singleSpoken).toEqual([]);
    single.fire("keydown", { key: "ArrowRight", preventDefault() {} });
    expect(singleSpoken.at(-1)).toBe("series-0-point-0");
    singleExplorer.destroy();
  });

  it("切换系列清除旧系列钉住点；点数不足时回到目标系列首点", () => {
    const { canvas, fire } = fakeCanvas();
    const { audio } = fakeAudio();
    const pins: (HoverInfo | null)[] = [];
    const spoken: string[] = [];
    const ir = multiLineIr();
    ir.series[1] = { ...ir.series[1]!, points: ir.series[1]!.points.slice(0, 2) };
    const explorer = createExplorer(canvas, ir, {
      audio,
      describePoint: (s, i) => `series-${s}-point-${i}`,
      callbacks: {
        onSpeak: (text) => spoken.push(text),
        onPin: (info) => pins.push(info),
      },
    });
    fire("keydown", { key: "ArrowRight", preventDefault() {} });
    fire("keydown", { key: "ArrowRight", preventDefault() {} });
    fire("keydown", { key: "ArrowRight", preventDefault() {} });
    expect(spoken.at(-1)).toBe("series-0-point-2");
    fire("keydown", { key: " ", preventDefault() {} });
    expect(pins.at(-1)).toEqual({ seriesIndex: 0, pointIndex: 2 });
    fire("keydown", { key: "]", preventDefault() {} });
    // 第 2 条线只有 2 个点，索引 2 越界 → 回到首点 0；旧钉住点被清除
    expect(spoken.at(-1)).toBe("series-1-point-0");
    expect(pins.at(-1)).toBeNull();
    explorer.destroy();
  });

  it("核验定位 pinPoint(index, seriesIndex) 切到对应系列并钉住，叠加层绿圈画在目标系列点上", () => {
    const { canvas, arcs } = fakeCanvas();
    const { audio } = fakeAudio();
    const spoken: string[] = [];
    const hovers: HoverInfo[] = [];
    const pins: (HoverInfo | null)[] = [];
    const explorer = createExplorer(canvas, multiLineIr(), {
      audio,
      bitmap: {} as CanvasImageSource,
      conflicts: multiLineIr().verification.conflicts,
      describePoint: (s, i) => `series-${s}-point-${i}`,
      callbacks: {
        onSpeak: (text) => spoken.push(text),
        onHover: (info) => hovers.push(info),
        onPin: (info) => pins.push(info),
      },
    });
    explorer.pinPoint(1, 1);
    expect(hovers.at(-1)).toEqual({ seriesIndex: 1, pointIndex: 1 });
    expect(pins.at(-1)).toEqual({ seriesIndex: 1, pointIndex: 1 });
    expect(spoken.at(-1)).toBe("series-1-point-1");
    // 第 2 条线点 1 (200,240)：绿圈（钉住）+ 红圈（s2 冲突）
    expect(
      arcs.some(
        (a) =>
          a.stroke === OVERLAY_COLORS.pinned && a.x === 200 && a.y === 240 && a.lineWidth === 4,
      ),
    ).toBe(true);
    expect(
      arcs.some((a) => a.stroke === OVERLAY_COLORS.conflict && a.x === 200 && a.y === 240),
    ).toBe(true);
    // 越界系列/点忽略
    explorer.pinPoint(0, 9);
    explorer.pinPoint(9, 1);
    expect(pins.at(-1)).toEqual({ seriesIndex: 1, pointIndex: 1 });
    explorer.destroy();
  });
});
