import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ChartIR } from "@chartear/ir";
import { answer as answerIr, presetQuestions } from "@chartear/narrate";
import { seriesLabel } from "../explore/series";
import {
  VOICE_LANG,
  VoiceInputController,
  initialVoiceSnapshot,
  isSpeechRecognitionSupported,
  type VoiceSnapshot,
} from "../qa/voice";

interface AskPanelProps {
  ir: ChartIR;
  pinnedIndex: number | null;
  /** 钉住点所属系列（默认第 0 个）。 */
  pinnedSeriesIndex?: number;
  onSpeak: (text: string) => void;
}

export function AskPanel({ ir, pinnedIndex, pinnedSeriesIndex = 0, onSpeak }: AskPanelProps) {
  const presets = useMemo(() => presetQuestions(ir), [ir]);
  const voiceSupported = useMemo(() => isSpeechRecognitionSupported(), []);
  const [question, setQuestion] = useState("");
  const [qaAnswer, setQaAnswer] = useState("");
  const [voice, setVoice] = useState<VoiceSnapshot>(() =>
    initialVoiceSnapshot(voiceSupported, VOICE_LANG),
  );
  const askRef = useRef<(raw: string) => void>(() => {});
  const voiceRef = useRef<VoiceInputController | null>(null);

  // 语音输入只在用户点击按钮后才创建/启动识别器，构造控制器本身不会申请麦克风。
  if (!voiceRef.current) {
    voiceRef.current = new VoiceInputController({
      lang: VOICE_LANG,
      onChange: (snapshot) => setVoice(snapshot),
      onResult: (text) => askRef.current(text),
    });
  }

  useEffect(
    () => () => {
      voiceRef.current?.dispose();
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
  askRef.current = ask;

  const toggleVoice = () => {
    voiceRef.current?.toggle();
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
        <button
          type="button"
          class="action small voice-btn"
          aria-pressed={voice.listening}
          aria-describedby="voice-privacy-note"
          onClick={toggleVoice}
        >
          {voice.listening ? "停止听写" : "语音提问"}
        </button>
      </form>
      <p class="note voice-privacy" id="voice-privacy-note">
        语音听写只在点「语音提问」后才启动；部分浏览器会把语音交给厂商识别服务；不点语音按钮就不会使用麦克风。识别语言：中文（
        <span lang="en">zh-CN</span>）。
      </p>
      {!voiceSupported && <p class="note">这个浏览器不支持语音输入，请直接打字或使用系统听写。</p>}
      {/* 常驻状态区：聆听中/成功/取消/错误提示都写入这里，读屏可感知，不藏在隐藏页签里 */}
      <p
        class={voice.error ? "note warn voice-status" : "note voice-status"}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {voice.status}
      </p>
      {/* 读屏播报走 app.tsx 顶部常驻 aria-live 状态区（onSpeak 已传入），这里只显示不重复朗读 */}
      {qaAnswer && <p class="answer">{qaAnswer}</p>}
    </section>
  );
}
