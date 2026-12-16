import type { SavedAuthSession, TabId } from '../types/navigation';

export type UiStyleMode = 'classic' | 'minimal';
export type UiThemeMode = 'dark' | 'light' | 'custom';
export type DockEdge = 'left' | 'right' | 'top' | 'bottom';
export type SideDock = 'left' | 'right';

export const DEFAULT_GAMES_COL_ORDER = ['shared', 'coop_ai', 'challenges_bets'] as const;
export const DEFAULT_MUSIC_RIGHT_ORDER = ['listen_together', 'add_link', 'search'] as const;

export interface CustomThemeColors {
  bgDeep: string;
  bgSurface: string;
  bgElevated: string;
  border: string;
  textPrimary: string;
  accent: string;
  accentSecondary: string;
}

export const DEFAULT_CUSTOM_THEME_COLORS: CustomThemeColors = {
  bgDeep: '#141417',
  bgSurface: '#18181B',
  bgElevated: '#242429',
  border: '#2E2E34',
  textPrimary: '#F4F4F5',
  accent: '#84CC16',
  accentSecondary: '#FB923C',
};

export const DEFAULT_NAV_ORDER: TabId[] = ['chats', 'games', 'music', 'profile', 'settings'];

export type FontId =
  | 'pixelify'
  | 'jetbrains'
  | 'inter'
  | 'rubik'
  | 'press-start'
  | 'ibm-plex'
  | 'fira-code'
  | 'manrope'
  | 'russo-one'
  | 'comfortaa'
  | 'plus-jakarta'
  | 'outfit'
  | 'dm-sans';

export interface FontOption {
  id: FontId;
  name: string;
  label: string;
  cssFamily: string;
}

export const FONT_CATALOG: FontOption[] = [
  {
    id: 'pixelify',
    name: 'Pixelify Sans',
    label: 'Пиксельный (Pixelify)',
    cssFamily: "'Pixelify Sans', 'JetBrains Mono', monospace",
  },
  {
    id: 'jetbrains',
    name: 'JetBrains Mono',
    label: 'Терминал (JetBrains Mono)',
    cssFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
  },
  {
    id: 'inter',
    name: 'Inter',
    label: 'Чистый (Inter)',
    cssFamily: "'Inter', system-ui, -apple-system, sans-serif",
  },
  {
    id: 'rubik',
    name: 'Rubik',
    label: 'Хайп (Rubik)',
    cssFamily: "'Rubik', system-ui, sans-serif",
  },
  {
    id: 'press-start',
    name: 'Press Start 2P',
    label: 'Олдскул 8-бит (Press Start 2P)',
    cssFamily: "'Press Start 2P', 'JetBrains Mono', monospace",
  },
  {
    id: 'ibm-plex',
    name: 'IBM Plex Mono',
    label: 'Кибер-Консоль (IBM Plex Mono)',
    cssFamily: "'IBM Plex Mono', 'JetBrains Mono', monospace",
  },
  {
    id: 'fira-code',
    name: 'Fira Code',
    label: 'Кодер-Неон (Fira Code)',
    cssFamily: "'Fira Code', 'JetBrains Mono', monospace",
  },
  {
    id: 'manrope',
    name: 'Manrope',
    label: 'Премиум (Manrope)',
    cssFamily: "'Manrope', system-ui, sans-serif",
  },
  {
    id: 'russo-one',
    name: 'Russo One',
    label: 'Кибер-Удар (Russo One)',
    cssFamily: "'Russo One', 'Rubik', sans-serif",
  },
  {
    id: 'comfortaa',
    name: 'Comfortaa',
    label: 'Мягкий неон (Comfortaa)',
    cssFamily: "'Comfortaa', system-ui, sans-serif",
  },
  {
    id: 'plus-jakarta',
    name: 'Plus Jakarta Sans',
    label: 'Минимал (Plus Jakarta Sans)',
    cssFamily: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
  },
  {
    id: 'outfit',
    name: 'Outfit',
    label: 'Геометрия (Outfit)',
    cssFamily: "'Outfit', 'Inter', system-ui, sans-serif",
  },
  {
    id: 'dm-sans',
    name: 'DM Sans',
    label: 'Дискорд-чистый (DM Sans)',
    cssFamily: "'DM Sans', 'Inter', system-ui, sans-serif",
  },
];

