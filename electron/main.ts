import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  protocol,
  screen,
  session,
  shell,
  Tray,
} from 'electron';
import { autoUpdater } from 'electron-updater';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { registerMusicIpc, registerMusicProtocol } from './musicStreamer';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'squad-audio',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
    },
  },
]);

const appState = app as typeof app & { isQuitting?: boolean };
appState.isQuitting = false;

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let osdWindow: BrowserWindow | null = null;
let osdTimer: ReturnType<typeof setTimeout> | null = null;
let tray: Tray | null = null;
let trayIcon: Electron.NativeImage | null = null;
let minimizeToTrayEnabled = true;
let mediaKeysEnabled = true;
let mediaOsdOpacity = 0.9;
let trayTrackInfo: { title: string; artist: string; isPlaying: boolean } | null = null;

autoUpdater.autoDownload = false;

function sendUpdaterStatus(payload: {
  status: 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'error';
  version?: string;
  progress?: number;
  error?: string;
}): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updater:status', payload);
  }
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

async function checkGithubLatestReleaseFallback(
  currentVersion: string,
): Promise<{ available: boolean; version?: string; downloadUrl?: string; error?: string }> {
  try {
    const res = await fetch('https://api.github.com/repos/AllerTT/squad-net/releases/latest', {
      signal: AbortSignal.timeout(8000),
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'SQUAD_NET-Client',
      },
    });
    if (!res.ok) {
      return { available: false, error: `GitHub HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };
    const latestVer = (data.tag_name ?? '').replace(/^v/i, '').trim();
    if (!latestVer || compareSemver(latestVer, currentVersion) <= 0) {
      return { available: false, version: currentVersion };
    }
    const assets = data.assets ?? [];
    const preferred =
      process.platform === 'win32'
        ? assets.find((a) => /\.exe$/i.test(a.name ?? ''))
        : assets.find((a) => /\.AppImage$/i.test(a.name ?? '')) ??
          assets.find((a) => /\.deb$/i.test(a.name ?? ''));
    return {
      available: true,
      version: latestVer,
      downloadUrl: preferred?.browser_download_url || data.html_url,
    };
  } catch (err) {
    return {
      available: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function setupAutoUpdater(): void {
  autoUpdater.on('checking-for-update', () => {
    sendUpdaterStatus({ status: 'checking' });
  });

  autoUpdater.on('update-available', (info) => {
    sendUpdaterStatus({ status: 'available', version: info.version });
  });

  autoUpdater.on('update-not-available', (info) => {
    sendUpdaterStatus({ status: 'up-to-date', version: info.version });
  });

  autoUpdater.on('download-progress', (progressObj) => {
    sendUpdaterStatus({
      status: 'downloading',
      progress: Math.round(progressObj.percent),
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    sendUpdaterStatus({ status: 'downloaded', version: info.version });
  });

  autoUpdater.on('error', (err) => {
    sendUpdaterStatus({
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
    });
  });

  ipcMain.handle('updater:check', async () => {
    if (!app.isPackaged) {
      return { available: false };
    }
    const currentVersion = app.getVersion();
    try {
      const result = await autoUpdater.checkForUpdates();
      const version = result?.updateInfo?.version;
      if (version && compareSemver(version, currentVersion) > 0) {
        return { available: true, version };
      }
    } catch {
      // Fallback to GitHub Releases API when latest.yml is absent
    }
    return await checkGithubLatestReleaseFallback(currentVersion);
  });

  ipcMain.handle('updater:download', async () => {
    if (!app.isPackaged) {
      return { ok: false, error: 'Auto-update is disabled in dev mode' };
    }
    try {
      sendUpdaterStatus({ status: 'downloading', progress: 0 });
      await autoUpdater.downloadUpdate();
      return { ok: true };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      sendUpdaterStatus({ status: 'error', error });
      return { ok: false, error };
    }
  });

  ipcMain.handle('updater:install', () => {
    if (!app.isPackaged) {
      return;
    }
    appState.isQuitting = true;
    autoUpdater.quitAndInstall();
  });
}

function getConfigFilePath(): string {
  return path.join(app.getPath('userData'), 'squadnet-config.json');
}

function readConfigFile(): Record<string, unknown> {
  try {
    const raw = fs.readFileSync(getConfigFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function writeConfigFile(config: Record<string, unknown>): Record<string, unknown> {
  const filePath = getConfigFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(config, null, 2), 'utf8');
  return config;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function loadStyleIconImage(style: 'classic' | 'minimal'): Electron.NativeImage | null {
  const filename = style === 'minimal' ? 'icon-minimal.png' : 'icon.png';
  const candidates = [
    path.join(__dirname, `../dist/${filename}`),
    path.join(__dirname, `../build/${filename}`),
    path.join(__dirname, `../public/${filename}`),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const img = nativeImage.createFromPath(p);
        if (!img.isEmpty()) return img;
      }
    } catch {
      // Ignore icon read error and fall back
    }
  }
  return style === 'minimal' ? loadAppIconImage() : null;
}

function loadAppIconImage(): Electron.NativeImage | null {
  const candidates = [
    path.join(__dirname, '../dist/icon.png'),
    path.join(__dirname, '../build/icon.png'),
    path.join(__dirname, '../public/icon.png'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const img = nativeImage.createFromPath(p);
        if (!img.isEmpty()) return img;
      }
    } catch {
      // Ignore icon read error and fall back
    }
  }
  return null;
}

function createRetroTrayIcon(): Electron.NativeImage {
  const appImg = loadAppIconImage();
  if (appImg) {
    return process.platform === 'win32' ? appImg.resize({ width: 32, height: 32 }) : appImg;
  }
  const size = 16;
  const raw = Buffer.alloc(size * (1 + size * 4));

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      const isBorder = x === 0 || y === 0 || x === size - 1 || y === size - 1;
      const isCross =
        (x >= 5 && x <= 10 && (y === 4 || y === 7 || y === 11)) ||
        (x === 5 && y >= 4 && y <= 7) ||
        (x === 10 && y >= 7 && y <= 11);

      if (isBorder || isCross) {
        // Retro lime #84CC16
        raw[px] = 0x84;
        raw[px + 1] = 0xcc;
        raw[px + 2] = 0x16;
        raw[px + 3] = 0xff;
      } else {
        // Dark terminal #141417
        raw[px] = 0x14;
        raw[px + 1] = 0x14;
        raw[px + 2] = 0x17;
        raw[px + 3] = 0xff;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  const dataUrl = `data:image/png;base64,${png.toString('base64')}`;
  return nativeImage.createFromDataURL(dataUrl);
}

function showMainWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function rebuildTrayMenu(): void {
  if (!tray) return;
  if (trayTrackInfo) {
    tray.setToolTip(`SQUAD_NET // ${trayTrackInfo.artist} — ${trayTrackInfo.title}`);
  } else {
    tray.setToolTip('SQUAD_NET');
  }

  const template: Electron.MenuItemConstructorOptions[] = [];
  if (trayTrackInfo) {
    template.push(
      {
        label: `🎵 ${trayTrackInfo.artist} — ${trayTrackInfo.title}`,
        enabled: false,
      },
      {
        label: trayTrackInfo.isPlaying ? '⏸ Пауза' : '▶ Продолжить',
        click: () => mainWindow?.webContents.send('player:command', 'toggle'),
      },
      {
        label: '⏭ Следующий трек',
        click: () => mainWindow?.webContents.send('player:command', 'next'),
      },
      {
        label: '⏮ Предыдущий трек',
        click: () => mainWindow?.webContents.send('player:command', 'prev'),
      },
      { type: 'separator' },
    );
  }

  template.push(
    {
      label: 'Открыть SQUAD_NET',
      click: () => {
        showMainWindow();
      },
    },
    { type: 'separator' },
    {
      label: 'Выход',
      click: () => {
        appState.isQuitting = true;
        app.quit();
      },
    },
  );
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function createTray(): void {
  if (tray) return;
  trayIcon = createRetroTrayIcon();
  tray = new Tray(trayIcon);
  rebuildTrayMenu();
  tray.on('click', () => {
    showMainWindow();
  });
  tray.on('double-click', () => {
    showMainWindow();
  });
}

function createWindow(): void {
  const appIcon = loadAppIconImage();
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    frame: false,
    show: false,
    icon: appIcon ?? undefined,
    backgroundColor: '#141417',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.reload();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (frameName === 'squad-screen-popout' || url === 'about:blank') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 960,
          height: 540,
          minWidth: 420,
          minHeight: 260,
          frame: true,
          autoHideMenuBar: true,
          backgroundColor: '#141417',
          title: 'SQUAD_NET // Демонстрация экрана',
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
          },
        },
      };
    }
    return { action: 'deny' };
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('close', (event) => {
    if (!appState.isQuitting && minimizeToTrayEnabled) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.on('window:minimize', () => {
  mainWindow?.minimize();
});

ipcMain.on('window:maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

ipcMain.on('window:close', () => {
  mainWindow?.close();
});

ipcMain.on('app:set-minimize-to-tray', (_event, enabled: boolean) => {
  minimizeToTrayEnabled = Boolean(enabled);
});

ipcMain.handle('app:notify', (_event, payload: { title?: string; body?: string }) => {
  if (!Notification.isSupported()) {
    return { ok: false };
  }
  const notif = new Notification({
    title: payload?.title || 'SQUAD_NET',
    body: payload?.body || '',
    icon: trayIcon ?? undefined,
  });
  notif.on('click', () => {
    showMainWindow();
  });
  notif.show();
  return { ok: true };
});

ipcMain.handle('config:get', () => {
  return readConfigFile();
});

ipcMain.handle('config:set', (_event, patch: unknown) => {
  const current = readConfigFile();
  const safePatch =
    patch && typeof patch === 'object' && !Array.isArray(patch)
      ? (patch as Record<string, unknown>)
      : {};
  const next = { ...current, ...safePatch };
  if (typeof next.minimizeToTray === 'boolean') {
    minimizeToTrayEnabled = next.minimizeToTray;
  }
  return writeConfigFile(next);
});

ipcMain.handle('auth:getSession', () => {
  const config = readConfigFile();
  const saved = config.savedSession;
  if (
    saved &&
    typeof saved === 'object' &&
    typeof (saved as { access_token?: unknown }).access_token === 'string' &&
    typeof (saved as { refresh_token?: unknown }).refresh_token === 'string'
  ) {
    return saved;
  }
  return null;
});

ipcMain.handle(
  'auth:setSession',
  (_event, session: { access_token: string; refresh_token: string } | null) => {
    const current = readConfigFile();
    const next = {
      ...current,
      savedSession: session ?? null,
    };
    writeConfigFile(next);
    return { ok: true };
  },
);

ipcMain.handle('auth:clearSession', () => {
  const current = readConfigFile();
  writeConfigFile({ ...current, savedSession: null });
  return { ok: true };
});

ipcMain.handle('shell:openExternal', async (_event, url: string) => {
  try {
    const parsed = new URL(String(url));
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false };
    }
    await shell.openExternal(parsed.toString());
    return { ok: true };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle('file:pickAudio', async () => {
  const options: Electron.OpenDialogOptions = {
    properties: ['openFile'],
    filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac'] }],
  };
  const res = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);
  if (res.canceled || res.filePaths.length === 0) {
    return { canceled: true };
  }
  const filePath = res.filePaths[0];
  let fileUrl = pathToFileURL(filePath).href;
  try {
    const stat = await fs.promises.stat(filePath);
    if (stat.size <= 2 * 1024 * 1024) {
      const ext = path.extname(filePath).slice(1).toLowerCase() || 'mpeg';
      const mimeExt = ext === 'mp3' ? 'mpeg' : ext === 'm4a' ? 'mp4' : ext;
      const buf = await fs.promises.readFile(filePath);
      fileUrl = `data:audio/${mimeExt};base64,${buf.toString('base64')}`;
    }
  } catch {
    // Fallback to file:// URL if read fails
  }
  return {
    canceled: false,
    filePath,
    fileUrl,
  };
});

ipcMain.handle('voice:getScreenSources', async () => {
  const sources = await desktopCapturer.getSources({
    types: ['window', 'screen'],
    thumbnailSize: { width: 320, height: 180 },
  });
  return sources.map((source) => ({
    id: source.id,
    name: source.name,
    thumbnailDataUrl: source.thumbnail.toDataURL(),
    kind: (source.id.startsWith('screen:') ? 'screen' : 'window') as 'screen' | 'window',
  }));
});

interface OverlayMember {
  userId: string;
  handle: string;
  avatarUrl?: string | null;
  isSpeaking: boolean;
  isMuted: boolean;
  isDeafened: boolean;
  isScreenSharing: boolean;
}

interface OverlayPayload {
  roomName: string;
  members: OverlayMember[];
  config: {
    enabled: boolean;
    opacity: number;
    style: 'compact' | 'messenger';
    showAvatars: boolean;
    showEffects: boolean;
  };
  uiStyle?: 'classic' | 'minimal';
}

function escapeOverlayHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildOverlayBodyHtml(payload: OverlayPayload): string {
  const { roomName, members, config, uiStyle = 'classic' } = payload;
  const isCompact = config.style === 'compact';
  const alpha = Math.max(0.15, Math.min(1, Number(config.opacity) || 0.88));

  if (uiStyle !== 'minimal') {
    const rows = members
      .slice(0, 8)
      .map((m) => {
        const speakGlow =
          config.showEffects && m.isSpeaking
            ? 'box-shadow: 0 0 10px rgba(132,204,22,0.55); border-color: #84CC16;'
            : 'border-color: #2E2E34;';
        const dotColor = m.isSpeaking
          ? '#84CC16'
          : m.isDeafened
            ? '#EF4444'
            : m.isMuted
              ? '#FB923C'
              : '#52525B';
        const avatarHtml = config.showAvatars
          ? m.avatarUrl
            ? `<img src="${escapeOverlayHtml(m.avatarUrl)}" style="width:${isCompact ? 18 : 24}px;height:${isCompact ? 18 : 24}px;object-fit:cover;border:1px solid #2E2E34;" />`
            : `<div style="width:${isCompact ? 18 : 24}px;height:${isCompact ? 18 : 24}px;background:#18181B;border:1px solid #2E2E34;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;color:#84CC16;">${escapeOverlayHtml(m.handle.slice(0, 2).toUpperCase())}</div>`
          : '';
        const badges = [
          m.isScreenSharing ? '<span style="color:#FB923C;">[LIVE]</span>' : '',
          m.isDeafened ? '<span style="color:#EF4444;">[DEAF]</span>' : m.isMuted ? '<span style="color:#FB923C;">[MUTE]</span>' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:${isCompact ? '3px 6px' : '5px 8px'};background:rgba(24,24,27,0.92);border:1px solid #2E2E34;${speakGlow}">
          <div style="display:flex;align-items:center;gap:6px;min-width:0;">
            <span style="width:6px;height:6px;border-radius:9999px;background:${dotColor};flex-shrink:0;"></span>
            ${avatarHtml}
            <span style="font-size:${isCompact ? '11px' : '12px'};font-weight:${m.isSpeaking ? '800' : '600'};color:${m.isSpeaking ? '#84CC16' : '#F4F4F5'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">@${escapeOverlayHtml(m.handle)}</span>
          </div>
          <div style="font-size:9px;font-weight:700;flex-shrink:0;">${badges}</div>
        </div>`;
      })
      .join('');

    const headerHtml = isCompact
      ? ''
      : `<div style="display:flex;align-items:center;justify-content:space-between;padding:4px 8px;background:rgba(30,30,34,0.96);border-bottom:1px solid #2E2E34;font-size:10px;font-weight:700;color:#84CC16;letter-spacing:0.06em;">
          <span>SQUAD_NET // #${escapeOverlayHtml(roomName)}</span>
          <span>${members.length}</span>
        </div>`;

    return `<div style="opacity:${alpha};font-family:Consolas,monospace;background:rgba(20,20,23,0.92);border:1px solid ${config.showEffects ? 'rgba(132,204,22,0.55)' : '#2E2E34'};overflow:hidden;">
      ${headerHtml}
      <div style="padding:${isCompact ? '4px' : '6px'};display:flex;flex-direction:column;gap:4px;">
        ${rows}
      </div>
    </div>`;
  }

  const rows = members
    .slice(0, 8)
    .map((m) => {
      const speakBorder =
        config.showEffects && m.isSpeaking
          ? 'box-shadow: 0 0 0 2px #23A55A;'
          : '';
      const dotColor = m.isSpeaking
        ? '#23A55A'
        : m.isDeafened
          ? '#F23F43'
          : m.isMuted
            ? '#F0B232'
            : '#80848E';
      const avatarSize = isCompact ? 22 : 26;
      const avatarHtml = config.showAvatars
        ? m.avatarUrl
          ? `<img src="${escapeOverlayHtml(m.avatarUrl)}" style="width:${avatarSize}px;height:${avatarSize}px;border-radius:9999px;object-fit:cover;flex-shrink:0;${speakBorder}" />`
          : `<div style="width:${avatarSize}px;height:${avatarSize}px;border-radius:9999px;background:#5865F2;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:#FFFFFF;flex-shrink:0;${speakBorder}">${escapeOverlayHtml(m.handle.slice(0, 2).toUpperCase())}</div>`
        : `<span style="width:8px;height:8px;border-radius:9999px;background:${dotColor};flex-shrink:0;"></span>`;
      const liveBadge = m.isScreenSharing
        ? '<span style="background:#DA373C;color:#FFFFFF;font-size:9px;font-weight:800;padding:1px 6px;border-radius:9999px;letter-spacing:0.04em;">В ЭФИРЕ</span>'
        : '';
      const muteBadge = m.isDeafened
        ? '<span style="color:#F23F43;font-size:10px;font-weight:700;" title="Звук выкл">🔇</span>'
        : m.isMuted
          ? '<span style="color:#F0B232;font-size:10px;font-weight:700;" title="Микрофон выкл">🎙✕</span>'
          : '';

      return `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:${isCompact ? '4px 8px' : '5px 8px'};border-radius:8px;background:${m.isSpeaking ? 'rgba(35,165,90,0.14)' : 'rgba(30,31,34,0.78)'};">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;">
          ${avatarHtml}
          <span style="font-size:${isCompact ? '12px' : '13px'};font-weight:${m.isSpeaking ? '700' : '500'};color:${m.isSpeaking ? '#FFFFFF' : '#DBDEE1'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeOverlayHtml(m.handle)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">${liveBadge}${muteBadge}</div>
      </div>`;
    })
    .join('');

  const headerHtml = isCompact
    ? ''
    : `<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 10px 4px;font-size:11px;font-weight:700;color:#949BA4;letter-spacing:0.03em;">
        <span>🔊 ${escapeOverlayHtml(roomName)}</span>
        <span>${members.length}</span>
      </div>`;

  return `<div style="opacity:${alpha};font-family:'Segoe UI',system-ui,sans-serif;background:rgba(17,18,20,0.9);border:1px solid rgba(255,255,255,0.08);border-radius:12px;overflow:hidden;backdrop-filter:blur(8px);">
    ${headerHtml}
    <div style="padding:${isCompact ? '5px' : '6px'};display:flex;flex-direction:column;gap:4px;">
      ${rows}
    </div>
  </div>`;
}

function hideOverlayWindow(): void {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.hide();
  }
}

ipcMain.handle('overlay:hide', () => {
  hideOverlayWindow();
  return { ok: true };
});

ipcMain.handle('overlay:update', async (_event, payload: OverlayPayload) => {
  if (!payload?.config?.enabled || !payload.members || payload.members.length === 0) {
    hideOverlayWindow();
    return { ok: true };
  }

  const isCompact = payload.config.style === 'compact';
  const width = isCompact ? 236 : 286;
  const rowHeight = isCompact ? 28 : 38;
  const headerHeight = isCompact ? 8 : 32;
  const visibleCount = Math.min(8, payload.members.length);
  const height = Math.min(420, headerHeight + visibleCount * rowHeight + 12);

  const { workArea } = screen.getPrimaryDisplay();
  const x = Math.round(workArea.x + workArea.width - width - 16);
  const y = Math.round(workArea.y + workArea.height - height - 16);

  if (!overlayWindow || overlayWindow.isDestroyed()) {
    overlayWindow = new BrowserWindow({
      width,
      height,
      x,
      y,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable: false,
      resizable: false,
      hasShadow: false,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    overlayWindow.setIgnoreMouseEvents(true, { forward: true });
    await overlayWindow.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          '<!doctype html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden;"><div id="root"></div></body></html>',
        ),
    );
    overlayWindow.on('closed', () => {
      overlayWindow = null;
    });
  } else {
    overlayWindow.setBounds({ x, y, width, height });
  }

  const html = buildOverlayBodyHtml(payload);
  await overlayWindow.webContents.executeJavaScript(
    `document.getElementById('root').innerHTML = ${JSON.stringify(html)};`,
  );
  if (!overlayWindow.isVisible()) {
    overlayWindow.showInactive();
  }
  return { ok: true };
});

const KNOWN_GAMES: Array<{ match: RegExp; name: string }> = [
  { match: /\bdota2(\.exe)?\b/i, name: 'Dota 2' },
  { match: /\bcs2(\.exe)?\b/i, name: 'Counter-Strike 2' },
  { match: /\bfortniteclient/i, name: 'Fortnite' },
  { match: /\bterraria(\.exe)?\b/i, name: 'Terraria' },
  { match: /\bminecraft/i, name: 'Minecraft' },
  { match: /\blethal company(\.exe)?\b/i, name: 'Lethal Company' },
  { match: /\brepo(\.exe)?\b/i, name: 'R.E.P.O.' },
  { match: /\bpeak(\.exe)?\b/i, name: 'PEAK' },
  { match: /\bvalheim(\.exe)?\b/i, name: 'Valheim' },
  { match: /\brustclient(\.exe)?\b|\brust(\.exe)?\b/i, name: 'Rust' },
  { match: /\br5apex(\.exe)?\b/i, name: 'Apex Legends' },
  { match: /\bgta5(\.exe)?\b/i, name: 'GTA V' },
  { match: /\bcyberpunk2077(\.exe)?\b/i, name: 'Cyberpunk 2077' },
  { match: /\beldenring(\.exe)?\b/i, name: 'Elden Ring' },
  { match: /\bphasmophobia(\.exe)?\b/i, name: 'Phasmophobia' },
  { match: /\bhelldivers2(\.exe)?\b/i, name: 'Helldivers 2' },
  { match: /\bpalworld/i, name: 'Palworld' },
  { match: /\bbg3(_dx11)?(\.exe)?\b/i, name: "Baldur's Gate 3" },
  { match: /\bvalorant/i, name: 'Valorant' },
  { match: /\bleague of legends/i, name: 'League of Legends' },
  { match: /\boverwatch(\.exe)?\b/i, name: 'Overwatch 2' },
  { match: /\bwarframe/i, name: 'Warframe' },
  { match: /\bgenshinimpact(\.exe)?\b/i, name: 'Genshin Impact' },
  { match: /\bfactorio(\.exe)?\b/i, name: 'Factorio' },
  { match: /\bdeep rock galactic|fsd-win64-shipping/i, name: 'Deep Rock Galactic' },
  { match: /\bcontent warning(\.exe)?\b/i, name: 'Content Warning' },
];

ipcMain.handle('game:detectRunning', async () => {
  return await new Promise<{ gameName: string | null }>((resolve) => {
    const cmd = process.platform === 'win32' ? 'tasklist' : 'ps';
    const args = process.platform === 'win32' ? ['/FO', 'CSV', '/NH'] : ['-eo', 'comm='];
    execFile(cmd, args, { timeout: 2000, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      if (err || !stdout) {
        resolve({ gameName: null });
        return;
      }
      for (const entry of KNOWN_GAMES) {
        if (entry.match.test(stdout)) {
          resolve({ gameName: entry.name });
          return;
        }
      }
      resolve({ gameName: null });
    });
  });
});

async function showTrackOsd(info: {
  title: string;
  artist: string;
  isPlaying: boolean;
}): Promise<void> {
  const { workArea } = screen.getPrimaryDisplay();
  const width = 280;
  const height = 56;
  const x = Math.round(workArea.x + workArea.width - width - 16);
  const y = Math.round(workArea.y + 16);

  if (!osdWindow || osdWindow.isDestroyed()) {
    osdWindow = new BrowserWindow({
      width,
      height,
      x,
      y,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable: false,
      resizable: false,
      hasShadow: false,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    osdWindow.setAlwaysOnTop(true, 'screen-saver');
    osdWindow.setIgnoreMouseEvents(true, { forward: true });
    await osdWindow.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          '<!doctype html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden;"><div id="osd"></div></body></html>',
        ),
    );
    osdWindow.on('closed', () => {
      osdWindow = null;
    });
  } else {
    osdWindow.setBounds({ x, y, width, height });
  }

  const alpha = Math.max(0.15, Math.min(1, Number(mediaOsdOpacity) || 0.9));
  const statusLabel = info.isPlaying ? '▶ ИГРАЕТ' : '⏸ ПАУЗА';
  const html = `<div style="opacity:${alpha};font-family:Consolas,monospace;background:rgba(20,20,23,0.94);border:1px solid #84CC16;padding:8px 12px;color:#F4F4F5;">
    <div style="font-size:9px;font-weight:700;color:#84CC16;letter-spacing:0.06em;">${statusLabel} // SQUAD_NET</div>
    <div style="font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">${escapeOverlayHtml(info.artist)} — ${escapeOverlayHtml(info.title)}</div>
  </div>`;

  await osdWindow.webContents.executeJavaScript(
    `document.getElementById('osd').innerHTML = ${JSON.stringify(html)};`,
  );
  if (!osdWindow.isVisible()) {
    osdWindow.showInactive();
  }
  if (osdTimer) clearTimeout(osdTimer);
  osdTimer = setTimeout(() => {
    if (osdWindow && !osdWindow.isDestroyed()) {
      osdWindow.hide();
    }
  }, 2200);
}

function registerGlobalMediaShortcuts(enabled: boolean): void {
  globalShortcut.unregisterAll();
  if (!enabled) return;

  const sendCmd = (cmd: 'toggle' | 'next' | 'prev') => {
    mainWindow?.webContents.send('player:command', cmd);
    if (trayTrackInfo) {
      void showTrackOsd({
        ...trayTrackInfo,
        isPlaying: cmd === 'toggle' ? !trayTrackInfo.isPlaying : true,
      });
    }
  };

  try {
    globalShortcut.register('MediaPlayPause', () => sendCmd('toggle'));
    globalShortcut.register('MediaNextTrack', () => sendCmd('next'));
    globalShortcut.register('MediaPreviousTrack', () => sendCmd('prev'));
  } catch {
    // Ignore shortcut registration conflicts with OS/other apps
  }
}

ipcMain.handle(
  'tray:updateTrack',
  (_event, payload: { title: string; artist: string; isPlaying: boolean } | null) => {
    trayTrackInfo = payload;
    rebuildTrayMenu();
    return { ok: true };
  },
);

ipcMain.handle('file:chooseDownloadFolder', async () => {
  const res = await dialog.showOpenDialog({
    title: 'Выберите папку для скачивания музыки',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return res.filePaths[0];
});

ipcMain.handle(
  'file:downloadAudio',
  async (
    _event,
    payload: { url?: string; filename?: string; targetDir?: string },
  ): Promise<{ ok: boolean; filePath?: string; error?: string }> => {
    try {
      const rawUrl = (payload?.url ?? '').trim();
      if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
        return { ok: false, error: 'Некорректная ссылка на аудио' };
      }
      const dir =
        payload?.targetDir && payload.targetDir.trim()
          ? payload.targetDir.trim()
          : app.getPath('downloads');
      await fs.promises.mkdir(dir, { recursive: true });
      const safeName = (payload?.filename || 'track.mp3')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .slice(0, 120);
      const finalName = /\.(mp3|wav|ogg|m4a|flac|webm)$/i.test(safeName)
        ? safeName
        : `${safeName}.mp3`;
      const destPath = path.join(dir, finalName);

      const response = await fetch(rawUrl);
      if (!response.ok) {
        return { ok: false, error: `Ошибка загрузки: HTTP ${response.status}` };
      }
      const arrayBuf = await response.arrayBuffer();
      await fs.promises.writeFile(destPath, Buffer.from(arrayBuf));
      return { ok: true, filePath: destPath };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Не удалось сохранить файл',
      };
    }
  },
);

let pendingScreenSourceId: string | null = null;

ipcMain.handle('voice:setPendingScreenSource', (_event, sourceId: string | null) => {
  pendingScreenSourceId = sourceId || null;
  return { ok: true };
});

ipcMain.handle('app:setStyleIcon', (_event, style: 'classic' | 'minimal') => {
  const nextImg = loadStyleIconImage(style === 'minimal' ? 'minimal' : 'classic');
  if (nextImg) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setIcon(nextImg);
    }
    if (tray && !tray.isDestroyed()) {
      const trayImg =
        process.platform === 'win32' ? nextImg.resize({ width: 32, height: 32 }) : nextImg;
      tray.setImage(trayImg);
    }
  }
  return { ok: true };
});

ipcMain.handle(
  'media:setConfig',
  (_event, payload: { enabled?: boolean; osdOpacity?: number }) => {
    if (typeof payload?.enabled === 'boolean') {
      mediaKeysEnabled = payload.enabled;
      registerGlobalMediaShortcuts(mediaKeysEnabled);
    }
    if (typeof payload?.osdOpacity === 'number' && Number.isFinite(payload.osdOpacity)) {
      mediaOsdOpacity = Math.min(1, Math.max(0.15, payload.osdOpacity));
    }
    return { ok: true };
  },
);

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer');
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });
}

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.squadnet.app');
  }
  const initialConfig = readConfigFile();
  if (typeof initialConfig.minimizeToTray === 'boolean') {
    minimizeToTrayEnabled = initialConfig.minimizeToTray;
  }
  if (typeof initialConfig.mediaKeysEnabled === 'boolean') {
    mediaKeysEnabled = initialConfig.mediaKeysEnabled;
  }
  if (typeof initialConfig.mediaOsdOpacity === 'number') {
    mediaOsdOpacity = Math.min(1, Math.max(0.15, initialConfig.mediaOsdOpacity));
  }
  registerMusicProtocol(protocol);
  registerMusicIpc(ipcMain);

  session.defaultSession.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({
          types: ['screen', 'window'],
        });
        const chosen =
          (pendingScreenSourceId
            ? sources.find((s) => s.id === pendingScreenSourceId)
            : null) || sources[0];
        pendingScreenSourceId = null;
        if (chosen) {
          callback({ video: chosen, audio: 'loopback' });
        } else {
          callback({});
        }
      } catch {
        pendingScreenSourceId = null;
        callback({});
      }
    },
    { useSystemPicker: false },
  );

  setupAutoUpdater();
  createTray();
  createWindow();
  registerGlobalMediaShortcuts(mediaKeysEnabled);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else {
      showMainWindow();
    }
  });
});

app.on('before-quit', () => {
  appState.isQuitting = true;
  globalShortcut.unregisterAll();
  if (osdTimer) clearTimeout(osdTimer);
  if (osdWindow && !osdWindow.isDestroyed()) {
    osdWindow.close();
    osdWindow = null;
  }
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.close();
    overlayWindow = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && (!minimizeToTrayEnabled || appState.isQuitting)) {
    app.quit();
  }
});
