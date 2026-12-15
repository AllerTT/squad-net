import { useEffect, useRef, useState } from 'react';
import { Terminal } from 'lucide-react';

export interface BootScreenProps {
  onComplete: () => void;
  durationMs?: number;
}

const BOOT_LOGS = [
  '[OK] ИНИЦИАЛИЗАЦИЯ КРИПТО-ЯДРА SQUAD_NET v1.4',
  '[OK] ПОДКЛЮЧЕНИЕ К КАНАЛАМ СВЯЗИ И ГОЛОСА',
  '[OK] ЗАГРУЗКА СИНТЕЗАТОРА АУДИО И ЭФФЕКТОВ',
  '[OK] СИНХРОНИЗАЦИЯ ПРОФИЛЯ ОТРЯДА',
];

export function BootScreen({ onComplete, durationMs = 1400 }: BootScreenProps) {
  const [progress, setProgress] = useState(12);
  const [visibleLogs, setVisibleLogs] = useState(1);
  const [fadingOut, setFadingOut] = useState(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const completedRef = useRef(false);

  useEffect(() => {
    const stepMs = Math.max(120, Math.floor(durationMs / 5));
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const finish = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current();
    };

    timers.push(
      setTimeout(() => {
        setProgress(38);
        setVisibleLogs(2);
      }, stepMs),
    );
    timers.push(
      setTimeout(() => {
        setProgress(72);
        setVisibleLogs(3);
      }, stepMs * 2),
    );
    timers.push(
      setTimeout(() => {
        setProgress(100);
        setVisibleLogs(4);
      }, stepMs * 3),
    );
    timers.push(
      setTimeout(() => {
        setFadingOut(true);
      }, Math.max(durationMs - 220, stepMs * 3 + 80)),
    );
    timers.push(setTimeout(finish, durationMs));

    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, [durationMs]);

  const handleSkip = () => {
    setFadingOut(true);
    if (!completedRef.current) {
      completedRef.current = true;
      onCompleteRef.current();
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#141417] p-6 font-mono transition-opacity duration-300 ${
        fadingOut ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <div className="w-full max-w-lg border border-[#2E2E34] bg-[#18181B] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-[#2E2E34] pb-3">
          <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#84CC16]">
            <Terminal className="h-4 w-4" />
            <span>SQUAD_NET // ИНИЦИАЛИЗАЦИЯ ЯДРА...</span>
          </div>
          <button
            type="button"
            data-no-click-sound="true"
            onClick={handleSkip}
            className="border border-[#2E2E34] bg-[#242429] px-2.5 py-1 text-[10px] font-bold text-[#A1A1AA] transition-colors hover:border-[#84CC16] hover:text-[#84CC16]"
          >
            [ ПРОПУСТИТЬ ]
          </button>
        </div>

        <div className="mb-4 space-y-1.5 text-[11px] text-[#A1A1AA]">
          {BOOT_LOGS.slice(0, visibleLogs).map((line) => (
            <div key={line} className="animate-tab-enter flex items-center gap-2">
              <span className="text-[#84CC16]">&gt;</span>
              <span>{line}</span>
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] text-[#71717A]">
            <span>СТАТУС ЗАГРУЗКИ</span>
            <span className="text-[#84CC16]">{progress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden border border-[#2E2E34] bg-[#141417]">
            <div
              className="h-full bg-[#84CC16] transition-all duration-300 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
