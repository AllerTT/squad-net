import { useEffect, useState, type FormEvent } from 'react';
import { Flame, Send, Shield, Trophy, X } from 'lucide-react';
import {
  economyService,
  validatePtsTransfer,
  type UserProfileSummary,
} from '../../services/economyService';
import {
  getActivePurchaseByCategory,
  getPersonalItemClass,
  getTitleDisplayStyle,
} from '../../lib/shopCatalog';
import { shopService } from '../../services/shopService';
import type { Profile, UserPenalty, UserPurchase } from '../../types/domain';

export interface UserProfileModalProps {
  isOpen: boolean;
  targetUser: Profile | null;
  currentUser: Profile;
  isFriend?: boolean;
  streamerMode?: boolean;
  onClose: () => void;
  onRemoveFriend?: (friendUserId: string) => Promise<void>;
  onTransferSuccess?: (newSenderBalance: number, recipientId: string, newRecipientBalance: number) => void;
}

const FRAME_CLASSES: Record<string, string> = {
  'lime-circuit': 'border-[#84CC16] shadow-[0_0_16px_rgba(132,204,22,0.35)]',
  'neon-prism': 'border-[#38BDF8] shadow-[0_0_16px_rgba(56,189,248,0.35)]',
  'orange-hazard': 'border-[#FB923C] shadow-[0_0_16px_rgba(251,146,60,0.35)]',
  'steel-grid': 'border-[#71717A]',
};

const STATUS_LABEL_RU: Record<string, string> = {
  online: 'В СЕТИ',
  playing: 'В ИГРЕ',
  away: 'ОТОШЁЛ',
  dnd: 'НЕ БЕСПОКОИТЬ',
  offline: 'НЕ В СЕТИ',
};

