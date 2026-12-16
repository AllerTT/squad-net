import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  Bot,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Gamepad2,
  HeadphoneOff,
  Headphones,
  ImagePlus,
  LogOut,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  MoreHorizontal,
  PhoneCall,
  PhoneOff,
  Send,
  ShoppingBag,
  Smile,
  Sparkles,
  Square,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { DEFAULT_APP_CONFIG, getAppConfig, saveAppConfig, type SideDock } from '../../lib/appConfig';
import { getEffectiveProfileStatus } from '../../lib/presence';
import {
  canTriggerGaussAuto,
  pickGaussAutoPayload,
  pickRandomGaussIntervalMs,
} from '../../lib/gaussAutoEvents';
import { openScreenPopoutWindow } from '../../lib/screenPopout';
import {
  ATTACK_CATALOG,
  canTriggerAttack,
  getAttackById,
  playHornSfx,
  type ChatAttackId,
} from '../../lib/chatAttacks';
import { createMediaExpiresAt } from '../../lib/imageCompression';
import {
  extractImageFromClipboardData,
  isAudioFile,
  isImageOrGifFile,
} from '../../lib/linkify';
import {
  doesMessageMentionUser,
  filterMentionSuggestions,
  getActiveMentionQuery,
  type MentionCandidate,
} from '../../lib/mentions';
import { triggerSquadNotification } from '../../lib/notificationSounds';
import { playSoundEvent } from '../../lib/soundSystem';
import {
  useVoiceChannel,
  type UseVoiceChannelResult,
  type VoiceInvitePayload,
} from '../../hooks/useVoiceChannel';
import { chatService } from '../../services/chatService';
import { economyService } from '../../services/economyService';
import { friendsService } from '../../services/friendsService';
import { gamesAiService } from '../../services/gamesAiService';
import { memeService } from '../../services/memeService';
import { getEntranceBannerEnabled, shopService } from '../../services/shopService';
import { getActivePurchaseByCategory, isPurchaseActive } from '../../lib/shopCatalog';
import { requireSupabase, supabase } from '../../lib/supabase';
import { mapSupabaseErrorToRussian } from '../../lib/supabaseErrors';
import type {
  Friendship,
  GameInviteChoice,
  MessageWithMeta,
  Mission,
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
import { VoiceAudioSink } from './VoiceChannelPanel';

export interface ChatsViewProps {
  currentUser: Profile;
  disableVisualAttacks?: boolean;
  streamerMode?: boolean;
  disabledEffectIds?: string[];
  purchasesRefreshKey?: number;
  openAddFriendKey?: number;
  friendsRefreshKey?: number;
  voice?: UseVoiceChannelResult;
  openVoicePanelKey?: number;
  requestedActiveRoomId?: string | null;
  onRequestedRoomHandled?: () => void;
  onIncomingVoiceInvite?: (invite: VoiceInvitePayload) => void;
  onPendingRequestsChange?: (requests: Friendship[]) => void;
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
  openAddFriendKey = 0,
  friendsRefreshKey = 0,
  voice: voiceProp,
  openVoicePanelKey = 0,
  requestedActiveRoomId = null,
  onRequestedRoomHandled,
  onIncomingVoiceInvite,
  onPendingRequestsChange,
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
  const [roomMissions, setRoomMissions] = useState<Mission[]>([]);
  const [verifyingMissionId, setVerifyingMissionId] = useState<string | null>(null);
  const [confirmDeleteRoomId, setConfirmDeleteRoomId] = useState<string | null>(null);
  const [showAddMemberList, setShowAddMemberList] = useState(false);
  const gaussNextIntervalRef = useRef<number>(pickRandomGaussIntervalMs());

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
  const [isMembersPopoverOpen, setIsMembersPopoverOpen] = useState(false);
  const [isVoiceStageCollapsed, setIsVoiceStageCollapsed] = useState(false);
  const [isVoiceScreenPopoverOpen, setIsVoiceScreenPopoverOpen] = useState(false);
  const [voiceScreenRes, setVoiceScreenRes] = useState<'480p' | '720p' | '1080p'>('720p');
  const [voiceScreenFps, setVoiceScreenFps] = useState<30 | 60>(30);
  const [voiceScreenAudio, setVoiceScreenAudio] = useState(true);
  const [voiceScreenSources, setVoiceScreenSources] = useState<
    Array<{ id: string; name: string; thumbnailDataUrl: string }>
  >([]);
  const [isVoiceMoreOpen, setIsVoiceMoreOpen] = useState(false);
  const [isVoiceLogsOpen, setIsVoiceLogsOpen] = useState(false);
  const [mutedScreenPeers, setMutedScreenPeers] = useState<Record<string, boolean>>({});
  const [chatSidebarWidth, setChatSidebarWidth] = useState<number>(
    () => getAppConfig().chatSidebarWidth,
  );
  const [chatSidebarDock, setChatSidebarDock] = useState<SideDock>(
    () => getAppConfig().chatSidebarDock,
  );
  const [enableDragLayout, setEnableDragLayout] = useState<boolean>(
    () => getAppConfig().enableDragLayout,
  );
  const [enableResizeLayout, setEnableResizeLayout] = useState<boolean>(
    () => getAppConfig().enableResizeLayout,
  );
  const [uiStyle, setUiStyle] = useState<'classic' | 'minimal'>(
    () => getAppConfig().uiStyle,
  );
  const [voiceInputGain, setVoiceInputGain] = useState<number>(
    () => getAppConfig().voiceInputGain,
  );
  const [draggingChatSidebar, setDraggingChatSidebar] = useState(false);
  const membersPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sync = () => {
      const cfg = getAppConfig();
      setChatSidebarWidth(cfg.chatSidebarWidth);
      setChatSidebarDock(cfg.chatSidebarDock);
      setEnableDragLayout(cfg.enableDragLayout);
      setEnableResizeLayout(cfg.enableResizeLayout);
      setUiStyle(cfg.uiStyle);
      setVoiceInputGain(cfg.voiceInputGain);
    };
    window.addEventListener('squad:app-config-changed', sync);
    return () => window.removeEventListener('squad:app-config-changed', sync);
  }, []);

  const effectiveSidebarDock = enableDragLayout
    ? chatSidebarDock
    : DEFAULT_APP_CONFIG.chatSidebarDock;
  const effectiveSidebarWidth = enableResizeLayout
    ? chatSidebarWidth
    : DEFAULT_APP_CONFIG.chatSidebarWidth;

  const handleStartResizeSidebar = (e: ReactMouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = chatSidebarWidth;
    let latestW = startW;
    const onMove = (ev: MouseEvent) => {
      const delta = chatSidebarDock === 'right' ? startX - ev.clientX : ev.clientX - startX;
      latestW = Math.min(460, Math.max(220, Math.round(startW + delta)));
      setChatSidebarWidth(latestW);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      void saveAppConfig({ chatSidebarWidth: latestW });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const fallbackVoice = useVoiceChannel({
    userId: voiceProp ? '' : currentUser.id,
    handle: currentUser.handle,
    displayName: currentUser.display_name,
    avatarUrl: currentUser.avatar_url ?? null,
  });
  const voice = voiceProp ?? fallbackVoice;
  const activeRoomVoiceParticipants =
    voice.watchedRoomId === activeRoomId ? (voice.previewParticipants ?? []) : [];

  useEffect(() => {
    voice.setWatchedRoomId?.(activeRoomId);
  }, [activeRoomId, voice.setWatchedRoomId]);

  useEffect(() => {
    if (openVoicePanelKey > 0) {
      if (voice.activeVoiceRoomId) {
        setActiveRoomId(voice.activeVoiceRoomId);
      }
      setIsVoiceStageCollapsed(false);
    }
  }, [openVoicePanelKey, voice.activeVoiceRoomId]);

  useEffect(() => {
    if (!requestedActiveRoomId) return;
    setActiveRoomId(requestedActiveRoomId);
    setIsVoiceStageCollapsed(false);
    onRequestedRoomHandled?.();
  }, [onRequestedRoomHandled, requestedActiveRoomId]);
  const [selectedProfileUser, setSelectedProfileUser] = useState<Profile | null>(null);

  const [pendingAttachment, setPendingAttachment] = useState<{
    kind: 'voice' | 'image' | 'audio';
    blobOrFile: Blob | File;
    previewUrl: string;
    fileName: string;
    durationSec?: number;
  } | null>(null);
  const [isSendingAttachment, setIsSendingAttachment] = useState(false);
  const pendingAttachmentUrlRef = useRef<string | null>(null);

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
      if (!msg.sender_id || msg.sender_id === currentUser.id) return;

      const isDm = room?.type === 'dm';
      const isGameInvite = msg.metadata?.kind === 'game_invite';
      const isMention = doesMessageMentionUser(msg.content, currentUser.handle);

      if (!isDm && !isGameInvite && !isMention) return;

      const senderLabel = msg.sender?.display_name || (msg.sender?.handle ? `@${msg.sender.handle}` : 'Отряд');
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

  const maybeTriggerVoiceInviteAlert = useCallback(
    (msg: MessageWithMeta, room: RoomWithMeta | null | undefined) => {
      if (!msg.sender_id || msg.sender_id === currentUser.id) return;
      if (
        msg.metadata?.kind === 'voice_invite' &&
        msg.metadata?.target_user_id === currentUser.id &&
        typeof msg.metadata?.room_id === 'string'
      ) {
        const sender =
          msg.sender ??
          room?.members.find((m) => m.user_id === msg.sender_id)?.profile ??
          null;
        onIncomingVoiceInvite?.({
          roomId: msg.metadata.room_id,
          fromUserId: msg.sender_id,
          fromHandle: sender?.handle ?? 'оператор',
          fromDisplayName: sender?.display_name ?? 'Оператор',
          toUserId: currentUser.id,
        });
      }
    },
    [currentUser.id, onIncomingVoiceInvite],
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
        setActiveRoomId((prev) =>
          prev && roomList.some((r) => r.id === prev) ? prev : roomList[0].id,
        );
      } else {
        setActiveRoomId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить чаты');
    }
  }, [currentUser.id]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  // Gauss Auto-Events & Polls scheduler (runs every 60s, triggers every 5-10 min if >= 2 members online)
  useEffect(() => {
    const timer = setInterval(() => {
      for (const room of rooms) {
        if (!canTriggerGaussAuto(room, Date.now(), gaussNextIntervalRef.current)) {
          continue;
        }
        const onlineMembers = room.members
          .filter((m) => {
            const st = m.profile?.status ?? 'offline';
            return st !== 'offline' && st !== 'invisible';
          })
          .sort((a, b) => a.user_id.localeCompare(b.user_id));

        const designatedTriggerId =
          room.created_by && onlineMembers.some((m) => m.user_id === room.created_by)
            ? room.created_by
            : onlineMembers[0]?.user_id;

        if (designatedTriggerId !== currentUser.id) {
          continue;
        }

        gaussNextIntervalRef.current = pickRandomGaussIntervalMs();
        const payload = pickGaussAutoPayload();
        const nowIso = new Date().toISOString();

        setRooms((prev) =>
          prev.map((r) =>
            r.id === room.id ? { ...r, gauss_last_auto_at: nowIso } : r,
          ),
        );

        void chatService.touchRoomGaussLastAuto(room.id);
        if (payload.kind === 'gauss_poll') {
          void chatService.sendMessage({
            roomId: room.id,
            senderId: currentUser.id,
            content: `[ОПРОС ГАУССА] ${payload.question}`,
            messageType: 'system',
            metadata: {
              kind: 'gauss_poll',
              question: payload.question,
              options: payload.options,
              effect: payload.effect ?? 'neon',
            },
          });
        } else {
          void chatService.sendMessage({
            roomId: room.id,
            senderId: currentUser.id,
            content: `[СОБЫТИЕ ГАУССА] ${payload.title}`,
            messageType: 'system',
            metadata: {
              kind: 'ai_event',
              title: payload.title,
              description: payload.description,
              effect: payload.effect,
            },
          });
        }
      }
    }, 60_000);

    return () => clearInterval(timer);
  }, [rooms, currentUser.id]);

  useEffect(() => {
    if (openAddFriendKey > 0) {
      setIsAddFriendOpen(true);
    }
  }, [openAddFriendKey]);

  useEffect(() => {
    if (friendsRefreshKey > 0) {
      void loadInitialData();
    }
  }, [friendsRefreshKey, loadInitialData]);

  useEffect(() => {
    onPendingRequestsChange?.(
      pendingFriendships.filter((f) => f.addressee_id === currentUser.id),
    );
  }, [pendingFriendships, currentUser.id, onPendingRequestsChange]);

  useEffect(() => {
    if (!isMembersPopoverOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (membersPopoverRef.current && !membersPopoverRef.current.contains(e.target as Node)) {
        setIsMembersPopoverOpen(false);
      }
    };
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMembersPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMembersPopoverOpen]);

  useEffect(() => {
    const total = rooms.reduce((sum, r) => sum + r.unread_count, 0);
    onUnreadChange?.(total);
  }, [rooms, onUnreadChange]);

  useEffect(() => {
    if (activeRoomId) {
      onActiveRoomChange?.(activeRoomId);
    }
  }, [activeRoomId, onActiveRoomChange]);

  const handleMarkActiveRoomRead = useCallback(() => {
    if (!activeRoomId) return;
    setRooms((prev) =>
      prev.map((r) => (r.id === activeRoomId ? { ...r, unread_count: 0 } : r)),
    );
    void chatService.markRoomRead(activeRoomId, currentUser.id).catch(() => {});
  }, [activeRoomId, currentUser.id]);

  const loadMessages = useCallback(async (roomId: string) => {
    setRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, unread_count: 0 } : r)),
    );
    try {
      const list = await chatService.fetchMessages(roomId);
      setMessages(list);
      await chatService.markRoomRead(roomId, currentUser.id);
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
        maybeTriggerVoiceInviteAlert(msg, currentRoom);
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
  }, [activeRoomId, currentUser.id, loadMessages, maybeTriggerVoiceInviteAlert, notifyForIncomingMessage, triggerVisualOrAudioAttack]);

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
          const hydratedMsg = { ...raw, sender: senderProfile };
          notifyForIncomingMessage(hydratedMsg, targetRoom);
          maybeTriggerVoiceInviteAlert(hydratedMsg, targetRoom);
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'friendships',
        },
        (payload) => {
          if (
            payload.eventType === 'INSERT' &&
            (payload.new as { addressee_id?: string } | null)?.addressee_id === currentUser.id
          ) {
            triggerSquadNotification({
              title: 'Заявка в друзья',
              body: 'Новый игрок хочет добавить вас в друзья',
            });
          }
          void loadInitialData();
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_members',
        },
        () => {
          void chatService
            .listRooms(currentUser.id)
            .then((roomList) => {
              setRooms(roomList);
              setActiveRoomId((prev) => {
                if (prev && !roomList.some((r) => r.id === prev)) {
                  if (voice.activeVoiceRoomId === prev) {
                    void voice.leaveVoice();
                  }
                  return roomList[0]?.id ?? null;
                }
                return prev ?? roomList[0]?.id ?? null;
              });
            })
            .catch(() => {});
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
    return other ? (other.display_name || `@${other.handle}`) : 'ЛИЧНЫЙ ЧАТ';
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
    if (!activeRoomId) return;
    if (pendingAttachment) {
      await handleSendPendingAttachment();
      return;
    }
    if (!draft.trim()) return;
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

  const clearPendingAttachment = useCallback(() => {
    if (pendingAttachmentUrlRef.current) {
      URL.revokeObjectURL(pendingAttachmentUrlRef.current);
      pendingAttachmentUrlRef.current = null;
    }
    setPendingAttachment(null);
  }, []);

  const stagePendingAttachment = useCallback(
    (next: {
      kind: 'voice' | 'image' | 'audio';
      blobOrFile: Blob | File;
      fileName: string;
      durationSec?: number;
    }) => {
      if (pendingAttachmentUrlRef.current) {
        URL.revokeObjectURL(pendingAttachmentUrlRef.current);
        pendingAttachmentUrlRef.current = null;
      }
      const previewUrl = URL.createObjectURL(next.blobOrFile);
      pendingAttachmentUrlRef.current = previewUrl;
      setPendingAttachment({
        ...next,
        previewUrl,
      });
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (pendingAttachmentUrlRef.current) {
        URL.revokeObjectURL(pendingAttachmentUrlRef.current);
        pendingAttachmentUrlRef.current = null;
      }
    };
  }, []);

  const stageMediaFile = (file: File) => {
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

    setError(null);
    stagePendingAttachment({
      kind: isAudio ? 'audio' : 'image',
      blobOrFile: file,
      fileName: file.name || (isAudio ? 'audio.webm' : 'image.png'),
    });
  };

  const handleSendPendingAttachment = async () => {
    if (!activeRoomId || !pendingAttachment || isSendingAttachment) return;
    if (kickStunPenalty || ductTapePenalty) {
      setError('Вы временно оглушены и не можете отправлять сообщения');
      return;
    }
    if (stickerMutePenalty) {
      setError('Стикер-мут активен: можно отправлять только стикеры и мемы');
      return;
    }

    setIsSendingAttachment(true);
    setError(null);
    const caption = draft.trim() || null;

    try {
      if (pendingAttachment.kind === 'voice' || pendingAttachment.kind === 'audio') {
        const audioUrl = await memeService.uploadAudioFile(pendingAttachment.blobOrFile, {
          temp: true,
          prefix: pendingAttachment.kind === 'voice' ? 'voice' : 'audio',
        });
        const created = await chatService.sendMessage({
          roomId: activeRoomId,
          senderId: currentUser.id,
          content: caption,
          messageType: 'audio',
          attachmentUrl: audioUrl,
          replyToId: replyTo?.id ?? null,
          metadata: {
            kind: pendingAttachment.kind,
            file_name: pendingAttachment.fileName,
            ...(typeof pendingAttachment.durationSec === 'number'
              ? { duration_sec: pendingAttachment.durationSec }
              : {}),
            expires_at: createMediaExpiresAt(24),
          },
        });
        setMessages((prev) =>
          prev.some((m) => m.id === created.id) ? prev : [...prev, created],
        );
        const memeMission = roomMissions.find(
          (m) =>
            m.room_id === activeRoomId &&
            m.kind === 'auto' &&
            m.auto_rule === 'send_meme' &&
            !m.reward_claimed,
        );
        if (memeMission) {
          void handleClaimMission(memeMission.id, 'Отправил(а) картинку/мем в чат');
        }
      } else {
        const fileObj = pendingAttachment.blobOrFile;
        const lowerName = pendingAttachment.fileName.toLowerCase();
        const isGif = fileObj.type === 'image/gif' || lowerName.endsWith('.gif');
        const imageUrl = await memeService.uploadImageOnly(fileObj, 'chat', { temp: true });
        const created = await chatService.sendMessage({
          roomId: activeRoomId,
          senderId: currentUser.id,
          content: caption,
          messageType: 'image',
          attachmentUrl: imageUrl,
          replyToId: replyTo?.id ?? null,
          metadata: {
            expires_at: createMediaExpiresAt(24),
            ...(isGif ? { is_gif: true } : {}),
          },
        });
        setMessages((prev) =>
          prev.some((m) => m.id === created.id) ? prev : [...prev, created],
        );
        const memeMission = roomMissions.find(
          (m) =>
            m.room_id === activeRoomId &&
            m.kind === 'auto' &&
            m.auto_rule === 'send_meme' &&
            !m.reward_claimed,
        );
        if (memeMission) {
          void handleClaimMission(memeMission.id, 'Отправил(а) картинку/мем в чат');
        }
      }
      playSoundEvent('send');
      if (caption) setDraft('');
      setReplyTo(null);
      clearPendingAttachment();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отправить вложение');
    } finally {
      setIsSendingAttachment(false);
    }
  };

  const handleComposerPaste = (e: ClipboardEvent<HTMLElement>) => {
    if (!activeRoomId) return;
    const pastedImage = extractImageFromClipboardData(e.clipboardData);
    if (!pastedImage) return;
    e.preventDefault();
    stageMediaFile(pastedImage);
  };

  const handleUploadImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      stageMediaFile(file);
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

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDragOver(false);
    if (!activeRoomId) return;
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0) {
      stageMediaFile(files[0]);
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
        stagePendingAttachment({
          kind: 'voice',
          blobOrFile: blob,
          fileName: 'Голосовое сообщение',
          durationSec,
        });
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
        const reactMission = roomMissions.find(
          (m) =>
            m.room_id === activeRoomId &&
            m.kind === 'auto' &&
            m.auto_rule === 'react_message' &&
            !m.reward_claimed,
        );
        if (reactMission) {
          void handleClaimMission(reactMission.id, 'Поставил(а) реакцию в чате');
        }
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

  const handleKickMember = async (targetUserId: string, targetHandle: string) => {
    if (!activeRoom || activeRoom.type !== 'group') return;
    setError(null);
    try {
      await chatService.kickRoomMember(activeRoom.id, targetUserId);
      setRooms((prev) =>
        prev.map((r) =>
          r.id === activeRoom.id
            ? { ...r, members: r.members.filter((m) => m.user_id !== targetUserId) }
            : r,
        ),
      );
      await chatService.sendMessage({
        roomId: activeRoom.id,
        senderId: currentUser.id,
        content: `${targetHandle} исключён из канала`,
        messageType: 'system',
        metadata: { kind: 'member_kicked', target_user_id: targetUserId },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось исключить участника');
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom || activeRoom.type !== 'group') return;
    setError(null);
    const leavingRoomId = activeRoom.id;
    try {
      if (voice.activeVoiceRoomId === leavingRoomId) {
        await voice.leaveVoice();
      }
      await chatService.leaveRoom(leavingRoomId, currentUser.id);
      setIsMembersPopoverOpen(false);
      setRooms((prev) => {
        const next = prev.filter((r) => r.id !== leavingRoomId);
        setActiveRoomId((curr) => (curr === leavingRoomId ? (next[0]?.id ?? null) : curr));
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выйти из канала');
    }
  };

  const handleTransferOwnership = async (targetUserId: string, targetHandle: string) => {
    if (!activeRoom || activeRoom.type !== 'group') return;
    setError(null);
    try {
      await chatService.transferRoomOwnership(activeRoom.id, targetUserId);
      setRooms((prev) =>
        prev.map((r) =>
          r.id === activeRoom.id
            ? {
                ...r,
                created_by: targetUserId,
                members: r.members.map((m) => ({
                  ...m,
                  role:
                    m.user_id === targetUserId
                      ? 'owner'
                      : m.user_id === currentUser.id
                        ? 'member'
                        : m.role,
                })),
              }
            : r,
        ),
      );
      await chatService.sendMessage({
        roomId: activeRoom.id,
        senderId: currentUser.id,
        content: `Права владельца канала переданы ${targetHandle}`,
        messageType: 'system',
        metadata: { kind: 'ownership_transferred', new_owner_id: targetUserId },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось передать права владельца');
    }
  };

  const refreshRoomMissions = useCallback(async () => {
    try {
      const all = await gamesAiService.listMissions();
      setRoomMissions(all);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void refreshRoomMissions();
  }, [activeRoomId, messages.length, refreshRoomMissions]);

  const handleClaimMission = useCallback(
    async (missionId: string, verdict?: string) => {
      if (!activeRoomId) return;
      try {
        const res = await gamesAiService.claimRoomMission(missionId, verdict);
        if (!res.claimed) {
          setError(
            `Миссию уже выполнил ${res.already_claimed_by ?? 'другой игрок'}!`,
          );
          await refreshRoomMissions();
          return;
        }
        if (typeof res.new_balance === 'number') {
          setPtsBalance(res.new_balance);
          onBalanceChange?.(res.new_balance);
        }
        await refreshRoomMissions();
        await chatService.sendMessage({
          roomId: activeRoomId,
          senderId: currentUser.id,
          content: `👑 Гаусс: @${currentUser.handle} выполнил(а) миссию и забрал(а) +${res.reward_pts ?? 50} PTS!${verdict ? ` (${verdict})` : ''}`,
          messageType: 'system',
          metadata: { kind: 'mission_claimed', mission_id: missionId },
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Не удалось засчитать миссию');
      }
    },
    [activeRoomId, currentUser.handle, currentUser.id, onBalanceChange, refreshRoomMissions],
  );

  const handleVerifyMissionScreenshot = useCallback(
    async (
      mission: { id: string; title: string; description: string },
      file: File,
    ) => {
      if (!activeRoomId) return;
      setVerifyingMissionId(mission.id);
      setError(null);
      try {
        const verdict = await gamesAiService.verifyMissionScreenshot(
          mission.title,
          mission.description,
          file,
        );
        if (verdict.passed) {
          await handleClaimMission(mission.id, verdict.reason);
        } else {
          setError(`Гаусс не засчитал скриншот: ${verdict.reason}`);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? `Ошибка ИИ-проверки (${err.message}). Можно подтвердить кнопкой [ ПОДТВЕРДИТЬ ].`
            : 'Ошибка проверки скриншота',
        );
      } finally {
        setVerifyingMissionId(null);
      }
    },
    [activeRoomId, handleClaimMission],
  );

  // Auto-complete in-app Gauss missions (voice_chat, start_stream)
  useEffect(() => {
    if (!activeRoomId) return;
    if (voice.isConnected) {
      const voiceMission = roomMissions.find(
        (m) =>
          m.room_id === activeRoomId &&
          m.kind === 'auto' &&
          m.auto_rule === 'voice_chat' &&
          !m.reward_claimed,
      );
      if (voiceMission) {
        void handleClaimMission(voiceMission.id, 'Подключился к войс-чату');
      }
    }
    if (voice.isScreenSharing) {
      const streamMission = roomMissions.find(
        (m) =>
          m.room_id === activeRoomId &&
          m.kind === 'auto' &&
          m.auto_rule === 'start_stream' &&
          !m.reward_claimed,
      );
      if (streamMission) {
        void handleClaimMission(streamMission.id, 'Запустил демонстрацию экрана');
      }
    }
  }, [
    activeRoomId,
    voice.isConnected,
    voice.isScreenSharing,
    roomMissions,
    handleClaimMission,
  ]);

  const handleDeleteRoom = async () => {
    if (!activeRoom || activeRoom.type !== 'group') return;
    const roomId = activeRoom.id;
    if (confirmDeleteRoomId !== roomId) {
      setConfirmDeleteRoomId(roomId);
      return;
    }
    setError(null);
    try {
      if (voice.activeVoiceRoomId === roomId) {
        await voice.leaveVoice();
      }
      await chatService.deleteRoom(roomId);
      setConfirmDeleteRoomId(null);
      setIsMembersPopoverOpen(false);
      setRooms((prev) => {
        const next = prev.filter((r) => r.id !== roomId);
        setActiveRoomId((curr) => (curr === roomId ? (next[0]?.id ?? null) : curr));
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить канал');
    }
  };

  const handleToggleGaussAuto = async () => {
    if (!activeRoom || activeRoom.type !== 'group') return;
    const nextEnabled = !activeRoom.gauss_auto_enabled;
    setError(null);
    try {
      await chatService.setRoomGaussAuto(activeRoom.id, nextEnabled);
      setRooms((prev) =>
        prev.map((r) =>
          r.id === activeRoom.id ? { ...r, gauss_auto_enabled: nextEnabled } : r,
        ),
      );
      await chatService.sendMessage({
        roomId: activeRoom.id,
        senderId: currentUser.id,
        content: nextEnabled
          ? 'Гаусс-режим включён: каждые 5–10 минут при 2+ игроках в сети будут приходить опросы и приколы!'
          : 'Гаусс-режим в канале отключён.',
        messageType: 'system',
        metadata: { kind: 'gauss_toggle', enabled: nextEnabled },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось изменить настройку Гаусса');
    }
  };

  const handleAddMemberToRoom = async (friend: Profile) => {
    if (!activeRoom || activeRoom.type !== 'group') return;
    setError(null);
    try {
      await chatService.addRoomMember(activeRoom.id, friend.id);
      setRooms((prev) =>
        prev.map((r) =>
          r.id === activeRoom.id
            ? {
                ...r,
                members: [
                  ...r.members,
                  {
                    room_id: activeRoom.id,
                    user_id: friend.id,
                    role: 'member',
                    last_read_at: new Date().toISOString(),
                    joined_at: new Date().toISOString(),
                    profile: friend,
                  },
                ],
              }
            : r,
        ),
      );
      await chatService.sendMessage({
        roomId: activeRoom.id,
        senderId: currentUser.id,
        content: `@${friend.handle} добавлен(а) в канал`,
        messageType: 'system',
        metadata: { kind: 'member_added', target_user_id: friend.id },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось добавить участника');
    }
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
    <div
      className={`relative flex h-full w-full overflow-hidden bg-[#141417] ${
        effectiveSidebarDock === 'right' ? 'flex-row-reverse' : 'flex-row'
      }`}
    >
      <div
        style={{ width: `${effectiveSidebarWidth}px` }}
        className={`relative flex h-full shrink-0 flex-col bg-[#18181B] min-w-[220px] max-w-[460px] ${
          effectiveSidebarDock === 'right' ? 'border-l border-[#2E2E34]' : 'border-r border-[#2E2E34]'
        }`}
      >
        {enableDragLayout && (
          <div
            draggable
            title="Перетащите панель чатов влево или вправо"
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', 'dock:chat-sidebar');
              requestAnimationFrame(() => setDraggingChatSidebar(true));
            }}
            onDragEnd={() => setDraggingChatSidebar(false)}
            className="flex items-center justify-center border-b border-[#2E2E34] bg-[#141417] py-0.5 font-mono text-[9px] text-[#52525B] cursor-grab active:cursor-grabbing hover:text-[#84CC16]"
          >
            ⋮⋮ ЧАТЫ И ДРУЗЬЯ
          </div>
        )}
        {enableResizeLayout && (
          <div
            role="separator"
            aria-orientation="vertical"
            title="Потяните для изменения ширины списка чатов"
            onMouseDown={handleStartResizeSidebar}
            className={`absolute top-0 bottom-0 z-10 w-1 cursor-col-resize hover:bg-[#84CC16]/60 ${
              effectiveSidebarDock === 'right' ? 'left-0' : 'right-0'
            }`}
          />
        )}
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

        {/* Discord-style Voice Connection Dock */}
        {(voice.isConnected || voice.outgoingRings.length > 0) && (
          <div className="shrink-0 border-t border-[#84CC16]/40 bg-[#141417] p-2.5 font-mono">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#84CC16]">
                  <span className="h-2 w-2 rounded-full bg-[#84CC16] animate-pulse" />
                  <span>{voice.isConnected ? 'ГОЛОС ПОДКЛЮЧЁН' : 'ВЫЗОВ...'}</span>
                </div>
                <div className="truncate text-[10px] text-[#A1A1AA]">
                  {(() => {
                    const vr = rooms.find((r) => r.id === voice.activeVoiceRoomId);
                    if (!vr) return 'Голосовой канал';
                    if (vr.type === 'group') return `#${vr.name || 'комната'}`;
                    const other = vr.members.find((m) => m.user_id !== currentUser.id)?.profile;
                    return other ? other.display_name || `@${other.handle}` : 'Личный звонок';
                  })()}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void voice.leaveVoice()}
                title="Отключиться от войса"
                className="border border-red-500/60 bg-red-500/15 p-1.5 text-red-400 hover:bg-red-500 hover:text-[#141417]"
              >
                <PhoneOff className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={voice.toggleMute}
                title={voice.isMuted ? 'Включить микрофон' : 'Выключить микрофон'}
                className={`flex items-center justify-center border py-1 text-[10px] ${
                  voice.isMuted
                    ? 'border-red-500/60 bg-red-500/15 text-red-400'
                    : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16]'
                }`}
              >
                {voice.isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={voice.toggleDeafen}
                title={voice.isDeafened ? 'Включить звук' : 'Выключить звук'}
                className={`flex items-center justify-center border py-1 text-[10px] ${
                  voice.isDeafened
                    ? 'border-[#FB923C] bg-[#FB923C]/15 text-[#FB923C]'
                    : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16]'
                }`}
              >
                {voice.isDeafened ? <HeadphoneOff className="h-3.5 w-3.5" /> : <Headphones className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (voice.isScreenSharing) {
                    voice.stopScreenShare();
                  } else {
                    if (voice.activeVoiceRoomId) {
                      setActiveRoomId(voice.activeVoiceRoomId);
                    }
                    setIsVoiceStageCollapsed(false);
                    setIsVoiceScreenPopoverOpen(true);
                    if (window.squadElectron?.getScreenSources) {
                      void window.squadElectron
                        .getScreenSources()
                        .then((srcs) => setVoiceScreenSources(srcs ?? []))
                        .catch(() => setVoiceScreenSources([]));
                    }
                  }
                }}
                title={voice.isScreenSharing ? 'Остановить стрим' : 'Демонстрация экрана'}
                className={`flex items-center justify-center border py-1 text-[10px] ${
                  voice.isScreenSharing
                    ? 'border-[#84CC16] bg-[#84CC16]/20 text-[#84CC16]'
                    : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16]'
                }`}
              >
                {voice.isScreenSharing ? <MonitorOff className="h-3.5 w-3.5" /> : <Monitor className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (voice.activeVoiceRoomId) {
                    setActiveRoomId(voice.activeVoiceRoomId);
                  }
                  setIsVoiceStageCollapsed(false);
                }}
                title="Развернуть панель звонка"
                className="flex items-center justify-center border border-[#2E2E34] bg-[#242429] py-1 text-[10px] text-[#84CC16] hover:border-[#84CC16]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      <section
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onPaste={handleComposerPaste}
        className="relative flex min-w-0 flex-1 flex-col"
      >
        {draggingChatSidebar && enableDragLayout && (
          <div className="pointer-events-none absolute inset-0 z-50 flex justify-between bg-black/30 p-3 font-mono text-xs font-bold">
            {(['left', 'right'] as const).map((side) => (
              <div
                key={side}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  setChatSidebarDock(side);
                  setDraggingChatSidebar(false);
                  void saveAppConfig({ chatSidebarDock: side });
                }}
                className="pointer-events-auto flex w-28 items-center justify-center border-2 border-dashed border-[#84CC16] bg-[#141417]/85 text-[#84CC16] hover:bg-[#84CC16]/20"
              >
                {side === 'left' ? '◀ ВЛЕВО' : 'ВПРАВО ▶'}
              </div>
            ))}
          </div>
        )}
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
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2E34] bg-[#18181B] px-3 lg:px-4 py-2.5">
          <div className="min-w-0">
            <h2 className="truncate font-mono text-sm font-bold text-[#F4F4F5]">
              {activeRoomTitle}
            </h2>
            <p className="truncate font-mono text-[11px] text-[#A1A1AA]">
              {uiStyle === 'minimal' ? (
                <>
                  В сети: {onlineCount}/{activeRoom?.members.length ?? 0}
                  {activeRoom?.topic ? ` • ${activeRoom.topic}` : ''}
                </>
              ) : (
                <>
                  В СЕТИ: {onlineCount}/{activeRoom?.members.length ?? 0}
                  {activeRoom?.topic ? ` // ТЕМА: ${activeRoom.topic}` : ''} // ПИНГ: 18мс
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 lg:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsShopOpen(true)}
              className="flex items-center gap-1.5 border border-[#84CC16]/60 bg-[#242429] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#84CC16] transition-colors hover:bg-[#84CC16] hover:text-[#141417]"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              {uiStyle === 'minimal' ? 'Магазин' : 'МАГАЗИН'}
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
                  onClick={() => {
                    if (voice.isConnected && voice.activeVoiceRoomId === activeRoom.id) {
                      setIsVoiceStageCollapsed((v) => !v);
                      return;
                    }
                    if (activeRoom.type === 'dm') {
                      const other = activeRoom.members.find(
                        (m) => m.user_id !== currentUser.id,
                      )?.profile;
                      if (other) {
                        void voice.startCall({
                          roomId: activeRoom.id,
                          roomType: 'dm',
                          targets: [{ userId: other.id, handle: other.handle }],
                          inputDeviceId: getAppConfig().voiceInputDeviceId,
                        });
                      }
                    } else {
                      void voice.joinVoice(activeRoom.id, getAppConfig().voiceInputDeviceId);
                    }
                    setIsVoiceStageCollapsed(false);
                  }}
                  title={activeRoom.type === 'dm' ? 'Позвонить другу' : 'Открыть голосовой чат комнаты'}
                  className={`flex items-center gap-1.5 border px-2.5 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                    voice.isConnected && voice.activeVoiceRoomId === activeRoom.id
                      ? 'border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16]'
                      : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16] hover:text-[#84CC16]'
                  }`}
                >
                  {voice.isConnected &&
                  voice.activeVoiceRoomId === activeRoom.id &&
                  voice.participants.length > 0 ? (
                    <>
                      <span className="h-2 w-2 rounded-full bg-[#84CC16] animate-pulse" />
                      [ ВОЙС ЧАТ ({voice.participants.length}) ]
                    </>
                  ) : activeRoomVoiceParticipants.length > 0 ? (
                    <>
                      <span className="h-2 w-2 rounded-full bg-[#FB923C] animate-pulse" />
                      [ ВОЙС ЧАТ ({activeRoomVoiceParticipants.length}) ]
                    </>
                  ) : (
                    <>
                      <PhoneCall className="h-3.5 w-3.5" />
                      {activeRoom.type === 'dm' ? '[ ПОЗВОНИТЬ ]' : '[ ВОЙС ЧАТ ]'}
                    </>
                  )}
                </button>

                {activeRoom.type === 'group' && (
                <div ref={membersPopoverRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setIsMembersPopoverOpen((prev) => !prev)}
                    title="Список участников комнаты"
                    className={`flex items-center gap-1.5 border px-2.5 py-1.5 font-mono text-[11px] transition-colors ${
                      isMembersPopoverOpen
                        ? 'border-[#84CC16] bg-[#242429] text-[#84CC16]'
                        : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:border-[#84CC16] hover:text-[#F4F4F5]'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    [ УЧАСТНИКИ ({activeRoom.members.length}) ]
                  </button>

                  {isMembersPopoverOpen && (
                    <div className="absolute right-0 top-full z-30 mt-1.5 w-72 border border-[#2E2E34] bg-[#1E1E22] p-2 shadow-2xl">
                      <div className="mb-1.5 flex items-center justify-between border-b border-[#2E2E34] pb-1 font-mono text-[10px] font-bold tracking-wider text-[#A1A1AA]">
                        <span>[ УЧАСТНИКИ ({activeRoom.members.length}) ]</span>
                        <button
                          type="button"
                          onClick={() => setIsMembersPopoverOpen(false)}
                          className="text-[#71717A] hover:text-[#F4F4F5]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="max-h-60 space-y-1 overflow-y-auto">
                        {activeRoom.members.map((member) => {
                          const prof = member.profile;
                          const handle = streamerMode
                            ? '***'
                            : prof?.display_name
                              ? prof.display_name
                              : prof?.handle
                                ? `@${prof.handle}`
                                : 'ОПЕРАТОР';
                          const status = getEffectiveProfileStatus(prof);
                          const dotClass =
                            status === 'online'
                              ? 'bg-[#84CC16]'
                              : status === 'playing'
                                ? 'bg-[#FB923C]'
                                : status === 'away'
                                  ? 'bg-[#FACC15]'
                                  : status === 'dnd'
                                    ? 'bg-red-500'
                                    : 'bg-[#71717A]';
                          const statusText =
                            status === 'online'
                              ? 'В СЕТИ'
                              : status === 'playing'
                                ? prof?.playing_game
                                  ? `ИГРАЕТ В ${prof.playing_game}`
                                  : 'В ИГРЕ'
                                : status === 'away'
                                  ? 'ОТОШЁЛ'
                                  : status === 'dnd'
                                    ? 'НЕ БЕСПОКОИТЬ'
                                    : 'НЕ В СЕТИ';
                          const isRoomOwner =
                            activeRoom.type === 'group' &&
                            (activeRoom.created_by === currentUser.id ||
                              activeRoom.members.some(
                                (m) => m.user_id === currentUser.id && m.role === 'owner',
                              ));
                          const isCreator =
                            isRoomOwner ||
                            (activeRoom.type === 'group' &&
                              activeRoom.members.some(
                                (m) => m.user_id === currentUser.id && m.role === 'admin',
                              ));
                          const canKick =
                            isCreator &&
                            member.user_id !== currentUser.id &&
                            member.user_id !== activeRoom.created_by;
                          const canTransfer =
                            isRoomOwner && member.user_id !== currentUser.id;
                          return (
                            <div key={member.user_id} className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={!prof}
                                onClick={() => {
                                  if (prof) {
                                    setSelectedProfileUser(prof);
                                    setIsMembersPopoverOpen(false);
                                  }
                                }}
                                className="flex min-w-0 flex-1 items-center justify-between gap-2 border border-[#2E2E34] bg-[#242429] px-2.5 py-1.5 text-left transition-colors hover:border-[#84CC16] disabled:opacity-60"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <div className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#2E2E34] bg-[#18181B] font-mono text-[10px] font-bold text-[#84CC16]">
                                    {prof?.avatar_url ? (
                                      <img
                                        src={prof.avatar_url}
                                        alt={handle}
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      handle.slice(1, 3)
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="truncate font-mono text-xs font-bold text-[#F4F4F5]">
                                      {handle}
                                    </div>
                                    <div className="flex items-center gap-1 font-mono text-[10px] text-[#A1A1AA]">
                                      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
                                      {statusText}
                                    </div>
                                  </div>
                                </div>
                              </button>
                              {canTransfer && (
                                <button
                                  type="button"
                                  title={`Передать права владельца ${handle}`}
                                  onClick={() => void handleTransferOwnership(member.user_id, handle)}
                                  className="flex h-[42px] shrink-0 items-center justify-center border border-[#FACC15]/40 bg-[#FACC15]/10 px-2 font-mono text-[10px] font-bold text-[#FACC15] transition-colors hover:bg-[#FACC15] hover:text-[#141417]"
                                >
                                  <Crown className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {canKick && (
                                <button
                                  type="button"
                                  title={`Исключить ${handle}`}
                                  onClick={() => void handleKickMember(member.user_id, handle)}
                                  className="flex h-[42px] shrink-0 items-center justify-center border border-red-500/40 bg-red-500/10 px-2 font-mono text-[10px] font-bold text-red-400 transition-colors hover:bg-red-500 hover:text-[#141417]"
                                >
                                  <UserMinus className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {activeRoom.type === 'group' && (() => {
                        const isOwner =
                          activeRoom.created_by === currentUser.id ||
                          activeRoom.members.some(
                            (m) => m.user_id === currentUser.id && m.role === 'owner',
                          );
                        const isAdminOrOwner =
                          isOwner ||
                          activeRoom.members.some(
                            (m) => m.user_id === currentUser.id && m.role === 'admin',
                          );
                        const addableFriends = friends.filter(
                          (f) => !activeRoom.members.some((m) => m.user_id === f.id),
                        );
                        return (
                          <div className="mt-2 space-y-1.5 border-t border-[#2E2E34] pt-2">
                            {isAdminOrOwner && (
                              <div>
                                <button
                                  type="button"
                                  onClick={() => setShowAddMemberList((v) => !v)}
                                  className="flex w-full items-center justify-center gap-1.5 border border-[#84CC16]/50 bg-[#84CC16]/10 px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#84CC16] transition-colors hover:bg-[#84CC16] hover:text-[#141417]"
                                >
                                  <UserPlus className="h-3.5 w-3.5" />
                                  [ + ДОБАВИТЬ В КАНАЛ ]
                                </button>
                                {showAddMemberList && (
                                  <div className="mt-1.5 max-h-32 space-y-1 overflow-y-auto border border-[#2E2E34] bg-[#141417] p-1.5">
                                    {addableFriends.length === 0 ? (
                                      <p className="px-1 py-1 font-mono text-[10px] text-[#71717A]">
                                        Все друзья уже в канале
                                      </p>
                                    ) : (
                                      addableFriends.map((f) => (
                                        <button
                                          key={f.id}
                                          type="button"
                                          onClick={() => void handleAddMemberToRoom(f)}
                                          className="flex w-full items-center justify-between border border-[#2E2E34] bg-[#1E1E22] px-2 py-1 font-mono text-[10px] text-[#F4F4F5] hover:border-[#84CC16] hover:text-[#84CC16]"
                                        >
                                          <span className="truncate">
                                            {streamerMode ? '***' : (f.display_name || `@${f.handle}`)}
                                          </span>
                                          <span className="font-bold text-[#84CC16]">[ + ]</span>
                                        </button>
                                      ))
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                            {isAdminOrOwner && (
                              <button
                                type="button"
                                onClick={() => void handleToggleGaussAuto()}
                                className={`flex w-full items-center justify-center gap-1.5 border px-2.5 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                                  activeRoom.gauss_auto_enabled
                                    ? 'border-[#FACC15] bg-[#FACC15]/20 text-[#FACC15]'
                                    : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:border-[#FACC15]/60 hover:text-[#FACC15]'
                                }`}
                              >
                                <Bot className="h-3.5 w-3.5" />
                                {activeRoom.gauss_auto_enabled
                                  ? '[ ГАУСС-АВТО: ВКЛ ]'
                                  : '[ ГАУСС-АВТО: ВЫКЛ ]'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleLeaveRoom()}
                              className="flex w-full items-center justify-center gap-1.5 border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 font-mono text-[11px] font-bold text-red-400 transition-colors hover:bg-red-500 hover:text-[#141417]"
                            >
                              <LogOut className="h-3.5 w-3.5" />
                              [ ВЫЙТИ ИЗ КАНАЛА ]
                            </button>
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteRoom()}
                                className="flex w-full items-center justify-center gap-1.5 border border-red-600/60 bg-red-600/15 px-2.5 py-1.5 font-mono text-[11px] font-bold text-red-300 transition-colors hover:bg-red-600 hover:text-[#141417]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                {confirmDeleteRoomId === activeRoom.id
                                  ? '[ ТОЧНО УДАЛИТЬ КАНАЛ? ]'
                                  : '[ УДАЛИТЬ КАНАЛ ]'}
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
                )}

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

        {voice.callStatusNotice && (
          <div className="flex items-center justify-between border-b border-[#FB923C]/40 bg-[#FB923C]/10 px-4 py-1.5 font-mono text-xs text-[#FB923C]">
            <span>{voice.callStatusNotice}</span>
            <button type="button" onClick={voice.clearCallStatusNotice}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {activeRoom &&
          voice.isConnected &&
          voice.activeVoiceRoomId === activeRoom.id &&
          !isVoiceStageCollapsed &&
          (uiStyle !== 'minimal' ? (
            <div className="relative border-b border-[#84CC16]/40 bg-[#18181B] px-4 py-4 font-mono">
              <div className="mb-1 flex items-center justify-between text-[10px]">
                <span className="text-[#71717A]">[ ГОЛОСОВОЙ КАНАЛ ]</span>
                <div className="flex items-center gap-2">
                  {voice.voicePingMs !== null && voice.voicePingMs !== undefined && (
                    <span
                      className={`border px-1.5 py-0.5 font-bold ${
                        voice.voicePingMs <= 60
                          ? 'border-[#84CC16]/50 text-[#84CC16]'
                          : voice.voicePingMs <= 140
                            ? 'border-[#FB923C]/50 text-[#FB923C]'
                            : 'border-red-500/50 text-red-400'
                      }`}
                    >
                      ПИНГ: {voice.voicePingMs} мс ({voice.voiceConnectionType === 'relay' ? 'TURN' : 'P2P'})
                    </span>
                  )}
                  {(voice.voiceConnectionType === 'relay' || (voice.voicePingMs ?? 0) > 120) && (
                    <button
                      type="button"
                      onClick={() => voice.optimizeVoiceLatency?.()}
                      title="Пересобрать прямое P2P-соединение и уменьшить буфер задержки"
                      className="border border-[#FB923C]/60 bg-[#FB923C]/10 px-1.5 py-0.5 font-bold text-[#FB923C] hover:bg-[#FB923C] hover:text-[#141417]"
                    >
                      [ УМЕНЬШИТЬ ПИНГ ]
                    </button>
                  )}
                </div>
              </div>
              {voice.voiceError && (
                <div className="mb-2 text-center text-xs text-red-400">
                  {voice.voiceError}
                </div>
              )}

              {/* Centered avatars in classic retro-tactile style */}
              <div className="flex flex-wrap items-center justify-center gap-4 py-1.5">
                {voice.participants.map((p) => {
                  const display = streamerMode
                    ? '***'
                    : p.displayName || (p.handle ? `@${p.handle}` : 'ОПЕРАТОР');
                  const initials = display.replace(/^@/, '').slice(0, 2).toUpperCase();
                  return (
                    <div key={p.userId} className="flex flex-col items-center gap-1.5">
                      <div
                        className={`relative flex h-14 w-14 items-center justify-center border-2 bg-[#242429] text-sm font-bold text-[#F4F4F5] transition-all ${
                          p.isSpeaking
                            ? 'border-[#84CC16] shadow-[0_0_16px_rgba(132,204,22,0.45)]'
                            : 'border-[#2E2E34]'
                        }`}
                      >
                        {p.avatarUrl ? (
                          <img
                            src={p.avatarUrl}
                            alt={display}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="text-[#84CC16]">{initials}</span>
                        )}
                        {p.isScreenSharing && (
                          <span className="absolute -bottom-1.5 border border-[#FB923C] bg-[#141417] px-1 py-0.2 text-[8px] font-bold text-[#FB923C]">
                            LIVE
                          </span>
                        )}
                        {(p.isMuted || p.isDeafened) && (
                          <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center border border-[#2E2E34] bg-[#141417]">
                            {p.isDeafened ? (
                              <HeadphoneOff className="h-3 w-3 text-[#FB923C]" />
                            ) : (
                              <MicOff className="h-3 w-3 text-red-400" />
                            )}
                          </span>
                        )}
                      </div>
                      <span
                        className={`max-w-[100px] truncate text-[11px] font-bold ${
                          p.isSpeaking ? 'text-[#84CC16]' : 'text-[#A1A1AA]'
                        }`}
                      >
                        {display}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Embedded screen share stage (classic) */}
              {Object.entries(voice.remoteScreenStreams).map(([peerId, stream]) => {
                const peer = voice.participants.find((u) => u.userId === peerId);
                const peerName = streamerMode
                  ? '***'
                  : peer?.displayName || (peer?.handle ? `@${peer.handle}` : 'Экран');
                const isScreenMuted = Boolean(mutedScreenPeers[peerId]);
                return (
                  <div key={peerId} className="mx-auto mt-3 max-w-2xl border border-[#2E2E34] bg-[#141417] p-2">
                    <div className="mb-1.5 flex items-center justify-between text-[10px] text-[#84CC16]">
                      <span>СТРИМ: {peerName}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setMutedScreenPeers((prev) => ({
                              ...prev,
                              [peerId]: !prev[peerId],
                            }))
                          }
                          title={isScreenMuted ? 'Включить звук демки' : 'Выключить звук демки'}
                          className={`flex items-center gap-1 border px-2 py-0.5 ${
                            isScreenMuted
                              ? 'border-red-500/60 bg-red-500/15 text-red-400'
                              : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16]'
                          }`}
                        >
                          {isScreenMuted ? (
                            <VolumeX className="h-3 w-3" />
                          ) : (
                            <Volume2 className="h-3 w-3" />
                          )}
                          {isScreenMuted ? '[ ЗВУК ВЫКЛ ]' : '[ ЗВУК ]'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openScreenPopoutWindow(stream, `Стрим: ${peerName}`)}
                          className="border border-[#2E2E34] bg-[#242429] px-2 py-0.5 text-[#F4F4F5] hover:border-[#84CC16]"
                        >
                          [ В ОТДЕЛЬНОМ ОКНЕ ]
                        </button>
                      </div>
                    </div>
                    <video
                      autoPlay
                      playsInline
                      muted
                      ref={(el) => {
                        if (el && el.srcObject !== stream) {
                          el.srcObject = stream;
                        }
                      }}
                      className="max-h-60 w-full bg-black object-contain"
                    />
                    <audio
                      autoPlay
                      playsInline
                      muted={isScreenMuted}
                      ref={(el) => {
                        if (!el) return;
                        if (el.srcObject !== stream) el.srcObject = stream;
                        el.muted = isScreenMuted;
                        const sinkId = getAppConfig().voiceOutputDeviceId?.trim() || 'default';
                        const sinkable = el as HTMLAudioElement & {
                          setSinkId?: (id: string) => Promise<void>;
                        };
                        if (typeof sinkable.setSinkId === 'function') {
                          void sinkable.setSinkId(sinkId).catch(() => {});
                        }
                      }}
                      className="hidden"
                    />
                  </div>
                );
              })}

              {/* Centered control bar in classic retro-tactile style */}
              <div className="mt-3 flex items-center justify-center gap-2">
                <div className="relative flex items-center gap-1.5 border border-[#2E2E34] bg-[#1E1E22] px-2 py-1.5 shadow-xl">
                  <button
                    type="button"
                    onClick={voice.toggleMute}
                    title={voice.isMuted ? 'Включить микрофон' : 'Выключить микрофон'}
                    className={`flex h-9 w-9 items-center justify-center border transition-colors ${
                      voice.isMuted
                        ? 'border-red-500/60 bg-red-500/15 text-red-400'
                        : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16] hover:text-[#84CC16]'
                    }`}
                  >
                    {voice.isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={voice.toggleDeafen}
                    title={voice.isDeafened ? 'Включить звук' : 'Отключить звук'}
                    className={`flex h-9 w-9 items-center justify-center border transition-colors ${
                      voice.isDeafened
                        ? 'border-[#FB923C]/60 bg-[#FB923C]/15 text-[#FB923C]'
                        : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16] hover:text-[#84CC16]'
                    }`}
                  >
                    {voice.isDeafened ? (
                      <HeadphoneOff className="h-4 w-4" />
                    ) : (
                      <Headphones className="h-4 w-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (voice.isScreenSharing) {
                        voice.stopScreenShare();
                        setIsVoiceScreenPopoverOpen(false);
                        return;
                      }
                      setIsVoiceScreenPopoverOpen(true);
                      setIsVoiceMoreOpen(false);
                      if (window.squadElectron?.getScreenSources) {
                        void window.squadElectron
                          .getScreenSources()
                          .then((srcs) => setVoiceScreenSources(srcs ?? []))
                          .catch(() => setVoiceScreenSources([]));
                      }
                    }}
                    title={voice.isScreenSharing ? 'Остановить трансляцию' : 'Демонстрация экрана'}
                    className={`flex h-9 w-9 items-center justify-center border transition-colors ${
                      voice.isScreenSharing
                        ? 'border-[#84CC16] bg-[#84CC16] text-[#141417]'
                        : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16] hover:text-[#84CC16]'
                    }`}
                  >
                    {voice.isScreenSharing ? (
                      <MonitorOff className="h-4 w-4" />
                    ) : (
                      <Monitor className="h-4 w-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsVoiceMoreOpen((prev) => !prev);
                      setIsVoiceScreenPopoverOpen(false);
                    }}
                    title="Ещё (пригласить, лог, свернуть)"
                    className="flex h-9 w-9 items-center justify-center border border-[#2E2E34] bg-[#242429] text-[#A1A1AA] transition-colors hover:border-[#84CC16] hover:text-[#F4F4F5]"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>

                  {isVoiceMoreOpen && (
                    <div className="absolute bottom-full right-0 z-40 mb-2 w-64 border border-[#2E2E34] bg-[#18181B] p-2 text-xs text-[#F4F4F5] shadow-2xl">
                      <button
                        type="button"
                        onClick={() => {
                          setIsVoiceStageCollapsed(true);
                          setIsVoiceMoreOpen(false);
                        }}
                        className="mb-1.5 w-full border border-[#2E2E34] bg-[#242429] px-2.5 py-1.5 text-left text-[10px] hover:border-[#84CC16]"
                      >
                        [ СВЕРНУТЬ ПАНЕЛЬ ]
                      </button>
                      {activeRoom.members
                        .filter(
                          (m) =>
                            m.user_id !== currentUser.id &&
                            !voice.participants.some((p) => p.userId === m.user_id),
                        )
                        .map((m) => {
                          const label = streamerMode
                            ? '***'
                            : m.profile?.display_name || `@${m.profile?.handle ?? 'user'}`;
                          return (
                            <button
                              key={m.user_id}
                              type="button"
                              onClick={() => {
                                void voice.inviteMemberToVoice(
                                  m.user_id,
                                  m.profile?.handle,
                                  activeRoom.type,
                                  activeRoom.name ?? undefined,
                                );
                                setIsVoiceMoreOpen(false);
                              }}
                              className="mb-1 flex w-full items-center justify-between border border-[#2E2E34] bg-[#242429] px-2.5 py-1.5 text-left text-[10px] hover:border-[#84CC16]"
                            >
                              <span className="truncate">ПОЗВАТЬ: {label}</span>
                              <span className="text-[#84CC16]">+</span>
                            </button>
                          );
                        })}
                      <div className="mb-1.5 border border-[#2E2E34] bg-[#242429] p-2">
                        <div className="mb-1 flex items-center justify-between text-[10px] text-[#A1A1AA]">
                          <span>УСИЛЕНИЕ МИКР.</span>
                          <span className="font-bold text-[#84CC16]">
                            {Math.round(voiceInputGain * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={300}
                          step={5}
                          value={Math.round(voiceInputGain * 100)}
                          onChange={(e) => {
                            const g = Number(e.target.value) / 100;
                            setVoiceInputGain(g);
                            void saveAppConfig({ voiceInputGain: g });
                          }}
                          className="w-full accent-[#84CC16]"
                        />
                      </div>
                      {voice.participants
                        .filter((p) => p.userId !== currentUser.id)
                        .map((p) => {
                          const pName = streamerMode
                            ? '***'
                            : p.displayName || `@${p.handle}`;
                          const volPct = Math.round((voice.peerVolumes[p.userId] ?? 1) * 100);
                          return (
                            <div
                              key={p.userId}
                              className="mb-1.5 border border-[#2E2E34] bg-[#242429] p-2"
                            >
                              <div className="mb-1 flex items-center justify-between text-[10px]">
                                <span className="truncate">{pName}</span>
                                <span className="text-[#84CC16]">{volPct}%</span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={200}
                                step={5}
                                value={volPct}
                                onChange={(e) =>
                                  voice.setPeerVolume(p.userId, Number(e.target.value) / 100)
                                }
                                className="w-full accent-[#84CC16]"
                              />
                            </div>
                          );
                        })}
                      <button
                        type="button"
                        onClick={() => setIsVoiceLogsOpen((prev) => !prev)}
                        className="mt-1 w-full border border-[#2E2E34] px-2.5 py-1 text-left text-[10px] text-[#A1A1AA] hover:border-[#84CC16] hover:text-[#F4F4F5]"
                      >
                        {isVoiceLogsOpen ? '[ СКРЫТЬ ЛОГ ]' : '[ ЛОГ ВОЙСА ]'}
                      </button>
                      {isVoiceLogsOpen && (
                        <div className="mt-1.5 max-h-28 overflow-y-auto border border-[#2E2E34] bg-[#141417] p-1.5 text-[9px] text-[#A1A1AA]">
                          {(voice.voiceLogs ?? []).slice(-12).map((line, i) => (
                            <div key={i} className="truncate">
                              {line}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void voice.leaveVoice()}
                  title="Отключиться"
                  className="flex h-10 w-12 items-center justify-center border border-red-500/70 bg-red-500 text-[#141417] shadow-lg transition-colors hover:bg-red-400"
                >
                  <PhoneOff className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="relative border-b border-white/10 bg-[#0B0C0F] px-4 py-4">
              <div className="mb-1 flex items-center justify-end gap-2 text-[11px]">
                {voice.voicePingMs !== null && voice.voicePingMs !== undefined && (
                  <span
                    className={`rounded-full px-2 py-0.5 font-medium ${
                      voice.voicePingMs <= 60
                        ? 'bg-[#23A55A]/15 text-[#23A55A]'
                        : voice.voicePingMs <= 140
                          ? 'bg-[#F0B232]/15 text-[#F0B232]'
                          : 'bg-[#DA373C]/15 text-[#F23F43]'
                    }`}
                  >
                    {voice.voicePingMs} мс • {voice.voiceConnectionType === 'relay' ? 'TURN' : 'P2P'}
                  </span>
                )}
                {(voice.voiceConnectionType === 'relay' || (voice.voicePingMs ?? 0) > 120) && (
                  <button
                    type="button"
                    onClick={() => voice.optimizeVoiceLatency?.()}
                    title="Пересобрать прямое P2P-соединение и уменьшить буфер задержки"
                    className="rounded-full bg-[#F0B232]/20 px-2.5 py-0.5 text-[10px] font-semibold text-[#F0B232] hover:bg-[#F0B232]/30"
                  >
                    Уменьшить пинг
                  </button>
                )}
              </div>
              {voice.voiceError && (
                <div className="mb-2 text-center text-xs text-red-400">
                  {voice.voiceError}
                </div>
              )}

              {/* Centered round avatars like Discord */}
              <div className="flex flex-wrap items-center justify-center gap-4 py-2">
                {voice.participants.map((p) => {
                  const display = streamerMode
                    ? '***'
                    : p.displayName || (p.handle ? p.handle : 'Оператор');
                  const initials = display.slice(0, 2).toUpperCase();
                  return (
                    <div key={p.userId} className="flex flex-col items-center gap-1.5">
                      <div
                        className={`relative flex h-16 w-16 items-center justify-center rounded-full bg-[#1E2028] text-sm font-bold text-[#F2F3F5] transition-all ${
                          p.isSpeaking
                            ? 'ring-4 ring-[#23A55A] shadow-[0_0_18px_rgba(35,165,90,0.45)]'
                            : 'ring-2 ring-white/10'
                        }`}
                      >
                        {p.avatarUrl ? (
                          <img
                            src={p.avatarUrl}
                            alt={display}
                            className="h-full w-full rounded-full object-cover"
                          />
                        ) : (
                          <span>{initials}</span>
                        )}
                        {p.isScreenSharing && (
                          <span className="absolute -bottom-1 rounded-full bg-[#DA373C] px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider text-white">
                            LIVE
                          </span>
                        )}
                        {(p.isMuted || p.isDeafened) && (
                          <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#1E1F22] ring-2 ring-[#0B0C0F]">
                            {p.isDeafened ? (
                              <HeadphoneOff className="h-3 w-3 text-[#F23F43]" />
                            ) : (
                              <MicOff className="h-3 w-3 text-[#F0B232]" />
                            )}
                          </span>
                        )}
                      </div>
                      <span className="max-w-[100px] truncate text-[11px] font-medium text-[#DBDEE1]">
                        {display}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Embedded screen share stage */}
              {Object.entries(voice.remoteScreenStreams).map(([peerId, stream]) => {
                const peer = voice.participants.find((u) => u.userId === peerId);
                const peerName = streamerMode
                  ? '***'
                  : peer?.displayName || (peer?.handle ? peer.handle : 'Экран');
                const isScreenMuted = Boolean(mutedScreenPeers[peerId]);
                return (
                  <div
                    key={peerId}
                    className="mx-auto mt-3 max-w-2xl overflow-hidden rounded-xl border border-white/10 bg-black"
                  >
                    <div className="flex items-center justify-between bg-[#16171D] px-3 py-1.5 text-[11px] text-[#DBDEE1]">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <span className="rounded-full bg-[#DA373C] px-1.5 py-0.5 text-[9px] font-bold text-white">
                          В ЭФИРЕ
                        </span>
                        {peerName}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setMutedScreenPeers((prev) => ({
                              ...prev,
                              [peerId]: !prev[peerId],
                            }))
                          }
                          title={isScreenMuted ? 'Включить звук демки' : 'Выключить звук демки'}
                          className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium ${
                            isScreenMuted
                              ? 'bg-[#DA373C]/20 text-[#F23F43]'
                              : 'bg-white/10 text-white hover:bg-white/20'
                          }`}
                        >
                          {isScreenMuted ? (
                            <VolumeX className="h-3 w-3" />
                          ) : (
                            <Volume2 className="h-3 w-3" />
                          )}
                          {isScreenMuted ? 'Без звука' : 'Звук'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openScreenPopoutWindow(stream, `Стрим: ${peerName}`)}
                          className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-white/20"
                        >
                          В отдельном окне
                        </button>
                      </div>
                    </div>
                    <video
                      autoPlay
                      playsInline
                      muted
                      ref={(el) => {
                        if (el && el.srcObject !== stream) {
                          el.srcObject = stream;
                        }
                      }}
                      className="max-h-64 w-full bg-black object-contain"
                    />
                    <audio
                      autoPlay
                      playsInline
                      muted={isScreenMuted}
                      ref={(el) => {
                        if (!el) return;
                        if (el.srcObject !== stream) el.srcObject = stream;
                        el.muted = isScreenMuted;
                        const sinkId = getAppConfig().voiceOutputDeviceId?.trim() || 'default';
                        const sinkable = el as HTMLAudioElement & {
                          setSinkId?: (id: string) => Promise<void>;
                        };
                        if (typeof sinkable.setSinkId === 'function') {
                          void sinkable.setSinkId(sinkId).catch(() => {});
                        }
                      }}
                      className="hidden"
                    />
                  </div>
                );
              })}

              {/* Centered Discord-style pill control bar */}
              <div className="mt-3 flex items-center justify-center gap-2">
                <div className="relative flex items-center gap-1.5 rounded-full border border-white/10 bg-[#1E1F22] px-2.5 py-1.5 shadow-xl">
                  <button
                    type="button"
                    onClick={voice.toggleMute}
                    title={voice.isMuted ? 'Включить микрофон' : 'Выключить микрофон'}
                    className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                      voice.isMuted
                        ? 'bg-[#DA373C]/20 text-[#F23F43] hover:bg-[#DA373C]/30'
                        : 'bg-[#2B2D31] text-[#DBDEE1] hover:bg-[#35373C]'
                    }`}
                  >
                    {voice.isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={voice.toggleDeafen}
                    title={voice.isDeafened ? 'Включить звук' : 'Отключить звук'}
                    className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                      voice.isDeafened
                        ? 'bg-[#DA373C]/20 text-[#F23F43] hover:bg-[#DA373C]/30'
                        : 'bg-[#2B2D31] text-[#DBDEE1] hover:bg-[#35373C]'
                    }`}
                  >
                    {voice.isDeafened ? (
                      <HeadphoneOff className="h-4 w-4" />
                    ) : (
                      <Headphones className="h-4 w-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (voice.isScreenSharing) {
                        voice.stopScreenShare();
                        setIsVoiceScreenPopoverOpen(false);
                        return;
                      }
                      const next = !isVoiceScreenPopoverOpen;
                      setIsVoiceScreenPopoverOpen(next);
                      setIsVoiceMoreOpen(false);
                      if (next && window.squadElectron?.getScreenSources) {
                        void window.squadElectron
                          .getScreenSources()
                          .then((srcs) => setVoiceScreenSources(srcs ?? []))
                          .catch(() => setVoiceScreenSources([]));
                      }
                    }}
                    title={voice.isScreenSharing ? 'Остановить трансляцию' : 'Демонстрация экрана'}
                    className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                      voice.isScreenSharing
                        ? 'bg-[#23A55A] text-white hover:bg-[#1E8E4C]'
                        : 'bg-[#2B2D31] text-[#DBDEE1] hover:bg-[#35373C]'
                    }`}
                  >
                    {voice.isScreenSharing ? (
                      <MonitorOff className="h-4 w-4" />
                    ) : (
                      <Monitor className="h-4 w-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsVoiceMoreOpen((prev) => !prev);
                      setIsVoiceScreenPopoverOpen(false);
                    }}
                    title="Ещё (пригласить, лог, свернуть)"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2B2D31] text-[#DBDEE1] transition-colors hover:bg-[#35373C]"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>

                  {isVoiceMoreOpen && (
                    <div className="absolute bottom-full right-0 z-40 mb-2 w-64 rounded-xl border border-white/10 bg-[#1E1F22] p-2.5 text-xs text-[#DBDEE1] shadow-2xl">
                      <button
                        type="button"
                        onClick={() => {
                          setIsVoiceStageCollapsed(true);
                          setIsVoiceMoreOpen(false);
                        }}
                        className="mb-1.5 w-full rounded-md bg-[#2B2D31] px-2.5 py-1.5 text-left text-[11px] hover:bg-[#35373C]"
                      >
                        Свернуть панель звонка
                      </button>
                      {activeRoom.members
                        .filter(
                          (m) =>
                            m.user_id !== currentUser.id &&
                            !voice.participants.some((p) => p.userId === m.user_id),
                        )
                        .map((m) => {
                          const label = streamerMode
                            ? '***'
                            : m.profile?.display_name || `@${m.profile?.handle ?? 'user'}`;
                          return (
                            <button
                              key={m.user_id}
                              type="button"
                              onClick={() => {
                                void voice.inviteMemberToVoice(
                                  m.user_id,
                                  m.profile?.handle,
                                  activeRoom.type,
                                  activeRoom.name ?? undefined,
                                );
                                setIsVoiceMoreOpen(false);
                              }}
                              className="mb-1 flex w-full items-center justify-between rounded-md bg-[#2B2D31] px-2.5 py-1.5 text-left text-[11px] hover:bg-[#35373C]"
                            >
                              <span className="truncate">Позвать: {label}</span>
                              <span className="text-[#23A55A]">+</span>
                            </button>
                          );
                        })}
                      <div className="mb-1.5 rounded-md bg-[#2B2D31] p-2">
                        <div className="mb-1 flex items-center justify-between text-[10px] text-[#949BA4]">
                          <span>Усиление микрофона</span>
                          <span className="font-semibold text-[#818CF8]">
                            {Math.round(voiceInputGain * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={300}
                          step={5}
                          value={Math.round(voiceInputGain * 100)}
                          onChange={(e) => {
                            const g = Number(e.target.value) / 100;
                            setVoiceInputGain(g);
                            void saveAppConfig({ voiceInputGain: g });
                          }}
                          className="w-full accent-[#5865F2]"
                        />
                      </div>
                      {voice.participants
                        .filter((p) => p.userId !== currentUser.id)
                        .map((p) => {
                          const pName = streamerMode
                            ? '***'
                            : p.displayName || `@${p.handle}`;
                          const volPct = Math.round((voice.peerVolumes[p.userId] ?? 1) * 100);
                          return (
                            <div
                              key={p.userId}
                              className="mb-1.5 rounded-md bg-[#2B2D31] p-2"
                            >
                              <div className="mb-1 flex items-center justify-between text-[10px]">
                                <span className="truncate">{pName}</span>
                                <span className="text-[#818CF8]">{volPct}%</span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={200}
                                step={5}
                                value={volPct}
                                onChange={(e) =>
                                  voice.setPeerVolume(p.userId, Number(e.target.value) / 100)
                                }
                                className="w-full accent-[#5865F2]"
                              />
                            </div>
                          );
                        })}
                      <button
                        type="button"
                        onClick={() => setIsVoiceLogsOpen((prev) => !prev)}
                        className="mt-1 w-full rounded-md border border-white/10 px-2.5 py-1 text-left text-[10px] text-[#949BA4] hover:text-white"
                      >
                        {isVoiceLogsOpen ? 'Скрыть лог войса' : 'Лог войса (отладка)'}
                      </button>
                      {isVoiceLogsOpen && (
                        <div className="mt-1.5 max-h-28 overflow-y-auto rounded bg-black/50 p-1.5 font-mono text-[9px] text-[#949BA4]">
                          {(voice.voiceLogs ?? []).slice(-12).map((line, i) => (
                            <div key={i} className="truncate">
                              {line}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void voice.leaveVoice()}
                  title="Отключиться"
                  className="flex h-10 w-14 items-center justify-center rounded-full bg-[#DA373C] text-white shadow-lg transition-colors hover:bg-[#A1282C]"
                >
                  <PhoneOff className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}

        {isVoiceScreenPopoverOpen && !voice.isScreenSharing && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div
              className={
                uiStyle === 'minimal'
                  ? 'w-full max-w-sm rounded-xl border border-white/10 bg-[#1E1F22] p-4 text-xs text-[#DBDEE1] shadow-2xl'
                  : 'w-full max-w-sm border border-[#2E2E34] bg-[#18181B] p-4 font-mono text-xs text-[#F4F4F5] shadow-2xl'
              }
            >
              <div className="mb-3 flex items-center justify-between">
                <span
                  className={
                    uiStyle === 'minimal'
                      ? 'text-sm font-bold text-white'
                      : 'text-xs font-bold tracking-wider text-[#84CC16]'
                  }
                >
                  {uiStyle === 'minimal' ? 'Демонстрация экрана' : '[ ДЕМОНСТРАЦИЯ ЭКРАНА ]'}
                </span>
                <button
                  type="button"
                  onClick={() => setIsVoiceScreenPopoverOpen(false)}
                  className="text-[#949BA4] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mb-2 flex gap-1">
                {(['480p', '720p', '1080p'] as const).map((res) => (
                  <button
                    key={res}
                    type="button"
                    onClick={() => setVoiceScreenRes(res)}
                    className={`flex-1 py-1.5 text-[11px] font-semibold ${
                      uiStyle === 'minimal'
                        ? voiceScreenRes === res
                          ? 'rounded-md bg-[#5865F2] text-white'
                          : 'rounded-md bg-[#2B2D31] text-[#949BA4] hover:text-white'
                        : voiceScreenRes === res
                          ? 'border border-[#84CC16] bg-[#84CC16] text-[#141417]'
                          : 'border border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:border-[#84CC16]'
                    }`}
                  >
                    {res}
                  </button>
                ))}
              </div>
              <div className="mb-2 flex gap-1">
                {([30, 60] as const).map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    onClick={() => setVoiceScreenFps(fps)}
                    className={`flex-1 py-1.5 text-[11px] font-semibold ${
                      uiStyle === 'minimal'
                        ? voiceScreenFps === fps
                          ? 'rounded-md bg-[#5865F2] text-white'
                          : 'rounded-md bg-[#2B2D31] text-[#949BA4] hover:text-white'
                        : voiceScreenFps === fps
                          ? 'border border-[#84CC16] bg-[#84CC16] text-[#141417]'
                          : 'border border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:border-[#84CC16]'
                    }`}
                  >
                    {fps} FPS
                  </button>
                ))}
              </div>
              <label
                className={`mb-3 flex cursor-pointer items-center justify-between px-3 py-2 text-[11px] ${
                  uiStyle === 'minimal'
                    ? 'rounded-md bg-[#2B2D31]'
                    : 'border border-[#2E2E34] bg-[#242429]'
                }`}
              >
                <span>Транслировать звук (ПК)</span>
                <input
                  type="checkbox"
                  checked={voiceScreenAudio}
                  onChange={(e) => setVoiceScreenAudio(e.target.checked)}
                />
              </label>
              {voiceScreenSources.length > 0 ? (
                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {voiceScreenSources.map((src) => (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => {
                        setIsVoiceScreenPopoverOpen(false);
                        void voice.startScreenShare(
                          src.id,
                          voiceScreenRes,
                          voiceScreenFps,
                          voiceScreenAudio,
                        );
                      }}
                      className={`flex w-full items-center gap-2.5 p-2 text-left text-[11px] ${
                        uiStyle === 'minimal'
                          ? 'rounded-md bg-[#2B2D31] hover:bg-[#35373C]'
                          : 'border border-[#2E2E34] bg-[#242429] hover:border-[#84CC16]'
                      }`}
                    >
                      {src.thumbnailDataUrl && (
                        <img
                          src={src.thumbnailDataUrl}
                          alt={src.name}
                          className="h-9 w-14 shrink-0 object-cover"
                        />
                      )}
                      <span className="truncate font-medium">{src.name}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsVoiceScreenPopoverOpen(false);
                    void voice.startScreenShare(
                      null,
                      voiceScreenRes,
                      voiceScreenFps,
                      voiceScreenAudio,
                    );
                  }}
                  className={`w-full py-2 font-semibold ${
                    uiStyle === 'minimal'
                      ? 'rounded-md bg-[#5865F2] text-white hover:bg-[#4752C4]'
                      : 'border border-[#84CC16] bg-[#84CC16] text-[#141417] hover:bg-[#a3e635]'
                  }`}
                >
                  {uiStyle === 'minimal' ? 'Выбрать экран' : '[ ВЫБРАТЬ ЭКРАН ]'}
                </button>
              )}
            </div>
          </div>
        )}

        {activeRoom &&
          activeRoomVoiceParticipants.length > 0 &&
          !(voice.isConnected && voice.activeVoiceRoomId === activeRoom.id) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#84CC16]/50 bg-[#18181B] px-4 py-2 font-mono text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#84CC16] animate-pulse" />
                <span className="font-bold text-[#84CC16]">
                  В ГОЛОСОВОМ КАНАЛЕ ({activeRoomVoiceParticipants.length}):
                </span>
                <span className="truncate text-[#F4F4F5]">
                  {activeRoomVoiceParticipants
                    .map((p) => (streamerMode ? '@***' : `@${p.handle}`))
                    .join(', ')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  void voice.joinVoice(activeRoom.id, getAppConfig().voiceInputDeviceId);
                  setIsVoiceStageCollapsed(false);
                }}
                className="shrink-0 border border-[#84CC16] bg-[#84CC16] px-3 py-1 font-mono text-[11px] font-bold text-[#141417] hover:bg-[#a3e635]"
              >
                [ ВОЙТИ В ГОЛОС ]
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
            onJoinVoiceInvite={(targetRoomId) => {
              setActiveRoomId(targetRoomId);
              void voice.joinVoice(targetRoomId, getAppConfig().voiceInputDeviceId);
              setIsVoiceStageCollapsed(false);
            }}
            roomMissions={roomMissions}
            verifyingMissionId={verifyingMissionId}
            onVerifyMissionScreenshot={handleVerifyMissionScreenshot}
            onClaimMission={handleClaimMission}
            onMarkRoomRead={handleMarkActiveRoomRead}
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
                {streamerMode
                  ? '***'
                  : (replyTo.sender?.display_name || (replyTo.sender?.handle ? `@${replyTo.sender.handle}` : 'оператор'))}
              </strong>
              : {replyTo.content || '[Вложение]'}
            </span>
            <button type="button" onClick={() => setReplyTo(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Pending Attachment Buffer Preview */}
        {pendingAttachment && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#84CC16]/50 bg-[#1E1E22] px-4 py-2">
            <div className="flex min-w-0 items-center gap-3">
              <span className="shrink-0 border border-[#84CC16]/50 bg-[#84CC16]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#84CC16]">
                [ ПРЕДПРОСМОТР ]
              </span>
              {pendingAttachment.kind === 'image' ? (
                <img
                  src={pendingAttachment.previewUrl}
                  alt={pendingAttachment.fileName}
                  className="max-h-20 border border-[#2E2E34] object-contain"
                />
              ) : (
                <audio
                  controls
                  src={pendingAttachment.previewUrl}
                  className="h-8 max-w-xs"
                />
              )}
              <div className="min-w-0 font-mono text-xs text-[#A1A1AA]">
                <div className="truncate font-bold text-[#F4F4F5]">
                  {pendingAttachment.fileName}
                </div>
                {typeof pendingAttachment.durationSec === 'number' && (
                  <div className="text-[10px] text-[#FB923C]">
                    Длительность: {Math.floor(pendingAttachment.durationSec / 60)}:
                    {String(pendingAttachment.durationSec % 60).padStart(2, '0')}
                  </div>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={isSendingAttachment}
                onClick={clearPendingAttachment}
                className="border border-[#2E2E34] bg-[#242429] px-2.5 py-1 font-mono text-[11px] text-[#A1A1AA] transition-colors hover:border-red-500/60 hover:text-red-400 disabled:opacity-50"
              >
                [ ОТМЕНИТЬ ]
              </button>
              <button
                type="button"
                disabled={isSendingAttachment}
                onClick={() => void handleSendPendingAttachment()}
                className="border border-[#84CC16] bg-[#84CC16] px-3 py-1 font-mono text-[11px] font-bold text-[#141417] transition-colors hover:bg-[#a3e635] disabled:opacity-50"
              >
                {isSendingAttachment ? '[ ОТПРАВКА... ]' : '[ ОТПРАВИТЬ ]'}
              </button>
            </div>
          </div>
        )}

        {/* Compact Persistent Voice Mini-Bar */}
        {voice.isConnected && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#84CC16]/50 bg-[#18181B] px-4 py-1.5 font-mono text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#84CC16] animate-pulse" />
              <span className="truncate font-bold text-[#84CC16]">
                В ГОЛОСЕ:{' '}
                {(() => {
                  const vr = rooms.find((r) => r.id === voice.activeVoiceRoomId);
                  if (!vr) return '#войс';
                  if (vr.type === 'dm') {
                    const other = vr.members.find((m) => m.user_id !== currentUser.id)?.profile;
                    return other?.handle ? `@${streamerMode ? '***' : other.handle}` : 'ЛС';
                  }
                  return `#${vr.name ?? 'комната'}`;
                })()}{' '}
                ({voice.participants.length})
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={voice.toggleMute}
                title={voice.isMuted ? 'Включить микрофон' : 'Выключить микрофон'}
                className={`flex items-center gap-1 border px-2 py-1 text-[10px] font-bold transition-colors ${
                  voice.isMuted
                    ? 'border-red-500/60 bg-red-500/15 text-red-400'
                    : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16]'
                }`}
              >
                {voice.isMuted ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
                {voice.isMuted ? 'МИК ВЫКЛ' : 'МИК'}
              </button>
              <button
                type="button"
                onClick={voice.toggleDeafen}
                title={voice.isDeafened ? 'Включить звук' : 'Выключить звук'}
                className={`flex items-center gap-1 border px-2 py-1 text-[10px] font-bold transition-colors ${
                  voice.isDeafened
                    ? 'border-red-500/60 bg-red-500/15 text-red-400'
                    : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16]'
                }`}
              >
                {voice.isDeafened ? (
                  <HeadphoneOff className="h-3 w-3" />
                ) : (
                  <Headphones className="h-3 w-3" />
                )}
                {voice.isDeafened ? 'ЗВУК ВЫКЛ' : 'ЗВУК'}
              </button>
              {Object.entries(voice.remoteScreenStreams).length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const [uid, stream] = Object.entries(voice.remoteScreenStreams)[0];
                    const p = voice.participants.find((m) => m.userId === uid);
                    openScreenPopoutWindow(stream, p?.handle ?? 'Стрим');
                  }}
                  title="Открыть демонстрацию экрана в отдельном окне"
                  className="flex items-center gap-1 border border-[#FB923C]/60 bg-[#FB923C]/15 px-2 py-1 text-[10px] font-bold text-[#FB923C] hover:bg-[#FB923C] hover:text-[#141417]"
                >
                  <ExternalLink className="h-3 w-3" />
                  [ ОКНО СТРИМА ]
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (voice.activeVoiceRoomId) {
                    setActiveRoomId(voice.activeVoiceRoomId);
                  }
                  setIsVoiceStageCollapsed(false);
                }}
                className="border border-[#84CC16]/60 bg-[#242429] px-2 py-1 text-[10px] font-bold text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417]"
              >
                [ ПАНЕЛЬ ]
              </button>
              <button
                type="button"
                onClick={() => void voice.leaveVoice()}
                title="Отключиться от голосового канала"
                className="flex items-center gap-1 border border-red-500/60 bg-red-500/15 px-2 py-1 text-[10px] font-bold text-red-400 hover:bg-red-500 hover:text-[#141417]"
              >
                <PhoneOff className="h-3 w-3" />
                [ ВЫЙТИ ]
              </button>
            </div>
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
              className="min-w-0 flex-1 border border-[#2E2E34] bg-[#141417] px-3 py-2 text-sm text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none disabled:opacity-50"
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
              disabled={
                !activeRoomId ||
                isSendingAttachment ||
                (!draft.trim() && !pendingAttachment)
              }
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

      {voice.isConnected && (
        <VoiceAudioSink
          remoteAudioStreams={voice.remoteAudioStreams}
          peerVolumes={voice.peerVolumes}
          isDeafened={voice.isDeafened}
          currentUserId={currentUser.id}
          outputDeviceId={getAppConfig().voiceOutputDeviceId}
        />
      )}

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
