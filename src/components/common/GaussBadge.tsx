import { Crown } from 'lucide-react';

interface GaussBadgeProps {
  subtitle?: string;
  size?: 'sm' | 'md';
}

export function GaussBadge({ subtitle, size = 'sm' }: GaussBadgeProps) {
  const isMd = size === 'md';

  return (
    <span
      className={`inline-flex items-center gap-1.5 border border-[#FACC15]/60 bg-[#FACC15]/15 font-mono uppercase tracking-wider text-[#FACC15] shadow-[0_0_14px_rgba(250,204,21,0.32)] ${
        isMd ? 'px-2.5 py-1 text-xs' : 'px-1.5 py-0.5 text-[10px]'
      }`}
    >
      <Crown
        className={`shrink-0 text-[#FDE047] drop-shadow-[0_0_6px_rgba(250,204,21,0.9)] ${
          isMd ? 'h-4 w-4' : 'h-3 w-3'
        }`}
      />
      <span className="font-black text-[#FEF08A] drop-shadow-[0_0_8px_rgba(250,204,21,0.85)]">
        Гаусс
      </span>
      {subtitle && (
        <span className="border-l border-[#FACC15]/40 pl-1.5 font-bold text-[#FACC15]/90">
          {subtitle}
        </span>
      )}
    </span>
  );
}
