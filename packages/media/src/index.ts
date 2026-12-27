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
  /** 可选：在用户手势里恢复 AudioContext。 */
  resume?(): void;
  /** 可选：停止当前持续音。 */
  silence?(): void;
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
  /** 滑到绘图区边缘。 */
  onBoundary?(): void;
}

export interface ExplorerOptions {
  audio: AudioEngine;
  haptics?: Haptics;
  callbacks?: ExplorerCallbacks;
  dwellMs?: number;
  /** 某点的播报文本（由 narrate.point 提供）。 */
  describePoint?: (seriesIndex: number, pointIndex: number) => string;
}

export interface Explorer {
  destroy(): void;
  /** 键盘或外部直接定位到某个点。 */
  focusPoint(index: number): void;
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
        gain.gain.setTargetAtTime(0.05, c.currentTime, 0.03);
      }
    },
    setPan(pan: number) {
      const c = ensure();
      if (!c || !panner) return;
      panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), c.currentTime, 0.02);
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
 * 探索器（手册 §18）：柱状图交互。
 * 指针在图上滑动：音高随值、声像随横向位置；停住 Dwell 触发播报；轻点钉住。
 */
export function createExplorer(
  canvas: HTMLCanvasElement,
  ir: ChartIR,
  options: ExplorerOptions,
): Explorer {
  const { audio, callbacks, describePoint } = options;
  const dwellMs = options.dwellMs ?? DWELL_MS;
  const points = ir.series[0]?.points ?? [];
  const haptics: Haptics = options.haptics ?? {
    vibrate(ms: number) {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(ms);
      } else {
        audio.pulse(HAPTIC_FALLBACK_HZ, ms);
      }
    },
  };

  const xs = points.map((p) => p.pixel.x).sort((a, b) => a - b);
  let minGap = 0.08;
  for (let i = 1; i < xs.length; i += 1) minGap = Math.min(minGap, (xs[i] ?? 1) - (xs[i - 1] ?? 0));
  const hitRadius = Math.max(0.015, Math.min(0.08, minGap * 0.5));

  const values = points.map((p) => p.value).filter((v): v is number => v !== null);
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
    return PITCH_MIN_MIDI + (PITCH_MAX_MIDI - PITCH_MIN_MIDI) * t;
  }

  // 绘图区粗略边界（归一化）：x 取柱中心 ± 半径，y 取 y 刻度范围
  const plotX0 = xs.length ? Math.max(0, (xs[0] ?? 0) - hitRadius * 1.6) : 0;
  const plotX1 = xs.length ? Math.min(1, (xs[xs.length - 1] ?? 1) + hitRadius * 1.6) : 1;
  const plotY0 = ticks.length ? Math.min(...ticks.map((t) => t.pixel)) : 0;
  const plotY1 = ticks.length ? Math.max(...ticks.map((t) => t.pixel)) : 1;

  function hitIndex(nx: number, ny: number): number | null {
    if (ny < plotY0 - 0.03 || ny > plotY1 + 0.08) return null;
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

  let hover: number | null = null;
  let pinned: number | null = null;
  let dwellTimer: ReturnType<typeof setTimeout> | null = null;
  let lastMoveX = 0;
  let lastMoveY = 0;
  let downX = 0;
  let downY = 0;
  let downTime = 0;
  let dragging = false;
  let lastSpokenAt = 0;
  let lastSpokenIndex = -1;
  let wasInsidePlot = false;

  function clearDwell(): void {
    if (dwellTimer !== null) {
      clearTimeout(dwellTimer);
      dwellTimer = null;
    }
  }

  function speak(index: number, force = false): void {
    if (!describePoint) return;
    const now = Date.now();
    if (!force && index === lastSpokenIndex && now - lastSpokenAt < DEDUPE_WINDOW_MS) return;
    lastSpokenIndex = index;
    lastSpokenAt = now;
    callbacks?.onSpeak?.(describePoint(0, index));
  }

  function announce(index: number): void {
    haptics.vibrate(VIBRATE_MS);
    callbacks?.onHover?.({ seriesIndex: 0, pointIndex: index });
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

    const insidePlot = nx >= plotX0 && nx <= plotX1 && ny >= plotY0 && ny <= plotY1;
    if (wasInsidePlot && !insidePlot) {
      audio.pulse(HAPTIC_FALLBACK_HZ, 40);
      setTimeout(() => audio.pulse(HAPTIC_FALLBACK_HZ, 40), 90);
      callbacks?.onBoundary?.();
    }
    wasInsidePlot = insidePlot;

    const hit = hitIndex(nx, ny);
    const v = hit !== null ? (points[hit]?.value ?? null) : valueAtY(ny);
    if (v !== null) audio.setPitch(pitchForValue(v));
    audio.setPan((nx - 0.5) * 2);

    if (hit !== null && hit !== hover) {
      hover = hit;
      announce(hit);
    } else if (hit === null) {
      hover = null;
    }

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
    const hit =
      hover ??
      hitIndex(
        Math.max(
          0,
          Math.min(
            1,
            (ev.clientX - canvas.getBoundingClientRect().left) /
              Math.max(1, canvas.getBoundingClientRect().width),
          ),
        ),
        Math.max(
          0,
          Math.min(
            1,
            (ev.clientY - canvas.getBoundingClientRect().top) /
              Math.max(1, canvas.getBoundingClientRect().height),
          ),
        ),
      );
    if (quick && hit !== null) {
      pinned = pinned === hit ? null : hit;
      callbacks?.onPin?.(pinned === null ? null : { seriesIndex: 0, pointIndex: pinned });
      if (pinned !== null) speak(pinned, true);
    } else if (hit !== null) {
      // 抬手重复最后一点
      const now = Date.now();
      if (!(hit === lastSpokenIndex && now - lastSpokenAt < 500)) speak(hit, true);
    }
    audio.silence?.();
  }

  function onPointerLeave(): void {
    clearDwell();
    hover = null;
    audio.silence?.();
  }

  function onKeyDown(ev: KeyboardEvent): void {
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
      callbacks?.onPin?.({ seriesIndex: 0, pointIndex: target });
      speak(target, true);
    }
  }

  function focusPoint(index: number): void {
    if (index < 0 || index >= points.length) return;
    audio.resume?.();
    hover = index;
    const p = points[index]!;
    if (p.value !== null) audio.setPitch(pitchForValue(p.value));
    audio.setPan((p.pixel.x - 0.5) * 2);
    announce(index);
    speak(index, true);
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("keydown", onKeyDown);

  return {
    focusPoint,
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
