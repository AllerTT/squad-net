import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Check,
  Copy,
  Gamepad2,
  ImagePlus,
  Mic,
  Send,
  ShoppingBag,
  Smile,
  Sparkles,
  Square,
  X,
  Zap,
} from 'lucide-react';
import {
  ATTACK_CATALOG,
  canTriggerAttack,
  getAttackById,
  playHornSfx,
  type ChatAttackId,
} from '../../lib/chatAttacks';
import { createMediaExpiresAt } from '../../lib/imageCompression';
import { isAudioFile, isImageOrGifFile } from '../../lib/linkify';
import {
  doesMessageMentionUser,
  filterMentionSuggestions,
  getActiveMentionQuery,
  type MentionCandidate,
} from '../../lib/mentions';
import { triggerSquadNotification } from '../../lib/notificationSounds';
import { playSoundEvent } from '../../lib/soundSystem';
import { chatService } from '../../services/chatService';
import { economyService } from '../../services/economyService';
import { friendsService } from '../../services/friendsService';
import { memeService } from '../../services/memeService';
import { getEntranceBannerEnabled, shopService } from '../../services/shopService';
import { getActivePurchaseByCategory, isPurchaseActive } from '../../lib/shopCatalog';
import { requireSupabase, supabase } from '../../lib/supabase';
import { mapSupabaseErrorToRussian } from '../../lib/supabaseErrors';
import type {
  Friendship,
  GameInviteChoice,
  MessageWithMeta,
  Profile,
  RoomEffect,
  RoomWithMeta,
  StickerOrMeme,
  UserPenalty,
  UserPurchase,
} from '../../types/domain';
import { AddFriendModal } from '../friends/AddFriendModal';
import { UserProfileModal } from '../profile/UserProfileModal';
import { ShopModal } from '../shop/ShopModal';
import { CreateRoomModal } from './CreateRoomModal';
import {
  FullscreenShoutOverlay,
  type FullscreenShoutPayload,
} from './FullscreenShoutOverlay';
import { MessageFeed } from './MessageFeed';
import { QuickMemeMaker } from './QuickMemeMaker';
import { RoomEffectsOverlay } from './RoomEffectsOverlay';
import { RoomList } from './RoomList';

export interface ChatsViewProps {
  currentUser: Profile;
  disableVisualAttacks?: boolean;
  streamerMode?: boolean;
  disabledEffectIds?: string[];
  purchasesRefreshKey?: number;
  onBalanceChange?: (newBalance: number) => void;
  onPurchaseSync?: () => void;
  onToggleEffectDisabled?: (purchaseId: string) => void;
  onPurchaseUpdated?: (purchase: UserPurchase) => void;
  onPurchaseDeactivated?: (purchaseId: string) => void;
  onUnreadChange?: (totalUnread: number) => void;
  onActiveRoomChange?: (roomId: string) => void;
  onQuotePinned?: () => void;
  onMemeSaved?: () => void;
  onLobbyStatsChange?: (onlineCount: number, lobbyCapacity: number) => void;
}

