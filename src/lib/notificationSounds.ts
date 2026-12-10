import { getAppConfig } from './appConfig';
import { playSoundPreset } from './soundSystem';

export type NotificationSoundPresetId =
  | 'terminal'
  | 'retro_beep'
  | 'crystal'
  | 'soft_click'
  | 'custom'
  | 'none';

export interface NotificationSoundPreset {
  id: NotificationSoundPresetId;
  label: string;
}

export const NOTIFICATION_SOUND_PRESETS: NotificationSoundPreset[] = [
  { id: 'terminal', label: 'Терминал' },
  { id: 'retro_beep', label: 'Ретро-бип' },
  { id: 'crystal', label: 'Кристалл' },
  { id: 'soft_click', label: 'Мягкий клик' },
  { id: 'custom', label: 'Своя ссылка' },
  { id: 'none', label: 'Без звука' },
];

export interface NotificationSettings {
  notificationSoundPreset: NotificationSoundPresetId;
  notificationSoundVolume: number;
  notificationCustomSoundUrl: string;
  desktopNotificationsEnabled: boolean;
  minimizeToTray: boolean;
}

const STORAGE_KEYS = {
  preset: 'notificationSoundPreset',
  volume: 'notificationSoundVolume',
  customUrl: 'notificationCustomSoundUrl',
  desktopEnabled: 'desktopNotificationsEnabled',
  minimizeToTray: 'minimizeToTray',
} as const;

const DEFAULT_SETTINGS: NotificationSettings = {
  notificationSoundPreset: 'terminal',
  notificationSoundVolume: 0.7,
  notificationCustomSoundUrl: '',
  desktopNotificationsEnabled: true,
  minimizeToTray: true,
};

const VALID_PRESETS = new Set<NotificationSoundPresetId>(
  NOTIFICATION_SOUND_PRESETS.map((p) => p.id),
);

export function clampNotificationVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 0;
  return Math.min(1, Math.max(0, volume));
}

