import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Disc3,
  Flame,
  Image as ImageIcon,
  Play,
  Power,
  Search,
  Send,
  Shield,
  ShoppingBag,
  Sparkles,
  Trophy,
  Wallet,
  X,
} from 'lucide-react';
import {
  MAX_CUSTOM_TITLE_LENGTH,
  PERSONAL_SHOP_CATALOG,
  filterEnabledPurchases,
  getActivePurchaseByCategory,
  getPersonalItemClass,
  getTitleDisplayStyle,
  isPurchaseActive,
  validateCustomTitle,
} from '../../lib/shopCatalog';
import { isSupabaseConfigured } from '../../lib/supabase';
import { economyService, formatPtsReasonRu } from '../../services/economyService';
import { chatService } from '../../services/chatService';
import type {
  Profile,
  PtsLedgerEntry,
  RoomWithMeta,
  StickerOrMeme,
  Track,
  UserPenalty,
  UserPurchase,
} from '../../types/domain';

export interface ProfileViewProps {
  isOwnProfile: boolean;
  profile: Pick<
    Profile,
    'id' | 'handle' | 'display_name' | 'active_title' | 'points_balance' | 'active_frame'
  > &
    Partial<Profile>;
  stats: { wins: number; losses: number; streak: number };
  quotes: Array<{ id: string; text: string; author_handle: string }>;
  memes: StickerOrMeme[];
  profileTrack?: Track | null;
  activePurchases?: UserPurchase[];
  activePenalties?: UserPenalty[];
  disabledEffectIds?: string[];
  ptsHistory?: PtsLedgerEntry[];
  streamerMode?: boolean;
  onUnpinQuote: (quoteId: string) => void;
  onSelectFrame: (frameId: string) => void;
  onSelectTitle?: (title: string) => void;
  onUpdateCustomTitle?: (purchaseId: string, newTitle: string) => Promise<void>;
  onToggleEffectDisabled?: (purchaseId: string) => void;
  onPlayProfileTrack?: () => void;
  onOpenShop?: () => void;
}

type BookSubTab = 'overview' | 'records' | 'badges' | 'memes';

const AVATAR_FRAMES = [
  {
    id: 'lime-circuit',
    label: 'КИСЛОТНЫЙ КОНТУР',
    borderClass: 'border-[#84CC16] shadow-[0_0_16px_rgba(132,204,22,0.35)]',
  },
  {
    id: 'neon-prism',
    label: 'НЕОНОВАЯ ПРИЗМА',
    borderClass: 'border-[#38BDF8] shadow-[0_0_16px_rgba(56,189,248,0.35)]',
  },
  {
    id: 'orange-hazard',
    label: 'ОПАСНЫЙ СЕКТОР',
    borderClass: 'border-[#FB923C] shadow-[0_0_16px_rgba(251,146,60,0.35)]',
  },
  {
    id: 'steel-grid',
    label: 'СТАЛЬНАЯ БРОНЯ',
    borderClass: 'border-[#71717A]',
  },
];

const UNLOCKED_TITLES = [
  'Главный фидер недели',
  'Элита отряда',
  'Ночной дозор',
  'Бог клатчей',
  'Лорд мемов',
];

