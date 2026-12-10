import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  NOTIFICATION_SOUND_PRESETS,
  clampNotificationVolume,
  playNotificationSound,
  getNotificationSettings,
  saveNotificationSettings,
  type NotificationSoundPresetId,
} from '../../src/lib/notificationSounds';

describe('notificationSounds', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('exports all required sound presets with Russian labels', () => {
    const ids = NOTIFICATION_SOUND_PRESETS.map((p) => p.id);
    expect(ids).toEqual(['terminal', 'retro_beep', 'crystal', 'soft_click', 'custom', 'none']);
    expect(NOTIFICATION_SOUND_PRESETS.find((p) => p.id === 'terminal')?.label).toBe('Терминал');
    expect(NOTIFICATION_SOUND_PRESETS.find((p) => p.id === 'retro_beep')?.label).toBe('Ретро-бип');
    expect(NOTIFICATION_SOUND_PRESETS.find((p) => p.id === 'crystal')?.label).toBe('Кристалл');
    expect(NOTIFICATION_SOUND_PRESETS.find((p) => p.id === 'soft_click')?.label).toBe('Мягкий клик');
    expect(NOTIFICATION_SOUND_PRESETS.find((p) => p.id === 'custom')?.label).toBe('Своя ссылка');
    expect(NOTIFICATION_SOUND_PRESETS.find((p) => p.id === 'none')?.label).toBe('Без звука');
  });

  it('clamps volume to [0, 1] and handles non-finite numbers safely', () => {
    expect(clampNotificationVolume(-0.5)).toBe(0);
    expect(clampNotificationVolume(0)).toBe(0);
    expect(clampNotificationVolume(0.42)).toBe(0.42);
    expect(clampNotificationVolume(1)).toBe(1);
    expect(clampNotificationVolume(2.5)).toBe(1);
    expect(clampNotificationVolume(Number.NaN)).toBe(0);
    expect(clampNotificationVolume(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('does not throw when AudioContext or Audio is unavailable (safe no-op)', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    vi.stubGlobal('Audio', undefined);

    const presets: NotificationSoundPresetId[] = [
      'terminal',
      'retro_beep',
      'crystal',
      'soft_click',
      'custom',
      'none',
    ];

    for (const preset of presets) {
      expect(() =>
        playNotificationSound(preset, 0.7, 'https://example.com/sound.mp3'),
      ).not.toThrow();
    }
  });

  it('skips playback when preset is none or volume is 0', () => {
    const audioCtor = vi.fn();
    vi.stubGlobal('Audio', audioCtor);

    playNotificationSound('none', 0.8);
    playNotificationSound('custom', 0, 'https://example.com/sound.mp3');
    playNotificationSound('custom', -1, 'https://example.com/sound.mp3');

    expect(audioCtor).not.toHaveBeenCalled();
  });

  it('plays custom URL via HTMLAudioElement with clamped volume', () => {
    const playMock = vi.fn().mockResolvedValue(undefined);
    const instance = { volume: 0, play: playMock };
    const audioCtor = vi.fn(() => instance);
    vi.stubGlobal('Audio', audioCtor);

    playNotificationSound('custom', 1.5, 'https://example.com/ping.mp3');

    expect(audioCtor).toHaveBeenCalledWith('https://example.com/ping.mp3');
    expect(instance.volume).toBe(1);
    expect(playMock).toHaveBeenCalledTimes(1);
  });

  it('persists and reads notification settings in localStorage', () => {
    const defaults = getNotificationSettings();
    expect(defaults).toEqual({
      notificationSoundPreset: 'terminal',
      notificationSoundVolume: 0.7,
      notificationCustomSoundUrl: '',
      desktopNotificationsEnabled: true,
      minimizeToTray: true,
    });

    saveNotificationSettings({
      notificationSoundPreset: 'crystal',
      notificationSoundVolume: 0.45,
      notificationCustomSoundUrl: 'https://example.com/custom.ogg',
      desktopNotificationsEnabled: false,
      minimizeToTray: false,
    });

    expect(getNotificationSettings()).toEqual({
      notificationSoundPreset: 'crystal',
      notificationSoundVolume: 0.45,
      notificationCustomSoundUrl: 'https://example.com/custom.ogg',
      desktopNotificationsEnabled: false,
      minimizeToTray: false,
    });
  });
});