export interface AppUserConfig {
  fontId: FontId;
  rememberMe: boolean;
  savedSession: SavedAuthSession | null;
  notificationSoundPreset: string;
  notificationSoundVolume: number;
  notificationCustomSoundUrl: string;
  buttonSoundPreset: string;
  buttonCustomSoundUrl: string;
  sendSoundPreset: string;
  sendCustomSoundUrl: string;
  receiveSoundPreset: string;
  receiveCustomSoundUrl: string;
  soundMasterVolume: number;
  desktopNotificationsEnabled: boolean;
  minimizeToTray: boolean;
  disableVisualAttacks: boolean;
  audioDucking: boolean;
  disabledEffectIds: string[];
  streamerMode: boolean;
  enableEntranceBanner: boolean;
  voiceInputDeviceId: string;
  voiceOutputDeviceId: string;
  voiceInputGain: number;
  overlayEnabled: boolean;
  overlayOpacity: number;
  overlayStyle: 'compact' | 'messenger';
  overlayShowAvatars: boolean;
  overlayShowEffects: boolean;
  autoDetectGame: boolean;
  visualizerPresetId: string;
  visualizerGlow: boolean;
  mediaKeysEnabled: boolean;
  mediaOsdOpacity: number;
  squareUi: boolean;
  uiThemeMode: UiThemeMode;
  customThemeColors: CustomThemeColors;
  titlebarGradient: boolean;
  musicDownloadDir: string;
  navOrder: TabId[];
  chatSidebarWidth: number;
  musicLibraryWidth: number;
  playerHeight: number;
  navDock: DockEdge;
  playerDock: DockEdge;
  chatSidebarDock: SideDock;
  musicSidebarDock: SideDock;
  settingsSidebarDock: SideDock;
  gamesColOrder: string[];
  musicRightOrder: string[];
  enableDragLayout: boolean;
  enableResizeLayout: boolean;
  uiStyle: UiStyleMode;
}

export const DEFAULT_APP_CONFIG: AppUserConfig = {
  fontId: 'pixelify',
  rememberMe: true,
  savedSession: null,
  notificationSoundPreset: 'terminal',
  notificationSoundVolume: 0.7,
  notificationCustomSoundUrl: '',
  buttonSoundPreset: 'soft_click',
  buttonCustomSoundUrl: '',
  sendSoundPreset: 'terminal',
  sendCustomSoundUrl: '',
  receiveSoundPreset: 'crystal',
  receiveCustomSoundUrl: '',
  soundMasterVolume: 0.7,
  desktopNotificationsEnabled: true,
  minimizeToTray: true,
  disableVisualAttacks: false,
  audioDucking: true,
  disabledEffectIds: [],
  streamerMode: false,
  enableEntranceBanner: true,
  voiceInputDeviceId: '',
  voiceOutputDeviceId: '',
  voiceInputGain: 1.0,
  overlayEnabled: true,
  overlayOpacity: 0.88,
  overlayStyle: 'messenger',
  overlayShowAvatars: true,
  overlayShowEffects: true,
  autoDetectGame: true,
  visualizerPresetId: 'multi_spectrum',
  visualizerGlow: true,
  mediaKeysEnabled: true,
  mediaOsdOpacity: 0.9,
  squareUi: false,
  uiThemeMode: 'dark',
  customThemeColors: { ...DEFAULT_CUSTOM_THEME_COLORS },
  titlebarGradient: false,
  musicDownloadDir: '',
  navOrder: [...DEFAULT_NAV_ORDER],
  chatSidebarWidth: 288,
  musicLibraryWidth: 384,
  playerHeight: 78,
  navDock: 'left',
  playerDock: 'bottom',
  chatSidebarDock: 'left',
  musicSidebarDock: 'left',
  settingsSidebarDock: 'left',
  gamesColOrder: [...DEFAULT_GAMES_COL_ORDER],
  musicRightOrder: [...DEFAULT_MUSIC_RIGHT_ORDER],
  enableDragLayout: true,
  enableResizeLayout: true,
  uiStyle: 'classic',
};

const APP_CONFIG_STORAGE_KEY = 'squadnet_app_config_v1';
const VALID_FONT_IDS = new Set<FontId>(FONT_CATALOG.map((f) => f.id));

