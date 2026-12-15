import { requireSupabase } from '../lib/supabase';
import { mapSupabaseErrorToRussian } from '../lib/supabaseErrors';
import type {
  Bet,
  DailyCoopGame,
  Mission,
  Profile,
  UserGame,
} from '../types/domain';
import { chatService } from './chatService';

const WORKER_URL = (
  (import.meta.env.VITE_WORKER_URL as string | undefined) ?? ''
)
  .trim()
  .replace(/\/+$/, '');

function requireWorkerUrl(): string {
  if (!WORKER_URL) {
    throw new Error(
      'ИИ-сервис не настроен: укажите VITE_WORKER_URL в файле .env',
    );
  }
  return WORKER_URL;
}

async function postWorker<T>(path: string, body: unknown): Promise<T> {
  const baseUrl = requireWorkerUrl();
  const client = requireSupabase();
  const {
    data: { session },
  } = await client.auth.getSession();

  if (!session?.access_token) {
    throw new Error('Требуется авторизация для обращения к ИИ-сервису');
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(body),
  });

  const data = (await res.json().catch(() => null)) as
    | (T & { ok?: boolean; error?: string })
    | null;

  if (!res.ok || !data || data.ok === false) {
    throw new Error(
      data?.error || `Ошибка сервера ИИ (код ${res.status}). Попробуйте позже`,
    );
  }

  return data;
}

export interface GeneratedChallenge {
  title: string;
  description: string;
  difficulty: string;
}

export interface GeneratedEventResult {
  title: string;
  description: string;
  missions: Mission[];
}

