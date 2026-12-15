import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  BookmarkPlus,
  Camera,
  Check,
  CornerUpLeft,
  Mic,
  Pause,
  Pencil,
  PhoneCall,
  Play,
  SmilePlus,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { ChatAttackId } from '../../lib/chatAttacks';
import { formatExpiryCountdown, isMediaExpired } from '../../lib/imageCompression';
import { renderAiRichText } from '../../lib/aiMarkup';
import { openExternalUrl, splitTextWithLinksAndMentions } from '../../lib/linkify';
import { doesMessageMentionUser } from '../../lib/mentions';
import {
  filterEnabledPurchases,
  getActivePurchaseByCategory,
  getMessageFxPresentation,
  getPersonalItemClass,
  getTitleDisplayStyle,
} from '../../lib/shopCatalog';
import type {
  GameInviteChoice,
  GameInviteMetadata,
  MessageWithMeta,
  Mission,
  Profile,
  StickerOrMeme,
  UserPenalty,
  UserPurchase,
} from '../../types/domain';
import { BombMessageCard } from './BombMessageCard';
import { GaussBadge } from '../common/GaussBadge';
import { GameInviteCard } from './GameInviteCard';
import { MediaLightboxModal } from './MediaLightboxModal';
import { ScratchMessageCard } from './ScratchMessageCard';

export interface MessageFeedProps {
  messages: MessageWithMeta[];
  currentUserId: string;
  currentUserHandle?: string | null;
  currentUserAvatarUrl?: string | null;
  stickers: StickerOrMeme[];
  savedMemeUrls?: string[];
  activeAttack: ChatAttackId | null;
  disableVisualAttacks?: boolean;
  streamerMode?: boolean;
  userPurchases?: UserPurchase[];
  userPenalties?: UserPenalty[];
  disabledEffectIds?: string[];
  isChatFlipped?: boolean;
  onReply: (message: MessageWithMeta) => void;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onToggleReaction: (messageId: string, emojiOrSticker: string) => Promise<void>;
  onRespondGameInvite: (messageId: string, choice: GameInviteChoice) => Promise<void>;
  onPinQuote?: (message: MessageWithMeta) => Promise<void>;
  onSaveToMemes?: (message: MessageWithMeta) => Promise<void>;
  onOpenUserProfile?: (profile: Profile) => void;
  onJoinVoiceInvite?: (roomId: string) => void;
  roomMissions?: Mission[];
  verifyingMissionId?: string | null;
  onVerifyMissionScreenshot?: (mission: { id: string; title: string; description: string }, file: File) => Promise<void>;
  onClaimMission?: (missionId: string, verdict?: string) => Promise<void>;
  onMarkRoomRead?: () => void;
}

const QUICK_EMOJIS = ['🔥', '💀', '⚡', '🎯', '😂', '👍'];

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function isGameInviteMetadata(
  meta: Record<string, unknown>,
): meta is Record<string, unknown> & GameInviteMetadata {
  return meta?.kind === 'game_invite' && typeof meta?.game_title === 'string';
}

function isVoiceInviteMetadata(
  meta: Record<string, unknown>,
): meta is Record<string, unknown> & { kind: 'voice_invite'; room_id: string; room_name?: string } {
  return meta?.kind === 'voice_invite' && typeof meta?.room_id === 'string';
}

function formatAudioTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function isAudioAttachment(msg: MessageWithMeta): boolean {
  if (msg.message_type === 'audio') return true;
  const kind = msg.metadata?.kind;
  if (kind === 'voice' || kind === 'audio') return true;
  const url = (msg.attachment_url ?? '').split('?')[0].toLowerCase();
  return (
    url.endsWith('.mp3') ||
    url.endsWith('.ogg') ||
    url.endsWith('.wav') ||
    url.endsWith('.webm')
  );
}