function normalizeSavedSession(raw: unknown): SavedAuthSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as { access_token?: unknown; refresh_token?: unknown };
  if (
    typeof candidate.access_token === 'string' &&
    candidate.access_token.length > 0 &&
    typeof candidate.refresh_token === 'string' &&
    candidate.refresh_token.length > 0
  ) {
    return {
      access_token: candidate.access_token,
      refresh_token: candidate.refresh_token,
    };
  }
  return null;
}

export function normalizeAppConfig(raw: unknown): AppUserConfig {
  const input =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const fontId =
    typeof input.fontId === 'string' && VALID_FONT_IDS.has(input.fontId as FontId)
      ? (input.fontId as FontId)
      : DEFAULT_APP_CONFIG.fontId;

  const clampVol = (v: unknown, fallback: number) => {
    const n = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(1, Math.max(0, n));
  };

  return {
    fontId,
    rememberMe:
      typeof input.rememberMe === 'boolean' ? input.rememberMe : DEFAULT_APP_CONFIG.rememberMe,
    savedSession: normalizeSavedSession(input.savedSession),
    notificationSoundPreset:
      typeof input.notificationSoundPreset === 'string'
        ? input.notificationSoundPreset
        : DEFAULT_APP_CONFIG.notificationSoundPreset,
    notificationSoundVolume: clampVol(
      input.notificationSoundVolume,
      DEFAULT_APP_CONFIG.notificationSoundVolume,
    ),
    notificationCustomSoundUrl:
      typeof input.notificationCustomSoundUrl === 'string'
        ? input.notificationCustomSoundUrl
        : DEFAULT_APP_CONFIG.notificationCustomSoundUrl,
    buttonSoundPreset:
      typeof input.buttonSoundPreset === 'string'
        ? input.buttonSoundPreset
        : DEFAULT_APP_CONFIG.buttonSoundPreset,
    buttonCustomSoundUrl:
      typeof input.buttonCustomSoundUrl === 'string'
        ? input.buttonCustomSoundUrl
        : DEFAULT_APP_CONFIG.buttonCustomSoundUrl,
    sendSoundPreset:
      typeof input.sendSoundPreset === 'string'
        ? input.sendSoundPreset
        : DEFAULT_APP_CONFIG.sendSoundPreset,
    sendCustomSoundUrl:
      typeof input.sendCustomSoundUrl === 'string'
        ? input.sendCustomSoundUrl
        : DEFAULT_APP_CONFIG.sendCustomSoundUrl,
    receiveSoundPreset:
      typeof input.receiveSoundPreset === 'string'
        ? input.receiveSoundPreset
        : DEFAULT_APP_CONFIG.receiveSoundPreset,
    receiveCustomSoundUrl:
      typeof input.receiveCustomSoundUrl === 'string'
        ? input.receiveCustomSoundUrl
        : DEFAULT_APP_CONFIG.receiveCustomSoundUrl,
    soundMasterVolume: clampVol(input.soundMasterVolume, DEFAULT_APP_CONFIG.soundMasterVolume),
    desktopNotificationsEnabled:
      typeof input.desktopNotificationsEnabled === 'boolean'
        ? input.desktopNotificationsEnabled
        : DEFAULT_APP_CONFIG.desktopNotificationsEnabled,
    minimizeToTray:
      typeof input.minimizeToTray === 'boolean'
        ? input.minimizeToTray
        : DEFAULT_APP_CONFIG.minimizeToTray,
    disableVisualAttacks:
      typeof input.disableVisualAttacks === 'boolean'
        ? input.disableVisualAttacks
        : DEFAULT_APP_CONFIG.disableVisualAttacks,
    audioDucking:
      typeof input.audioDucking === 'boolean'
        ? input.audioDucking
        : DEFAULT_APP_CONFIG.audioDucking,
    disabledEffectIds: Array.isArray(input.disabledEffectIds)
      ? input.disabledEffectIds.filter((id): id is string => typeof id === 'string')
      : [...DEFAULT_APP_CONFIG.disabledEffectIds],
    streamerMode:
      typeof input.streamerMode === 'boolean'
        ? input.streamerMode
        : DEFAULT_APP_CONFIG.streamerMode,
    enableEntranceBanner:
      typeof input.enableEntranceBanner === 'boolean'
        ? input.enableEntranceBanner
        : DEFAULT_APP_CONFIG.enableEntranceBanner,
    voiceInputDeviceId:
      typeof input.voiceInputDeviceId === 'string'
        ? input.voiceInputDeviceId
        : DEFAULT_APP_CONFIG.voiceInputDeviceId,
    voiceOutputDeviceId:
      typeof input.voiceOutputDeviceId === 'string'
        ? input.voiceOutputDeviceId
        : DEFAULT_APP_CONFIG.voiceOutputDeviceId,
    voiceInputGain:
      typeof input.voiceInputGain === 'number' && Number.isFinite(input.voiceInputGain)
        ? Math.min(3, Math.max(0, input.voiceInputGain))
        : DEFAULT_APP_CONFIG.voiceInputGain,
    overlayEnabled:
      typeof input.overlayEnabled === 'boolean'
        ? input.overlayEnabled
        : DEFAULT_APP_CONFIG.overlayEnabled,
    overlayOpacity: Math.min(
      1,
      Math.max(0.15, clampVol(input.overlayOpacity, DEFAULT_APP_CONFIG.overlayOpacity)),
    ),
    overlayStyle:
      input.overlayStyle === 'compact' || input.overlayStyle === 'messenger'
        ? input.overlayStyle
        : DEFAULT_APP_CONFIG.overlayStyle,
    overlayShowAvatars:
      typeof input.overlayShowAvatars === 'boolean'
        ? input.overlayShowAvatars
        : DEFAULT_APP_CONFIG.overlayShowAvatars,
    overlayShowEffects:
      typeof input.overlayShowEffects === 'boolean'
        ? input.overlayShowEffects
        : DEFAULT_APP_CONFIG.overlayShowEffects,
    autoDetectGame:
      typeof input.autoDetectGame === 'boolean'
        ? input.autoDetectGame
        : DEFAULT_APP_CONFIG.autoDetectGame,
    visualizerPresetId:
      typeof input.visualizerPresetId === 'string'
        ? input.visualizerPresetId
        : DEFAULT_APP_CONFIG.visualizerPresetId,
    visualizerGlow:
      typeof input.visualizerGlow === 'boolean'
        ? input.visualizerGlow
        : DEFAULT_APP_CONFIG.visualizerGlow,
    mediaKeysEnabled:
      typeof input.mediaKeysEnabled === 'boolean'
        ? input.mediaKeysEnabled
        : DEFAULT_APP_CONFIG.mediaKeysEnabled,
    mediaOsdOpacity: Math.min(
      1,
      Math.max(0.15, clampVol(input.mediaOsdOpacity, DEFAULT_APP_CONFIG.mediaOsdOpacity)),
    ),
    squareUi:
      typeof input.squareUi === 'boolean'
        ? input.squareUi
        : DEFAULT_APP_CONFIG.squareUi,
    uiThemeMode:
      input.uiThemeMode === 'light' || input.uiThemeMode === 'custom'
        ? input.uiThemeMode
        : 'dark',
    customThemeColors: (() => {
      const c = (input.customThemeColors && typeof input.customThemeColors === 'object'
        ? input.customThemeColors
        : {}) as Partial<CustomThemeColors>;
      const hexOr = (val: unknown, fb: string) =>
        typeof val === 'string' && /^#[0-9A-Fa-f]{6}$/.test(val.trim()) ? val.trim() : fb;
      return {
        bgDeep: hexOr(c.bgDeep, DEFAULT_CUSTOM_THEME_COLORS.bgDeep),
        bgSurface: hexOr(c.bgSurface, DEFAULT_CUSTOM_THEME_COLORS.bgSurface),
        bgElevated: hexOr(c.bgElevated, DEFAULT_CUSTOM_THEME_COLORS.bgElevated),
        border: hexOr(c.border, DEFAULT_CUSTOM_THEME_COLORS.border),
        textPrimary: hexOr(c.textPrimary, DEFAULT_CUSTOM_THEME_COLORS.textPrimary),
        accent: hexOr(c.accent, DEFAULT_CUSTOM_THEME_COLORS.accent),
        accentSecondary: hexOr(c.accentSecondary, DEFAULT_CUSTOM_THEME_COLORS.accentSecondary),
      };
    })(),
    titlebarGradient:
      typeof input.titlebarGradient === 'boolean'
        ? input.titlebarGradient
        : DEFAULT_APP_CONFIG.titlebarGradient,
    musicDownloadDir:
      typeof input.musicDownloadDir === 'string' ? input.musicDownloadDir.trim() : '',
    navOrder: (() => {
      if (!Array.isArray(input.navOrder)) return [...DEFAULT_NAV_ORDER];
      const validSet = new Set<TabId>(DEFAULT_NAV_ORDER);
      const filtered = input.navOrder.filter(
        (t): t is TabId => typeof t === 'string' && validSet.has(t as TabId),
      );
      const unique = Array.from(new Set(filtered));
      for (const tab of DEFAULT_NAV_ORDER) {
        if (!unique.includes(tab)) unique.push(tab);
      }
      return unique;
    })(),
    chatSidebarWidth:
      typeof input.chatSidebarWidth === 'number' && Number.isFinite(input.chatSidebarWidth)
        ? Math.min(460, Math.max(220, Math.round(input.chatSidebarWidth)))
        : DEFAULT_APP_CONFIG.chatSidebarWidth,
    musicLibraryWidth:
      typeof input.musicLibraryWidth === 'number' && Number.isFinite(input.musicLibraryWidth)
        ? Math.min(620, Math.max(260, Math.round(input.musicLibraryWidth)))
        : DEFAULT_APP_CONFIG.musicLibraryWidth,
    playerHeight:
      typeof input.playerHeight === 'number' && Number.isFinite(input.playerHeight)
        ? Math.min(150, Math.max(68, Math.round(input.playerHeight)))
        : DEFAULT_APP_CONFIG.playerHeight,
    navDock:
      input.navDock === 'right' || input.navDock === 'top' || input.navDock === 'bottom'
        ? input.navDock
        : 'left',
    playerDock:
      input.playerDock === 'top' || input.playerDock === 'left' || input.playerDock === 'right'
        ? input.playerDock
        : 'bottom',
    chatSidebarDock: input.chatSidebarDock === 'right' ? 'right' : 'left',
    musicSidebarDock: input.musicSidebarDock === 'right' ? 'right' : 'left',
    settingsSidebarDock: input.settingsSidebarDock === 'right' ? 'right' : 'left',
    gamesColOrder: (() => {
      const def = [...DEFAULT_GAMES_COL_ORDER];
      if (!Array.isArray(input.gamesColOrder)) return def;
      const valid = new Set<string>(def);
      const unique = Array.from(new Set(input.gamesColOrder.filter((x): x is string => typeof x === 'string' && valid.has(x))));
      for (const k of def) if (!unique.includes(k)) unique.push(k);
      return unique;
    })(),
    musicRightOrder: (() => {
      const def = [...DEFAULT_MUSIC_RIGHT_ORDER];
      if (!Array.isArray(input.musicRightOrder)) return def;
      const valid = new Set<string>(def);
      const unique = Array.from(new Set(input.musicRightOrder.filter((x): x is string => typeof x === 'string' && valid.has(x))));
      for (const k of def) if (!unique.includes(k)) unique.push(k);
      return unique;
    })(),
    enableDragLayout:
      typeof input.enableDragLayout === 'boolean'
        ? input.enableDragLayout
        : DEFAULT_APP_CONFIG.enableDragLayout,
    enableResizeLayout:
      typeof input.enableResizeLayout === 'boolean'
        ? input.enableResizeLayout
        : DEFAULT_APP_CONFIG.enableResizeLayout,
    uiStyle: input.uiStyle === 'minimal' ? 'minimal' : 'classic',
  };
}

