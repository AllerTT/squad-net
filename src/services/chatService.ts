import { getAttackById, type ChatAttackDef, type ChatAttackId } from '../lib/chatAttacks';
import { getSessionUserFast, requireSupabase } from '../lib/supabase';
import { mapSupabaseErrorToRussian } from '../lib/supabaseErrors';
import type {
  GameInviteChoice,
  Message,
  MessageReaction,
  MessageType,
  MessageWithMeta,
  Profile,
  Room,
  RoomMember,
  RoomWithMeta,
} from '../types/domain';

export interface SendMessageInput {
  roomId: string;
  senderId: string;
  content?: string | null;
  messageType?: MessageType;
  attachmentUrl?: string | null;
  metadata?: Record<string, unknown>;
  replyToId?: string | null;
}

export interface TypingBroadcastPayload {
  userId: string;
  handle: string;
  isTyping: boolean;
}

export interface AttackBroadcastPayload {
  roomId: string;
  userId: string;
  attackId: ChatAttackId;
  costPts: number;
  triggeredAt: string;
}

export interface RoomSubscriptionHandlers {
  onMessageInsert?: (message: MessageWithMeta) => void;
  onMessageUpdate?: (message: Message) => void;
  onMessageDelete?: (messageId: string) => void;
  onReactionChange?: () => void;
  onTyping?: (payload: TypingBroadcastPayload) => void;
  onAttack?: (payload: AttackBroadcastPayload) => void;
}

interface RawRoomMemberRow {
  room_id: string;
  user_id: string;
  role: 'owner' | 'admin' | 'member';
  last_read_at: string;
  joined_at: string;
  room?: Room | null;
  profile?: Profile | null;
}

