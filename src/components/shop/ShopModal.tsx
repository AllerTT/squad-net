import { useState, type ChangeEvent } from 'react';
import {
  Bomb,
  CloudRain,
  Megaphone,
  Palette,
  Power,
  ShoppingBag,
  Skull,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CHAT_ACTION_CATALOG,
  FULLSCREEN_SHOUT_COST_PTS,
  MAX_CUSTOM_PREFIX_LENGTH,
  MAX_CUSTOM_TITLE_LENGTH,
  MAX_ENTRANCE_BANNER_LENGTH,
  MAX_FORCED_TITLE_LENGTH,
  MAX_SHOUT_TEXT_LENGTH,
  NEON_CHANGE_COST_PTS,
  NEON_COLOR_PRESETS,
  PENALTY_CATALOG,
  PERSONAL_SHOP_CATALOG,
  ROOM_EFFECT_CATALOG,
  SHOP_DURATION_OPTIONS,
  SHOUT_SOUND_PRESETS,
  TITLE_DURATION_OPTIONS,
  computeDurationCost,
  isPurchaseActive,
  validateCustomPrefix,
  validateCustomTitle,
  validateEntranceBanner,
  validateForcedTitle,
  validateShoutText,
  type ChatActionId,
  type NeonColorId,
  type PersonalShopItem,
  type ShopDurationKey,
  type ShoutEffectId,
} from '../../lib/shopCatalog';
import { shopService } from '../../services/shopService';
import type {
  PenaltyType,
  Profile,
  RoomEffect,
  RoomEffectId,
  RoomType,
  UserPenalty,
  UserPurchase,
} from '../../types/domain';

export type ShopTabId = 'appearance' | 'chat_fx' | 'seasons' | 'pranks';

export interface ShopModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserId: string;
  ptsBalance: number;
  activeRoomId: string | null;
  activeRoomType?: RoomType | null;
  roomMembers: Profile[];
  myPurchases: UserPurchase[];
  disabledEffectIds?: string[];
  initialTab?: ShopTabId;
  streamerMode?: boolean;
  onBalanceChange: (newBalance: number) => void;
  onPurchaseCreated: (purchase: UserPurchase) => void;
  onPurchaseUpdated?: (purchase: UserPurchase) => void;
  onPurchaseDeactivated?: (purchaseId: string) => void;
  onToggleEffectDisabled?: (purchaseId: string) => void;
  onRoomEffectApplied?: (effect: RoomEffect) => void;
  onPenaltyApplied?: (penalty: UserPenalty) => void;
  onSendSpecialMessage?: (
    kind: 'bomb_message' | 'scratch_message',
    text: string,
  ) => Promise<void>;
  onSendFullscreenShout?: (payload: {
    text: string;
    effect: ShoutEffectId;
    sound: string;
  }) => Promise<void>;
  onFlipChatTriggered?: () => void;
}

function formatRemaining(expiresAt: string): string {
  const diffMs = Date.parse(expiresAt) - Date.now();
  if (diffMs <= 0) return 'истекло';
  const hours = Math.floor(diffMs / 3_600_000);
  const mins = Math.floor((diffMs % 3_600_000) / 60_000);
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `${days}д ${hours % 24}ч`;
  }
  if (hours > 0) return `${hours}ч ${mins}м`;
  return `${Math.max(1, mins)}м`;
}

interface PendingReplace {
  item: PersonalShopItem;
  existing: UserPurchase;
  durSec: number;
  cost: number;
  payload: Record<string, unknown>;
}

