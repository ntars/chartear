import type { ChartIR, Conflict } from "@chartear/ir";

/** 手册 §18 的参数常量（实现时直接引用，避免魔法数）。 */
export const PITCH_MIN_MIDI = 60; // C4
export const PITCH_MAX_MIDI = 100; // E7
export const DWELL_MS = 450;
export const DWELL_MS_LOW_VISION = 600;
export const DEBOUNCE_PX = 6;
export const DEDUPE_WINDOW_MS = 1200;
export const VIBRATE_MS = 15;
export const HAPTIC_FALLBACK_HZ = 220;
/** 预设音高范围：标准 60–100；低音偏好 48–96（手册 §18 参数细则）。 */
export const PITCH_RANGE_STANDARD = { min: 60, max: 100 } as const;
export const PITCH_RANGE_LOW = { min: 48, max: 96 } as const;

export interface AudioEngine {
  /** 数值 → 音高（MIDI note）。 */
  setPitch(midi: number): void;
  /** 横向位置 → 声像（-1..+1）。 */
  setPan(pan: number): void;
  /** 无振动设备上的短脉冲替代。 */
  pulse(hz: number, ms: number): void;
  stop(): void;
  /** 可选：在用户手势里恢复 AudioContext。 */
  resume?(): void;
  /** 可选：停止当前持续音。 */
  silence?(): void;
  /** 可选：语音播报时压低持续音（ducking −12dB）。 */
  duck?(on: boolean): void;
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
  /** 点被钉住（轻点/Enter）。 */
  onPin?(info: HoverInfo | null): void;
  /** 当前探索的系列发生变化（系列切换键/按钮或外部定位）。 */
  onSeriesChange?(info: { seriesIndex: number; pointIndex: number | null }): void;
  /** 滑到绘图区边缘。 */
  onBoundary?(): void;
}

export interface ExplorerOptions {
  audio: AudioEngine;
  haptics?: Haptics;
  callbacks?: ExplorerCallbacks;
  dwellMs?: number;
  /** 音高范围（MIDI），默认 60–100；可设为 48–96 低音偏好。 */
  pitchMinMidi?: number;
  pitchMaxMidi?: number;
  /** 某点的播报文本（由 narrate.point 提供）。 */
  describePoint?: (seriesIndex: number, pointIndex: number) => string;
  /** 底图（可选）：提供后悬停/钉住/冲突变化时重绘底图并叠高亮层。 */
  bitmap?: CanvasImageSource;
  /** 核验冲突（可选）：带点位索引的冲突在图上画红圈（手册 §14.3 图上高亮）。 */
  conflicts?: Conflict[];
}

export interface Explorer {
  destroy(): void;
  /** 键盘或外部直接定位到某个点（可选指定系列，省略时在当前系列内定位）。 */
  focusPoint(index: number, seriesIndex?: number): void;
  /** 外部直接定位并钉住某个点（核验面板「在图上定位」用）：等同手指点中后钉住。 */
  pinPoint(index: number, seriesIndex?: number): void;
  /** 切换当前探索的系列；默认保持类目位置，超出目标系列点数时回到首点。 */
  setSeries(seriesIndex: number, options?: { keepPointIndex?: boolean; pointIndex?: number }): void;
}

/** 图上高亮配色：冲突红、当前指向蓝、已钉住绿，白边做衬底保证深/浅底图都看得见。 */
export const OVERLAY_COLORS = {
  conflict: "#b91c1c",
  hover: "#1d4ed8",
  pinned: "#0f766e",
  halo: "#ffffff",
} as const;

export interface ExplorerOverlayState {
  conflicts?: Conflict[];
  hover?: number | null;
  pinned?: number | null;
  /** 当前探索的系列（默认第 0 个）；冲突圈/指向/钉住均按该系列的点绘制。 */
  seriesIndex?: number;
}

