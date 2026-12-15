import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MessageFeed } from '../../src/components/chats/MessageFeed';
import { NavRail } from '../../src/components/layout/NavRail';
import { normalizeAppConfig } from '../../src/lib/appConfig';
import {
  canTriggerGaussAuto,
  pickGaussAutoPayload,
} from '../../src/lib/gaussAutoEvents';
import type { MessageWithMeta, RoomWithMeta } from '../../src/types/domain';

const makeRoom = (overrides: Partial<RoomWithMeta> = {}): RoomWithMeta => ({
  id: 'room-1',
  name: 'test-room',
  type: 'group',
  created_by: 'u1',
  avatar_url: null,
  gauss_auto_enabled: true,
  gauss_last_auto_at: null,
  created_at: new Date().toISOString(),
  unread_count: 0,
  members: [
    {
      room_id: 'room-1',
      user_id: 'u1',
      role: 'owner',
      last_read_at: new Date().toISOString(),
      joined_at: new Date().toISOString(),
      profile: {
        id: 'u1',
        handle: 'alpha',
        display_name: 'Alpha',
        avatar_url: null,
        status: 'online',
        custom_status: null,
        bio: null,
        pts_balance: 0,
        last_daily_claim_at: null,
        active_theme: 'retro-tactile',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    },
    {
      room_id: 'room-1',
      user_id: 'u2',
      role: 'member',
      last_read_at: new Date().toISOString(),
      joined_at: new Date().toISOString(),
      profile: {
        id: 'u2',
        handle: 'beta',
        display_name: 'Beta',
        avatar_url: null,
        status: 'online',
        custom_status: null,
        bio: null,
        pts_balance: 0,
        last_daily_claim_at: null,
        active_theme: 'retro-tactile',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    },
  ],
  ...overrides,
});

describe('Overlay, Voice Sidebar Controls, and Gauss Auto-Events', () => {
  it('triggers Gauss auto-events only when enabled, >= 2 online, and cooldown elapsed', () => {
    const now = Date.now();
    expect(canTriggerGaussAuto(makeRoom(), now)).toBe(true);
    expect(canTriggerGaussAuto(makeRoom({ gauss_auto_enabled: false }), now)).toBe(false);
    expect(
      canTriggerGaussAuto(
        makeRoom({ gauss_last_auto_at: new Date(now - 60_000).toISOString() }),
        now,
      ),
    ).toBe(false);
    expect(
      canTriggerGaussAuto(
        makeRoom({
          members: [makeRoom().members[0]],
        }),
        now,
      ),
    ).toBe(false);

    const payload = pickGaussAutoPayload(0);
    expect(payload.kind).toBe('gauss_poll');
  });

  it('shows Mute and Deafen in NavRail only when in a voice call', () => {
    const { rerender } = render(
      <NavRail
        activeTab="chats"
        onTabChange={() => {}}
        unreadCount={0}
        userHandle="@alpha"
        userStatus="В СЕТИ"
        isVoiceConnected={false}
      />,
    );
    expect(screen.queryByLabelText('Управление звуком в звонке')).toBeNull();

    rerender(
      <NavRail
        activeTab="chats"
        onTabChange={() => {}}
        unreadCount={0}
        userHandle="@alpha"
        userStatus="В ИГРЕ"
        userStatusId="playing"
        userPlayingGame="Dota 2"
        isVoiceConnected={true}
      />,
    );
    expect(screen.getByLabelText('Управление звуком в звонке')).toBeInTheDocument();
    expect(screen.getByText('[ИГРА: Dota 2]')).toBeInTheDocument();
  });

  it('renders interactive Gauss poll with vote counts', () => {
    const pollMsg: MessageWithMeta = {
      id: 'poll-1',
      room_id: 'room-1',
      sender_id: 'u1',
      content: '[ОПРОС ГАУССА]',
      message_type: 'system',
      metadata: {
        kind: 'gauss_poll',
        question: 'Кто [gold]тащит[/gold] катку?',
        options: ['Я', 'Друг'],
        effect: 'neon',
      },
      attachment_url: null,
      reply_to_id: null,
      expires_at: null,
      edited_at: null,
      created_at: new Date().toISOString(),
      reactions: [
        {
          id: 'r1',
          message_id: 'poll-1',
          user_id: 'u1',
          emoji: 'poll_0',
          created_at: new Date().toISOString(),
        },
      ],
    };

    render(
      <MessageFeed
        messages={[pollMsg]}
        currentUserId="u1"
        stickers={[]}
        activeAttack={null}
        onReply={() => {}}
        onEditMessage={async () => {}}
        onDeleteMessage={async () => {}}
        onToggleReaction={async () => {}}
        onRespondGameInvite={async () => {}}
      />,
    );

    expect(screen.getByText('ОПРОС')).toBeInTheDocument();
    expect(screen.getByText('1 ГОЛ.')).toBeInTheDocument();
    expect(screen.getByText('ГОЛОСОВАТЬ')).toBeInTheDocument();
  });

  it('normalizes overlay, voice device, and game detection config', () => {
    const cfg = normalizeAppConfig({
      overlayEnabled: false,
      overlayOpacity: 0.45,
      overlayStyle: 'compact',
      overlayShowAvatars: false,
      overlayShowEffects: false,
      voiceInputDeviceId: 'mic-123',
      voiceOutputDeviceId: 'spk-456',
      autoDetectGame: false,
    });
    expect(cfg.overlayEnabled).toBe(false);
    expect(cfg.overlayOpacity).toBe(0.45);
    expect(cfg.overlayStyle).toBe('compact');
    expect(cfg.overlayShowAvatars).toBe(false);
    expect(cfg.overlayShowEffects).toBe(false);
    expect(cfg.voiceInputDeviceId).toBe('mic-123');
    expect(cfg.voiceOutputDeviceId).toBe('spk-456');
    expect(cfg.autoDetectGame).toBe(false);
  });
});
