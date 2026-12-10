import { useState, type FormEvent } from 'react';
import { Check, Hash, X } from 'lucide-react';
import { chatService } from '../../services/chatService';
import type { Profile, RoomWithMeta } from '../../types/domain';

export interface CreateRoomModalProps {
  isOpen: boolean;
  friends: Profile[];
  onClose: () => void;
  onCreated: (room: RoomWithMeta) => void;
  onJoined?: (room: RoomWithMeta) => void;
}

export function CreateRoomModal({
  isOpen,
  friends,
  onClose,
  onCreated,
  onJoined,
}: CreateRoomModalProps) {
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) {
    return null;
  }

  const toggleFriend = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'join') {
        const room = await chatService.joinRoomByCode(joinCode);
        setJoinCode('');
        (onJoined ?? onCreated)(room);
        onClose();
        return;
      }
      const room = await chatService.createGroupRoom(name, topic, selectedIds);
      setName('');
      setTopic('');
      setSelectedIds([]);
      onCreated(room);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : mode === 'join'
            ? 'Не удалось войти в комнату по коду'
            : 'Не удалось создать комнату',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md border border-[#2E2E34] bg-[#1E1E22] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#2E2E34] bg-[#18181B] px-4 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setError(null);
              }}
              className={`font-mono text-xs font-semibold tracking-wider ${
                mode === 'create' ? 'text-[#84CC16]' : 'text-[#71717A] hover:text-[#F4F4F5]'
              }`}
            >
              [ СОЗДАТЬ КОМНАТУ ]
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('join');
                setError(null);
              }}
              className={`font-mono text-xs font-semibold tracking-wider ${
                mode === 'join' ? 'text-[#84CC16]' : 'text-[#71717A] hover:text-[#F4F4F5]'
              }`}
            >
              [ ВОЙТИ ПО КОДУ ]
            </button>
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
          {mode === 'join' ? (
            <div>
              <label className="mb-1 block font-mono text-xs text-[#A1A1AA]">
                КОД ПРИГЛАШЕНИЯ КОМНАТЫ
              </label>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Например: A1B2C3D4 или полный UUID"
                required
                className="w-full border border-[#2E2E34] bg-[#242429] px-3 py-2 font-mono text-sm text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
              />
            </div>
          ) : (
            <>
              <div>
                <label className="mb-1 block font-mono text-xs text-[#A1A1AA]">
                  НАЗВАНИЕ КОМНАТЫ
                </label>
                <div className="flex items-center border border-[#2E2E34] bg-[#242429] focus-within:border-[#84CC16]">
                  <Hash className="ml-2.5 h-4 w-4 text-[#71717A]" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="отряд-лобби"
                    required
                    className="w-full bg-transparent px-2.5 py-2 font-mono text-sm text-[#F4F4F5] placeholder-[#71717A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-mono text-xs text-[#A1A1AA]">
                  ТЕМА (НЕОБЯЗАТЕЛЬНО)
                </label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Вечерний рейтинг или кооп"
                  className="w-full border border-[#2E2E34] bg-[#242429] px-3 py-2 text-sm text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1.5 font-mono text-xs text-[#A1A1AA]">
                  ПРИГЛАСИТЬ ДРУЗЕЙ ({selectedIds.length})
                </div>
                <div className="max-h-40 space-y-1.5 overflow-y-auto border border-[#2E2E34] bg-[#18181B] p-2">
                  {friends.length === 0 ? (
                    <p className="py-3 text-center font-mono text-xs text-[#71717A]">
                      Список друзей пуст
                    </p>
                  ) : (
                    friends.map((friend) => {
                      const selected = selectedIds.includes(friend.id);
                      return (
                        <button
                          key={friend.id}
                          type="button"
                          onClick={() => toggleFriend(friend.id)}
                          className={`flex w-full items-center justify-between border px-2.5 py-1.5 text-left transition-colors ${
                            selected
                              ? 'border-[#84CC16] bg-[#242429]'
                              : 'border-[#2E2E34] bg-[#1E1E22] hover:border-[#71717A]'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="block truncate text-xs font-medium text-[#F4F4F5]">
                              {friend.display_name}
                            </span>
                            <span className="font-mono text-[11px] text-[#84CC16]">
                              @{friend.handle}
                            </span>
                          </div>
                          <span
                            className={`flex h-4 w-4 items-center justify-center border ${
                              selected
                                ? 'border-[#84CC16] bg-[#84CC16] text-[#141417]'
                                : 'border-[#2E2E34] bg-[#141417]'
                            }`}
                          >
                            {selected && <Check className="h-3 w-3" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="border border-[#2E2E34] bg-[#18181B] px-4 py-2 font-mono text-xs text-[#A1A1AA] hover:text-[#F4F4F5]"
            >
              ОТМЕНА
            </button>
            <button
              type="submit"
              disabled={loading || (mode === 'join' ? !joinCode.trim() : !name.trim())}
              className="bg-[#84CC16] px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-[#141417] hover:bg-[#a3e635] disabled:opacity-50"
            >
              {loading
                ? mode === 'join'
                  ? 'ВХОД...'
                  : 'СОЗДАНИЕ...'
                : mode === 'join'
                  ? 'ВОЙТИ'
                  : 'СОЗДАТЬ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
