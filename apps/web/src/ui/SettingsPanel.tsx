import { DWELL_MS_RANGE, MIDI_RANGE, SPEECH_RATE_RANGE, type Settings } from "../settings";

interface SettingsPanelProps {
  settings: Settings;
  tier: "tier0" | "tier1";
  effectiveTier: "tier0" | "tier1";
  historyCount: number;
  vlmNote?: string;
  onChange: (patch: Partial<Settings>) => void;
  onClearHistory: () => void;
  onReplayTutorial: () => void;
}

export function SettingsPanel(props: SettingsPanelProps) {
  const { settings } = props;
  const pitchPreset = `${settings.pitchMinMidi}-${settings.pitchMaxMidi}`;
  return (
    <section class="panel settings" aria-labelledby="settings-title">
      <h2 id="settings-title">设置</h2>
      <p class="note">设置只保存在本机浏览器，刷新后仍然生效。</p>
      <div class="setting-row">
        <label htmlFor="setting-rate">朗读语速：{settings.speechRate.toFixed(2)} 倍</label>
        <input
          id="setting-rate"
          type="range"
          min={SPEECH_RATE_RANGE.min}
          max={SPEECH_RATE_RANGE.max}
          step="0.05"
          value={settings.speechRate}
          onInput={(ev) =>
            props.onChange({ speechRate: Number((ev.currentTarget as HTMLInputElement).value) })
          }
        />
      </div>
      <div class="setting-row">
        <label htmlFor="setting-pitch">探索音高范围</label>
        <select
          id="setting-pitch"
          class="text-input"
          value={pitchPreset}
          onChange={(ev) => {
            const [min, max] = (ev.currentTarget as HTMLSelectElement).value.split("-").map(Number);
            if (min !== undefined && max !== undefined) {
              props.onChange({ pitchMinMidi: min, pitchMaxMidi: max });
            }
          }}
        >
          <option value="60-100">标准（C4–E7，60–100）</option>
          <option value="48-96">低音偏好（C3–C7，48–96）</option>
        </select>
        <p class="note">
          允许范围 {MIDI_RANGE.min}–{MIDI_RANGE.max}；当前 {settings.pitchMinMidi}–
          {settings.pitchMaxMidi}。
        </p>
      </div>
      <div class="setting-row">
        <label htmlFor="setting-dwell">停住朗读延迟：{settings.dwellMs} 毫秒</label>
        <input
          id="setting-dwell"
          type="range"
          min={DWELL_MS_RANGE.min}
          max={DWELL_MS_RANGE.max}
          step="50"
          value={settings.dwellMs}
          onInput={(ev) =>
            props.onChange({ dwellMs: Number((ev.currentTarget as HTMLInputElement).value) })
          }
        />
      </div>
      <div class="setting-row">
        <label htmlFor="setting-voice">语音通道</label>
        <select
          id="setting-voice"
          class="text-input"
          value={settings.voiceChannel}
          onChange={(ev) =>
            props.onChange({
              voiceChannel:
                (ev.currentTarget as HTMLSelectElement).value === "screen-reader"
                  ? "screen-reader"
                  : "system-tts",
            })
          }
        >
          <option value="system-tts">本页系统语音（推荐未开读屏时）</option>
          <option value="screen-reader">交给读屏接管（不叠读）</option>
        </select>
        <p class="note">
          交给读屏接管时，本页不再调用系统 TTS，只把播报文字写进状态区，由 VoiceOver / TalkBack 读。
        </p>
      </div>
      <label class="setting-check">
        <input
          type="checkbox"
          checked={settings.basicOnly}
          onChange={(ev) =>
            props.onChange({ basicOnly: (ev.currentTarget as HTMLInputElement).checked })
          }
        />
        仅基础模式（不加载增强模型，始终走 Tier 0）
      </label>
      <p class="note" id="tier-note">
        当前档位：{props.effectiveTier === "tier1" ? "Tier 1（已启用增强）" : "Tier 0（基础）"}
        {props.tier === "tier0" ? "；本设备未探测到 WebGPU，保持 Tier 0" : ""}
        {props.vlmNote ? `；${props.vlmNote}` : ""}。
      </p>
      <div class="toolbar">
        <button type="button" class="action small" onClick={props.onReplayTutorial}>
          重播 30 秒教程
        </button>
        <button type="button" class="action small" onClick={props.onClearHistory}>
          清空历史记录（{props.historyCount} 条）
        </button>
      </div>
    </section>
  );
}