export function getNotificationSettings(): NotificationSettings {
  try {
    const rawPreset = localStorage.getItem(STORAGE_KEYS.preset) as NotificationSoundPresetId | null;
    const rawVolume = localStorage.getItem(STORAGE_KEYS.volume);
    const rawCustomUrl = localStorage.getItem(STORAGE_KEYS.customUrl);
    const rawDesktop = localStorage.getItem(STORAGE_KEYS.desktopEnabled);
    const rawMinimize = localStorage.getItem(STORAGE_KEYS.minimizeToTray);

    const parsedVolume = rawVolume !== null ? Number(rawVolume) : DEFAULT_SETTINGS.notificationSoundVolume;

    return {
      notificationSoundPreset:
        rawPreset && VALID_PRESETS.has(rawPreset)
          ? rawPreset
          : DEFAULT_SETTINGS.notificationSoundPreset,
      notificationSoundVolume: Number.isFinite(parsedVolume)
        ? clampNotificationVolume(parsedVolume)
        : DEFAULT_SETTINGS.notificationSoundVolume,
      notificationCustomSoundUrl: rawCustomUrl ?? DEFAULT_SETTINGS.notificationCustomSoundUrl,
      desktopNotificationsEnabled:
        rawDesktop !== null ? rawDesktop === 'true' : DEFAULT_SETTINGS.desktopNotificationsEnabled,
      minimizeToTray:
        rawMinimize !== null ? rawMinimize === 'true' : DEFAULT_SETTINGS.minimizeToTray,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveNotificationSettings(
  patch: Partial<NotificationSettings>,
): NotificationSettings {
  const current = getNotificationSettings();
  const next: NotificationSettings = {
    notificationSoundPreset:
      patch.notificationSoundPreset && VALID_PRESETS.has(patch.notificationSoundPreset)
        ? patch.notificationSoundPreset
        : current.notificationSoundPreset,
    notificationSoundVolume:
      patch.notificationSoundVolume !== undefined
        ? clampNotificationVolume(patch.notificationSoundVolume)
        : current.notificationSoundVolume,
    notificationCustomSoundUrl:
      patch.notificationCustomSoundUrl !== undefined
        ? patch.notificationCustomSoundUrl
        : current.notificationCustomSoundUrl,
    desktopNotificationsEnabled:
      patch.desktopNotificationsEnabled !== undefined
        ? patch.desktopNotificationsEnabled
        : current.desktopNotificationsEnabled,
    minimizeToTray:
      patch.minimizeToTray !== undefined ? patch.minimizeToTray : current.minimizeToTray,
  };

  try {
    localStorage.setItem(STORAGE_KEYS.preset, next.notificationSoundPreset);
    localStorage.setItem(STORAGE_KEYS.volume, String(next.notificationSoundVolume));
    localStorage.setItem(STORAGE_KEYS.customUrl, next.notificationCustomSoundUrl);
    localStorage.setItem(STORAGE_KEYS.desktopEnabled, String(next.desktopNotificationsEnabled));
    localStorage.setItem(STORAGE_KEYS.minimizeToTray, String(next.minimizeToTray));
  } catch {
    // Ignore storage errors
  }

  return next;
}

let sharedAudioContext: AudioContext | null = null;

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
  gain.gain.linearRampToValueAtTime(Math.max(0.0001, options.gainPeak), now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + options.durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + options.durationSec + 0.01);
}

export function playNotificationSound(
  presetId: NotificationSoundPresetId,
  volume: number,
  customUrl?: string,
): void {
  const clamped = clampNotificationVolume(volume);
  if (presetId === 'none' || clamped <= 0) {
    return;
  }

  if (presetId === 'custom') {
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

    const peak = clamped * 0.25;

    switch (presetId) {
      case 'terminal':
        scheduleTone(ctx, {
          type: 'triangle',
          freqStart: 880,
          freqEnd: 1175,
          startOffsetSec: 0,
          durationSec: 0.08,
          gainPeak: peak,
        });
        scheduleTone(ctx, {
          type: 'square',
          freqStart: 1320,
          startOffsetSec: 0.085,
          durationSec: 0.09,
          gainPeak: peak * 0.65,
        });
        break;

      case 'retro_beep':
        scheduleTone(ctx, {
          type: 'square',
          freqStart: 660,
          startOffsetSec: 0,
          durationSec: 0.075,
          gainPeak: peak * 0.6,
        });
        scheduleTone(ctx, {
          type: 'square',
          freqStart: 880,
          startOffsetSec: 0.095,
          durationSec: 0.11,
          gainPeak: peak * 0.6,
        });
        break;

      case 'crystal':
        scheduleTone(ctx, {
          type: 'sine',
          freqStart: 1046.5,
          startOffsetSec: 0,
          durationSec: 0.22,
          gainPeak: peak,
        });
        scheduleTone(ctx, {
          type: 'sine',
          freqStart: 1568,
          startOffsetSec: 0.04,
          durationSec: 0.26,
          gainPeak: peak * 0.7,
        });
        break;

      case 'soft_click':
        scheduleTone(ctx, {
          type: 'sine',
          freqStart: 420,
          freqEnd: 220,
          startOffsetSec: 0,
          durationSec: 0.055,
          gainPeak: peak * 0.9,
        });
        break;
    }
  } catch {
    // Safe no-op in headless/unsupported environments
  }
}

export function triggerSquadNotification(options: {
  title: string;
  body: string;
  forceNative?: boolean;
}): void {
  const settings = getNotificationSettings();
  const appCfg = getAppConfig();

  const preset = appCfg.notificationSoundPreset || settings.notificationSoundPreset;
  const customUrl = appCfg.notificationCustomSoundUrl || settings.notificationCustomSoundUrl;
  const volume = clampNotificationVolume(appCfg.soundMasterVolume * settings.notificationSoundVolume);

  playSoundPreset(preset, volume, customUrl);

  if (!settings.desktopNotificationsEnabled) {
    return;
  }

  const isUnfocused =
    typeof document !== 'undefined' && (document.hidden || !document.hasFocus());

  if (!options.forceNative && !isUnfocused) {
    return;
  }

  try {
    if (typeof window !== 'undefined' && window.squadElectron?.showNotification) {
      void window.squadElectron.showNotification({
        title: options.title,
        body: options.body,
      });
      return;
    }

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(options.title, { body: options.body });
    }
  } catch {
    // Ignore notification errors
  }
}
