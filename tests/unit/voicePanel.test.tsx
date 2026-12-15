import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  VoiceChannelPanel,
  IncomingVoiceInviteBanner,
} from '../../src/components/chats/VoiceChannelPanel';
import type { UseVoiceChannelResult } from '../../src/hooks/useVoiceChannel';
import type { RoomMember } from '../../src/types/domain';

function createMockVoice(overrides: Partial<UseVoiceChannelResult> = {}): UseVoiceChannelResult {
  return {
    participants: [],
    previewParticipants: [],
    watchedRoomId: null,
    setWatchedRoomId: vi.fn(),
    remoteAudioStreams: {},
    remoteScreenStreams: {},
    localScreenStream: null,
    isConnected: false,
    activeVoiceRoomId: null,
    connectedAt: null,
    isMuted: false,
    isDeafened: false,
    isScreenSharing: false,
    voiceError: null,
    callStatusNotice: null,
    incomingVoiceInvite: null,
    outgoingRings: [],
    peerVolumes: {},
    joinVoice: vi.fn().mockResolvedValue(undefined),
    leaveVoice: vi.fn().mockResolvedValue(undefined),
    startCall: vi.fn().mockResolvedValue(undefined),
    cancelOutgoingCall: vi.fn().mockResolvedValue(undefined),
    acceptIncomingCall: vi.fn().mockResolvedValue(undefined),
    declineIncomingCall: vi.fn().mockResolvedValue(undefined),
    toggleMute: vi.fn(),
    toggleDeafen: vi.fn(),
    setPeerVolume: vi.fn(),
    startScreenShare: vi.fn().mockResolvedValue(undefined),
    stopScreenShare: vi.fn(),
    inviteMemberToVoice: vi.fn().mockResolvedValue(undefined),
    dismissVoiceInvite: vi.fn(),
    clearCallStatusNotice: vi.fn(),
    ...overrides,
  };
}

