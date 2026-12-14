export type AlarmSoundId =
  | 'classic_bell'
  | 'crystal_target'
  | 'urgent_stop'
  | 'sonar_pulse'
  | 'digital_terminal'
  | 'soft_harmonic'
  | 'mute';

export interface AlarmSoundOption {
  id: AlarmSoundId;
  labelFa: string;
  labelEn: string;
  descFa: string;
  descEn: string;
}

export const ALARM_SOUND_OPTIONS: AlarmSoundOption[] = [
  {
    id: 'classic_bell',
    labelFa: 'زنگ کلاسیک',
    labelEn: 'Classic Bell',
    descFa: 'دو زنگ شفاف و استاندارد',
    descEn: 'Clear dual-chime standard alert',
  },
  {
    id: 'crystal_target',
    labelFa: 'ملودی تارگت (سود)',
    labelEn: 'Target Crystal',
    descFa: 'آهنگ صعودی چهارنتی مخصوص رسیدن به تارگت',
    descEn: 'Ascending 4-note chime for profit targets',
  },
  {
    id: 'urgent_stop',
    labelFa: 'آژیر استاپ (فوری)',
    labelEn: 'Urgent Stop Alert',
    descFa: 'پالس هشدار سریع مخصوص حد ضرر و استاپ',
    descEn: 'Fast two-tone warning pulse for stop-loss levels',
  },
  {
    id: 'sonar_pulse',
    labelFa: 'پالس رادار (سونار)',
    labelEn: 'Sonar Pulse',
    descFa: 'پینگ راداری عمیق با پژواک',
    descEn: 'Deep radar ping with resonant echo',
  },
  {
    id: 'digital_terminal',
    labelFa: 'بیپ دیجیتال ترید',
    labelEn: 'Trading Terminal',
    descFa: 'سه بوق کوتاه و دقیق ترمینال معاملاتی',
    descEn: 'Crisp triple high-tech trading desk beep',
  },
  {
    id: 'soft_harmonic',
    labelFa: 'هارمونی ملایم',
    labelEn: 'Soft Harmonic',
    descFa: 'آکورد آرام و گرم برای محیط‌های ساکت',
    descEn: 'Gentle warm chord for quiet workspaces',
  },
  {
    id: 'mute',
    labelFa: 'بی‌صدا',
    labelEn: 'Muted',
    descFa: 'فقط اعلان تصویری بدون پخش صدا',
    descEn: 'Visual alert only without audio',
  },
];

import { buildScopedStorageKey, normalizeUserScopeKey } from './scopedStorage';

const GLOBAL_ALARM_SOUND_KEY = 'alarmview_default_alarm_sound_v1';
const TARGET_ALARM_SOUND_KEY = 'alarmview_target_alarm_sound_v1';
const STOP_ALARM_SOUND_KEY = 'alarmview_stop_alarm_sound_v1';

let activeSoundScopeKey = 'ws_guest';

export function setAlarmSoundScopeKey(userScopeKey?: string | null): void {
  activeSoundScopeKey = normalizeUserScopeKey(userScopeKey);
}

const VALID_SOUND_IDS = new Set<AlarmSoundId>(
  ALARM_SOUND_OPTIONS.map((o) => o.id),
);

export function normalizeAlarmSoundId(
  raw: unknown,
  fallback: AlarmSoundId = 'classic_bell',
): AlarmSoundId {
  if (typeof raw === 'string' && VALID_SOUND_IDS.has(raw as AlarmSoundId)) {
    return raw as AlarmSoundId;
  }
  return fallback;
}

export function getSavedDefaultAlarmSound(): AlarmSoundId {
  try {
    return normalizeAlarmSoundId(
      window.localStorage.getItem(
        buildScopedStorageKey(GLOBAL_ALARM_SOUND_KEY, activeSoundScopeKey),
      ),
      'classic_bell',
    );
  } catch {
    return 'classic_bell';
  }
}

export function setSavedDefaultAlarmSound(soundId: AlarmSoundId): void {
  try {
    window.localStorage.setItem(
      buildScopedStorageKey(GLOBAL_ALARM_SOUND_KEY, activeSoundScopeKey),
      soundId,
    );
  } catch {
    // Ignore storage errors
  }
}

