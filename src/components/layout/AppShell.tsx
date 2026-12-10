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
  userAvatarUrl,
  onlineCount,
  lobbyCapacity,
  streamerMode = false,
  onToggleStreamerMode,
  updaterState,
  onUpdaterClick,
  player,
  children,
}: AppShellProps) {
  return (
    <div className="h-screen w-screen flex flex-col bg-[#141417] text-[#F4F4F5] overflow-hidden">
      <Titlebar
        onlineStatus={userStatus}
        onlineCount={onlineCount}
        lobbyCapacity={lobbyCapacity}
        streamerMode={streamerMode}
        onToggleStreamerMode={onToggleStreamerMode}
        updaterState={updaterState}
        onUpdaterClick={onUpdaterClick}
      />
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <NavRail
          activeTab={activeTab}
          onTabChange={onTabChange}
          unreadCount={unreadCount}
          userHandle={streamerMode ? '@***' : userHandle}
          userStatus={userStatus}
          userStatusId={userStatusId}
          onStatusChange={onStatusChange}
          userAvatarUrl={userAvatarUrl}
        />
        <main className="flex-1 min-w-0 min-h-0 overflow-hidden bg-[#141417]">
          {children}
        </main>
      </div>
      {player && <PlayerBar {...player} />}
    </div>
  );
}
