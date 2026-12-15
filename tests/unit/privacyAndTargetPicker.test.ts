import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { callFreeAiWithFallback } from '../../worker/src/aiProviders';
import { fetchSteamCoverUrl, handleSteamGames } from '../../worker/src/index';
import { CreateBetModal } from '../../src/components/games/CreateBetModal';
import { GamesAiView } from '../../src/components/games/GamesAiView';
import { chatService } from '../../src/services/chatService';
import { friendsService } from '../../src/services/friendsService';
import { gamesAiService } from '../../src/services/gamesAiService';
import { shopService } from '../../src/services/shopService';
import type { Profile, RoomWithMeta } from '../../src/types/domain';

const mockProfile1: Profile = {
  id: 'u1',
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
  active_frame: null,
  active_title: null,
  steam_id: null,
  created_at: '2025-01-01T00:00:00Z',
  updated_at: '2025-01-01T00:00:00Z',
};

const mockFriend: Profile = {
  ...mockProfile1,
  id: 'u2',
  handle: 'neo',
  display_name: 'NEO',
};

const mockRoom: RoomWithMeta = {
  id: 'room-1',
  name: 'general',
  type: 'group',
  created_by: 'u1',
  avatar_url: null,
  created_at: '2025-01-01T00:00:00Z',
  unread_count: 0,
  members: [],
};

describe('005_privacy_and_fixes.sql migration', () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/005_privacy_and_fixes.sql'),
    'utf8',
  );

  it('restricts user_games and tracks SELECT policies to accepted friends', () => {
    expect(sql).toContain('drop policy if exists "user_games_select_authenticated" on public.user_games');
    expect(sql).toContain('create policy "user_games_select_own_or_friends"');
    expect(sql).toContain("f.status = 'accepted'");

    expect(sql).toContain('drop policy if exists "tracks_select_public_or_own" on public.tracks');
    expect(sql).toContain('create policy "tracks_select_own_or_friends"');
    expect(sql).toContain('is_public = true');
  });

  it('adds room_members and friendships to supabase_realtime idempotently', () => {
    expect(sql).toContain('alter publication supabase_realtime add table public.room_members');
    expect(sql).toContain('alter publication supabase_realtime add table public.friendships');
    expect(sql).toContain('when duplicate_object then null');
  });
});

describe('Worker AI & Steam fixes', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('uses gemini-3-flash-preview first and 12s timeout in aiProviders.ts', async () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'worker/src/aiProviders.ts'),
      'utf8',
    );
    expect(src).toContain("AbortSignal.timeout(12000)");

    const calledUrls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calledUrls.push(String(input));
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'ok' }] } }],
        }),
        { status: 200 },
      );
    });

    const res = await callFreeAiWithFallback(
      { prompt: 'hi' },
      { GEMINI_API_KEY: 'test-key' },
      fetchMock as unknown as typeof fetch,
    );
    expect(res.provider).toBe('gemini');
    expect(calledUrls[0]).toContain('/models/gemini-3-flash-preview:generateContent');
  });

  it('fetchSteamCoverUrl cleans title, searches cc=ru and cc=us, and returns fastly header.jpg', async () => {
    const requestedUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('term=Lethal%20Company&') && url.includes('cc=us')) {
        return new Response(JSON.stringify({ items: [{ id: 1966720 }] }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const cover = await fetchSteamCoverUrl('Lethal Company: Dark Edition (2024)');
    expect(cover).toBe(
      'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1966720/header.jpg',
    );
    expect(requestedUrls.some((u) => u.includes('cc=ru'))).toBe(true);
    expect(requestedUrls.some((u) => u.includes('cc=us'))).toBe(true);
  });

  it('handleSteamGames falls back to GetRecentlyPlayedGames when GetOwnedGames is empty', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('GetOwnedGames')) {
        return new Response(JSON.stringify({ response: {} }), { status: 200 });
      }
      if (url.includes('GetRecentlyPlayedGames')) {
        return new Response(
          JSON.stringify({
            response: {
              games: [{ appid: 730, name: 'Counter-Strike 2', playtime_forever: 120 }],
            },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await handleSteamGames('76561198000000000', {
      STEAM_API_KEY: 'steam-key',
    });
    const body = (await res.json()) as { ok: boolean; games: Array<{ appid: number }> };
    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.games[0].appid).toBe(730);
  });

  it('handleSteamGames distinguishes hidden Game Details vs hidden Steam profile', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('GetPlayerSummaries')) {
        return new Response(
          JSON.stringify({ response: { players: [{ communityvisibilitystate: 3 }] } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ response: {} }), { status: 200 });
    }) as unknown as typeof fetch;

    const publicRes = await handleSteamGames('76561198000000000', {
      STEAM_API_KEY: 'steam-key',
    });
    const publicBody = (await publicRes.json()) as { error: string };
    expect(publicRes.status).toBe(403);
    expect(publicBody.error).toContain('Доступ к игровой информации');

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('GetPlayerSummaries')) {
        return new Response(
          JSON.stringify({ response: { players: [{ communityvisibilitystate: 1 }] } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ response: {} }), { status: 200 });
    }) as unknown as typeof fetch;

    const privateRes = await handleSteamGames('76561198000000000', {
      STEAM_API_KEY: 'steam-key',
    });
    const privateBody = (await privateRes.json()) as { error: string };
    expect(privateRes.status).toBe(403);
    expect(privateBody.error).toContain('Профиль Steam скрыт');
  });
});

