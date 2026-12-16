import { useEffect, useRef, useState } from 'react';
import { Bell, Check, Download, Eye, EyeOff, Minus, RotateCcw, Square, UserPlus, X } from 'lucide-react';
import { getAppConfig } from '../../lib/appConfig';
import { formatUpdaterBadgeLabel, type UpdaterBannerState } from '../../lib/updaterState';
import type { Friendship } from '../../types/domain';

export interface TitlebarProps {
  onlineStatus?: string;
  onlineCount?: number;
  lobbyCapacity?: number;
  streamerMode?: boolean;
  onToggleStreamerMode?: () => void;
  pendingFriendRequests?: Friendship[];
  onRespondFriendRequest?: (friendshipId: string, accept: boolean) => Promise<void> | void;
  onOpenAddFriend?: () => void;
  updaterState?: UpdaterBannerState;
  onUpdaterClick?: () => void;
}

export function Titlebar({
  onlineStatus = 'В СЕТИ',
  onlineCount = 1,
  lobbyCapacity = 1,
  streamerMode = false,
  onToggleStreamerMode,
  pendingFriendRequests = [],
  onRespondFriendRequest,
  onOpenAddFriend,
  updaterState,
  onUpdaterClick,
}: TitlebarProps) {
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [respondError, setRespondError] = useState<string | null>(null);
  const [titlebarGradient, setTitlebarGradient] = useState<boolean>(
    () => getAppConfig().titlebarGradient,
  );
  const [uiStyle, setUiStyle] = useState<'classic' | 'minimal'>(
    () => getAppConfig().uiStyle,
  );

  useEffect(() => {
    const sync = () => {
      const cfg = getAppConfig();
      setTitlebarGradient(cfg.titlebarGradient);
      setUiStyle(cfg.uiStyle);
    };
    window.addEventListener('squad:app-config-changed', sync);
    return () => window.removeEventListener('squad:app-config-changed', sync);
  }, []);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isNotifOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setIsNotifOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isNotifOpen]);

  const handleRespond = async (friendshipId: string, accept: boolean) => {
    if (!onRespondFriendRequest) return;
    setRespondingId(friendshipId);
    setRespondError(null);
    try {
      await onRespondFriendRequest(friendshipId, accept);
    } catch (err) {
      setRespondError(
        err instanceof Error ? err.message : 'Не удалось обработать заявку в друзья',
      );
    } finally {
      setRespondingId(null);
    }
  };
  const statusDotClass =
    onlineStatus === 'НЕ В СЕТИ'
      ? 'bg-[#71717A]'
      : onlineStatus === 'ОТОШЁЛ'
        ? 'bg-[#FB923C] shadow-[0_0_8px_#FB923C]'
        : onlineStatus === 'НЕ БЕСПОКОИТЬ'
          ? 'bg-red-500 shadow-[0_0_8px_#EF4444]'
          : 'bg-[#84CC16] shadow-[0_0_8px_#84CC16]';
  const handleMinimize = () => window.squadElectron?.minimize();
  const handleMaximize = () => window.squadElectron?.maximize();
  const handleClose = () => window.squadElectron?.close();
  const updaterLabel = updaterState ? formatUpdaterBadgeLabel(updaterState) : null;
  const isUpdateDownloaded = updaterState?.status === 'downloaded';
  const isUpdateDownloading = updaterState?.status === 'downloading';

  return (
    <header
      className={`h-10 shrink-0 border-b border-[#2E2E34] px-2.5 lg:px-3 flex items-center justify-between gap-2 select-none app-drag-region min-w-0 ${
        titlebarGradient ? 'squad-titlebar-animated-gradient' : 'bg-[#141417]'
      }`}
    >
      <div className="flex items-center gap-2 lg:gap-3 min-w-0">
        {uiStyle === 'minimal' ? (
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="./icon-minimal.png"
              alt="SQUAD"
              className="h-5 w-5 rounded-md object-cover shrink-0"
            />
            <span className="text-xs font-bold tracking-wide text-[#F2F3F5] shrink-0">
              SQUAD
            </span>
          </div>
        ) : (
          <>
            <div className="hidden sm:flex items-center gap-1.5 app-no-drag shrink-0">
              <span className="w-2.5 h-2.5 rounded-full bg-[#2E2E34] border border-[#3F3F46]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#2E2E34] border border-[#3F3F46]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#2E2E34] border border-[#3F3F46]" />
            </div>
            <div className="font-mono text-xs tracking-wider flex items-center gap-2 min-w-0 truncate">
              <span className="text-[#F4F4F5] font-semibold shrink-0">SQUAD_NET</span>
              <span className="text-[#71717A] shrink-0">//</span>
              <span className="text-[#71717A] truncate">[ЗАЩИЩЁННЫЙ_УЗЕЛ]</span>
            </div>
          </>
        )}
      </div>

      <div className="flex items-center gap-2 lg:gap-4 shrink-0">
        {uiStyle === 'minimal' ? (
          <div className="hidden md:flex items-center gap-2 text-[11px] text-[#949BA4]">
            <span className="flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-0.5 text-[#F2F3F5]">
              <span className={`w-2 h-2 rounded-full ${statusDotClass}`} />
              {onlineStatus}
            </span>
          </div>
        ) : (
          <div className="hidden md:flex items-center gap-2 lg:gap-3 font-mono text-[11px] text-[#A1A1AA]">
            <span className="flex items-center gap-1.5 text-[#F4F4F5]">
              <span className={`w-2 h-2 rounded-full ${statusDotClass}`} />
              {onlineStatus}
            </span>
            <span className="hidden lg:inline text-[#2E2E34]">•</span>
            <span className="hidden lg:inline">ПИНГ: 18мс</span>
            <span className="text-[#2E2E34]">•</span>
            <span>ЛОББИ: {onlineCount}/{lobbyCapacity}</span>
          </div>
        )}

        <div className="flex items-center gap-1 app-no-drag">
          {updaterLabel && (
            <button
              type="button"
              disabled={isUpdateDownloading}
              onClick={onUpdaterClick}
              title={
                isUpdateDownloaded
                  ? 'Установить обновление и перезапустить SQUAD_NET'
                  : isUpdateDownloading
                    ? 'Идёт загрузка обновления...'
                    : 'Скачать доступное обновление'
              }
              className={`mr-1 flex h-7 items-center gap-1 border px-2 font-mono text-[10px] font-bold transition-colors ${
                isUpdateDownloaded
                  ? 'border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16] hover:bg-[#84CC16]/25'
                  : 'border-[#FB923C] bg-[#FB923C]/15 text-[#FB923C] hover:bg-[#FB923C]/25'
              } disabled:cursor-wait disabled:opacity-80`}
            >
              {isUpdateDownloaded ? (
                <RotateCcw className="h-3 w-3" />
              ) : (
                <Download className="h-3 w-3" />
              )}
              {updaterLabel}
            </button>
          )}
          {onToggleStreamerMode && (
            <button
              type="button"
              onClick={onToggleStreamerMode}
              title={
                streamerMode
                  ? 'Выключить режим стримера'
                  : 'Включить режим стримера (скрыть @ID, балансы и коды)'
              }
              aria-pressed={streamerMode}
              className={`mr-1 flex h-7 items-center gap-1 border px-2 font-mono text-[10px] font-bold transition-colors ${
                streamerMode
                  ? 'border-[#FB923C] bg-[#FB923C]/15 text-[#FB923C]'
                  : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:border-[#84CC16] hover:text-[#F4F4F5]'
              }`}
            >
              {streamerMode ? (
                <EyeOff className="h-3 w-3" />
              ) : (
                <Eye className="h-3 w-3" />
              )}
              {uiStyle === 'minimal' ? 'Стрим' : '[ СТРИМ ]'}
            </button>
          )}
          <div ref={notifRef} className="relative mr-1">
            <button
              type="button"
              onClick={() => {
                setRespondError(null);
                setIsNotifOpen((prev) => !prev);
              }}
              aria-label="Уведомления"
              aria-expanded={isNotifOpen}
              title="Уведомления и заявки в друзья"
              className={`relative flex h-7 items-center gap-1 border px-2 font-mono text-[10px] font-bold transition-colors ${
                isNotifOpen
                  ? 'border-[#84CC16] bg-[#242429] text-[#84CC16]'
                  : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:border-[#84CC16] hover:text-[#F4F4F5]'
              }`}
            >
              <Bell className="h-3 w-3" />
              <span className="hidden md:inline">
                {uiStyle === 'minimal' ? 'Уведомления' : 'УВЕДОМЛЕНИЯ'}
              </span>
              {pendingFriendRequests.length > 0 && (
                <span className="ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-sm bg-[#FB923C] px-1 font-mono text-[9px] font-bold text-[#141417]">
                  {pendingFriendRequests.length}
                </span>
              )}
            </button>

            {isNotifOpen && (
              <div className="absolute right-0 top-full z-50 mt-1.5 w-80 border border-[#2E2E34] bg-[#1E1E22] p-2.5 shadow-2xl">
                <div className="mb-2 flex items-center justify-between border-b border-[#2E2E34] pb-1.5 font-mono text-[10px] font-bold tracking-wider text-[#A1A1AA]">
                  <span>[ УВЕДОМЛЕНИЯ ({pendingFriendRequests.length}) ]</span>
                  <button
                    type="button"
                    onClick={() => setIsNotifOpen(false)}
                    className="text-[#71717A] hover:text-[#F4F4F5]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {respondError && (
                  <div className="mb-2 flex items-center justify-between gap-2 border border-red-500/40 bg-red-500/10 px-2 py-1.5 font-mono text-[10px] text-red-400">
                    <span>{respondError}</span>
                    <button
                      type="button"
                      onClick={() => setRespondError(null)}
                      className="shrink-0 hover:text-red-300"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {pendingFriendRequests.length === 0 ? (
                  <p className="py-3 text-center font-mono text-[11px] text-[#71717A]">
                    Нет входящих заявок в друзья
                  </p>
                ) : (
                  <div className="max-h-56 space-y-1.5 overflow-y-auto">
                    {pendingFriendRequests.map((req) => {
                      const handle = streamerMode
                        ? '***'
                        : req.requester?.display_name
                          ? req.requester.display_name
                          : req.requester?.handle
                            ? `@${req.requester.handle}`
                            : 'ОПЕРАТОР';
                      const isBusy = respondingId === req.id;
                      return (
                        <div
                          key={req.id}
                          className="flex items-center justify-between gap-2 border border-[#2E2E34] bg-[#242429] px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-mono text-xs font-bold text-[#F4F4F5]">
                              {handle}
                            </div>
                            <div className="font-mono text-[10px] text-[#A1A1AA]">
                              Заявка в друзья
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRespond(req.id, true)}
                              className="flex items-center gap-1 border border-[#84CC16] bg-[#84CC16]/15 px-1.5 py-1 font-mono text-[10px] font-bold text-[#84CC16] transition-colors hover:bg-[#84CC16] hover:text-[#141417] disabled:opacity-50"
                            >
                              <Check className="h-3 w-3" />
                              [ ПРИНЯТЬ ]
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRespond(req.id, false)}
                              className="flex items-center gap-1 border border-[#2E2E34] bg-[#18181B] px-1.5 py-1 font-mono text-[10px] text-[#A1A1AA] transition-colors hover:border-red-500/60 hover:text-red-400 disabled:opacity-50"
                            >
                              <X className="h-3 w-3" />
                              [ ОТКЛОНИТЬ ]
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {onOpenAddFriend && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsNotifOpen(false);
                      onOpenAddFriend();
                    }}
                    className="mt-2 flex w-full items-center justify-center gap-1.5 border border-[#84CC16]/60 bg-[#242429] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#84CC16] transition-colors hover:bg-[#84CC16] hover:text-[#141417]"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    [ НАЙТИ ДРУГА ]
                  </button>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleMinimize}
            aria-label="Свернуть"
            className="w-7 h-7 flex items-center justify-center rounded text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-[#242429] transition-colors"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleMaximize}
            aria-label="Развернуть"
            className="w-7 h-7 flex items-center justify-center rounded text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-[#242429] transition-colors"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Закрыть"
            className="w-7 h-7 flex items-center justify-center rounded text-[#A1A1AA] hover:bg-red-500/20 hover:text-red-400 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
