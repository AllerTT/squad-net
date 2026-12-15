import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { normalizeAppConfig, DEFAULT_APP_CONFIG } from '../../src/lib/appConfig';
import {
  SOUND_EVENTS,
  SOUND_PRESETS,
  installGlobalButtonClickSound,
  playSoundEvent,
  playSoundPreset,
} from '../../src/lib/soundSystem';
import { BootScreen } from '../../src/components/layout/BootScreen';
import { fetchSteamCoverUrl } from '../../worker/src/index';

describe('Cyberpunk/Glitch Sound System', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes all required cyberpunk/glitch presets and 4 sound events', () => {
    const presetIds = SOUND_PRESETS.map((p) => p.id);
    expect(presetIds).toEqual(
      expect.arrayContaining([
        'cyber_click',
        'glitch_pulse',
        'neon_shift',
        'terminal',
        'retro_beep',
        'crystal',
        'soft_click',
        'custom',
        'none',
      ]),
    );

    const eventIds = SOUND_EVENTS.map((e) => e.id);
    expect(eventIds).toEqual(['button', 'send', 'receive', 'notification']);
  });

  it('normalizes per-event custom sound URLs in AppUserConfig', () => {
    const cfg = normalizeAppConfig({
      buttonSoundPreset: 'cyber_click',
      sendSoundPreset: 'glitch_pulse',
      receiveSoundPreset: 'neon_shift',
      buttonCustomSoundUrl: 'file:///C:/sounds/click.wav',
      sendCustomSoundUrl: 'https://example.com/send.mp3',
      receiveCustomSoundUrl: 'https://example.com/recv.ogg',
      soundMasterVolume: 0.85,
    });

    expect(cfg.buttonSoundPreset).toBe('cyber_click');
    expect(cfg.sendSoundPreset).toBe('glitch_pulse');
    expect(cfg.receiveSoundPreset).toBe('neon_shift');
    expect(cfg.buttonCustomSoundUrl).toBe('file:///C:/sounds/click.wav');
    expect(cfg.sendCustomSoundUrl).toBe('https://example.com/send.mp3');
    expect(cfg.receiveCustomSoundUrl).toBe('https://example.com/recv.ogg');
    expect(cfg.soundMasterVolume).toBe(0.85);

    const defaults = normalizeAppConfig({});
    expect(defaults.buttonCustomSoundUrl).toBe(DEFAULT_APP_CONFIG.buttonCustomSoundUrl);
  });

  it('plays custom URL via Audio when preset is custom and skips when none', () => {
    const playMock = vi.fn().mockResolvedValue(undefined);
    const audioSpy = vi.fn().mockImplementation((url: string) => ({
      src: url,
      volume: 1,
      play: playMock,
    }));
    vi.stubGlobal('Audio', audioSpy);

    playSoundPreset('none', 0.8, 'https://example.com/ignored.mp3');
    expect(audioSpy).not.toHaveBeenCalled();

    playSoundPreset('custom', 0.5, 'https://example.com/cyber.mp3');
    expect(audioSpy).toHaveBeenCalledWith('https://example.com/cyber.mp3');
    expect(playMock).toHaveBeenCalledTimes(1);
  });

  it('installs delegated button click sound and respects data-no-click-sound', () => {
    const playMock = vi.fn().mockResolvedValue(undefined);
    const audioSpy = vi.fn().mockImplementation(() => ({
      volume: 1,
      play: playMock,
    }));
    vi.stubGlobal('Audio', audioSpy);

    localStorage.setItem(
      'squadnet_app_config_v1',
      JSON.stringify({
        ...DEFAULT_APP_CONFIG,
        buttonSoundPreset: 'custom',
        buttonCustomSoundUrl: 'https://example.com/btn.mp3',
        soundMasterVolume: 0.6,
      }),
    );

    const cleanup = installGlobalButtonClickSound();

    const btn = document.createElement('button');
    document.body.appendChild(btn);
    fireEvent.click(btn);
    expect(playMock).toHaveBeenCalledTimes(1);

    const silentBtn = document.createElement('button');
    silentBtn.setAttribute('data-no-click-sound', 'true');
    document.body.appendChild(silentBtn);
    fireEvent.click(silentBtn);
    expect(playMock).toHaveBeenCalledTimes(1);

    cleanup();
    fireEvent.click(btn);
    expect(playMock).toHaveBeenCalledTimes(1);

    btn.remove();
    silentBtn.remove();
  });

  it('playSoundEvent uses configured preset and custom url for send/receive', () => {
    const playMock = vi.fn().mockResolvedValue(undefined);
    const audioSpy = vi.fn().mockImplementation((url: string) => ({
      src: url,
      volume: 1,
      play: playMock,
    }));
    vi.stubGlobal('Audio', audioSpy);

    playSoundEvent('send', {
      sendSoundPreset: 'custom',
      sendCustomSoundUrl: 'https://example.com/send.wav',
      soundMasterVolume: 0.75,
    });

    expect(audioSpy).toHaveBeenCalledWith('https://example.com/send.wav');
    expect(playMock).toHaveBeenCalledTimes(1);
  });
});

describe('BootScreen', () => {
  it('renders retro terminal header and calls onComplete when skipped', () => {
    const onComplete = vi.fn();
    render(createElement(BootScreen, { onComplete, durationMs: 1400 }));

    expect(screen.getByText(/SQUAD_NET \/\/ ИНИЦИАЛИЗАЦИЯ ЯДРА/i)).toBeInTheDocument();
    const skipBtn = screen.getByRole('button', { name: /ПРОПУСТИТЬ/i });
    fireEvent.click(skipBtn);

    expect(onComplete).toHaveBeenCalled();
  });
});

describe('AI Game Cover (Steam Store Search)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves crisp Steam header_image from storesearch app id', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            id: 1966720,
            tiny_image: 'https://cdn.example.com/tiny.jpg',
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const cover = await fetchSteamCoverUrl('Lethal Company');
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('storesearch/?term=Lethal%20Company'),
      expect.any(Object),
    );
    expect(cover).toBe(
      'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1966720/header.jpg',
    );
  });

  it('returns null gracefully when storesearch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    const cover = await fetchSteamCoverUrl('Unknown Game');
    expect(cover).toBeNull();
  });
});
