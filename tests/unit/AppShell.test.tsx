import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AppShell } from '../../src/components/layout/AppShell';
import type { PlayerBarProps } from '../../src/types/navigation';

const mockPlayer: PlayerBarProps = {
  track: {
    id: 'trk-1',
    title: 'HYPER_DRIVE_08',
    artist: '@KAYZER',
    duration_sec: 208,
    source_url: 'https://example.com/track.mp3',
  },
  isPlaying: false,
  currentTime: 102,
  duration: 208,
  volume: 0.78,
  isMuted: false,
  repeat: false,
  shuffle: false,
  onTogglePlay: vi.fn(),
  onPrev: vi.fn(),
  onNext: vi.fn(),
  onToggleRepeat: vi.fn(),
  onToggleShuffle: vi.fn(),
  onSeek: vi.fn(),
  onVolumeChange: vi.fn(),
  onToggleMute: vi.fn(),
  onSaveTrack: vi.fn(),
};

describe('AppShell', () => {
  it('renders all 5 Russian navigation tabs and handles tab switching', () => {
    const onTabChange = vi.fn();

    render(
      <AppShell
        activeTab="chats"
        onTabChange={onTabChange}
        unreadCount={3}
        userHandle="@REAKTOR"
        userStatus="В СЕТИ"
        player={mockPlayer}
      >
        <div>Контент</div>
      </AppShell>
    );

    expect(screen.getByRole('button', { name: /Чаты/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Игры и ИИ/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Музыка/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Профиль/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Настройки/i })).toBeInTheDocument();

    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('@REAKTOR')).toBeInTheDocument();
    expect(screen.getByText('Контент')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Музыка/i }));
    expect(onTabChange).toHaveBeenCalledWith('music');
  });

  it('renders the persistent Winamp player bar with controls and save action', () => {
    const onSaveTrack = vi.fn();
    const onTogglePlay = vi.fn();

    render(
      <AppShell
        activeTab="music"
        onTabChange={vi.fn()}
        unreadCount={0}
        userHandle="@REAKTOR"
        userStatus="В СЕТИ"
        player={{
          ...mockPlayer,
          onSaveTrack,
          onTogglePlay,
        }}
      >
        <div>Музыкальный хаб</div>
      </AppShell>
    );

    expect(screen.getByText(/HYPER_DRIVE_08/)).toBeInTheDocument();
    expect(screen.getByText(/@KAYZER/)).toBeInTheDocument();

    const seekSlider = screen.getByLabelText('Перемотка');
    expect(seekSlider).toBeInTheDocument();

    const volumeSlider = screen.getByLabelText('Громкость');
    expect(volumeSlider).toBeInTheDocument();

    const saveBtn = screen.getByRole('button', { name: /СОХРАНИТЬ К СЕБЕ/i });
    expect(saveBtn).toBeInTheDocument();
    fireEvent.click(saveBtn);
    expect(onSaveTrack).toHaveBeenCalledTimes(1);
  });

  it('does not render app version string in Titlebar', () => {
    render(
      <AppShell
        activeTab="chats"
        onTabChange={vi.fn()}
        unreadCount={0}
        userHandle="@REAKTOR"
        userStatus="В СЕТИ"
        player={mockPlayer}
      >
        <div>Контент</div>
      </AppShell>
    );

    expect(screen.getByText('SQUAD_NET')).toBeInTheDocument();
    expect(screen.getByText('[ЗАЩИЩЁННЫЙ_УЗЕЛ]')).toBeInTheDocument();
    expect(screen.queryByText(/v\d+\.\d+\.\d+/i)).not.toBeInTheDocument();
  });
});
