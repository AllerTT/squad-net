import { canAffordPts } from './pts';

export type ChatAttackId = 'screen_shake' | 'glitch' | 'blur_last' | 'sfx_horn';

export interface ChatAttackDef {
  id: ChatAttackId;
  name: string;
  description: string;
  costPts: number;
  durationMs: number;
}

export const ATTACK_CATALOG: ChatAttackDef[] = [
  {
    id: 'screen_shake',
    name: 'Тряска экрана',
    description: 'Вызывает тактическую тряску окна чата у всех участников комнаты',
    costPts: 50,
    durationMs: 1200,
  },
  {
    id: 'glitch',
    name: 'Глитч-эффект',
    description: 'Накладывает кратковременный сбой сигнала на ленту сообщений',
    costPts: 40,
    durationMs: 1500,
  },
  {
    id: 'blur_last',
    name: 'Блюр последнего',
    description: 'Размывает последнее сообщение в чате на несколько секунд',
    costPts: 60,
    durationMs: 4000,
  },
  {
    id: 'sfx_horn',
    name: 'Звуковой горн',
    description: 'Воспроизводит громкий тактический сигнал тревоги',
    costPts: 30,
    durationMs: 1200,
  },
];

export function getAttackById(id: ChatAttackId): ChatAttackDef | undefined {
  return ATTACK_CATALOG.find((attack) => attack.id === id);
}

export function canTriggerAttack(
  balance: number,
  attack: ChatAttackDef,
): { allowed: boolean; reason?: string } {
  if (!canAffordPts(balance, attack.costPts)) {
    return {
      allowed: false,
      reason: 'Недостаточно PTS',
    };
  }
  return { allowed: true };
}

/**
 * Plays a short tactical air-horn synth sound via Web Audio API.
 * Safe no-op in headless / test environments without AudioContext.
 */
export function playHornSfx(): void {
  if (typeof window === 'undefined') {
    return;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return;
  }

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs = [220, 277.18, 329.63];

    for (const freq of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 0.45);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.52);
    }

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 650);
  } catch {
    // Ignore audio playback errors if blocked by autoplay policy
  }
}
