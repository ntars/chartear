import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  VOICE_LANG,
  VoiceInputController,
  extractTranscript,
  getSpeechRecognitionCtor,
  initialVoiceSnapshot,
  isSpeechRecognitionSupported,
  mapVoiceError,
  type SpeechRecognitionErrorEventLike,
  type SpeechRecognitionEventLike,
  type SpeechRecognitionLike,
  type VoiceInputOptions,
} from "./voice";

class MockRecognition implements SpeechRecognitionLike {
  static instances: MockRecognition[] = [];
  lang = "";
  interimResults = true;
  continuous = true;
  maxAlternatives = 5;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null = null;
  onerror: ((ev?: SpeechRecognitionErrorEventLike) => void) | null = null;
  onend: (() => void) | null = null;
  started = false;
  stopped = false;
  aborted = false;
  start = vi.fn(() => {
    this.started = true;
  });
  stop = vi.fn(() => {
    this.stopped = true;
  });
  abort = vi.fn(() => {
    this.aborted = true;
  });

  constructor() {
    MockRecognition.instances.push(this);
  }

  emitResult(transcript: string, isFinal = true): void {
    this.onresult?.({
      results: [{ 0: { transcript }, isFinal }],
      resultIndex: 0,
    });
  }

  emitError(error: string): void {
    this.onerror?.({ error });
  }

  emitEnd(): void {
    this.onend?.();
  }
}

function recognitionAt(index: number): MockRecognition {
  const rec = MockRecognition.instances[index];
  if (!rec) throw new Error(`缺少第 ${index} 个识别器实例`);
  return rec;
}

function makeController(extra: Partial<VoiceInputOptions> = {}) {
  const onResult = vi.fn();
  const onError = vi.fn();
  const onChange = vi.fn();
  const controller = new VoiceInputController({
    ctor: MockRecognition as unknown as new () => SpeechRecognitionLike,
    onResult,
    onError,
    onChange,
    ...extra,
  });
  return { controller, onResult, onError, onChange };
}

beforeEach(() => {
  MockRecognition.instances = [];
});

