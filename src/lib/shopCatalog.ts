import type { CSSProperties } from 'react';
import type {
  PenaltyType,
  RoomEffectId,
  ShopCategory,
  UserPenalty,
  UserPurchase,
} from '../types/domain';

export const MAX_CUSTOM_PREFIX_LENGTH = 10;
export const MAX_ENTRANCE_BANNER_LENGTH = 15;
export const MAX_FORCED_TITLE_LENGTH = 18;
export const MAX_CUSTOM_TITLE_LENGTH = 15;
export const MAX_SHOUT_TEXT_LENGTH = 20;
export const NEON_CHANGE_COST_PTS = 10;
export const FULLSCREEN_SHOUT_COST_PTS = 100;
export const MANUAL_CHALLENGE_COOLDOWN_MS = 15 * 60 * 1000;

export type ShopDurationKey = '3h' | '24h' | '3d' | '7d';

export interface ShopDurationOption {
  key: ShopDurationKey;
  label: string;
  seconds: number;
  multiplier: number;
}

export const SHOP_DURATION_OPTIONS: ShopDurationOption[] = [
  { key: '24h', label: '24ч', seconds: 86400, multiplier: 1 },
  { key: '3d', label: '3д', seconds: 259200, multiplier: 2.5 },
  { key: '7d', label: '7д', seconds: 604800, multiplier: 5 },
];

export const TITLE_DURATION_OPTIONS: ShopDurationOption[] = [
  { key: '3h', label: '3ч', seconds: 10800, multiplier: 1 / 3 },
  { key: '24h', label: '24ч', seconds: 86400, multiplier: 1 },
  { key: '7d', label: '7д', seconds: 604800, multiplier: 5 },
];

export type NeonColorId = 'cyan' | 'lime' | 'violet' | 'pink' | 'orange' | 'gold';

export interface NeonColorPreset {
  id: NeonColorId;
  label: string;
  hex: string;
}

export const NEON_COLOR_PRESETS: NeonColorPreset[] = [
  { id: 'cyan', label: 'Циан', hex: '#22D3EE' },
  { id: 'lime', label: 'Лайм', hex: '#84CC16' },
  { id: 'violet', label: 'Фиолет', hex: '#A855F7' },
  { id: 'pink', label: 'Розовый', hex: '#EC4899' },
  { id: 'orange', label: 'Оранж', hex: '#FB923C' },
  { id: 'gold', label: 'Золото', hex: '#FACC15' },
];

export type ShoutEffectId = 'fire' | 'water' | 'smoke';

export interface ShoutSoundPreset {
  id: string;
  label: string;
}

export const SHOUT_SOUND_PRESETS: ShoutSoundPreset[] = [
  { id: 'airhorn', label: 'Горн отряда' },
  { id: 'gong', label: 'Боевой гонг' },
  { id: 'laser', label: 'Кибер-сирена' },
  { id: 'thunder', label: 'Гром' },
];

export interface PersonalShopItem {
  id: string;
  category: ShopCategory;
  name: string;
  description: string;
  cost24h: number;
  fixed24hOnly?: boolean;
  customTitleDurations?: boolean;
  requiresText?: 'prefix' | 'banner' | 'title';
  requiresColor?: boolean;
  previewClass?: string;
}

export interface RoomEffectItem {
  id: RoomEffectId;
  name: string;
  description: string;
  costPts: number;
  durationSec: number;
  badgeColor: string;
}

export interface PenaltyItem {
  id: PenaltyType;
  name: string;
  description: string;
  costPts: number;
  durationSec: number;
  durationLabel: string;
  requiresCustomTitle?: boolean;
}

export type ChatActionId = 'bomb_message' | 'scratch_message' | 'flip_chat';

export interface ChatActionItem {
  id: ChatActionId;
  name: string;
  description: string;
  costPts: number;
  requiresText?: boolean;
}

