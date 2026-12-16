import { useEffect, useRef, useState, type ComponentType } from 'react';
import {
  MessageSquare,
  Gamepad2,
  Music,
  User,
  Settings,
  Mic,
  MicOff,
  Headphones,
  HeadphoneOff,
  GripHorizontal,
} from 'lucide-react';
import type { UserStatus } from '../../types/domain';
import type { TabId } from '../../types/navigation';
import { DEFAULT_NAV_ORDER, getAppConfig, saveAppConfig } from '../../lib/appConfig';

interface NavRailProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  unreadCount: number;
  userHandle: string;
  userStatus: string;
  userStatusId?: UserStatus;
  onStatusChange?: (status: UserStatus) => void;
  userPlayingGame?: string | null;
  onPlayingGameChange?: (gameName: string | null) => void;
  isVoiceConnected?: boolean;
  isVoiceMuted?: boolean;
  isVoiceDeafened?: boolean;
  onToggleVoiceMute?: () => void;
  onToggleVoiceDeafen?: () => void;
  userAvatarUrl?: string | null;
  orientation?: 'vertical' | 'horizontal';
  onStartDockDrag?: () => void;
  onEndDockDrag?: () => void;
}

const STATUS_OPTIONS: Array<{
  id: UserStatus;
  label: string;
  dotClass: string;
  textClass: string;
}> = [
  { id: 'online', label: 'В СЕТИ', dotClass: 'bg-[#84CC16]', textClass: 'text-[#84CC16]' },
  {
    id: 'playing',
    label: 'В ИГРЕ',
    dotClass: 'bg-[#FB923C]',
    textClass: 'text-[#FB923C]',
  },
  {
    id: 'away',
    label: 'ПРОПАЛ / УСНУЛ',
    dotClass: 'bg-[#FB923C]',
    textClass: 'text-[#FB923C]',
  },
  { id: 'dnd', label: 'НЕ БЕСПОКОИТЬ', dotClass: 'bg-red-500', textClass: 'text-red-400' },
  {
    id: 'invisible',
    label: 'НЕВИДИМКА',
    dotClass: 'bg-[#52525B] ring-1 ring-[#A1A1AA]',
    textClass: 'text-[#A1A1AA]',
  },
  { id: 'offline', label: 'НЕ В СЕТИ', dotClass: 'bg-[#71717A]', textClass: 'text-[#71717A]' },
];

interface NavItem {
  id: TabId;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'chats', label: 'Чаты', icon: MessageSquare },
  { id: 'games', label: 'Игры и ИИ', icon: Gamepad2 },
  { id: 'music', label: 'Музыка', icon: Music },
  { id: 'profile', label: 'Профиль', icon: User },
  { id: 'settings', label: 'Настройки', icon: Settings },
];

