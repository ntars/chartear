import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { CHART_IR_VERSION } from "@chartear/ir";
import {
  VLM_DEFAULT_REMOTE_HOST,
  describeChart,
  detectTier,
  loadWebGpuVlm,
  type VlmBackend,
} from "@chartear/extract-vlm";
import { overview } from "@chartear/narrate";
import { createAudioEngine, type AudioEngine, type HoverInfo } from "@chartear/media";
import { ChartReadError, analyzeChart, enrichWithVlm } from "./pipeline";
import { downloadText, exportHtml, exportJson } from "./export";
import {
  clearRecent,
  listRecent,
  makeRecentRecord,
  saveRecent,
  type RecentRecord,
} from "./history";
import { loadSettings, normalizeSettings, saveSettings, type Settings } from "./settings";
import type { SeriesPointTarget } from "./explore/series";
import type { ChartState, ReadingMode } from "./types";
import { loadBitmapFromDataUrl, loadSampleImage, makeThumbnail, pickChartImage } from "./ui/upload";
import { createWaitIntent, type WaitIntent } from "./ui/resultFocus";
import { createRetryGate, decodeReadSource, runHistoryDecode } from "./ui/readRound";
import { ExplorePanel } from "./ui/ExplorePanel";
import { AskPanel } from "./ui/AskPanel";
import { VerifyPanel } from "./ui/VerifyPanel";
import { SettingsPanel } from "./ui/SettingsPanel";
import { HistoryPanel } from "./ui/HistoryPanel";
import { Tutorial } from "./ui/Tutorial";

const TUTORIAL_KEY = "chartear.tutorial.v1";

const MODES: { id: ReadingMode; label: string; intro: string }[] = [
  { id: "overview", label: "概览", intro: "概览模式。可以再听一遍整张图的摘要。" },
  { id: "explore", label: "探索", intro: "探索模式。在图上滑动，停住听数字，轻点钉住。" },
  { id: "ask", label: "提问", intro: "提问模式。点预设问题，或直接输入、语音提问。" },
  { id: "verify", label: "核验", intro: "核验模式。这里列出不确定之处和核验规则。" },
];

const SAMPLES: { kind: "bar" | "line" | "pie"; label: string }[] = [
  { kind: "bar", label: "柱状图" },
  { kind: "line", label: "折线图" },
  { kind: "pie", label: "饼图" },
];

function tutorialDone(): boolean {
  try {
    return localStorage.getItem(TUTORIAL_KEY) === "done";
  } catch {
    return true;
  }
}

function markTutorialDone(): void {
  try {
    localStorage.setItem(TUTORIAL_KEY, "done");
  } catch {
    // 忽略存储不可用
  }
}

/** 嵌入形态（iframe / <chart-reader>）下把分析结果回传给父页面；独立打开时不发送。 */
function notifyEmbed(message: Record<string, unknown>): void {
  if (window.parent === window) return;
  try {
    window.parent.postMessage(message, "*");
  } catch {
    // 跨域父页面不可达时忽略
  }
}

