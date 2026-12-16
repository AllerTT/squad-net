import type { ReactNode } from 'react';
import type { UpdaterBannerState, UpdaterStatusEvent } from '../lib/updaterState';
import type { Friendship, UserStatus } from './domain';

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
  getFrequencyData?: () => Uint8Array | null;
  visualizerPresetId?: string;
  visualizerGlow?: boolean;
  visualizerGlowColor?: string;
  bassPulseEnabled?: boolean;
  bassPulseColor?: string;
  orientation?: 'horizontal' | 'vertical';
  onStartDockDrag?: () => void;
  onEndDockDrag?: () => void;
};

export type AppShellProps = {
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
  onlineCount?: number;
  lobbyCapacity?: number;
  streamerMode?: boolean;
  onToggleStreamerMode?: () => void;
  pendingFriendRequests?: Friendship[];
  onRespondFriendRequest?: (friendshipId: string, accept: boolean) => Promise<void> | void;
  onOpenAddFriend?: () => void;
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

export interface ScreenSourceItem {
  id: string;
  name: string;
  thumbnailDataUrl: string;
  kind: 'screen' | 'window';
}

export interface OverlayMemberItem {
  userId: string;
  handle: string;
  avatarUrl?: string | null;
  isSpeaking: boolean;
  isMuted: boolean;
  isDeafened: boolean;
  isScreenSharing: boolean;
}

export interface OverlayConfigPayload {
  enabled: boolean;
  opacity: number;
  style: 'compact' | 'messenger';
  showAvatars: boolean;
  showEffects: boolean;
}

export interface OverlayUpdatePayload {
  roomName: string;
  members: OverlayMemberItem[];
  config: OverlayConfigPayload;
  uiStyle?: 'classic' | 'minimal';
}

export interface UpdaterCheckResult {
  available: boolean;
  version?: string;
  downloadUrl?: string;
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
      chooseDownloadFolder?: () => Promise<string | null>;
      downloadAudioFile?: (
        url: string,
        filename: string,
        targetDir?: string,
      ) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
      getScreenSources?: () => Promise<ScreenSourceItem[]>;
      updateOverlay?: (payload: OverlayUpdatePayload) => Promise<{ ok: boolean }>;
      hideOverlay?: () => Promise<{ ok: boolean }>;
      detectRunningGame?: () => Promise<{ gameName: string | null }>;
      updateTrayTrack?: (payload: {
        title: string;
        artist: string;
        isPlaying: boolean;
      } | null) => Promise<{ ok: boolean }>;
      setMediaKeysConfig?: (payload: {
        enabled: boolean;
        osdOpacity: number;
      }) => Promise<{ ok: boolean }>;
      setStyleIcon?: (style: 'classic' | 'minimal') => Promise<{ ok: boolean }>;
      setPendingScreenSource?: (sourceId: string | null) => Promise<{ ok: boolean }>;
      onPlayerCommand?: (callback: (cmd: 'toggle' | 'next' | 'prev') => void) => () => void;
      updater?: {
        check: () => Promise<UpdaterCheckResult>;
        download: () => Promise<{ ok: boolean; error?: string }>;
        install: () => Promise<void>;
        onStatus: (callback: (event: UpdaterStatusEvent) => void) => () => void;
      };
    };
  }
}