const roomMembers: RoomMember[] = [
  {
    room_id: 'room-1',
    user_id: 'u-1',
    role: 'owner',
    last_read_at: '2026-01-01T00:00:00Z',
    joined_at: '2026-01-01T00:00:00Z',
    profile: {
      id: 'u-1',
      handle: 'reaktor',
      display_name: 'Reaktor',
      avatar_url: null,
      status: 'online',
      custom_status: null,
      bio: null,
      last_daily_claim_at: null,
      active_theme: 'lime',
      pts_balance: 100,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  },
  {
    room_id: 'room-1',
    user_id: 'u-2',
    role: 'member',
    last_read_at: '2026-01-01T00:00:00Z',
    joined_at: '2026-01-01T00:00:00Z',
    profile: {
      id: 'u-2',
      handle: 'kayzer',
      display_name: 'Kayzer',
      avatar_url: null,
      status: 'online',
      custom_status: null,
      bio: null,
      last_daily_claim_at: null,
      active_theme: 'lime',
      pts_balance: 100,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  },
  {
    room_id: 'room-1',
    user_id: 'u-3',
    role: 'member',
    last_read_at: '2026-01-01T00:00:00Z',
    joined_at: '2026-01-01T00:00:00Z',
    profile: {
      id: 'u-3',
      handle: 'phantom',
      display_name: 'Phantom',
      avatar_url: null,
      status: 'away',
      custom_status: null,
      bio: null,
      last_daily_claim_at: null,
      active_theme: 'lime',
      pts_balance: 100,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  },
];

describe('VoiceChannelPanel', () => {
  beforeEach(() => {
    delete window.squadElectron;
  });

  it('renders join button when disconnected and calls joinVoice on click', () => {
    const voice = createMockVoice({ isConnected: false, activeVoiceRoomId: null });

    render(
      <VoiceChannelPanel
        isOpen={true}
        onClose={vi.fn()}
        roomId="room-1"
        roomTitle="#ОСНОВНОЙ"
        currentUserId="u-1"
        roomMembers={roomMembers}
        voice={voice}
      />,
    );

    const joinBtn = screen.getByRole('button', { name: /ПОДКЛЮЧИТЬСЯ/i });
    fireEvent.click(joinBtn);
    expect(voice.joinVoice).toHaveBeenCalledWith('room-1');
  });

  it('renders leave, mute, deafen controls when connected and dispatches actions', () => {
    const voice = createMockVoice({
      isConnected: true,
      activeVoiceRoomId: 'room-1',
      isMuted: false,
      isDeafened: false,
      participants: [
        {
          userId: 'u-1',
          handle: 'reaktor',
          displayName: 'Reaktor',
          avatarUrl: null,
          isMuted: false,
          isDeafened: false,
          isScreenSharing: false,
          isSpeaking: true,
        },
        {
          userId: 'u-2',
          handle: 'kayzer',
          displayName: 'Kayzer',
          avatarUrl: null,
          isMuted: true,
          isDeafened: false,
          isScreenSharing: false,
          isSpeaking: false,
        },
      ],
      peerVolumes: { 'u-2': 1.25 },
    });

    render(
      <VoiceChannelPanel
        isOpen={true}
        onClose={vi.fn()}
        roomId="room-1"
        roomTitle="#ОСНОВНОЙ"
        currentUserId="u-1"
        roomMembers={roomMembers}
        voice={voice}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /ОТКЛЮЧИТЬСЯ/i }));
    expect(voice.leaveVoice).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /МИКРОФОН/i }));
    expect(voice.toggleMute).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /ЗВУК/i }));
    expect(voice.toggleDeafen).toHaveBeenCalledTimes(1);

    expect(screen.getByText(/Reaktor/i)).toBeInTheDocument();
    expect(screen.getByText('Kayzer')).toBeInTheDocument();

    const volumeSlider = screen.getByRole('slider', { name: /Громкость Kayzer/i });
    fireEvent.change(volumeSlider, { target: { value: '75' } });
    expect(voice.setPeerVolume).toHaveBeenCalledWith('u-2', 0.75);
  });

  it('opens screen share setup with 480p/720p/1080p, 30/60 FPS, and Electron sources', async () => {
    const getScreenSources = vi.fn().mockResolvedValue([
      {
        id: 'screen:0:0',
        name: 'Экран 1',
        thumbnailDataUrl: 'data:image/png;base64,abc',
        kind: 'screen',
      },
      {
        id: 'window:12:0',
        name: 'Counter-Strike 2',
        thumbnailDataUrl: 'data:image/png;base64,def',
        kind: 'window',
      },
    ]);

    window.squadElectron = {
      minimize: vi.fn(),
      maximize: vi.fn(),
      close: vi.fn(),
      getScreenSources,
    };

    const voice = createMockVoice({
      isConnected: true,
      activeVoiceRoomId: 'room-1',
    });

    render(
      <VoiceChannelPanel
        isOpen={true}
        onClose={vi.fn()}
        roomId="room-1"
        roomTitle="#ОСНОВНОЙ"
        currentUserId="u-1"
        roomMembers={roomMembers}
        voice={voice}
      />,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /ДЕМОНСТРАЦИЯ ЭКРАНА/i }));
    });

    const sourceItem = await screen.findByText('Counter-Strike 2');
    expect(getScreenSources).toHaveBeenCalledTimes(1);

    expect(screen.getByRole('button', { name: '480p' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '720p' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1080p' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '30 FPS' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '60 FPS' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '1080p' }));
    fireEvent.click(screen.getByRole('button', { name: '60 FPS' }));
    fireEvent.click(sourceItem);

    fireEvent.click(screen.getByRole('button', { name: /НАЧАТЬ СТРИМ/i }));
    expect(voice.startScreenShare).toHaveBeenCalledWith('window:12:0', '1080p', 60, true);
  });

  it('lists non-voice room members in invite section and triggers inviteMemberToVoice', async () => {
    const onSendVoiceInvitePing = vi.fn();
    const voice = createMockVoice({
      isConnected: true,
      activeVoiceRoomId: 'room-1',
      participants: [
        {
          userId: 'u-1',
          handle: 'reaktor',
          displayName: 'Reaktor',
          avatarUrl: null,
          isMuted: false,
          isDeafened: false,
          isScreenSharing: false,
          isSpeaking: false,
        },
      ],
    });

    render(
      <VoiceChannelPanel
        isOpen={true}
        onClose={vi.fn()}
        roomId="room-1"
        roomTitle="#ОСНОВНОЙ"
        currentUserId="u-1"
        roomMembers={roomMembers}
        voice={voice}
        onSendVoiceInvitePing={onSendVoiceInvitePing}
      />,
    );

    expect(screen.getByText(/ПОЗВАТЬ В ВОЙС/i)).toBeInTheDocument();
    const inviteButtons = screen.getAllByRole('button', { name: /ПОЗВАТЬ/i });
    // u-2 and u-3 are not in voice
    expect(inviteButtons.length).toBeGreaterThanOrEqual(2);

    fireEvent.click(inviteButtons[0]);
    expect(voice.inviteMemberToVoice).toHaveBeenCalledWith('u-2', 'kayzer', 'group', '#ОСНОВНОЙ');
    await waitFor(() => {
      expect(onSendVoiceInvitePing).toHaveBeenCalledWith(roomMembers[1]);
    });
  });

  it('renders IncomingVoiceInviteBanner and handles accept/decline', () => {
    const onAccept = vi.fn();
    const onDecline = vi.fn();

    render(
      <IncomingVoiceInviteBanner
        invite={{
          roomId: 'room-1',
          fromUserId: 'u-2',
          fromHandle: 'kayzer',
          fromDisplayName: 'Kayzer',
          toUserId: 'u-1',
        }}
        onAccept={onAccept}
        onDecline={onDecline}
      />,
    );

    expect(screen.getByText(/Kayzer/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /ПОДКЛЮЧИТЬСЯ/i }));
    expect(onAccept).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /ОТКЛОНИТЬ/i }));
    expect(onDecline).toHaveBeenCalledTimes(1);
  });
});
