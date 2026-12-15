import { clearAuthSession } from '../lib/appConfig';
import { handleToSyntheticEmail, validateHandle } from '../lib/handles';
import { isSupabaseConfigured, requireSupabase, supabase } from '../lib/supabase';
import { mapSupabaseErrorToRussian } from '../lib/supabaseErrors';
import type { Profile, UserStatus } from '../types/domain';

export interface DailyClaimResult {
  pts_balance: number;
  delta: number;
  last_daily_claim_at: string | null;
  already_claimed?: boolean;
  daily_streak_days?: number;
  streak_week_start?: string | null;
  last_claim_date?: string | null;
  weekly_bonus_awarded?: boolean;
}

export const authService = {
  async register(
    handle: string,
    password: string,
    displayName: string,
    inviteCode?: string,
  ): Promise<Profile> {
    const validation = validateHandle(handle);
    if (!validation.valid) {
      throw new Error(validation.error ?? 'Некорректный @ID');
    }

    const requiredInvite = (import.meta.env.VITE_INVITE_CODE as string | undefined)?.trim();
    if (requiredInvite && inviteCode?.trim() !== requiredInvite) {
      throw new Error('Неверный инвайт-код');
    }

    if (!password || password.length < 6) {
      throw new Error('Пароль должен содержать минимум 6 символов');
    }

    const client = requireSupabase();
    const cleanName = displayName.trim() || `@${validation.normalized}`;
    const email = handleToSyntheticEmail(validation.normalized);

    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: {
          handle: validation.normalized,
          display_name: cleanName,
        },
      },
    });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    if (!data.user) {
      throw new Error('Не удалось создать учётную запись');
    }

    const { data: profile, error: profileError } = await client
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .single();

    if (profileError || !profile) {
      throw new Error(
        profileError ? mapSupabaseErrorToRussian(profileError) : 'Профиль не найден после регистрации',
      );
    }

    return profile as Profile;
  },

  async login(handle: string, password: string): Promise<Profile> {
    const validation = validateHandle(handle);
    if (!validation.valid) {
      throw new Error(validation.error ?? 'Некорректный @ID');
    }

    const client = requireSupabase();
    const email = handleToSyntheticEmail(validation.normalized);

    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    if (!data.user) {
      throw new Error('Не удалось выполнить вход');
    }

    const { data: profile, error: profileError } = await client
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .single();

    if (profileError || !profile) {
      throw new Error(profileError ? mapSupabaseErrorToRussian(profileError) : 'Профиль не найден');
    }

    const typedProfile = profile as Profile;
    if (typedProfile.status === 'offline') {
      try {
        await authService.updateStatus('online', typedProfile.id);
        return { ...typedProfile, status: 'online' };
      } catch {
        // Non-fatal status restore error
      }
    }

    return typedProfile;
  },

  async updateStatus(status: UserStatus, userId?: string): Promise<void> {
    if (!isSupabaseConfigured() || !supabase) {
      return;
    }
    let targetUserId = userId;
    if (!targetUserId) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      targetUserId = user?.id;
    }
    if (!targetUserId) {
      return;
    }

    const dbStatus = status === 'invisible' ? 'offline' : status;
    const { error } = await supabase
      .from('profiles')
      .update({
        status: dbStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', targetUserId);

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async updatePlayingGame(playingGame: string | null, userId?: string): Promise<void> {
    if (!isSupabaseConfigured() || !supabase) {
      return;
    }
    let targetUserId = userId;
    if (!targetUserId) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      targetUserId = user?.id;
    }
    if (!targetUserId) {
      return;
    }

    const cleanGame = playingGame?.trim() || null;
    const patch: Record<string, unknown> = {
      playing_game: cleanGame,
      updated_at: new Date().toISOString(),
    };
    if (cleanGame) {
      patch.status = 'playing';
    }

    const { error } = await supabase
      .from('profiles')
      .update(patch)
      .eq('id', targetUserId);

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  markOfflineKeepalive(userId: string, accessToken?: string | null): void {
    const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
    const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();
    if (!url || !anonKey || !userId || typeof fetch !== 'function') return;

    const cleanBase = url.replace(/\/+$/, '');
    const token = accessToken?.trim() || anonKey;
    try {
      void fetch(`${cleanBase}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        keepalive: true,
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          status: 'offline',
          playing_game: null,
          updated_at: new Date().toISOString(),
        }),
      });
    } catch {
      // Best-effort keepalive
    }
  },

  async logout(): Promise<void> {
    await clearAuthSession();
    if (!isSupabaseConfigured() || !supabase) {
      return;
    }
    try {
      await authService.updateStatus('offline');
    } catch {
      // Best-effort offline status update on logout
    }
    const { error } = await supabase.auth.signOut();
    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async getCurrentProfile(): Promise<Profile | null> {
    if (!isSupabaseConfigured() || !supabase) {
      return null;
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return null;
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError) {
      throw new Error(mapSupabaseErrorToRussian(profileError));
    }

    return (profile as Profile | null) ?? null;
  },

  async claimDailyPts(): Promise<DailyClaimResult> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('claim_daily_pts');
    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return data as DailyClaimResult;
  },
};