export function UserProfileModal({
  isOpen,
  targetUser,
  currentUser,
  isFriend = false,
  streamerMode = false,
  onClose,
  onRemoveFriend,
  onTransferSuccess,
}: UserProfileModalProps) {
  const [summary, setSummary] = useState<UserProfileSummary | null>(null);
  const [targetPurchases, setTargetPurchases] = useState<UserPurchase[]>([]);
  const [targetPenalties, setTargetPenalties] = useState<UserPenalty[]>([]);
  const [loading, setLoading] = useState(false);
  const [amountInput, setAmountInput] = useState('50');
  const [transferring, setTransferring] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [transferSuccess, setTransferSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !targetUser) {
      setSummary(null);
      setTransferError(null);
      setTransferSuccess(null);
      return;
    }

    let active = true;
    setLoading(true);
    setTransferError(null);
    setTransferSuccess(null);

    Promise.all([
      economyService.getUserProfileSummary(targetUser.id, targetUser),
      shopService.listActivePurchasesForUsers([targetUser.id]).catch(() => []),
      shopService.listActivePenalties({ targetUserId: targetUser.id }).catch(() => []),
    ])
      .then(([data, purchases, penalties]) => {
        if (active) {
          setSummary(data);
          setTargetPurchases(purchases);
          setTargetPenalties(penalties);
        }
      })
      .catch(() => {
        if (active) {
          setSummary({
            profile: targetUser,
            stats: { wins: 0, losses: 0, streak: 0 },
            quotes: [],
            memes: [],
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, targetUser]);

  if (!isOpen || !targetUser) return null;

  const prof = summary?.profile ?? targetUser;
  const stats = summary?.stats ?? { wins: 0, losses: 0, streak: 0 };
  const quotes = summary?.quotes ?? [];
  const memes = summary?.memes ?? [];
  const isSelf = prof.id === currentUser.id;
  const activeFramePurchase = getActivePurchaseByCategory(targetPurchases, 'avatar_frame');
  const activeNickPurchase = getActivePurchaseByCategory(targetPurchases, 'nick_color');
  const activeBgPurchase = getActivePurchaseByCategory(targetPurchases, 'profile_bg');
  const shopFrameClass = getPersonalItemClass(activeFramePurchase?.item_id);
  const shopNickClass = getPersonalItemClass(activeNickPurchase?.item_id);
  const shopBgClass = getPersonalItemClass(activeBgPurchase?.item_id);
  const titleDisplay = getTitleDisplayStyle(
    targetPurchases,
    prof.active_title,
    targetPenalties,
  );
  const frameClass =
    shopFrameClass ||
    FRAME_CLASSES[prof.active_frame ?? 'lime-circuit'] ||
    FRAME_CLASSES['lime-circuit'];

  const handleTransfer = async (e: FormEvent) => {
    e.preventDefault();
    setTransferError(null);
    setTransferSuccess(null);

    const amount = Number(amountInput.trim());
    const check = validatePtsTransfer(
      currentUser.id,
      prof.id,
      amount,
      currentUser.pts_balance,
    );
    if (!check.valid) {
      setTransferError(check.error ?? 'Некорректная сумма перевода');
      return;
    }

    setTransferring(true);
    try {
      const res = await economyService.transferPts(prof.id, amount);
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              profile: {
                ...prev.profile,
                pts_balance: res.recipient_balance,
                points_balance: res.recipient_balance,
              },
            }
          : prev,
      );
      setTransferSuccess(
        `Переведено +${res.amount} PTS для ${
          streamerMode ? '@***' : `@${prof.handle.toUpperCase()}`
        }`,
      );
      onTransferSuccess?.(res.sender_balance, prof.id, res.recipient_balance);
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : 'Не удалось перевести PTS');
    } finally {
      setTransferring(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden border border-[#2E2E34] bg-[#141417] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2E2E34] bg-[#18181B] px-4 py-3">
          <span className="font-mono text-xs font-bold tracking-wider text-[#84CC16]">
            [ КАРТОЧКА ОПЕРАТОРА // {streamerMode ? '***' : (prof.display_name || `@${prof.handle}`)} ]
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть профиль"
            className="text-[#A1A1AA] hover:text-[#F4F4F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Operator Identity */}
          <div
            className={`flex flex-col gap-4 border border-[#2E2E34] p-4 sm:flex-row sm:items-center sm:justify-between ${
              shopBgClass || 'bg-[#18181B]'
            }`}
          >
            <div className="flex items-center gap-3.5">
              <div
                className={`flex h-16 w-16 shrink-0 items-center justify-center border-2 bg-[#242429] font-mono text-lg font-bold text-[#84CC16] ${frameClass}`}
              >
                {prof.avatar_url ? (
                  <img
                    src={prof.avatar_url}
                    alt={prof.handle}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  prof.handle.slice(0, 2).toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className={`truncate font-mono text-base font-bold ${shopNickClass || 'text-[#F4F4F5]'}`}>
                    {streamerMode ? '***' : prof.display_name}
                  </h3>
                  <span className="border border-[#2E2E34] bg-[#242429] px-1.5 py-0.5 font-mono text-[10px] text-[#84CC16]">
                    {STATUS_LABEL_RU[prof.status] ?? 'В СЕТИ'}
                  </span>
                </div>
                <p className={`font-mono text-xs ${shopNickClass || 'text-[#A1A1AA]'}`}>
                  {streamerMode ? '@***' : `@${prof.handle}`}
                </p>
                {titleDisplay.text && (
                  <div
                    style={titleDisplay.style}
                    className={`mt-1 inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-[10px] font-bold ${
                      titleDisplay.className ||
                      'border-[#FB923C]/50 bg-[#FB923C]/10 text-[#FB923C]'
                    }`}
                  >
                    <Shield className="h-3 w-3" />
                    {titleDisplay.text}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {!isSelf && isFriend && onRemoveFriend && (
                <button
                  type="button"
                  onClick={() => {
                    void onRemoveFriend(prof.id).then(() => onClose());
                  }}
                  className="border border-red-500/40 bg-red-500/10 px-2.5 py-2 font-mono text-[10px] font-bold text-red-400 hover:bg-red-500/20"
                >
                  [ УДАЛИТЬ ИЗ ДРУЗЕЙ ]
                </button>
              )}
              <div className="border border-[#2E2E34] bg-[#242429] px-3 py-2 text-right">
                <div className="font-mono text-[10px] text-[#A1A1AA]">БАЛАНС</div>
                <div className="font-mono text-base font-bold text-[#84CC16]">
                  {streamerMode ? '***' : prof.pts_balance} PTS
                </div>
              </div>
            </div>
          </div>

          {/* Mini-bet stats */}
          <div className="grid grid-cols-3 gap-2">
            <div className="border border-[#2E2E34] bg-[#18181B] p-3 text-center">
              <div className="flex items-center justify-center gap-1 font-mono text-[10px] text-[#A1A1AA]">
                <Trophy className="h-3 w-3 text-[#84CC16]" />
                ПОБЕДЫ
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-[#F4F4F5]">
                {stats.wins}
              </div>
            </div>
            <div className="border border-[#2E2E34] bg-[#18181B] p-3 text-center">
              <div className="font-mono text-[10px] text-[#A1A1AA]">ПОРАЖЕНИЯ</div>
              <div className="mt-1 font-mono text-lg font-bold text-[#F4F4F5]">
                {stats.losses}
              </div>
            </div>
            <div className="border border-[#2E2E34] bg-[#18181B] p-3 text-center">
              <div className="flex items-center justify-center gap-1 font-mono text-[10px] text-[#A1A1AA]">
                <Flame className="h-3 w-3 text-[#FB923C]" />
                СЕРИЯ
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-[#FB923C]">
                {stats.streak}
              </div>
            </div>
          </div>

          {/* Transfer PTS */}
          {!isSelf && (
            <form
              onSubmit={handleTransfer}
              className="border border-[#2E2E34] bg-[#18181B] p-3"
            >
              <div className="mb-2 flex items-center justify-between font-mono text-[11px] font-bold text-[#F4F4F5]">
                <span>ПЕРЕВОД PTS ОПЕРАТОРУ</span>
                <span className="text-[#A1A1AA]">
                  ВАШ БАЛАНС:{' '}
                  <strong className="text-[#84CC16]">
                    {streamerMode ? '***' : currentUser.pts_balance} PTS
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="Сумма PTS"
                  className="w-36 border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F5] focus:border-[#84CC16] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={transferring}
                  className="flex items-center gap-1.5 bg-[#84CC16] px-3 py-1.5 font-mono text-xs font-bold text-[#141417] transition-colors hover:bg-[#a3e635] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {transferring ? 'ПЕРЕВОД...' : '[ ПЕРЕВЕСТИ PTS ]'}
                </button>
              </div>
              {transferError && (
                <p className="mt-2 font-mono text-xs text-red-400">{transferError}</p>
              )}
              {transferSuccess && (
                <p className="mt-2 font-mono text-xs text-[#84CC16]">{transferSuccess}</p>
              )}
            </form>
          )}

          {/* Quotes */}
          <div className="border border-[#2E2E34] bg-[#18181B] p-3">
            <div className="mb-2 font-mono text-[11px] font-bold text-[#A1A1AA]">
              ЗАКРЕПЛЁННЫЕ ЦИТАТЫ ({quotes.length})
            </div>
            {loading ? (
              <p className="font-mono text-xs text-[#71717A]">Загрузка...</p>
            ) : quotes.length === 0 ? (
              <p className="font-mono text-xs text-[#71717A]">Пока нет цитат</p>
            ) : (
              <div className="space-y-1.5">
                {quotes.map((q) => (
                  <div
                    key={q.id}
                    className="border-l-2 border-[#84CC16] bg-[#141417] px-2.5 py-1.5 text-xs text-[#F4F4F5]"
                  >
                    <p>«{q.text}»</p>
                    <span className="font-mono text-[10px] text-[#71717A]">
                      — {streamerMode ? '@***' : `@${q.author_handle}`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Memes */}
          <div className="border border-[#2E2E34] bg-[#18181B] p-3">
            <div className="mb-2 font-mono text-[11px] font-bold text-[#A1A1AA]">
              МЕМЫ И СТИКЕРЫ ({memes.length})
            </div>
            {memes.length === 0 ? (
              <p className="font-mono text-xs text-[#71717A]">Пока нет мемов</p>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {memes.map((m) => (
                  <div
                    key={m.id}
                    className="flex aspect-square items-center justify-center border border-[#2E2E34] bg-[#141417] p-1"
                    title={m.title}
                  >
                    <img
                      src={m.image_url}
                      alt={m.title}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
