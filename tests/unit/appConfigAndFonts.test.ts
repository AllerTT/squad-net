import { createElement } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  DEFAULT_APP_CONFIG,
  FONT_CATALOG,
  applyFont,
  clearAuthSession,
  getAppConfig,
  loadAppConfig,
  saveAppConfig,
  saveAuthSession,
} from '../../src/lib/appConfig';
import { NavRail } from '../../src/components/layout/NavRail';
import { SettingsView } from '../../src/components/settings/SettingsView';
import type { Profile } from '../../src/types/domain';

const baseProfile: Profile = {
  id: 'user-1',
  handle: 'reaktor',
  display_name: 'REAKTOR',
  avatar_url: null,
  status: 'online',
  custom_status: null,
  bio: null,
  pts_balance: 500,
  points_balance: 500,
  last_daily_claim_at: null,
  active_theme: 'retro-tactile',
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
};

describe('appConfig and fonts', () => {
  beforeEach(() => {
    localStorage.clear();
    delete window.squadElectron;
    document.documentElement.style.removeProperty('--font-ui');
  });

  afterEach(() => {
    delete window.squadElectron;
  });

  it('exposes all 5 Cyrillic fonts with pixelify as default', () => {
    expect(DEFAULT_APP_CONFIG.fontId).toBe('pixelify');
    expect(FONT_CATALOG.map((f) => f.id)).toEqual([
      'pixelify',
      'jetbrains',
      'inter',
      'rubik',
      'press-start',
      'ibm-plex',
      'fira-code',
      'manrope',
      'russo-one',
      'comfortaa',
      'plus-jakarta',
      'outfit',
      'dm-sans',
    ]);
  });

  it('applies --font-ui CSS variable dynamically via applyFont', () => {
    applyFont('jetbrains');
    expect(document.documentElement.style.getPropertyValue('--font-ui')).toContain('JetBrains Mono');

    applyFont('press-start');
    expect(document.documentElement.style.getPropertyValue('--font-ui')).toContain('Press Start 2P');
  });

  it('persists and loads AppUserConfig in localStorage', async () => {
    const updated = await saveAppConfig({
      fontId: 'rubik',
      rememberMe: false,
      streamerMode: true,
    });

    expect(updated.fontId).toBe('rubik');
    expect(updated.rememberMe).toBe(false);
    expect(updated.streamerMode).toBe(true);

    const syncRead = getAppConfig();
    expect(syncRead.fontId).toBe('rubik');
    expect(syncRead.rememberMe).toBe(false);

    const asyncRead = await loadAppConfig();
    expect(asyncRead.fontId).toBe('rubik');
    expect(asyncRead.streamerMode).toBe(true);
  });

  it('syncs config and auth session with window.squadElectron when in Electron', async () => {
    const getConfig = vi.fn().mockResolvedValue({ fontId: 'inter', rememberMe: true });
    const setConfig = vi.fn().mockResolvedValue({ fontId: 'inter', rememberMe: true });
    const setSavedSession = vi.fn().mockResolvedValue({ ok: true });
    const clearSavedSession = vi.fn().mockResolvedValue({ ok: true });

    window.squadElectron = {
      minimize: vi.fn(),
      maximize: vi.fn(),
      close: vi.fn(),
      getConfig,
      setConfig,
      setSavedSession,
      clearSavedSession,
    };

    const loaded = await loadAppConfig();
    expect(getConfig).toHaveBeenCalledTimes(1);
    expect(loaded.fontId).toBe('inter');

    await saveAppConfig({ fontId: 'jetbrains' });
    expect(setConfig).toHaveBeenCalledWith(expect.objectContaining({ fontId: 'jetbrains' }));

    await saveAuthSession({ access_token: 'acc-1', refresh_token: 'ref-1' });
    expect(setSavedSession).toHaveBeenCalledWith({
      access_token: 'acc-1',
      refresh_token: 'ref-1',
    });
    expect(getAppConfig().savedSession).toEqual({
      access_token: 'acc-1',
      refresh_token: 'ref-1',
    });

    await clearAuthSession();
    expect(clearSavedSession).toHaveBeenCalledTimes(1);
    expect(getAppConfig().savedSession).toBeNull();
  });

  it('renders NavRail status selector popover and triggers onStatusChange', () => {
    const onStatusChange = vi.fn();

    render(
      createElement(NavRail, {
        activeTab: 'chats',
        onTabChange: vi.fn(),
        unreadCount: 0,
        userHandle: '@REAKTOR',
        userStatus: 'В СЕТИ',
        userStatusId: 'online',
        onStatusChange,
      }),
    );

    const userCardBtn = screen.getByRole('button', { name: /Статус пользователя/i });
    fireEvent.click(userCardBtn);

    expect(screen.getByText('ПРОПАЛ / УСНУЛ')).toBeInTheDocument();
    expect(screen.getByText('НЕ БЕСПОКОИТЬ')).toBeInTheDocument();
    expect(screen.getByText('НЕВИДИМКА')).toBeInTheDocument();
    expect(screen.getByText('НЕ В СЕТИ')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /НЕВИДИМКА/i }));
    expect(onStatusChange).toHaveBeenCalledWith('invisible');
  });

  it('renders font switcher in SettingsView and applies selected font', () => {
    render(
      createElement(SettingsView, {
        profile: baseProfile,
        disableVisualAttacks: false,
        audioDucking: true,
        onToggleDisableVisualAttacks: vi.fn(),
        onToggleAudioDucking: vi.fn(),
        onUpdateProfile: vi.fn().mockResolvedValue(undefined),
        onSyncSteam: vi.fn().mockResolvedValue(undefined),
        onAddManualGame: vi.fn().mockResolvedValue(undefined),
        onLogout: vi.fn().mockResolvedValue(undefined),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: /Оформление профиля/i }));
    const jetbrainsBtn = screen.getByRole('button', { name: /Терминал \(JetBrains Mono\)/i });
    fireEvent.click(jetbrainsBtn);

    expect(getAppConfig().fontId).toBe('jetbrains');
    expect(document.documentElement.style.getPropertyValue('--font-ui')).toContain('JetBrains Mono');
  });
});