export function ProfileView({
  isOwnProfile,
  profile,
  stats,
  quotes,
  memes,
  profileTrack,
  activePurchases = [],
  activePenalties = [],
  disabledEffectIds = [],
  ptsHistory: externalPtsHistory,
  streamerMode = false,
  onUnpinQuote,
  onSelectFrame,
  onSelectTitle,
  onUpdateCustomTitle,
  onToggleEffectDisabled,
  onPlayProfileTrack,
  onOpenShop,
}: ProfileViewProps) {
  const [subTab, setSubTab] = useState<BookSubTab>('overview');
  const [memeSearch, setMemeSearch] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [customTitleDraft, setCustomTitleDraft] = useState('');
  const [titleSaveMsg, setTitleSaveMsg] = useState<string | null>(null);
  const [savingCustomTitle, setSavingCustomTitle] = useState(false);
  const [loadedPtsHistory, setLoadedPtsHistory] = useState<PtsLedgerEntry[]>([]);

  const ptsValue = profile.points_balance ?? profile.pts_balance ?? 0;

  useEffect(() => {
    if (!isOwnProfile || externalPtsHistory !== undefined || !isSupabaseConfigured()) {
      return;
    }
    let active = true;
    economyService
      .listPtsHistory(profile.id, 30)
      .then((rows) => {
        if (active) setLoadedPtsHistory(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOwnProfile, profile.id, externalPtsHistory, ptsValue]);

  const ptsHistory = externalPtsHistory ?? loadedPtsHistory;
  const [memeSendTarget, setMemeSendTarget] = useState<StickerOrMeme | null>(null);
  const [memeRooms, setMemeRooms] = useState<RoomWithMeta[]>([]);
  const [memeSentNote, setMemeSentNote] = useState<string | null>(null);

  const openMemeSendPicker = async (meme: StickerOrMeme) => {
    setMemeSendTarget(meme);
    try {
      const rooms = await chatService.listRooms(profile.id);
      setMemeRooms(rooms);
    } catch {
      setMemeRooms([]);
    }
  };

  const handleSendMemeToRoom = async (room: RoomWithMeta) => {
    if (!memeSendTarget) return;
    try {
      await chatService.sendMessage({
        roomId: room.id,
        senderId: profile.id,
        content: memeSendTarget.title,
        messageType: memeSendTarget.kind === 'sticker' ? 'sticker' : 'meme',
        attachmentUrl: memeSendTarget.image_url,
        metadata: { saved_to_memes: true },
      });
      setMemeSendTarget(null);
      setMemeSentNote(`Мем отправлен в ${room.name ? `#${room.name}` : 'ЛС'}`);
      setTimeout(() => setMemeSentNote(null), 2500);
    } catch {
      // Ignore send error
    }
  };
  const totalBets = stats.wins + stats.losses;
  const winRate = totalBets > 0 ? Math.round((stats.wins / totalBets) * 1000) / 10 : 0;
  const winsPercent = totalBets > 0 ? Math.round((stats.wins / totalBets) * 100) : 0;
  const lossesPercent = totalBets > 0 ? Math.round((stats.losses / totalBets) * 100) : 0;

  const activeFrame =
    AVATAR_FRAMES.find((f) => f.id === profile.active_frame) ?? AVATAR_FRAMES[0];

  const enabledPurchases = isOwnProfile
    ? filterEnabledPurchases(activePurchases, disabledEffectIds)
    : activePurchases;

  const shopFrame = getActivePurchaseByCategory(enabledPurchases, 'avatar_frame');
  const shopBg = getActivePurchaseByCategory(enabledPurchases, 'profile_bg');
  const shopNick = getActivePurchaseByCategory(enabledPurchases, 'nick_color');
  const shopPrefix = getActivePurchaseByCategory(enabledPurchases, 'custom_prefix');
  const activeCustomTitlePurchase = getActivePurchaseByCategory(activePurchases, 'custom_title');
  const titleDisplay = getTitleDisplayStyle(
    activePurchases,
    profile.active_title,
    activePenalties,
    isOwnProfile ? disabledEffectIds : [],
  );
  const shopFrameClass = getPersonalItemClass(shopFrame?.item_id);
  const shopBgClass = getPersonalItemClass(shopBg?.item_id);
  const shopNickClass = getPersonalItemClass(shopNick?.item_id);
  const prefixText =
    typeof shopPrefix?.payload?.prefix === 'string' ? shopPrefix.payload.prefix : null;

  const filteredMemes = useMemo(() => {
    const q = memeSearch.trim().toLowerCase();
    if (!q) return memes;
    return memes.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.kind.toLowerCase().includes(q),
    );
  }, [memes, memeSearch]);

  const handleCopyId = () => {
    const text = `@${profile.handle}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const showStats = subTab === 'overview' || subTab === 'records';
  const showBadges = subTab === 'overview' || subTab === 'badges';
  const showQuotes = subTab === 'overview' || subTab === 'records';
  const showMemes = subTab === 'overview' || subTab === 'memes';

  return (
    <div className={`h-full w-full overflow-y-auto bg-[#141417] p-4 lg:p-6 ${shopBgClass}`}>
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 md:grid-cols-[240px_1fr] lg:grid-cols-[290px_1fr]">
        {/* Left column: Operator card */}
        <aside className="flex min-w-0 flex-col gap-4 border border-[#2E2E34] bg-[#18181B]/95 p-4">
          <div className="flex items-center justify-between border-b border-[#2E2E34] pb-2">
            <span className="font-mono text-xs font-semibold tracking-wider text-[#F4F4F5]">
              [ ПРОФИЛЬ ]
            </span>
            <div className="flex items-center gap-2">
              {isOwnProfile && onOpenShop && (
                <button
                  type="button"
                  onClick={onOpenShop}
                  className="inline-flex items-center gap-1 border border-[#84CC16]/50 bg-[#84CC16]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417]"
                >
                  <ShoppingBag className="h-3 w-3" />
                  МАГАЗИН
                </button>
              )}
              <span className="font-mono text-[10px] text-[#84CC16]">
                {isOwnProfile ? 'ВАШ УЗЕЛ' : 'ОПЕРАТОР'}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-center text-center">
            <div
              className={`relative flex h-32 w-32 items-center justify-center border-2 bg-[#242429] ${
                shopFrameClass || activeFrame.borderClass
              }`}
            >
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.display_name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="font-mono text-3xl font-bold text-[#84CC16]">
                  {profile.display_name.slice(0, 2).toUpperCase()}
                </span>
              )}
              <span
                className={`absolute -bottom-2 bg-[#141417] px-2 py-0.5 font-mono text-[10px] border border-[#2E2E34] ${
                  profile.status === 'offline'
                    ? 'text-[#71717A]'
                    : profile.status === 'away'
                      ? 'text-[#FB923C]'
                      : profile.status === 'dnd'
                        ? 'text-red-400'
                        : 'text-[#84CC16]'
                }`}
              >
                {profile.status === 'playing'
                  ? 'В ИГРЕ'
                  : profile.status === 'away'
                    ? 'ОТОШЁЛ'
                    : profile.status === 'dnd'
                      ? 'НЕ БЕСПОКОИТЬ'
                      : profile.status === 'offline'
                        ? 'НЕ В СЕТИ'
                        : 'В СЕТИ'}
              </span>
            </div>

            <h2
              className={`mt-4 font-mono text-lg font-bold tracking-wider ${
                shopNickClass || 'text-[#F4F4F5]'
              }`}
            >
              {prefixText && (
                <span className="mr-1.5 border border-[#84CC16]/50 bg-[#84CC16]/15 px-1.5 py-0.5 text-xs text-[#84CC16]">
                  [{prefixText}]
                </span>
              )}
              {streamerMode ? '@***' : `@${profile.handle.toUpperCase()}`}
            </h2>
            <p className="text-xs text-[#A1A1AA]">
              {streamerMode ? '***' : profile.display_name}
            </p>

            <button
              type="button"
              onClick={handleCopyId}
              className="mt-2 inline-flex items-center gap-1.5 border border-[#2E2E34] bg-[#242429] px-3 py-1 font-mono text-[11px] text-[#A1A1AA] transition-colors hover:border-[#84CC16] hover:text-[#F4F4F5]"
            >
              {copiedId ? (
                <>
                  <Check className="h-3 w-3 text-[#84CC16]" />
                  [ СКОПИРОВАНО ]
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  [ КОПИРОВАТЬ ID ]
                </>
              )}
            </button>

            <div
              style={titleDisplay.style}
              className={`mt-3 w-full border px-3 py-1.5 font-mono text-xs ${
                titleDisplay.className ||
                'border-[#FB923C]/50 bg-[#FB923C]/10 text-[#FB923C]'
              }`}
            >
              [ {(titleDisplay.text || 'ОПЕРАТОР ОТРЯДА').toUpperCase()} ]
            </div>

            {isOwnProfile && activeCustomTitlePurchase && onUpdateCustomTitle && (
              <div className="mt-2 w-full space-y-1.5 border border-[#2E2E34] bg-[#141417] p-2 text-left">
                <label className="block font-mono text-[10px] uppercase text-[#A1A1AA]">
                  Редактировать кастомный титул (до {MAX_CUSTOM_TITLE_LENGTH} симв.):
                </label>
                <div className="flex gap-1">
                  <input
                    type="text"
                    maxLength={MAX_CUSTOM_TITLE_LENGTH}
                    value={customTitleDraft}
                    onChange={(e) => setCustomTitleDraft(e.target.value)}
                    placeholder={
                      typeof activeCustomTitlePurchase.payload?.title === 'string'
                        ? activeCustomTitlePurchase.payload.title
                        : 'Новый титул'
                    }
                    className="min-w-0 flex-1 border border-[#2E2E34] bg-[#1E1E22] px-2 py-1 font-mono text-xs text-[#F4F4F5] focus:border-[#84CC16] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingCustomTitle}
                    onClick={() => {
                      const check = validateCustomTitle(customTitleDraft);
                      if (!check.valid) {
                        setTitleSaveMsg(check.error ?? 'Некорректный титул');
                        return;
                      }
                      setSavingCustomTitle(true);
                      setTitleSaveMsg(null);
                      void onUpdateCustomTitle(activeCustomTitlePurchase.id, check.value)
                        .then(() => {
                          setCustomTitleDraft('');
                          setTitleSaveMsg('Титул обновлён');
                        })
                        .catch((err) => {
                          setTitleSaveMsg(
                            err instanceof Error ? err.message : 'Ошибка сохранения',
                          );
                        })
                        .finally(() => setSavingCustomTitle(false));
                    }}
                    className="border border-[#84CC16] bg-[#84CC16]/15 px-2 py-1 font-mono text-[10px] font-bold text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417] disabled:opacity-50"
                  >
                    {savingCustomTitle ? '...' : 'ОК'}
                  </button>
                </div>
                {titleSaveMsg && (
                  <div className="font-mono text-[10px] text-[#84CC16]">
                    {titleSaveMsg}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* PTS Balance */}
          <div className="flex items-center justify-center gap-2 border border-[#2E2E34] bg-[#1E1E22] py-3">
            <Trophy className="h-5 w-5 text-[#FB923C]" />
            <span className="font-mono text-2xl font-bold text-[#F4F4F5]">
              {streamerMode ? '***' : ptsValue.toLocaleString('ru-RU')}
            </span>
            <span className="font-mono text-xs text-[#A1A1AA]">PTS</span>
          </div>

          {/* Profile Anthem */}
          <div className="border border-[#2E2E34] bg-[#1E1E22] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                ГИМН ПРОФИЛЯ
              </span>
              <Disc3 className="h-3.5 w-3.5 text-[#84CC16]" />
            </div>
            {profileTrack ? (
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-mono text-xs font-semibold text-[#F4F4F5]">
                    {profileTrack.title}
                  </div>
                  <div className="truncate font-mono text-[11px] text-[#71717A]">
                    {profileTrack.artist}
                  </div>
                </div>
                {onPlayProfileTrack && (
                  <button
                    type="button"
                    onClick={onPlayProfileTrack}
                    aria-label="Воспроизвести гимн профиля"
                    className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16] transition-colors hover:bg-[#84CC16] hover:text-[#141417]"
                  >
                    <Play className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <p className="font-mono text-xs text-[#71717A]">Трек профиля не выбран</p>
            )}
          </div>

          {profile.bio && (
            <p className="border-t border-[#2E2E34] pt-3 text-xs text-[#A1A1AA]">
              {profile.bio}
            </p>
          )}
        </aside>

        {/* Right column: Book of Records & Memes */}
        <section className="flex flex-col gap-4">
          {/* Header & sub-nav */}
          <div className="flex flex-col gap-3 border border-[#2E2E34] bg-[#18181B] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="font-mono text-sm font-bold tracking-wider text-[#F4F4F5] sm:text-base">
                КНИГА РЕКОРДОВ И МЕМОВ // {streamerMode ? '@***' : `@${profile.handle.toUpperCase()}`}
              </h1>
              <div className="mt-2 flex flex-wrap gap-2 font-mono text-[11px]">
                {(
                  [
                    { id: 'overview', label: '[ ОБЗОР ]' },
                    { id: 'records', label: '[ РЕКОРДЫ ]' },
                    { id: 'badges', label: '[ ЗНАЧКИ ]' },
                    { id: 'memes', label: '[ МЕМЫ ]' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSubTab(tab.id)}
                    className={`transition-colors ${
                      subTab === tab.id
                        ? 'text-[#84CC16]'
                        : 'text-[#71717A] hover:text-[#F4F4F5]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center border border-[#2E2E34] bg-[#242429] px-2.5 py-1.5 focus-within:border-[#84CC16]">
              <Search className="mr-2 h-3.5 w-3.5 text-[#71717A]" />
              <input
                type="text"
                value={memeSearch}
                onChange={(e) => setMemeSearch(e.target.value)}
                placeholder="Поиск мемов..."
                className="w-40 bg-transparent font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {/* Mini-bet Stats */}
            {showStats && (
              <div className="border border-[#2E2E34] bg-[#1E1E22] p-4">
                <div className="mb-3 flex items-center justify-between border-b border-[#2E2E34] pb-2">
                  <h3 className="font-mono text-xs font-semibold tracking-wider text-[#F4F4F5]">
                    СТАТИСТИКА СТАВОК
                  </h3>
                  <span className="font-mono text-xs text-[#84CC16]">
                    ВИНРЕЙТ: {winRate}%
                  </span>
                </div>

                <div className="space-y-3 font-mono text-xs">
                  <div>
                    <div className="mb-1 flex justify-between">
                      <span className="text-[#84CC16]">ПОБЕДЫ: {stats.wins}</span>
                      <span className="text-[#71717A]">{winsPercent}%</span>
                    </div>
                    <div className="h-2 w-full bg-[#242429]">
                      <div
                        className="h-full bg-[#84CC16]"
                        style={{ width: `${winsPercent}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between">
                      <span className="text-[#FB923C]">ПОРАЖЕНИЯ: {stats.losses}</span>
                      <span className="text-[#71717A]">{lossesPercent}%</span>
                    </div>
                    <div className="h-2 w-full bg-[#242429]">
                      <div
                        className="h-full bg-[#FB923C]"
                        style={{ width: `${lossesPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between border border-[#2E2E34] bg-[#18181B] px-3 py-2">
                    <span className="text-[#A1A1AA]">СЕРИЯ ПОБЕД</span>
                    <span className="flex items-center gap-1 font-bold text-[#FB923C]">
                      <Flame className="h-3.5 w-3.5" />
                      {stats.streak}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Unlocked Titles & Frames */}
            {showBadges && (
              <div className="border border-[#2E2E34] bg-[#1E1E22] p-4">
                <div className="mb-3 flex items-center justify-between border-b border-[#2E2E34] pb-2">
                  <h3 className="font-mono text-xs font-semibold tracking-wider text-[#F4F4F5]">
                    ОТКРЫТЫЕ ТИТУЛЫ И РАМКИ
                  </h3>
                  <Sparkles className="h-3.5 w-3.5 text-[#FB923C]" />
                </div>

                <div className="mb-3 flex flex-wrap gap-1.5">
                  {UNLOCKED_TITLES.map((title) => {
                    const isActive = profile.active_title === title;
                    return (
                      <button
                        key={title}
                        type="button"
                        disabled={!isOwnProfile || !onSelectTitle}
                        onClick={() => onSelectTitle?.(title)}
                        className={`border px-2 py-1 font-mono text-[11px] transition-colors ${
                          isActive
                            ? 'border-[#FB923C] bg-[#FB923C]/15 text-[#FB923C]'
                            : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:border-[#84CC16] hover:text-[#F4F4F5]'
                        } disabled:cursor-default`}
                      >
                        <Shield className="mr-1 inline h-3 w-3" />
                        {title}
                      </button>
                    );
                  })}
                </div>

                <div className="font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                  РАМКИ АВАТАРА
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {AVATAR_FRAMES.map((frame) => {
                    const selected = activeFrame.id === frame.id;
                    return (
                      <button
                        key={frame.id}
                        type="button"
                        disabled={!isOwnProfile}
                        onClick={() => onSelectFrame(frame.id)}
                        className={`flex items-center justify-between border px-2.5 py-2 font-mono text-[11px] transition-colors ${
                          selected
                            ? 'border-[#84CC16] bg-[#84CC16]/10 text-[#84CC16]'
                            : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:text-[#F4F4F5]'
                        } disabled:cursor-default`}
                      >
                        <span className="truncate">{frame.label}</span>
                        {selected && <Check className="h-3 w-3 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Pinned Quotes */}
            {showQuotes && (
              <div className="border border-[#2E2E34] bg-[#1E1E22] p-4">
                <div className="mb-3 flex items-center justify-between border-b border-[#2E2E34] pb-2">
                  <h3 className="font-mono text-xs font-semibold tracking-wider text-[#F4F4F5]">
                    ЗАКРЕПЛЁННЫЕ ЦИТАТЫ МЕСЯЦА
                  </h3>
                  <span className="font-mono text-[11px] text-[#71717A]">
                    [{quotes.length}]
                  </span>
                </div>

                {quotes.length === 0 ? (
                  <p className="py-6 text-center font-mono text-xs text-[#71717A]">
                    Цитат пока нет. Закрепите лучшие перлы из чата!
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {quotes.map((quote) => (
                      <div
                        key={quote.id}
                        className="flex items-start justify-between gap-3 border border-[#2E2E34] bg-[#18181B] p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs italic text-[#F4F4F5]">
                            «{quote.text}»
                          </p>
                          <p className="mt-1 font-mono text-[11px] text-[#84CC16]">
                            — {streamerMode ? '@***' : `@${quote.author_handle}`}
                          </p>
                        </div>
                        {isOwnProfile && (
                          <button
                            type="button"
                            onClick={() => onUnpinQuote(quote.id)}
                            aria-label="Открепить"
                            className="inline-flex shrink-0 items-center gap-1 border border-[#2E2E34] bg-[#242429] px-2 py-1 font-mono text-[10px] text-[#A1A1AA] transition-colors hover:border-red-500/60 hover:text-red-400"
                          >
                            <X className="h-3 w-3" />
                            [ ОТКРЕПИТЬ ]
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Saved Memes & Clips */}
            {showMemes && (
              <div className="border border-[#2E2E34] bg-[#1E1E22] p-4">
                <div className="mb-3 flex items-center justify-between border-b border-[#2E2E34] pb-2">
                  <h3 className="font-mono text-xs font-semibold tracking-wider text-[#F4F4F5]">
                    СОХРАНЁННЫЕ МЕМЫ И СТИКЕРЫ
                  </h3>
                  <span className="font-mono text-[11px] text-[#71717A]">
                    [{filteredMemes.length}]
                  </span>
                </div>

                {filteredMemes.length === 0 ? (
                  <p className="py-6 text-center font-mono text-xs text-[#71717A]">
                    Мемы не найдены
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    {filteredMemes.map((meme) => (
                      <div
                        key={meme.id}
                        className="group relative overflow-hidden border border-[#2E2E34] bg-[#18181B]"
                      >
                        <div className="aspect-video w-full bg-[#242429] flex items-center justify-center overflow-hidden">
                          {meme.image_url ? (
                            <img
                              src={meme.image_url}
                              alt={meme.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="h-6 w-6 text-[#71717A]" />
                          )}
                        </div>
                        <span className="absolute right-1.5 top-1.5 bg-[#141417]/90 px-1.5 py-0.5 font-mono text-[9px] uppercase text-[#FB923C] border border-[#2E2E34]">
                          {meme.kind === 'meme' ? 'МЕМ' : 'СТИКЕР'}
                        </span>
                        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                          <div className="min-w-0 truncate font-mono text-[11px] text-[#F4F4F5]">
                            {meme.title}
                          </div>
                          {isOwnProfile && meme.image_url && (
                            <button
                              type="button"
                              onClick={() => void openMemeSendPicker(meme)}
                              title="Отправить в чат"
                              className="inline-flex shrink-0 items-center gap-1 border border-[#84CC16]/60 bg-[#84CC16]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417]"
                            >
                              <Send className="h-2.5 w-2.5" />
                              В ЧАТ
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {memeSentNote && (
                  <div className="mt-2 border border-[#84CC16]/60 bg-[#84CC16]/15 px-2.5 py-1.5 font-mono text-[11px] text-[#84CC16]">
                    {memeSentNote}
                  </div>
                )}
              </div>
            )}
            {/* Active Effects Manager (Own Profile) */}
            {isOwnProfile && activePurchases.filter((p) => isPurchaseActive(p)).length > 0 && (
              <div className="border border-[#2E2E34] bg-[#1E1E22] p-4">
                <div className="mb-3 flex items-center justify-between border-b border-[#2E2E34] pb-2">
                  <h3 className="font-mono text-xs font-semibold tracking-wider text-[#84CC16]">
                    [ АКТИВНЫЕ ЭФФЕКТЫ ]
                  </h3>
                  <span className="font-mono text-[11px] text-[#71717A]">
                    [{activePurchases.filter((p) => isPurchaseActive(p)).length}]
                  </span>
                </div>
                <div className="space-y-2">
                  {activePurchases
                    .filter((p) => isPurchaseActive(p))
                    .map((p) => {
                      const def = PERSONAL_SHOP_CATALOG.find((i) => i.id === p.item_id);
                      const isDisabled = disabledEffectIds.includes(p.id);
                      const diffMs = Math.max(0, Date.parse(p.expires_at) - Date.now());
                      const hrs = Math.floor(diffMs / 3_600_000);
                      const mins = Math.floor((diffMs % 3_600_000) / 60_000);
                      const remStr = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
                      return (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 border border-[#2E2E34] bg-[#18181B] px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div
                              className={`truncate font-mono text-xs font-bold ${
                                isDisabled ? 'text-[#71717A] line-through' : 'text-[#F4F4F5]'
                              }`}
                            >
                              {def?.name ?? p.item_id}
                            </div>
                            <div className="font-mono text-[10px] text-[#71717A]">
                              Осталось: {remStr}
                            </div>
                          </div>
                          {onToggleEffectDisabled && (
                            <button
                              type="button"
                              onClick={() => onToggleEffectDisabled(p.id)}
                              className={`inline-flex shrink-0 items-center gap-1 border px-2 py-1 font-mono text-[10px] font-bold ${
                                isDisabled
                                  ? 'border-[#2E2E34] bg-[#242429] text-[#71717A] hover:text-[#F4F4F5]'
                                  : 'border-[#84CC16]/50 bg-[#84CC16]/15 text-[#84CC16]'
                              }`}
                            >
                              <Power className="h-3 w-3" />
                              {isDisabled ? 'ВЫКЛ' : 'ВКЛ'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {/* PTS Wallet History (Own Profile) */}
            {isOwnProfile && showStats && (
              <div className="border border-[#2E2E34] bg-[#1E1E22] p-4">
                <div className="mb-3 flex items-center justify-between border-b border-[#2E2E34] pb-2">
                  <div className="flex items-center gap-2">
                    <Wallet className="h-4 w-4 text-[#FB923C]" />
                    <h3 className="font-mono text-xs font-semibold tracking-wider text-[#F4F4F5]">
                      [ ИСТОРИЯ PTS / КОШЕЛЁК ]
                    </h3>
                  </div>
                  <span className="font-mono text-[11px] text-[#71717A]">
                    [{ptsHistory.length}]
                  </span>
                </div>

                {ptsHistory.length === 0 ? (
                  <p className="py-4 text-center font-mono text-xs text-[#71717A]">
                    Операций с PTS пока нет
                  </p>
                ) : (
                  <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {ptsHistory.map((entry) => {
                      const isPositive = entry.delta >= 0;
                      const dt = new Date(entry.created_at);
                      const timeStr = Number.isNaN(dt.getTime())
                        ? '--'
                        : dt.toLocaleString('ru-RU', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          });
                      return (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-3 border border-[#2E2E34] bg-[#18181B] px-3 py-1.5"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-mono text-xs text-[#F4F4F5]">
                              {formatPtsReasonRu(entry.reason)}
                            </div>
                            <div className="font-mono text-[10px] text-[#71717A]">
                              {timeStr} • Баланс: {streamerMode ? '***' : entry.balance_after} PTS
                            </div>
                          </div>
                          <span
                            className={`shrink-0 font-mono text-xs font-bold ${
                              isPositive ? 'text-[#84CC16]' : 'text-[#FB923C]'
                            }`}
                          >
                            {isPositive ? `+${entry.delta}` : entry.delta} PTS
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {memeSendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm border border-[#2E2E34] bg-[#18181B] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#2E2E34] bg-[#1E1E22] px-4 py-2.5">
              <span className="font-mono text-xs font-bold uppercase text-[#84CC16]">
                [ ОТПРАВИТЬ МЕМ В ЧАТ ]
              </span>
              <button
                type="button"
                onClick={() => setMemeSendTarget(null)}
                className="text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-72 space-y-1.5 overflow-y-auto p-3">
              {memeRooms.length === 0 ? (
                <p className="font-mono text-xs text-[#71717A]">Нет доступных чатов</p>
              ) : (
                memeRooms.map((room) => {
                  const other =
                    room.type === 'dm'
                      ? room.members.find((m) => m.user_id !== profile.id)?.profile
                      : null;
                  const label =
                    room.type === 'group'
                      ? `#${room.name ?? 'комната'}`
                      : other?.handle
                        ? `@${other.handle}`
                        : 'Личный чат';
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => void handleSendMemeToRoom(room)}
                      className="flex w-full items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2 text-left font-mono text-xs text-[#F4F4F5] hover:border-[#84CC16] hover:text-[#84CC16]"
                    >
                      <span className="truncate">{label}</span>
                      <Send className="h-3.5 w-3.5 shrink-0 text-[#84CC16]" />
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