export function NavRail({
  activeTab,
  onTabChange,
  unreadCount,
  userHandle,
  userStatus,
  userStatusId,
  onStatusChange,
  userPlayingGame = null,
  onPlayingGameChange,
  isVoiceConnected = false,
  isVoiceMuted = false,
  isVoiceDeafened = false,
  onToggleVoiceMute,
  onToggleVoiceDeafen,
  userAvatarUrl,
  orientation = 'vertical',
  onStartDockDrag,
  onEndDockDrag,
}: NavRailProps) {
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [gameDraft, setGameDraft] = useState(userPlayingGame ?? '');
  const [navOrder, setNavOrder] = useState<TabId[]>(() => getAppConfig().navOrder);
  const [enableDragLayout, setEnableDragLayout] = useState<boolean>(
    () => getAppConfig().enableDragLayout,
  );
  const [uiStyle, setUiStyle] = useState<'classic' | 'minimal'>(
    () => getAppConfig().uiStyle,
  );
  const [dragTabId, setDragTabId] = useState<TabId | null>(null);
  const statusContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sync = () => {
      const cfg = getAppConfig();
      setNavOrder(cfg.navOrder);
      setEnableDragLayout(cfg.enableDragLayout);
      setUiStyle(cfg.uiStyle);
    };
    window.addEventListener('squad:app-config-changed', sync);
    return () => window.removeEventListener('squad:app-config-changed', sync);
  }, []);

  useEffect(() => {
    setGameDraft(userPlayingGame ?? '');
  }, [userPlayingGame]);

  useEffect(() => {
    setAvatarLoadFailed(false);
  }, [userAvatarUrl]);

  useEffect(() => {
    if (!statusMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (statusContainerRef.current && !statusContainerRef.current.contains(e.target as Node)) {
        setStatusMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStatusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [statusMenuOpen]);

  const statusDotClass =
    userStatus === 'НЕ В СЕТИ'
      ? 'bg-[#71717A]'
      : userStatus === 'НЕВИДИМКА'
        ? 'bg-[#52525B] ring-1 ring-[#A1A1AA]'
        : userStatus === 'ОТОШЁЛ' || userStatus === 'ПРОПАЛ / УСНУЛ'
          ? 'bg-[#FB923C]'
          : userStatus === 'НЕ БЕСПОКОИТЬ'
            ? 'bg-red-500'
            : 'bg-[#84CC16]';

  const statusTextClass =
    userStatus === 'НЕ В СЕТИ'
      ? 'text-[#71717A]'
      : userStatus === 'НЕВИДИМКА'
        ? 'text-[#A1A1AA]'
        : userStatus === 'ОТОШЁЛ' || userStatus === 'ПРОПАЛ / УСНУЛ'
          ? 'text-[#FB923C]'
          : userStatus === 'НЕ БЕСПОКОИТЬ'
            ? 'text-red-400'
            : 'text-[#84CC16]';
  const effectiveOrder = enableDragLayout ? navOrder : DEFAULT_NAV_ORDER;
  const orderedNavItems = effectiveOrder
    .map((id) => NAV_ITEMS.find((item) => item.id === id))
    .filter((item): item is NavItem => Boolean(item));

  if (orientation === 'horizontal') {
    return (
      <aside className="w-full shrink-0 bg-[#18181B] border-y border-[#2E2E34] px-3 py-1.5 flex items-center justify-between gap-3 select-none">
        <div className="flex items-center gap-2 min-w-0">
          {enableDragLayout && (
            <div
              draggable
              title="Перетащите панель навигации к любому краю экрана"
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', 'dock:nav');
                onStartDockDrag?.();
              }}
              onDragEnd={() => onEndDockDrag?.()}
              className="cursor-grab active:cursor-grabbing text-[#71717A] hover:text-[#84CC16] p-1"
            >
              <GripHorizontal className="h-4 w-4" />
            </div>
          )}
          <nav aria-label="Основная навигация" className="flex items-center gap-1.5 flex-wrap">
            {orderedNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const showBadge = item.id === 'chats' && unreadCount > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  draggable={enableDragLayout}
                  onDragStart={() => {
                    if (enableDragLayout) setDragTabId(item.id);
                  }}
                  onDragOver={(e) => {
                    if (dragTabId && dragTabId !== item.id) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!dragTabId || dragTabId === item.id) return;
                    const next = [...navOrder];
                    const fromIdx = next.indexOf(dragTabId);
                    const toIdx = next.indexOf(item.id);
                    if (fromIdx === -1 || toIdx === -1) return;
                    next.splice(fromIdx, 1);
                    next.splice(toIdx, 0, dragTabId);
                    setNavOrder(next);
                    setDragTabId(null);
                    void saveAppConfig({ navOrder: next });
                  }}
                  onDragEnd={() => setDragTabId(null)}
                  onClick={() => onTabChange(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 font-mono text-xs transition-all ${
                    isActive
                      ? 'bg-[#84CC16] text-[#141417] border-[#84CC16] font-semibold'
                      : 'bg-[#1E1E22] text-[#A1A1AA] border-[#2E2E34] hover:text-[#F4F4F5] hover:bg-[#242429]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                  {showBadge && (
                    <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-[#FB923C] text-[#141417] font-mono text-[10px] font-bold flex items-center justify-center">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
        <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
          <span className={`w-2 h-2 rounded-full ${statusDotClass}`} />
          <span className="text-[#F4F4F5] font-semibold truncate max-w-[120px]">{userHandle}</span>
          <span className={statusTextClass}>[{userStatus}]</span>
        </div>
      </aside>
    );
  }

  const isMinimal = uiStyle === 'minimal';

  return (
    <aside
      className={`shrink-0 flex flex-col items-center justify-between py-2.5 select-none ${
        isMinimal
          ? 'w-[68px] bg-[#111217] border-r border-white/5 px-2'
          : 'w-[76px] md:w-[92px] bg-[#18181B] border-x border-[#2E2E34] px-1.5 md:px-2'
      }`}
    >
      <div className="w-full flex flex-col items-center gap-1.5">
        {enableDragLayout && (
          <div
            draggable
            title="Перетащите панель навигации к любому краю экрана"
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', 'dock:nav');
              onStartDockDrag?.();
            }}
            onDragEnd={() => onEndDockDrag?.()}
            className="w-full flex items-center justify-center py-0.5 cursor-grab active:cursor-grabbing text-[#52525B] hover:text-[#84CC16]"
          >
            <GripHorizontal className="h-3.5 w-3.5" />
          </div>
        )}
        <nav aria-label="Основная навигация" className="w-full flex flex-col gap-2">
        {orderedNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const showBadge = item.id === 'chats' && unreadCount > 0;

          return (
            <button
              key={item.id}
              type="button"
              draggable={enableDragLayout}
              onDragStart={() => {
                if (enableDragLayout) setDragTabId(item.id);
              }}
              onDragOver={(e) => {
                if (dragTabId && dragTabId !== item.id) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (!dragTabId || dragTabId === item.id) return;
                const next = [...navOrder];
                const fromIdx = next.indexOf(dragTabId);
                const toIdx = next.indexOf(item.id);
                if (fromIdx === -1 || toIdx === -1) return;
                next.splice(fromIdx, 1);
                next.splice(toIdx, 0, dragTabId);
                setNavOrder(next);
                setDragTabId(null);
                void saveAppConfig({ navOrder: next });
              }}
              onDragEnd={() => setDragTabId(null)}
              onClick={() => onTabChange(item.id)}
              title={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={
                isMinimal
                  ? `relative mx-auto flex h-11 w-11 items-center justify-center transition-all ${
                      isActive
                        ? 'rounded-xl bg-[#5865F2] text-white shadow-md'
                        : 'rounded-2xl bg-[#1E2028] text-[#949BA4] hover:rounded-xl hover:bg-[#5865F2]/20 hover:text-white'
                    }`
                  : `relative w-full py-2.5 px-1.5 rounded-lg border flex flex-col items-center justify-center gap-1.5 transition-all ${
                      isActive
                        ? 'bg-[#84CC16] text-[#141417] border-[#84CC16] shadow-[0_0_16px_rgba(132,204,22,0.25)] font-semibold'
                        : 'bg-[#1E1E22] text-[#A1A1AA] border-[#2E2E34] hover:text-[#F4F4F5] hover:bg-[#242429] hover:border-[#3F3F46]'
                    }`
              }
            >
              {isMinimal && isActive && (
                <span className="absolute -left-2 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-white" />
              )}
              {!isMinimal && isActive && !showBadge && (
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#141417]" />
              )}
              {showBadge && (
                <span
                  className={`absolute ${isMinimal ? '-top-1 -right-1' : 'top-1 right-1'} min-w-[18px] h-[18px] px-1 rounded-full font-mono text-[10px] font-bold flex items-center justify-center ${
                    isMinimal
                      ? 'bg-[#DA373C] text-white'
                      : isActive
                        ? 'bg-[#141417] text-[#84CC16]'
                        : 'bg-[#FB923C] text-[#141417]'
                  }`}
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
              <Icon className="w-5 h-5" />
              {!isMinimal && (
                <span className="text-[10px] md:text-[11px] leading-tight text-center">{item.label}</span>
              )}
            </button>
          );
        })}
      </nav>
      </div>

      <div ref={statusContainerRef} className="relative w-full pt-3 border-t border-[#2E2E34]">
        {isVoiceConnected && (
          <div
            aria-label="Управление звуком в звонке"
            className="mb-2 flex w-full items-center justify-center gap-1"
          >
            <button
              type="button"
              onClick={onToggleVoiceMute}
              title={isVoiceMuted ? 'Включить микрофон' : 'Выключить микрофон'}
              className={`flex flex-1 items-center justify-center border py-1.5 transition-colors ${
                isVoiceMuted
                  ? 'border-red-500/60 bg-red-500/15 text-red-400'
                  : 'border-[#2E2E34] bg-[#242429] text-[#84CC16] hover:border-[#84CC16]'
              }`}
            >
              {isVoiceMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onToggleVoiceDeafen}
              title={isVoiceDeafened ? 'Включить звук' : 'Выключить звук'}
              className={`flex flex-1 items-center justify-center border py-1.5 transition-colors ${
                isVoiceDeafened
                  ? 'border-red-500/60 bg-red-500/15 text-red-400'
                  : 'border-[#2E2E34] bg-[#242429] text-[#84CC16] hover:border-[#84CC16]'
              }`}
            >
              {isVoiceDeafened ? (
                <HeadphoneOff className="h-3.5 w-3.5" />
              ) : (
                <Headphones className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        )}
        <button
          type="button"
          aria-label="Статус пользователя"
          aria-expanded={statusMenuOpen}
          onClick={() => setStatusMenuOpen((prev) => !prev)}
          className="w-full flex flex-col items-center gap-1 text-center rounded-md p-1 transition-colors hover:bg-[#242429]"
        >
          <div
            className={`w-9 h-9 bg-[#242429] flex items-center justify-center relative ${
              isMinimal ? 'rounded-full' : 'w-8 h-8 rounded-md border border-[#2E2E34]'
            }`}
          >
            {userAvatarUrl && !avatarLoadFailed ? (
              <img
                src={userAvatarUrl}
                alt={userHandle}
                onError={() => setAvatarLoadFailed(true)}
                className={`w-full h-full object-cover ${isMinimal ? 'rounded-full' : 'rounded-md'}`}
              />
            ) : (
              <User className="w-4 h-4 text-[#A1A1AA]" />
            )}
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#18181B] ${statusDotClass}`}
            />
          </div>
          {!isMinimal && (
            <>
              <span className="font-mono text-[10px] text-[#71717A] uppercase">ЮЗЕР:</span>
              <span className="font-mono text-[10px] text-[#F4F4F5] font-medium truncate max-w-full">
                {userHandle}
              </span>
              <span className={`font-mono text-[9px] uppercase leading-tight ${statusTextClass}`}>
                [{userStatusId === 'playing' && userPlayingGame ? `ИГРА: ${userPlayingGame}` : userStatus}]
              </span>
            </>
          )}
        </button>

        {statusMenuOpen && (
          <div
            aria-label="Выбор статуса"
            className="absolute left-full bottom-0 ml-2 z-50 w-52 border border-[#2E2E34] bg-[#18181B] p-1.5 shadow-2xl"
          >
            <div className="mb-1 border-b border-[#2E2E34] px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
              [ СТАТУС ОПЕРАТОРА ]
            </div>
            <div className="space-y-1">
              {STATUS_OPTIONS.map((opt) => {
                const active =
                  userStatusId === opt.id || (!userStatusId && userStatus === opt.label);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onStatusChange?.(opt.id);
                      setStatusMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2 border px-2 py-1.5 text-left font-mono text-[11px] transition-colors ${
                      active
                        ? 'border-[#84CC16] bg-[#242429] text-[#F4F4F5]'
                        : 'border-transparent text-[#A1A1AA] hover:border-[#2E2E34] hover:bg-[#1E1E22] hover:text-[#F4F4F5]'
                    }`}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${opt.dotClass}`} />
                    <span className={active ? opt.textClass : undefined}>{opt.label}</span>
                  </button>
                );
              })}
            </div>
            {onPlayingGameChange && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = gameDraft.trim();
                  onPlayingGameChange(trimmed || null);
                  if (trimmed) {
                    onStatusChange?.('playing');
                  }
                  setStatusMenuOpen(false);
                }}
                className="mt-2 border-t border-[#2E2E34] pt-2"
              >
                <div className="mb-1 font-mono text-[9px] uppercase tracking-wider text-[#FB923C]">
                  ИГРАЕТ В...
                </div>
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={gameDraft}
                    onChange={(e) => setGameDraft(e.target.value)}
                    placeholder="Dota 2, CS2..."
                    className="min-w-0 flex-1 border border-[#2E2E34] bg-[#141417] px-2 py-1 font-mono text-[10px] text-[#F4F4F5] placeholder-[#71717A] focus:border-[#FB923C] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="border border-[#FB923C]/60 bg-[#FB923C]/15 px-2 py-1 font-mono text-[10px] font-bold text-[#FB923C] hover:bg-[#FB923C] hover:text-[#141417]"
                  >
                    ОК
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
