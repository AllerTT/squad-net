import { contextBridge, ipcRenderer } from 'electron';

export interface RemoteTrackResult {
  id: string;
  title: string;
  artist: string;
  duration_sec: number;
  source_url: string;
  cover_url?: string;
}

export interface MusicSearchResponse {
  tracks: RemoteTrackResult[];
  error?: string;
}

export interface MusicResolveResponse {
  ok: boolean;
  streamUrl?: string;
  title?: string;
  artist?: string;
  cover_url?: string;
  duration_sec?: number;
  error?: string;
}

export interface NotificationPayload {
  title: string;
  body: string;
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

export interface OverlayUpdatePayload {
  roomName: string;
  members: OverlayMemberItem[];
  config: OverlayConfigPayload;
}

export type UpdaterStatusType =
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'up-to-date'
  | 'error';

export interface UpdaterStatusEvent {
  status: UpdaterStatusType;
  version?: string;
  progress?: number;
  error?: string;
}

export interface UpdaterCheckResult {
  available: boolean;
  version?: string;
  downloadUrl?: string;
  error?: string;
}

export interface SquadElectronAPI {
  minimize: () => void;
  maximize: () => void;
  close: () => void;
  musicSearch: (query: string) => Promise<MusicSearchResponse>;
  musicResolve: (url: string) => Promise<MusicResolveResponse>;
  showNotification: (payload: NotificationPayload) => Promise<{ ok: boolean }>;
  setMinimizeToTray: (enabled: boolean) => void;
  getConfig: () => Promise<Record<string, unknown>>;
  setConfig: (patch: Record<string, unknown>) => Promise<Record<string, unknown>>;
  getSavedSession: () => Promise<SavedAuthSession | null>;
  setSavedSession: (session: SavedAuthSession | null) => Promise<{ ok: boolean }>;
  clearSavedSession: () => Promise<{ ok: boolean }>;
  openExternal: (url: string) => Promise<{ ok: boolean }>;
  pickAudioFile: () => Promise<PickAudioFileResult>;
  chooseDownloadFolder: () => Promise<string | null>;
  downloadAudioFile: (
    url: string,
    filename: string,
    targetDir?: string,
  ) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  getScreenSources: () => Promise<ScreenSourceItem[]>;
  setPendingScreenSource: (sourceId: string | null) => Promise<{ ok: boolean }>;
  setStyleIcon: (style: 'classic' | 'minimal') => Promise<{ ok: boolean }>;
  updateOverlay: (payload: OverlayUpdatePayload) => Promise<{ ok: boolean }>;
  hideOverlay: () => Promise<{ ok: boolean }>;
  detectRunningGame: () => Promise<{ gameName: string | null }>;
  updateTrayTrack: (payload: {
    title: string;
    artist: string;
    isPlaying: boolean;
  } | null) => Promise<{ ok: boolean }>;
  setMediaKeysConfig: (payload: {
    enabled: boolean;
    osdOpacity: number;
  }) => Promise<{ ok: boolean }>;
  onPlayerCommand: (callback: (cmd: 'toggle' | 'next' | 'prev') => void) => () => void;
  updater: {
    check: () => Promise<UpdaterCheckResult>;
    download: () => Promise<{ ok: boolean; error?: string }>;
    install: () => Promise<void>;
    onStatus: (callback: (event: UpdaterStatusEvent) => void) => () => void;
  };
}

const squadElectron: SquadElectronAPI = {
  minimize: () => ipcRenderer.send('window:minimize'),
  maximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  musicSearch: (query: string) => ipcRenderer.invoke('music:search', query),
  musicResolve: (url: string) => ipcRenderer.invoke('music:resolve', url),
  showNotification: (payload: NotificationPayload) => ipcRenderer.invoke('app:notify', payload),
  setMinimizeToTray: (enabled: boolean) => ipcRenderer.send('app:set-minimize-to-tray', enabled),
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (patch: Record<string, unknown>) => ipcRenderer.invoke('config:set', patch),
  getSavedSession: () => ipcRenderer.invoke('auth:getSession'),
  setSavedSession: (session: SavedAuthSession | null) =>
    ipcRenderer.invoke('auth:setSession', session),
  clearSavedSession: () => ipcRenderer.invoke('auth:clearSession'),
  openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  pickAudioFile: () => ipcRenderer.invoke('file:pickAudio'),
  chooseDownloadFolder: () => ipcRenderer.invoke('file:chooseDownloadFolder'),
  downloadAudioFile: (url: string, filename: string, targetDir?: string) =>
    ipcRenderer.invoke('file:downloadAudio', { url, filename, targetDir }),
  getScreenSources: () => ipcRenderer.invoke('voice:getScreenSources'),
  setPendingScreenSource: (sourceId: string | null) =>
    ipcRenderer.invoke('voice:setPendingScreenSource', sourceId),
  setStyleIcon: (style: 'classic' | 'minimal') =>
    ipcRenderer.invoke('app:setStyleIcon', style),
  updateOverlay: (payload: OverlayUpdatePayload) => ipcRenderer.invoke('overlay:update', payload),
  hideOverlay: () => ipcRenderer.invoke('overlay:hide'),
  detectRunningGame: () => ipcRenderer.invoke('game:detectRunning'),
  updateTrayTrack: (payload: { title: string; artist: string; isPlaying: boolean } | null) =>
    ipcRenderer.invoke('tray:updateTrack', payload),
  setMediaKeysConfig: (payload: { enabled: boolean; osdOpacity: number }) =>
    ipcRenderer.invoke('media:setConfig', payload),
  onPlayerCommand: (callback: (cmd: 'toggle' | 'next' | 'prev') => void) => {
    const listener = (_event: Electron.IpcRendererEvent, cmd: 'toggle' | 'next' | 'prev') => {
      callback(cmd);
    };
    ipcRenderer.on('player:command', listener);
    return () => ipcRenderer.removeListener('player:command', listener);
  },
  updater: {
    check: () => ipcRenderer.invoke('updater:check'),
    download: () => ipcRenderer.invoke('updater:download'),
    install: () => ipcRenderer.invoke('updater:install'),
    onStatus: (callback: (event: UpdaterStatusEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: UpdaterStatusEvent) => {
        callback(payload);
      };
      ipcRenderer.on('updater:status', listener);
      return () => {
        ipcRenderer.removeListener('updater:status', listener);
      };
    },
  },
};

contextBridge.exposeInMainWorld('squadElectron', squadElectron);