export const PERSONAL_SHOP_CATALOG: PersonalShopItem[] = [
  // Colored/gradient nicks
  {
    id: 'nick_neon',
    category: 'nick_color',
    name: 'Неоновый ник',
    description: 'Ярко-лаймовое свечение @handle в чатах и профиле',
    cost24h: 80,
    previewClass: 'text-[#84CC16] drop-shadow-[0_0_8px_rgba(132,204,22,0.75)]',
  },
  {
    id: 'nick_fire',
    category: 'nick_color',
    name: 'Огненный ник',
    description: 'Градиент от оранжевого к алому пламени',
    cost24h: 100,
    previewClass:
      'bg-gradient-to-r from-[#FB923C] via-[#EF4444] to-[#FACC15] bg-clip-text text-transparent',
  },
  {
    id: 'nick_rainbow',
    category: 'nick_color',
    name: 'Призматик ник',
    description: 'Переливающийся кибер-радужный градиент',
    cost24h: 140,
    previewClass: 'shop-nick-rainbow',
  },
  {
    id: 'nick_gold',
    category: 'nick_color',
    name: 'Золотой ник',
    description: 'Премиальный золотой блеск элитного оперативника',
    cost24h: 120,
    previewClass:
      'bg-gradient-to-r from-[#FDE047] via-[#F59E0B] to-[#FEF08A] bg-clip-text text-transparent drop-shadow-[0_0_6px_rgba(250,204,21,0.5)]',
  },

  // Animated avatar frames
  {
    id: 'frame_pulse_lime',
    category: 'avatar_frame',
    name: 'Рамка: Пульс лайма',
    description: 'Пульсирующий тактический контур вокруг аватара',
    cost24h: 90,
    previewClass: 'shop-frame-pulse-lime',
  },
  {
    id: 'frame_gold_glow',
    category: 'avatar_frame',
    name: 'Рамка: Золотое сияние',
    description: 'Переливающаяся золотая аура вокруг аватара',
    cost24h: 130,
    previewClass: 'shop-frame-gold-glow',
  },
  {
    id: 'frame_glitch',
    category: 'avatar_frame',
    name: 'Рамка: Кибер-глитч',
    description: 'Анимированный цифровой сбой контура',
    cost24h: 110,
    previewClass: 'shop-frame-glitch',
  },
  {
    id: 'frame_fire',
    category: 'avatar_frame',
    name: 'Рамка: Пламя',
    description: 'Горящий оранжево-красный контур аватара',
    cost24h: 120,
    previewClass: 'shop-frame-fire',
  },

  // Profile backgrounds
  {
    id: 'bg_cyber_grid',
    category: 'profile_bg',
    name: 'Фон: Кибер-сетка',
    description: 'Неоновая тактическая сетка на карточке профиля',
    cost24h: 100,
    previewClass: 'shop-bg-cyber-grid',
  },
  {
    id: 'bg_starfield',
    category: 'profile_bg',
    name: 'Фон: Звёздное небо',
    description: 'Глубокий космос с мерцающими звёздами',
    cost24h: 110,
    previewClass: 'shop-bg-starfield',
  },
  {
    id: 'bg_matrix',
    category: 'profile_bg',
    name: 'Фон: Матрица',
    description: 'Зелёный поток данных терминала в профиле',
    cost24h: 120,
    previewClass: 'shop-bg-matrix',
  },
  {
    id: 'bg_retro_sunset',
    category: 'profile_bg',
    name: 'Фон: Ретро-закат',
    description: 'Тёплый синтвейв градиент для профиля',
    cost24h: 110,
    previewClass: 'shop-bg-retro-sunset',
  },

  // Message FX
  {
    id: 'msg_glow',
    category: 'message_fx',
    name: 'Эффект сообщений: Неон',
    description: 'Мягкое лаймовое свечение ваших сообщений',
    cost24h: 70,
    previewClass: 'shop-msg-glow',
  },
  {
    id: 'msg_flame',
    category: 'message_fx',
    name: 'Эффект сообщений: Пламя',
    description: 'Огненная рамка и жар на ваших сообщениях',
    cost24h: 90,
    previewClass: 'shop-msg-flame',
  },
  {
    id: 'msg_smoke',
    category: 'message_fx',
    name: 'Эффект сообщений: Дымка',
    description: 'Скрытный тактический дымовой шлейф',
    cost24h: 75,
    previewClass: 'shop-msg-smoke',
  },
  {
    id: 'msg_holo',
    category: 'message_fx',
    name: 'Эффект сообщений: Голограмма',
    description: 'Переливающийся голографический блик',
    cost24h: 100,
    previewClass: 'shop-msg-holo',
  },
  {
    id: 'msg_ice',
    category: 'message_fx',
    name: 'Эффект сообщений: Лёд',
    description: 'Кристально-голубая морозная окантовка',
    cost24h: 85,
    previewClass: 'shop-msg-ice',
  },

  // Custom prefix (<= 10 chars)
  {
    id: 'custom_prefix',
    category: 'custom_prefix',
    name: 'Свой префикс',
    description: 'Уникальный тег перед ником в чате (до 10 символов)',
    cost24h: 150,
    requiresText: 'prefix',
  },

  // 24h Self-Challenge & Bet Pass
  {
    id: 'self_challenge_pass',
    category: 'self_challenge_pass',
    name: 'Пропуск ручных челленджей (24ч)',
    description: 'Создавайте свои челленджи без ИИ в «Играх и ИИ» (перезарядка 15 мин)',
    cost24h: 180,
    fixed24hOnly: true,
  },

  // Entrance Banner (<= 15 chars)
  {
    id: 'entrance_banner',
    category: 'entrance_banner',
    name: 'Баннер входа в комнату',
    description: 'Короткий фан-баннер при входе в комнату (до 15 символов, вкл. в Настройках)',
    cost24h: 130,
    requiresText: 'banner',
  },

  // Custom Title (3h / 24h / 7d, <= 15 chars)
  {
    id: 'custom_title',
    category: 'custom_title',
    name: 'Кастомный титул',
    description: 'Свой титул в профиле и чате (до 15 символов, 3ч / 24ч / 7д, можно менять)',
    cost24h: 120,
    customTitleDurations: true,
    requiresText: 'title',
  },

  // Title Styles (Color / Neon / RGB)
  {
    id: 'title_color',
    category: 'title_style',
    name: 'Стиль титула: Цвет',
    description: 'Окрашивает ваш титул в выбранный цвет',
    cost24h: 60,
    requiresColor: true,
    previewClass: 'shop-title-color',
  },
  {
    id: 'title_neon',
    category: 'title_style',
    name: 'Стиль титула: Неон',
    description: 'Пульсирующее неоновое свечение титула выбранного цвета',
    cost24h: 90,
    requiresColor: true,
    previewClass: 'shop-title-neon',
  },
  {
    id: 'title_rgb',
    category: 'title_style',
    name: 'Стиль титула: RGB',
    description: 'Плавный переливающийся RGB-градиент на вашем титуле',
    cost24h: 130,
    previewClass: 'shop-title-rgb',
  },
  // Audio Visualizer FX
  {
    id: 'vis_solid_cyan',
    category: 'visualizer_fx',
    name: 'Эквалайзер: Кибер-Циан',
    description: 'Неоновый голубой цвет полосок визуализатора плеера',
    cost24h: 45,
    previewClass: 'text-[#22D3EE]',
  },
  {
    id: 'vis_solid_gold',
    category: 'visualizer_fx',
    name: 'Эквалайзер: Золотой',
    description: 'Яркий золотой цвет полосок визуализатора плеера',
    cost24h: 55,
    previewClass: 'text-[#FACC15]',
  },
  {
    id: 'vis_solid_pink',
    category: 'visualizer_fx',
    name: 'Эквалайзер: Неон-Розовый',
    description: 'Стильный розовый неон для полосок визуализатора',
    cost24h: 55,
    previewClass: 'text-[#EC4899]',
  },
  {
    id: 'vis_grad_matrix',
    category: 'visualizer_fx',
    name: 'Градиент: Матрица',
    description: 'Изумрудно-лаймовый градиент на каждом столбике эквалайзера',
    cost24h: 75,
    previewClass: 'text-[#84CC16]',
  },
  {
    id: 'vis_grad_ocean',
    category: 'visualizer_fx',
    name: 'Градиент: Океан',
    description: 'Глубокий сине-бирюзовый градиент столбиков эквалайзера',
    cost24h: 75,
    previewClass: 'text-[#06B6D4]',
  },
  {
    id: 'vis_multi_toxic',
    category: 'visualizer_fx',
    name: 'Зоны частот: Токсик',
    description: 'Басы лаймовые, середина золотая, высокие оранжевые',
    cost24h: 85,
    previewClass: 'text-[#FACC15]',
  },
  {
    id: 'vis_multi_neon',
    category: 'visualizer_fx',
    name: 'Зоны частот: Неон',
    description: 'Басы циан, середина фиолет, высокие неоново-розовые',
    cost24h: 90,
    previewClass: 'text-[#C084FC]',
  },
  {
    id: 'vis_rgb_shift',
    category: 'visualizer_fx',
    name: 'Эквалайзер: RGB Перелив',
    description: 'Плавная радужная RGB-волна по всем столбикам эквалайзера',
    cost24h: 120,
    previewClass: 'shop-nick-rainbow',
  },
  {
    id: 'vis_glow',
    category: 'visualizer_fx',
    name: 'Подсветка эквалайзера',
    description: 'Светящийся неоновый ореол вокруг столбиков визуализатора (выбор цвета)',
    cost24h: 80,
    requiresColor: true,
    previewClass: 'text-[#84CC16]',
  },
  {
    id: 'vis_bass_pulse',
    category: 'visualizer_fx',
    name: 'Бас-пульс обложки и полосы',
    description: 'Обложка трека и прогресс-бар пульсируют в такт ударным (выбор цвета)',
    cost24h: 95,
    requiresColor: true,
    previewClass: 'text-[#FB923C]',
  },
];