export function App() {
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [chart, setChart] = useState<ChartState | null>(null);
  const [transcript, setTranscript] = useState("");
  /** 读屏接管模式的播报文字：写在 <main> 顶部常驻的 visually-hidden 状态区里（不依赖隐藏页签内的节点）。 */
  const [liveText, setLiveText] = useState("");
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [pinned, setPinned] = useState<HoverInfo | null>(null);
  const [locate, setLocate] = useState<{
    seriesIndex: number;
    pointIndex: number;
    seq: number;
  } | null>(null);
  const locateSeqRef = useRef(0);
  const [mode, setMode] = useState<ReadingMode>("overview");
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [tier] = useState<"tier0" | "tier1">(() => detectTier());
  const [recent, setRecent] = useState<RecentRecord[]>([]);
  const [showTutorial, setShowTutorial] = useState<boolean>(() => !tutorialDone());
  const [historyNote, setHistoryNote] = useState("");
  const [audio] = useState<AudioEngine>(() => createAudioEngine());
  const [vlmStatus, setVlmStatus] = useState<"idle" | "loading" | "ready" | "unavailable">("idle");
  const [vlmProgress, setVlmProgress] = useState(0);
  const [vlmReason, setVlmReason] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pickerOpenerRef = useRef<HTMLButtonElement | null>(null);
  const overviewTitleRef = useRef<HTMLHeadingElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  /** 可重试来源门：只有本轮成功解码、分析失败的原图才可重试（见 ui/readRound.ts）。 */
  const retryGateRef = useRef(createRetryGate());
  /** 本轮的等待意图：仅手选/重试创建；读图成功后按它决定是否移焦（见 ui/resultFocus.ts）。 */
  const waitIntentRef = useRef<WaitIntent | null>(null);
  const runIdRef = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const vlmBackendRef = useRef<VlmBackend | null>(null);
  const vlmAbortRef = useRef<AbortController | null>(null);
  const vlmAttemptedRef = useRef<Set<string>>(new Set());

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = normalizeSettings({ ...prev, ...patch });
      saveSettings(next);
      return next;
    });
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    audio.duck?.(false);
    audio.silence?.();
  }, [audio]);

  const speak = useCallback(
    (text: string) => {
      setTranscript(text);
      const current = settingsRef.current;
      // 读屏接管模式：只写进 aria-live 状态区，由读屏朗读，不再叠系统 TTS
      if (current.voiceChannel !== "system-tts") {
        setLiveText(text);
        return;
      }
      setLiveText("");
      if (
        typeof speechSynthesis === "undefined" ||
        typeof SpeechSynthesisUtterance === "undefined"
      ) {
        return;
      }
      speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "zh-CN";
      utter.rate = current.speechRate;
      utter.onstart = () => audio.duck?.(true);
      utter.onend = () => audio.duck?.(false);
      utter.onerror = () => audio.duck?.(false);
      speechSynthesis.speak(utter);
    },
    [audio],
  );

  const announce = useCallback((text: string) => {
    setTranscript(text);
    setLiveText(text);
  }, []);

  const refreshRecent = useCallback(async () => {
    setRecent(await listRecent());
  }, []);

  useEffect(() => {
    void refreshRecent();
  }, [refreshRecent]);

  const startVlmLoad = useCallback(async () => {
    if (vlmBackendRef.current || vlmAbortRef.current) return;
    let host = VLM_DEFAULT_REMOTE_HOST;
    try {
      const override = localStorage.getItem("chartear.vlmHost");
      if (override) host = override;
    } catch {
      // 忽略存储不可用
    }
    const envHost = import.meta.env.VITE_VLM_HOST;
    if (envHost) host = envHost;
    const controller = new AbortController();
    vlmAbortRef.current = controller;
    setVlmStatus("loading");
    setVlmProgress(0);
    setVlmReason("");
    const res = await loadWebGpuVlm({
      remoteHost: host,
      signal: controller.signal,
      onProgress: (p) => {
        if (!controller.signal.aborted) setVlmProgress(p.progress);
      },
    });
    if (vlmAbortRef.current === controller) vlmAbortRef.current = null;
    if (controller.signal.aborted) {
      setVlmStatus("idle");
      return;
    }
    if (res.status === "ready") {
      vlmBackendRef.current = res.backend;
      setVlmProgress(1);
      setVlmStatus("ready");
    } else {
      setVlmReason(res.reason);
      setVlmStatus("unavailable");
    }
  }, []);

  // 首次出结果后后台懒加载增强模型（不阻塞 Tier 0 首屏）；仅基础模式或非 Tier 1 设备不加载
  useEffect(() => {
    if (tier !== "tier1" || settings.basicOnly || !chart || vlmStatus !== "idle") return;
    void startVlmLoad();
  }, [chart, tier, settings.basicOnly, vlmStatus, startVlmLoad]);

  // 切到仅基础模式时取消正在进行的下载
  useEffect(() => {
    if (!settings.basicOnly) return;
    const controller = vlmAbortRef.current;
    if (!controller) return;
    vlmAbortRef.current = null;
    controller.abort();
    setVlmStatus("idle");
    setVlmProgress(0);
  }, [settings.basicOnly]);

  // 模型就绪后对当前图做一次 C 路只补缺增强（不覆盖几何/OCR 读数）
  useEffect(() => {
    if (vlmStatus !== "ready" || settings.basicOnly || !chart) return;
    const backend = vlmBackendRef.current;
    if (!backend || vlmAttemptedRef.current.has(chart.ir.id)) return;
    vlmAttemptedRef.current.add(chart.ir.id);
    let cancelled = false;
    const { bitmap, ir } = chart;
    void (async () => {
      const vlm = await describeChart(bitmap, { id: backend.id, backend });
      if (cancelled) return;
      if (!vlm.title && !vlm.axisSemantics && vlm.readings.length === 0) return;
      const enriched = enrichWithVlm(ir, vlm);
      if (!enriched) return;
      setChart((prev) => (prev && prev.ir.id === ir.id ? { ...prev, ir: enriched } : prev));
    })();
    return () => {
      cancelled = true;
    };
  }, [vlmStatus, settings.basicOnly, chart]);

  const cancelWaitIntent = useCallback(() => {
    waitIntentRef.current?.cancel();
    waitIntentRef.current = null;
  }, []);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      vlmAbortRef.current?.abort();
      cancelWaitIntent();
      audio.stop();
      if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    },
    [audio, cancelWaitIntent],
  );

  const runPipeline = useCallback(
    async (source: ImageBitmap | (() => Promise<ImageBitmap>), opener?: HTMLButtonElement) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const runId = runIdRef.current + 1;
      runIdRef.current = runId;
      // 新一轮开始：上一轮可重试的原图与等待意图立即失效，只允许本轮成功解码的原图被重试。
      retryGateRef.current.invalidate();
      cancelWaitIntent();
      // 仅用户发起的读取（手选、重试）创建等待意图；示例、历史、后台更新不创建，不夺焦。
      waitIntentRef.current = opener ? createWaitIntent({ runId, opener }) : null;

      stopSpeaking();
      setStatus("loading");
      setError(null);
      setProgress("");
      setChart(null);
      setPinned(null);
      setLocate(null);
      setHover(null);
      setMode("overview");
      setTranscript("正在看这张图…");
      speak("正在看这张图");

      // 解码放在本轮之内：后一次选图会让本轮立即失效（runId 判断），迟到的解码结果直接丢弃。
      let bitmap: ImageBitmap;
      if (typeof source === "function") {
        const decoded = await decodeReadSource(
          source,
          () => runIdRef.current === runId && !controller.signal.aborted,
        );
        if (!decoded.ok) {
          if (decoded.stale) return;
          // 解码失败：本轮作废等待意图；不留下可重试的原图（retryGate 此前已失效）。
          cancelWaitIntent();
          const message = decoded.message;
          setError(message);
          setStatus("error");
          speak(message);
          return;
        }
        bitmap = decoded.bitmap;
      } else {
        if (runIdRef.current !== runId || controller.signal.aborted) return;
        bitmap = source;
      }
      try {
        const result = await analyzeChart(bitmap, {
          assetBase: `${import.meta.env.BASE_URL}ocr`,
          signal: controller.signal,
          onProgress: (p, s) => {
            if (runIdRef.current === runId) setProgress(`${s} ${Math.round(p * 100)}%`);
          },
        });
        if (runIdRef.current !== runId) return;
        const summary = overview(result.ir);
        setChart({ ...result, bitmap });
        setStatus("ready");
        setMode("overview");
        speak(summary);
        notifyEmbed({
          type: "chartear:result",
          chartType: result.ir.chartType,
          pointCount: result.ir.series.reduce((n, series) => n + series.points.length, 0),
          summary,
          verification: {
            status: result.ir.verification.status,
            overallConfidence: result.ir.verification.overallConfidence,
            conflictCount: result.ir.verification.conflicts.length,
          },
        });
        void (async () => {
          const thumbnail = await makeThumbnail(bitmap);
          const record = makeRecentRecord(result.ir, thumbnail);
          await saveRecent(record);
          if (runIdRef.current === runId) await refreshRecent();
        })();
      } catch (err) {
        if (runIdRef.current !== runId) return;
        if (err instanceof ChartReadError && err.code === "aborted") return;
        if (err instanceof Error && err.name === "AbortError") return;
        const message = err instanceof Error ? err.message : String(err);
        // 只有本轮成功解码、分析失败的原图可以重试；解码失败的图不会被留作重试对象。
        retryGateRef.current.retain(bitmap);
        cancelWaitIntent();
        setError(message);
        setStatus("error");
        speak(message);
        notifyEmbed({ type: "chartear:error", message });
      }
    },
    [cancelWaitIntent, refreshRecent, speak, stopSpeaking],
  );

  // 读图成功后，仅当存在本轮等待意图且用户确实仍在等待时，把焦点送到概览标题并消费一次。
  // 依赖只看 status：后台增强回写 chart（chart 变化但 status 不变）不会再次触发；意图消费后即失效。
  // 用户主动离开/切页/取消/失败/新一轮都会让意图失效（见 runPipeline、cancelAnalysis 与 ui/resultFocus.ts）。
  useLayoutEffect(() => {
    if (status !== "ready") return;
    const intent = waitIntentRef.current;
    waitIntentRef.current = null;
    if (!intent) return;
    if (intent.runId !== runIdRef.current) {
      intent.cancel();
      return;
    }
    intent.consume(overviewTitleRef.current);
  }, [status]);

  const cancelAnalysis = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    runIdRef.current += 1;
    cancelWaitIntent();
    stopSpeaking();
    setStatus("idle");
    setProgress("");
    setError(null);
    setTranscript("已取消");
    setLiveText("已取消");
  }, [cancelWaitIntent, stopSpeaking]);

  const dismissTutorial = useCallback(() => {
    markTutorialDone();
    setShowTutorial(false);
  }, []);

  const onPickSample = useCallback(
    (kind: "bar" | "line" | "pie") =>
      runPipeline(() => loadSampleImage(`${import.meta.env.BASE_URL}samples/${kind}.svg`)),
    [runPipeline],
  );

  const onTrySample = useCallback(() => {
    dismissTutorial();
    void onPickSample("bar");
  }, [dismissTutorial, onPickSample]);

  const openPicker = useCallback((ev: MouseEvent) => {
    pickerOpenerRef.current = ev.currentTarget as HTMLButtonElement;
    fileInputRef.current?.click();
  }, []);

  const onFileChange = useCallback(
    (ev: Event) => {
      const input = ev.currentTarget as HTMLInputElement;
      const file = input.files?.[0];
      // 手选是用户发起的等待：把上传按钮作为发起控件，成功后按等待意图决定是否移焦。
      const opener = pickerOpenerRef.current;
      pickerOpenerRef.current = null;
      input.value = "";
      if (file) void runPipeline(() => pickChartImage(file), opener ?? undefined);
    },
    [runPipeline],
  );

  const onRetry = useCallback(
    (ev: MouseEvent) => {
      const bitmap = retryGateRef.current.source();
      if (bitmap) void runPipeline(bitmap, ev.currentTarget as HTMLButtonElement);
    },
    [runPipeline],
  );

  const switchMode = useCallback(
    (next: ReadingMode) => {
      setMode(next);
      const info = MODES.find((m) => m.id === next);
      if (info) speak(info.intro);
    },
    [speak],
  );

  const handleLocatePoint = useCallback((target: SeriesPointTarget) => {
    locateSeqRef.current += 1;
    const info: HoverInfo = { seriesIndex: target.seriesIndex, pointIndex: target.pointIndex };
    setPinned(info);
    setHover(info);
    setMode("explore");
    setLocate({ ...info, seq: locateSeqRef.current });
  }, []);

  const cycleMode = useCallback(
    (delta: number) => {
      const index = MODES.findIndex((m) => m.id === mode);
      const next = MODES[(index + delta + MODES.length) % MODES.length]!;
      switchMode(next.id);
    },
    [mode, switchMode],
  );

  const onModeTabKeyDown = useCallback(
    (ev: KeyboardEvent, index: number) => {
      let nextIndex = -1;
      if (ev.key === "ArrowRight") nextIndex = (index + 1) % MODES.length;
      else if (ev.key === "ArrowLeft") nextIndex = (index - 1 + MODES.length) % MODES.length;
      else if (ev.key === "Home") nextIndex = 0;
      else if (ev.key === "End") nextIndex = MODES.length - 1;
      if (nextIndex < 0) return;
      ev.preventDefault();
      const next = MODES[nextIndex]!;
      switchMode(next.id);
      document.getElementById(`mode-${next.id}`)?.focus();
    },
    [switchMode],
  );

  const openRecent = useCallback(
    async (record: RecentRecord) => {
      abortRef.current?.abort();
      const runId = runIdRef.current + 1;
      runIdRef.current = runId;
      // 历史入口：解码前即作废本轮等待意图，历史不夺焦；同时作废旧轮可重试来源。
      cancelWaitIntent();
      stopSpeaking();
      setError(null);
      const outcome = await runHistoryDecode(
        {
          invalidate: () => retryGateRef.current.invalidate(),
          isCurrent: () => runIdRef.current === runId,
        },
        () => loadBitmapFromDataUrl(record.thumbnail),
      );
      if (!outcome.ok) {
        if (outcome.reason === "failed") {
          setError("这条历史记录的缩略图读不出来，请重新上传原图。");
          setStatus("error");
        }
        return;
      }
      setChart({
        ir: record.ir,
        bitmap: outcome.bitmap,
        timings: { geoMs: 0, ocrMs: 0, fuseMs: 0, totalMs: 0 },
        fromHistory: true,
      });
      setStatus("ready");
      setMode("overview");
      setPinned(null);
      setLocate(null);
      setHover(null);
      speak(overview(record.ir));
    },
    [cancelWaitIntent, speak, stopSpeaking],
  );

  const handleExportJson = useCallback(() => {
    if (!chart) return;
    downloadText("chartear-chart.json", exportJson(chart.ir), "application/json");
  }, [chart]);

  const handleExportHtml = useCallback(() => {
    if (!chart) return;
    downloadText(
      "chartear-report.html",
      exportHtml(chart.ir, { version: __APP_VERSION__, generatedAt: new Date() }),
      "text/html;charset=utf-8",
    );
  }, [chart]);

  const handleReplayOverview = useCallback(() => {
    if (chart) speak(overview(chart.ir));
  }, [chart, speak]);

  const handleClearHistory = useCallback(() => {
    void (async () => {
      const count = recent.length;
      await clearRecent();
      await refreshRecent();
      setHistoryNote(count > 0 ? `已清空 ${count} 条历史记录。` : "历史记录本来就是空的。");
      speak("历史记录已清空");
    })();
  }, [recent.length, refreshRecent, speak]);

  const handleReplayTutorial = useCallback(() => {
    setShowTutorial(true);
    document.getElementById("tutorial")?.scrollIntoView({ block: "nearest" });
    speak("已打开 30 秒教程。");
  }, [speak]);

  const onTouchStart = useCallback((ev: Event) => {
    const e = ev as unknown as TouchEvent;
    if (e.touches.length === 2) {
      const a = e.touches[0]!;
      const b = e.touches[1]!;
      touchRef.current = { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
    } else {
      touchRef.current = null;
    }
  }, []);

  const onTouchEnd = useCallback(
    (ev: Event) => {
      const e = ev as unknown as TouchEvent;
      const start = touchRef.current;
      if (!start) return;
      if (e.touches.length > 0) return;
      touchRef.current = null;
      const touch = e.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) >= 60 && Math.abs(dx) > Math.abs(dy)) {
        cycleMode(dx < 0 ? 1 : -1);
      } else if (dy >= 60 && Math.abs(dy) > Math.abs(dx)) {
        document.getElementById("recent-panel")?.scrollIntoView({ block: "start" });
        announce("已跳到最近记录。");
      }
    },
    [announce, cycleMode],
  );

  const effectiveTier =
    settings.basicOnly || tier !== "tier1" || vlmStatus !== "ready" ? "tier0" : "tier1";
  const vlmNote = settings.basicOnly
    ? undefined
    : vlmStatus === "loading"
      ? `增强模型下载中 ${Math.round(vlmProgress * 100)}%（不影响基础功能）`
      : vlmStatus === "ready"
        ? "增强模型已就绪（只补缺，不覆盖基础读数）"
        : vlmStatus === "unavailable" && vlmReason
          ? `增强模型不可用：${vlmReason}，保持基础模式`
          : undefined;
  const report = chart?.ir.verification;

  return (
    <main
      class="app"
      aria-labelledby="app-title"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* 读屏状态区常驻 DOM（不藏在 hidden 页签里），VoiceOver / TalkBack 在任意模式都能读到 */}
      <p class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {liveText}
      </p>
      <header class="hero">
        <h1 id="app-title">
          听图 <span lang="en">ChartEar</span>
        </h1>
        <p class="tagline">图表的屏幕阅读器：可听、可摸、可问、可核验。</p>
        <p class="privacy">所有识别都在你的浏览器里完成；图片不上传、不保存、不用于训练。</p>
      </header>

      {showTutorial && <Tutorial onDismiss={dismissTutorial} onTrySample={onTrySample} />}

      <section class="actions" aria-labelledby="actions-title">
        <h2 id="actions-title">{chart ? "换一张图" : "开始"}</h2>
        <div class="action-grid">
          <button
            type="button"
            class="action primary"
            disabled={status === "loading"}
            onClick={openPicker}
          >
            拍照 / 上传图表
          </button>
          <div class="sample-row" role="group" aria-label="示例图">
            {SAMPLES.map((s) => (
              <button
                key={s.kind}
                type="button"
                class="action"
                disabled={status === "loading"}
                onClick={() => void onPickSample(s.kind)}
              >
                示例{s.label}
              </button>
            ))}
          </div>
        </div>
        <input
          ref={fileInputRef}
          class="visually-hidden"
          type="file"
          accept="image/*"
          capture="environment"
          aria-label="选择图表图片"
          onChange={onFileChange}
        />
        <p class="note">
          支持柱状图、折线图、饼图：几何 + 文字识别 + 融合核验 + 语音播报 + 触摸/键盘探索 +
          规则问答，全部在浏览器内完成。
        </p>
      </section>

      {status === "loading" && (
        <div class="loading" role="status" aria-live="polite">
          <span>正在看这张图… {progress}</span>
          <button type="button" class="action small" onClick={cancelAnalysis}>
            取消
          </button>
        </div>
      )}

      {status === "error" && error && (
        <div class="error-box" role="alert">
          <p class="error-message">{error}</p>
          <div class="toolbar">
            {retryGateRef.current.source() && (
              <button type="button" class="action small" onClick={onRetry}>
                重试
              </button>
            )}
            <button type="button" class="action small" onClick={openPicker}>
              换一张
            </button>
            <button type="button" class="action small" onClick={() => void onPickSample("bar")}>
              听示例（柱状图）
            </button>
          </div>
        </div>
      )}

      {chart && report && (
        <div class="result-shell">
          <nav class="mode-bar" role="tablist" aria-label="阅读模式">
            {MODES.map((m, index) => (
              <button
                key={m.id}
                id={`mode-${m.id}`}
                type="button"
                role="tab"
                class={`mode-tab ${mode === m.id ? "active" : ""}`}
                aria-selected={mode === m.id}
                aria-controls={`${m.id}-panel`}
                tabIndex={mode === m.id ? 0 : -1}
                onClick={() => switchMode(m.id)}
                onKeyDown={(ev) => onModeTabKeyDown(ev as unknown as KeyboardEvent, index)}
              >
                {m.label}
              </button>
            ))}
          </nav>

          <div hidden={mode !== "overview"}>
            <section
              id="overview-panel"
              class="panel"
              role="tabpanel"
              aria-labelledby="mode-overview"
            >
              <h2 id="overview-title" ref={overviewTitleRef} tabIndex={-1}>
                图表概览
              </h2>
              <p class="summary">{overview(chart.ir)}</p>
              <p class="meta-line">
                {chart.ir.title?.text ? `标题：${chart.ir.title.text} · ` : ""}
                整体置信度 {Math.round(report.overallConfidence * 100)}%
                {report.conflicts.length > 0
                  ? ` · ${report.conflicts.length} 处不确定`
                  : " · 未发现冲突"}
              </p>
              <div class="toolbar">
                <button type="button" class="action primary small" onClick={handleReplayOverview}>
                  重听概览
                </button>
                <button type="button" class="action small" onClick={() => switchMode("explore")}>
                  开始探索
                </button>
                <button type="button" class="action small" onClick={() => switchMode("ask")}>
                  去提问
                </button>
                <button type="button" class="action small" onClick={() => switchMode("verify")}>
                  听核验
                </button>
              </div>
              <div class="toolbar">
                <button type="button" class="action small" onClick={handleExportJson}>
                  导出 JSON
                </button>
                <button type="button" class="action small" onClick={handleExportHtml}>
                  导出 HTML 报告
                </button>
              </div>
            </section>
          </div>

          <div hidden={mode !== "explore"}>
            <ExplorePanel
              chart={chart}
              settings={settings}
              audio={audio}
              transcript={transcript}
              hover={hover}
              pinned={pinned}
              locate={locate}
              onSpeak={speak}
              onStopSpeaking={stopSpeaking}
              onReplayOverview={handleReplayOverview}
              onExportJson={handleExportJson}
              onExportHtml={handleExportHtml}
              onHoverChange={setHover}
              onPinChange={setPinned}
              onBoundaryText={() => announce("到边了")}
            />
          </div>

          <div hidden={mode !== "ask"}>
            <AskPanel
              key={`${chart.ir.id}-ask`}
              ir={chart.ir}
              pinnedIndex={pinned?.pointIndex ?? null}
              pinnedSeriesIndex={pinned?.seriesIndex ?? 0}
              onSpeak={speak}
            />
          </div>

          <div hidden={mode !== "verify"}>
            <VerifyPanel
              ir={chart.ir}
              onSpeak={speak}
              onLocatePoint={handleLocatePoint}
              onExportJson={handleExportJson}
              onExportHtml={handleExportHtml}
            />
          </div>
        </div>
      )}

      <HistoryPanel records={recent} onOpen={(record) => void openRecent(record)} />

      {historyNote && (
        <p class="note" role="status" aria-live="polite">
          {historyNote}
        </p>
      )}

      <SettingsPanel
        settings={settings}
        tier={tier}
        effectiveTier={effectiveTier}
        vlmNote={vlmNote}
        historyCount={recent.length}
        onChange={updateSettings}
        onClearHistory={handleClearHistory}
        onReplayTutorial={handleReplayTutorial}
      />

      <footer class="meta">
        <span>v{__APP_VERSION__}</span>
        <span>Chart-IR v{CHART_IR_VERSION}</span>
        <span>MIT</span>
      </footer>
    </main>
  );
}
