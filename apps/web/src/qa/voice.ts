/**
 * 语音输入封装（手册 §9.3 / §10.5「语音输入正式化」）。
 *
 * 设计要点：
 * - 只在用户主动点击后才 `new` / `start()` 识别器，构造与能力检测都不会申请麦克风；
 * - 能力检测兼容 `SpeechRecognition` 与 `webkitSpeechRecognition`，缺失时不抛异常；
 * - 把浏览器识别错误码映射成用户听得懂的中文提示，并保证出错/超时/取消后可以重试；
 * - 识别语言默认 `zh-CN`（可通过 `lang` 配置），超时自动结束，结果经 `onResult` 交给调用方。
 */

export interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

export interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
  isFinal?: boolean;
}

export interface SpeechRecognitionEventLike {
  results?: ArrayLike<SpeechRecognitionResultLike>;
  resultIndex?: number;
}

export interface SpeechRecognitionErrorEventLike {
  error?: string;
  message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives?: number;
  start(): void;
  stop(): void;
  abort?: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev?: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export interface SpeechRecognitionWindowLike {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

export const VOICE_LANG = "zh-CN";
export const VOICE_TIMEOUT_MS = 15_000;

export type VoiceErrorCode =
  | "not-allowed"
  | "service-not-allowed"
  | "no-speech"
  | "audio-capture"
  | "network"
  | "aborted"
  | "language-not-supported"
  | "unsupported"
  | "timeout"
  | "empty-result"
  | "start-failed"
  | "unknown";

export interface VoiceErrorInfo {
  code: VoiceErrorCode;
  message: string;
  recoverable: boolean;
}

const VOICE_ERROR_MESSAGES: Record<VoiceErrorCode, string> = {
  "not-allowed": "没有麦克风权限，无法使用语音输入；请在浏览器里允许麦克风，或直接打字。",
  "service-not-allowed":
    "浏览器或系统不允许使用语音识别服务；请直接打字，或改用系统输入法的语音输入。",
  "no-speech": "没有听到声音，请再试一次，或直接打字。",
  "audio-capture": "没有检测到可用的麦克风，请检查麦克风，或直接打字。",
  network: "语音识别服务需要联网，当前网络不可用；可以重试，或直接打字。",
  aborted: "语音输入被中断或取消，可以再试一次，或直接打字。",
  "language-not-supported": "当前浏览器不支持中文语音识别，请直接打字或使用系统听写。",
  unsupported: "这个浏览器不支持语音输入，请直接打字或使用系统听写。",
  timeout: "听写超时，已自动停止；可以再试一次，或直接打字。",
  "empty-result": "没听清，请再说一次或直接输入。",
  "start-failed": "语音听写启动失败，可以直接输入。",
  unknown: "语音听写不可用，可以直接输入或重试。",
};

/** 把浏览器 `SpeechRecognition` 的错误码映射成中文提示。未知错误码按 unknown 处理。 */
export function mapVoiceError(raw?: string | null): VoiceErrorInfo {
  const key = (raw ?? "").trim();
  if (key && Object.prototype.hasOwnProperty.call(VOICE_ERROR_MESSAGES, key)) {
    const code = key as VoiceErrorCode;
    return { code, message: VOICE_ERROR_MESSAGES[code], recoverable: code !== "unsupported" };
  }
  return {
    code: "unknown",
    message: VOICE_ERROR_MESSAGES.unknown,
    recoverable: true,
  };
}

/** 检测浏览器是否提供语音识别构造器（不实例化、不申请麦克风）。 */
export function getSpeechRecognitionCtor(
  win?: SpeechRecognitionWindowLike | null,
): SpeechRecognitionCtor | null {
  const target =
    win !== undefined
      ? win
      : typeof window !== "undefined"
        ? (window as unknown as SpeechRecognitionWindowLike)
        : null;
  if (!target) return null;
  const ctor = target.SpeechRecognition ?? target.webkitSpeechRecognition;
  return typeof ctor === "function" ? ctor : null;
}

export function isSpeechRecognitionSupported(win?: SpeechRecognitionWindowLike | null): boolean {
  return getSpeechRecognitionCtor(win) !== null;
}

/** 从识别事件里提取最终文本（拼接多个 final 片段，忽略 interim 片段）。 */
export function extractTranscript(ev?: SpeechRecognitionEventLike | null): string {
  const results = ev?.results;
  if (!results) return "";
  const start = typeof ev?.resultIndex === "number" && ev.resultIndex > 0 ? ev.resultIndex : 0;
  const finals: string[] = [];
  for (let i = start; i < results.length; i += 1) {
    const result = results[i];
    if (!result || result.isFinal === false) continue;
    const text = result[0]?.transcript ?? "";
    if (text) finals.push(text);
  }
  if (finals.length > 0) return finals.join("").trim();
  // 兜底：某些实现不填 isFinal，或只给了 interim 文本
  const all: string[] = [];
  for (let i = 0; i < results.length; i += 1) {
    const text = results[i]?.[0]?.transcript ?? "";
    if (text) all.push(text);
  }
  return all.join("").trim();
}

export type VoiceState = "idle" | "listening" | "error";

export interface VoiceSnapshot {
  state: VoiceState;
  listening: boolean;
  supported: boolean;
  /** 面向用户的常驻状态文本（写入 role="status" 区域）。 */
  status: string;
  error: VoiceErrorInfo | null;
  /** 最近一次成功识别的文本。 */
  transcript: string;
  lang: string;
}

export function initialVoiceSnapshot(supported: boolean, lang: string = VOICE_LANG): VoiceSnapshot {
  return {
    state: "idle",
    listening: false,
    supported,
    status: "语音输入未启动。",
    error: null,
    transcript: "",
    lang,
  };
}

export interface VoiceInputOptions {
  lang?: string;
  timeoutMs?: number;
  /** 注入 window 形状做能力检测（单测用）；不传则读全局 window。 */
  win?: SpeechRecognitionWindowLike | null;
  /** 直接指定构造器（单测用），优先级高于 win。 */
  ctor?: SpeechRecognitionCtor | null;
  onChange?: (snapshot: VoiceSnapshot) => void;
  onResult?: (text: string) => void;
  onError?: (error: VoiceErrorInfo) => void;
  schedule?: (fn: () => void, ms: number) => unknown;
  cancelSchedule?: (handle: unknown) => void;
}

const defaultSchedule = (fn: () => void, ms: number): unknown =>
  globalThis.setTimeout(fn, ms) as unknown;
const defaultCancelSchedule = (handle: unknown): void => {
  globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>);
};

/**
 * 语音听写状态机：idle → listening → idle / error。
 * 任何错误、超时、取消后都回到可重试状态；dispose() 用于组件卸载时释放识别器。
 */
export class VoiceInputController {
  private readonly lang: string;
  private readonly timeoutMs: number;
  private readonly ctor: SpeechRecognitionCtor | null;
  private readonly options: VoiceInputOptions;
  private readonly schedule: (fn: () => void, ms: number) => unknown;
  private readonly cancelSchedule: (handle: unknown) => void;
  private recognition: SpeechRecognitionLike | null = null;
  private timer: unknown = null;
  private manualStop = false;
  private snapshot: VoiceSnapshot;