describe("@chartear/web 语音输入状态机", () => {
  it("能力检测：优先 SpeechRecognition，兼容 webkitSpeechRecognition，缺失返回 null 不抛异常", () => {
    expect(getSpeechRecognitionCtor(null)).toBeNull();
    expect(getSpeechRecognitionCtor({})).toBeNull();
    expect(
      getSpeechRecognitionCtor({
        SpeechRecognition: "not-a-ctor" as unknown as new () => SpeechRecognitionLike,
      }),
    ).toBeNull();
    expect(isSpeechRecognitionSupported({})).toBe(false);

    const std = class extends MockRecognition {};
    const webkit = class extends MockRecognition {};
    expect(getSpeechRecognitionCtor({ webkitSpeechRecognition: webkit })).toBe(webkit);
    expect(
      getSpeechRecognitionCtor({ SpeechRecognition: std, webkitSpeechRecognition: webkit }),
    ).toBe(std);
    expect(isSpeechRecognitionSupported({ webkitSpeechRecognition: webkit })).toBe(true);
  });

  it("不支持的浏览器：start 返回 false、给出中文提示、不抛异常且不创建识别器", () => {
    const onError = vi.fn();
    const controller = new VoiceInputController({
      win: {},
      onError,
      ctor: undefined,
    });
    expect(controller.getSnapshot().supported).toBe(false);
    expect(controller.start()).toBe(false);
    const snap = controller.getSnapshot();
    expect(snap.state).toBe("error");
    expect(snap.listening).toBe(false);
    expect(snap.error?.code).toBe("unsupported");
    expect(snap.status).toBe("这个浏览器不支持语音输入，请直接打字或使用系统听写。");
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ code: "unsupported", recoverable: false }),
    );
  });

  it("只在 start 后才创建识别器，并配置中文、非连续、非中间结果", () => {
    const { controller } = makeController();
    expect(MockRecognition.instances).toHaveLength(0);
    expect(controller.getSnapshot()).toMatchObject({
      state: "idle",
      listening: false,
      supported: true,
      lang: VOICE_LANG,
    });

    expect(controller.start()).toBe(true);
    expect(MockRecognition.instances).toHaveLength(1);
    const rec = recognitionAt(0);
    expect(rec.started).toBe(true);
    expect(rec.lang).toBe("zh-CN");
    expect(rec.interimResults).toBe(false);
    expect(rec.continuous).toBe(false);
    expect(rec.maxAlternatives).toBe(1);
    expect(controller.getSnapshot()).toMatchObject({
      state: "listening",
      listening: true,
      error: null,
      status: "正在聆听，请说出你的问题…",
    });
  });

  it("支持通过 lang 配置识别语言", () => {
    const { controller } = makeController({ lang: "zh-TW" });
    controller.start();
    expect(recognitionAt(0).lang).toBe("zh-TW");
    expect(controller.getSnapshot().lang).toBe("zh-TW");
  });

  it("识别结果去除首尾空白后提交，回到空闲并可再次点击", () => {
    const { controller, onResult } = makeController();
    controller.start();
    const rec = recognitionAt(0);
    rec.emitResult("  最高是哪年  ");
    expect(onResult).toHaveBeenCalledWith("最高是哪年");
    expect(controller.getSnapshot()).toMatchObject({
      state: "idle",
      listening: false,
      transcript: "最高是哪年",
      error: null,
    });
    expect(controller.getSnapshot().status).toContain("正在提问");
    expect(rec.stopped).toBe(true);
    // 结果后的迟到 onend 不应改变状态
    rec.emitEnd();
    expect(controller.getSnapshot().state).toBe("idle");
    expect(controller.toggle()).toBe(true);
    expect(MockRecognition.instances).toHaveLength(2);
  });

  it("extractTranscript 拼接多个 final 片段并忽略 interim", () => {
    expect(
      extractTranscript({
        results: [
          { 0: { transcript: "2021 到 2023" }, isFinal: true },
          { 0: { transcript: " 涨了多少" }, isFinal: true },
          { 0: { transcript: "（临时）" }, isFinal: false },
        ],
      }),
    ).toBe("2021 到 2023 涨了多少");
    expect(
      extractTranscript({
        results: [{ 0: { transcript: "最高是哪年" } }],
      }),
    ).toBe("最高是哪年");
    expect(extractTranscript({ results: [] })).toBe("");
    expect(extractTranscript(null)).toBe("");
  });

  it("错误码映射为中文提示：权限/没听到/无麦克风/网络/取消/语言不支持/未知", () => {
    const cases: [string, string, string][] = [
      ["not-allowed", "not-allowed", "麦克风权限"],
      ["service-not-allowed", "service-not-allowed", "不允许使用语音识别服务"],
      ["no-speech", "no-speech", "没有听到声音"],
      ["audio-capture", "audio-capture", "没有检测到可用的麦克风"],
      ["network", "network", "需要联网"],
      ["aborted", "aborted", "中断或取消"],
      ["language-not-supported", "language-not-supported", "不支持中文语音识别"],
      ["unsupported", "unsupported", "不支持语音输入"],
      ["weird-code", "unknown", "语音听写不可用"],
      ["", "unknown", "语音听写不可用"],
    ];
    for (const [raw, code, snippet] of cases) {
      const info = mapVoiceError(raw);
      expect(info.code).toBe(code);
      expect(info.message).toContain(snippet);
      expect(info.recoverable).toBe(code !== "unsupported");
    }
    expect(mapVoiceError(undefined).code).toBe("unknown");
  });

  it("无麦克风权限事件：给出权限提示，状态不卡死，可重试", () => {
    const { controller, onError } = makeController();
    controller.start();
    const first = recognitionAt(0);
    first.emitError("not-allowed");
    expect(controller.getSnapshot()).toMatchObject({
      state: "error",
      listening: false,
      error: { code: "not-allowed" },
    });
    expect(controller.getSnapshot().status).toContain("麦克风权限");
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: "not-allowed" }));

    // 旧实例迟到事件不影响新状态
    first.emitEnd();
    expect(controller.getSnapshot().state).toBe("error");

    expect(controller.start()).toBe(true);
    expect(MockRecognition.instances).toHaveLength(2);
    expect(controller.getSnapshot()).toMatchObject({ state: "listening", error: null });
  });

  it("其余浏览器错误事件（没听到/无麦克风/网络/语言不支持）都能映射并可重试", () => {
    for (const [code, snippet] of [
      ["no-speech", "没有听到声音"],
      ["audio-capture", "没有检测到可用的麦克风"],
      ["network", "需要联网"],
      ["language-not-supported", "不支持中文语音识别"],
    ] as const) {
      MockRecognition.instances = [];
      const { controller } = makeController();
      controller.start();
      recognitionAt(0).emitError(code);
      expect(controller.getSnapshot().state).toBe("error");
      expect(controller.getSnapshot().error?.code).toBe(code);
      expect(controller.getSnapshot().status).toContain(snippet);
      expect(controller.start()).toBe(true);
      expect(controller.getSnapshot().state).toBe("listening");
    }
  });

  it("空结果给出「没听清」提示并可重试", () => {
    const { controller, onResult } = makeController();
    controller.start();
    recognitionAt(0).emitResult("   ");
    expect(onResult).not.toHaveBeenCalled();
    expect(controller.getSnapshot()).toMatchObject({
      state: "error",
      listening: false,
      error: { code: "empty-result" },
    });
    expect(controller.getSnapshot().status).toContain("没听清");
    expect(controller.start()).toBe(true);
  });

  it("点击停止可取消：状态回到空闲；迟到的 aborted 不报错；停止前的最终结果仍会提交", () => {
    const { controller, onResult } = makeController();
    controller.start();
    const rec = recognitionAt(0);
    controller.stop();
    expect(rec.stopped).toBe(true);
    expect(controller.getSnapshot()).toMatchObject({
      state: "idle",
      listening: false,
      error: null,
      status: "已停止听写，可以直接打字。",
    });
    rec.emitError("aborted");
    expect(controller.getSnapshot().state).toBe("idle");
    expect(controller.getSnapshot().error).toBeNull();

    // 再次开始后，停止时到达的最终结果仍然提交
    controller.start();
    const second = recognitionAt(1);
    controller.stop();
    second.emitResult("最低是哪年");
    expect(onResult).toHaveBeenCalledWith("最低是哪年");
    expect(controller.getSnapshot().transcript).toBe("最低是哪年");
  });

  it("非用户取消的 aborted 事件给出可理解的提示", () => {
    const { controller } = makeController();
    controller.start();
    recognitionAt(0).emitError("aborted");
    expect(controller.getSnapshot().state).toBe("error");
    expect(controller.getSnapshot().error?.code).toBe("aborted");
    expect(controller.getSnapshot().status).toContain("中断或取消");
  });

  it("超时自动结束：到点 abort 并提示超时，之后可重试", () => {
    const scheduled: { fn: () => void; ms: number }[] = [];
    const cancel = vi.fn();
    const { controller, onError } = makeController({
      timeoutMs: 1234,
      schedule: (fn, ms) => {
        scheduled.push({ fn, ms });
        return scheduled.length;
      },
      cancelSchedule: cancel,
    });
    controller.start();
    expect(scheduled).toHaveLength(1);
    const timeout = scheduled[0];
    if (!timeout) throw new Error("未安排超时定时器");
    expect(timeout.ms).toBe(1234);
    const rec = recognitionAt(0);
    timeout.fn();
    expect(rec.aborted).toBe(true);
    expect(controller.getSnapshot()).toMatchObject({
      state: "error",
      listening: false,
      error: { code: "timeout" },
    });
    expect(controller.getSnapshot().status).toContain("听写超时");
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: "timeout" }));

    // 超时后的迟到 onend 不覆盖错误
    rec.emitEnd();
    expect(controller.getSnapshot().state).toBe("error");
    expect(controller.start()).toBe(true);
    expect(controller.getSnapshot().state).toBe("listening");
  });

  it("识别器 start 抛错时提示启动失败，之后可重试", () => {
    class FlakyRecognition extends MockRecognition {
      static failNext = true;
      constructor() {
        super();
        if (FlakyRecognition.failNext) {
          FlakyRecognition.failNext = false;
          throw new Error("boom");
        }
      }
    }
    const onError = vi.fn();
    const controller = new VoiceInputController({
      ctor: FlakyRecognition as unknown as new () => SpeechRecognitionLike,
      onError,
    });
    expect(controller.start()).toBe(false);
    expect(controller.getSnapshot()).toMatchObject({
      state: "error",
      listening: false,
      error: { code: "start-failed" },
    });
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: "start-failed" }));
    expect(controller.start()).toBe(true);
    expect(controller.getSnapshot().state).toBe("listening");
  });

  it("dispose 释放识别器与定时器，不再触发结果回调", () => {
    const cancel = vi.fn();
    const { controller, onResult } = makeController({
      schedule: () => 7,
      cancelSchedule: cancel,
    });
    controller.start();
    const rec = recognitionAt(0);
    controller.dispose();
    expect(cancel).toHaveBeenCalledWith(7);
    expect(rec.aborted).toBe(true);
    expect(rec.onresult).toBeNull();
    expect(rec.onerror).toBeNull();
    expect(rec.onend).toBeNull();
    rec.emitResult("不该提交");
    expect(onResult).not.toHaveBeenCalled();
  });

  it("initialVoiceSnapshot 提供初始空闲状态", () => {
    expect(initialVoiceSnapshot(true)).toMatchObject({
      state: "idle",
      listening: false,
      supported: true,
      status: "语音输入未启动。",
      error: null,
      transcript: "",
      lang: "zh-CN",
    });
    expect(initialVoiceSnapshot(false, "zh-TW")).toMatchObject({
      supported: false,
      lang: "zh-TW",
    });
  });
});
