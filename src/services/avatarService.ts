import { requireSupabase } from '../lib/supabase';
import { mapSupabaseErrorToRussian } from '../lib/supabaseErrors';
import type { AvatarHistoryItem } from '../types/domain';

export const AVATAR_RETENTION_DAYS = 30;
export const AVATAR_RETENTION_MS = AVATAR_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export function getAvatarDaysLeft(
  item: Pick<AvatarHistoryItem, 'is_current' | 'deactivated_at'>,
  nowMs: number = Date.now(),
): number | null {
  if (item.is_current || !item.deactivated_at) {
    return null;
  }
  const deactivatedMs = Date.parse(item.deactivated_at);
  if (!Number.isFinite(deactivatedMs)) {
    return AVATAR_RETENTION_DAYS;
  }
  const remainingMs = deactivatedMs + AVATAR_RETENTION_MS - nowMs;
  if (remainingMs <= 0) {
    return 0;
  }
  return Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
}

function extractStoragePathFromPublicUrl(url: string): string | null {
  const marker = '/storage/v1/object/public/avatars/';
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(url.slice(idx + marker.length).split('?')[0]);
}

export const avatarService = {
  async listAvatarHistory(userId: string): Promise<AvatarHistoryItem[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('avatar_history')
      .select('*')
      .eq('user_id', userId)
      .order('is_current', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    const nowMs = Date.now();
    const rows = (data ?? []) as AvatarHistoryItem[];
    const expired: AvatarHistoryItem[] = [];
    const active: AvatarHistoryItem[] = [];

    for (const row of rows) {
      const daysLeft = getAvatarDaysLeft(row, nowMs);
      if (daysLeft !== null && daysLeft <= 0) {
        expired.push(row);
      } else {
        active.push(row);
      }
    }

    if (expired.length > 0) {
      const expiredIds = expired.map((e) => e.id);
      await client.from('avatar_history').delete().in('id', expiredIds);
      const storagePaths = expired
        .map((e) => extractStoragePathFromPublicUrl(e.avatar_url))
        .filter((p): p is string => Boolean(p));
      if (storagePaths.length > 0) {
        await client.storage.from('avatars').remove(storagePaths).catch(() => {});
      }
    }

    return active;
  },

  async recordAvatarChange(userId: string, newAvatarUrl: string): Promise<void> {
    const client = requireSupabase();
    const nowIso = new Date().toISOString();

    await client
      .from('avatar_history')
      .update({ is_current: false, deactivated_at: nowIso })
      .eq('user_id', userId)
      .eq('is_current', true);

    const { data: existing } = await client
      .from('avatar_history')
      .select('id')
      .eq('user_id', userId)
      .eq('avatar_url', newAvatarUrl)
      .maybeSingle();

    if (existing?.id) {
      const { error } = await client
        .from('avatar_history')
        .update({ is_current: true, deactivated_at: null })
        .eq('id', existing.id);
      if (error) throw new Error(mapSupabaseErrorToRussian(error));
      return;
    }

    const { error } = await client.from('avatar_history').insert({
      user_id: userId,
      avatar_url: newAvatarUrl,
      is_current: true,
      deactivated_at: null,
    });
    if (error) throw new Error(mapSupabaseErrorToRussian(error));
  },

  async deleteAvatarHistoryItem(userId: string, item: AvatarHistoryItem): Promise<void> {
    const client = requireSupabase();
    const { error } = await client
      .from('avatar_history')
      .delete()
      .eq('id', item.id)
      .eq('user_id', userId);
    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    const storagePath = extractStoragePathFromPublicUrl(item.avatar_url);
    if (storagePath) {
      await client.storage.from('avatars').remove([storagePath]).catch(() => {});
    }
  },
};