export const ROOM_EFFECT_CATALOG: RoomEffectItem[] = [
  {
    id: 'snow',
    name: 'Новогодний снег',
    description: 'Плавный снегопад по всей комнате на 24 часа',
    costPts: 150,
    durationSec: 86400,
    badgeColor: 'text-sky-300 border-sky-400/50',
  },
  {
    id: 'autumn',
    name: 'Осенний листопад',
    description: 'Тёплые падающие листья в атмосфере чата на 24 часа',
    costPts: 150,
    durationSec: 86400,
    badgeColor: 'text-amber-400 border-amber-400/50',
  },
  {
    id: 'spring',
    name: 'Весенние лепестки',
    description: 'Лёгкий поток розовых лепестков на 24 часа',
    costPts: 150,
    durationSec: 86400,
    badgeColor: 'text-pink-300 border-pink-400/50',
  },
  {
    id: 'summer',
    name: 'Летние светлячки',
    description: 'Мерцающие тёплые огни в фоне комнаты на 24 часа',
    costPts: 150,
    durationSec: 86400,
    badgeColor: 'text-lime-300 border-lime-400/50',
  },
  {
    id: 'rain',
    name: 'Дождь / Гроза',
    description: 'Атмосферный кибер-ливень и редкие вспышки на 24 часа',
    costPts: 170,
    durationSec: 86400,
    badgeColor: 'text-cyan-300 border-cyan-400/50',
  },
  {
    id: 'matrix',
    name: 'Матрица',
    description: 'Цифровой зелёный дождь символов в комнате на 24 часа',
    costPts: 190,
    durationSec: 86400,
    badgeColor: 'text-[#84CC16] border-[#84CC16]/50',
  },
];

