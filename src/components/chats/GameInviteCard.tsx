import { Gamepad2 } from 'lucide-react';
import type { GameInviteChoice, GameInviteMetadata } from '../../types/domain';

export interface GameInviteCardProps {
  metadata: GameInviteMetadata;
  currentUserId: string;
  onRespond: (choice: GameInviteChoice) => void;
  disabled?: boolean;
}

const CHOICE_BUTTONS: Array<{
  choice: GameInviteChoice;
  label: string;
  activeClass: string;
}> = [
  {
    choice: 'join',
    label: '[ ЗАЛЕТАЮ ]',
    activeClass: 'bg-[#84CC16] text-[#141417] border-[#84CC16]',
  },
  {
    choice: 'later',
    label: '[ ПОЗЖЕ ]',
    activeClass: 'bg-[#FB923C] text-[#141417] border-[#FB923C]',
  },
  {
    choice: 'pass',
    label: '[ ПАС ]',
    activeClass: 'bg-[#2E2E34] text-[#F4F4F5] border-[#71717A]',
  },
];

export function GameInviteCard({
  metadata,
  currentUserId,
  onRespond,
  disabled = false,
}: GameInviteCardProps) {
  const responses = metadata.responses ?? {};
  const myChoice = responses[currentUserId];

  const joinCount = Object.values(responses).filter((c) => c === 'join').length;
  const laterCount = Object.values(responses).filter((c) => c === 'later').length;
  const passCount = Object.values(responses).filter((c) => c === 'pass').length;
  const maxPlayers = metadata.max_players ?? 5;

  return (
    <div className="mt-1.5 max-w-lg border border-[#2E2E34] bg-[#242429] p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#2E2E34] bg-[#18181B] text-[#FB923C]">
            <Gamepad2 className="h-5 w-5" />
          </div>
          <div>
            <div className="font-mono text-xs font-bold uppercase tracking-wider text-[#F4F4F5]">
              {metadata.game_title} ({joinCount}/{maxPlayers})
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[#A1A1AA]">
              {metadata.mode ? `${metadata.mode} • ` : ''}
              Залетают: {joinCount} • Позже: {laterCount} • Пас: {passCount}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {CHOICE_BUTTONS.map((btn) => {
          const isActive = myChoice === btn.choice;
          return (
            <button
              key={btn.choice}
              type="button"
              disabled={disabled}
              onClick={() => onRespond(btn.choice)}
              className={`border px-2.5 py-1 font-mono text-[11px] font-bold tracking-wider transition-colors disabled:opacity-50 ${
                isActive
                  ? btn.activeClass
                  : 'border-[#2E2E34] bg-[#18181B] text-[#A1A1AA] hover:border-[#84CC16] hover:text-[#F4F4F5]'
              }`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
