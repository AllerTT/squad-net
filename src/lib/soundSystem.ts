import { getAppConfig, type AppUserConfig } from './appConfig';

export type SoundPresetId =
  | 'cyber_click'
  | 'glitch_pulse'
  | 'neon_shift'
  | 'terminal'
  | 'retro_beep'
  | 'crystal'
  | 'soft_click'
  | 'custom'
  | 'none';

export type SoundEventId = 'button' | 'send' | 'receive' | 'notification';

export interface SoundPresetOption {
  id: SoundPresetId;
  label: string;
}

export interface SoundEventMeta {
  id: SoundEventId;
  label: string;
  description: string;
  presetKey: keyof Pick<
    AppUserConfig,
    'buttonSoundPreset' | 'sendSoundPreset' | 'receiveSoundPreset' | 'notificationSoundPreset'
  >;
  customUrlKey: keyof Pick<
    AppUserConfig,
    | 'buttonCustomSoundUrl'
    | 'sendCustomSoundUrl'
    | 'receiveCustomSoundUrl'
    | 'notificationCustomSoundUrl'
  >;
}

export const SOUND_PRESETS: SoundPresetOption[] = [
  { id: 'cyber_click', label: 'Кибер-клик' },
  { id: 'glitch_pulse', label: 'Глитч-импульс' },
  { id: 'neon_shift', label: 'Неоновый сдвиг' },
  { id: 'terminal', label: 'Терминал' },
  { id: 'retro_beep', label: 'Ретро-бип' },
  { id: 'crystal', label: 'Кристалл' },
  { id: 'soft_click', label: 'Мягкий клик' },
  { id: 'custom', label: 'Свой файл / URL' },
  { id: 'none', label: 'Без звука' },
];

export const SOUND_EVENTS: SoundEventMeta[] = [
  {
    id: 'button',
    label: 'Нажатие кнопок',
    description: 'Тактильный отклик интерфейса при клике по кнопкам',
    presetKey: 'buttonSoundPreset',
    customUrlKey: 'buttonCustomSoundUrl',
  },
  {
    id: 'send',
    label: 'Отправка сообщения',
    description: 'Импульс при отправке сообщения в комнату или ЛС',
    presetKey: 'sendSoundPreset',
    customUrlKey: 'sendCustomSoundUrl',
  },
  {
    id: 'receive',
    label: 'Входящее сообщение в чате',
    description: 'Сигнал при получении нового сообщения в активном чате',
    presetKey: 'receiveSoundPreset',
    customUrlKey: 'receiveCustomSoundUrl',
  },
  {
    id: 'notification',
    label: 'Системные уведомления',
    description: 'Сигнал при ЛС, @упоминаниях, инвайтах и заявках в друзья',
    presetKey: 'notificationSoundPreset',
    customUrlKey: 'notificationCustomSoundUrl',
  },
];

const VALID_PRESETS = new Set<SoundPresetId>(SOUND_PRESETS.map((p) => p.id));

let sharedAudioContext: AudioContext | null = null;

function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 0;
  return Math.min(1, Math.max(0, volume));
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;

  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    sharedAudioContext = new Ctx();
  }
  if (sharedAudioContext.state === 'suspended') {
    void sharedAudioContext.resume().catch(() => {});
  }
  return sharedAudioContext;
}

function scheduleTone(
  ctx: AudioContext,
  options: {
    type: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    startOffsetSec: number;
    durationSec: number;
    gainPeak: number;
  },
): void {
  const now = ctx.currentTime + options.startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = options.type;
  osc.frequency.setValueAtTime(options.freqStart, now);
  if (options.freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, options.freqEnd),
      now + options.durationSec,
    );
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(Math.max(0.0001, options.gainPeak), now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + options.durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + options.durationSec + 0.01);
}