export const PENALTY_CATALOG: PenaltyItem[] = [
  {
    id: 'forced_title',
    name: 'Принудительный титул',
    description: 'Вешает другу смешной титул на 24 часа (до 18 символов)',
    costPts: 140,
    durationSec: 86400,
    durationLabel: '24ч',
    requiresCustomTitle: true,
  },
  {
    id: 'sticker_mute',
    name: 'Стикер-мут',
    description: 'На 3 минуты цель может отправлять только стикеры и мемы',
    costPts: 90,
    durationSec: 180,
    durationLabel: '3 мин',
  },
  {
    id: 'kick_stun',
    name: 'Кик-стан',
    description: 'Выбивает цель из ввода на 10 секунд с анимацией пинка',
    costPts: 60,
    durationSec: 10,
    durationLabel: '10 сек',
  },
  {
    id: 'duct_tape',
    name: 'Заклеить рот скотчем',
    description: 'Заклеивает поле ввода друга анимированным скотчем на 1 минуту',
    costPts: 110,
    durationSec: 60,
    durationLabel: '1 мин',
  },
];

export const CHAT_ACTION_CATALOG: ChatActionItem[] = [
  {
    id: 'bomb_message',
    name: 'Бомба-сообщение',
    description: 'Сообщение с обратным отсчётом 10 сек -> взрыв и звук',
    costPts: 75,
    requiresText: true,
  },
  {
    id: 'scratch_message',
    name: 'Скретч-сообщение',
    description: 'Секретный текст под защитным слоем — кликни, чтобы стереть',
    costPts: 55,
    requiresText: true,
  },
  {
    id: 'flip_chat',
    name: 'Переворот чата',
    description: 'Переворачивает ленту чата вверх ногами на 15 секунд',
    costPts: 120,
  },
];

export function computeDurationCost(
  baseCost24h: number,
  duration: ShopDurationKey,
): number {
  const opt =
    SHOP_DURATION_OPTIONS.find((d) => d.key === duration) ??
    TITLE_DURATION_OPTIONS.find((d) => d.key === duration);
  if (!opt) return baseCost24h;
  return Math.round(baseCost24h * opt.multiplier);
}

