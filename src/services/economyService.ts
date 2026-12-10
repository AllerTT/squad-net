import { requireSupabase } from '../lib/supabase';
import { mapSupabaseErrorToRussian } from '../lib/supabaseErrors';
import type { Bet, Profile, PtsLedgerEntry, StickerOrMeme } from '../types/domain';

export interface WeeklyStreakOutcome {
  alreadyClaimed: boolean;
  newStreakDays: number;
  newWeekStart: string;
  dailyPts: number;
  weeklyBonusPts: number;
  totalDelta: number;
  isSundayBonus: boolean;
}

export interface TransferValidationResult {
  valid: boolean;
  error?: string;
}

export interface TransferPtsResult {
  sender_balance: number;
  recipient_balance: number;
  amount: number;
  to_user_id: string;
}

export interface AwardPtsResult {
  awarded: boolean;
  delta: number;
  reason?: string;
  recipient_id?: string;
  pts_balance?: number;
}

export interface UserProfileSummary {
  profile: Profile;
  stats: { wins: number; losses: number; streak: number };
  quotes: Array<{ id: string; text: string; author_handle: string }>;
  memes: StickerOrMeme[];
}

function parseIsoDateUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function formatIsoDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getMondayOfWeek(dateStr: string): string {
  const dt = parseIsoDateUtc(dateStr);
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
  const isoDay = day === 0 ? 7 : day;
  dt.setUTCDate(dt.getUTCDate() - (isoDay - 1));
  return formatIsoDateUtc(dt);
}

function getIsoDayOfWeek(dateStr: string): number {
  const day = parseIsoDateUtc(dateStr).getUTCDay();
  return day === 0 ? 7 : day;
}

function isPreviousDay(prevStr: string, todayStr: string): boolean {
  const prevMs = parseIsoDateUtc(prevStr).getTime();
  const todayMs = parseIsoDateUtc(todayStr).getTime();
  return todayMs - prevMs === 86_400_000;
}

/**
 * Pure Mon-Sun weekly streak calculator matching `claim_daily_pts()` SQL logic.
 */
export function computeWeeklyStreakOutcome(
  lastClaimDate: string | null,
  streakDays: number,
  weekStart: string | null,
  today: string,
): WeeklyStreakOutcome {
  const currentMonday = getMondayOfWeek(today);

  if (lastClaimDate === today) {
    return {
      alreadyClaimed: true,
      newStreakDays: streakDays,
      newWeekStart: weekStart ?? currentMonday,
      dailyPts: 0,
      weeklyBonusPts: 0,
      totalDelta: 0,
      isSundayBonus: false,
    };
  }

  const isConsecutiveInSameWeek =
    weekStart === currentMonday &&
    lastClaimDate !== null &&
    isPreviousDay(lastClaimDate, today);

  const newStreakDays = isConsecutiveInSameWeek ? streakDays + 1 : 1;
  const isSundayBonus = getIsoDayOfWeek(today) === 7 && newStreakDays === 7;
  const dailyPts = 100;
  const weeklyBonusPts = isSundayBonus ? 500 : 0;

  return {
    alreadyClaimed: false,
    newStreakDays,
    newWeekStart: currentMonday,
    dailyPts,
    weeklyBonusPts,
    totalDelta: dailyPts + weeklyBonusPts,
    isSundayBonus,
  };
}

/**
 * Client-side validation for P2P PTS transfers.
 */
export function validatePtsTransfer(
  fromUserId: string,
  toUserId: string,
  amount: number,
  senderBalance: number,
): TransferValidationResult {
  if (!toUserId) {
    return { valid: false, error: 'Укажите получателя' };
  }
  if (fromUserId === toUserId) {
    return { valid: false, error: 'Нельзя перевести PTS самому себе' };
  }
  if (!Number.isInteger(amount) || amount <= 0) {
    return { valid: false, error: 'Сумма перевода должна быть положительным целым числом' };
  }
  if (amount > senderBalance) {
    return { valid: false, error: 'Недостаточно PTS на балансе' };
  }
  return { valid: true };
}

