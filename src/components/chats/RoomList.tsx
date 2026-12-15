import { useMemo, useState, type FormEvent } from 'react';
import { Hash, KeyRound, Plus, Search, UserPlus } from 'lucide-react';
import type { Profile, RoomWithMeta, UserStatus } from '../../types/domain';

export interface RoomListProps {
  currentUserId: string;
  friends: Profile[];
  rooms: RoomWithMeta[];
  activeRoomId: string | null;
  pendingRequestsCount?: number;
  streamerMode?: boolean;
  onSelectRoom: (roomId: string) => void;
  onSelectFriendDm: (friendId: string) => void;
  onOpenCreateRoom: () => void;
  onJoinRoomByCode?: (code: string) => Promise<void>;
  onOpenAddFriend?: () => void;
  onOpenUserProfile?: (profile: Profile) => void;
}

const STATUS_DOT_COLOR: Record<UserStatus, string> = {
  online: 'bg-[#84CC16]',
  playing: 'bg-[#84CC16]',
  away: 'bg-[#FB923C]',
  dnd: 'bg-red-500',
  invisible: 'bg-[#71717A]',
  offline: 'bg-[#71717A]',
};

const STATUS_LABEL_RU: Record<UserStatus, string> = {
  online: 'В сети',
  playing: 'В игре',
  away: 'Пропал / Уснул',
  dnd: 'Не беспокоить',
  invisible: 'Невидимка',
  offline: 'Не в сети',
};

function formatUnread(count: number): string {
  return count > 9 ? '9+' : String(count);
}

