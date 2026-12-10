import { useEffect, useRef, useState } from 'react';
import { Bomb, Flame } from 'lucide-react';
import { playBombExplosionSfx } from '../../lib/shopCatalog';

export interface BombMessageCardProps {
  text: string;
  explodeAt: string;
  disableSound?: boolean;
}

export function BombMessageCard({
  text,
  explodeAt,
  disableSound = false,
}: BombMessageCardProps) {
  const targetMs = Date.parse(explodeAt) || 0;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const wasCountingRef = useRef(targetMs > Date.now());
  const playedRef = useRef(false);

  const remainingSec = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
  const exploded = remainingSec <= 0;
  const urgent = !exploded && remainingSec <= 3;

  useEffect(() => {
    if (exploded) {
      if (wasCountingRef.current && !playedRef.current && !disableSound) {
        playedRef.current = true;
        playBombExplosionSfx();
      }
      return;
    }

    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => clearInterval(timer);
  }, [exploded, disableSound]);

  return (
    <div
      className={`mt-1 border px-3 py-2 font-mono text-xs transition-colors ${
        exploded
          ? 'shop-bomb-boom-anim border-red-500/70 bg-red-500/15 text-red-200 shadow-[0_0_16px_rgba(239,68,68,0.22)]'
          : urgent
            ? 'animate-pulse border-red-500 bg-red-500/10 text-[#FB923C]'
            : 'border-[#FB923C] bg-[#FB923C]/10 text-[#FB923C]'
      }`}
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider">
          {exploded ? (
            <>
              <Flame className="h-3.5 w-3.5 text-red-400" />
              [ БАБАХ! БОМБА СДЕТОНИРОВАЛА ]
            </>
          ) : (
            <>
              <Bomb className="h-3.5 w-3.5 animate-pulse" />
              [ БОМБА-СООБЩЕНИЕ ]
            </>
          )}
        </span>
        {!exploded && (
          <span className="border border-[#FB923C] bg-[#141417] px-1.5 py-0.5 text-[11px] font-bold">
            00:{String(remainingSec).padStart(2, '0')}
          </span>
        )}
      </div>

      {exploded ? (
        <div className="font-sans text-sm text-[#F4F4F5] line-through opacity-75">
          {text}
        </div>
      ) : (
        <div className="font-sans text-sm text-[#F4F4F5]">{text}</div>
      )}
    </div>
  );
}