export function ShopModal({
  isOpen,
  onClose,
  currentUserId,
  ptsBalance,
  activeRoomId,
  activeRoomType = null,
  roomMembers,
  myPurchases,
  disabledEffectIds = [],
  initialTab = 'appearance',
  streamerMode = false,
  onBalanceChange,
  onPurchaseCreated,
  onPurchaseUpdated,
  onPurchaseDeactivated,
  onToggleEffectDisabled,
  onRoomEffectApplied,
  onPenaltyApplied,
  onSendSpecialMessage,
  onSendFullscreenShout,
  onFlipChatTriggered,
}: ShopModalProps) {
  const [tab, setTab] = useState<ShopTabId>(initialTab);
  const [appearanceSubTab, setAppearanceSubTab] = useState<
    'all' | 'profile' | 'messages' | 'visualizer'
  >('all');
  const [duration, setDuration] = useState<ShopDurationKey>('24h');
  const [titleDuration, setTitleDuration] = useState<ShopDurationKey>('24h');
  const [prefixInput, setPrefixInput] = useState('');
  const [bannerInput, setBannerInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [titleColorInput, setTitleColorInput] = useState('#84CC16');
  const [neonColorInput, setNeonColorInput] = useState<NeonColorId>('lime');
  const [specialMsgText, setSpecialMsgText] = useState('');
  const [forcedTitleInput, setForcedTitleInput] = useState('[ГЛАВНЫЙ ФИДЕР]');
  const [shoutText, setShoutText] = useState('');
  const [shoutEffect, setShoutEffect] = useState<ShoutEffectId>('fire');
  const [shoutSoundPreset, setShoutSoundPreset] = useState('airhorn');
  const [shoutCustomSound, setShoutCustomSound] = useState('');
  const [pendingReplace, setPendingReplace] = useState<PendingReplace | null>(null);
  const [targetUserId, setTargetUserId] = useState<string>(() => {
    const first = roomMembers.find((m) => m.id !== currentUserId);
    return first?.id ?? '';
  });

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!isOpen) return null;

  const roomActionsAvailable = Boolean(activeRoomId && onSendSpecialMessage);
  const effectiveTab: ShopTabId =
    !roomActionsAvailable && tab !== 'appearance' ? 'appearance' : tab;

  const otherMembers = roomMembers.filter((m) => m.id !== currentUserId);
  const effectiveTargetId =
    otherMembers.some((m) => m.id === targetUserId)
      ? targetUserId
      : (otherMembers[0]?.id ?? '');

  const durationOpt =
    SHOP_DURATION_OPTIONS.find((d) => d.key === duration) ??
    SHOP_DURATION_OPTIONS[0];
  const titleDurationOpt =
    TITLE_DURATION_OPTIONS.find((d) => d.key === titleDuration) ??
    TITLE_DURATION_OPTIONS[1];

  const activeItems = myPurchases.filter((p) => isPurchaseActive(p));

  const executePurchase = async (
    item: PersonalShopItem,
    durSec: number,
    cost: number,
    payload: Record<string, unknown>,
    replaceExisting?: UserPurchase,
  ) => {
    setBusyKey(item.id);
    setError(null);
    setSuccess(null);
    try {
      if (replaceExisting) {
        await shopService.deactivatePurchase(replaceExisting.id);
        onPurchaseDeactivated?.(replaceExisting.id);
      }
      const res = await shopService.purchaseShopItem({
        itemId: item.id,
        category: item.category,
        cost,
        durationSec: durSec,
        payload,
      });
      if (typeof res.newBalance === 'number') {
        onBalanceChange(res.newBalance);
      } else {
        onBalanceChange(Math.max(0, ptsBalance - cost));
      }
      onPurchaseCreated(res.purchase);
      setPendingReplace(null);
      setSuccess(`Куплено: ${item.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка покупки');
    } finally {
      setBusyKey(null);
    }
  };

  const handleBuyPersonal = async (itemId: string) => {
    const item = PERSONAL_SHOP_CATALOG.find((i) => i.id === itemId);
    if (!item) return;

    setError(null);
    setSuccess(null);

    const payload: Record<string, unknown> = {};
    if (item.requiresText === 'prefix') {
      const check = validateCustomPrefix(prefixInput);
      if (!check.valid) {
        setError(check.error ?? 'Некорректный префикс');
        return;
      }
      payload.prefix = check.value;
    }
    if (item.requiresText === 'banner') {
      const check = validateEntranceBanner(bannerInput);
      if (!check.valid) {
        setError(check.error ?? 'Некорректный баннер');
        return;
      }
      payload.banner = check.value;
    }
    if (item.requiresText === 'title') {
      const check = validateCustomTitle(titleInput);
      if (!check.valid) {
        setError(check.error ?? 'Некорректный титул');
        return;
      }
      payload.title = check.value;
    }
    if (item.requiresColor) {
      payload.color = titleColorInput;
    }
    if (item.id === 'msg_glow') {
      payload.color = neonColorInput;
    }

    const durKey: ShopDurationKey = item.fixed24hOnly
      ? '24h'
      : item.customTitleDurations
        ? titleDuration
        : duration;
    const durSec = item.fixed24hOnly
      ? 86400
      : item.customTitleDurations
        ? titleDurationOpt.seconds
        : durationOpt.seconds;
    const cost = computeDurationCost(item.cost24h, durKey);

    if (ptsBalance < cost) {
      setError('Недостаточно PTS');
      return;
    }

    const getExclusiveSlot = (category: string, id: string): string => {
      if (category === 'visualizer_fx') {
        if (id === 'vis_glow') return 'visualizer_glow';
        if (id === 'vis_bass_pulse') return 'visualizer_bass_pulse';
        return 'visualizer_preset';
      }
      return category;
    };

    const targetSlot = getExclusiveSlot(item.category, item.id);
    const existingSameCategory = activeItems.find(
      (p) => getExclusiveSlot(p.category, p.item_id) === targetSlot,
    );
    if (existingSameCategory) {
      setPendingReplace({
        item,
        existing: existingSameCategory,
        durSec,
        cost,
        payload,
      });
      return;
    }

    await executePurchase(item, durSec, cost, payload);
  };

  const handleChangeNeonColor = async (
    purchase: UserPurchase,
    color: NeonColorId,
  ) => {
    if (ptsBalance < NEON_CHANGE_COST_PTS) {
      setError(`Недостаточно PTS (нужно ${NEON_CHANGE_COST_PTS} PTS)`);
      return;
    }
    setError(null);
    setSuccess(null);
    setBusyKey(`neon-${purchase.id}`);
    try {
      const res = await shopService.changeNeonColor(purchase.id, color);
      if (typeof res.newBalance === 'number') {
        onBalanceChange(res.newBalance);
      } else {
        onBalanceChange(Math.max(0, ptsBalance - NEON_CHANGE_COST_PTS));
      }
      onPurchaseUpdated?.(res.purchase);
      setSuccess(`Цвет неона изменён на ${color} (-${NEON_CHANGE_COST_PTS} PTS)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сменить цвет');
    } finally {
      setBusyKey(null);
    }
  };

  const handleShoutAudioFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 300 * 1024) {
      setError('Аудиофайл для крика должен быть не больше 300 КБ');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setShoutCustomSound(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSendShout = async () => {
    if (!activeRoomId || activeRoomType !== 'group' || !onSendFullscreenShout) {
      setError('Полноэкранный крик доступен только в групповых комнатах');
      return;
    }
    const check = validateShoutText(shoutText);
    if (!check.valid) {
      setError(check.error ?? 'Введите текст крика');
      return;
    }
    if (ptsBalance < FULLSCREEN_SHOUT_COST_PTS) {
      setError(`Недостаточно PTS (нужно ${FULLSCREEN_SHOUT_COST_PTS} PTS)`);
      return;
    }
    const sound = shoutCustomSound.trim() || shoutSoundPreset;
    setError(null);
    setSuccess(null);
    setBusyKey('fullscreen-shout');
    try {
      await onSendFullscreenShout({
        text: check.value,
        effect: shoutEffect,
        sound,
      });
      setShoutText('');
      setSuccess('Полноэкранный крик отправлен в группу!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отправить крик');
    } finally {
      setBusyKey(null);
    }
  };

  const handleApplySeason = async (effectId: RoomEffectId, cost: number) => {
    if (!roomActionsAvailable || !activeRoomId) {
      setError('Откройте магазин внутри комнаты чата для эффектов и подколов');
      return;
    }
    if (ptsBalance < cost) {
      setError('Недостаточно PTS');
      return;
    }
    setError(null);
    setSuccess(null);
    setBusyKey(`season-${effectId}`);
    try {
      const res = await shopService.applyRoomEffect(activeRoomId, effectId, cost, 86400);
      if (typeof res.newBalance === 'number') {
        onBalanceChange(res.newBalance);
      } else {
        onBalanceChange(Math.max(0, ptsBalance - cost));
      }
      onRoomEffectApplied?.(res.effect);
      void shopService
        .broadcastRoomFx({
          type: 'room_effect',
          roomId: activeRoomId,
          senderId: currentUserId,
          payload: { effect: res.effect },
        })
        .catch(() => {});
      setSuccess('Сезонный эффект комнаты активирован на 24ч!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось применить эффект');
    } finally {
      setBusyKey(null);
    }
  };

  const handleChatAction = async (actionId: ChatActionId, cost: number) => {
    if (!roomActionsAvailable || !activeRoomId || !onSendSpecialMessage) {
      setError('Откройте магазин внутри комнаты чата для эффектов и подколов');
      return;
    }
    if (ptsBalance < cost) {
      setError('Недостаточно PTS');
      return;
    }
    if (
      (actionId === 'bomb_message' || actionId === 'scratch_message') &&
      !specialMsgText.trim()
    ) {
      setError('Введите текст для спец-сообщения');
      return;
    }

    setError(null);
    setSuccess(null);
    setBusyKey(`action-${actionId}`);
    try {
      const newBal = await shopService.spendPtsForChatAction(
        cost,
        `chat_action:${actionId}`,
      );
      onBalanceChange(newBal);

      if (actionId === 'bomb_message' || actionId === 'scratch_message') {
        await onSendSpecialMessage?.(actionId, specialMsgText.trim());
        setSpecialMsgText('');
        setSuccess(
          actionId === 'bomb_message'
            ? 'Бомба-сообщение отправлено!'
            : 'Скретч-сообщение отправлено!',
        );
      } else if (actionId === 'flip_chat') {
        onFlipChatTriggered?.();
        void shopService
          .broadcastRoomFx({
            type: 'flip_chat',
            roomId: activeRoomId,
            senderId: currentUserId,
            payload: { durationMs: 15000 },
          })
          .catch(() => {});
        setSuccess('Чат перевёрнут на 15 секунд!');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выполнить действие');
    } finally {
      setBusyKey(null);
    }
  };

  const handleApplyPenalty = async (penaltyType: PenaltyType) => {
    const def = PENALTY_CATALOG.find((p) => p.id === penaltyType);
    if (!def) return;
    if (!roomActionsAvailable || !activeRoomId) {
      setError('Откройте магазин внутри комнаты чата для эффектов и подколов');
      return;
    }
    if (!effectiveTargetId) {
      setError('Нет доступного участника для подкола');
      return;
    }
    if (ptsBalance < def.costPts) {
      setError('Недостаточно PTS');
      return;
    }

    const payload: Record<string, unknown> = {};
    if (def.requiresCustomTitle) {
      const check = validateForcedTitle(forcedTitleInput);
      if (!check.valid) {
        setError(check.error ?? 'Некорректный титул');
        return;
      }
      payload.title = check.value;
    }

    setError(null);
    setSuccess(null);
    setBusyKey(`penalty-${penaltyType}`);
    try {
      const res = await shopService.applyUserPenalty({
        targetUserId: effectiveTargetId,
        roomId: activeRoomId,
        penaltyType,
        cost: def.costPts,
        durationSec: def.durationSec,
        payload,
      });
      if (typeof res.newBalance === 'number') {
        onBalanceChange(res.newBalance);
      } else {
        onBalanceChange(Math.max(0, ptsBalance - def.costPts));
      }
      onPenaltyApplied?.(res.penalty);
      if (activeRoomId) {
        void shopService
          .broadcastRoomFx({
            type: 'penalty',
            roomId: activeRoomId,
            senderId: currentUserId,
            payload: { penalty: res.penalty },
          })
          .catch(() => {});
      }
      setSuccess(`Подкол «${def.name}» применён!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось применить подкол');
    } finally {
      setBusyKey(null);
    }
  };

  const formatEffectSummary = (p: UserPurchase): string => {
    const def = PERSONAL_SHOP_CATALOG.find((i) => i.id === p.item_id);
    const name = def?.name ?? p.item_id;
    if (p.category === 'custom_title' && typeof p.payload?.title === 'string') {
      return `${name}: «${p.payload.title}»`;
    }
    if (p.item_id === 'msg_glow' && typeof p.payload?.color === 'string') {
      const preset = NEON_COLOR_PRESETS.find((c) => c.id === p.payload.color);
      return `${name} (${preset?.label ?? p.payload.color})`;
    }
    if (p.category === 'custom_prefix' && typeof p.payload?.prefix === 'string') {
      return `${name}: [${p.payload.prefix}]`;
    }
    if (p.category === 'entrance_banner' && typeof p.payload?.banner === 'string') {
      return `${name}: «${p.payload.banner}»`;
    }
    if (
      (p.item_id === 'vis_glow' ||
        p.item_id === 'vis_bass_pulse' ||
        p.item_id === 'title_color' ||
        p.item_id === 'title_neon') &&
      typeof p.payload?.color === 'string'
    ) {
      return `${name} (${p.payload.color.toUpperCase()})`;
    }
    return name;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="animate-modal-enter flex max-h-[88vh] w-full max-w-4xl flex-col border border-[#2E2E34] bg-[#18181B] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2E2E34] bg-[#1E1E22] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-4 w-4 text-[#84CC16]" />
            <h2 className="font-mono text-sm font-bold tracking-wider text-[#F4F4F5]">
              [ МАГАЗИН SQUAD_NET ]
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="border border-[#FB923C]/50 bg-[#FB923C]/10 px-2.5 py-1 font-mono text-xs font-bold text-[#FB923C]">
              БАЛАНС: {streamerMode ? '***' : ptsBalance.toLocaleString('ru-RU')} PTS
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть магазин"
              className="text-[#A1A1AA] hover:text-[#F4F4F5]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-1 border-b border-[#2E2E34] bg-[#141417] px-4 py-2">
          {(
            [
              { id: 'appearance', label: 'Оформление', icon: Palette, roomOnly: false },
              { id: 'chat_fx', label: 'Эффекты чата', icon: Bomb, roomOnly: true },
              { id: 'seasons', label: 'Сезоны 24ч', icon: CloudRain, roomOnly: true },
              { id: 'pranks', label: 'Подколы', icon: Skull, roomOnly: true },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = effectiveTab === t.id;
            const disabledTab = t.roomOnly && !roomActionsAvailable;
            return (
              <button
                key={t.id}
                type="button"
                disabled={disabledTab}
                title={
                  disabledTab
                    ? 'Откройте магазин внутри комнаты чата для эффектов и подколов'
                    : undefined
                }
                onClick={() => {
                  if (disabledTab) return;
                  setTab(t.id);
                  setError(null);
                  setSuccess(null);
                }}
                className={`flex items-center gap-1.5 border px-3 py-1.5 font-mono text-xs font-bold transition-colors ${
                  disabledTab
                    ? 'cursor-not-allowed border-[#2E2E34] bg-[#18181B] text-[#52525B] opacity-55'
                    : active
                      ? 'border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16]'
                      : 'border-[#2E2E34] bg-[#1E1E22] text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
          {!roomActionsAvailable && (
            <span className="ml-auto font-mono text-[10px] text-[#FB923C]">
              Откройте магазин внутри комнаты чата для эффектов и подколов
            </span>
          )}
        </div>

        {/* Feedback */}
        {(error || success) && (
          <div
            className={`border-b px-4 py-2 font-mono text-xs ${
              error
                ? 'border-red-500/40 bg-red-500/10 text-red-300'
                : 'border-[#84CC16]/40 bg-[#84CC16]/10 text-[#84CC16]'
            }`}
          >
            {error ?? success}
          </div>
        )}

        {/* Pinned replace confirmation (always visible above scroll) */}
        {pendingReplace && (
          <div className="shrink-0 border-b border-[#FB923C] bg-[#FB923C]/15 px-4 py-3 font-mono text-xs text-[#F4F4F5]">
            <div className="font-bold text-[#FB923C]">
              У вас уже активен эффект «{formatEffectSummary(pendingReplace.existing)}». Заменить его новым?
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busyKey === pendingReplace.item.id}
                onClick={() =>
                  void executePurchase(
                    pendingReplace.item,
                    pendingReplace.durSec,
                    pendingReplace.cost,
                    pendingReplace.payload,
                    pendingReplace.existing,
                  )
                }
                className="border border-[#FB923C] bg-[#FB923C] px-3 py-1 font-bold text-[#141417] hover:bg-[#FB923C]/90 disabled:opacity-50"
              >
                {busyKey === pendingReplace.item.id ? 'ЗАМЕНА...' : '[ ДА, ЗАМЕНИТЬ ]'}
              </button>
              <button
                type="button"
                onClick={() => setPendingReplace(null)}
                className="border border-[#2E2E34] bg-[#18181B] px-3 py-1 text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                [ ОТМЕНА ]
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {effectiveTab === 'appearance' && (
            <>
              {activeItems.length > 0 && (
                <div className="border border-[#2E2E34] bg-[#1E1E22] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[#84CC16]">
                      [ АКТИВНЫЕ ЭФФЕКТЫ ]
                    </span>
                    <span className="font-mono text-[10px] text-[#71717A]">
                      {activeItems.length} активн.
                    </span>
                  </div>
                  <div className="space-y-2">
                    {activeItems.map((p) => {
                      const isDisabled = disabledEffectIds.includes(p.id);
                      const isNeonMsg = p.item_id === 'msg_glow';
                      const currentColor =
                        typeof p.payload?.color === 'string'
                          ? (p.payload.color as NeonColorId)
                          : 'lime';
                      return (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 border border-[#2E2E34] bg-[#141417] px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <div
                              className={`font-mono text-xs font-bold ${
                                isDisabled ? 'text-[#71717A] line-through' : 'text-[#F4F4F5]'
                              }`}
                            >
                              {formatEffectSummary(p)}
                            </div>
                            <div className="font-mono text-[10px] text-[#71717A]">
                              Осталось: {formatRemaining(p.expires_at)}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {isNeonMsg && (
                              <div className="flex items-center gap-1">
                                <select
                                  value={neonColorInput}
                                  onChange={(e) => setNeonColorInput(e.target.value as NeonColorId)}
                                  aria-label="Новый цвет неона"
                                  className="border border-[#2E2E34] bg-[#18181B] px-1.5 py-1 font-mono text-[10px] text-[#F4F4F5]"
                                >
                                  {NEON_COLOR_PRESETS.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.label} {c.id === currentColor ? '(тек.)' : ''}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={
                                    busyKey === `neon-${p.id}` ||
                                    ptsBalance < NEON_CHANGE_COST_PTS
                                  }
                                  onClick={() => void handleChangeNeonColor(p, neonColorInput)}
                                  className="border border-[#38BDF8] bg-[#38BDF8]/15 px-2 py-1 font-mono text-[10px] font-bold text-[#38BDF8] hover:bg-[#38BDF8] hover:text-[#141417] disabled:opacity-45"
                                >
                                  {busyKey === `neon-${p.id}`
                                    ? '...'
                                    : `[ СМЕНИТЬ ЦВЕТ (${NEON_CHANGE_COST_PTS} PTS) ]`}
                                </button>
                              </div>
                            )}

                            {onToggleEffectDisabled && (
                              <button
                                type="button"
                                onClick={() => onToggleEffectDisabled(p.id)}
                                className={`flex items-center gap-1 border px-2 py-1 font-mono text-[10px] font-bold ${
                                  isDisabled
                                    ? 'border-[#2E2E34] bg-[#1E1E22] text-[#71717A] hover:text-[#F4F4F5]'
                                    : 'border-[#84CC16]/60 bg-[#84CC16]/15 text-[#84CC16]'
                                }`}
                              >
                                <Power className="h-3 w-3" />
                                {isDisabled ? '[ ВЫКЛ ]' : '[ ВКЛ ]'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border border-[#2E2E34] bg-[#1E1E22] px-3 py-2">
                <span className="font-mono text-xs text-[#A1A1AA]">
                  СРОК ДЕЙСТВИЯ:
                </span>
                <div className="flex gap-1.5">
                  {SHOP_DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setDuration(opt.key)}
                      className={`border px-2.5 py-1 font-mono text-xs font-bold ${
                        duration === opt.key
                          ? 'border-[#84CC16] bg-[#84CC16] text-[#141417]'
                          : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:text-[#F4F4F5]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Все' },
                    { id: 'profile', label: 'Профиль и ники' },
                    { id: 'messages', label: 'Сообщения и доступ' },
                    { id: 'visualizer', label: 'Эквалайзер' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setAppearanceSubTab(sub.id)}
                    className={`border px-2.5 py-1 font-mono text-[11px] font-bold transition-colors ${
                      appearanceSubTab === sub.id
                        ? 'border-[#FB923C] bg-[#FB923C]/15 text-[#FB923C]'
                        : 'border-[#2E2E34] bg-[#1E1E22] text-[#A1A1AA] hover:text-[#F4F4F5]'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {(
                [
                  {
                    group: 'profile',
                    title: 'НИКИ',
                    items: PERSONAL_SHOP_CATALOG.filter((i) => i.category === 'nick_color'),
                  },
                  {
                    group: 'profile',
                    title: 'РАМКИ АВАТАРА',
                    items: PERSONAL_SHOP_CATALOG.filter((i) => i.category === 'avatar_frame'),
                  },
                  {
                    group: 'profile',
                    title: 'ФОНЫ ПРОФИЛЯ',
                    items: PERSONAL_SHOP_CATALOG.filter((i) => i.category === 'profile_bg'),
                  },
                  {
                    group: 'profile',
                    title: 'ТИТУЛЫ, ПРЕФИКСЫ И БАННЕРЫ',
                    items: PERSONAL_SHOP_CATALOG.filter((i) =>
                      ['custom_title', 'title_style', 'custom_prefix', 'entrance_banner'].includes(
                        i.category,
                      ),
                    ),
                  },
                  {
                    group: 'messages',
                    title: 'ЭФФЕКТЫ СООБЩЕНИЙ',
                    items: PERSONAL_SHOP_CATALOG.filter((i) => i.category === 'message_fx'),
                  },
                  {
                    group: 'messages',
                    title: 'ПРОПУСКИ И ДОСТУП',
                    items: PERSONAL_SHOP_CATALOG.filter(
                      (i) => i.category === 'self_challenge_pass',
                    ),
                  },
                  {
                    group: 'visualizer',
                    title: 'ЦВЕТА ЭКВАЛАЙЗЕРА',
                    items: PERSONAL_SHOP_CATALOG.filter(
                      (i) =>
                        i.category === 'visualizer_fx' &&
                        i.id !== 'vis_glow' &&
                        i.id !== 'vis_bass_pulse',
                    ),
                  },
                  {
                    group: 'visualizer',
                    title: 'НЕОН И БАС-ПУЛЬС ЭКВАЛАЙЗЕРА',
                    items: PERSONAL_SHOP_CATALOG.filter(
                      (i) => i.id === 'vis_glow' || i.id === 'vis_bass_pulse',
                    ),
                  },
                ] as const
              )
                .filter(
                  (section) =>
                    (appearanceSubTab === 'all' || section.group === appearanceSubTab) &&
                    section.items.length > 0,
                )
                .map((section) => (
                  <div key={section.title} className="space-y-2">
                    <div className="border-b border-[#2E2E34] pb-1 font-mono text-[11px] font-bold tracking-wider text-[#84CC16]">
                      [ {section.title} ]
                    </div>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {section.items.map((item) => {
                  const itemDurKey: ShopDurationKey = item.fixed24hOnly
                    ? '24h'
                    : item.customTitleDurations
                      ? titleDuration
                      : duration;
                  const itemDurLabel = item.fixed24hOnly
                    ? '24ч'
                    : item.customTitleDurations
                      ? titleDurationOpt.label
                      : durationOpt.label;
                  const cost = computeDurationCost(item.cost24h, itemDurKey);
                  const activeMatch = activeItems.find(
                    (p) => p.item_id === item.id,
                  );

                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between border border-[#2E2E34] bg-[#242429] p-3"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-mono text-xs font-bold text-[#F4F4F5]">
                            <span
                              className={
                                item.category === 'nick_color' || item.id === 'title_rgb'
                                  ? item.previewClass
                                  : ''
                              }
                            >
                              {item.name}
                            </span>
                          </div>
                          {activeMatch && (
                            <span className="shrink-0 border border-[#84CC16]/50 bg-[#84CC16]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#84CC16]">
                              АКТИВНО ({formatRemaining(activeMatch.expires_at)})
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[#A1A1AA]">
                          {item.description}
                        </p>

                        {item.customTitleDurations && (
                          <div className="mt-2 flex gap-1">
                            {TITLE_DURATION_OPTIONS.map((opt) => (
                              <button
                                key={opt.key}
                                type="button"
                                onClick={() => setTitleDuration(opt.key)}
                                className={`border px-2 py-0.5 font-mono text-[10px] font-bold ${
                                  titleDuration === opt.key
                                    ? 'border-[#84CC16] bg-[#84CC16] text-[#141417]'
                                    : 'border-[#2E2E34] bg-[#141417] text-[#A1A1AA]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        )}

                        {item.requiresText === 'title' && (
                          <input
                            type="text"
                            maxLength={MAX_CUSTOM_TITLE_LENGTH}
                            value={titleInput}
                            onChange={(e) => setTitleInput(e.target.value)}
                            placeholder={`Титул (до ${MAX_CUSTOM_TITLE_LENGTH} симв.)`}
                            className="mt-2 w-full border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
                          />
                        )}

                        {item.requiresColor && (
                          <div className="mt-2 flex items-center gap-2">
                            <input
                              type="color"
                              value={titleColorInput}
                              onChange={(e) => setTitleColorInput(e.target.value)}
                              aria-label="Выбор цвета"
                              className="h-7 w-9 cursor-pointer border border-[#2E2E34] bg-[#141417]"
                            />
                            <span className="font-mono text-[11px] text-[#A1A1AA]">
                              Цвет: {titleColorInput.toUpperCase()}
                            </span>
                          </div>
                        )}

                        {item.id === 'msg_glow' && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {NEON_COLOR_PRESETS.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => setNeonColorInput(c.id)}
                                className={`border px-1.5 py-0.5 font-mono text-[10px] ${
                                  neonColorInput === c.id
                                    ? 'border-[#F4F4F5] bg-[#141417] text-[#F4F4F5]'
                                    : 'border-[#2E2E34] bg-[#18181B] text-[#71717A]'
                                }`}
                                style={{ color: c.hex }}
                              >
                                {c.label}
                              </button>
                            ))}
                          </div>
                        )}

                        {item.requiresText === 'prefix' && (
                          <input
                            type="text"
                            maxLength={MAX_CUSTOM_PREFIX_LENGTH}
                            value={prefixInput}
                            onChange={(e) => setPrefixInput(e.target.value)}
                            placeholder={`Префикс (до ${MAX_CUSTOM_PREFIX_LENGTH} симв.)`}
                            className="mt-2 w-full border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
                          />
                        )}

                        {item.requiresText === 'banner' && (
                          <input
                            type="text"
                            maxLength={MAX_ENTRANCE_BANNER_LENGTH}
                            value={bannerInput}
                            onChange={(e) => setBannerInput(e.target.value)}
                            placeholder={`Баннер входа (до ${MAX_ENTRANCE_BANNER_LENGTH} симв.)`}
                            className="mt-2 w-full border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
                          />
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-[#2E2E34] pt-2">
                        <span className="font-mono text-xs font-bold text-[#FB923C]">
                          {cost} PTS / {itemDurLabel}
                        </span>
                        <button
                          type="button"
                          disabled={busyKey === item.id || ptsBalance < cost}
                          onClick={() => void handleBuyPersonal(item.id)}
                          className="border border-[#84CC16] bg-[#84CC16]/15 px-3 py-1 font-mono text-[11px] font-bold text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          {busyKey === item.id ? 'ПОКУПКА...' : '[ КУПИТЬ ]'}
                        </button>
                      </div>
                    </div>
                  );
                })}
                    </div>
                  </div>
                ))}
            </>
          )}

          {effectiveTab === 'chat_fx' && (
            <div className="space-y-4">
              {!activeRoomId && (
                <div className="border border-[#FB923C]/40 bg-[#FB923C]/10 p-3 font-mono text-xs text-[#FB923C]">
                  Выберите комнату в чатах, чтобы отправлять эффекты и спец-сообщения.
                </div>
              )}

              <div className="border border-[#2E2E34] bg-[#1E1E22] p-3">
                <label className="mb-1.5 block font-mono text-[11px] uppercase text-[#A1A1AA]">
                  Текст для Бомбы или Скретч-сообщения:
                </label>
                <input
                  type="text"
                  value={specialMsgText}
                  onChange={(e) => setSpecialMsgText(e.target.value)}
                  placeholder="Например: Секретный код от бункера 4815"
                  className="w-full border border-[#2E2E34] bg-[#141417] px-3 py-2 text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {CHAT_ACTION_CATALOG.map((act) => (
                  <div
                    key={act.id}
                    className="flex flex-col justify-between border border-[#2E2E34] bg-[#242429] p-3"
                  >
                    <div>
                      <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-[#F4F4F5]">
                        <Sparkles className="h-3.5 w-3.5 text-[#FB923C]" />
                        {act.name}
                      </div>
                      <p className="mt-1 text-xs text-[#A1A1AA]">
                        {act.description}
                      </p>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-[#2E2E34] pt-2">
                      <span className="font-mono text-xs font-bold text-[#FB923C]">
                        {act.costPts} PTS
                      </span>
                      <button
                        type="button"
                        disabled={
                          !activeRoomId ||
                          busyKey === `action-${act.id}` ||
                          ptsBalance < act.costPts
                        }
                        onClick={() => void handleChatAction(act.id, act.costPts)}
                        className="border border-[#FB923C] bg-[#FB923C]/15 px-3 py-1 font-mono text-[11px] font-bold text-[#FB923C] hover:bg-[#FB923C] hover:text-[#141417] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {busyKey === `action-${act.id}` ? '...' : '[ ЗАПУСТИТЬ ]'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* 100 PTS Fullscreen Group Shout */}
              <div className="border border-[#2E2E34] bg-[#1E1E22] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-[#FB923C]">
                    <Megaphone className="h-3.5 w-3.5" />
                    <span>[ ПОЛНОЭКРАННЫЙ КРИК ({FULLSCREEN_SHOUT_COST_PTS} PTS) ]</span>
                  </div>
                  <span className="font-mono text-[10px] text-[#71717A]">
                    Только групповые комнаты • до {MAX_SHOUT_TEXT_LENGTH} симв.
                  </span>
                </div>

                {activeRoomType !== 'group' ? (
                  <div className="border border-[#2E2E34] bg-[#141417] px-3 py-2 font-mono text-xs text-[#71717A]">
                    Полноэкранный крик недоступен в личных сообщениях (DM). Откройте групповую комнату.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      maxLength={MAX_SHOUT_TEXT_LENGTH}
                      value={shoutText}
                      onChange={(e) => setShoutText(e.target.value)}
                      placeholder={`Текст крика (до ${MAX_SHOUT_TEXT_LENGTH} симв.)`}
                      className="w-full border border-[#2E2E34] bg-[#141417] px-3 py-2 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#FB923C] focus:outline-none"
                    />

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-mono text-[10px] uppercase text-[#A1A1AA]">
                          Эффект экрана:
                        </label>
                        <div className="flex gap-1.5">
                          {(
                            [
                              { id: 'fire', label: 'Огонь' },
                              { id: 'water', label: 'Вода' },
                              { id: 'smoke', label: 'Дым' },
                            ] as const
                          ).map((ef) => (
                            <button
                              key={ef.id}
                              type="button"
                              onClick={() => setShoutEffect(ef.id)}
                              className={`flex-1 border px-2 py-1 font-mono text-[11px] font-bold ${
                                shoutEffect === ef.id
                                  ? 'border-[#FB923C] bg-[#FB923C] text-[#141417]'
                                  : 'border-[#2E2E34] bg-[#141417] text-[#A1A1AA]'
                              }`}
                            >
                              {ef.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block font-mono text-[10px] uppercase text-[#A1A1AA]">
                          Звук (пресет):
                        </label>
                        <select
                          value={shoutSoundPreset}
                          onChange={(e) => setShoutSoundPreset(e.target.value)}
                          className="w-full border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F5]"
                        >
                          {SHOUT_SOUND_PRESETS.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="url"
                        value={shoutCustomSound.startsWith('data:') ? '' : shoutCustomSound}
                        onChange={(e) => setShoutCustomSound(e.target.value)}
                        placeholder="Или URL звука (https://...)"
                        className="border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-[11px] text-[#F4F4F5] placeholder-[#71717A] focus:border-[#FB923C] focus:outline-none"
                      />
                      <label className="flex cursor-pointer items-center justify-center border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-[11px] text-[#A1A1AA] hover:border-[#FB923C] hover:text-[#F4F4F5]">
                        <span>
                          {shoutCustomSound.startsWith('data:')
                            ? 'Локальный звук загружен'
                            : 'Выбрать аудиофайл (<=300КБ)'}
                        </span>
                        <input
                          type="file"
                          accept="audio/*"
                          onChange={handleShoutAudioFile}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-between border-t border-[#2E2E34] pt-2">
                      <span className="font-mono text-xs font-bold text-[#FB923C]">
                        {FULLSCREEN_SHOUT_COST_PTS} PTS
                      </span>
                      <button
                        type="button"
                        disabled={
                          busyKey === 'fullscreen-shout' ||
                          ptsBalance < FULLSCREEN_SHOUT_COST_PTS ||
                          !shoutText.trim()
                        }
                        onClick={() => void handleSendShout()}
                        className="border border-[#FB923C] bg-[#FB923C]/15 px-3 py-1 font-mono text-[11px] font-bold text-[#FB923C] hover:bg-[#FB923C] hover:text-[#141417] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {busyKey === 'fullscreen-shout'
                          ? 'ОТПРАВКА...'
                          : `[ КРИКНУТЬ (${FULLSCREEN_SHOUT_COST_PTS} PTS) ]`}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {effectiveTab === 'seasons' && (
            <div className="space-y-3">
              {!activeRoomId && (
                <div className="border border-[#FB923C]/40 bg-[#FB923C]/10 p-3 font-mono text-xs text-[#FB923C]">
                  Выберите комнату в чатах, чтобы включить атмосферный сезон на 24 часа.
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {ROOM_EFFECT_CATALOG.map((eff) => (
                  <div
                    key={eff.id}
                    className="flex flex-col justify-between border border-[#2E2E34] bg-[#242429] p-3"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-[#F4F4F5]">
                          {eff.name}
                        </span>
                        <span
                          className={`border px-1.5 py-0.5 font-mono text-[10px] ${eff.badgeColor}`}
                        >
                          24Ч
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#A1A1AA]">
                        {eff.description}
                      </p>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-[#2E2E34] pt-2">
                      <span className="font-mono text-xs font-bold text-[#FB923C]">
                        {eff.costPts} PTS
                      </span>
                      <button
                        type="button"
                        disabled={
                          !activeRoomId ||
                          busyKey === `season-${eff.id}` ||
                          ptsBalance < eff.costPts
                        }
                        onClick={() => void handleApplySeason(eff.id, eff.costPts)}
                        className="border border-[#84CC16] bg-[#84CC16]/15 px-3 py-1 font-mono text-[11px] font-bold text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {busyKey === `season-${eff.id}` ? '...' : '[ ВКЛЮЧИТЬ ]'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {effectiveTab === 'pranks' && (
            <div className="space-y-4">
              <div className="border border-[#2E2E34] bg-[#1E1E22] p-3">
                <label className="mb-1.5 block font-mono text-[11px] uppercase text-[#A1A1AA]">
                  Цель подкола (участник комнаты):
                </label>
                {otherMembers.length === 0 ? (
                  <p className="font-mono text-xs text-[#71717A]">
                    В текущей комнате нет других участников.
                  </p>
                ) : (
                  <select
                    value={effectiveTargetId}
                    onChange={(e) => setTargetUserId(e.target.value)}
                    className="w-full border border-[#2E2E34] bg-[#141417] px-3 py-2 font-mono text-xs text-[#F4F4F5] focus:border-[#FB923C] focus:outline-none"
                  >
                    {otherMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {streamerMode ? '@*** (***)' : `@${m.handle} (${m.display_name})`}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {PENALTY_CATALOG.map((pen) => (
                  <div
                    key={pen.id}
                    className="flex flex-col justify-between border border-[#2E2E34] bg-[#242429] p-3"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-[#F4F4F5]">
                          {pen.name}
                        </span>
                        <span className="border border-[#FB923C]/40 bg-[#FB923C]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#FB923C]">
                          {pen.durationLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#A1A1AA]">
                        {pen.description}
                      </p>
                      {pen.requiresCustomTitle && (
                        <input
                          type="text"
                          maxLength={MAX_FORCED_TITLE_LENGTH}
                          value={forcedTitleInput}
                          onChange={(e) => setForcedTitleInput(e.target.value)}
                          placeholder={`Титул (до ${MAX_FORCED_TITLE_LENGTH} симв.)`}
                          className="mt-2 w-full border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#FB923C] focus:outline-none"
                        />
                      )}
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-[#2E2E34] pt-2">
                      <span className="font-mono text-xs font-bold text-[#FB923C]">
                        {pen.costPts} PTS
                      </span>
                      <button
                        type="button"
                        disabled={
                          !effectiveTargetId ||
                          busyKey === `penalty-${pen.id}` ||
                          ptsBalance < pen.costPts
                        }
                        onClick={() => void handleApplyPenalty(pen.id)}
                        className="border border-[#FB923C] bg-[#FB923C]/15 px-3 py-1 font-mono text-[11px] font-bold text-[#FB923C] hover:bg-[#FB923C] hover:text-[#141417] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {busyKey === `penalty-${pen.id}` ? '...' : '[ ПРИМЕНИТЬ ]'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
