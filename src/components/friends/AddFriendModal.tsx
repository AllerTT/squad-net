import { useEffect, useState, type FormEvent } from 'react';
import { Search, UserPlus, X, Check } from 'lucide-react';
import { friendsService } from '../../services/friendsService';
import type { Friendship, Profile } from '../../types/domain';

export interface AddFriendModalProps {
  currentUserId: string;
  isOpen: boolean;
  pendingRequests?: Friendship[];
  acceptedFriends?: Profile[];
  onClose: () => void;
  onRequestSent?: (friendship: Friendship) => void;
  onRequestResponded?: (friendshipId: string, accepted: boolean) => void;
  onFriendRemoved?: (friendUserId: string) => void;
}

export function AddFriendModal({
  currentUserId,
  isOpen,
  pendingRequests,
  acceptedFriends = [],
  onClose,
  onRequestSent,
  onRequestResponded,
  onFriendRemoved,
}: AddFriendModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [localPending, setLocalPending] = useState<Friendship[]>([]);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    if (!isOpen || pendingRequests !== undefined) return;
    let active = true;
    void friendsService
      .listFriends(currentUserId)
      .then((list) => {
        if (active) {
          setLocalPending(list.filter((f) => f.status === 'pending'));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, pendingRequests, currentUserId]);

  if (!isOpen) {
    return null;
  }

  const activePending = (pendingRequests ?? localPending).filter(
    (f) => f.status === 'pending',
  );
  const incomingRequests = activePending.filter(
    (f) => f.addressee_id === currentUserId,
  );
  const outgoingRequests = activePending.filter(
    (f) => f.requester_id === currentUserId,
  );

  const handleRemoveFriend = async (friendUserId: string) => {
    setError(null);
    setRespondingId(friendUserId);
    try {
      await friendsService.removeFriendByUserId(currentUserId, friendUserId);
      onFriendRemoved?.(friendUserId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить из друзей');
    } finally {
      setRespondingId(null);
    }
  };

  const handleRespond = async (friendshipId: string, accept: boolean) => {
    setError(null);
    setRespondingId(friendshipId);
    try {
      await friendsService.respondToRequest(friendshipId, accept);
      setLocalPending((prev) => prev.filter((f) => f.id !== friendshipId));
      onRequestResponded?.(friendshipId, accept);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не удалось обработать заявку',
      );
    } finally {
      setRespondingId(null);
    }
  };

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    setSearched(true);

    try {
      const found = await friendsService.searchByHandle(query);
      setResults(found.filter((p) => p.id !== currentUserId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выполнить поиск');
    } finally {
      setLoading(false);
    }
  };

  const handleSendRequest = async (targetUserId: string) => {
    setError(null);
    try {
      const friendship = await friendsService.sendFriendRequest(targetUserId);
      setSentIds((prev) => ({ ...prev, [targetUserId]: true }));
      onRequestSent?.(friendship);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отправить заявку');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md border border-[#2E2E34] bg-[#1E1E22] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#2E2E34] bg-[#18181B] px-4 py-3">
          <h2 className="font-mono text-sm font-semibold tracking-wider text-[#F4F4F5]">
            [ ДОБАВИТЬ ДРУГА ]
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="text-[#A1A1AA] transition-colors hover:text-[#F4F4F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4">
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="flex flex-1 items-center border border-[#2E2E34] bg-[#242429] focus-within:border-[#84CC16]">
              <Search className="ml-2.5 h-4 w-4 text-[#71717A]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Поиск по @ID..."
                className="w-full bg-transparent px-2.5 py-2 font-mono text-sm text-[#F4F4F5] placeholder-[#71717A] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="bg-[#84CC16] px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-[#141417] transition-colors hover:bg-[#a3e635] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? '...' : 'НАЙТИ'}
            </button>
          </form>

          {error && (
            <div className="border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </div>
          )}

          <div className="max-h-64 space-y-2 overflow-y-auto">
            {searched && !loading && results.length === 0 && (
              <p className="py-6 text-center font-mono text-xs text-[#71717A]">
                Игроки с таким @ID не найдены
              </p>
            )}

            {results.map((profile) => {
              const isSent =
                Boolean(sentIds[profile.id]) ||
                outgoingRequests.some((f) => f.addressee_id === profile.id);
              return (
                <div
                  key={profile.id}
                  className="flex items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[#F4F4F5]">
                      {profile.display_name}
                    </div>
                    <div className="font-mono text-xs text-[#84CC16]">@{profile.handle}</div>
                  </div>
                  <button
                    type="button"
                    disabled={isSent}
                    onClick={() => handleSendRequest(profile.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 font-mono text-xs font-semibold uppercase transition-colors ${
                      isSent
                        ? 'border border-[#2E2E34] bg-[#18181B] text-[#84CC16]'
                        : 'bg-[#FB923C] text-[#141417] hover:bg-[#fdba74]'
                    }`}
                  >
                    {isSent ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Отправлено
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-3.5 w-3.5" />
                        Добавить
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {incomingRequests.length > 0 && (
            <div className="space-y-2 border-t border-[#2E2E34] pt-3">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#FB923C]">
                [ ВХОДЯЩИЕ ЗАЯВКИ ({incomingRequests.length}) ]
              </div>
              <div className="max-h-44 space-y-1.5 overflow-y-auto">
                {incomingRequests.map((req) => {
                  const sender = req.requester;
                  const busy = respondingId === req.id;
                  return (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-2 border border-[#2E2E34] bg-[#242429] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-[#F4F4F5]">
                          {sender?.display_name ?? 'Игрок'}
                        </div>
                        <div className="font-mono text-[11px] text-[#84CC16]">
                          @{sender?.handle ?? req.requester_id.slice(0, 8)}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRespond(req.id, true)}
                          className="border border-[#84CC16] bg-[#84CC16] px-2 py-1 font-mono text-[10px] font-bold text-[#141417] hover:brightness-110 disabled:opacity-50"
                        >
                          [ ПРИНЯТЬ ]
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRespond(req.id, false)}
                          className="border border-[#2E2E34] bg-[#18181B] px-2 py-1 font-mono text-[10px] font-bold text-[#A1A1AA] hover:border-red-500 hover:text-red-400 disabled:opacity-50"
                        >
                          [ ОТКЛОНИТЬ ]
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {outgoingRequests.length > 0 && (
            <div className="space-y-1.5 border-t border-[#2E2E34] pt-3">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                [ ИСХОДЯЩИЕ ЗАЯВКИ ({outgoingRequests.length}) ]
              </div>
              <div className="max-h-32 space-y-1 overflow-y-auto">
                {outgoingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between border border-[#2E2E34] bg-[#18181B] px-3 py-1.5"
                  >
                    <span className="truncate font-mono text-xs text-[#A1A1AA]">
                      @{req.addressee?.handle ?? req.addressee_id.slice(0, 8)}
                    </span>
                    <span className="font-mono text-[10px] text-[#FB923C]">
                      [ ОЖИДАЕТ ]
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {acceptedFriends.length > 0 && (
            <div className="space-y-1.5 border-t border-[#2E2E34] pt-3">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#84CC16]">
                [ МОИ ДРУЗЬЯ ({acceptedFriends.length}) ]
              </div>
              <div className="max-h-40 space-y-1.5 overflow-y-auto">
                {acceptedFriends.map((fr) => (
                  <div
                    key={fr.id}
                    className="flex items-center justify-between gap-2 border border-[#2E2E34] bg-[#18181B] px-3 py-1.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-[#F4F4F5]">
                        {fr.display_name}
                      </div>
                      <div className="font-mono text-[10px] text-[#84CC16]">
                        @{fr.handle}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={respondingId === fr.id}
                      onClick={() => void handleRemoveFriend(fr.id)}
                      className="shrink-0 border border-red-500/40 bg-red-500/10 px-2 py-1 font-mono text-[10px] font-bold text-red-400 hover:bg-red-500/20 disabled:opacity-50"
                    >
                      [ УДАЛИТЬ ]
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