export function formatPtsReasonRu(reason: string): string {
  if (!reason) return 'Операция PTS';
  const exactMap: Record<string, string> = {
    starting_bonus: 'Стартовый бонус',
    daily_login: 'Ежедневный вход',
    daily_claim: 'Ежедневная награда',
    weekly_streak_bonus: 'Бонус за неделю Пн–Вс',
    reaction_reward: 'Награда за реакцию',
    reaction_received: 'Награда за реакцию',
    quote_reward: 'Награда за цитату',
    quote_added: 'Награда за цитату',
    party_invite_reward: 'Бонус за сбор пати',
    bet_escrow: 'Ставка в мини-пари',
    bet_lock: 'Ставка в мини-пари',
    bet_win_bonus: 'Бонус за победу в пари',
    bet_win: 'Победа в пари',
    bet_refund: 'Возврат ставки',
    spend: 'Трата PTS',
    transfer_in: 'Входящий перевод PTS',
    transfer_out: 'Перевод PTS другу',
    mission_reward: 'Награда за миссию',
    fullscreen_shout: 'Полноэкранный крик',
    change_neon_color: 'Смена цвета неона',
    admin_adjustment: 'Корректировка баланса',
  };
  if (exactMap[reason]) return exactMap[reason];

  if (reason.startsWith('shop_purchase:')) {
    const itemId = reason.slice('shop_purchase:'.length);
    return `Покупка в магазине (${itemId})`;
  }
  if (reason.startsWith('shop:')) {
    const itemId = reason.slice('shop:'.length);
    return `Покупка в магазине (${itemId})`;
  }
  if (reason.startsWith('change_neon_color:')) {
    const color = reason.slice('change_neon_color:'.length);
    return `Смена цвета неона (${color})`;
  }
  if (reason.startsWith('fullscreen_shout:')) {
    const eff = reason.slice('fullscreen_shout:'.length);
    return `Полноэкранный крик (${eff})`;
  }
  if (reason.startsWith('room_effect:')) {
    const eff = reason.slice('room_effect:'.length);
    return `Сезонный эффект комнаты (${eff})`;
  }
  if (reason.startsWith('penalty:')) {
    const pen = reason.slice('penalty:'.length);
    return `Подкол в чате (${pen})`;
  }
  if (reason.startsWith('chat_action:')) {
    const act = reason.slice('chat_action:'.length);
    return `Спец-эффект чата (${act})`;
  }
  if (reason.startsWith('attack:')) {
    return 'Визуальная атака в чате';
  }
  return reason;
}

export const economyService = {
  async listPtsHistory(userId: string, limit = 30): Promise<PtsLedgerEntry[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('pts_ledger')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return (data ?? []) as PtsLedgerEntry[];
  },
  async transferPts(toUserId: string, amount: number): Promise<TransferPtsResult> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('transfer_pts', {
      p_to_user_id: toUserId,
      p_amount: amount,
    });
    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return data as TransferPtsResult;
  },

  async awardReactionPts(messageId: string): Promise<AwardPtsResult> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('award_reaction_pts', {
      p_message_id: messageId,
    });
    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return data as AwardPtsResult;
  },

  async awardQuotePts(messageId: string): Promise<AwardPtsResult> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('award_quote_pts', {
      p_message_id: messageId,
    });
    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return data as AwardPtsResult;
  },

  async getUserProfileSummary(userId: string, fallbackProfile?: Profile): Promise<UserProfileSummary> {
    const client = requireSupabase();

    const [profileRes, quotesRes, memesRes, betsRes] = await Promise.all([
      client.from('profiles').select('*').eq('id', userId).maybeSingle(),
      client
        .from('profile_quotes')
        .select('id, quote_text, author:profiles!author_id(handle)')
        .eq('profile_id', userId)
        .order('created_at', { ascending: false })
        .limit(10),
      client
        .from('stickers_and_memes')
        .select('*')
        .eq('owner_id', userId)
        .order('created_at', { ascending: false })
        .limit(8),
      client
        .from('bets')
        .select('*')
        .eq('status', 'settled')
        .or(`creator_id.eq.${userId},opponent_id.eq.${userId}`),
    ]);

    const profile = (profileRes.data as Profile | null) ?? fallbackProfile;
    if (!profile) {
      throw new Error('Профиль пользователя не найден');
    }

    const quotes = (quotesRes.data ?? []).map((row) => {
      const authorField = row.author as unknown as
        | { handle?: string }
        | Array<{ handle?: string }>
        | null;
      const handle = Array.isArray(authorField)
        ? authorField[0]?.handle
        : authorField?.handle;
      return {
        id: String(row.id),
        text: String(row.quote_text),
        author_handle: handle || profile.handle,
      };
    });

    const settled = ((betsRes.data ?? []) as Bet[]).sort((a, b) => {
      const ta = Date.parse(a.settled_at ?? a.created_at) || 0;
      const tb = Date.parse(b.settled_at ?? b.created_at) || 0;
      return ta - tb;
    });

    let wins = 0;
    let losses = 0;
    let streak = 0;
    for (const b of settled) {
      if (b.winner_id === userId) {
        wins += 1;
        streak += 1;
      } else if (b.winner_id) {
        losses += 1;
        streak = 0;
      }
    }

    return {
      profile,
      stats: { wins, losses, streak },
      quotes,
      memes: (memesRes.data ?? []) as StickerOrMeme[],
    };
  },
};