function readLocalConfig(): AppUserConfig {
  try {
    const raw = localStorage.getItem(APP_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APP_CONFIG };
    return normalizeAppConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_APP_CONFIG };
  }
}

function writeLocalConfig(config: AppUserConfig): void {
  try {
    localStorage.setItem(APP_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage errors
  }
}

export function getFontOption(fontId: string): FontOption {
  return FONT_CATALOG.find((f) => f.id === fontId) ?? FONT_CATALOG[0];
}

export function applyFont(fontId: FontId): FontOption {
  const option = getFontOption(fontId);
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--font-ui', option.cssFamily);
  }
  return option;
}

export function applySquareUi(enabled: boolean): void {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('squad-square-ui', enabled);
  }
}

export function applyUiStyle(style: UiStyleMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('squad-style-minimal', style === 'minimal');
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (favicon) {
      favicon.href = style === 'minimal' ? '/icon-minimal.png' : '/icon.png';
    }
  }
  if (typeof window !== 'undefined') {
    void window.squadElectron?.setStyleIcon?.(style);
  }
}

export function applyUiTheme(
  mode: UiThemeMode,
  customColors: CustomThemeColors = DEFAULT_CUSTOM_THEME_COLORS,
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.remove('squad-theme-light', 'squad-theme-custom');

  if (mode === 'light') {
    root.classList.add('squad-theme-light');
    root.style.setProperty('--bg-deep', '#F4F4F5');
    root.style.setProperty('--bg-surface', '#FFFFFF');
    root.style.setProperty('--bg-elevated', '#E4E4E7');
    root.style.setProperty('--border-subtle', '#D4D4D8');
    root.style.setProperty('--text-primary', '#18181B');
    root.style.setProperty('--text-secondary', '#52525B');
    root.style.setProperty('--accent-lime', '#65A30D');
    root.style.setProperty('--accent-orange', '#EA580C');
  } else if (mode === 'custom') {
    root.classList.add('squad-theme-custom');
    root.style.setProperty('--bg-deep', customColors.bgDeep);
    root.style.setProperty('--bg-surface', customColors.bgSurface);
    root.style.setProperty('--bg-elevated', customColors.bgElevated);
    root.style.setProperty('--border-subtle', customColors.border);
    root.style.setProperty('--text-primary', customColors.textPrimary);
    root.style.setProperty('--text-secondary', '#A1A1AA');
    root.style.setProperty('--accent-lime', customColors.accent);
    root.style.setProperty('--accent-orange', customColors.accentSecondary);
  } else {
    root.style.removeProperty('--bg-deep');
    root.style.removeProperty('--bg-surface');
    root.style.removeProperty('--bg-elevated');
    root.style.removeProperty('--border-subtle');
    root.style.removeProperty('--text-primary');
    root.style.removeProperty('--text-secondary');
    root.style.removeProperty('--accent-lime');
    root.style.removeProperty('--accent-orange');
  }
}

