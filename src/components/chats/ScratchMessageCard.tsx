import { useState } from 'react';
import { Sparkles } from 'lucide-react';

export interface ScratchMessageCardProps {
  text: string;
}

export function ScratchMessageCard({ text }: ScratchMessageCardProps) {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="mt-1">
      {revealed ? (
        <div className="border border-[#84CC16]/50 bg-[#84CC16]/10 px-3 py-2 text-sm text-[#F4F4F5]">
          <div className="mb-0.5 font-mono text-[10px] font-bold uppercase text-[#84CC16]">
            [ СКРЕТЧ СТЁРТ ]
          </div>
          <div>{text}</div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setRevealed(true)}
          className="flex w-full items-center justify-between border border-dashed border-[#A1A1AA] bg-[#242429] px-3 py-2.5 text-left font-mono text-xs text-[#F4F4F5] transition-colors hover:border-[#84CC16] hover:bg-[#2E2E34]"
        >
          <span className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[#FB923C]" />
            <span>СКРЫТОЕ СООБЩЕНИЕ // КЛИКНИ, ЧТОБЫ СТЕРЕТЬ</span>
          </span>
          <span className="bg-[#3F3F46] px-2 py-0.5 text-[10px] text-[#A1A1AA]">
            ████████
          </span>
        </button>
      )}
    </div>
  );
}
