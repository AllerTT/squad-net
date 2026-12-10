import type { ReactNode } from 'react';
import type { UpdaterBannerState, UpdaterStatusEvent } from '../lib/updaterState';
import type { UserStatus } from './domain';

export type TabId = 'chats' | 'games' | 'music' | 'profile' | 'settings';

export type PlayerTrack = {
  id: string;
  title: string;
  artist: string;
  duration_sec: number;
  source_url: string;
  cover_url?: string;
};

export type PlayerBarProps = {
  track: PlayerTrack | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  repeat: boolean;
  shuffle: boolean;
  onTogglePlay: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onToggleRepeat?: () => void;
  onToggleShuffle?: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (v: number) => void;
  onToggleMute?: () => void;
  onSaveTrack: () => void;
};

export type AppShellProps = {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  unreadCount: number;
  userHandle: string;
  userStatus: string;
  userStatusId?: UserStatus;
  onStatusChange?: (status: UserStatus) => void;
  userAvatarUrl?: string | null;
  onlineCount?: number;
  lobbyCapacity?: number;
  streamerMode?: boolean;
  onToggleStreamerMode?: () => void;
  updaterState?: UpdaterBannerState;
  onUpdaterClick?: () => void;
  player: PlayerBarProps | null;
  children: ReactNode;
};

export interface RemoteMusicSearchResult {
  tracks: PlayerTrack[];
  error?: string;
}

export interface RemoteMusicResolveResult {
  ok: boolean;
  streamUrl?: string;
  title?: string;
  artist?: string;
  cover_url?: string;
  duration_sec?: number;
  error?: string;
}

export interface SavedAuthSession {
  access_token: string;
  refresh_token: string;
}

export interface PickAudioFileResult {
  canceled: boolean;
  filePath?: string;
  fileUrl?: string;
}

export interface UpdaterCheckResult {
  available: boolean;
  version?: string;
  error?: string;
}

declare global {
  interface Window {
    squadElectron?: {
      minimize: () => void;
      maximize: () => void;
      close: () => void;
      musicSearch?: (query: string) => Promise<RemoteMusicSearchResult>;
      musicResolve?: (url: string) => Promise<RemoteMusicResolveResult>;
      showNotification?: (payload: { title: string; body: string }) => Promise<{ ok: boolean }>;
      setMinimizeToTray?: (enabled: boolean) => void;
      getConfig?: () => Promise<Record<string, unknown>>;
      setConfig?: (patch: Record<string, unknown>) => Promise<Record<string, unknown>>;
      getSavedSession?: () => Promise<SavedAuthSession | null>;
      setSavedSession?: (session: SavedAuthSession | null) => Promise<{ ok: boolean }>;
      clearSavedSession?: () => Promise<{ ok: boolean }>;
      openExternal?: (url: string) => Promise<{ ok: boolean }>;
      pickAudioFile?: () => Promise<PickAudioFileResult>;
      updater?: {
        check: () => Promise<UpdaterCheckResult>;
        download: () => Promise<{ ok: boolean; error?: string }>;
        install: () => Promise<void>;
        onStatus: (callback: (event: UpdaterStatusEvent) => void) => () => void;
      };
    };
  }
}
