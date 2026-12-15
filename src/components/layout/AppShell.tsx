import { useEffect, useState } from 'react';
import {
  DEFAULT_APP_CONFIG,
  getAppConfig,
  saveAppConfig,
  type DockEdge,
} from '../../lib/appConfig';
import type { AppShellProps } from '../../types/navigation';
import { Titlebar } from './Titlebar';
import { NavRail } from './NavRail';
import { PlayerBar } from './PlayerBar';

export function AppShell({
  activeTab,
  onTabChange,
  unreadCount,
  userHandle,
  userStatus,
  userStatusId,
  onStatusChange,
  userPlayingGame,
  onPlayingGameChange,
  isVoiceConnected,
  isVoiceMuted,
  isVoiceDeafened,
  onToggleVoiceMute,
  onToggleVoiceDeafen,
  userAvatarUrl,
  onlineCount,
  lobbyCapacity,
  streamerMode = false,
  onToggleStreamerMode,
  pendingFriendRequests = [],
  onRespondFriendRequest,
  onOpenAddFriend,
  updaterState,
  onUpdaterClick,
  player,
  children,
}: AppShellProps) {
  const [navDock, setNavDock] = useState<DockEdge>(() => getAppConfig().navDock);
  const [playerDock, setPlayerDock] = useState<DockEdge>(() => getAppConfig().playerDock);
  const [enableDragLayout, setEnableDragLayout] = useState<boolean>(
    () => getAppConfig().enableDragLayout,
  );
  const [draggingDock, setDraggingDock] = useState<'nav' | 'player' | null>(null);

  useEffect(() => {
    const sync = () => {
      const cfg = getAppConfig();
      setNavDock(cfg.navDock);
      setPlayerDock(cfg.playerDock);
      setEnableDragLayout(cfg.enableDragLayout);
    };
    window.addEventListener('squad:app-config-changed', sync);
    return () => window.removeEventListener('squad:app-config-changed', sync);
  }, []);

  const effectiveNavDock = enableDragLayout ? navDock : DEFAULT_APP_CONFIG.navDock;
  const effectivePlayerDock = enableDragLayout ? playerDock : DEFAULT_APP_CONFIG.playerDock;

  const handleDropToEdge = (edge: DockEdge) => {
    if (draggingDock === 'nav') {
      setNavDock(edge);
      void saveAppConfig({ navDock: edge });
    } else if (draggingDock === 'player') {
      setPlayerDock(edge);
      void saveAppConfig({ playerDock: edge });
    }
    setDraggingDock(null);
  };

  const renderNav = (orientation: 'vertical' | 'horizontal') => (
    <NavRail
      activeTab={activeTab}
      onTabChange={onTabChange}
      unreadCount={unreadCount}
      userHandle={streamerMode ? '@***' : userHandle}
      userStatus={userStatus}
      userStatusId={userStatusId}
      onStatusChange={onStatusChange}
      userPlayingGame={userPlayingGame}
      onPlayingGameChange={onPlayingGameChange}
      isVoiceConnected={isVoiceConnected}
      isVoiceMuted={isVoiceMuted}
      isVoiceDeafened={isVoiceDeafened}
      onToggleVoiceMute={onToggleVoiceMute}
      onToggleVoiceDeafen={onToggleVoiceDeafen}
      userAvatarUrl={userAvatarUrl}
      orientation={orientation}
      onStartDockDrag={() => requestAnimationFrame(() => setDraggingDock('nav'))}
      onEndDockDrag={() => setDraggingDock(null)}
    />
  );

  const renderPlayer = (orientation: 'horizontal' | 'vertical') =>
    player ? (
      <PlayerBar
        {...player}
        orientation={orientation}
        onStartDockDrag={() => requestAnimationFrame(() => setDraggingDock('player'))}
        onEndDockDrag={() => setDraggingDock(null)}
      />
    ) : null;

  return (
    <div className="h-screen w-screen min-w-0 flex flex-col bg-[#141417] text-[#F4F4F5] overflow-hidden">
      <Titlebar
        onlineStatus={userStatus}
        onlineCount={onlineCount}
        lobbyCapacity={lobbyCapacity}
        streamerMode={streamerMode}
        onToggleStreamerMode={onToggleStreamerMode}
        pendingFriendRequests={pendingFriendRequests}
        onRespondFriendRequest={onRespondFriendRequest}
        onOpenAddFriend={onOpenAddFriend}
        updaterState={updaterState}
        onUpdaterClick={onUpdaterClick}
      />

      {effectiveNavDock === 'top' && renderNav('horizontal')}
      {effectivePlayerDock === 'top' && renderPlayer('horizontal')}

      <div className="relative flex-1 flex min-w-0 min-h-0 overflow-hidden">
        {effectiveNavDock === 'left' && renderNav('vertical')}
        {effectivePlayerDock === 'left' && renderPlayer('vertical')}

        <main className="flex-1 min-w-0 min-h-0 overflow-hidden bg-[#141417]">
          {children}
        </main>

        {effectivePlayerDock === 'right' && renderPlayer('vertical')}
        {effectiveNavDock === 'right' && renderNav('vertical')}

        {draggingDock && enableDragLayout && (
          <div className="pointer-events-none absolute inset-0 z-50 bg-black/35 font-mono text-xs font-bold">
            {(
              [
                { edge: 'top', label: '▲ ПЕРЕМЕСТИТЬ ВВЕРХ', cls: 'top-2 left-16 right-16 h-12' },
                { edge: 'bottom', label: '▼ ПЕРЕМЕСТИТЬ ВНИЗ', cls: 'bottom-2 left-16 right-16 h-12' },
                { edge: 'left', label: '◀ ВЛЕВО', cls: 'left-2 top-16 bottom-16 w-24' },
                { edge: 'right', label: 'ВПРАВО ▶', cls: 'right-2 top-16 bottom-16 w-24' },
              ] as const
            ).map((zone) => (
              <div
                key={zone.edge}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropToEdge(zone.edge);
                }}
                className={`pointer-events-auto absolute ${zone.cls} flex items-center justify-center border-2 border-dashed border-[#84CC16] bg-[#141417]/85 text-[#84CC16] transition-colors hover:bg-[#84CC16]/20`}
              >
                {zone.label}
              </div>
            ))}
          </div>
        )}
      </div>

      {effectivePlayerDock === 'bottom' && renderPlayer('horizontal')}
      {effectiveNavDock === 'bottom' && renderNav('horizontal')}
    </div>
  );
}