describe('CreateBetModal & GamesAiView Recipient Picker', () => {
  beforeEach(() => {
    vi.spyOn(gamesAiService, 'listSquadProfiles').mockResolvedValue([mockProfile1, mockFriend]);
    vi.spyOn(gamesAiService, 'listCompanyGames').mockResolvedValue([]);
    vi.spyOn(gamesAiService, 'getDailyCoopGame').mockResolvedValue(null);
    vi.spyOn(gamesAiService, 'listMissions').mockResolvedValue([]);
    vi.spyOn(gamesAiService, 'listBets').mockResolvedValue([]);
    vi.spyOn(chatService, 'listRooms').mockResolvedValue([mockRoom]);
    vi.spyOn(friendsService, 'listFriends').mockResolvedValue([
      {
        id: 'f-1',
        requester_id: 'u1',
        addressee_id: 'u2',
        status: 'accepted',
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        requester: mockProfile1,
        addressee: mockFriend,
      },
    ]);
    vi.spyOn(shopService, 'listMyActivePurchases').mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('CreateBetModal allows selecting a room or friend DM target', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      React.createElement(CreateBetModal, {
        isOpen: true,
        onClose: vi.fn(),
        profiles: [mockProfile1, mockFriend],
        rooms: [mockRoom],
        friends: [mockFriend],
        defaultRoomId: null,
        currentUserId: 'u1',
        userBalancePts: 500,
        onSubmit,
      }),
    );

    const selectEl = screen.getByLabelText('Куда отправить пари') as HTMLSelectElement;
    expect(selectEl.value).toBe('');

    fireEvent.change(screen.getByPlaceholderText(/упадёт первым/i), {
      target: { value: 'Кто первый умрёт' },
    });
    fireEvent.change(screen.getByLabelText('Куда отправить пари'), {
      target: { value: 'dm:u2' },
    });
    fireEvent.click(screen.getByText('[ ЗАКЛЮЧИТЬ ПАРИ ]'));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        opponentId: null,
        condition: 'Кто первый умрёт',
        amount: 50,
        targetRoomId: null,
        targetFriendId: 'u2',
      });
    });
  });

  it('CreateBetModal falls back to none when defaultRoomId is not a group room', () => {
    render(
      React.createElement(CreateBetModal, {
        isOpen: true,
        onClose: vi.fn(),
        profiles: [mockProfile1, mockFriend],
        rooms: [mockRoom],
        friends: [mockFriend],
        defaultRoomId: 'dm-room-99',
        currentUserId: 'u1',
        userBalancePts: 500,
        onSubmit: vi.fn(),
      }),
    );

    const selectEl = screen.getByLabelText('Куда отправить пари') as HTMLSelectElement;
    expect(selectEl.value).toBe('');
  });

  it('GamesAiView excludes non-friends from ОТРЯД ОНЛАЙН, renders fallback Lethal Company cover, and opens Recipient Picker', async () => {
    const stranger: Profile = {
      ...mockProfile1,
      id: 'u3',
      handle: 'stranger',
      display_name: 'STRANGER',
    };
    vi.spyOn(gamesAiService, 'listSquadProfiles').mockResolvedValue([
      mockProfile1,
      mockFriend,
      stranger,
    ]);
    const openDmSpy = vi
      .spyOn(chatService, 'openOrCreateDm')
      .mockResolvedValue({ ...mockRoom, id: 'dm-room-1', type: 'dm', name: null });
    const eventSpy = vi
      .spyOn(gamesAiService, 'generateAiEventAndMissions')
      .mockResolvedValue({
        title: 'Ночной рейд',
        description: 'Соберите квоту',
        missions: [],
      });

    render(
      React.createElement(GamesAiView, {
        currentUserId: 'u1',
        currentUserProfile: mockProfile1,
        activeRoomId: null,
      }),
    );

    const img = await screen.findByAltText('Lethal Company');
    expect(img.getAttribute('src')).toBe(
      'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1966720/header.jpg',
    );
    expect(screen.getByText('ОТРЯД ОНЛАЙН (2/2)')).toBeTruthy();
    expect(screen.queryByText('@stranger')).toBeNull();

    // Daily Co-op opens Recipient Picker
    fireEvent.click(screen.getByText('[ ЗАПУСТИТЬ / ГОЛОСОВАТЬ ]'));
    expect(screen.getByText('КУДА ОТПРАВИТЬ ИНВАЙТ')).toBeTruthy();
    expect(screen.getByText('#general')).toBeTruthy();
    expect(screen.getByText('NEO')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Закрыть выбор получателя'));

    // AI Event opens Recipient Picker even without activeRoomId
    fireEvent.click(screen.getByText('[ + СОБЫТИЕ ГАУССА ]'));
    expect(screen.getByText('КУДА ОТПРАВИТЬ СОБЫТИЕ ГАУССА')).toBeTruthy();
    fireEvent.click(screen.getByText('NEO'));

    await waitFor(() => {
      expect(openDmSpy).toHaveBeenCalledWith('u1', 'u2');
      expect(eventSpy).toHaveBeenCalledWith('dm-room-1');
    });
  });
});
