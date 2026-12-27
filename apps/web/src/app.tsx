import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { CHART_IR_VERSION, type ChartIR } from "@chartear/ir";
import { detectTier } from "@chartear/extract-vlm";
import { answer, overview, point } from "@chartear/narrate";
import {
  createAudioEngine,
  createExplorer,
  type AudioEngine,
  type Explorer,
} from "@chartear/media";
import { downloadText, exportHtml, exportJson } from "./export";
import { analyzeChart, type AnalyzeTimings } from "./pipeline";
import { loadSettings, normalizeSettings, saveSettings, type Settings } from "./settings";
import { loadSampleImage, pickChartImage } from "./ui/upload";

interface ChartState {
  ir: ChartIR;
  bitmap: ImageBitmap;
  timings: AnalyzeTimings;
  ocrError?: string;
}

const SOURCE_LABEL: Record<string, string> = {
  fused: "几何+文字一致",
  geometry: "几何测量",
  ocr: "图上标注",
  vlm: "模型估计",
};

const FLAG_LABEL: Record<string, string> = {
  no_calibration: "刻度缺失",
  label_mismatch: "标注冲突",
  label_soft: "标注轻微不一致",
};

const PRESET_QUESTIONS = [
  "最高是哪年",
  "最低是哪年",
  "一共几根",
  "总和是多少",
  "整体趋势",
  "哪些不确定",
];

