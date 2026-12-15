import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ProfileView } from '../../src/components/profile/ProfileView';
import { SettingsView } from '../../src/components/settings/SettingsView';
import type { Profile, StickerOrMeme, Track } from '../../src/types/domain';

const baseProfile: Profile = {
  id: 'user-1',
  handle: 'reaktor',
  display_name: 'REAKTOR',
  avatar_url: null,
  status: 'online',
  custom_status: 'В бою',
  bio: 'Тактический оператор отряда',
  pts_balance: 1240,
  points_balance: 1240,
  last_daily_claim_at: null,
  active_theme: 'retro-tactile',
  active_frame: 'lime-circuit',
  active_title: 'Главный фидер недели',
  steam_id: '76561198000000000',
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
};

const sampleQuotes = [
  { id: 'q1', text: 'Бро буквально флешнул сам себя в стену', author_handle: 'k1llswitch' },
  { id: 'q2', text: 'Я не фижу, я создаю тактическое давление', author_handle: 'reaktor' },
];

const sampleMemes: StickerOrMeme[] = [
  {
    id: 'm1',
    owner_id: 'user-1',
    room_id: null,
    title: 'КЛАТЧ 1В5',
    kind: 'meme',
    image_url: 'https://example.com/meme1.png',
    is_shared: true,
    created_at: '2024-01-02T00:00:00Z',
  },
];

const sampleTrack: Track = {
  id: 'trk-1',
  uploader_id: 'user-1',
  title: 'NEON_DRIFT_88.WAV',
  artist: 'HEX_CORP',
  duration_sec: 195,
  source_url: 'https://example.com/neon.mp3',
  cover_url: null,
  is_public: true,
  plays_count: 10,
  created_at: '2024-01-01T00:00:00Z',
};

describe('ProfileView', () => {
  it('renders КНИГА РЕКОРДОВ И МЕМОВ heading and calls onUnpinQuote when own profile', () => {
    const onUnpinQuote = vi.fn();
    const onSelectFrame = vi.fn();
    const onPlayProfileTrack = vi.fn();

    render(
      <ProfileView
        isOwnProfile={true}
        profile={baseProfile}
        stats={{ wins: 42, losses: 18, streak: 7 }}
        quotes={sampleQuotes}
        memes={sampleMemes}
        profileTrack={sampleTrack}
        onUnpinQuote={onUnpinQuote}
        onSelectFrame={onSelectFrame}
        onPlayProfileTrack={onPlayProfileTrack}
      />,
    );

    expect(screen.getByText(/КНИГА РЕКОРДОВ И МЕМОВ/i)).toBeInTheDocument();
    expect(screen.getByText(/1\s?240/)).toBeInTheDocument();

    const unpinButtons = screen.getAllByRole('button', { name: /Открепить/i });
    expect(unpinButtons.length).toBeGreaterThanOrEqual(2);

    fireEvent.click(unpinButtons[0]);
    expect(onUnpinQuote).toHaveBeenCalledWith('q1');
  });

  it('hides Открепить button when viewing someone else profile', () => {
    render(
      <ProfileView
        isOwnProfile={false}
        profile={baseProfile}
        stats={{ wins: 42, losses: 18, streak: 7 }}
        quotes={sampleQuotes}
        memes={sampleMemes}
        profileTrack={sampleTrack}
        onUnpinQuote={vi.fn()}
        onSelectFrame={vi.fn()}
      />,
    );

    expect(screen.getByText(/КНИГА РЕКОРДОВ И МЕМОВ/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Открепить/i })).not.toBeInTheDocument();
  });
});

describe('SettingsView', () => {
  it('renders all 5 Russian categories and toggles disableVisualAttacks', () => {
    const onToggleDisableVisualAttacks = vi.fn();
    const onToggleAudioDucking = vi.fn();

    render(
      <SettingsView
        profile={baseProfile}
        disableVisualAttacks={false}
        audioDucking={true}
        onToggleDisableVisualAttacks={onToggleDisableVisualAttacks}
        onToggleAudioDucking={onToggleAudioDucking}
        onUpdateProfile={vi.fn().mockResolvedValue(undefined)}
        onSyncSteam={vi.fn().mockResolvedValue(undefined)}
        onAddManualGame={vi.fn().mockResolvedValue(undefined)}
        onLogout={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByRole('button', { name: /Аккаунт и ID друга/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Оформление профиля/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Игры и библиотеки/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Музыка и звук/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ИИ и уведомления/i })).toBeInTheDocument();

    expect(screen.getByText(/КОД ДРУГА:/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Музыка и звук/i }));
    expect(screen.getByText(/ПРЯМЫЕ АУДИОПОТОКИ \/ HITMO/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Игры и библиотеки/i }));
    expect(
      screen.getByPlaceholderText(/17-значный SteamID64/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Оформление профиля/i }));
    const visualAttackToggle = screen.getByRole('switch', {
      name: /Отключить визуальные атаки в чате/i,
    });
    expect(visualAttackToggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(visualAttackToggle);
    expect(onToggleDisableVisualAttacks).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: /ИИ и уведомления/i }));
    const aiToggle = screen.getByRole('switch', {
      name: /Уведомления от Гаусса/i,
    });
    expect(aiToggle).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(aiToggle);
    expect(aiToggle).toHaveAttribute('aria-checked', 'false');
    expect(localStorage.getItem('squadnet_ai_alerts')).toBe('false');
  });
});