export function getSavedTargetAlarmSound(): AlarmSoundId {
  try {
    return normalizeAlarmSoundId(
      window.localStorage.getItem(
        buildScopedStorageKey(TARGET_ALARM_SOUND_KEY, activeSoundScopeKey),
      ),
      'crystal_target',
    );
  } catch {
    return 'crystal_target';
  }
}

export function setSavedTargetAlarmSound(soundId: AlarmSoundId): void {
  try {
    window.localStorage.setItem(
      buildScopedStorageKey(TARGET_ALARM_SOUND_KEY, activeSoundScopeKey),
      soundId,
    );
  } catch {
    // Ignore
  }
}

export function getSavedStopAlarmSound(): AlarmSoundId {
  try {
    return normalizeAlarmSoundId(
      window.localStorage.getItem(
        buildScopedStorageKey(STOP_ALARM_SOUND_KEY, activeSoundScopeKey),
      ),
      'urgent_stop',
    );
  } catch {
    return 'urgent_stop';
  }
}

export function setSavedStopAlarmSound(soundId: AlarmSoundId): void {
  try {
    window.localStorage.setItem(
      buildScopedStorageKey(STOP_ALARM_SOUND_KEY, activeSoundScopeKey),
      soundId,
    );
  } catch {
    // Ignore
  }
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function scheduleTone(
  ctx: AudioContext,
  opts: {
    freq: number;
    startOffset: number;
    duration: number;
    type?: OscillatorType;
    peakGain?: number;
    endFreq?: number;
  },
) {
  const now = ctx.currentTime + opts.startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(opts.freq, now);
  if (opts.endFreq && opts.endFreq > 0) {
    osc.frequency.exponentialRampToValueAtTime(
      opts.endFreq,
      now + opts.duration,
    );
  }
  const peak = opts.peakGain ?? 0.22;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + opts.duration + 0.02);
}

export function playAlarmSound(soundId?: AlarmSoundId | null): void {
  const resolved = soundId ?? getSavedDefaultAlarmSound();
  if (resolved === 'mute') return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (resolved) {
      case 'classic_bell': {
        scheduleTone(ctx, {
          freq: 880,
          startOffset: 0,
          duration: 0.28,
          type: 'triangle',
          peakGain: 0.24,
        });
        scheduleTone(ctx, {
          freq: 1174.66,
          startOffset: 0.18,
          duration: 0.45,
          type: 'sine',
          peakGain: 0.26,
        });
        break;
      }
      case 'crystal_target': {
        // Ascending major arpeggio: C5 -> E5 -> G5 -> C6
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
          scheduleTone(ctx, {
            freq,
            startOffset: idx * 0.11,
            duration: idx === notes.length - 1 ? 0.48 : 0.22,
            type: 'sine',
            peakGain: 0.23,
          });
        });
        break;
      }
      case 'urgent_stop': {
        // Urgent alternating high-low warning pulses
        for (let i = 0; i < 3; i += 1) {
          scheduleTone(ctx, {
            freq: 740,
            endFreq: 520,
            startOffset: i * 0.19,
            duration: 0.15,
            type: 'sawtooth',
            peakGain: 0.16,
          });
        }
        break;
      }
      case 'sonar_pulse': {
        scheduleTone(ctx, {
          freq: 1046.5,
          endFreq: 980,
          startOffset: 0,
          duration: 0.36,
          type: 'sine',
          peakGain: 0.26,
        });
        scheduleTone(ctx, {
          freq: 1046.5,
          endFreq: 980,
          startOffset: 0.32,
          duration: 0.42,
          type: 'sine',
          peakGain: 0.11,
        });
        break;
      }
      case 'digital_terminal': {
        for (let i = 0; i < 3; i += 1) {
          scheduleTone(ctx, {
            freq: 1480,
            startOffset: i * 0.11,
            duration: 0.075,
            type: 'square',
            peakGain: 0.14,
          });
        }
        break;
      }
      case 'soft_harmonic': {
        // Warm Fmaj7 chord tones
        const chord = [349.23, 440, 523.25, 659.25];
        chord.forEach((freq, idx) => {
          scheduleTone(ctx, {
            freq,
            startOffset: idx * 0.04,
            duration: 0.65,
            type: 'sine',
            peakGain: 0.13,
          });
        });
        break;
      }
      default:
        break;
    }
  } catch {
    // Ignore audio context autoplay restriction errors
  }
}