export function ChatsView({
  currentUser,
  disableVisualAttacks = false,
  streamerMode = false,
  disabledEffectIds = [],
  purchasesRefreshKey = 0,
  onBalanceChange,
  onPurchaseSync,
  onToggleEffectDisabled,
  onPurchaseUpdated,
  onPurchaseDeactivated,
  onUnreadChange,
  onActiveRoomChange,
  onQuotePinned,
  onMemeSaved,
  onLobbyStatsChange,
}: ChatsViewProps) {
  const [friends, setFriends] = useState<Profile[]>([]);
  const [pendingFriendships, setPendingFriendships] = useState<Friendship[]>([]);
  const [rooms, setRooms] = useState<RoomWithMeta[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageWithMeta[]>([]);
  const [stickersAndMemes, setStickersAndMemes] = useState<StickerOrMeme[]>([]);

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<MessageWithMeta | null>(null);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [activeAttack, setActiveAttack] = useState<ChatAttackId | null>(null);

  const [isMemeMakerOpen, setIsMemeMakerOpen] = useState(false);
  const [isStickerPickerOpen, setIsStickerPickerOpen] = useState(false);
  const [isAttackMenuOpen, setIsAttackMenuOpen] = useState(false);
  const [isShopOpen, setIsShopOpen] = useState(false);
  const [isCreateRoomOpen, setIsCreateRoomOpen] = useState(false);
  const [isAddFriendOpen, setIsAddFriendOpen] = useState(false);
  const [selectedProfileUser, setSelectedProfileUser] = useState<Profile | null>(null);

  const [roomPurchases, setRoomPurchases] = useState<UserPurchase[]>([]);
  const [roomEffects, setRoomEffects] = useState<RoomEffect[]>([]);
  const [roomPenalties, setRoomPenalties] = useState<UserPenalty[]>([]);
  const [isChatFlipped, setIsChatFlipped] = useState(false);
  const [entranceNotice, setEntranceNotice] = useState<string | null>(null);
  const [activeShout, setActiveShout] = useState<FullscreenShoutPayload | null>(null);
  const [penaltyNowMs, setPenaltyNowMs] = useState(() => Date.now());
  const announcedRoomsRef = useRef<Set<string>>(new Set());
  const flipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [ptsBalance, setPtsBalance] = useState(currentUser.pts_balance);
  const [error, setError] = useState<string | null>(null);
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const dragCounterRef = useRef(0);

  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceElapsedSec, setVoiceElapsedSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const voiceStartMsRef = useRef<number>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerInputRef = useRef<HTMLInputElement | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionDismissed, setMentionDismissed] = useState(false);
  const attackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingThrottleRef = useRef<number>(0);
  const typingTimeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const roomsRef = useRef<RoomWithMeta[]>(rooms);
  const activeRoomIdRef = useRef<string | null>(activeRoomId);

  useEffect(() => {
    roomsRef.current = rooms;
  }, [rooms]);

  useEffect(() => {
    activeRoomIdRef.current = activeRoomId;
  }, [activeRoomId]);

  const notifyForIncomingMessage = useCallback(
    (msg: MessageWithMeta, room: RoomWithMeta | null | undefined) => {
      if (msg.sender_id === currentUser.id) return;

      const isDm = room?.type === 'dm';
      const isGameInvite = msg.metadata?.kind === 'game_invite';
      const isMention = doesMessageMentionUser(msg.content, currentUser.handle);

      if (!isDm && !isGameInvite && !isMention) return;

      const senderLabel = msg.sender?.handle ? `@${msg.sender.handle}` : 'Отряд';
      const preview = (msg.content ?? '').trim().slice(0, 120);

      if (isGameInvite) {
        const gameTitle =
          typeof msg.metadata?.game_title === 'string' && msg.metadata.game_title.trim()
            ? msg.metadata.game_title.trim()
            : 'совместную игру';
        triggerSquadNotification({
          title: `Игровое приглашение (${senderLabel})`,
          body: `Приглашение в ${gameTitle}`,
        });
        return;
      }

      if (isDm) {
        triggerSquadNotification({
          title: `Личное сообщение от ${senderLabel}`,
          body: preview || 'Новое сообщение',
        });
        return;
      }

      triggerSquadNotification({
        title: `Упоминание в ${room?.name ? `#${room.name}` : 'чате'}`,
        body: preview ? `${senderLabel}: ${preview}` : `${senderLabel} упомянул(а) вас`,
      });
    },
    [currentUser.handle, currentUser.id],
  );

  useEffect(() => {
    setPtsBalance(currentUser.pts_balance);
  }, [currentUser.pts_balance]);

  const loadInitialData = useCallback(async () => {
    try {
      const [friendships, roomList, media] = await Promise.all([
        friendsService.listFriends(currentUser.id),
        chatService.listRooms(currentUser.id),
        memeService.listStickersAndMemes(),
      ]);

      const acceptedFriends = friendships
        .filter((f) => f.status === 'accepted')
        .map((f) => (f.requester_id === currentUser.id ? f.addressee : f.requester))
        .filter((p): p is Profile => Boolean(p));

      setFriends(acceptedFriends);
      setPendingFriendships(friendships.filter((f) => f.status === 'pending'));
      setRooms(roomList);
      setStickersAndMemes(media);

      if (roomList.length > 0) {
        setActiveRoomId((prev) => prev ?? roomList[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить чаты');
    }
  }, [currentUser.id]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    const total = rooms.reduce((sum, r) => sum + r.unread_count, 0);
    onUnreadChange?.(total);
  }, [rooms, onUnreadChange]);

  useEffect(() => {
    if (activeRoomId) {
      onActiveRoomChange?.(activeRoomId);
    }
  }, [activeRoomId, onActiveRoomChange]);

  const loadMessages = useCallback(async (roomId: string) => {
    try {
      const list = await chatService.fetchMessages(roomId);
      setMessages(list);
      await chatService.markRoomRead(roomId, currentUser.id);
      setRooms((prev) =>
        prev.map((r) => (r.id === roomId ? { ...r, unread_count: 0 } : r)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить сообщения');
    }
  }, [currentUser.id]);

  const triggerVisualOrAudioAttack = useCallback((attackId: ChatAttackId) => {
    const def = getAttackById(attackId);
    if (!def) return;

    if (attackId === 'sfx_horn') {
      playHornSfx();
    }

    setActiveAttack(attackId);
    if (attackTimerRef.current) {
      clearTimeout(attackTimerRef.current);
    }
    attackTimerRef.current = setTimeout(() => {
      setActiveAttack(null);
    }, def.durationMs);
  }, []);

  useEffect(() => {
    if (!activeRoomId) {
      setMessages([]);
      return;
    }

    void loadMessages(activeRoomId);

    const unsubscribe = chatService.subscribeToRoom(activeRoomId, {
      onMessageInsert: (msg) => {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          const hydratedReply =
            msg.reply_to ??
            (msg.reply_to_id ? (prev.find((m) => m.id === msg.reply_to_id) ?? null) : null);
          return [...prev, { ...msg, reply_to: hydratedReply }];
        });
        const currentRoom = roomsRef.current.find((r) => r.id === activeRoomId);
        if (msg.sender_id !== currentUser.id) {
          playSoundEvent('receive');
        }
        notifyForIncomingMessage(msg, currentRoom);
        void chatService.markRoomRead(activeRoomId, currentUser.id);
      },
      onMessageUpdate: (updated) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)),
        );
      },
      onMessageDelete: (deletedId) => {
        setMessages((prev) => prev.filter((m) => m.id !== deletedId));
      },
      onReactionChange: () => {
        void loadMessages(activeRoomId);
      },
      onTyping: (payload) => {
        if (payload.userId === currentUser.id) return;
        const existingTimer = typingTimeoutsRef.current.get(payload.userId);
        if (existingTimer) {
          clearTimeout(existingTimer);
          typingTimeoutsRef.current.delete(payload.userId);
        }

        if (!payload.isTyping) {
          setTypingUsers((prev) => {
            if (!(payload.userId in prev)) return prev;
            const next = { ...prev };
            delete next[payload.userId];
            return next;
          });
          return;
        }

        setTypingUsers((prev) => ({ ...prev, [payload.userId]: payload.handle }));
        const timer = setTimeout(() => {
          typingTimeoutsRef.current.delete(payload.userId);
          setTypingUsers((prev) => {
            if (!(payload.userId in prev)) return prev;
            const next = { ...prev };
            delete next[payload.userId];
            return next;
          });
        }, 4000);
        typingTimeoutsRef.current.set(payload.userId, timer);
      },
      onAttack: (payload) => {
        triggerVisualOrAudioAttack(payload.attackId);
      },
    });

    const typingTimers = typingTimeoutsRef.current;
    return () => {
      unsubscribe();
      for (const timer of typingTimers.values()) {
        clearTimeout(timer);
      }
      typingTimers.clear();
      setTypingUsers({});
    };
  }, [activeRoomId, currentUser.id, loadMessages, notifyForIncomingMessage, triggerVisualOrAudioAttack]);

  // Background notifications for messages in non-active rooms & incoming friend requests
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;

    const channel = client
      .channel(`user-alerts:${currentUser.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
        },
        (payload) => {
          const raw = payload.new as MessageWithMeta;
          if (!raw || raw.sender_id === currentUser.id) return;
          if (raw.room_id === activeRoomIdRef.current) return;

          const targetRoom = roomsRef.current.find((r) => r.id === raw.room_id);
          if (!targetRoom) return;

          setRooms((prev) =>
            prev.map((r) =>
              r.id === raw.room_id ? { ...r, unread_count: (r.unread_count || 0) + 1 } : r,
            ),
          );

          const senderProfile =
            targetRoom.members.find((m) => m.user_id === raw.sender_id)?.profile ?? null;
          notifyForIncomingMessage({ ...raw, sender: senderProfile }, targetRoom);
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'friendships',
          filter: `addressee_id=eq.${currentUser.id}`,
        },
        () => {
          triggerSquadNotification({
            title: 'Заявка в друзья',
            body: 'Новый игрок хочет добавить вас в друзья',
          });
          void loadInitialData();
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [currentUser.id, loadInitialData, notifyForIncomingMessage]);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) ?? null,
    [rooms, activeRoomId],
  );

  const activeRoomMemberIds = useMemo(() => {
    const ids = new Set<string>([currentUser.id]);
    for (const m of activeRoom?.members ?? []) {
      ids.add(m.user_id);
    }
    return Array.from(ids);
  }, [activeRoom?.members, currentUser.id]);

  const activeRoomMemberProfiles = useMemo(
    () =>
      (activeRoom?.members ?? [])
        .map((m) => m.profile)
        .filter((p): p is Profile => Boolean(p)),
    [activeRoom?.members],
  );

  const loadRoomShopState = useCallback(async () => {
    if (!activeRoomId) return;
    try {
      const [purchases, effects, penalties] = await Promise.all([
        shopService.listActivePurchasesForUsers(activeRoomMemberIds).catch(() => []),
        shopService.listActiveRoomEffects(activeRoomId).catch(() => []),
        shopService.listActivePenalties({ roomId: activeRoomId }).catch(() => []),
      ]);
      setRoomPurchases(purchases);
      setRoomEffects(effects);
      setRoomPenalties(penalties);

      if (
        getEntranceBannerEnabled() &&
        !announcedRoomsRef.current.has(activeRoomId)
      ) {
        const myPurchases = purchases.filter(
          (p) => p.user_id === currentUser.id && !disabledEffectIds.includes(p.id),
        );
        const bannerPurchase = getActivePurchaseByCategory(
          myPurchases,
          'entrance_banner',
        );
        const bannerText =
          typeof bannerPurchase?.payload?.banner === 'string'
            ? bannerPurchase.payload.banner
            : null;
        if (bannerText) {
          announcedRoomsRef.current.add(activeRoomId);
          void shopService
            .broadcastRoomFx({
              type: 'entrance_banner',
              roomId: activeRoomId,
              senderId: currentUser.id,
              senderHandle: currentUser.handle,
              payload: { banner: bannerText },
            })
            .catch(() => {});
        }
      }
    } catch {
      // Non-fatal shop enrichment
    }
  }, [activeRoomId, activeRoomMemberIds, currentUser.id, currentUser.handle]);

  useEffect(() => {
    void loadRoomShopState();
  }, [loadRoomShopState, purchasesRefreshKey]);

  useEffect(() => {
    if (!activeRoomId) return;
    const unsub = shopService.subscribeRoomFx(activeRoomId, (ev) => {
      if (ev.type === 'room_effect' && ev.payload?.effect) {
        const eff = ev.payload.effect as RoomEffect;
        setRoomEffects((prev) => [eff, ...prev.filter((e) => e.id !== eff.id)]);
      } else if (ev.type === 'penalty' && ev.payload?.penalty) {
        const pen = ev.payload.penalty as UserPenalty;
        setRoomPenalties((prev) => [pen, ...prev.filter((p) => p.id !== pen.id)]);
        setPenaltyNowMs(Date.now());
      } else if (ev.type === 'flip_chat') {
        const dur =
          typeof ev.payload?.durationMs === 'number' ? ev.payload.durationMs : 15000;
        setIsChatFlipped(true);
        if (flipTimerRef.current) clearTimeout(flipTimerRef.current);
        flipTimerRef.current = setTimeout(() => setIsChatFlipped(false), dur);
      } else if (ev.type === 'entrance_banner') {
        const banner =
          typeof ev.payload?.banner === 'string' ? ev.payload.banner : null;
        const handle = ev.senderHandle ? `@${ev.senderHandle.toUpperCase()}` : '@ОПЕРАТОР';
        if (banner) {
          setEntranceNotice(`${handle}: [ ${banner} ]`);
          setTimeout(() => setEntranceNotice(null), 5000);
        }
      } else if (ev.type === 'fullscreen_shout') {
        const text = typeof ev.payload?.text === 'string' ? ev.payload.text : null;
        const effect =
          ev.payload?.effect === 'water' || ev.payload?.effect === 'smoke'
            ? ev.payload.effect
            : 'fire';
        const sound =
          typeof ev.payload?.sound === 'string' ? ev.payload.sound : 'airhorn';
        if (text) {
          setActiveShout({
            id: `${Date.now()}-${Math.random()}`,
            text,
            effect,
            sound,
            senderHandle: ev.senderHandle ?? 'ОПЕРАТОР',
          });
        }
      }
    });
    return () => {
      unsub();
    };
  }, [activeRoomId]);

  const myActivePenalties = useMemo(
    () =>
      roomPenalties.filter(
        (p) =>
          p.target_user_id === currentUser.id &&
          isPurchaseActive(p, penaltyNowMs),
      ),
    [roomPenalties, currentUser.id, penaltyNowMs],
  );

  const kickStunPenalty = myActivePenalties.find((p) => p.penalty_type === 'kick_stun') ?? null;
  const ductTapePenalty = myActivePenalties.find((p) => p.penalty_type === 'duct_tape') ?? null;
  const stickerMutePenalty =
    myActivePenalties.find((p) => p.penalty_type === 'sticker_mute') ?? null;

  useEffect(() => {
    if (myActivePenalties.length === 0) return;
    const timer = setInterval(() => {
      setPenaltyNowMs(Date.now());
    }, 500);
    return () => clearInterval(timer);
  }, [myActivePenalties.length]);

  const activeRoomEffect = useMemo(
    () => roomEffects.find((e) => isPurchaseActive(e, penaltyNowMs)) ?? null,
    [roomEffects, penaltyNowMs],
  );

  const activeRoomTitle = useMemo(() => {
    if (!activeRoom) return 'ВЫБЕРИТЕ ЧАТ';
    if (activeRoom.type === 'group') {
      return `#${activeRoom.name || 'комната'}`;
    }
    if (streamerMode) {
      return '@***';
    }
    const other = activeRoom.members.find((m) => m.user_id !== currentUser.id)?.profile;
    return other ? `@${other.handle.toUpperCase()}` : 'ЛИЧНЫЙ ЧАТ';
  }, [activeRoom, currentUser.id, streamerMode]);

  const stickers = useMemo(
    () => stickersAndMemes.filter((item) => item.kind === 'sticker'),
    [stickersAndMemes],
  );

  const mySavedMemeUrls = useMemo(
    () =>
      stickersAndMemes
        .filter((item) => item.kind === 'meme' && item.owner_id === currentUser.id)
        .map((item) => item.image_url),
    [stickersAndMemes, currentUser.id],
  );

  const handleSelectFriendDm = async (friendId: string) => {
    setError(null);
    try {
      const dmRoom = await chatService.openOrCreateDm(currentUser.id, friendId);
      setRooms((prev) =>
        prev.some((r) => r.id === dmRoom.id) ? prev : [...prev, dmRoom],
      );
      setActiveRoomId(dmRoom.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось открыть личный чат');
    }
  };

  const handleSendText = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeRoomId || !draft.trim()) return;
    if (kickStunPenalty || ductTapePenalty || stickerMutePenalty) {
      setError('Сейчас отправка текстовых сообщений ограничена эффектом подкола');
      return;
    }
    setError(null);
    const text = draft.trim();
    setDraft('');

    try {
      const created = await chatService.sendMessage({
        roomId: activeRoomId,
        senderId: currentUser.id,
        content: text,
        messageType: 'text',
        replyToId: replyTo?.id ?? null,
      });
      setMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created],
      );
      playSoundEvent('send');
      setReplyTo(null);
      void chatService.broadcastTyping(activeRoomId, currentUser.id, currentUser.handle, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отправить сообщение');
      setDraft(text);
    }
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    setMentionDismissed(false);
    setMentionIndex(0);
    if (!activeRoomId) return;
    if (value.trim().length === 0) {
      typingThrottleRef.current = 0;
      void chatService.broadcastTyping(
        activeRoomId,
        currentUser.id,
        currentUser.handle,
        false,
      );
      return;
    }
    const now = Date.now();
    if (now - typingThrottleRef.current > 1500) {
      typingThrottleRef.current = now;
      void chatService.broadcastTyping(
        activeRoomId,
        currentUser.id,
        currentUser.handle,
        true,
      );
    }
  };

  const handleSendSticker = async (sticker: StickerOrMeme) => {
    if (!activeRoomId) return;
    if (kickStunPenalty || ductTapePenalty) {
      setError('Вы временно оглушены и не можете отправлять сообщения');
      return;
    }
    setIsStickerPickerOpen(false);
    try {
      const created = await chatService.sendMessage({
        roomId: activeRoomId,
        senderId: currentUser.id,
        content: null,
        messageType: sticker.kind,
        attachmentUrl: sticker.image_url,
        metadata: { title: sticker.title },
      });
      setMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created],
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отправить стикер');
    }
  };

  const mentionCandidates = useMemo<MentionCandidate[]>(() => {
    const map = new Map<string, MentionCandidate>();
    for (const member of activeRoom?.members ?? []) {
      if (member.user_id === currentUser.id || !member.profile) continue;
      const key = member.profile.handle.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          handle: member.profile.handle,
          display_name: member.profile.display_name || member.profile.handle,
        });
      }
    }
    for (const friend of friends) {
      const key = friend.handle.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          handle: friend.handle,
          display_name: friend.display_name || friend.handle,
        });
      }
    }
    return Array.from(map.values());
  }, [activeRoom?.members, friends, currentUser.id]);

  const activeMention = useMemo(() => {
    if (!activeRoomId || mentionDismissed) return null;
    const cursor = composerInputRef.current?.selectionStart ?? draft.length;
    return getActiveMentionQuery(draft, cursor);
  }, [activeRoomId, draft, mentionDismissed]);

  const mentionSuggestions = useMemo(() => {
    if (!activeMention) return [];
    return filterMentionSuggestions(activeMention.query, mentionCandidates).slice(0, 7);
  }, [activeMention, mentionCandidates]);

  const insertMentionHandle = (handle: string) => {
    if (!activeMention) return;
    const before = draft.slice(0, activeMention.startIndex);
    const after = draft.slice(activeMention.endIndex);
    const inserted = `@${handle} `;
    const next = `${before}${inserted}${after}`;
    setDraft(next);
    setMentionDismissed(true);
    setMentionIndex(0);
    requestAnimationFrame(() => {
      const el = composerInputRef.current;
      if (el) {
        const pos = before.length + inserted.length;
        el.focus();
        el.setSelectionRange(pos, pos);
      }
    });
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (mentionSuggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setMentionIndex((prev) => (prev + 1) % mentionSuggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setMentionIndex((prev) =>
        (prev - 1 + mentionSuggestions.length) % mentionSuggestions.length,
      );
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      const target = mentionSuggestions[mentionIndex] ?? mentionSuggestions[0];
      if (target) {
        insertMentionHandle(target.handle);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setMentionDismissed(true);
    }
  };

  const handlePostMeme = async (
    imageUrl: string,
    title: string,
    options?: { isTemp?: boolean },
  ) => {
    if (!activeRoomId) return;
    if (kickStunPenalty || ductTapePenalty) {
      const msg = 'Вы временно оглушены и не можете отправлять сообщения';
      setError(msg);
      throw new Error(msg);
    }
    const created = await chatService.sendMessage({
      roomId: activeRoomId,
      senderId: currentUser.id,
      content: title,
      messageType: 'meme',
      attachmentUrl: imageUrl,
      metadata: options?.isTemp ? { expires_at: createMediaExpiresAt(24) } : {},
    });
    setMessages((prev) =>
      prev.some((m) => m.id === created.id) ? prev : [...prev, created],
    );
    const media = await memeService.listStickersAndMemes();
    setStickersAndMemes(media);
  };

  const uploadAndSendMediaFile = async (file: File) => {
    if (!activeRoomId) return;
    if (kickStunPenalty || ductTapePenalty) {
      setError('Вы временно оглушены и не можете отправлять сообщения');
      return;
    }
    if (stickerMutePenalty) {
      setError('Стикер-мут активен: можно отправлять только стикеры и мемы');
      return;
    }

    const isAudio = isAudioFile(file);
    const isImage = !isAudio && isImageOrGifFile(file);
    if (!isAudio && !isImage) {
      setError('Поддерживаются изображения, GIF и аудио (.mp3, .ogg, .wav, .webm)');
      return;
    }

    try {
      if (isAudio) {
        const audioUrl = await memeService.uploadAudioFile(file, { temp: true });
        const created = await chatService.sendMessage({
          roomId: activeRoomId,
          senderId: currentUser.id,
          content: null,
          messageType: 'audio',
          attachmentUrl: audioUrl,
          metadata: {
            kind: 'audio',
            file_name: file.name,
            expires_at: createMediaExpiresAt(24),
          },
        });
        setMessages((prev) =>
          prev.some((m) => m.id === created.id) ? prev : [...prev, created],
        );
        return;
      }

      const imageUrl = await memeService.uploadImageOnly(file, 'chat', { temp: true });
      const isGif = file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');
      const created = await chatService.sendMessage({
        roomId: activeRoomId,
        senderId: currentUser.id,
        content: null,
        messageType: 'image',
        attachmentUrl: imageUrl,
        metadata: {
          expires_at: createMediaExpiresAt(24),
          ...(isGif ? { is_gif: true } : {}),
        },
      });
      setMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created],
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить файл');
    }
  };

  const handleUploadImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await uploadAndSendMediaFile(file);
    } finally {
      e.target.value = '';
    }
  };

  const handleDragEnter = (e: DragEvent<HTMLElement>) => {
    if (!activeRoomId) return;
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragCounterRef.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (e: DragEvent<HTMLElement>) => {
    if (!activeRoomId) return;
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
  };

  const handleDragLeave = (e: DragEvent<HTMLElement>) => {
    if (!activeRoomId) return;
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleDrop = async (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDragOver(false);
    if (!activeRoomId) return;
    const files = Array.from(e.dataTransfer?.files ?? []);
    for (const file of files) {
      await uploadAndSendMediaFile(file);
    }
  };

  const stopVoiceCleanup = useCallback(() => {
    if (voiceTimerRef.current) {
      clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    if (voiceStreamRef.current) {
      for (const track of voiceStreamRef.current.getTracks()) {
        track.stop();
      }
      voiceStreamRef.current = null;
    }
    setIsRecordingVoice(false);
    setVoiceElapsedSec(0);
  }, []);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopVoiceCleanup();
    };
  }, [stopVoiceCleanup]);

  const handleToggleVoiceRecording = async () => {
    if (!activeRoomId) return;
    if (kickStunPenalty || ductTapePenalty || stickerMutePenalty) {
      setError('Отправка голосовых сообщений сейчас ограничена');
      return;
    }

    if (isRecordingVoice && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError('Нет доступа к микрофону. Проверьте разрешения.');
      return;
    }

    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;
      voiceChunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      const targetRoomId = activeRoomId;
      voiceStartMsRef.current = Date.now();
      setVoiceElapsedSec(0);
      setIsRecordingVoice(true);

      voiceTimerRef.current = setInterval(() => {
        setVoiceElapsedSec(Math.floor((Date.now() - voiceStartMsRef.current) / 1000));
      }, 500);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          voiceChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const durationSec = Math.max(
          1,
          Math.round((Date.now() - voiceStartMsRef.current) / 1000),
        );
        const chunks = [...voiceChunksRef.current];
        stopVoiceCleanup();
        if (chunks.length === 0) return;

        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        void (async () => {
          try {
            const audioUrl = await memeService.uploadAudioFile(blob, {
              temp: true,
              prefix: 'voice',
            });
            const created = await chatService.sendMessage({
              roomId: targetRoomId,
              senderId: currentUser.id,
              content: null,
              messageType: 'audio',
              attachmentUrl: audioUrl,
              metadata: {
                kind: 'voice',
                duration_sec: durationSec,
                expires_at: createMediaExpiresAt(24),
              },
            });
            setMessages((prev) =>
              prev.some((m) => m.id === created.id) ? prev : [...prev, created],
            );
          } catch (err) {
            setError(
              err instanceof Error ? err.message : 'Не удалось отправить голосовое сообщение',
            );
          }
        })();
      };

      recorder.start();
    } catch {
      stopVoiceCleanup();
      setError('Нет доступа к микрофону. Проверьте разрешения.');
    }
  };

  const handleSendGameInvite = async () => {
    if (!activeRoomId) return;
    if (kickStunPenalty || ductTapePenalty) {
      setError('Вы временно оглушены и не можете отправлять сообщения');
      return;
    }
    try {
      const created = await chatService.sendMessage({
        roomId: activeRoomId,
        senderId: currentUser.id,
        content: 'Сбор отряда в лобби!',
        messageType: 'system',
        metadata: {
          kind: 'game_invite',
          game_title: 'СБОР В ЛОББИ // КООП',
          mode: 'Отрядный режим',
          max_players: 5,
          responses: { [currentUser.id]: 'join' },
        },
      });
      setMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created],
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отправить приглашение');
    }
  };

  const handleTriggerAttack = async (attackId: ChatAttackId) => {
    if (!activeRoomId) return;
    const attack = getAttackById(attackId);
    if (!attack) return;

    const check = canTriggerAttack(ptsBalance, attack);
    if (!check.allowed) {
      setError(check.reason ?? 'Недостаточно PTS');
      return;
    }

    setIsAttackMenuOpen(false);
    setError(null);

    try {
      const res = await chatService.triggerChatAttack(
        activeRoomId,
        currentUser.id,
        attackId,
      );
      setPtsBalance(res.newBalance);
      onBalanceChange?.(res.newBalance);
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
      triggerVisualOrAudioAttack(attackId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось запустить атаку');
    }
  };

  const handleEditMessage = async (messageId: string, content: string) => {
    try {
      const updated = await chatService.editMessage(messageId, content);
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, ...updated } : m)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отредактировать сообщение');
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    try {
      await chatService.deleteMessage(messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить сообщение');
    }
  };

  const handleToggleReaction = async (messageId: string, emojiOrSticker: string) => {
    try {
      const res = await chatService.toggleReaction(
        messageId,
        currentUser.id,
        emojiOrSticker,
      );
      if (res.added) {
        const award = await economyService.awardReactionPts(messageId).catch(() => null);
        if (
          award?.awarded &&
          award.recipient_id === currentUser.id &&
          typeof award.pts_balance === 'number'
        ) {
          setPtsBalance(award.pts_balance);
          onBalanceChange?.(award.pts_balance);
        }
      }
      if (activeRoomId) {
        await loadMessages(activeRoomId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось обновить реакцию');
    }
  };

  const handleRespondGameInvite = async (messageId: string, choice: GameInviteChoice) => {
    try {
      const updatedMetadata = await chatService.respondToGameInvite(
        messageId,
        currentUser.id,
        choice,
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, metadata: updatedMetadata } : m)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось ответить на приглашение');
    }
  };

  const handlePinQuote = async (msg: MessageWithMeta) => {
    const quoteText = msg.content?.trim();
    if (!quoteText || !msg.sender_id) return;
    setError(null);
    try {
      const client = requireSupabase();
      const { error: insertErr } = await client.from('profile_quotes').insert({
        profile_id: msg.sender_id,
        author_id: currentUser.id,
        quote_text: quoteText,
      });
      if (insertErr) {
        throw new Error(mapSupabaseErrorToRussian(insertErr));
      }
      if (msg.sender_id !== currentUser.id) {
        const award = await economyService.awardQuotePts(msg.id).catch(() => null);
        if (
          award?.awarded &&
          award.recipient_id === currentUser.id &&
          typeof award.pts_balance === 'number'
        ) {
          setPtsBalance(award.pts_balance);
          onBalanceChange?.(award.pts_balance);
        }
      }
      onQuotePinned?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось закрепить цитату');
    }
  };

  const handleSaveToMemes = async (msg: MessageWithMeta) => {
    if (!msg.attachment_url) return;
    setError(null);
    try {
      await memeService.saveChatMediaToMemes(
        msg.id,
        msg.attachment_url,
        msg.content,
        msg.room_id,
      );
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== msg.id) return m;
          const nextMeta: Record<string, unknown> = {
            ...(m.metadata ?? {}),
            saved_to_memes: true,
          };
          delete nextMeta.expires_at;
          return {
            ...m,
            expires_at: null,
            metadata: nextMeta,
          };
        }),
      );
      const media = await memeService.listStickersAndMemes();
      setStickersAndMemes(media);
      onMemeSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить мем');
      throw err;
    }
  };

  const handleJoinRoomByCode = async (code: string) => {
    setError(null);
    try {
      const room = await chatService.joinRoomByCode(code, currentUser.id);
      setRooms((prev) => (prev.some((r) => r.id === room.id) ? prev : [...prev, room]));
      setActiveRoomId(room.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Не удалось войти по коду';
      setError(message);
      throw err;
    }
  };

  const handleCopyRoomCode = () => {
    if (!activeRoom || activeRoom.type !== 'group') return;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(activeRoom.id).catch(() => {});
    }
    setCopiedRoomCode(true);
    setTimeout(() => setCopiedRoomCode(false), 1800);
  };

  const typingList = Object.values(typingUsers);
  const onlineCount =
    activeRoom?.members.filter(
      (m) => m.profile?.status === 'online' || m.profile?.status === 'playing',
    ).length ?? 0;
  const lobbyCapacity = activeRoom?.members.length ?? 0;

  useEffect(() => {
    onLobbyStatsChange?.(onlineCount, lobbyCapacity);
  }, [onlineCount, lobbyCapacity, onLobbyStatsChange]);

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#141417]">
      <RoomList
        currentUserId={currentUser.id}
        friends={friends}
        rooms={rooms}
        activeRoomId={activeRoomId}
        pendingRequestsCount={
          pendingFriendships.filter((f) => f.addressee_id === currentUser.id).length
        }
        streamerMode={streamerMode}
        onSelectRoom={(id) => setActiveRoomId(id)}
        onSelectFriendDm={(friendId) => void handleSelectFriendDm(friendId)}
        onOpenCreateRoom={() => setIsCreateRoomOpen(true)}
        onJoinRoomByCode={handleJoinRoomByCode}
        onOpenAddFriend={() => setIsAddFriendOpen(true)}
        onOpenUserProfile={(prof) => setSelectedProfileUser(prof)}
      />

      <section
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={(e) => void handleDrop(e)}
        className="relative flex min-w-0 flex-1 flex-col"
      >
        {isDragOver && activeRoomId && (
          <div className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center border-2 border-dashed border-[#84CC16] bg-[#141417]/90">
            <div className="border border-[#84CC16] bg-[#18181B] px-5 py-3 font-mono text-sm font-bold tracking-wider text-[#84CC16]">
              [ ПЕРЕТАЩИТЕ ФАЙЛ ДЛЯ ОТПРАВКИ ]
            </div>
            <p className="mt-2 font-mono text-xs text-[#A1A1AA]">
              Изображения, GIF, аудио (.mp3, .ogg, .wav, .webm)
            </p>
          </div>
        )}
        {/* Room Header */}
        <header className="flex items-center justify-between border-b border-[#2E2E34] bg-[#18181B] px-4 py-2.5">
          <div className="min-w-0">
            <h2 className="truncate font-mono text-sm font-bold text-[#F4F4F5]">
              {activeRoomTitle}
            </h2>
            <p className="truncate font-mono text-[11px] text-[#A1A1AA]">
              В СЕТИ: {onlineCount}/{activeRoom?.members.length ?? 0}
              {activeRoom?.topic ? ` // ТЕМА: ${activeRoom.topic}` : ''} // ПИНГ: 18мс
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsShopOpen(true)}
              className="flex items-center gap-1.5 border border-[#84CC16]/60 bg-[#242429] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#84CC16] transition-colors hover:bg-[#84CC16] hover:text-[#141417]"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              МАГАЗИН
            </button>

            {activeRoom && activeRoom.type === 'group' && (
              <button
                type="button"
                onClick={handleCopyRoomCode}
                title="Скопировать код приглашения комнаты"
                className="flex items-center gap-1.5 border border-[#2E2E34] bg-[#242429] px-2.5 py-1.5 font-mono text-[11px] text-[#A1A1AA] transition-colors hover:border-[#84CC16] hover:text-[#84CC16]"
              >
                {copiedRoomCode ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#84CC16]" />
                    [ СКОПИРОВАНО ]
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    [ КОД: {streamerMode ? '***' : activeRoom.id.slice(0, 8).toUpperCase()} ]
                  </>
                )}
              </button>
            )}

            {activeRoom && (
              <>
                <button
                  type="button"
                  onClick={() => void handleSendGameInvite()}
                  title="Пригласить в игру"
                  className="flex items-center gap-1.5 border border-[#2E2E34] bg-[#242429] px-2.5 py-1.5 font-mono text-[11px] text-[#84CC16] transition-colors hover:border-[#84CC16]"
                >
                  <Gamepad2 className="h-3.5 w-3.5" />
                  ИНВАЙТ
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsAttackMenuOpen((prev) => !prev)}
                    className="flex items-center gap-1.5 border border-[#FB923C]/60 bg-[#242429] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#FB923C] transition-colors hover:bg-[#FB923C] hover:text-[#141417]"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    АТАКА ({streamerMode ? '***' : ptsBalance} PTS)
                  </button>

                  {isAttackMenuOpen && (
                    <div className="absolute right-0 top-full z-30 mt-1.5 w-72 border border-[#2E2E34] bg-[#1E1E22] p-2 shadow-2xl">
                      <div className="mb-1.5 font-mono text-[10px] font-bold tracking-wider text-[#A1A1AA]">
                        [ АТАКИ НА ЧАТ // БАЛАНС: {streamerMode ? '***' : ptsBalance} PTS ]
                      </div>
                      <div className="space-y-1">
                        {ATTACK_CATALOG.map((atk) => {
                          const check = canTriggerAttack(ptsBalance, atk);
                          return (
                            <button
                              key={atk.id}
                              type="button"
                              disabled={!check.allowed}
                              onClick={() => void handleTriggerAttack(atk.id)}
                              className="flex w-full items-center justify-between border border-[#2E2E34] bg-[#242429] px-2.5 py-2 text-left transition-colors hover:border-[#FB923C] disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <div className="min-w-0 pr-2">
                                <div className="font-mono text-xs font-bold text-[#F4F4F5]">
                                  {atk.name}
                                </div>
                                <div className="truncate text-[10px] text-[#A1A1AA]">
                                  {atk.description}
                                </div>
                              </div>
                              <span className="shrink-0 font-mono text-xs font-bold text-[#FB923C]">
                                -{atk.costPts} PTS
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </header>

        {error && (
          <div className="flex items-center justify-between border-b border-red-500/40 bg-red-500/10 px-4 py-1.5 font-mono text-xs text-red-400">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {entranceNotice && (
          <div className="border-b border-[#84CC16]/40 bg-[#84CC16]/10 px-4 py-1.5 font-mono text-xs font-bold text-[#84CC16]">
            {entranceNotice}
          </div>
        )}

        {/* Messages */}
        <div
          className={`relative flex min-h-0 flex-1 flex-col overflow-hidden ${
            kickStunPenalty && !disableVisualAttacks ? 'shop-kick-stun-anim' : ''
          }`}
        >
          <RoomEffectsOverlay
            effectId={activeRoomEffect?.effect_id ?? null}
            disabled={disableVisualAttacks}
          />
          <MessageFeed
            messages={messages}
            currentUserId={currentUser.id}
            currentUserHandle={currentUser.handle}
            currentUserAvatarUrl={currentUser.avatar_url}
            stickers={stickers}
            savedMemeUrls={mySavedMemeUrls}
            activeAttack={activeAttack}
            disableVisualAttacks={disableVisualAttacks}
            streamerMode={streamerMode}
            userPurchases={roomPurchases}
            userPenalties={roomPenalties}
            disabledEffectIds={disabledEffectIds}
            isChatFlipped={isChatFlipped}
            onReply={(msg) => setReplyTo(msg)}
            onEditMessage={handleEditMessage}
            onDeleteMessage={handleDeleteMessage}
            onToggleReaction={handleToggleReaction}
            onRespondGameInvite={handleRespondGameInvite}
            onPinQuote={handlePinQuote}
            onSaveToMemes={handleSaveToMemes}
            onOpenUserProfile={(prof) => setSelectedProfileUser(prof)}
          />
        </div>

        {/* Typing indicator */}
        {typingList.length > 0 && (
          <div className="bg-[#141417] px-4 py-1 font-mono text-[11px] text-[#84CC16]">
            {typingList
              .map((h) => (streamerMode ? '@***' : `@${h.toUpperCase()}`))
              .join(', ')}{' '}
            печатает...
          </div>
        )}

        {/* Quick Meme Maker */}
        {activeRoomId && (
          <QuickMemeMaker
            roomId={activeRoomId}
            isOpen={isMemeMakerOpen}
            onClose={() => setIsMemeMakerOpen(false)}
            onPostMeme={handlePostMeme}
          />
        )}

        {/* Sticker / Meme Picker */}
        {isStickerPickerOpen && activeRoomId && (
          <div className="border-t border-[#2E2E34] bg-[#1E1E22] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-[#F4F4F5]">
                СТИКЕРЫ И МЕМЫ ({stickersAndMemes.length})
              </span>
              <button
                type="button"
                onClick={() => setIsStickerPickerOpen(false)}
                className="text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {stickersAndMemes.length === 0 ? (
              <p className="py-3 text-center font-mono text-xs text-[#71717A]">
                Пока нет сохранённых стикеров. Создайте мем через генератор!
              </p>
            ) : (
              <div className="grid max-h-40 grid-cols-6 gap-2 overflow-y-auto sm:grid-cols-8">
                {stickersAndMemes.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    title={item.title}
                    onClick={() => void handleSendSticker(item)}
                    className="flex aspect-square items-center justify-center border border-[#2E2E34] bg-[#242429] p-1 hover:border-[#84CC16]"
                  >
                    <img
                      src={item.image_url}
                      alt={item.title}
                      className="max-h-full max-w-full object-contain"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Reply Banner */}
        {replyTo && (
          <div className="flex items-center justify-between border-t border-[#2E2E34] bg-[#1E1E22] px-4 py-1.5 font-mono text-xs text-[#A1A1AA]">
            <span className="truncate">
              Ответ для{' '}
              <strong className="text-[#84CC16]">
                {streamerMode ? '@***' : `@${replyTo.sender?.handle ?? 'оператор'}`}
              </strong>
              : {replyTo.content || '[Вложение]'}
            </span>
            <button type="button" onClick={() => setReplyTo(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Composer */}
        <div className="relative">
          {mentionSuggestions.length > 0 && (
            <div className="absolute bottom-full left-3 z-30 mb-1 w-72 border border-[#2E2E34] bg-[#1E1E22] p-1 shadow-2xl">
              <div className="border-b border-[#2E2E34] px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#71717A]">
                УПОМЯНУТЬ (@)
              </div>
              <div className="max-h-48 overflow-y-auto py-1">
                {mentionSuggestions.map((item, idx) => {
                  const selected = idx === mentionIndex;
                  const isEveryone = item.handle === 'все';
                  return (
                    <button
                      key={item.handle}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        insertMentionHandle(item.handle);
                      }}
                      className={`flex w-full items-center justify-between px-2.5 py-1.5 text-left font-mono text-xs transition-colors ${
                        selected
                          ? 'bg-[#242429] text-[#84CC16]'
                          : 'text-[#F4F4F5] hover:bg-[#242429]'
                      }`}
                    >
                      <span
                        className={`font-bold ${
                          isEveryone ? 'text-[#FB923C]' : 'text-[#84CC16]'
                        }`}
                      >
                        {streamerMode && !isEveryone ? '@***' : `@${item.handle}`}
                      </span>
                      <span className="ml-2 truncate text-[11px] text-[#A1A1AA]">
                        {streamerMode && !isEveryone ? '***' : item.display_name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <form
            onSubmit={handleSendText}
            className="relative flex items-center gap-2 border-t border-[#2E2E34] bg-[#18181B] px-3 py-2.5"
          >
            {(kickStunPenalty || ductTapePenalty) && (
              <div
                className={`absolute inset-0 z-20 flex items-center justify-center px-4 font-mono text-xs font-bold ${
                  ductTapePenalty
                    ? 'shop-duct-tape text-[#141417]'
                    : 'bg-red-950/90 text-red-300'
                }`}
              >
                {ductTapePenalty
                  ? `РОТ ЗАКЛЕЕН СКОТЧЕМ // ${Math.max(
                      1,
                      Math.ceil((Date.parse(ductTapePenalty.expires_at) - penaltyNowMs) / 1000),
                    )}с`
                  : `КИК-СТАН! ОГЛУШЕНИЕ // ${Math.max(
                      1,
                      Math.ceil((Date.parse(kickStunPenalty!.expires_at) - penaltyNowMs) / 1000),
                    )}с`}
              </div>
            )}

            <input
              ref={composerInputRef}
              type="text"
              value={draft}
              disabled={!activeRoomId || Boolean(kickStunPenalty || ductTapePenalty || stickerMutePenalty)}
              onChange={(e) => handleDraftChange(e.target.value)}
              onKeyDown={handleComposerKeyDown}
              placeholder={
                stickerMutePenalty
                  ? `СТИКЕР-МУТ (${Math.max(
                      1,
                      Math.ceil((Date.parse(stickerMutePenalty.expires_at) - penaltyNowMs) / 1000),
                    )}с): доступны только стикеры и мемы`
                  : activeRoomId
                    ? `Написать в ${activeRoomTitle}...`
                    : 'Выберите или создайте комнату...'
              }
              className="flex-1 border border-[#2E2E34] bg-[#141417] px-3 py-2 text-sm text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none disabled:opacity-50"
            />

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,audio/*,.mp3,.ogg,.wav,.webm"
            onChange={handleUploadImage}
            className="hidden"
          />

          <button
            type="button"
            disabled={!activeRoomId || Boolean(kickStunPenalty || ductTapePenalty || stickerMutePenalty)}
            onClick={() => fileInputRef.current?.click()}
            title={
              stickerMutePenalty
                ? 'Стикер-мут: загрузка файлов отключена'
                : 'Прикрепить изображение, GIF или аудио'
            }
            className="border border-[#2E2E34] bg-[#242429] p-2 text-[#A1A1AA] transition-colors hover:border-[#84CC16] hover:text-[#F4F4F5] disabled:opacity-50"
          >
            <ImagePlus className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={!activeRoomId || Boolean(kickStunPenalty || ductTapePenalty || stickerMutePenalty)}
            onClick={() => void handleToggleVoiceRecording()}
            title={isRecordingVoice ? 'Остановить запись и отправить' : 'Записать голосовое сообщение'}
            className={`flex items-center gap-1 border p-2 font-mono text-xs transition-colors disabled:opacity-50 ${
              isRecordingVoice
                ? 'border-red-500 bg-red-500/20 text-red-400 animate-pulse'
                : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:border-[#FB923C] hover:text-[#FB923C]'
            }`}
          >
            {isRecordingVoice ? (
              <>
                <Square className="h-4 w-4" />
                <span>
                  {Math.floor(voiceElapsedSec / 60)}:
                  {String(voiceElapsedSec % 60).padStart(2, '0')}
                </span>
              </>
            ) : (
              <Mic className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            disabled={!activeRoomId}
            onClick={() => {
              setIsMemeMakerOpen(false);
              setIsStickerPickerOpen((prev) => !prev);
            }}
            title="Стикеры и мемы"
            className="border border-[#2E2E34] bg-[#242429] p-2 text-[#A1A1AA] transition-colors hover:border-[#84CC16] hover:text-[#F4F4F5] disabled:opacity-50"
          >
            <Smile className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={!activeRoomId}
            onClick={() => {
              setIsStickerPickerOpen(false);
              setIsMemeMakerOpen((prev) => !prev);
            }}
            title="Быстрый мем"
            className={`border p-2 transition-colors disabled:opacity-50 ${
              isMemeMakerOpen
                ? 'border-[#FB923C] bg-[#242429] text-[#FB923C]'
                : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:border-[#FB923C] hover:text-[#FB923C]'
            }`}
          >
            <Sparkles className="h-4 w-4" />
          </button>

            <button
              type="submit"
              disabled={!activeRoomId || !draft.trim()}
              aria-label="Отправить сообщение"
              className="flex items-center gap-1.5 bg-[#84CC16] px-3.5 py-2 font-mono text-xs font-bold text-[#141417] transition-colors hover:bg-[#a3e635] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      </section>

      <CreateRoomModal
        isOpen={isCreateRoomOpen}
        friends={friends}
        onClose={() => setIsCreateRoomOpen(false)}
        onCreated={(room) => {
          setRooms((prev) => (prev.some((r) => r.id === room.id) ? prev : [...prev, room]));
          setActiveRoomId(room.id);
        }}
        onJoined={(room) => {
          setRooms((prev) => (prev.some((r) => r.id === room.id) ? prev : [...prev, room]));
          setActiveRoomId(room.id);
        }}
      />

      <AddFriendModal
        currentUserId={currentUser.id}
        isOpen={isAddFriendOpen}
        pendingRequests={pendingFriendships}
        acceptedFriends={friends}
        onClose={() => setIsAddFriendOpen(false)}
        onRequestSent={() => void loadInitialData()}
        onRequestResponded={() => void loadInitialData()}
        onFriendRemoved={() => void loadInitialData()}
      />

      <UserProfileModal
        isOpen={Boolean(selectedProfileUser)}
        targetUser={selectedProfileUser}
        currentUser={{ ...currentUser, pts_balance: ptsBalance }}
        isFriend={Boolean(
          selectedProfileUser && friends.some((f) => f.id === selectedProfileUser.id),
        )}
        streamerMode={streamerMode}
        onClose={() => setSelectedProfileUser(null)}
        onRemoveFriend={async (friendUserId) => {
          await friendsService.removeFriendByUserId(currentUser.id, friendUserId);
          await loadInitialData();
        }}
        onTransferSuccess={(newSenderBalance, recipientId, newRecipientBalance) => {
          setPtsBalance(newSenderBalance);
          onBalanceChange?.(newSenderBalance);
          setFriends((prev) =>
            prev.map((f) =>
              f.id === recipientId
                ? { ...f, pts_balance: newRecipientBalance, points_balance: newRecipientBalance }
                : f,
            ),
          );
          setSelectedProfileUser((prev) =>
            prev && prev.id === recipientId
              ? { ...prev, pts_balance: newRecipientBalance, points_balance: newRecipientBalance }
              : prev,
          );
        }}
      />
      <FullscreenShoutOverlay
        shout={activeShout}
        streamerMode={streamerMode}
        onClose={() => setActiveShout(null)}
      />

      <ShopModal
        isOpen={isShopOpen}
        onClose={() => setIsShopOpen(false)}
        currentUserId={currentUser.id}
        ptsBalance={ptsBalance}
        activeRoomId={activeRoomId}
        activeRoomType={activeRoom?.type ?? null}
        roomMembers={activeRoomMemberProfiles}
        myPurchases={roomPurchases.filter((p) => p.user_id === currentUser.id)}
        disabledEffectIds={disabledEffectIds}
        streamerMode={streamerMode}
        onBalanceChange={(newBal) => {
          setPtsBalance(newBal);
          onBalanceChange?.(newBal);
        }}
        onPurchaseCreated={(purchase) => {
          setRoomPurchases((prev) => [purchase, ...prev]);
          onPurchaseSync?.();
        }}
        onPurchaseUpdated={(purchase) => {
          setRoomPurchases((prev) =>
            prev.map((p) => (p.id === purchase.id ? purchase : p)),
          );
          onPurchaseUpdated?.(purchase);
        }}
        onPurchaseDeactivated={(purchaseId) => {
          setRoomPurchases((prev) => prev.filter((p) => p.id !== purchaseId));
          onPurchaseDeactivated?.(purchaseId);
        }}
        onToggleEffectDisabled={onToggleEffectDisabled}
        onSendFullscreenShout={async ({ text, effect, sound }) => {
          if (!activeRoomId || activeRoom?.type !== 'group') {
            throw new Error('Полноэкранный крик доступен только в групповых комнатах');
          }
          const newBal = await shopService.sendFullscreenShout({
            roomId: activeRoomId,
            text,
            effect,
            sound,
          });
          setPtsBalance(newBal);
          onBalanceChange?.(newBal);
          setActiveShout({
            id: `${Date.now()}-local`,
            text,
            effect,
            sound,
            senderHandle: currentUser.handle,
          });
          void shopService
            .broadcastRoomFx({
              type: 'fullscreen_shout',
              roomId: activeRoomId,
              senderId: currentUser.id,
              senderHandle: currentUser.handle,
              payload: { text, effect, sound },
            })
            .catch(() => {});
        }}
        onRoomEffectApplied={(effect) => {
          setRoomEffects((prev) => [effect, ...prev]);
        }}
        onPenaltyApplied={(penalty) => {
          setRoomPenalties((prev) => [penalty, ...prev]);
        }}
        onSendSpecialMessage={async (kind, text) => {
          if (!activeRoomId) return;
          if (kickStunPenalty || ductTapePenalty) {
            const msg = 'Вы временно оглушены и не можете отправлять сообщения';
            setError(msg);
            throw new Error(msg);
          }
          const metadata: Record<string, unknown> =
            kind === 'bomb_message'
              ? {
                  kind: 'bomb_message',
                  text,
                  explode_at: new Date(Date.now() + 10_000).toISOString(),
                }
              : {
                  kind: 'scratch_message',
                  text,
                };
          const created = await chatService.sendMessage({
            roomId: activeRoomId,
            senderId: currentUser.id,
            content: text,
            messageType: 'text',
            metadata,
          });
          setMessages((prev) =>
            prev.some((m) => m.id === created.id) ? prev : [...prev, created],
          );
        }}
        onFlipChatTriggered={() => {
          setIsChatFlipped(true);
          if (flipTimerRef.current) clearTimeout(flipTimerRef.current);
          flipTimerRef.current = setTimeout(() => setIsChatFlipped(false), 15000);
        }}
      />
    </div>
  );
}
