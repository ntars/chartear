/** 手册 §19 设置项默认值；W3 接入 UI 与持久化。 */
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
