import type { RoomWithMeta } from '../types/domain';

export interface GaussPollPayload {
  kind: 'gauss_poll';
  question: string;
  options: string[];
  effect?: 'neon' | 'fire' | 'rainbow' | 'glitch';
}

export interface GaussAutoEventPayload {
  kind: 'ai_event';
  title: string;
  description: string;
  effect: 'neon' | 'fire' | 'rainbow' | 'glitch';
}

export type GaussAutoPayload = GaussPollPayload | GaussAutoEventPayload;

export const GAUSS_MIN_ONLINE_MEMBERS = 2;
export const GAUSS_MIN_INTERVAL_MS = 5 * 60 * 1000;
export const GAUSS_MAX_INTERVAL_MS = 10 * 60 * 1000;

const GAUSS_POLL_BANK: GaussPollPayload[] = [
  {
    kind: 'gauss_poll',
    question: '[gold]БЫСТРЫЙ ОПРОС ОТ ГАУССА:[/gold] Кто сегодня главный [fire]тащер[/fire], а кто [s]фидер[/s] тактик?',
    options: ['Я тащу катку', 'Я чисто на чилле', 'Виноват пинг'],
    effect: 'neon',
  },
  {
    kind: 'gauss_poll',
    question: '[rainbow]НОЧНОЙ РЕЙД:[/rainbow] Сколько ещё каток до сна?',
    options: ['Одна и спать (ложь)', 'До победной!', 'Уже сплю в войсе'],
    effect: 'rainbow',
  },
  {
    kind: 'gauss_poll',
    question: '[cyan]ВОПРОС ДНЯ:[/cyan] Берём серьёзный [b]пот[/b] или полный [fire]хаос-фан[/fire]?',
    options: ['Потный трайхард', 'Чистый угар', 'Случайная игра'],
    effect: 'glitch',
  },
  {
    kind: 'gauss_poll',
    question: '[gold]ПЕРЕРЫВ:[/gold] Кто пошёл за чаем / бутерами — признавайтесь!',
    options: ['Я на кухне', 'Готов играть', 'Жду остальных'],
    effect: 'neon',
  },
];

const GAUSS_EVENT_BANK: GaussAutoEventPayload[] = [
  {
    kind: 'ai_event',
    title: '[rainbow]РАДУЖНЫЙ ДРОП ВНИМАНИЯ[/rainbow]',
    description:
      'Гаусс засёк [lime]повышенную активность[/lime]! Следующий, кто [s]промолчит[/s] пошутит в войсе, получает статус [gold]Почётного Мемолога[/gold] до конца вечера.',
    effect: 'rainbow',
  },
  {
    kind: 'ai_event',
    title: '[fire]ТРЕВОГА: КРИТИЧЕСКИЙ ТИЛЬТ НЕ ОБНАРУЖЕН[/fire]',
    description:
      'По данным сканера Гаусса, отряд держится на [cyan]100% морали[/cyan]. Самое время [b]подрубить демонстрацию экрана[/b] и показать мастер-класс!',
    effect: 'fire',
  },
  {
    kind: 'ai_event',
    title: '[glitch]СБОЙ МАТРИЦЫ SQUAD_NET[/glitch]',
    description:
      'Внимание! [purple]Гаусс[/purple] напоминает: если игра не запускается — [s]удалите System32[/s] проверьте, кто забыл нажать [lime]Готов[/lime] в лобби.',
    effect: 'glitch',
  },
  {
    kind: 'ai_event',
    title: '[gold]СЕКРЕТНЫЙ ПРОТОКОЛ ГАУССА[/gold]',
    description:
      'Мини-челлендж на [b]следующие 10 минут[/b]: говорите в войсе только [cyan]тактическими терминами[/cyan], иначе тиммейты могут закидать вас стикерами!',
    effect: 'neon',
  },
];

export function countOnlineRoomMembers(room: RoomWithMeta): number {
  return room.members.filter((m) => {
    const status = m.profile?.status ?? 'offline';
    return status !== 'offline' && status !== 'invisible';
  }).length;
}

export function canTriggerGaussAuto(
  room: RoomWithMeta,
  nowMs: number = Date.now(),
  minIntervalMs: number = GAUSS_MIN_INTERVAL_MS,
): boolean {
  if (room.type !== 'group' || !room.gauss_auto_enabled) {
    return false;
  }
  if (countOnlineRoomMembers(room) < GAUSS_MIN_ONLINE_MEMBERS) {
    return false;
  }
  if (room.gauss_last_auto_at) {
    const lastMs = Date.parse(room.gauss_last_auto_at);
    if (Number.isFinite(lastMs) && nowMs - lastMs < minIntervalMs) {
      return false;
    }
  }
  return true;
}

export function pickRandomGaussIntervalMs(): number {
  return (
    GAUSS_MIN_INTERVAL_MS +
    Math.floor(Math.random() * (GAUSS_MAX_INTERVAL_MS - GAUSS_MIN_INTERVAL_MS))
  );
}

export function pickGaussAutoPayload(seed?: number): GaussAutoPayload {
  const all: GaussAutoPayload[] = [...GAUSS_POLL_BANK, ...GAUSS_EVENT_BANK];
  const idx =
    typeof seed === 'number'
      ? Math.abs(Math.floor(seed)) % all.length
      : Math.floor(Math.random() * all.length);
  return all[idx];
}