/** 冲突指向的系列索引；未指定 seriesId 时返回 null（表示对该点所在的当前系列生效）。 */
function conflictTargetSeries(ir: ChartIR, conflict: Conflict): number | null {
  const id = conflict.target.seriesId;
  if (id === undefined) return null;
  const matched = ir.series.findIndex((s) => s.id === id);
  if (matched >= 0) return matched;
  const pointIndex = conflict.target.pointIndex;
  if (typeof pointIndex === "number" && Number.isInteger(pointIndex) && pointIndex >= 0) {
    const fallback = ir.series.findIndex((s) => Boolean(s.points[pointIndex]));
    return fallback >= 0 ? fallback : null;
  }
  return null;
}

/** 当前系列里冲突带明确点位且不越界的点索引（去重、升序）；系列级冲突不画点。 */
export function conflictPointIndices(
  ir: ChartIR,
  conflicts: Conflict[] | undefined,
  seriesIndex = 0,
): number[] {
  const count = ir.series[seriesIndex]?.points.length ?? 0;
  const set = new Set<number>();
  for (const c of conflicts ?? []) {
    const idx = c.target.pointIndex;
    if (typeof idx !== "number" || !Number.isInteger(idx) || idx < 0 || idx >= count) continue;
    const targetSeries = conflictTargetSeries(ir, c);
    if (targetSeries !== null && targetSeries !== seriesIndex) continue;
    set.add(idx);
  }
  return [...set].sort((a, b) => a - b);
}

/** 高亮圈半径（像素）：随短边缩放，下限 10px 保证小图上仍可辨认。 */
export function overlayRingRadius(width: number, height: number): number {
  return Math.max(10, Math.round(Math.min(width, height) * 0.028));
}

/**
 * 手册 §14.3 图上高亮：在已画好的底图上叠同心圈，三种状态半径错开，同一个点上同时出现也不互相盖住。
 * 内圈蓝 = 当前指向（半径 r）；中圈绿 = 已钉住（r+6）；外圈红 = 核验冲突（r+12）。
 * 每圈先描白边再描彩色圈；只画圈，不改动底图其他像素（r 按短边 2.8%，下限 10px）。
 */
export function drawExplorerOverlay(
  ctx: CanvasRenderingContext2D,
  ir: ChartIR,
  state: ExplorerOverlayState = {},
): void {
  const seriesIndex = state.seriesIndex ?? 0;
  const points = ir.series[seriesIndex]?.points ?? [];
  const w = ir.source.width;
  const h = ir.source.height;
  const base = overlayRingRadius(w, h);
  const ring = (index: number, color: string, radius: number, lineWidth: number): void => {
    const p = points[index];
    if (!p) return;
    const x = p.pixel.x * w;
    const y = p.pixel.y * h;
    ctx.save();
    // 白边衬底：先粗白圈再细彩色圈
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.lineWidth = lineWidth + 2;
    ctx.strokeStyle = OVERLAY_COLORS.halo;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.restore();
  };
  for (const idx of conflictPointIndices(ir, state.conflicts, seriesIndex)) {
    ring(idx, OVERLAY_COLORS.conflict, base + 12, 3);
  }
  if (typeof state.hover === "number") ring(state.hover, OVERLAY_COLORS.hover, base, 3);
  if (typeof state.pinned === "number") {
    ring(state.pinned, OVERLAY_COLORS.pinned, base + 6, 4);
  }
}

