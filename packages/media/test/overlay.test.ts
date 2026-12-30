import { describe, expect, it } from "vitest";
import type { ChartIR, Conflict } from "@chartear/ir";
import {
  OVERLAY_COLORS,
  conflictPointIndices,
  createExplorer,
  drawExplorerOverlay,
  overlayRingRadius,
  type AudioEngine,
} from "../src/index";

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
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, arcs };
}

const conflictAt = (pointIndex: number): Conflict => ({
  target: { seriesId: "s1", pointIndex },
  kind: "value_mismatch",
  sources: [
    { path: "geometry", value: 42 },
    { path: "ocr_label", value: 50 },
  ],
  messageToUser: "图上标注和按坐标轴量出来的数对不上。",
  resolution: "采信几何测量值（刻度标定）；该点置信度已减半",
});

function barIr(conflicts: Conflict[]): ChartIR {
  return {
    version: "0.1",
    id: "overlay",
    source: { imageHash: "sha256:overlay", width: 400, height: 300 },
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
          { index: 0, value: 30, pixel: { x: 0.2, y: 0.5 }, source: "fused", confidence: 0.9 },
          { index: 1, value: 42, pixel: { x: 0.5, y: 0.4 }, source: "geometry", confidence: 0.5 },
          { index: 2, value: 45, pixel: { x: 0.8, y: 0.6 }, source: "fused", confidence: 0.9 },
        ],
      },
    ],
    verification: { status: "warn", checks: [], conflicts, overallConfidence: 0.8 },
  };
}

describe("图上高亮层（手册 §14.3 冲突逐点高亮）", () => {
  it("conflictPointIndices：只取带点位且不越界的索引，去重升序", () => {
    const ir = barIr([]);
    const conflicts: Conflict[] = [
      conflictAt(2),
      conflictAt(0),
      conflictAt(2),
      conflictAt(9), // 越界
      {
        target: { seriesId: "s1" }, // 系列级冲突不画点
        kind: "no_calibration",
        sources: [{ path: "yAxis", value: null }],
        messageToUser: "",
        resolution: "",
      },
    ];
    expect(conflictPointIndices(ir, conflicts)).toEqual([0, 2]);
    expect(conflictPointIndices(ir, undefined)).toEqual([]);
    expect(conflictPointIndices(ir, [])).toEqual([]);
  });

  it("叠加红圈（冲突点）、蓝圈（当前指向）、绿圈（已钉住），位置按归一化像素换算", () => {
    const { ctx, arcs } = fakeCtx();
    const ir = barIr([conflictAt(1)]);
    const r = overlayRingRadius(400, 300);
    expect(r).toBeGreaterThanOrEqual(10);
    drawExplorerOverlay(ctx, ir, { conflicts: ir.verification.conflicts, hover: 0, pinned: 2 });

    // 冲突点 1：像素 (0.5*400, 0.4*300) = (200, 120)，白边 + 红圈（外圈半径 r+12）
    const red = arcs.filter((a) => a.stroke === OVERLAY_COLORS.conflict);
    expect(red).toEqual([{ x: 200, y: 120, r: r + 12, stroke: "#b91c1c", lineWidth: 3 }]);
    expect(arcs.some((a) => a.stroke === OVERLAY_COLORS.halo && a.x === 200 && a.y === 120)).toBe(
      true,
    );
    // 当前指向点 0：(80, 150) 蓝圈（内圈半径 r）
    expect(arcs.some((a) => a.stroke === "#1d4ed8" && a.x === 80 && a.y === 150 && a.r === r)).toBe(
      true,
    );
    // 已钉住点 2：(320, 180) 绿圈（中圈半径 r+6，线宽 4）
    expect(
      arcs.some(
        (a) =>
          a.stroke === "#0f766e" &&
          a.x === 320 &&
          a.y === 180 &&
          a.r === r + 6 &&
          a.lineWidth === 4,
      ),
    ).toBe(true);
  });

  it("无冲突无指向时不画任何圈；系列级冲突不画圈", () => {
    const { ctx, arcs } = fakeCtx();
    const ir = barIr([
      {
        target: { seriesId: "s1" },
        kind: "no_calibration",
        sources: [{ path: "yAxis", value: null }],
        messageToUser: "",
        resolution: "",
      },
    ]);
    drawExplorerOverlay(ctx, ir, { conflicts: ir.verification.conflicts });
    expect(arcs).toEqual([]);
  });

  it("createExplorer 提供 bitmap 时：悬停/hover 变化会重绘底图并叠高亮层", () => {
    const drawn: number[] = [];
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
      drawImage() {
        drawn.push(drawn.length + 1);
      },
    };
    const listeners = new Map<string, ((ev: unknown) => void)[]>();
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
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }),
      setPointerCapture() {},
      releasePointerCapture() {},
    } as unknown as HTMLCanvasElement;
    const audio: AudioEngine = {
      setPitch() {},
      setPan() {},
      pulse() {},
      stop() {},
    };
    const ir = barIr([conflictAt(1)]);
    const explorer = createExplorer(canvas, ir, {
      audio,
      bitmap: {} as CanvasImageSource,
      conflicts: ir.verification.conflicts,
      describePoint: () => "",
    });
    // 初始绘制：底图 1 次 + 冲突点红圈
    expect(drawn.length).toBe(1);
    expect(arcs.some((a) => a.stroke === OVERLAY_COLORS.conflict)).toBe(true);
    expect(canvas.width).toBe(400);
    expect(canvas.height).toBe(300);
    // 指向第 0 点 (0.2*400, 0.5*300) = (80, 150) → 再绘一次并出现蓝圈
    for (const fn of listeners.get("pointermove") ?? []) {
      fn({ clientX: 80, clientY: 150, pointerType: "touch", buttons: 1 });
    }
    expect(drawn.length).toBe(2);
    expect(arcs.some((a) => a.stroke === "#1d4ed8" && a.x === 80 && a.y === 150)).toBe(true);
    explorer.destroy();
  });
});