export const chatService = {
  async listRooms(userId: string): Promise<RoomWithMeta[]> {
    const client = requireSupabase();

    const { data: myMemberships, error: memErr } = await client
      .from('room_members')
      .select('room_id, user_id, role, last_read_at, joined_at, room:rooms(*)')
      .eq('user_id', userId);

    if (memErr) {
      throw new Error(mapSupabaseErrorToRussian(memErr));
    }

    const rows = (myMemberships ?? []) as unknown as RawRoomMemberRow[];
    const roomIds = rows.map((r) => r.room_id);
    if (roomIds.length === 0) {
      return [];
    }

    const { data: allMembersData, error: allMemErr } = await client
      .from('room_members')
      .select('room_id, user_id, role, last_read_at, joined_at, profile:profiles(*)')
      .in('room_id', roomIds);

    if (allMemErr) {
      throw new Error(mapSupabaseErrorToRussian(allMemErr));
    }

    const membersByRoom = new Map<string, RoomMember[]>();
    for (const m of (allMembersData ?? []) as unknown as RawRoomMemberRow[]) {
      const list = membersByRoom.get(m.room_id) ?? [];
      list.push({
        room_id: m.room_id,
        user_id: m.user_id,
        role: m.role,
        last_read_at: m.last_read_at,
        joined_at: m.joined_at,
        profile: m.profile ?? undefined,
      });
      membersByRoom.set(m.room_id, list);
    }

    const roomsWithMeta: RoomWithMeta[] = await Promise.all(
      rows
        .filter((r) => Boolean(r.room))
        .map(async (r) => {
          const room = r.room!;
          const { count } = await client
            .from('messages')
            .select('id', { count: 'exact', head: true })
            .eq('room_id', room.id)
            .gt('created_at', r.last_read_at)
            .neq('sender_id', userId);

          return {
            ...room,
            unread_count: count ?? 0,
            members: membersByRoom.get(room.id) ?? [],
          };
        }),
    );

    return roomsWithMeta.sort((a, b) => a.created_at.localeCompare(b.created_at));
  },

  async createGroupRoom(
    name: string,
    topic: string,
    memberIds: string[],
  ): Promise<RoomWithMeta> {
    const cleanName = name.trim().replace(/^#+/, '');
    if (!cleanName) {
      throw new Error('Введите название комнаты');
    }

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

    const { data: roomData, error: roomErr } = await client
      .from('rooms')
      .insert({
        name: cleanName,
        type: 'group',
        created_by: user.id,
      })
      .select('*')
      .single();

    if (roomErr || !roomData) {
      throw new Error(mapSupabaseErrorToRussian(roomErr));
    }

    const room = roomData as Room;
    const uniqueInvitees = Array.from(new Set(memberIds.filter((id) => id && id !== user.id)));

    const memberRows = [
      { room_id: room.id, user_id: user.id, role: 'owner' as const },
      ...uniqueInvitees.map((uid) => ({
        room_id: room.id,
        user_id: uid,
        role: 'member' as const,
      })),
    ];

    const { error: membersErr } = await client.from('room_members').insert(memberRows);
    if (membersErr) {
      throw new Error(mapSupabaseErrorToRussian(membersErr));
    }

    if (topic.trim()) {
      await client.from('messages').insert({
        room_id: room.id,
        sender_id: user.id,
        content: `Комната #${cleanName} создана. Тема: ${topic.trim()}`,
        message_type: 'system',
        metadata: { kind: 'room_created', topic: topic.trim() },
      });
    }

    const rooms = await this.listRooms(user.id);
    const created = rooms.find((r) => r.id === room.id);
    if (created) {
      return { ...created, topic: topic.trim() || null };
    }

    return {
      ...room,
      topic: topic.trim() || null,
      unread_count: 0,
      members: [],
    };
  },

  async openOrCreateDm(currentUserId: string, friendId: string): Promise<RoomWithMeta> {
    if (currentUserId === friendId) {
      throw new Error('Нельзя открыть личный чат с самим собой');
    }

    const existingRooms = await this.listRooms(currentUserId);
    const existingDm = existingRooms.find(
      (room) =>
        room.type === 'dm' &&
        room.members.some((m) => m.user_id === friendId) &&
        room.members.some((m) => m.user_id === currentUserId),
    );

    if (existingDm) {
      return existingDm;
    }

    const client = requireSupabase();
    const { data: roomData, error: roomErr } = await client
      .from('rooms')
      .insert({
        name: null,
        type: 'dm',
        created_by: currentUserId,
      })
      .select('*')
      .single();

    if (roomErr || !roomData) {
      throw new Error(mapSupabaseErrorToRussian(roomErr));
    }

    const room = roomData as Room;
    const { error: membersErr } = await client.from('room_members').insert([
      { room_id: room.id, user_id: currentUserId, role: 'owner' },
      { room_id: room.id, user_id: friendId, role: 'member' },
    ]);

    if (membersErr) {
      throw new Error(mapSupabaseErrorToRussian(membersErr));
    }

    const updatedRooms = await this.listRooms(currentUserId);
    return (
      updatedRooms.find((r) => r.id === room.id) ?? {
        ...room,
        unread_count: 0,
        members: [],
      }
    );
  },

  async joinRoomByCode(code: string, userId?: string): Promise<RoomWithMeta> {
    const cleanCode = code.trim();
    if (!cleanCode) {
      throw new Error('Введите код комнаты');
    }

    const client = requireSupabase();
    const { data: roomData, error: rpcErr } = await client.rpc('join_room_by_code', {
      p_code: cleanCode,
    });

    if (rpcErr || !roomData) {
      throw new Error(mapSupabaseErrorToRussian(rpcErr));
    }

    const room = roomData as Room;
    let uid = userId;
    if (!uid) {
      const user = await getSessionUserFast(client);
      uid = user?.id;
    }

    if (uid) {
      const rooms = await this.listRooms(uid);
      const found = rooms.find((r) => r.id === room.id);
      if (found) return found;
    }

    return {
      ...room,
      unread_count: 0,
      members: [],
    };
  },

  async kickRoomMember(roomId: string, targetUserId: string): Promise<void> {
    const client = requireSupabase();
    const { error } = await client
      .from('room_members')
      .delete()
      .eq('room_id', roomId)
      .eq('user_id', targetUserId);

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async addRoomMember(roomId: string, targetUserId: string): Promise<void> {
    const client = requireSupabase();
    const { error } = await client
      .from('room_members')
      .insert({
        room_id: roomId,
        user_id: targetUserId,
        role: 'member',
      });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async leaveRoom(roomId: string, userId: string): Promise<void> {
    const client = requireSupabase();
    const { error: rpcError } = await client.rpc('leave_room_smart', {
      p_room_id: roomId,
    });
    if (!rpcError) {
      return;
    }

    const { error } = await client
      .from('room_members')
      .delete()
      .eq('room_id', roomId)
      .eq('user_id', userId);

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async transferRoomOwnership(roomId: string, newOwnerId: string): Promise<void> {
    const client = requireSupabase();
    const { error } = await client.rpc('transfer_room_ownership', {
      p_room_id: roomId,
      p_new_owner_id: newOwnerId,
    });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async deleteRoom(roomId: string): Promise<void> {
    const client = requireSupabase();
    const { error } = await client.from('rooms').delete().eq('id', roomId);

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async setRoomGaussAuto(roomId: string, enabled: boolean): Promise<void> {
    const client = requireSupabase();
    const { error } = await client
      .from('rooms')
      .update({ gauss_auto_enabled: enabled })
      .eq('id', roomId);

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async touchRoomGaussLastAuto(roomId: string): Promise<void> {
    const client = requireSupabase();
    await client
      .from('rooms')
      .update({ gauss_last_auto_at: new Date().toISOString() })
      .eq('id', roomId);
  },

  async fetchMessages(roomId: string, limit = 100): Promise<MessageWithMeta[]> {
    const client = requireSupabase();

    const { data: msgData, error: msgErr } = await client
      .from('messages')
      .select('*, sender:profiles!sender_id(*)')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (msgErr) {
      throw new Error(mapSupabaseErrorToRussian(msgErr));
    }

    const rawMessages = ((msgData ?? []) as unknown as Array<
      Message & { sender?: Profile | null }
    >).reverse();

    if (rawMessages.length === 0) {
      return [];
    }

    const messageIds = rawMessages.map((m) => m.id);
    const { data: reactData, error: reactErr } = await client
      .from('message_reactions')
      .select('*')
      .in('message_id', messageIds);

    if (reactErr) {
      throw new Error(mapSupabaseErrorToRussian(reactErr));
    }

    const reactionsByMsg = new Map<string, MessageReaction[]>();
    for (const r of (reactData ?? []) as MessageReaction[]) {
      const arr = reactionsByMsg.get(r.message_id) ?? [];
      arr.push(r);
      reactionsByMsg.set(r.message_id, arr);
    }

    const msgMap = new Map<string, Message>();
    for (const m of rawMessages) {
      msgMap.set(m.id, m);
    }

    return rawMessages.map((m) => ({
      ...m,
      sender: m.sender ?? null,
      reactions: reactionsByMsg.get(m.id) ?? [],
      reply_to: m.reply_to_id ? (msgMap.get(m.reply_to_id) ?? null) : null,
    }));
  },

  async sendMessage(input: SendMessageInput): Promise<MessageWithMeta> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('messages')
      .insert({
        room_id: input.roomId,
        sender_id: input.senderId,
        content: input.content ?? null,
        message_type: input.messageType ?? 'text',
        attachment_url: input.attachmentUrl ?? null,
        metadata: input.metadata ?? {},
        reply_to_id: input.replyToId ?? null,
      })
      .select('*, sender:profiles!sender_id(*)')
      .single();

    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    const msg = data as unknown as Message & { sender?: Profile | null };
    let replyTo: (Message & { sender?: Profile | null }) | null = null;
    if (msg.reply_to_id) {
      const { data: parentData } = await client
        .from('messages')
        .select('*, sender:profiles!sender_id(*)')
        .eq('id', msg.reply_to_id)
        .maybeSingle();
      replyTo = (parentData as unknown as (Message & { sender?: Profile | null }) | null) ?? null;
    }

    return {
      ...msg,
      sender: msg.sender ?? null,
      reactions: [],
      reply_to: replyTo,
    };
  },

  async editMessage(messageId: string, content: string): Promise<Message> {
    const trimmed = content.trim();
    if (!trimmed) {
      throw new Error('Сообщение не может быть пустым');
    }

    const client = requireSupabase();
    const { data, error } = await client
      .from('messages')
      .update({
        content: trimmed,
        edited_at: new Date().toISOString(),
      })
      .eq('id', messageId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return data as Message;
  },

  async deleteMessage(messageId: string): Promise<void> {
    const client = requireSupabase();
    const { error } = await client.from('messages').delete().eq('id', messageId);

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async toggleReaction(
    messageId: string,
    userId: string,
    emojiOrSticker: string,
  ): Promise<{ added: boolean }> {
    const client = requireSupabase();

    const { data: existing, error: fetchErr } = await client
      .from('message_reactions')
      .select('id')
      .eq('message_id', messageId)
      .eq('user_id', userId)
      .eq('emoji', emojiOrSticker)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(mapSupabaseErrorToRussian(fetchErr));
    }

    if (existing) {
      const { error: delErr } = await client
        .from('message_reactions')
        .delete()
        .eq('id', existing.id);

      if (delErr) {
        throw new Error(mapSupabaseErrorToRussian(delErr));
      }
      return { added: false };
    }

    const { error: insErr } = await client.from('message_reactions').insert({
      message_id: messageId,
      user_id: userId,
      emoji: emojiOrSticker,
    });

    if (insErr) {
      throw new Error(mapSupabaseErrorToRussian(insErr));
    }

    return { added: true };
  },

  async respondToGameInvite(
    messageId: string,
    _userId: string,
    choice: GameInviteChoice,
  ): Promise<Record<string, unknown>> {
    const client = requireSupabase();

    const { data, error } = await client.rpc('respond_to_game_invite', {
      p_message_id: messageId,
      p_choice: choice,
    });

    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return data as Record<string, unknown>;
  },

  async triggerChatAttack(
    roomId: string,
    userId: string,
    attackId: ChatAttackId,
  ): Promise<{ newBalance: number; attack: ChatAttackDef; message: MessageWithMeta }> {
    const attack = getAttackById(attackId);
    if (!attack) {
      throw new Error('Неизвестная атака на чат');
    }

    const client = requireSupabase();
    const { data: newBalance, error: rpcError } = await client.rpc('spend_pts', {
      amount: attack.costPts,
      reason: `chat_attack_${attack.id}`,
    });

    if (rpcError) {
      throw new Error(mapSupabaseErrorToRussian(rpcError));
    }

    const message = await this.sendMessage({
      roomId,
      senderId: userId,
      content: `[!] АТАКА НА ЧАТ: ${attack.name.toUpperCase()} (-${attack.costPts} PTS)`,
      messageType: 'system',
      metadata: {
        kind: 'chat_attack',
        attack_id: attack.id,
        cost_pts: attack.costPts,
        attacker_id: userId,
      },
    });

    const channel = client.channel(`room:${roomId}`);
    await channel.send({
      type: 'broadcast',
      event: 'chat_attack',
      payload: {
        roomId,
        userId,
        attackId: attack.id,
        costPts: attack.costPts,
        triggeredAt: new Date().toISOString(),
      } satisfies AttackBroadcastPayload,
    });

    return {
      newBalance: Number(newBalance ?? 0),
      attack,
      message,
    };
  },

  async markRoomRead(roomId: string, userId: string): Promise<void> {
    const client = requireSupabase();
    await client
      .from('room_members')
      .update({ last_read_at: new Date().toISOString() })
      .eq('room_id', roomId)
      .eq('user_id', userId);
  },

  async broadcastTyping(roomId: string, userId: string, handle: string, isTyping: boolean): Promise<void> {
    const client = requireSupabase();
    const channel = client.channel(`room:${roomId}`);
    await channel.send({
      type: 'broadcast',
      event: 'typing',
      payload: { userId, handle, isTyping } satisfies TypingBroadcastPayload,
    });
  },

  subscribeToRoom(roomId: string, handlers: RoomSubscriptionHandlers): () => void {
    const client = requireSupabase();
    const channel = client
      .channel(`room:${roomId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          const msg = payload.new as Message;
          void (async () => {
            try {
              const { data } = await client
                .from('messages')
                .select('*, sender:profiles!sender_id(*)')
                .eq('id', msg.id)
                .maybeSingle();

              const hydrated = (data ?? msg) as Message & { sender?: Profile | null };
              let replyTo: Message | null = null;
              if (hydrated.reply_to_id) {
                const { data: replyData } = await client
                  .from('messages')
                  .select('*')
                  .eq('id', hydrated.reply_to_id)
                  .maybeSingle();
                replyTo = (replyData as Message | null) ?? null;
              }

              handlers.onMessageInsert?.({
                ...hydrated,
                sender: hydrated.sender ?? null,
                reactions: [],
                reply_to: replyTo,
              });
            } catch {
              handlers.onMessageInsert?.({
                ...msg,
                sender: null,
                reactions: [],
                reply_to: null,
              });
            }
          })();
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          handlers.onMessageUpdate?.(payload.new as Message);
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'messages',
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          const oldMsg = payload.old as { id?: string };
          if (oldMsg.id) {
            handlers.onMessageDelete?.(oldMsg.id);
          }
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'message_reactions',
        },
        () => {
          handlers.onReactionChange?.();
        },
      )
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        handlers.onTyping?.(payload as TypingBroadcastPayload);
      })
      .on('broadcast', { event: 'chat_attack' }, ({ payload }) => {
        handlers.onAttack?.(payload as AttackBroadcastPayload);
      })
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  },
};
