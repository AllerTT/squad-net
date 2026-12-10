import { isSupabaseConfigured, requireSupabase, supabase } from '../lib/supabase';
import { mapSupabaseErrorToRussian } from '../lib/supabaseErrors';
import type {
  PenaltyType,
  RoomEffect,
  RoomEffectId,
  ShopCategory,
  UserPenalty,
  UserPurchase,
} from '../types/domain';

const ENTRANCE_BANNER_STORAGE_KEY = 'squad_net_entrance_banner_enabled';

export function getEntranceBannerEnabled(): boolean {
  try {
    return localStorage.getItem(ENTRANCE_BANNER_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setEntranceBannerEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ENTRANCE_BANNER_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

export interface RoomShopFxEvent {
  type: 'room_effect' | 'penalty' | 'flip_chat' | 'entrance_banner' | 'fullscreen_shout';
  roomId: string;
  senderId: string;
  senderHandle?: string;
  payload?: Record<string, unknown>;
}

export const shopService = {
  async listMyActivePurchases(userId: string): Promise<UserPurchase[]> {
    if (!isSupabaseConfigured() || !supabase) return [];
    const { data, error } = await supabase
      .from('user_purchases')
      .select('*')
      .eq('user_id', userId)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return (data ?? []) as UserPurchase[];
  },

  async listActivePurchasesForUsers(userIds: string[]): Promise<UserPurchase[]> {
    if (!isSupabaseConfigured() || !supabase || userIds.length === 0) return [];
    const unique = Array.from(new Set(userIds));
    const { data, error } = await supabase
      .from('user_purchases')
      .select('*')
      .in('user_id', unique)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return (data ?? []) as UserPurchase[];
  },

  async purchaseShopItem(input: {
    itemId: string;
    category: ShopCategory;
    cost: number;
    durationSec: number;
    payload?: Record<string, unknown>;
  }): Promise<{ purchase: UserPurchase; newBalance: number | null }> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('purchase_shop_item', {
      p_item_id: input.itemId,
      p_category: input.category,
      p_cost: input.cost,
      p_duration_sec: input.durationSec,
      p_payload: input.payload ?? {},
    });

    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    const purchase = data as UserPurchase;
    const { data: prof } = await client
      .from('profiles')
      .select('pts_balance')
      .eq('id', purchase.user_id)
      .maybeSingle();

    return {
      purchase,
      newBalance: typeof prof?.pts_balance === 'number' ? prof.pts_balance : null,
    };
  },

  async updateCustomTitleText(purchaseId: string, title: string): Promise<UserPurchase> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('update_custom_title_text', {
      p_purchase_id: purchaseId,
      p_title: title,
    });
    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return data as UserPurchase;
  },

  async deactivatePurchase(purchaseId: string): Promise<void> {
    const client = requireSupabase();
    const { error } = await client.rpc('deactivate_user_purchase', {
      p_purchase_id: purchaseId,
    });
    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async changeNeonColor(
    purchaseId: string,
    color: string,
  ): Promise<{ purchase: UserPurchase; newBalance: number | null }> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('change_neon_color', {
      p_purchase_id: purchaseId,
      p_color: color,
    });
    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    const purchase = data as UserPurchase;
    const { data: prof } = await client
      .from('profiles')
      .select('pts_balance')
      .eq('id', purchase.user_id)
      .maybeSingle();

    return {
      purchase,
      newBalance: typeof prof?.pts_balance === 'number' ? prof.pts_balance : null,
    };
  },

  async sendFullscreenShout(input: {
    roomId: string;
    text: string;
    effect: 'fire' | 'water' | 'smoke';
    sound: string;
  }): Promise<number> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('send_fullscreen_shout', {
      p_room_id: input.roomId,
      p_text: input.text,
      p_effect: input.effect,
      p_sound: input.sound,
    });
    if (error || typeof data !== 'number') {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return data;
  },

  async listActiveRoomEffects(roomId: string): Promise<RoomEffect[]> {
    if (!isSupabaseConfigured() || !supabase) return [];
    const { data, error } = await supabase
      .from('room_effects')
      .select('*')
      .eq('room_id', roomId)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return (data ?? []) as RoomEffect[];
  },

  async applyRoomEffect(
    roomId: string,
    effectId: RoomEffectId,
    cost: number,
    durationSec = 86400,
  ): Promise<{ effect: RoomEffect; newBalance: number | null }> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('apply_room_effect', {
      p_room_id: roomId,
      p_effect_id: effectId,
      p_cost: cost,
      p_duration_sec: durationSec,
    });

    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    const effect = data as RoomEffect;
    let newBalance: number | null = null;
    if (effect.applied_by) {
      const { data: prof } = await client
        .from('profiles')
        .select('pts_balance')
        .eq('id', effect.applied_by)
        .maybeSingle();
      if (typeof prof?.pts_balance === 'number') {
        newBalance = prof.pts_balance;
      }
    }

    return { effect, newBalance };
  },

  async listActivePenalties(params: {
    roomId?: string;
    targetUserId?: string;
  }): Promise<UserPenalty[]> {
    if (!isSupabaseConfigured() || !supabase) return [];
    let query = supabase
      .from('user_penalties')
      .select('*')
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });

    if (params.roomId) {
      query = query.eq('room_id', params.roomId);
    }
    if (params.targetUserId) {
      query = query.eq('target_user_id', params.targetUserId);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return (data ?? []) as UserPenalty[];
  },

  async applyUserPenalty(input: {
    targetUserId: string;
    roomId: string | null;
    penaltyType: PenaltyType;
    cost: number;
    durationSec: number;
    payload?: Record<string, unknown>;
  }): Promise<{ penalty: UserPenalty; newBalance: number | null }> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('apply_user_penalty', {
      p_target_user_id: input.targetUserId,
      p_room_id: input.roomId,
      p_penalty_type: input.penaltyType,
      p_cost: input.cost,
      p_duration_sec: input.durationSec,
      p_payload: input.payload ?? {},
    });

    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    const penalty = data as UserPenalty;
    let newBalance: number | null = null;
    if (penalty.applied_by) {
      const { data: prof } = await client
        .from('profiles')
        .select('pts_balance')
        .eq('id', penalty.applied_by)
        .maybeSingle();
      if (typeof prof?.pts_balance === 'number') {
        newBalance = prof.pts_balance;
      }
    }

    return { penalty, newBalance };
  },

  async spendPtsForChatAction(amount: number, reason: string): Promise<number> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('spend_pts', {
      amount,
      reason,
    });

    if (error || typeof data !== 'number') {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return data;
  },

  async broadcastRoomFx(event: RoomShopFxEvent): Promise<void> {
    if (!isSupabaseConfigured() || !supabase) return;
    const channel = supabase.channel(`room-shop-fx:${event.roomId}`);
    await channel.send({
      type: 'broadcast',
      event: 'shop_fx',
      payload: event,
    });
  },

  subscribeRoomFx(
    roomId: string,
    onEvent: (event: RoomShopFxEvent) => void,
  ): () => void {
    if (!isSupabaseConfigured() || !supabase) return () => {};
    const channel = supabase
      .channel(`room-shop-fx:${roomId}`)
      .on('broadcast', { event: 'shop_fx' }, (msg) => {
        if (msg.payload) {
          onEvent(msg.payload as RoomShopFxEvent);
        }
      })
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  },
};