function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** 浏览器 WebAudio 引擎：正弦波 + 立体声 pan；无振动设备用短脉冲替代。 */
export function createAudioEngine(): AudioEngine {
  let ctx: AudioContext | null = null;
  let osc: OscillatorNode | null = null;
  let gain: GainNode | null = null;
  let panner: StereoPannerNode | null = null;
  let active = false;
  const BASE_GAIN = 0.05;
  const DUCK_GAIN = BASE_GAIN * 0.25; // −12dB

  function ensure(): AudioContext | null {
    if (typeof AudioContext === "undefined") return null;
    if (!ctx) {
      ctx = new AudioContext();
      osc = ctx.createOscillator();
      osc.type = "sine";
      gain = ctx.createGain();
      gain.gain.value = 0;
      panner = typeof ctx.createStereoPanner === "function" ? ctx.createStereoPanner() : null;
      osc.connect(gain);
      if (panner) {
        gain.connect(panner);
        panner.connect(ctx.destination);
      } else {
        gain.connect(ctx.destination);
      }
      osc.frequency.value = midiToHz(72);
      osc.start();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  }

  return {
    resume() {
      ensure();
    },
    setPitch(midi: number) {
      const c = ensure();
      if (!c || !osc || !gain) return;
      osc.frequency.setTargetAtTime(midiToHz(midi), c.currentTime, 0.02);
      if (!active) {
        active = true;
        gain.gain.setTargetAtTime(BASE_GAIN, c.currentTime, 0.03);
      }
    },
    setPan(pan: number) {
      const c = ensure();
      if (!c || !panner) return;
      panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), c.currentTime, 0.02);
    },
    duck(on: boolean) {
      const c = ctx;
      if (!c || !gain || !active) return;
      gain.gain.setTargetAtTime(on ? DUCK_GAIN : BASE_GAIN, c.currentTime, 0.03);
    },
    pulse(hz: number, ms: number) {
      const c = ensure();
      if (!c) return;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "sine";
      o.frequency.value = hz;
      g.gain.value = 0.0001;
      o.connect(g);
      g.connect(c.destination);
      const t = c.currentTime;
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.02, ms / 1000));
      o.start(t);
      o.stop(t + Math.max(0.03, ms / 1000) + 0.02);
    },
    silence() {
      if (!ctx || !gain) return;
      active = false;
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    },
    stop() {
      try {
        osc?.stop();
        void ctx?.close();
      } catch {
        // 忽略关闭阶段错误
      }
      ctx = null;
      osc = null;
      gain = null;
      panner = null;
      active = false;
    },
  };
}

/**
 * 探索器（手册 §18）：按图型适配。
 * - 柱：指针横向命中柱，音高随值、声像随横向位置；
 * - 折线：靠近数据点播报；离开点时按指针纵向位置连续滑音；
 * - 饼图：按角度命中扇区。
 * 通用：停住 Dwell 触发播报；轻点钉住；边界双短脉冲；键盘方向键。
 */