export function playSoundPreset(
  presetId: SoundPresetId | string,
  volume: number,
  customUrl?: string,
): void {
  const normalizedPreset: SoundPresetId = VALID_PRESETS.has(presetId as SoundPresetId)
    ? (presetId as SoundPresetId)
    : 'terminal';
  const clamped = clampVolume(volume);
  if (normalizedPreset === 'none' || clamped <= 0) {
    return;
  }

  if (normalizedPreset === 'custom') {
    const trimmed = customUrl?.trim();
    if (!trimmed || typeof Audio === 'undefined') return;
    try {
      const audio = new Audio(trimmed);
      audio.volume = clamped;
      void Promise.resolve(audio.play()).catch(() => {});
    } catch {
      // Ignore audio playback errors
    }
    return;
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const peak = clamped * 0.22;

    switch (normalizedPreset) {
      case 'cyber_click':
        scheduleTone(ctx, {
          type: 'sawtooth',
          freqStart: 1200,
          freqEnd: 460,
          startOffsetSec: 0,
          durationSec: 0.032,
          gainPeak: peak * 0.75,
        });
        scheduleTone(ctx, {
          type: 'square',
          freqStart: 1850,
          startOffsetSec: 0.018,
          durationSec: 0.022,
          gainPeak: peak * 0.45,
        });
        break;

      case 'glitch_pulse':
        scheduleTone(ctx, {
          type: 'sawtooth',
          freqStart: 220,
          freqEnd: 920,
          startOffsetSec: 0,
          durationSec: 0.035,
          gainPeak: peak * 0.65,
        });
        scheduleTone(ctx, {
          type: 'square',
          freqStart: 1440,
          freqEnd: 380,
          startOffsetSec: 0.038,
          durationSec: 0.045,
          gainPeak: peak * 0.7,
        });
        scheduleTone(ctx, {
          type: 'triangle',
          freqStart: 780,
          startOffsetSec: 0.085,
          durationSec: 0.03,
          gainPeak: peak * 0.45,
        });
        break;

      case 'neon_shift':
        scheduleTone(ctx, {
          type: 'triangle',
          freqStart: 520,
          freqEnd: 1180,
          startOffsetSec: 0,
          durationSec: 0.09,
          gainPeak: peak * 0.85,
        });
        scheduleTone(ctx, {
          type: 'sine',
          freqStart: 1560,
          freqEnd: 1240,
          startOffsetSec: 0.06,
          durationSec: 0.08,
          gainPeak: peak * 0.55,
        });
        break;

      case 'terminal':
        scheduleTone(ctx, {
          type: 'triangle',
          freqStart: 880,
          freqEnd: 1175,
          startOffsetSec: 0,
          durationSec: 0.07,
          gainPeak: peak,
        });
        scheduleTone(ctx, {
          type: 'square',
          freqStart: 1320,
          startOffsetSec: 0.075,
          durationSec: 0.08,
          gainPeak: peak * 0.6,
        });
        break;

      case 'retro_beep':
        scheduleTone(ctx, {
          type: 'square',
          freqStart: 660,
          startOffsetSec: 0,
          durationSec: 0.07,
          gainPeak: peak * 0.55,
        });
        scheduleTone(ctx, {
          type: 'square',
          freqStart: 880,
          startOffsetSec: 0.085,
          durationSec: 0.1,
          gainPeak: peak * 0.55,
        });
        break;

      case 'crystal':
        scheduleTone(ctx, {
          type: 'sine',
          freqStart: 1046.5,
          startOffsetSec: 0,
          durationSec: 0.2,
          gainPeak: peak * 0.95,
        });
        scheduleTone(ctx, {
          type: 'sine',
          freqStart: 1568,
          startOffsetSec: 0.035,
          durationSec: 0.24,
          gainPeak: peak * 0.65,
        });
        break;

      case 'soft_click':
        scheduleTone(ctx, {
          type: 'sine',
          freqStart: 420,
          freqEnd: 220,
          startOffsetSec: 0,
          durationSec: 0.045,
          gainPeak: peak * 0.8,
        });
        break;
    }
  } catch {
    // Safe no-op in headless/unsupported environments
  }
}

export function playSoundEvent(
  eventId: SoundEventId,
  overrideConfig?: Partial<AppUserConfig>,
): void {
  const cfg = { ...getAppConfig(), ...overrideConfig };
  const meta = SOUND_EVENTS.find((e) => e.id === eventId);
  if (!meta) return;

  const presetId = cfg[meta.presetKey] as string;
  const customUrl = cfg[meta.customUrlKey] as string;
  const master = clampVolume(cfg.soundMasterVolume);
  const volume =
    eventId === 'notification'
      ? clampVolume(master * cfg.notificationSoundVolume)
      : master;

  playSoundPreset(presetId, volume, customUrl);
}

export function installGlobalButtonClickSound(): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  const handleClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const buttonEl = target.closest('button, [role="button"]') as HTMLElement | null;
    if (!buttonEl) return;
    if (buttonEl.dataset.noClickSound === 'true') return;
    if ((buttonEl as HTMLButtonElement).disabled) return;
    playSoundEvent('button');
  };

  document.addEventListener('click', handleClick, { passive: true });
  return () => {
    document.removeEventListener('click', handleClick);
  };
}
