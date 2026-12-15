import { useEffect, useState, type FormEvent } from 'react';
import { Swords, X } from 'lucide-react';
import type { Profile, RoomWithMeta } from '../../types/domain';

export interface CreateBetModalProps {
  isOpen: boolean;
  onClose: () => void;
  profiles: Profile[];
  rooms?: RoomWithMeta[];
  friends?: Profile[];
  defaultRoomId?: string | null;
  currentUserId: string;
  userBalancePts: number;
  onSubmit: (input: {
    opponentId: string | null;
    condition: string;
    amount: number;
    targetRoomId: string | null;
    targetFriendId: string | null;
  }) => Promise<void>;
}

const PRESET_AMOUNTS = [20, 50, 100, 250];

export function CreateBetModal({
  isOpen,
  onClose,
  profiles,
  rooms = [],
  friends = [],
  defaultRoomId = null,
  currentUserId,
  userBalancePts,
  onSubmit,
}: CreateBetModalProps) {
  const groupRooms = rooms.filter((r) => r.type === 'group');
  const hasDefaultGroupRoom = Boolean(
    defaultRoomId && groupRooms.some((r) => r.id === defaultRoomId),
  );

  const [opponentId, setOpponentId] = useState<string>('');
  const [targetValue, setTargetValue] = useState<string>(() =>
    hasDefaultGroupRoom ? `room:${defaultRoomId}` : '',
  );
  const [condition, setCondition] = useState('');
  const [amount, setAmount] = useState<number>(50);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTargetValue(hasDefaultGroupRoom ? `room:${defaultRoomId}` : '');
    }
  }, [isOpen, defaultRoomId, hasDefaultGroupRoom]);

  if (!isOpen) {
    return null;
  }

  const opponents = profiles.filter((p) => p.id !== currentUserId);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!condition.trim()) {
      setError('Введите условие мини-пари');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Ставка должна быть больше 0 PTS');
      return;
    }
    if (amount > userBalancePts) {
      setError(`Недостаточно PTS (баланс: ${userBalancePts} PTS)`);
      return;
    }

    setSubmitting(true);
    try {
      const targetRoomId = targetValue.startsWith('room:')
        ? targetValue.slice(5)
        : null;
      const targetFriendId = targetValue.startsWith('dm:')
        ? targetValue.slice(3)
        : null;

      await onSubmit({
        opponentId: opponentId || null,
        condition: condition.trim(),
        amount: Math.floor(amount),
        targetRoomId,
        targetFriendId,
      });
      setCondition('');
      setOpponentId('');
      setAmount(50);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не удалось создать мини-пари',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="animate-modal-enter w-full max-w-md border border-[#2E2E34] bg-[#18181B] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#2E2E34] bg-[#1E1E22] px-4 py-3">
          <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-[#FB923C]">
            <Swords className="h-4 w-4" />
            <span>[ СОЗДАТЬ МИНИ-ПАРИ ]</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="text-[#A1A1AA] transition-colors hover:text-[#F4F4F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-4">
          <div>
            <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
              УСЛОВИЕ ПАРИ
            </label>
            <input
              type="text"
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
              placeholder="Например: @Alex упадёт первым в Dota 2"
              className="w-full border border-[#2E2E34] bg-[#141417] px-3 py-2 text-sm text-[#F4F4F5] placeholder-[#71717A] focus:border-[#FB923C] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
              ОППОНЕНТ
            </label>
            <select
              value={opponentId}
              onChange={(e) => setOpponentId(e.target.value)}
              className="w-full border border-[#2E2E34] bg-[#141417] px-3 py-2 text-sm text-[#F4F4F5] focus:border-[#FB923C] focus:outline-none"
            >
              <option value="">Открытое пари (любой из отряда)</option>
              {opponents.map((opp) => (
                <option key={opp.id} value={opp.id}>
                  {opp.display_name} (@{opp.handle})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
              КУДА ОТПРАВИТЬ ПАРИ
            </label>
            <select
              aria-label="Куда отправить пари"
              value={targetValue}
              onChange={(e) => setTargetValue(e.target.value)}
              className="w-full border border-[#2E2E34] bg-[#141417] px-3 py-2 text-sm text-[#F4F4F5] focus:border-[#FB923C] focus:outline-none"
            >
              <option value="">Без отправки в чат (только в ленте)</option>
              {groupRooms.length > 0 && (
                <optgroup label="КОМНАТЫ">
                  {groupRooms.map((room) => (
                    <option key={room.id} value={`room:${room.id}`}>
                      #{room.name || 'комната'}
                    </option>
                  ))}
                </optgroup>
              )}
              {friends.length > 0 && (
                <optgroup label="ЛИЧНЫЕ ЧАТЫ">
                  {friends.map((friend) => (
                    <option key={friend.id} value={`dm:${friend.id}`}>
                      @{friend.handle} ({friend.display_name})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] uppercase tracking-wider">
              <span className="text-[#A1A1AA]">СТАВКА (PTS)</span>
              <span className="text-[#84CC16]">
                БАЛАНС: {userBalancePts} PTS
              </span>
            </div>
            <div className="mb-2 flex gap-2">
              {PRESET_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(preset)}
                  className={`flex-1 border py-1 font-mono text-xs font-bold transition-colors ${
                    amount === preset
                      ? 'border-[#FB923C] bg-[#FB923C]/15 text-[#FB923C]'
                      : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:border-[#FB923C]/50'
                  }`}
                >
                  {preset} PTS
                </button>
              ))}
            </div>
            <input
              type="number"
              min={1}
              max={Math.max(1, userBalancePts)}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full border border-[#2E2E34] bg-[#141417] px-3 py-2 font-mono text-sm text-[#F4F4F5] focus:border-[#FB923C] focus:outline-none"
            />
          </div>

          {error && (
            <div className="border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="border border-[#2E2E34] bg-[#242429] px-3 py-2 font-mono text-xs font-bold text-[#A1A1AA] hover:text-[#F4F4F5]"
            >
              [ ОТМЕНА ]
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="border border-[#FB923C] bg-[#FB923C] px-4 py-2 font-mono text-xs font-bold text-[#141417] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? '[ СОЗДАНИЕ... ]' : '[ ЗАКЛЮЧИТЬ ПАРИ ]'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
