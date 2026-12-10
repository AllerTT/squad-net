import { useEffect, useRef } from 'react';
import { Flame, Droplets, Wind, X } from 'lucide-react';
import { playShoutSfx, type ShoutEffectId } from '../../lib/shopCatalog';

export interface FullscreenShoutPayload {
  id: string;
  text: string;
  effect: ShoutEffectId;
  sound: string;
  senderHandle: string;
}

export interface FullscreenShoutOverlayProps {
  shout: FullscreenShoutPayload | null;
  streamerMode?: boolean;
  onClose: () => void;
}

const EFFECT_STYLES: Record<
  ShoutEffectId,
  {
    backdrop: string;
    card: string;
    textGlow: string;
    label: string;
  }
> = {
  fire: {
    backdrop:
      'bg-[radial-gradient(circle_at_center,rgba(239,68,68,0.35),rgba(251,146,60,0.22),rgba(20,20,23,0.85))]',
    card: 'border-[#FB923C] bg-[#18181B]/95 shadow-[0_0_60px_rgba(239,68,68,0.6)]',
    textGlow: 'text-[#FDE047] drop-shadow-[0_0_24px_rgba(239,68,68,0.9)]',
    label: 'ОГНЕННЫЙ КРИК',
  },
  water: {
    backdrop:
      'bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.35),rgba(34,211,238,0.2),rgba(15,23,42,0.86))]',
    card: 'border-[#38BDF8] bg-[#0F172A]/95 shadow-[0_0_60px_rgba(56,189,248,0.6)]',
    textGlow: 'text-[#BAE6FD] drop-shadow-[0_0_24px_rgba(34,211,238,0.9)]',
    label: 'ВОДЯНОЙ ШКВАЛ',
  },
  smoke: {
    backdrop:
      'bg-[radial-gradient(circle_at_center,rgba(161,161,170,0.35),rgba(82,82,91,0.25),rgba(20,20,23,0.88))]',
    card: 'border-[#A1A1AA] bg-[#18181B]/95 shadow-[0_0_60px_rgba(161,161,170,0.45)]',
    textGlow: 'text-[#F4F4F5] drop-shadow-[0_0_24px_rgba(244,244,245,0.6)]',
    label: 'ДЫМОВОЙ ЗАЛП',
  },
};

export function FullscreenShoutOverlay({
  shout,
  streamerMode = false,
  onClose,
}: FullscreenShoutOverlayProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!shout) return;
    playShoutSfx(shout.sound);
    const timer = setTimeout(() => {
      onCloseRef.current();
    }, 4500);
    return () => clearTimeout(timer);
  }, [shout]);

  if (!shout) return null;

  const style = EFFECT_STYLES[shout.effect] ?? EFFECT_STYLES.fire;
  const Icon =
    shout.effect === 'water' ? Droplets : shout.effect === 'smoke' ? Wind : Flame;

  return (
    <div
      role="status"
      aria-live="assertive"
      className={`pointer-events-none fixed inset-0 z-[70] flex items-center justify-center p-6 ${style.backdrop}`}
    >
      <div
        className={`shop-shout-pop relative flex max-w-2xl flex-col items-center border-2 px-10 py-8 text-center ${style.card}`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть крик"
          className="pointer-events-auto absolute right-3 top-3 border border-[#2E2E34] bg-[#141417] p-1 text-[#A1A1AA] hover:text-[#F4F4F5]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-3 flex items-center gap-2 font-mono text-xs font-bold tracking-widest text-[#A1A1AA]">
          <Icon className="h-4 w-4" />
          <span>
            {style.label} // {streamerMode ? '@***' : `@${shout.senderHandle.toUpperCase()}`}
          </span>
        </div>

        <div className={`font-mono text-4xl font-black uppercase tracking-wider sm:text-5xl ${style.textGlow}`}>
          {shout.text}
        </div>
      </div>
    </div>
  );
}