export function App() {
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [chart, setChart] = useState<ChartState | null>(null);
  const [transcript, setTranscript] = useState("");
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);
  const [question, setQuestion] = useState("");
  const [qaAnswer, setQaAnswer] = useState("");
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [tier] = useState<"tier0" | "tier1">(() => detectTier());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const explorerRef = useRef<Explorer | null>(null);
  const audioRef = useRef<AudioEngine | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = normalizeSettings({ ...prev, ...patch });
      saveSettings(next);
      return next;
    });
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    audioRef.current?.silence?.();
  }, []);

  const speak = useCallback((text: string) => {
    setTranscript(text);
    if (typeof speechSynthesis === "undefined") return;
    speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "zh-CN";
    utter.rate = settingsRef.current.speechRate;
    speechSynthesis.speak(utter);
  }, []);

  const runPipeline = useCallback(
    async (bitmap: ImageBitmap) => {
      stopSpeaking();
      setStatus("loading");
      setError(null);
      setProgress("");
      setChart(null);
      setPinnedIndex(null);
      setHoverIndex(null);
      setQaAnswer("");
      setTranscript("正在看这张图…");
      try {
        const result = await analyzeChart(bitmap, {
          assetBase: `${import.meta.env.BASE_URL}ocr`,
          onProgress: (p, s) => setProgress(`${s} ${Math.round(p * 100)}%`),
        });
        setChart({ ...result, bitmap });
        setStatus("ready");
        speak(overview(result.ir));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        setStatus("error");
        setTranscript("");
      }
    },
    [speak, stopSpeaking],
  );

  const onPickSample = useCallback(async () => {
    try {
      const bitmap = await loadSampleImage(`${import.meta.env.BASE_URL}samples/bar.svg`);
      await runPipeline(bitmap);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus("error");
    }
  }, [runPipeline]);

  const onFileChange = useCallback(
    async (ev: Event) => {
      const input = ev.currentTarget as HTMLInputElement;
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      try {
        const bitmap = await pickChartImage(file);
        await runPipeline(bitmap);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setStatus("error");
      }
    },
    [runPipeline],
  );

  // 画图 + 挂载探索器
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!chart || !canvas) return;
    canvas.width = chart.bitmap.width;
    canvas.height = chart.bitmap.height;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(chart.bitmap, 0, 0);
    }
    if (!audioRef.current) audioRef.current = createAudioEngine();
    const explorer = createExplorer(canvas, chart.ir, {
      audio: audioRef.current,
      dwellMs: settings.dwellMs,
      callbacks: {
        onSpeak: (text) => speak(text),
        onHover: (info) => setHoverIndex(info.pointIndex),
        onPin: (info) => setPinnedIndex(info ? info.pointIndex : null),
        onBoundary: () => setTranscript("到边了"),
      },
      describePoint: (seriesIndex, pointIndex) => point(chart.ir, seriesIndex, pointIndex),
    });
    explorerRef.current = explorer;
    return () => {
      explorer.destroy();
      explorerRef.current = null;
    };
  }, [chart, speak, settings.dwellMs]);

  useEffect(() => {
    return () => {
      audioRef.current?.stop();
      audioRef.current = null;
      if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    };
  }, []);

  const ask = useCallback(
    (q: string) => {
      if (!chart) return;
      const text = q.trim();
      if (!text) return;
      const result = answer(chart.ir, text);
      setQuestion(text);
      setQaAnswer(result.text);
      speak(result.text);
    },
    [chart, speak],
  );

  const handleExportJson = useCallback(() => {
    if (!chart) return;
    downloadText("chartear-chart.json", exportJson(chart.ir), "application/json");
  }, [chart]);

  const handleExportHtml = useCallback(() => {
    if (!chart) return;
    downloadText("chartear-report.html", exportHtml(chart.ir), "text/html;charset=utf-8");
  }, [chart]);

  const report = chart?.ir.verification;
  const points = chart?.ir.series[0]?.points ?? [];
  const effectiveTier = settings.basicOnly ? "tier0" : tier;

  return (
    <main class="app" aria-labelledby="app-title">
      <header class="hero">
        <h1 id="app-title">
          听图 <span lang="en">ChartEar</span>
        </h1>
        <p class="tagline">图表的屏幕阅读器：可听、可摸、可问、可核验。</p>
        <p class="privacy">所有识别都在你的浏览器里完成；图片不上传、不保存、不用于训练。</p>
      </header>

      <section class="actions" aria-labelledby="actions-title">
        <h2 id="actions-title">{chart ? "换一张图" : "开始"}</h2>
        <div class="action-grid">
          <button
            type="button"
            class="action primary"
            disabled={status === "loading"}
            onClick={() => fileInputRef.current?.click()}
          >
            拍照 / 上传图表
          </button>
          <button
            type="button"
            class="action"
            disabled={status === "loading"}
            onClick={() => void onPickSample()}
          >
            听示例图（柱状图）
          </button>
        </div>
        <input
          ref={fileInputRef}
          class="visually-hidden"
          type="file"
          accept="image/*"
          capture="environment"
          aria-label="选择图表图片"
          onChange={(ev) => void onFileChange(ev)}
        />
        <p class="note">
          当前演示版：柱状图 Tier 0 全链路（几何 + OCR + 融合 + 核验 + 播报 + 探索 +
          规则问答）。折线图、饼图在 W2 计划中。
        </p>
      </section>

      {status === "loading" && (
        <p class="loading" role="status" aria-live="polite">
          正在看这张图… {progress}
        </p>
      )}
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}

      {chart && report && (
        <>
          <section class="panel result" aria-labelledby="result-title">
            <h2 id="result-title">识别结果</h2>
            <p class="hint" id="explore-hint">
              在图上滑动手指或鼠标：音高随数值变化，声像随左右位置变化；停住 {settings.dwellMs}{" "}
              毫秒读出该点；轻点钉住。键盘可用方向键选点、空格朗读。
            </p>
            <div class="canvas-wrap">
              <canvas
                ref={canvasRef}
                class="chart-canvas"
                tabIndex={0}
                role="application"
                aria-label="图表探索区域：用方向键在点之间移动，空格朗读当前点"
                aria-describedby="explore-hint"
              />
            </div>
            <div class="toolbar">
              <button type="button" class="action small" onClick={() => speak(overview(chart.ir))}>
                重听概览
              </button>
              <button type="button" class="action small" onClick={stopSpeaking}>
                停止朗读
              </button>
              <button type="button" class="action small" onClick={handleExportJson}>
                导出 JSON
              </button>
              <button type="button" class="action small" onClick={handleExportHtml}>
                导出 HTML 报告
              </button>
            </div>
            <p class="transcript" role="status" aria-live="polite">
              {transcript || "（还没有播报）"}
            </p>
            <p class="meta-line">
              总耗时 {chart.timings.totalMs} ms（几何 {chart.timings.geoMs} ms · OCR{" "}
              {chart.timings.ocrMs} ms · 融合核验 {chart.timings.fuseMs} ms） · 当前：
              {pinnedIndex !== null
                ? `已钉住第 ${pinnedIndex + 1} 根`
                : hoverIndex !== null
                  ? `第 ${hoverIndex + 1} 根`
                  : "无"}
              {pinnedIndex !== null ? "（再点一次取消钉住）" : ""}
            </p>
            {chart.ocrError && (
              <p class="note warn">
                文字识别未完成：{chart.ocrError}（已降级为仅几何，数值可能缺失）
              </p>
            )}
          </section>

          <section class="panel" aria-labelledby="verify-title">
            <h2 id="verify-title">
              自我核验
              <span class={`badge ${report.status}`}>
                {report.status === "pass"
                  ? "通过"
                  : report.status === "warn"
                    ? "有不确定"
                    : "有冲突"}
              </span>
            </h2>
            <p class="confidence">
              整体置信度 <strong>{Math.round(report.overallConfidence * 100)}%</strong>
              <span class="muted">
                {report.overallConfidence >= 0.85
                  ? "（很有把握）"
                  : report.overallConfidence >= 0.6
                    ? "（大致可靠）"
                    : report.overallConfidence >= 0.45
                      ? "（把握不大）"
                      : "（只作参考，建议换图）"}
              </span>
            </p>
            {report.conflicts.length > 0 && (
              <ul class="conflict-list">
                {report.conflicts.map((c, i) => (
                  <li key={i}>
                    <strong>{c.messageToUser}</strong>
                    <span class="muted"> 处理：{c.resolution}</span>
                  </li>
                ))}
              </ul>
            )}
            <details class="checks">
              <summary>核验规则明细（{report.checks.length} 条）</summary>
              <ul>
                {report.checks.map((c) => (
                  <li key={c.id}>
                    <span class={`dot ${c.passed ? "ok" : "warn"}`} aria-hidden="true" />
                    {c.passed ? "通过" : "注意"} · {c.name}：{c.detail}
                  </li>
                ))}
              </ul>
            </details>
          </section>

          <section class="panel" aria-labelledby="qa-title">
            <h2 id="qa-title">问这张图</h2>
            <div class="presets">
              {PRESET_QUESTIONS.map((q) => (
                <button key={q} type="button" class="chip" onClick={() => ask(q)}>
                  {q}
                </button>
              ))}
            </div>
            <form
              class="qa-form"
              onSubmit={(ev) => {
                ev.preventDefault();
                ask(question);
              }}
            >
              <input
                type="text"
                class="text-input"
                value={question}
                placeholder="例如：2022 年多少 / 2021 到 2023 涨了多少"
                aria-label="输入你的问题"
                onInput={(ev) => setQuestion((ev.currentTarget as HTMLInputElement).value)}
              />
              <button type="submit" class="action small">
                提问
              </button>
            </form>
            {qaAnswer && (
              <p class="answer" role="status" aria-live="polite">
                {qaAnswer}
              </p>
            )}
          </section>

          <section class="panel" aria-labelledby="data-title">
            <h2 id="data-title">逐点数据</h2>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>标签</th>
                    <th>数值</th>
                    <th>置信度</th>
                    <th>来源</th>
                    <th>标记</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((p) => (
                    <tr key={p.index} class={p.index === hoverIndex ? "hover" : ""}>
                      <td>{p.index + 1}</td>
                      <td>{p.label ?? "—"}</td>
                      <td>{p.value === null ? "—" : p.value}</td>
                      <td>{Math.round(p.confidence * 100)}%</td>
                      <td>{SOURCE_LABEL[p.source] ?? p.source}</td>
                      <td>{p.flags?.map((f) => FLAG_LABEL[f] ?? f).join("、") ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <section class="panel settings" aria-labelledby="settings-title">
        <h2 id="settings-title">设置</h2>
        <p class="note">设置只保存在本机浏览器，刷新后仍然生效。</p>
        <div class="setting-row">
          <label htmlFor="setting-rate">朗读语速：{settings.speechRate.toFixed(2)} 倍</label>
          <input
            id="setting-rate"
            type="range"
            min="0.8"
            max="2"
            step="0.05"
            value={settings.speechRate}
            onInput={(ev) =>
              updateSettings({ speechRate: Number((ev.currentTarget as HTMLInputElement).value) })
            }
          />
        </div>
        <div class="setting-row">
          <label htmlFor="setting-dwell">停住朗读延迟：{settings.dwellMs} 毫秒</label>
          <input
            id="setting-dwell"
            type="range"
            min="300"
            max="800"
            step="50"
            value={settings.dwellMs}
            onInput={(ev) =>
              updateSettings({ dwellMs: Number((ev.currentTarget as HTMLInputElement).value) })
            }
          />
        </div>
        <label class="setting-check">
          <input
            type="checkbox"
            checked={settings.basicOnly}
            onChange={(ev) =>
              updateSettings({ basicOnly: (ev.currentTarget as HTMLInputElement).checked })
            }
          />
          仅基础模式（不加载增强模型，始终走 Tier 0）
        </label>
        <p class="note">
          当前档位：
          {effectiveTier === "tier1"
            ? "Tier 1 可探测（增强模型尚未接入，仍按 Tier 0 工作）"
            : "Tier 0（基础）"}
          。
        </p>
      </section>

      <footer class="meta">
        <span>v{__APP_VERSION__}</span>
        <span>Chart-IR v{CHART_IR_VERSION}</span>
        <span>MIT</span>
      </footer>
    </main>
  );
}