export function validateCustomTitle(raw: string): {
  valid: boolean;
  value: string;
  error?: string;
} {
  const value = raw.trim();
  if (value.length === 0 || value.length > MAX_CUSTOM_TITLE_LENGTH) {
    return {
      valid: false,
      value,
      error: `Введите титул (1–${MAX_CUSTOM_TITLE_LENGTH} символов)`,
    };
  }
  return { valid: true, value };
}

export function validateShoutText(raw: string): {
  valid: boolean;
  value: string;
  error?: string;
} {
  const value = raw.trim();
  if (value.length === 0 || value.length > MAX_SHOUT_TEXT_LENGTH) {
    return {
      valid: false,
      value,
      error: `Введите текст крика (1–${MAX_SHOUT_TEXT_LENGTH} символов)`,
    };
  }
  return { valid: true, value };
}

export function validateCustomPrefix(raw: string): {
  valid: boolean;
  value: string;
  error?: string;
} {
  const value = raw.trim();
  if (value.length === 0 || value.length > MAX_CUSTOM_PREFIX_LENGTH) {
    return {
      valid: false,
      value,
      error: `Введите префикс (1–${MAX_CUSTOM_PREFIX_LENGTH} символов)`,
    };
  }
  return { valid: true, value };
}

export function validateEntranceBanner(raw: string): {
  valid: boolean;
  value: string;
  error?: string;
} {
  const value = raw.trim();
  if (value.length === 0 || value.length > MAX_ENTRANCE_BANNER_LENGTH) {
    return {
      valid: false,
      value,
      error: `Введите текст баннера (1–${MAX_ENTRANCE_BANNER_LENGTH} символов)`,
    };
  }
  return { valid: true, value };
}

export function validateForcedTitle(raw: string): {
  valid: boolean;
  value: string;
  error?: string;
} {
  const value = raw.trim();
  if (value.length === 0 || value.length > MAX_FORCED_TITLE_LENGTH) {
    return {
      valid: false,
      value,
      error: `Введите титул (1–${MAX_FORCED_TITLE_LENGTH} символов)`,
    };
  }
  return { valid: true, value };
}

export function isPurchaseActive(
  purchase: { expires_at: string },
  nowMs: number = Date.now(),
): boolean {
  const exp = Date.parse(purchase.expires_at);
  if (Number.isNaN(exp)) return false;
  return exp > nowMs;
}

export function getActivePurchaseByCategory<
  T extends { category: string; expires_at: string; created_at?: string },
>(
  purchases: T[],
  category: ShopCategory,
  nowMs: number = Date.now(),
): T | null {
  const active = purchases
    .filter((p) => p.category === category && isPurchaseActive(p, nowMs))
    .sort((a, b) => {
      const ta = Date.parse(a.created_at ?? a.expires_at) || 0;
      const tb = Date.parse(b.created_at ?? b.expires_at) || 0;
      return tb - ta;
    });
  return active[0] ?? null;
}

export function canCreateManualChallenge(
  hasActivePass: boolean,
  lastCreatedAtMs: number | null,
  nowMs: number = Date.now(),
): { allowed: boolean; remainingSec: number; reason?: string } {
  if (!hasActivePass) {
    return {
      allowed: false,
      remainingSec: 0,
      reason: 'Нужен активный 24ч пропуск ручных челленджей из магазина',
    };
  }

  if (lastCreatedAtMs !== null) {
    const elapsed = nowMs - lastCreatedAtMs;
    if (elapsed < MANUAL_CHALLENGE_COOLDOWN_MS) {
      const remainingSec = Math.ceil((MANUAL_CHALLENGE_COOLDOWN_MS - elapsed) / 1000);
      return {
        allowed: false,
        remainingSec,
        reason: `Перезарядка ручного челленджа: осталось ${Math.ceil(remainingSec / 60)} мин`,
      };
    }
  }

  return { allowed: true, remainingSec: 0 };
}

export function getPersonalItemClass(itemId?: string | null): string {
  if (!itemId) return '';
  return PERSONAL_SHOP_CATALOG.find((i) => i.id === itemId)?.previewClass ?? '';
}

export function getMessageFxPresentation(
  purchase: Pick<UserPurchase, 'item_id' | 'payload'> | null | undefined,
): { className: string; style?: CSSProperties } {
  if (!purchase) return { className: '' };
  if (purchase.item_id === 'msg_glow') {
    const rawColor =
      typeof purchase.payload?.color === 'string'
        ? purchase.payload.color.toLowerCase()
        : 'lime';
    const valid = NEON_COLOR_PRESETS.some((c) => c.id === rawColor)
      ? rawColor
      : 'lime';
    return {
      className: `shop-msg-glow shop-msg-glow-${valid}`,
    };
  }
  return { className: getPersonalItemClass(purchase.item_id) };
}