export function RoomList({
  currentUserId,
  friends,
  rooms,
  activeRoomId,
  pendingRequestsCount = 0,
  streamerMode = false,
  onSelectRoom,
  onSelectFriendDm,
  onOpenCreateRoom,
  onJoinRoomByCode,
  onOpenAddFriend,
  onOpenUserProfile,
}: RoomListProps) {
  const [friendSearch, setFriendSearch] = useState('');
  const [isJoinCodeOpen, setIsJoinCodeOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onJoinRoomByCode || !joinCode.trim() || joining) return;
    setJoining(true);
    try {
      await onJoinRoomByCode(joinCode.trim());
      setJoinCode('');
      setIsJoinCodeOpen(false);
    } finally {
      setJoining(false);
    }
  };

  const dmRooms = useMemo(() => rooms.filter((r) => r.type === 'dm'), [rooms]);
  const groupRooms = useMemo(() => rooms.filter((r) => r.type === 'group'), [rooms]);

  const totalDmUnread = useMemo(
    () => dmRooms.reduce((acc, r) => acc + r.unread_count, 0),
    [dmRooms],
  );

  const filteredFriends = useMemo(() => {
    const q = friendSearch.trim().toLowerCase().replace(/^@+/, '');
    if (!q) return friends;
    return friends.filter(
      (f) =>
        f.handle.toLowerCase().includes(q) ||
        f.display_name.toLowerCase().includes(q),
    );
  }, [friends, friendSearch]);

  return (
    <aside className="flex h-full w-56 md:w-72 lg:w-[340px] shrink-0 flex-col border-r border-[#2E2E34] bg-[#18181B] min-w-0">
      {/* ЛИЧНЫЕ ЧАТЫ */}
      <div className="flex flex-col border-b border-[#2E2E34] p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-mono text-xs font-semibold tracking-wider text-[#A1A1AA]">
            ЛИЧНЫЕ ЧАТЫ
          </span>
          <div className="flex items-center gap-1.5">
            {totalDmUnread > 0 && (
              <span className="bg-[#FB923C] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#141417]">
                {formatUnread(totalDmUnread)}
              </span>
            )}
            {onOpenAddFriend && (
              <button
                type="button"
                onClick={onOpenAddFriend}
                title="Добавить друга"
                className="relative border border-[#2E2E34] bg-[#242429] p-1 text-[#A1A1AA] transition-colors hover:border-[#84CC16] hover:text-[#84CC16]"
              >
                <UserPlus className="h-3 w-3" />
                {pendingRequestsCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-3.5 min-w-[14px] items-center justify-center bg-[#FB923C] px-0.5 font-mono text-[9px] font-bold text-[#141417]">
                    {pendingRequestsCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        <div className="mb-2 flex items-center border border-[#2E2E34] bg-[#141417] px-2 focus-within:border-[#84CC16]">
          <Search className="h-3.5 w-3.5 text-[#71717A]" />
          <input
            type="text"
            value={friendSearch}
            onChange={(e) => setFriendSearch(e.target.value)}
            placeholder="Поиск друзей..."
            className="w-full bg-transparent px-2 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:outline-none"
          />
        </div>

        <div className="max-h-56 space-y-1 overflow-y-auto pr-0.5">
          {filteredFriends.length === 0 ? (
            <p className="py-3 text-center font-mono text-[11px] text-[#71717A]">
              Нет друзей
            </p>
          ) : (
            filteredFriends.map((friend) => {
              const dmRoom = dmRooms.find(
                (r) =>
                  r.members.some((m) => m.user_id === friend.id) &&
                  r.members.some((m) => m.user_id === currentUserId),
              );
              const isActive = Boolean(dmRoom && dmRoom.id === activeRoomId);
              const unread = dmRoom?.unread_count ?? 0;

              return (
                <div
                  key={friend.id}
                  className={`flex w-full items-center gap-2.5 px-2 py-1.5 transition-colors ${
                    isActive
                      ? 'border-l-2 border-[#FB923C] bg-[#242429]'
                      : 'border-l-2 border-transparent hover:bg-[#1E1E22]'
                  }`}
                >
                  <button
                    type="button"
                    disabled={!onOpenUserProfile}
                    onClick={() => onOpenUserProfile?.(friend)}
                    title={onOpenUserProfile ? `Профиль @${friend.handle}` : undefined}
                    className="relative flex h-8 w-8 shrink-0 items-center justify-center border border-[#2E2E34] bg-[#242429] font-mono text-xs font-bold text-[#F4F4F5] enabled:cursor-pointer enabled:hover:border-[#84CC16]"
                  >
                    {friend.avatar_url ? (
                      <img
                        src={friend.avatar_url}
                        alt={friend.handle}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      friend.handle.slice(0, 2).toUpperCase()
                    )}
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 border border-[#18181B] ${
                        STATUS_DOT_COLOR[friend.status]
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectFriendDm(friend.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-xs font-semibold text-[#F4F4F5]">
                        {streamerMode ? '***' : (friend.display_name || `@${friend.handle}`)}
                      </div>
                      <div className="truncate text-[11px] text-[#71717A]">
                        {streamerMode ? '***' : friend.custom_status || STATUS_LABEL_RU[friend.status]}
                      </div>
                    </div>
                    {unread > 0 && (
                      <span className="bg-[#FB923C] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#141417]">
                        {formatUnread(unread)}
                      </span>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* КОМНАТЫ */}
      <div className="flex min-h-0 flex-1 flex-col p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-mono text-xs font-semibold tracking-wider text-[#A1A1AA]">
            КОМНАТЫ
          </span>
          <button
            type="button"
            onClick={onOpenCreateRoom}
            aria-label="Создать комнату"
            className="border border-[#2E2E34] bg-[#242429] px-1.5 py-0.5 font-mono text-xs font-bold text-[#F4F4F5] transition-colors hover:border-[#84CC16] hover:text-[#84CC16]"
          >
            [+]
          </button>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto pr-0.5">
          {groupRooms.length === 0 ? (
            <p className="py-3 text-center font-mono text-[11px] text-[#71717A]">
              Нет активных комнат
            </p>
          ) : (
            groupRooms.map((room) => {
              const isActive = room.id === activeRoomId;
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => onSelectRoom(room.id)}
                  className={`flex w-full items-center justify-between px-2.5 py-2 text-left transition-colors ${
                    isActive
                      ? 'border-l-2 border-[#FB923C] bg-[#242429] text-[#F4F4F5]'
                      : 'border-l-2 border-transparent text-[#A1A1AA] hover:bg-[#1E1E22] hover:text-[#F4F4F5]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5 font-mono text-xs">
                    <Hash className="h-3.5 w-3.5 shrink-0 text-[#71717A]" />
                    <span className="truncate">{room.name || 'без-названия'}</span>
                  </span>
                  {room.unread_count > 0 && (
                    <span className="ml-2 bg-[#FB923C] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#141417]">
                      {formatUnread(room.unread_count)}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="mt-3 space-y-1.5">
          {onJoinRoomByCode && isJoinCodeOpen && (
            <form onSubmit={handleJoinSubmit} className="flex items-center gap-1">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Код комнаты..."
                className="min-w-0 flex-1 border border-[#2E2E34] bg-[#141417] px-2 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
              />
              <button
                type="submit"
                disabled={joining || !joinCode.trim()}
                className="border border-[#84CC16] bg-[#84CC16] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#141417] disabled:opacity-50"
              >
                {joining ? '...' : 'ОК'}
              </button>
            </form>
          )}

          {onJoinRoomByCode && (
            <button
              type="button"
              onClick={() => setIsJoinCodeOpen((prev) => !prev)}
              className="flex w-full items-center justify-center gap-1.5 border border-[#2E2E34] bg-[#1E1E22] py-1.5 font-mono text-[11px] text-[#A1A1AA] transition-colors hover:border-[#84CC16] hover:text-[#84CC16]"
            >
              <KeyRound className="h-3 w-3" />
              [ ВОЙТИ ПО КОДУ ]
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCreateRoom}
            className="flex w-full items-center justify-center gap-1.5 border border-[#2E2E34] bg-[#242429] py-2 font-mono text-xs text-[#A1A1AA] transition-colors hover:border-[#84CC16] hover:text-[#84CC16]"
          >
            <Plus className="h-3.5 w-3.5" />
            Создать комнату
          </button>
        </div>
      </div>
    </aside>
  );
}