  constructor(options: VoiceInputOptions = {}) {
    this.options = options;
    this.lang = options.lang ?? VOICE_LANG;
    this.timeoutMs = options.timeoutMs ?? VOICE_TIMEOUT_MS;
    this.ctor = options.ctor !== undefined ? options.ctor : getSpeechRecognitionCtor(options.win);
    this.schedule = options.schedule ?? defaultSchedule;
    this.cancelSchedule = options.cancelSchedule ?? defaultCancelSchedule;
    this.snapshot = initialVoiceSnapshot(this.ctor !== null, this.lang);
  }

  getSnapshot(): VoiceSnapshot {
    return { ...this.snapshot };
  }

  private update(patch: Partial<VoiceSnapshot>): void {
    const next: VoiceSnapshot = { ...this.snapshot, ...patch };
    next.listening = next.state === "listening";
    this.snapshot = next;
    this.options.onChange?.({ ...next });
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      this.cancelSchedule(this.timer);
      this.timer = null;
    }
  }

  /** 释放当前识别器并摘掉回调，避免旧实例的迟到事件覆盖新状态。 */
  private releaseRecognition(mode: "stop" | "abort" | "none"): void {
    const rec = this.recognition;
    this.recognition = null;
    if (!rec) return;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      if (mode === "abort") {
        if (typeof rec.abort === "function") rec.abort();
        else rec.stop();
      } else if (mode === "stop") {
        rec.stop();
      }
    } catch {
      // 识别器已结束时 stop/abort 可能抛错，忽略
    }
  }

  private fail(error: VoiceErrorInfo, mode: "stop" | "abort" | "none" = "none"): void {
    this.clearTimer();
    this.releaseRecognition(mode);
    this.update({ state: "error", status: error.message, error, transcript: "" });
    this.options.onError?.({ ...error });
  }

  /** 开始听写。返回是否成功进入聆听状态；不支持或启动失败时给出提示且不抛异常。 */
  start(): boolean {
    if (this.snapshot.state === "listening") return false;
    this.clearTimer();
    // 清理上一次可能残留的识别器（例如取消后 onend 还没来）
    if (this.recognition) this.releaseRecognition("abort");
    this.manualStop = false;

    if (!this.ctor) {
      this.fail(mapVoiceError("unsupported"));
      return false;
    }

    let rec: SpeechRecognitionLike;
    try {
      rec = new this.ctor();
    } catch {
      this.fail(mapVoiceError("start-failed"));
      return false;
    }

    rec.lang = this.lang;
    rec.interimResults = false;
    rec.continuous = false;
    if ("maxAlternatives" in rec) rec.maxAlternatives = 1;
    rec.onresult = (ev) => this.handleResult(rec, ev);
    rec.onerror = (ev) => this.handleError(rec, ev);
    rec.onend = () => this.handleEnd(rec);
    this.recognition = rec;
    this.update({
      state: "listening",
      status: "正在聆听，请说出你的问题…",
      error: null,
      transcript: "",
    });
    this.timer = this.schedule(() => this.handleTimeout(rec), this.timeoutMs);
    try {
      rec.start();
    } catch {
      if (this.recognition === rec) this.fail(mapVoiceError("start-failed"), "stop");
      return false;
    }
    // start() 同步触发了 onerror/onend 时，以实际状态为准
    if (this.recognition !== rec || this.getSnapshot().state !== "listening") return false;
    return true;
  }

  /** 用户主动停止/取消：立即回到可输入状态，保留已到达的最终结果。 */
  stop(): void {
    this.clearTimer();
    this.manualStop = true;
    const rec = this.recognition;
    if (!rec) {
      if (this.snapshot.state === "listening") {
        this.update({ state: "idle", status: "已停止听写，可以直接打字。", error: null });
      }
      return;
    }
    this.update({ state: "idle", status: "已停止听写，可以直接打字。", error: null });
    try {
      rec.stop();
    } catch {
      this.releaseRecognition("abort");
    }
  }

  /** 点击按钮：聆听中则停止，否则开始（错误态下再次点击即重试）。 */
  toggle(): boolean {
    if (this.snapshot.state === "listening") {
      this.stop();
      return false;
    }
    return this.start();
  }

  private handleResult(rec: SpeechRecognitionLike, ev: SpeechRecognitionEventLike): void {
    if (rec !== this.recognition) return;
    this.clearTimer();
    const text = extractTranscript(ev);
    if (!text) {
      this.fail(mapVoiceError("empty-result"), "stop");
      return;
    }
    this.releaseRecognition("stop");
    this.update({
      state: "idle",
      status: "已识别到你的问题，正在提问。",
      error: null,
      transcript: text,
    });
    this.options.onResult?.(text);
  }

  private handleError(rec: SpeechRecognitionLike, ev?: SpeechRecognitionErrorEventLike): void {
    if (rec !== this.recognition) return;
    const code = ev?.error ?? "";
    if (this.manualStop && code === "aborted") {
      this.releaseRecognition("none");
      this.update({ state: "idle", status: "已停止听写，可以直接打字。", error: null });
      return;
    }
    this.fail(mapVoiceError(code), "none");
  }

  private handleEnd(rec: SpeechRecognitionLike): void {
    if (rec !== this.recognition) return;
    this.clearTimer();
    this.releaseRecognition("none");
    if (this.snapshot.state === "error") return;
    if (this.manualStop) {
      this.update({ state: "idle", status: "已停止听写，可以直接打字。", error: null });
      return;
    }
    if (this.snapshot.state === "listening") {
      this.update({
        state: "idle",
        status: "听写已结束，可以直接打字或再试一次。",
        error: null,
      });
    }
  }

  private handleTimeout(rec: SpeechRecognitionLike): void {
    if (rec !== this.recognition) return;
    this.timer = null;
    this.fail(mapVoiceError("timeout"), "abort");
  }

  /** 组件卸载时调用：静默释放识别器与定时器，不再触发回调。 */
  dispose(): void {
    this.clearTimer();
    const rec = this.recognition;
    this.recognition = null;
    if (!rec) return;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      if (typeof rec.abort === "function") rec.abort();
      else rec.stop();
    } catch {
      // 忽略已结束识别器的异常
    }
  }
}