export function createExplorer(
  canvas: HTMLCanvasElement,
  ir: ChartIR,
  options: ExplorerOptions,
): Explorer {
  const { audio, callbacks, describePoint } = options;
  const dwellMs = options.dwellMs ?? DWELL_MS;
  const chartType = ir.chartType;
  const seriesCount = ir.series.length;
  const haptics: Haptics = options.haptics ?? {
    vibrate(ms: number) {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(ms);
      } else {
        audio.pulse(HAPTIC_FALLBACK_HZ, ms);
      }
    },
  };

  const pitchMin = Math.min(
    options.pitchMinMidi ?? PITCH_MIN_MIDI,
    (options.pitchMaxMidi ?? PITCH_MAX_MIDI) - 1,
  );
  const pitchMax = Math.max(options.pitchMaxMidi ?? PITCH_MAX_MIDI, pitchMin + 1);

  // 跨系列共用同一套音高/几何标定，切换系列时相同数值听起来一致，便于比较。
  const allPoints = ir.series.flatMap((series) => series.points);
  const xs = allPoints.map((p) => p.pixel.x).sort((a, b) => a - b);
  let minGap = 0.08;
  for (let i = 1; i < xs.length; i += 1) minGap = Math.min(minGap, (xs[i] ?? 1) - (xs[i - 1] ?? 0));
  const hitRadius = Math.max(0.015, Math.min(0.08, minGap * 0.5));

  const values = allPoints.map((p) => p.value).filter((v): v is number => v !== null);
  const dataMin = values.length ? Math.min(...values) : 0;
  const dataMax = values.length ? Math.max(...values) : 1;

  // y 轴标定：像素 y → 值
  const ticks = [...(ir.yAxis?.ticks ?? [])].sort((a, b) => a.value - b.value);
  const logScale = ir.yAxis?.kind === "log" && ticks.every((t) => t.value > 0);
  const canInterpolate = Boolean(ir.yAxis?.calibrated) && ticks.length >= 2;
  function valueAtY(ny: number): number | null {
    if (!canInterpolate) return null;
    const low = ticks[0]!;
    const high = ticks[ticks.length - 1]!;
    const denom = high.pixel - low.pixel;
    if (Math.abs(denom) < 1e-9) return null;
    const t = Math.max(0, Math.min(1, (ny - low.pixel) / denom));
    if (logScale) {
      return 10 ** (Math.log10(low.value) + t * (Math.log10(high.value) - Math.log10(low.value)));
    }
    return low.value + t * (high.value - low.value);
  }

  function pitchForValue(v: number): number {
    const span = dataMax - dataMin;
    const t = span === 0 ? 0.5 : Math.max(0, Math.min(1, (v - dataMin) / span));
    return pitchMin + (pitchMax - pitchMin) * t;
  }

  // 绘图区边界（归一化）
  let plotX0 = 0;
  let plotX1 = 1;
  let plotY0 = 0;
  let plotY1 = 1;
  let pie: {
    cx: number;
    cy: number;
    radiusX: number;
    radiusY: number;
    slices: { startAngle: number; endAngle: number }[];
  } | null = null;
  if (chartType === "pie" && ir.pie) {
    const aspect = ir.source.width / Math.max(1, ir.source.height);
    pie = {
      cx: ir.pie.center.x,
      cy: ir.pie.center.y,
      radiusX: ir.pie.radius,
      radiusY: ir.pie.radius * aspect,
      slices: ir.pie.slices,
    };
    plotX0 = Math.max(0, pie.cx - pie.radiusX);
    plotX1 = Math.min(1, pie.cx + pie.radiusX);
    plotY0 = Math.max(0, pie.cy - pie.radiusY);
    plotY1 = Math.min(1, pie.cy + pie.radiusY);
  } else {
    plotX0 = xs.length ? Math.max(0, (xs[0] ?? 0) - hitRadius * 1.6) : 0;
    plotX1 = xs.length ? Math.min(1, (xs[xs.length - 1] ?? 1) + hitRadius * 1.6) : 1;
    plotY0 = ticks.length ? Math.min(...ticks.map((t) => t.pixel)) : 0;
    plotY1 = ticks.length ? Math.max(...ticks.map((t) => t.pixel)) : 1;
  }

  let currentSeries = 0;
  function currentPoints() {
    return ir.series[currentSeries]?.points ?? [];
  }

  function angleInSlice(slice: { startAngle: number; endAngle: number }, angle: number): boolean {
    let a = angle;
    if (a < slice.startAngle - 1e-6) a += 360;
    return a >= slice.startAngle - 1e-6 && a <= slice.endAngle + 1e-6;
  }

  /** 命中当前系列某点：返回点 index；不在任何点/扇区返回 null。 */
  function hitIndex(nx: number, ny: number): number | null {
    const points = currentPoints();
    if (chartType === "pie" && pie) {
      const dx = nx - pie.cx;
      const dy = ny - pie.cy;
      const dist = Math.hypot(dx / Math.max(1e-6, pie.radiusX), dy / Math.max(1e-6, pie.radiusY));
      if (dist > 1.06) return null;
      const angle = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
      for (let i = 0; i < pie.slices.length; i += 1) {
        if (angleInSlice(pie.slices[i]!, angle) && points[i]) return points[i]!.index;
      }
      return null;
    }
    if (ny < plotY0 - 0.03 || ny > plotY1 + 0.08) return null;
    if (chartType === "line") {
      let best = -1;
      let bestDist = Infinity;
      const dyTol = 0.045;
      for (const p of points) {
        const dx = Math.abs(p.pixel.x - nx);
        const dy = Math.abs(p.pixel.y - ny);
        if (dx <= hitRadius * 0.85 && dy <= dyTol) {
          const d = dx + dy;
          if (d < bestDist) {
            bestDist = d;
            best = p.index;
          }
        }
      }
      return best >= 0 ? best : null;
    }
    let best = -1;
    let bestDist = Infinity;
    for (const p of points) {
      const d = Math.abs(p.pixel.x - nx);
      if (d < bestDist && d <= hitRadius) {
        bestDist = d;
        best = p.index;
      }
    }
    return best >= 0 ? best : null;
  }

  /** 指针位置的连续值：柱/折线按 y 标定；饼按扇区值；点命中时用点值。 */
  function valueAt(nx: number, ny: number, hit: number | null): number | null {
    const points = currentPoints();
    if (hit !== null) return points[hit]?.value ?? null;
    if (chartType === "pie" && pie) {
      const dx = nx - pie.cx;
      const dy = ny - pie.cy;
      const dist = Math.hypot(dx / Math.max(1e-6, pie.radiusX), dy / Math.max(1e-6, pie.radiusY));
      if (dist > 1.02) return null;
      return dataMin + (dataMax - dataMin) * 0.35;
    }
    return valueAtY(ny);
  }

  function panFor(nx: number, hit: number | null): number {
    const points = currentPoints();
    if (hit !== null) {
      const p = points[hit];
      if (p) return (p.pixel.x - 0.5) * 2;
    }
    if (chartType === "pie" && pie) {
      return Math.max(-1, Math.min(1, ((nx - pie.cx) / Math.max(1e-6, pie.radiusX)) * 1.5));
    }
    return (nx - 0.5) * 2;
  }

  let hover: number | null = null;
  let pinned: number | null = null;

  // 重绘：底图 + 高亮层（仅在提供 bitmap 时启用；无 2D 上下文的环境静默跳过）
  function paint(): void {
    if (!options.bitmap) return;
    if (typeof canvas.getContext !== "function") return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = ir.source.width;
    const h = ir.source.height;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.drawImage(options.bitmap, 0, 0, w, h);
    drawExplorerOverlay(ctx, ir, {
      conflicts: options.conflicts,
      hover,
      pinned,
      seriesIndex: currentSeries,
    });
  }

  let dwellTimer: ReturnType<typeof setTimeout> | null = null;
  let lastMoveX = 0;
  let lastMoveY = 0;
  let downX = 0;
  let downY = 0;
  let downTime = 0;
  let dragging = false;
  let lastSpokenAt = 0;
  let lastSpokenKey = "";
  let wasInsidePlot = false;

  paint();

  function clearDwell(): void {
    if (dwellTimer !== null) {
      clearTimeout(dwellTimer);
      dwellTimer = null;
    }
  }

  function speak(index: number, force = false): void {
    if (!describePoint) return;
    const key = `${currentSeries}:${index}`;
    const now = Date.now();
    if (!force && key === lastSpokenKey && now - lastSpokenAt < DEDUPE_WINDOW_MS) return;
    lastSpokenKey = key;
    lastSpokenAt = now;
    callbacks?.onSpeak?.(describePoint(currentSeries, index));
  }

  function announce(index: number): void {
    haptics.vibrate(VIBRATE_MS);
    callbacks?.onHover?.({ seriesIndex: currentSeries, pointIndex: index });
  }

  function insidePlot(nx: number, ny: number): boolean {
    return nx >= plotX0 && nx <= plotX1 && ny >= plotY0 && ny <= plotY1;
  }

  function pulseBoundary(): void {
    audio.pulse(HAPTIC_FALLBACK_HZ, 40);
    setTimeout(() => audio.pulse(HAPTIC_FALLBACK_HZ, 40), 90);
    callbacks?.onBoundary?.();
  }

  function updateFromPointer(ev: PointerEvent): void {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const nx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));

    const moved = Math.hypot(ev.clientX - lastMoveX, ev.clientY - lastMoveY);
    if (moved < DEBOUNCE_PX && dwellTimer !== null) return;
    lastMoveX = ev.clientX;
    lastMoveY = ev.clientY;

    const inside = insidePlot(nx, ny);
    const hit = inside ? hitIndex(nx, ny) : null;
    if (wasInsidePlot && !inside) pulseBoundary();
    wasInsidePlot = inside;

    const v = valueAt(nx, ny, hit);
    if (v !== null) audio.setPitch(pitchForValue(v));
    audio.setPan(panFor(nx, hit));

    const prevHover = hover;
    if (hit !== null && hit !== hover) {
      hover = hit;
      announce(hit);
    } else if (hit === null) {
      hover = null;
    }
    if (hover !== prevHover) paint();

    if (hit !== null) {
      if (dwellTimer === null) {
        dwellTimer = setTimeout(() => {
          dwellTimer = null;
          if (hover !== null) speak(hover);
        }, dwellMs);
      }
    } else {
      clearDwell();
    }
  }

  function onPointerDown(ev: PointerEvent): void {
    audio.resume?.();
    dragging = true;
    downX = ev.clientX;
    downY = ev.clientY;
    downTime = Date.now();
    try {
      canvas.setPointerCapture(ev.pointerId);
    } catch {
      // 某些浏览器不支持 capture
    }
    updateFromPointer(ev);
  }

  function onPointerMove(ev: PointerEvent): void {
    if (ev.pointerType === "mouse" && ev.buttons === 0) {
      updateFromPointer(ev);
      return;
    }
    if (!dragging) {
      updateFromPointer(ev);
      return;
    }
    updateFromPointer(ev);
  }

  function onPointerUp(ev: PointerEvent): void {
    if (!dragging) return;
    dragging = false;
    try {
      canvas.releasePointerCapture(ev.pointerId);
    } catch {
      // ignore
    }
    clearDwell();
    const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
    const quick = Date.now() - downTime < 350 && moved < 10;
    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (ev.clientY - rect.top) / Math.max(1, rect.height)));
    const hit = hover ?? hitIndex(nx, ny);
    if (quick && hit !== null) {
      pinned = pinned === hit ? null : hit;
      callbacks?.onPin?.(
        pinned === null ? null : { seriesIndex: currentSeries, pointIndex: pinned },
      );
      if (pinned !== null) speak(pinned, true);
      paint();
    } else if (hit !== null) {
      // 抬手重复最后一点
      const now = Date.now();
      const key = `${currentSeries}:${hit}`;
      if (!(key === lastSpokenKey && now - lastSpokenAt < 500)) speak(hit, true);
    }
    audio.silence?.();
  }

  function onPointerLeave(): void {
    clearDwell();
    hover = null;
    paint();
    audio.silence?.();
  }

  function focusCurrent(index: number, force = true): void {
    const points = currentPoints();
    if (index < 0 || index >= points.length) return;
    audio.resume?.();
    hover = index;
    const p = points[index]!;
    if (p.value !== null) audio.setPitch(pitchForValue(p.value));
    audio.setPan(panFor(p.pixel.x, index));
    announce(index);
    speak(index, force);
    paint();
  }

  function switchSeries(
    nextSeries: number,
    options: { keepPointIndex?: boolean; pointIndex?: number } = {},
  ): void {
    if (nextSeries < 0 || nextSeries >= seriesCount) return;
    const changed = nextSeries !== currentSeries;
    const previousPoint = hover;
    currentSeries = nextSeries;
    const points = currentPoints();
    if (points.length === 0) {
      hover = null;
      if (pinned !== null) {
        pinned = null;
        callbacks?.onPin?.(null);
      }
      if (changed) callbacks?.onSeriesChange?.({ seriesIndex: currentSeries, pointIndex: null });
      paint();
      return;
    }
    let nextPoint = 0;
    if (
      typeof options.pointIndex === "number" &&
      options.pointIndex >= 0 &&
      options.pointIndex < points.length
    ) {
      nextPoint = options.pointIndex;
    } else if (
      options.keepPointIndex &&
      previousPoint !== null &&
      previousPoint >= 0 &&
      previousPoint < points.length
    ) {
      nextPoint = previousPoint;
    }
    if (changed && pinned !== null) {
      pinned = null;
      callbacks?.onPin?.(null);
    }
    hover = nextPoint;
    audio.resume?.();
    const p = points[nextPoint]!;
    if (p.value !== null) audio.setPitch(pitchForValue(p.value));
    audio.setPan(panFor(p.pixel.x, nextPoint));
    if (changed) callbacks?.onSeriesChange?.({ seriesIndex: currentSeries, pointIndex: nextPoint });
    announce(nextPoint);
    speak(nextPoint, true);
    paint();
  }

  function cycleSeries(delta: number): void {
    if (seriesCount <= 1) return;
    const next = (currentSeries + delta + seriesCount) % seriesCount;
    switchSeries(next, { keepPointIndex: true });
  }

  function onKeyDown(ev: KeyboardEvent): void {
    if (seriesCount > 1 && (ev.key === "[" || (ev.shiftKey && ev.key === "ArrowLeft"))) {
      ev.preventDefault();
      cycleSeries(-1);
      return;
    }
    if (seriesCount > 1 && (ev.key === "]" || (ev.shiftKey && ev.key === "ArrowRight"))) {
      ev.preventDefault();
      cycleSeries(1);
      return;
    }
    const points = currentPoints();
    if (points.length === 0) return;
    if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
      ev.preventDefault();
      const next = hover === null ? 0 : Math.min(points.length - 1, hover + 1);
      focusPoint(next);
    } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
      ev.preventDefault();
      const next = hover === null ? points.length - 1 : Math.max(0, hover - 1);
      focusPoint(next);
    } else if (ev.key === " " || ev.key === "Enter") {
      ev.preventDefault();
      const target = pinned ?? hover ?? 0;
      pinned = target;
      callbacks?.onPin?.({ seriesIndex: currentSeries, pointIndex: target });
      speak(target, true);
      paint();
    }
  }

  function focusPoint(index: number, seriesIndex?: number): void {
    if (seriesIndex !== undefined) {
      if (seriesIndex < 0 || seriesIndex >= seriesCount) return;
      const targetPoints = ir.series[seriesIndex]?.points ?? [];
      if (index < 0 || index >= targetPoints.length) return;
      if (seriesIndex !== currentSeries) {
        switchSeries(seriesIndex, { pointIndex: index });
        return;
      }
    }
    focusCurrent(index);
  }

  function pinPoint(index: number, seriesIndex?: number): void {
    const targetSeries = seriesIndex ?? currentSeries;
    if (targetSeries < 0 || targetSeries >= seriesCount) return;
    const points = ir.series[targetSeries]?.points ?? [];
    if (index < 0 || index >= points.length) return;
    if (targetSeries !== currentSeries) {
      currentSeries = targetSeries;
      // 旧系列的钉住点不再属于当前系列，随后会被新点覆盖
      pinned = null;
    }
    audio.resume?.();
    hover = index;
    pinned = index;
    const p = points[index]!;
    if (p.value !== null) audio.setPitch(pitchForValue(p.value));
    audio.setPan(panFor(p.pixel.x, index));
    callbacks?.onSeriesChange?.({ seriesIndex: currentSeries, pointIndex: index });
    callbacks?.onPin?.({ seriesIndex: currentSeries, pointIndex: index });
    announce(index);
    speak(index, true);
    paint();
  }

  function setSeries(
    seriesIndex: number,
    switchOptions: { keepPointIndex?: boolean; pointIndex?: number } = {},
  ): void {
    switchSeries(seriesIndex, switchOptions);
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("keydown", onKeyDown);

  return {
    focusPoint,
    pinPoint,
    setSeries,
    destroy() {
      clearDwell();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("keydown", onKeyDown);
      audio.silence?.();
    },
  };
}
