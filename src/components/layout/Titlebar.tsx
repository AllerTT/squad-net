import { Download, Eye, EyeOff, Minus, RotateCcw, Square, X } from 'lucide-react';
import { formatUpdaterBadgeLabel, type UpdaterBannerState } from '../../lib/updaterState';

export interface TitlebarProps {
  onlineStatus?: string;
  onlineCount?: number;
  lobbyCapacity?: number;
  streamerMode?: boolean;
  onToggleStreamerMode?: () => void;
  updaterState?: UpdaterBannerState;
  onUpdaterClick?: () => void;
}

export function Titlebar({
  onlineStatus = 'В СЕТИ',
  onlineCount = 1,
  lobbyCapacity = 1,
  streamerMode = false,
  onToggleStreamerMode,
  updaterState,
  onUpdaterClick,
}: TitlebarProps) {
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
    <header className="h-10 shrink-0 bg-[#141417] border-b border-[#2E2E34] px-3 flex items-center justify-between select-none app-drag-region">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5 app-no-drag">
          <span className="w-2.5 h-2.5 rounded-full bg-[#2E2E34] border border-[#3F3F46]" />
          <span className="w-2.5 h-2.5 rounded-full bg-[#2E2E34] border border-[#3F3F46]" />
          <span className="w-2.5 h-2.5 rounded-full bg-[#2E2E34] border border-[#3F3F46]" />
        </div>
        <div className="font-mono text-xs tracking-wider flex items-center gap-2">
          <span className="text-[#F4F4F5] font-semibold">SQUAD_NET</span>
          <span className="text-[#71717A]">//</span>
          <span className="text-[#A1A1AA]">v1.4.2</span>
          <span className="text-[#71717A]">[ЗАЩИЩЁННЫЙ_УЗЕЛ]</span>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <div className="hidden sm:flex items-center gap-3 font-mono text-[11px] text-[#A1A1AA]">
          <span className="flex items-center gap-1.5 text-[#F4F4F5]">
            <span className={`w-2 h-2 rounded-full ${statusDotClass}`} />
            {onlineStatus}
          </span>
          <span className="text-[#2E2E34]">•</span>
          <span>ПИНГ: 18мс</span>
          <span className="text-[#2E2E34]">•</span>
          <span>ЛОББИ: {onlineCount}/{lobbyCapacity}</span>
        </div>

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
              [ СТРИМ ]
            </button>
          )}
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
