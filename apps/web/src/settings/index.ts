/** 手册 §19 设置项默认值；W3 接入完整 UI 与跨设备同步前，骨架阶段用 localStorage 持久化。 */
export interface Settings {
  /** 语速 0.8–2.0（手册 §10.3）。 */
  speechRate: number;
  /** 音高范围（MIDI）。 */
  pitchMinMidi: number;
  pitchMaxMidi: number;
  /** Dwell 时长，300–800ms（老人默认 600ms）。 */
  dwellMs: number;
  voiceChannel: "system-tts" | "screen-reader";
  /** 仅基础模式：强制 Tier 0，不下载模型。 */
  basicOnly: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  speechRate: 1,
  pitchMinMidi: 60,
  pitchMaxMidi: 100,
  dwellMs: 450,
  voiceChannel: "system-tts",
  basicOnly: false,
};

export const SETTINGS_STORAGE_KEY = "chartear.settings.v1";

export const SPEECH_RATE_RANGE = { min: 0.8, max: 2.0 } as const;
export const DWELL_MS_RANGE = { min: 300, max: 800 } as const;
export const MIDI_RANGE = { min: 36, max: 108 } as const;

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 合并默认值并把越界/非法字段拉回合法范围。 */
export function normalizeSettings(input: unknown): Settings {
  const record = isRecord(input) ? input : {};
  const speechRate = clampNumber(
    record.speechRate,
    SPEECH_RATE_RANGE.min,
    SPEECH_RATE_RANGE.max,
    DEFAULT_SETTINGS.speechRate,
  );
  const dwellMs = clampNumber(
    record.dwellMs,
    DWELL_MS_RANGE.min,
    DWELL_MS_RANGE.max,
    DEFAULT_SETTINGS.dwellMs,
  );
  let pitchMinMidi = clampNumber(
    record.pitchMinMidi,
    MIDI_RANGE.min,
    MIDI_RANGE.max - 12,
    DEFAULT_SETTINGS.pitchMinMidi,
  );
  let pitchMaxMidi = clampNumber(
    record.pitchMaxMidi,
    MIDI_RANGE.min + 12,
    MIDI_RANGE.max,
    DEFAULT_SETTINGS.pitchMaxMidi,
  );
  if (pitchMaxMidi <= pitchMinMidi) {
    pitchMaxMidi = Math.min(MIDI_RANGE.max, pitchMinMidi + 12);
    pitchMinMidi = Math.max(MIDI_RANGE.min, pitchMaxMidi - 12);
  }
  const voiceChannel =
    record.voiceChannel === "screen-reader" || record.voiceChannel === "system-tts"
      ? record.voiceChannel
      : DEFAULT_SETTINGS.voiceChannel;
  const basicOnly =
    typeof record.basicOnly === "boolean" ? record.basicOnly : DEFAULT_SETTINGS.basicOnly;

  return {
    speechRate,
    pitchMinMidi,
    pitchMaxMidi,
    dwellMs,
    voiceChannel,
    basicOnly,
  };
}

/** 读取本机设置；不可用或无记录时返回默认值（不抛错）。 */
export function loadSettings(storage?: StorageLike): Settings {
  try {
    const store =
      storage ?? (typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null);
    const raw = store?.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** 保存本机设置；配额/隐私模式等异常静默忽略，不影响当前会话。 */
export function saveSettings(settings: Settings, storage?: StorageLike): void {
  try {
    const store =
      storage ?? (typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null);
    store?.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalizeSettings(settings)));
  } catch {
    // 骨架阶段：存储不可用时仅在本次会话生效
  }
}