function RetroAudioPlayer({
  src,
  isVoice,
  fileName,
  initialDurationSec,
}: {
  src: string;
  isVoice: boolean;
  fileName?: string;
  initialDurationSec?: number;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(initialDurationSec ?? 0);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      void el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="mt-1.5 flex max-w-sm items-center gap-2.5 border border-[#2E2E34] bg-[#1E1E22] px-3 py-2">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Пауза' : 'Воспроизвести'}
        className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16] transition-colors hover:bg-[#84CC16] hover:text-[#141417]"
      >
        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
      </button>

      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[10px]">
          <span className="flex items-center gap-1 truncate font-bold text-[#F4F4F5]">
            {isVoice ? (
              <>
                <Mic className="h-3 w-3 text-[#FB923C]" />
                [ ГОЛОСОВОЕ ]
              </>
            ) : (
              <>
                <Volume2 className="h-3 w-3 text-[#84CC16]" />
                {fileName || '[ АУДИО ]'}
              </>
            )}
          </span>
          <span className="shrink-0 text-[#A1A1AA]">
            {formatAudioTime(currentTime)} / {formatAudioTime(duration)}
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={Math.round(progress)}
          aria-valuemin={0}
          aria-valuemax={100}
          onClick={(e) => {
            const el = audioRef.current;
            if (!el || !duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            el.currentTime = ratio * duration;
            setCurrentTime(el.currentTime);
          }}
          className="h-1.5 w-full cursor-pointer bg-[#242429]"
        >
          <div
            className="h-full bg-[#84CC16] transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
}

export function MessageFeed({
  messages,
  currentUserId,
  currentUserHandle,
  currentUserAvatarUrl,
  stickers,
  savedMemeUrls = [],
  activeAttack,
  disableVisualAttacks = false,
  streamerMode = false,
  userPurchases = [],
  userPenalties = [],
  disabledEffectIds = [],
  isChatFlipped = false,
  onReply,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
  onRespondGameInvite,
  onPinQuote,
  onSaveToMemes,
  onOpenUserProfile,
  onJoinVoiceInvite,
  roomMissions = [],
  verifyingMissionId = null,
  onVerifyMissionScreenshot,
  onClaimMission,
  onMarkRoomRead,
}: MessageFeedProps) {
  const feedRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const prevMsgCountRef = useRef<number>(messages.length);
  const prevFirstIdRef = useRef<string | null>(messages[0]?.id ?? null);
  const isScrolledUpRef = useRef<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [pickerMessageId, setPickerMessageId] = useState<string | null>(null);
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const [unreadBelowCount, setUnreadBelowCount] = useState(0);
  const [lightboxMessage, setLightboxMessage] = useState<MessageWithMeta | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  const savedUrlSet = useMemo(() => new Set(savedMemeUrls), [savedMemeUrls]);

  useEffect(() => {
    const prevCount = prevMsgCountRef.current;
    const firstId = messages[0]?.id ?? null;
    const isRoomSwitch = firstId !== prevFirstIdRef.current && prevCount > 0;
    prevMsgCountRef.current = messages.length;
    prevFirstIdRef.current = firstId;

    const addedCount = messages.length - prevCount;

    if (isRoomSwitch || prevCount === 0) {
      isScrolledUpRef.current = false;
      setIsScrolledUp(false);
      setUnreadBelowCount(0);
      bottomRef.current?.scrollIntoView?.({ behavior: 'smooth' });
      onMarkRoomRead?.();
      return;
    }

    if (addedCount > 0) {
      if (isScrolledUpRef.current) {
        const lastMsg = messages[messages.length - 1];
        if (lastMsg?.sender_id === currentUserId) {
          bottomRef.current?.scrollIntoView?.({ behavior: 'smooth' });
          isScrolledUpRef.current = false;
          setIsScrolledUp(false);
          setUnreadBelowCount(0);
        } else {
          setUnreadBelowCount((c) => c + addedCount);
        }
      } else {
        bottomRef.current?.scrollIntoView?.({ behavior: 'smooth' });
      }
    }
  }, [messages, currentUserId]);

  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const up = distFromBottom > 160;
    isScrolledUpRef.current = up;
    setIsScrolledUp(up);
    if (!up) {
      setUnreadBelowCount(0);
      onMarkRoomRead?.();
    }
  };

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth' });
    isScrolledUpRef.current = false;
    setIsScrolledUp(false);
    setUnreadBelowCount(0);
    onMarkRoomRead?.();
  };

  const containerAttackClass =
    !disableVisualAttacks && activeAttack === 'screen_shake'
      ? 'chat-attack-shake'
      : !disableVisualAttacks && activeAttack === 'glitch'
        ? 'chat-attack-glitch'
        : '';

  const startEdit = (msg: MessageWithMeta) => {
    setEditingId(msg.id);
    setEditingText(msg.content ?? '');
  };

  const saveEdit = async (messageId: string) => {
    if (!editingText.trim()) return;
    await onEditMessage(messageId, editingText.trim());
    setEditingId(null);
    setEditingText('');
  };

  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const jumpToMessage = (targetId: string) => {
    const el = document.querySelector(`[data-message-id="${targetId}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedId(targetId);
      setTimeout(() => setHighlightedId((prev) => (prev === targetId ? null : prev)), 1600);
    }
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={feedRef}
        onScroll={handleFeedScroll}
        className={`flex-1 space-y-3 overflow-y-auto bg-[#141417] p-4 ${containerAttackClass} ${
          !disableVisualAttacks && isChatFlipped ? 'shop-flip-chat' : ''
        }`}
      >
      {messages.length === 0 ? (
        <div className="flex h-full items-center justify-center">
          <p className="font-mono text-xs text-[#71717A]">
            [ СОЕДИНЕНИЕ УСТАНОВЛЕНО // НАЧНИТЕ ДИАЛОГ ]
          </p>
        </div>
      ) : (
        messages.map((msg, idx) => {
          const isOwn = msg.sender_id === currentUserId;
          const isLast = idx === messages.length - 1;
          const isBlurred = !disableVisualAttacks && activeAttack === 'blur_last' && isLast;
          const isAttackBanner =
            msg.message_type === 'system' && msg.metadata?.kind === 'chat_attack';
          const isAiEventBanner =
            msg.message_type === 'system' && msg.metadata?.kind === 'ai_event';
          const isGaussPollBanner =
            msg.message_type === 'system' && msg.metadata?.kind === 'gauss_poll';

          if (isAttackBanner) {
            return (
              <div
                key={msg.id}
                className="chat-attack-hazard border border-[#FB923C] px-3 py-2 font-mono text-xs font-bold tracking-wider text-[#FB923C]"
              >
                {msg.content}
              </div>
            );
          }

          if (isAiEventBanner) {
            const eventTitle =
              typeof msg.metadata?.title === 'string' && msg.metadata.title.trim()
                ? msg.metadata.title
                : (msg.content ?? '');
            const eventDescription =
              typeof msg.metadata?.description === 'string' &&
              msg.metadata.description.trim()
                ? msg.metadata.description
                : '';
            const eventEffect =
              typeof msg.metadata?.effect === 'string'
                ? msg.metadata.effect
                : 'neon';
            const eventMissions = Array.isArray(msg.metadata?.missions)
              ? (msg.metadata.missions as Array<{
                  id?: string;
                  title?: string;
                  description?: string | null;
                  reward_pts?: number;
                  kind?: 'auto' | 'game';
                  auto_rule?: string | null;
                }>)
              : [];

            const effectClass =
              eventEffect === 'fire'
                ? 'shop-msg-fire border-[#FB923C]'
                : eventEffect === 'rainbow'
                  ? 'shop-msg-rainbow border-[#A855F7]'
                  : eventEffect === 'glitch'
                    ? 'shop-frame-glitch border-[#38BDF8]'
                    : 'border-[#FACC15]/70 shadow-[0_0_24px_rgba(250,204,21,0.22)]';

            return (
              <div
                key={msg.id}
                className={`animate-modal-enter relative overflow-hidden border-2 bg-gradient-to-br from-[#1E1E22] via-[#18181B] to-[#242429] p-4 ${effectClass}`}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2E34] pb-2">
                  <div className="flex items-center gap-2">
                    <GaussBadge subtitle="СОБЫТИЕ" size="md" />
                    <Sparkles className="h-4 w-4 animate-pulse text-[#FACC15]" />
                  </div>
                  <span className="font-mono text-[10px] text-[#71717A]">
                    {formatTime(msg.created_at)}
                  </span>
                </div>

                <div className="font-mono text-base font-black uppercase tracking-wide text-[#F4F4F5] sm:text-lg">
                  {renderAiRichText(eventTitle, `${msg.id}-title`)}
                </div>

                {eventDescription && (
                  <div className="mt-2 text-sm leading-relaxed text-[#E4E4E7]">
                    {renderAiRichText(eventDescription, `${msg.id}-desc`)}
                  </div>
                )}

                {eventMissions.length > 0 && (
                  <div className="mt-3 space-y-2 border-t border-[#2E2E34] pt-3">
                    {eventMissions.map((m, mIdx) => {
                      const liveMission = m.id
                        ? roomMissions.find((rm) => rm.id === m.id)
                        : undefined;
                      const isClaimed = Boolean(
                        liveMission?.reward_claimed || liveMission?.completed_at,
                      );
                      const claimedBy = liveMission?.claimed_by_handle
                        ? `@${liveMission.claimed_by_handle}`
                        : null;
                      const isAuto = (liveMission?.kind ?? m.kind) === 'auto';
                      const isVerifying = Boolean(m.id && verifyingMissionId === m.id);

                      return (
                        <div
                          key={`${msg.id}-m-${m.id ?? mIdx}`}
                          className={`border p-2.5 ${
                            isClaimed
                              ? 'border-[#84CC16]/60 bg-[#84CC16]/10'
                              : 'border-[#2E2E34] bg-[#141417]/80'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
                              <span className="border border-[#84CC16]/50 bg-[#84CC16]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#84CC16]">
                                +{m.reward_pts ?? 50} PTS
                              </span>
                              <span className="border border-[#2E2E34] bg-[#242429] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#FB923C]">
                                {isAuto ? 'АВТО' : 'ИГРА // КТО ПЕРВЫЙ'}
                              </span>
                              <span className="font-bold text-[#F4F4F5]">
                                {m.title ?? 'Миссия'}
                              </span>
                            </div>
                            {isClaimed && (
                              <span className="font-mono text-[10px] font-bold text-[#84CC16]">
                                ✓ ВЫПОЛНЕНО {claimedBy ?? ''}
                              </span>
                            )}
                          </div>

                          {(liveMission?.description ?? m.description) && (
                            <p className="mt-1.5 text-xs leading-snug text-[#A1A1AA]">
                              {liveMission?.description ?? m.description}
                            </p>
                          )}

                          {liveMission?.ai_verdict && (
                            <div className="mt-1.5 border-l-2 border-[#FACC15] pl-2 font-mono text-[11px] text-[#FACC15]">
                              👑 Гаусс: {liveMission.ai_verdict}
                            </div>
                          )}

                          {!isClaimed && !isAuto && m.id && (
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {onVerifyMissionScreenshot && (
                                <label className="inline-flex cursor-pointer items-center gap-1 border border-[#FACC15]/60 bg-[#FACC15]/10 px-2 py-1 font-mono text-[10px] font-bold text-[#FACC15] transition-colors hover:bg-[#FACC15] hover:text-[#141417]">
                                  <Camera className="h-3 w-3" />
                                  {isVerifying
                                    ? 'ГАУСС ПРОВЕРЯЕТ...'
                                    : '[ ПРИКРЕПИТЬ СКРИНШОТ (ИИ) ]'}
                                  <input
                                    type="file"
                                    accept="image/*"
                                    disabled={isVerifying}
                                    className="hidden"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      e.target.value = '';
                                      if (file && m.id) {
                                        void onVerifyMissionScreenshot(
                                          {
                                            id: m.id,
                                            title: m.title ?? 'Миссия',
                                            description:
                                              liveMission?.description ?? m.description ?? '',
                                          },
                                          file,
                                        );
                                      }
                                    }}
                                  />
                                </label>
                              )}
                              {onClaimMission && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void onClaimMission(
                                      m.id!,
                                      'Подтверждено отрядом',
                                    )
                                  }
                                  className="border border-[#2E2E34] bg-[#242429] px-2 py-1 font-mono text-[10px] font-bold text-[#A1A1AA] transition-colors hover:border-[#84CC16] hover:text-[#84CC16]"
                                >
                                  [ ПОДТВЕРДИТЬ ]
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          if (isGaussPollBanner) {
            const question =
              typeof msg.metadata?.question === 'string' && msg.metadata.question.trim()
                ? msg.metadata.question
                : (msg.content ?? 'Опрос от Гаусса');
            const options = Array.isArray(msg.metadata?.options)
              ? (msg.metadata.options as unknown[]).filter(
                  (o): o is string => typeof o === 'string' && o.trim().length > 0,
                )
              : [];
            const pollEffect =
              typeof msg.metadata?.effect === 'string' ? msg.metadata.effect : 'neon';
            const effectClass =
              pollEffect === 'fire'
                ? 'shop-msg-fire border-[#FB923C]'
                : pollEffect === 'rainbow'
                  ? 'shop-msg-rainbow border-[#A855F7]'
                  : pollEffect === 'glitch'
                    ? 'shop-frame-glitch border-[#38BDF8]'
                    : 'border-[#FACC15]/60 shadow-[0_0_18px_rgba(250,204,21,0.16)]';

            return (
              <div
                key={msg.id}
                className={`animate-modal-enter relative overflow-hidden border bg-gradient-to-br from-[#1E1E22] to-[#18181B] p-3.5 ${effectClass}`}
              >
                <div className="mb-2 flex items-center justify-between gap-2 border-b border-[#2E2E34] pb-1.5">
                  <GaussBadge subtitle="ОПРОС" />
                  <span className="font-mono text-[10px] text-[#71717A]">
                    {formatTime(msg.created_at)}
                  </span>
                </div>
                <div className="mb-2.5 text-sm leading-snug text-[#F4F4F5]">
                  {renderAiRichText(question, `${msg.id}-poll-q`)}
                </div>
                <div className="space-y-1.5">
                  {options.map((opt, optIdx) => {
                    const key = `poll_${optIdx}`;
                    const votes = msg.reactions.filter((r) => r.emoji === key);
                    const votedByMe = votes.some((r) => r.user_id === currentUserId);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => void onToggleReaction(msg.id, key)}
                        className={`flex w-full items-center justify-between border px-3 py-1.5 text-left font-mono text-xs transition-colors ${
                          votedByMe
                            ? 'border-[#84CC16] bg-[#84CC16]/20 font-bold text-[#84CC16]'
                            : 'border-[#2E2E34] bg-[#242429] text-[#E4E4E7] hover:border-[#FACC15]/60'
                        }`}
                      >
                        <span>{opt}</span>
                        <span className="text-[11px] font-bold">
                          {votes.length > 0 ? `${votes.length} ГОЛ.` : 'ГОЛОСОВАТЬ'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          }

          if (
            msg.message_type === 'system' &&
            !isGameInviteMetadata(msg.metadata) &&
            !isVoiceInviteMetadata(msg.metadata)
          ) {
            return (
              <div
                key={msg.id}
                className="border-l-2 border-[#2E2E34] pl-3 font-mono text-xs text-[#71717A]"
              >
                [{formatTime(msg.created_at)}] {msg.content}
              </div>
            );
          }

          const senderHandle = streamerMode
            ? '***'
            : msg.sender?.display_name
              ? msg.sender.display_name
              : msg.sender?.handle
                ? `@${msg.sender.handle}`
                : 'ОПЕРАТОР';
          const rawSenderPurchases = msg.sender_id
            ? userPurchases.filter((p) => p.user_id === msg.sender_id)
            : [];
          const senderPurchases =
            msg.sender_id === currentUserId
              ? filterEnabledPurchases(rawSenderPurchases, disabledEffectIds)
              : rawSenderPurchases;
          const activeNick = getActivePurchaseByCategory(senderPurchases, 'nick_color');
          const activeFrame = getActivePurchaseByCategory(senderPurchases, 'avatar_frame');
          const activeMsgFx = getActivePurchaseByCategory(senderPurchases, 'message_fx');
          const activePrefix = getActivePurchaseByCategory(senderPurchases, 'custom_prefix');
          const prefixText =
            typeof activePrefix?.payload?.prefix === 'string'
              ? activePrefix.payload.prefix
              : null;
          const senderPenalties = msg.sender_id
            ? userPenalties.filter((p) => p.target_user_id === msg.sender_id)
            : [];
          const titleDisplay = getTitleDisplayStyle(
            rawSenderPurchases,
            msg.sender?.active_title,
            senderPenalties,
            msg.sender_id === currentUserId ? disabledEffectIds : [],
          );

          const nickClass = getPersonalItemClass(activeNick?.item_id) || 'text-[#F4F4F5]';
          const frameClass = getPersonalItemClass(activeFrame?.item_id);
          const msgFxPres = getMessageFxPresentation(activeMsgFx);
          const msgFxClass = msgFxPres.className;

          const isBombMessage = msg.metadata?.kind === 'bomb_message';
          const isScratchMessage = msg.metadata?.kind === 'scratch_message';

          const isMentioned = doesMessageMentionUser(msg.content, currentUserHandle);
          const expiresAt =
            msg.expires_at ??
            (typeof msg.metadata?.expires_at === 'string'
              ? msg.metadata.expires_at
              : null);
          const mediaExpired = isMediaExpired(expiresAt, nowMs, msg.metadata);
          const isAudio = isAudioAttachment(msg);
          const isSavedToMemes = Boolean(
            msg.attachment_url && savedUrlSet.has(msg.attachment_url),
          );
          const expiryCountdown =
            !isSavedToMemes && !mediaExpired && msg.metadata?.saved_to_memes !== true
              ? formatExpiryCountdown(expiresAt, nowMs)
              : null;
          const canSaveToMemes = Boolean(
            onSaveToMemes &&
              msg.attachment_url &&
              !mediaExpired &&
              !isAudio &&
              msg.message_type !== 'sticker',
          );

          // Group reactions by emoji
          const groupedReactions = new Map<string, { count: number; mine: boolean }>();
          for (const r of msg.reactions) {
            const entry = groupedReactions.get(r.emoji) ?? { count: 0, mine: false };
            entry.count += 1;
            if (r.user_id === currentUserId) entry.mine = true;
            groupedReactions.set(r.emoji, entry);
          }

          return (
            <div
              key={msg.id}
              data-message-id={msg.id}
              className={`group relative flex gap-3 rounded border px-2 py-1.5 transition-colors hover:border-[#2E2E34] hover:bg-[#18181B] ${
                isMentioned
                  ? 'border-l-2 border-t-transparent border-r-transparent border-b-transparent border-l-[#FB923C] bg-[#FB923C]/5'
                  : 'border-transparent'
              } ${highlightedId === msg.id ? 'ring-1 ring-[#84CC16] bg-[#84CC16]/10' : ''} ${msgFxClass} ${isBlurred ? 'blur-sm select-none' : ''}`}
            >
              {/* Avatar */}
              <button
                type="button"
                disabled={!msg.sender || !onOpenUserProfile}
                onClick={() => {
                  if (msg.sender && onOpenUserProfile) {
                    onOpenUserProfile(msg.sender);
                  }
                }}
                title={msg.sender && onOpenUserProfile ? `Открыть профиль ${senderHandle}` : undefined}
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center border border-[#2E2E34] bg-[#242429] font-mono text-xs font-bold text-[#84CC16] enabled:cursor-pointer enabled:hover:border-[#84CC16] ${frameClass}`}
              >
                {(msg.sender_id === currentUserId
                  ? (currentUserAvatarUrl ?? msg.sender?.avatar_url)
                  : msg.sender?.avatar_url) ? (
                  <img
                    src={
                      (msg.sender_id === currentUserId
                        ? (currentUserAvatarUrl ?? msg.sender?.avatar_url)
                        : msg.sender?.avatar_url) ?? ''
                    }
                    alt={senderHandle}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  senderHandle.slice(1, 3)
                )}
              </button>

              <div className="min-w-0 flex-1">
                {/* Header */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-[#71717A]">
                    [{formatTime(msg.created_at)}]
                  </span>
                  {prefixText && (
                    <span className="border border-[#84CC16]/50 bg-[#84CC16]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#84CC16]">
                      [{prefixText}]
                    </span>
                  )}
                  {msg.sender && onOpenUserProfile ? (
                    <button
                      type="button"
                      onClick={() => onOpenUserProfile(msg.sender!)}
                      className={`font-mono text-xs font-bold hover:underline ${nickClass}`}
                    >
                      {senderHandle}
                    </button>
                  ) : (
                    <span className={`font-mono text-xs font-bold ${nickClass}`}>
                      {senderHandle}
                    </span>
                  )}
                  {titleDisplay.text && (titleDisplay.isForced || titleDisplay.isCustom) && (
                    <span
                      style={titleDisplay.style}
                      className={`border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        titleDisplay.className ||
                        'border-[#FB923C]/50 bg-[#FB923C]/15 text-[#FB923C]'
                      }`}
                    >
                      {titleDisplay.text}
                    </span>
                  )}
                  {msg.edited_at && (
                    <span className="font-mono text-[10px] text-[#71717A]">(ред.)</span>
                  )}
                  {expiryCountdown && (
                    <span
                      title="Время до автоудаления медиа (24ч)"
                      className="border border-[#FB923C]/40 bg-[#FB923C]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#FB923C]"
                    >
                      [ ⏳ {expiryCountdown} ]
                    </span>
                  )}
                </div>

                {/* Reply / Quote */}
                {msg.reply_to && (
                  <button
                    type="button"
                    onClick={() => jumpToMessage(msg.reply_to!.id)}
                    className="mt-1 flex w-full items-center gap-2 border-l-2 border-[#84CC16] bg-[#1E1E22] px-2.5 py-1 text-left text-xs text-[#A1A1AA] hover:bg-[#242429]"
                  >
                    {msg.reply_to.attachment_url &&
                      !isMediaExpired(
                        msg.reply_to.expires_at ??
                          (typeof msg.reply_to.metadata?.expires_at === 'string'
                            ? msg.reply_to.metadata.expires_at
                            : null),
                        undefined,
                        msg.reply_to.metadata,
                      ) && (
                        <img
                          src={msg.reply_to.attachment_url}
                          alt=""
                          className="h-7 w-7 shrink-0 border border-[#2E2E34] object-cover"
                        />
                      )}
                    <div className="min-w-0 flex-1 truncate">
                      <span className="font-mono text-[10px] text-[#84CC16]">
                        Ответ{' '}
                        {streamerMode
                          ? '***'
                          : (msg.reply_to as { sender?: { display_name?: string; handle?: string } | null }).sender?.display_name
                            ? (msg.reply_to as { sender?: { display_name?: string; handle?: string } | null }).sender!.display_name!
                            : (msg.reply_to as { sender?: { handle?: string } | null }).sender?.handle
                              ? `@${(msg.reply_to as { sender?: { handle?: string } | null }).sender!.handle!}`
                              : ''}
                        :{' '}
                      </span>
                      <span>
                        {msg.reply_to.content ||
                          (msg.reply_to.attachment_url ? '[Картинка]' : '[Вложение]')}
                      </span>
                    </div>
                  </button>
                )}

                {/* Content or inline editor */}
                {isBombMessage ? (
                  <BombMessageCard
                    text={
                      (typeof msg.metadata?.text === 'string'
                        ? msg.metadata.text
                        : msg.content) ?? ''
                    }
                    explodeAt={
                      typeof msg.metadata?.explode_at === 'string'
                        ? msg.metadata.explode_at
                        : msg.created_at
                    }
                    disableSound={disableVisualAttacks}
                  />
                ) : isScratchMessage ? (
                  <ScratchMessageCard
                    text={
                      (typeof msg.metadata?.text === 'string'
                        ? msg.metadata.text
                        : msg.content) ?? ''
                    }
                  />
                ) : editingId === msg.id ? (
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void saveEdit(msg.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      className="flex-1 border border-[#84CC16] bg-[#242429] px-2 py-1 text-sm text-[#F4F4F5] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void saveEdit(msg.id)}
                      aria-label="Сохранить изменение"
                      className="border border-[#2E2E34] bg-[#84CC16] p-1 text-[#141417]"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Отменить изменение"
                      className="border border-[#2E2E34] bg-[#242429] p-1 text-[#A1A1AA]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  msg.content && (
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-[#F4F4F5]">
                      {splitTextWithLinksAndMentions(msg.content).map((seg, i) => {
                        if (seg.type === 'mention') {
                          return (
                            <span
                              key={`${msg.id}-m-${i}`}
                              className={`mx-0.5 inline-block border px-1 font-mono text-xs font-bold ${
                                seg.handle === 'все'
                                  ? 'border-[#FB923C]/50 bg-[#FB923C]/20 text-[#FB923C]'
                                  : 'border-[#84CC16]/50 bg-[#84CC16]/20 text-[#84CC16]'
                              }`}
                            >
                              {streamerMode ? '@***' : seg.value}
                            </span>
                          );
                        }
                        if (seg.type === 'link') {
                          return (
                            <a
                              key={`${msg.id}-l-${i}`}
                              href={seg.href}
                              onClick={(e) => {
                                e.preventDefault();
                                openExternalUrl(seg.href);
                              }}
                              className="break-all font-mono text-xs text-[#38BDF8] underline decoration-[#38BDF8]/70 hover:text-[#84CC16] hover:decoration-[#84CC16]"
                            >
                              {seg.value}
                            </a>
                          );
                        }
                        return <span key={`${msg.id}-t-${i}`}>{seg.value}</span>;
                      })}
                    </p>
                  )
                )}

                {/* Attachment: audio / image / gif / sticker / meme */}
                {msg.attachment_url && (
                  <div className="mt-2">
                    {mediaExpired ? (
                      <div className="inline-block border border-dashed border-[#2E2E34] bg-[#1E1E22] px-3 py-2 font-mono text-xs text-[#71717A]">
                        [ Медиа удалено по истечении 24ч ]
                      </div>
                    ) : isAudio ? (
                      <RetroAudioPlayer
                        src={msg.attachment_url}
                        isVoice={msg.metadata?.kind === 'voice'}
                        fileName={
                          typeof msg.metadata?.file_name === 'string'
                            ? msg.metadata.file_name
                            : undefined
                        }
                        initialDurationSec={
                          typeof msg.metadata?.duration_sec === 'number'
                            ? msg.metadata.duration_sec
                            : undefined
                        }
                      />
                    ) : (
                      <div className="inline-flex flex-col items-start gap-1">
                        <button
                          type="button"
                          onClick={() => setLightboxMessage(msg)}
                          className="group/media relative block cursor-zoom-in border border-[#2E2E34] transition-colors hover:border-[#84CC16]"
                          title="Открыть на весь экран"
                        >
                          <img
                            src={msg.attachment_url}
                            alt={msg.message_type}
                            className={`object-contain ${
                              msg.message_type === 'sticker' ? 'max-h-28' : 'max-h-64'
                            }`}
                          />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Game Invite Card */}
                {isGameInviteMetadata(msg.metadata) && (
                  <GameInviteCard
                    metadata={msg.metadata}
                    currentUserId={currentUserId}
                    onRespond={(choice) => void onRespondGameInvite(msg.id, choice)}
                  />
                )}

                {/* Voice Invite Action */}
                {isVoiceInviteMetadata(msg.metadata) && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border border-[#84CC16]/60 bg-[#141417] px-3 py-2">
                    <span className="flex items-center gap-1.5 font-mono text-xs font-bold text-[#84CC16]">
                      <PhoneCall className="h-3.5 w-3.5 animate-pulse" />
                      ПРИГЛАШЕНИЕ В ВОЙС
                      {msg.metadata.room_name ? ` (${msg.metadata.room_name})` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => onJoinVoiceInvite?.(msg.metadata.room_id as string)}
                      className="border border-[#84CC16] bg-[#84CC16] px-2.5 py-1 font-mono text-[11px] font-bold text-[#141417] transition-colors hover:bg-[#a3e635]"
                    >
                      [ ПОДКЛЮЧИТЬСЯ К ВОЙСУ ]
                    </button>
                  </div>
                )}

                {/* Reactions */}
                {groupedReactions.size > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {Array.from(groupedReactions.entries()).map(([emoji, info]) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => void onToggleReaction(msg.id, emoji)}
                        className={`flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[11px] transition-colors ${
                          info.mine
                            ? 'border-[#84CC16] bg-[#242429] text-[#84CC16]'
                            : 'border-[#2E2E34] bg-[#1E1E22] text-[#A1A1AA] hover:border-[#71717A]'
                        }`}
                      >
                        {emoji.startsWith('http') ? (
                          <img src={emoji} alt="sticker" className="h-4 w-4 object-contain" />
                        ) : (
                          <span>{emoji}</span>
                        )}
                        <span>{info.count}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Reaction + Sticker picker popover */}
                {pickerMessageId === msg.id && (
                  <div className="mt-1.5 inline-flex flex-wrap items-center gap-1 border border-[#2E2E34] bg-[#1E1E22] p-1.5 shadow-lg">
                    {QUICK_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          void onToggleReaction(msg.id, emoji);
                          setPickerMessageId(null);
                        }}
                        className="px-1.5 py-0.5 text-sm hover:bg-[#242429]"
                      >
                        {emoji}
                      </button>
                    ))}
                    {stickers.slice(0, 6).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        title={st.title}
                        onClick={() => {
                          void onToggleReaction(msg.id, st.image_url);
                          setPickerMessageId(null);
                        }}
                        className="p-0.5 hover:bg-[#242429]"
                      >
                        <img
                          src={st.image_url}
                          alt={st.title}
                          className="h-5 w-5 object-contain"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Hover Actions */}
              <div className="absolute right-2 top-1.5 hidden items-center gap-1 border border-[#2E2E34] bg-[#242429] px-1 py-0.5 group-hover:flex">
                <button
                  type="button"
                  onClick={() =>
                    setPickerMessageId((prev) => (prev === msg.id ? null : msg.id))
                  }
                  title="Реакция"
                  className="p-1 text-[#A1A1AA] hover:text-[#84CC16]"
                >
                  <SmilePlus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onReply(msg)}
                  title="Ответить"
                  className="p-1 text-[#A1A1AA] hover:text-[#F4F4F5]"
                >
                  <CornerUpLeft className="h-3.5 w-3.5" />
                </button>
                {onPinQuote && msg.content?.trim() && msg.sender_id && (
                  <button
                    type="button"
                    onClick={() => void onPinQuote(msg)}
                    title="Закрепить в цитатах профиля"
                    className="px-1.5 py-0.5 font-mono text-[10px] text-[#A1A1AA] hover:text-[#84CC16]"
                  >
                    [ В ЦИТАТЫ ]
                  </button>
                )}
                {canSaveToMemes && (
                  <button
                    type="button"
                    disabled={isSavedToMemes}
                    onClick={() => void onSaveToMemes?.(msg)}
                    title="Сохранить в мемы (без удаления через 24ч)"
                    className={`flex items-center gap-1 px-1.5 py-0.5 font-mono text-[10px] ${
                      isSavedToMemes
                        ? 'text-[#84CC16]'
                        : 'text-[#A1A1AA] hover:text-[#FB923C]'
                    }`}
                  >
                    <BookmarkPlus className="h-3 w-3" />
                    {isSavedToMemes ? '[ В МЕМАХ ]' : '[ В МЕМЫ ]'}
                  </button>
                )}
                {isOwn && msg.message_type === 'text' && (
                  <button
                    type="button"
                    onClick={() => startEdit(msg)}
                    title="Редактировать"
                    className="p-1 text-[#A1A1AA] hover:text-[#FB923C]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
                {isOwn && (
                  <button
                    type="button"
                    onClick={() => void onDeleteMessage(msg.id)}
                    title="Удалить"
                    className="p-1 text-[#A1A1AA] hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })
      )}
      <div ref={bottomRef} />
      </div>

      {isScrolledUp && (
        <button
          type="button"
          onClick={scrollToBottom}
          className="absolute bottom-4 right-4 z-20 flex items-center gap-1.5 border border-[#84CC16] bg-[#18181B]/95 px-3 py-1.5 font-mono text-xs font-bold text-[#84CC16] shadow-lg transition-colors hover:bg-[#84CC16] hover:text-[#141417]"
        >
          <ArrowDown className="h-3.5 w-3.5" />
          [ ↓ ВНИЗ{unreadBelowCount > 0 ? ` (${unreadBelowCount})` : ''} ]
        </button>
      )}

      <MediaLightboxModal
        message={lightboxMessage}
        isSaved={Boolean(
          lightboxMessage?.attachment_url &&
            savedUrlSet.has(lightboxMessage.attachment_url),
        )}
        onClose={() => setLightboxMessage(null)}
        onSaveToMemes={
          lightboxMessage?.message_type === 'sticker' ? undefined : onSaveToMemes
        }
      />
    </div>
  );
}
