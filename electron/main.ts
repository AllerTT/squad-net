import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, protocol, shell, Tray } from 'electron';
import { autoUpdater } from 'electron-updater';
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
let tray: Tray | null = null;
let trayIcon: Electron.NativeImage | null = null;
let minimizeToTrayEnabled = true;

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
    try {
      const result = await autoUpdater.checkForUpdates();
      const version = result?.updateInfo?.version;
      const available = Boolean(version && version !== app.getVersion());
      return { available, version };
    } catch (err) {
      return {
        available: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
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

function createRetroTrayIcon(): Electron.NativeImage {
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

function createTray(): void {
  if (tray) return;
  trayIcon = createRetroTrayIcon();
  tray = new Tray(trayIcon);
  tray.setToolTip('SQUAD_NET');
  const contextMenu = Menu.buildFromTemplate([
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
  ]);
  tray.setContextMenu(contextMenu);
  tray.on('click', () => {
    showMainWindow();
  });
  tray.on('double-click', () => {
    showMainWindow();
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    frame: false,
    backgroundColor: '#141417',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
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

app.whenReady().then(() => {
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.squadnet.app');
  }
  const initialConfig = readConfigFile();
  if (typeof initialConfig.minimizeToTray === 'boolean') {
    minimizeToTrayEnabled = initialConfig.minimizeToTray;
  }
  registerMusicProtocol(protocol);
  registerMusicIpc(ipcMain);
  setupAutoUpdater();
  createTray();
  createWindow();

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
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && (!minimizeToTrayEnabled || appState.isQuitting)) {
    app.quit();
  }
});
