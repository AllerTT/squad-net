import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MessageFeed } from '../../src/components/chats/MessageFeed';
import { ProfileView } from '../../src/components/profile/ProfileView';
import {
  AVATAR_RETENTION_MS,
  getAvatarDaysLeft,
} from '../../src/services/avatarService';
import type { MessageWithMeta, Mission, Profile, StickerOrMeme } from '../../src/types/domain';

describe('Events Execution, Memes to Chat, and Avatar History', () => {
  it('calculates 30-day avatar retention daysLeft accurately', () => {
    const now = Date.now();
    expect(
      getAvatarDaysLeft({ is_current: true, deactivated_at: null }, now),
    ).toBeNull();
    expect(
      getAvatarDaysLeft(
        { is_current: false, deactivated_at: new Date(now).toISOString() },
        now,
      ),
    ).toBe(30);
    expect(
      getAvatarDaysLeft(
        {
          is_current: false,
          deactivated_at: new Date(now - AVATAR_RETENTION_MS - 1000).toISOString(),
        },
        now,
      ),
    ).toBe(0);
  });

  it('renders interactive event missions with descriptions, screenshot verify, and claimed verdict', () => {
    const aiMsg: MessageWithMeta = {
      id: 'evt-1',
      room_id: 'room-1',
      sender_id: 'u1',
      content: '[СОБЫТИЕ ГАУССА]',
      message_type: 'system',
      metadata: {
        kind: 'ai_event',
        title: '[fire]БИТВА ЗА ТРОН[/fire]',
        description: 'Первый, кто выполнит задание, забирает банк!',
        effect: 'fire',
        missions: [
          {
            id: 'm1',
            title: 'Саппорт года',
            description: 'Выиграй матч в Dota 2 с 0 смертями',
            reward_pts: 200,
            kind: 'game',
          },
          {
            id: 'm2',
            title: 'Мемолог',
            description: 'Отправь мем в чат',
            reward_pts: 50,
            kind: 'auto',
          },
        ],
      },
      attachment_url: null,
      reply_to_id: null,
      expires_at: null,
      edited_at: null,
      created_at: new Date().toISOString(),
      reactions: [],
    };

    const roomMissions: Mission[] = [
      {
        id: 'm1',
        user_id: 'u1',
        room_id: 'room-1',
        code: 'c1',
        title: 'Саппорт года',
        description: 'Выиграй матч в Dota 2 с 0 смертями',
        reward_pts: 200,
        progress: 0,
        target: 1,
        reward_claimed: false,
        completed_at: null,
        mission_date: '2026-12-15',
        kind: 'game',
      },
      {
        id: 'm2',
        user_id: 'u1',
        room_id: 'room-1',
        code: 'c2',
        title: 'Мемолог',
        description: 'Отправь мем в чат',
        reward_pts: 50,
        progress: 1,
        target: 1,
        reward_claimed: true,
        claimed_by_handle: 'neo',
        ai_verdict: 'Отправил мем в чат',
        completed_at: new Date().toISOString(),
        mission_date: '2026-12-15',
        kind: 'auto',
      },
    ];

    render(
      <MessageFeed
        messages={[aiMsg]}
        currentUserId="u1"
        stickers={[]}
        activeAttack={null}
        roomMissions={roomMissions}
        onVerifyMissionScreenshot={async () => {}}
        onClaimMission={async () => {}}
        onReply={() => {}}
        onEditMessage={async () => {}}
        onDeleteMessage={async () => {}}
        onToggleReaction={async () => {}}
        onRespondGameInvite={async () => {}}
      />,
    );

    expect(screen.getByText('Выиграй матч в Dota 2 с 0 смертями')).toBeInTheDocument();
    expect(screen.getByText('[ ПРИКРЕПИТЬ СКРИНШОТ (ИИ) ]')).toBeInTheDocument();
    expect(screen.getByText('[ ПОДТВЕРДИТЬ ]')).toBeInTheDocument();
    expect(screen.getByText('✓ ВЫПОЛНЕНО @neo')).toBeInTheDocument();
    expect(screen.getByText('👑 Гаусс: Отправил мем в чат')).toBeInTheDocument();
  });

  it('shows В ЧАТ button on saved memes in ProfileView', () => {
    const profile: Profile = {
      id: 'u1',
      handle: 'reaktor',
      display_name: 'Reaktor',
      avatar_url: null,
      status: 'online',
      custom_status: null,
      bio: null,
      pts_balance: 500,
      last_daily_claim_at: null,
      active_theme: 'retro-tactile',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const memes: StickerOrMeme[] = [
      {
        id: 'meme-1',
        owner_id: 'u1',
        room_id: null,
        title: 'Топ мем',
        kind: 'meme',
        image_url: 'https://example.com/meme.png',
        is_shared: false,
        created_at: new Date().toISOString(),
      },
    ];

    render(
      <ProfileView
        profile={profile}
        isOwnProfile={true}
        memes={memes}
        quotes={[]}
        stats={{ wins: 1, losses: 0, streak: 1 }}
        onUnpinQuote={async () => {}}
        onSelectFrame={async () => {}}
      />,
    );

    expect(screen.getByText('В ЧАТ')).toBeInTheDocument();
  });
});