export function getAppConfig(): AppUserConfig {
  return readLocalConfig();
}

export async function loadAppConfig(): Promise<AppUserConfig> {
  const local = readLocalConfig();
  const electronApi = typeof window !== 'undefined' ? window.squadElectron : undefined;
  if (electronApi?.getConfig) {
    try {
      const remote = await electronApi.getConfig();
      const merged = normalizeAppConfig({ ...local, ...remote });
      writeLocalConfig(merged);
      return merged;
    } catch {
      return local;
    }
  }
  return local;
}

export async function saveAppConfig(patch: Partial<AppUserConfig>): Promise<AppUserConfig> {
  const current = readLocalConfig();
  const next = normalizeAppConfig({ ...current, ...patch });
  writeLocalConfig(next);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('squad:app-config-changed', { detail: next }));
  }

  const electronApi = typeof window !== 'undefined' ? window.squadElectron : undefined;
  if (electronApi?.setConfig) {
    try {
      await electronApi.setConfig(patch as Record<string, unknown>);
    } catch {
      // Ignore Electron IPC error, localStorage cache is already updated
    }
  }
  return next;
}

export async function getSavedSession(): Promise<SavedAuthSession | null> {
  const electronApi = typeof window !== 'undefined' ? window.squadElectron : undefined;
  if (electronApi?.getSavedSession) {
    try {
      const remote = normalizeSavedSession(await electronApi.getSavedSession());
      if (remote) return remote;
    } catch {
      // Fall back to local config
    }
  }
  return readLocalConfig().savedSession;
}

export async function saveAuthSession(session: SavedAuthSession | null): Promise<void> {
  const normalized = normalizeSavedSession(session);
  await saveAppConfig({ savedSession: normalized });

  const electronApi = typeof window !== 'undefined' ? window.squadElectron : undefined;
  if (electronApi?.setSavedSession) {
    try {
      await electronApi.setSavedSession(normalized);
    } catch {
      // Ignore Electron IPC error
    }
  }
}

export async function clearAuthSession(): Promise<void> {
  await saveAppConfig({ savedSession: null });

  const electronApi = typeof window !== 'undefined' ? window.squadElectron : undefined;
  if (electronApi?.clearSavedSession) {
    try {
      await electronApi.clearSavedSession();
    } catch {
      // Ignore Electron IPC error
    }
  }
}