export interface TitleDisplayResult {
  text: string | null;
  className: string;
  style?: CSSProperties;
  isForced: boolean;
  isCustom: boolean;
}

export function getTitleDisplayStyle(
  purchases: UserPurchase[],
  fallbackActiveTitle: string | null | undefined,
  penalties: UserPenalty[] = [],
  disabledEffectIds: string[] = [],
  nowMs: number = Date.now(),
): TitleDisplayResult {
  const forcedPenalty = penalties.find(
    (p) => p.penalty_type === 'forced_title' && isPurchaseActive(p, nowMs),
  );
  if (forcedPenalty && typeof forcedPenalty.payload?.title === 'string') {
    return {
      text: forcedPenalty.payload.title,
      className: 'border-red-500/50 bg-red-500/10 text-red-400',
      isForced: true,
      isCustom: false,
    };
  }

  const enabledPurchases = filterEnabledPurchases(purchases, disabledEffectIds);
  const customTitlePurchase = getActivePurchaseByCategory(
    enabledPurchases,
    'custom_title',
    nowMs,
  );
  const titleStylePurchase = getActivePurchaseByCategory(
    enabledPurchases,
    'title_style',
    nowMs,
  );

  const customText =
    typeof customTitlePurchase?.payload?.title === 'string' &&
    customTitlePurchase.payload.title.trim().length > 0
      ? customTitlePurchase.payload.title.trim()
      : null;

  const text = customText ?? (fallbackActiveTitle || null);
  const isCustom = Boolean(customText);

  if (!titleStylePurchase) {
    return {
      text,
      className: '',
      isForced: false,
      isCustom,
    };
  }

  const chosenHex =
    typeof titleStylePurchase.payload?.color === 'string' &&
    /^#[0-9A-Fa-f]{6}$/.test(titleStylePurchase.payload.color)
      ? titleStylePurchase.payload.color
      : '#84CC16';

  if (titleStylePurchase.item_id === 'title_rgb') {
    return {
      text,
      className: 'shop-title-rgb',
      isForced: false,
      isCustom,
    };
  }

  if (titleStylePurchase.item_id === 'title_neon') {
    return {
      text,
      className: 'shop-title-neon',
      style: {
        color: chosenHex,
        borderColor: `${chosenHex}99`,
        textShadow: `0 0 8px ${chosenHex}, 0 0 16px ${chosenHex}88`,
        boxShadow: `0 0 12px ${chosenHex}44`,
      },
      isForced: false,
      isCustom,
    };
  }

  return {
    text,
    className: 'shop-title-color',
    style: {
      color: chosenHex,
      borderColor: `${chosenHex}88`,
    },
    isForced: false,
    isCustom,
  };
}

export function toggleDisabledEffectId(
  disabledIds: string[],
  purchaseId: string,
): string[] {
  if (disabledIds.includes(purchaseId)) {
    return disabledIds.filter((id) => id !== purchaseId);
  }
  return [...disabledIds, purchaseId];
}

export function filterEnabledPurchases<T extends { id: string }>(
  purchases: T[],
  disabledIds: string[] = [],
): T[] {
  if (!disabledIds || disabledIds.length === 0) return purchases;
  const disabledSet = new Set(disabledIds);
  return purchases.filter((p) => !disabledSet.has(p.id));
}

export function playShoutSfx(sound: string): void {
  if (typeof window === 'undefined') return;
  if (
    sound.startsWith('http://') ||
    sound.startsWith('https://') ||
    sound.startsWith('data:audio/')
  ) {
    try {
      const audio = new Audio(sound);
      audio.volume = 0.75;
      void audio.play().catch(() => {});
      return;
    } catch {
      return;
    }
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (sound === 'gong') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 1.4);
      gain.gain.setValueAtTime(0.35, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    } else if (sound === 'laser') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.5);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    } else if (sound === 'thunder') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.9);
      gain.gain.setValueAtTime(0.35, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    } else {
      // airhorn default
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(466, now + 0.15);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    }

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.55);

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1700);
  } catch {
    // Ignore autoplay restrictions
  }
}

export function playBombExplosionSfx(): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Low boom oscillator
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.55);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.62);

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 750);
  } catch {
    // Ignore autoplay restrictions
  }
}
