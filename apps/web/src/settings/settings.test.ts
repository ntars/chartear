import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  loadSettings,
  normalizeSettings,
  saveSettings,
} from "./index";

class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  raw(key: string): string | null {
    return this.getItem(key);
  }
}

describe("@chartear/web settings 骨架", () => {
  it("无 localStorage 时返回默认值", () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("normalizeSettings 把越界/非法字段拉回合法范围", () => {
    const normalized = normalizeSettings({
      speechRate: 9,
      dwellMs: 10,
      pitchMinMidi: 100,
      pitchMaxMidi: 20,
      voiceChannel: "unknown",
      basicOnly: "yes",
    });
    expect(normalized.speechRate).toBe(2);
    expect(normalized.dwellMs).toBe(300);
    expect(normalized.voiceChannel).toBe("system-tts");
    expect(normalized.basicOnly).toBe(false);
    expect(normalized.pitchMaxMidi).toBeGreaterThan(normalized.pitchMinMidi);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("保存后可以读回，损坏的 JSON 回退默认值", () => {
    const storage = new MemoryStorage();
    saveSettings({ ...DEFAULT_SETTINGS, speechRate: 1.5, dwellMs: 600, basicOnly: true }, storage);
    expect(loadSettings(storage)).toMatchObject({
      speechRate: 1.5,
      dwellMs: 600,
      basicOnly: true,
    });
    storage.setItem(SETTINGS_STORAGE_KEY, "{not-json");
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    expect(storage.raw(SETTINGS_STORAGE_KEY)).toBe("{not-json");
  });
});
