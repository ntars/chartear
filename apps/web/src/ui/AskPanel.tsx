import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ChartIR } from "@chartear/ir";
import { answer as answerIr, presetQuestions } from "@chartear/narrate";
import { seriesLabel } from "../explore/series";

interface AskPanelProps {
  ir: ChartIR;
  pinnedIndex: number | null;
  /** 钉住点所属系列（默认第 0 个）。 */
  pinnedSeriesIndex?: number;
  onSpeak: (text: string) => void;
}

interface SpeechRecognitionResultLike {
  0?: { transcript?: string };
}
interface SpeechRecognitionEventLike {
  results?: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function speechCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function AskPanel({ ir, pinnedIndex, pinnedSeriesIndex = 0, onSpeak }: AskPanelProps) {
  const presets = useMemo(() => presetQuestions(ir), [ir]);
  const [question, setQuestion] = useState("");
  const [qaAnswer, setQaAnswer] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceAvailable = useMemo(() => speechCtor() !== null, []);

  useEffect(
    () => () => {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
    },
    [],
  );

  const ask = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    setQuestion(text);
    const result = answerIr(ir, text);
    setQaAnswer(result.text);
    onSpeak(result.text);
  };

  const toggleVoice = () => {
    const Ctor = speechCtor();
    if (!Ctor) return;
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    setVoiceError("");
    try {
      const rec = new Ctor();
      rec.lang = "zh-CN";
      rec.interimResults = false;
      rec.continuous = false;
      rec.onresult = (ev) => {
        const text = ev.results?.[0]?.[0]?.transcript ?? "";
        if (text.trim()) ask(text);
        else setVoiceError("没听清，请再说一次或直接输入。");
      };
      rec.onerror = () =>
        setVoiceError("语音听写不可用（可能无网络或未授权麦克风），可以直接输入。");
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setVoiceError("语音听写启动失败，可以直接输入。");
    }
  };

  const pinnedSeries = Math.max(0, Math.min(ir.series.length - 1, pinnedSeriesIndex));
  const pinned = pinnedIndex !== null ? ir.series[pinnedSeries]?.points[pinnedIndex] : undefined;
  const multi = ir.series.length > 1;

  return (
    <section id="ask-panel" class="panel" role="tabpanel" aria-labelledby="mode-ask">
      <h2 id="qa-title">问这张图</h2>
      <p class="hint">
        点预设问句，或直接打字问。规则问答按图中读数计算，答不了会直说。
        {multi
          ? ` 图里有 ${ir.series.length} 条线，可以点名第几条线（如“第 2 条线最高是哪年”），或直接问“各条线最高是哪里”。`
          : ""}
        {pinned
          ? ` 已钉住${multi ? `${seriesLabel(ir, pinnedSeries)}的` : ""}第 ${pinnedIndex! + 1} 个读数${pinned.label ? `（${pinned.label}）` : ""}，问“这个是多少”即可读它。`
          : ""}
      </p>
      <div class="presets">
        {presets.map((q) => (
          <button key={q} type="button" class="chip" onClick={() => ask(q)}>
            {q}
          </button>
        ))}
      </div>
      <form
        class="qa-form"
        onSubmit={(ev) => {
          ev.preventDefault();
          const q = question.trim();
          if (q === "这个是多少" && pinnedIndex !== null) {
            const seriesWord = ir.chartType === "line" ? "条线" : "组";
            ask(
              multi
                ? `第 ${pinnedSeries + 1} ${seriesWord}第 ${pinnedIndex + 1} 个`
                : `第 ${pinnedIndex + 1} 个`,
            );
            return;
          }
          ask(question);
        }}
      >
        <input
          type="text"
          class="text-input"
          value={question}
          placeholder={
            multi
              ? "例如：第 2 条线最高是哪年 / 2021 到 2023 涨了多少"
              : "例如：最高是哪年 / 2021 到 2023 涨了多少"
          }
          aria-label="输入你的问题"
          onInput={(ev) => setQuestion((ev.currentTarget as HTMLInputElement).value)}
        />
        <button type="submit" class="action small">
          提问
        </button>
        {voiceAvailable && (
          <button type="button" class="action small" aria-pressed={listening} onClick={toggleVoice}>
            {listening ? "停止听写" : "语音提问"}
          </button>
        )}
      </form>
      {voiceError && (
        <p class="note warn" role="alert">
          {voiceError}
        </p>
      )}
      {/* 读屏播报走 app.tsx 顶部常驻 aria-live 状态区（onSpeak 已传入），这里只显示不重复朗读 */}
      {qaAnswer && <p class="answer">{qaAnswer}</p>}
      {!voiceAvailable && (
        <p class="note">此浏览器不支持系统语音听写，可用系统输入法的语音输入或直接打字。</p>
      )}
    </section>
  );
}
