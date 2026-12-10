import { normalizeHandle } from '../lib/handles';
import { requireSupabase } from '../lib/supabase';
import { mapSupabaseErrorToRussian } from '../lib/supabaseErrors';
import type { Friendship, Profile } from '../types/domain';

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export const friendsService = {
  async searchByHandle(handle: string): Promise<Profile[]> {
    const query = normalizeHandle(handle);
    if (!query) {
      return [];
    }

    const escaped = escapeIlikePattern(query);
    const client = requireSupabase();
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .ilike('handle', `%${escaped}%`)
      .order('handle', { ascending: true })
      .limit(20);

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return (data ?? []) as Profile[];
  },

  async sendFriendRequest(targetUserId: string): Promise<Friendship> {
    const client = requireSupabase();
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser();

    if (authError || !user) {
      throw new Error('Требуется авторизация');
    }

    if (user.id === targetUserId) {
      throw new Error('Нельзя добавить самого себя в друзья');
    }

    const { data, error } = await client
      .from('friendships')
      .insert({
        requester_id: user.id,
        addressee_id: targetUserId,
        status: 'pending',
      })
      .select('*, requester:profiles!requester_id(*), addressee:profiles!addressee_id(*)')
      .single();

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return data as Friendship;
  },

  async respondToRequest(friendshipId: string, accept: boolean): Promise<Friendship | null> {
    const client = requireSupabase();

    if (!accept) {
      const { error } = await client.from('friendships').delete().eq('id', friendshipId);
      if (error) {
        throw new Error(mapSupabaseErrorToRussian(error));
      }
      return null;
    }

    const { data, error } = await client
      .from('friendships')
      .update({
        status: 'accepted',
        updated_at: new Date().toISOString(),
      })
      .eq('id', friendshipId)
      .select('*, requester:profiles!requester_id(*), addressee:profiles!addressee_id(*)')
      .single();

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return data as Friendship;
  },

  async listFriends(userId: string): Promise<Friendship[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('friendships')
      .select('*, requester:profiles!requester_id(*), addressee:profiles!addressee_id(*)')
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
      .order('updated_at', { ascending: false });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return (data ?? []) as Friendship[];
  },

  async removeFriend(friendshipId: string): Promise<void> {
    const client = requireSupabase();
    const { error } = await client.from('friendships').delete().eq('id', friendshipId);
    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async removeFriendByUserId(userId: string, friendUserId: string): Promise<void> {
    const client = requireSupabase();
    const { error } = await client
      .from('friendships')
      .delete()
      .or(
        `and(requester_id.eq.${userId},addressee_id.eq.${friendUserId}),and(requester_id.eq.${friendUserId},addressee_id.eq.${userId})`,
      );
    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },
};