export const gamesAiService = {
  async listSquadProfiles(): Promise<Profile[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .order('display_name', { ascending: true });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return (data ?? []) as Profile[];
  },

  async listCompanyGames(): Promise<UserGame[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('user_games')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return (data ?? []) as UserGame[];
  },

  async addManualGame(userId: string, title: string): Promise<UserGame> {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      throw new Error('Введите название игры');
    }

    const client = requireSupabase();
    const { data, error } = await client
      .from('user_games')
      .insert({
        user_id: userId,
        title: cleanTitle,
        platform: 'PC',
        status: 'playing',
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return data as UserGame;
  },

  async removeGame(gameId: string): Promise<void> {
    const client = requireSupabase();
    const { error } = await client
      .from('user_games')
      .delete()
      .eq('id', gameId);

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async syncSteamGames(userId: string, steamId: string): Promise<UserGame[]> {
    const cleanSteamId = steamId.trim();
    if (!/^\d{17}$/.test(cleanSteamId)) {
      throw new Error('Укажите корректный 17-значный SteamID64');
    }

    const payload = await postWorker<{
      games: Array<{
        appid: number;
        title: string;
        hours_played: number;
        cover_url?: string;
      }>;
    }>('/steam/games', { steamId: cleanSteamId });

    const client = requireSupabase();

    // Save steam_id on profile
    await client
      .from('profiles')
      .update({ steam_id: cleanSteamId, updated_at: new Date().toISOString() })
      .eq('id', userId);

    const existing = await this.listCompanyGames();
    const userTitles = new Set(
      existing
        .filter((g) => g.user_id === userId)
        .map((g) => g.title.trim().toLowerCase()),
    );

    const toInsert = payload.games
      .filter((g) => !userTitles.has(g.title.trim().toLowerCase()))
      .slice(0, 50)
      .map((g) => ({
        user_id: userId,
        title: g.title,
        platform: 'Steam',
        status: 'playing' as const,
        hours_played: g.hours_played,
        cover_url: g.cover_url ?? null,
      }));

    if (toInsert.length === 0) {
      return existing.filter((g) => g.user_id === userId);
    }

    const { data, error } = await client
      .from('user_games')
      .insert(toInsert)
      .select('*');

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return (data ?? []) as UserGame[];
  },

  async getDailyCoopGame(): Promise<DailyCoopGame | null> {
    const client = requireSupabase();
    const today = new Date().toISOString().slice(0, 10);

    const { data, error } = await client
      .from('daily_coop_games')
      .select('*')
      .eq('game_date', today)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    if (data) {
      return data as DailyCoopGame;
    }

    const { data: latest, error: latestErr } = await client
      .from('daily_coop_games')
      .select('*')
      .order('game_date', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestErr) {
      throw new Error(mapSupabaseErrorToRussian(latestErr));
    }

    return (latest as DailyCoopGame | null) ?? null;
  },

  async generateDailyCoopGame(): Promise<DailyCoopGame> {
    const res = await postWorker<{
      game: {
        title: string;
        genre: string;
        max_players: number;
        description: string;
        cover_url?: string | null;
      };
    }>('/ai/daily-coop', {});

    const stored = await this.getDailyCoopGame();
    if (stored) {
      return {
        ...stored,
        cover_url: stored.cover_url ?? stored.image_url ?? res.game.cover_url ?? null,
        image_url: stored.image_url ?? res.game.cover_url ?? null,
      };
    }

    return {
      id: `local-${Date.now()}`,
      game_date: new Date().toISOString().slice(0, 10),
      title: res.game.title,
      genre: res.game.genre,
      max_players: res.game.max_players,
      description: res.game.description,
      image_url: res.game.cover_url ?? null,
      cover_url: res.game.cover_url ?? null,
      external_url: null,
      created_at: new Date().toISOString(),
    };
  },

  async askAdvisor(prompt: string, sharedGames: string[]): Promise<string> {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      throw new Error('Введите вопрос для ИИ-советника');
    }

    const res = await postWorker<{ reply: string }>('/ai/advisor', {
      prompt: cleanPrompt,
      sharedGames,
    });
    return res.reply;
  },

  async generateChallenge(
    gameTitle: string,
    playerCount: number,
    conditions: string,
  ): Promise<GeneratedChallenge> {
    const res = await postWorker<{ challenge: GeneratedChallenge }>(
      '/ai/challenge',
      {
        gameTitle,
        playerCount,
        conditions,
      },
    );
    return res.challenge;
  },

  async generateAiEventAndMissions(
    roomId: string | null = null,
  ): Promise<GeneratedEventResult> {
    const client = requireSupabase();
    const { data: sessionData } = await client.auth.getSession();
    let user = sessionData.session?.user ?? null;
    if (!user) {
      const { data: userData } = await client.auth.getUser();
      user = userData.user ?? null;
    }

    if (!user) {
      throw new Error('Требуется авторизация');
    }

    const games = await this.listCompanyGames();
    const titles = Array.from(new Set(games.map((g) => g.title))).slice(0, 12);

    let activePlayingGames: string[] = [];
    try {
      const { data: playingRows } = await client
        .from('profiles')
        .select('playing_game, status')
        .eq('status', 'playing')
        .not('playing_game', 'is', null);
      activePlayingGames = Array.from(
        new Set(
          ((playingRows ?? []) as Array<{ playing_game?: string | null }>)
            .map((r) => r.playing_game?.trim())
            .filter((g): g is string => Boolean(g)),
        ),
      );
    } catch {
      activePlayingGames = [];
    }

    const res = await postWorker<{
      event: {
        title: string;
        description: string;
        effect?: 'fire' | 'neon' | 'glitch' | 'rainbow';
        missions: Array<{
          code: string;
          kind?: 'auto' | 'game';
          auto_rule?: 'send_meme' | 'react_message' | 'start_stream' | 'voice_chat' | null;
          title: string;
          description: string;
          reward_pts: number;
        }>;
      };
    }>('/ai/event', {
      roomId: roomId ?? '',
      sharedGames: titles,
      activePlayingGames,
    });

    const today = new Date().toISOString().slice(0, 10);
    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const missionRows = (res.event.missions ?? []).slice(0, 3).map((m, idx) => ({
      user_id: user.id,
      room_id: roomId || null,
      code: `${(m.code || 'mission').toLowerCase().replace(/[^a-z0-9_]/g, '_')}_${Date.now()}_${idx}`,
      title: m.title?.trim() || 'Секретная миссия',
      description: m.description ?? null,
      reward_pts: Math.max(10, Math.min(200, Number(m.reward_pts) || 50)),
      progress: 0,
      target: 1,
      mission_date: today,
      kind: m.kind === 'auto' ? 'auto' : 'game',
      auto_rule: m.kind === 'auto' ? (m.auto_rule ?? 'send_meme') : null,
      expires_at: expiresAt,
    }));

    let insertedMissions: Mission[] = [];
    if (missionRows.length > 0) {
      const { data, error } = await client
        .from('missions')
        .insert(missionRows)
        .select('*');

      if (error) {
        throw new Error(
          `Не удалось сохранить миссии события: ${mapSupabaseErrorToRussian(error)}`,
        );
      }
      insertedMissions = (data ?? []) as Mission[];
    }

    if (roomId) {
      await chatService.sendMessage({
        roomId,
        senderId: user.id,
        content: `[СОБЫТИЕ ГАУССА] ${res.event.title}: ${res.event.description}`,
        messageType: 'system',
        metadata: {
          kind: 'ai_event',
          title: res.event.title,
          description: res.event.description,
          effect: res.event.effect ?? 'neon',
          expires_at: expiresAt,
          missions: insertedMissions.map((m) => ({
            id: m.id,
            title: m.title,
            description: m.description,
            reward_pts: m.reward_pts,
            kind: m.kind ?? 'game',
            auto_rule: m.auto_rule ?? null,
          })),
        },
      });
    }

    return {
      title: res.event.title,
      description: res.event.description,
      missions: insertedMissions,
    };
  },

  async verifyMissionScreenshot(
    missionTitle: string,
    missionDescription: string,
    file: File,
  ): Promise<{ passed: boolean; confidence: number; reason: string }> {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result ?? '');
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Не удалось прочитать скриншот'));
      reader.readAsDataURL(file);
    });

    return await postWorker<{ passed: boolean; confidence: number; reason: string }>(
      '/ai/verify-mission',
      {
        missionTitle,
        missionDescription,
        imageBase64: base64,
        imageMimeType: file.type || 'image/jpeg',
      },
    );
  },

  async claimRoomMission(
    missionId: string,
    verdict?: string | null,
  ): Promise<{
    claimed: boolean;
    reward_pts?: number;
    new_balance?: number;
    already_claimed_by?: string;
    claimed_by_handle?: string;
  }> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('claim_room_mission', {
      p_mission_id: missionId,
      p_verdict: verdict ?? null,
    });
    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return (data ?? { claimed: false }) as {
      claimed: boolean;
      reward_pts?: number;
      new_balance?: number;
      already_claimed_by?: string;
      claimed_by_handle?: string;
    };
  },

  async listMissions(): Promise<Mission[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('missions')
      .select('*')
      .order('mission_date', { ascending: false });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return (data ?? []) as Mission[];
  },

  async voteMission(missionId: string, approve: boolean): Promise<Mission> {
    const client = requireSupabase();
    const { data: existing, error: fetchErr } = await client
      .from('missions')
      .select('*')
      .eq('id', missionId)
      .single();

    if (fetchErr || !existing) {
      throw new Error(mapSupabaseErrorToRussian(fetchErr));
    }

    const mission = existing as Mission;
    if (mission.reward_claimed || mission.completed_at) {
      return mission;
    }

    const nextProgress = approve
      ? Math.min(mission.target, mission.progress + 1)
      : 0;
    const isCompleted = nextProgress >= mission.target;

    if (isCompleted) {
      const { data: completed, error: rpcErr } = await client.rpc(
        'complete_mission',
        { p_mission_id: missionId },
      );

      if (rpcErr || !completed) {
        throw new Error(mapSupabaseErrorToRussian(rpcErr));
      }

      return completed as Mission;
    }

    const { data: updated, error: updErr } = await client
      .from('missions')
      .update({
        progress: nextProgress,
        completed_at: null,
      })
      .eq('id', missionId)
      .select('*')
      .single();

    if (updErr || !updated) {
      throw new Error(mapSupabaseErrorToRussian(updErr));
    }

    return updated as Mission;
  },

  async listBets(): Promise<Bet[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('bets')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return (data ?? []) as Bet[];
  },

  async createBet(
    roomId: string | null,
    opponentId: string | null,
    condition: string,
    amount: number,
  ): Promise<Bet> {
    const cleanCondition = condition.trim();
    if (!cleanCondition) {
      throw new Error('Укажите условие мини-пари');
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Сумма ставки должна быть больше 0 PTS');
    }

    const client = requireSupabase();
    const { data, error } = await client.rpc('create_bet', {
      p_room_id: roomId,
      p_opponent_id: opponentId,
      p_condition: cleanCondition,
      p_amount: Math.floor(amount),
    });

    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    const bet = data as Bet;

    if (roomId) {
      const {
        data: { user },
      } = await client.auth.getUser();
      if (user) {
        await chatService.sendMessage({
          roomId,
          senderId: user.id,
          content: `[МИНИ-ПАРИ] ${bet.title} • Ставка: ${bet.amount} PTS`,
          messageType: 'bet',
          metadata: {
            kind: 'bet',
            bet_id: bet.id,
            amount: bet.amount,
            title: bet.title,
          },
        });
      }
    }

    return bet;
  },

  async acceptBet(betId: string): Promise<Bet> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('accept_bet', {
      p_bet_id: betId,
    });

    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return data as Bet;
  },

  async settleBet(
    betId: string,
    winnerId: string | null,
  ): Promise<{ status: string; bet_id: string; winner_id?: string; payout?: number }> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('settle_bet', {
      p_bet_id: betId,
      p_winner_id: winnerId,
    });

    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return data as {
      status: string;
      bet_id: string;
      winner_id?: string;
      payout?: number;
    };
  },
};
