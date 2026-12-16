import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Repeat,
  Shuffle,
  Volume2,
  VolumeX,
  Music,
  BookmarkPlus,
  GripVertical,
} from 'lucide-react';
import { DEFAULT_APP_CONFIG, getAppConfig, saveAppConfig } from '../../lib/appConfig';
import {
  getVisualizerBarAppearance,
  type VisualizerPresetId,
} from '../../lib/visualizerCatalog';
import type { PlayerBarProps } from '../../types/navigation';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const BAR_COUNT = 24;
const RESTING_BARS = Array.from({ length: BAR_COUNT }, () => 10);

export function PlayerBar({
  track,
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  repeat,
  shuffle,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleRepeat,
  onToggleShuffle,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onSaveTrack,
  getFrequencyData,
  visualizerPresetId = 'multi_spectrum',
  visualizerGlow = false,
  visualizerGlowColor,
  bassPulseEnabled = false,
  bassPulseColor = '#FB923C',
  orientation = 'horizontal',
  onStartDockDrag,
  onEndDockDrag,
}: PlayerBarProps) {
  const safeDuration = duration > 0 ? duration : track?.duration_sec ?? 0;
  const effectiveVolume = isMuted ? 0 : volume;
  const volumePercent = Math.round(effectiveVolume * 100);

  const [bars, setBars] = useState<number[]>(RESTING_BARS);
  const [peaks, setPeaks] = useState<number[]>(() => Array.from({ length: BAR_COUNT }, () => 0));
  const [rgbPhase, setRgbPhase] = useState(0);
  const [bassLevel, setBassLevel] = useState(0);
  const [playerHeight, setPlayerHeight] = useState<number>(() => getAppConfig().playerHeight);
  const [enableDragLayout, setEnableDragLayout] = useState<boolean>(
    () => getAppConfig().enableDragLayout,
  );
  const [enableResizeLayout, setEnableResizeLayout] = useState<boolean>(
    () => getAppConfig().enableResizeLayout,
  );
  const [uiStyle, setUiStyle] = useState<'classic' | 'minimal'>(
    () => getAppConfig().uiStyle,
  );
  const peaksRef = useRef<number[]>(Array.from({ length: BAR_COUNT }, () => 0));

  useEffect(() => {
    const sync = () => {
      const cfg = getAppConfig();
      setPlayerHeight(cfg.playerHeight);
      setEnableDragLayout(cfg.enableDragLayout);
      setEnableResizeLayout(cfg.enableResizeLayout);
      setUiStyle(cfg.uiStyle);
    };
    window.addEventListener('squad:app-config-changed', sync);
    return () => window.removeEventListener('squad:app-config-changed', sync);
  }, []);

  const effectivePlayerHeight = enableResizeLayout
    ? playerHeight
    : DEFAULT_APP_CONFIG.playerHeight;

  const handleStartResize = (e: ReactMouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = playerHeight;
    let latestH = startH;
    const onMove = (ev: MouseEvent) => {
      latestH = Math.min(150, Math.max(68, Math.round(startH + (startY - ev.clientY))));
      setPlayerHeight(latestH);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      void saveAppConfig({ playerHeight: latestH });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  useEffect(() => {
    if (!isPlaying) {
      setBars(RESTING_BARS);
      const resetPeaks = Array.from({ length: BAR_COUNT }, () => 0);
      peaksRef.current = resetPeaks;
      setPeaks(resetPeaks);
      setBassLevel(0);
      return;
    }

    let rafId = 0;
    let phase = 0;

    const tick = () => {
      phase = (phase + 3) % 360;
      const raw = getFrequencyData?.() ?? null;
      let hasSignal = false;
      if (raw) {
        for (let i = 0; i < Math.min(raw.length, 24); i += 1) {
          if (raw[i] > 2) {
            hasSignal = true;
            break;
          }
        }
      }

      const nextBars = new Array<number>(BAR_COUNT);
      const t = performance.now() * 0.004;

      for (let i = 0; i < BAR_COUNT; i += 1) {
        let val = 10;
        if (raw && hasSignal) {
          const binIdx = Math.min(raw.length - 1, Math.floor((i / BAR_COUNT) * (raw.length * 0.75)));
          val = Math.max(10, Math.min(100, Math.round((raw[binIdx] / 255) * 100)));
        } else {
          const zoneWeight = i < 6 ? 1.0 : i < 16 ? 0.82 : 0.68;
          const wave =
            Math.abs(Math.sin(t * (1.2 + i * 0.14) + i * 0.55)) * 0.65 +
            Math.abs(Math.cos(t * 2.1 - i * 0.3)) * 0.35;
          val = Math.max(12, Math.min(98, Math.round(wave * 92 * zoneWeight)));
        }
        nextBars[i] = val;

        if (val >= peaksRef.current[i]) {
          peaksRef.current[i] = val;
        } else {
          peaksRef.current[i] = Math.max(val, peaksRef.current[i] - 1.4);
        }
      }

      const avgBass = (nextBars[0] + nextBars[1] + nextBars[2] + nextBars[3]) / 400;
      setBassLevel(avgBass);
      setBars(nextBars);
      setPeaks([...peaksRef.current]);
      setRgbPhase(phase);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, getFrequencyData]);

  if (orientation === 'vertical') {
    return (
      <footer
        aria-label="Аудиоплеер"
        className="w-[228px] shrink-0 h-full bg-[#18181B] border-x border-[#2E2E34] p-3 flex flex-col justify-between gap-3 select-none overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#2E2E34] pb-2">
          {enableDragLayout ? (
            <div
              draggable
              title="Перетащите плеер к любому краю экрана"
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', 'dock:player');
                onStartDockDrag?.();
              }}
              onDragEnd={() => onEndDockDrag?.()}
              className="flex items-center gap-1 cursor-grab active:cursor-grabbing font-mono text-[10px] font-bold text-[#71717A] hover:text-[#84CC16]"
            >
              <GripVertical className="h-3.5 w-3.5" />
              <span>[ ПЛЕЕР ]</span>
            </div>
          ) : (
            <span className="font-mono text-[10px] font-bold text-[#71717A]">[ ПЛЕЕР ]</span>
          )}
          <span
            className={`font-mono text-[9px] px-1.5 py-0.5 rounded border ${
              isPlaying
                ? 'bg-[#84CC16]/15 text-[#84CC16] border-[#84CC16]/40'
                : 'bg-[#242429] text-[#71717A] border-[#2E2E34]'
            }`}
          >
            {isPlaying ? 'PLAY' : 'ПАУЗА'}
          </span>
        </div>

        <div className="flex flex-col items-center gap-2 text-center">
          <div
            style={
              bassPulseEnabled && isPlaying
                ? {
                    transform: `scale(${1 + bassLevel * 0.08})`,
                    boxShadow: `0 0 ${Math.round(6 + bassLevel * 16)}px ${bassPulseColor}a6`,
                    borderColor: bassPulseColor,
                  }
                : undefined
            }
            className="w-20 h-20 rounded bg-[#242429] border border-[#2E2E34] overflow-hidden flex items-center justify-center transition-transform duration-75"
          >
            {track?.cover_url ? (
              <img src={track.cover_url} alt={track.title} className="w-full h-full object-cover" />
            ) : (
              <Music className="w-7 h-7 text-[#84CC16]" />
            )}
          </div>
          <div className="w-full min-w-0">
            <div className="font-mono text-xs font-semibold text-[#F4F4F5] truncate">
              {track ? track.title : 'НЕТ ТРЕКА'}
            </div>
            <div className="font-mono text-[11px] text-[#A1A1AA] truncate">
              {track ? track.artist : 'Выберите трек'}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-1.5">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Предыдущий трек"
            className="w-8 h-8 rounded bg-[#242429] border border-[#2E2E34] hover:border-[#84CC16] text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!track}
            aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
            className="w-10 h-10 rounded bg-[#84CC16] hover:brightness-110 disabled:opacity-40 text-[#141417] flex items-center justify-center"
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Следующий трек"
            className="w-8 h-8 rounded bg-[#242429] border border-[#2E2E34] hover:border-[#84CC16] text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="h-7 flex items-end gap-[2px]">
            {bars.map((height, idx) => {
              const app = isPlaying
                ? getVisualizerBarAppearance(
                    visualizerPresetId as VisualizerPresetId,
                    idx,
                    BAR_COUNT,
                    visualizerGlow,
                    rgbPhase,
                    visualizerGlowColor,
                  )
                : null;
              return (
                <div key={idx} className="relative flex-1 h-full flex items-end">
                  <span
                    style={{
                      height: `${height}%`,
                      background: isPlaying ? app?.background : '#2E2E34',
                      boxShadow: isPlaying ? app?.boxShadow : undefined,
                    }}
                    className="w-full rounded-[1px] transition-[height] duration-75"
                  />
                </div>
              );
            })}
          </div>
          <input
            type="range"
            aria-label="Перемотка"
            min={0}
            max={safeDuration || 100}
            value={Math.min(currentTime, safeDuration || 100)}
            disabled={!track}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="w-full h-1.5 accent-[#FB923C] bg-[#2E2E34] rounded-lg cursor-pointer"
          />
          <div className="flex justify-between font-mono text-[10px] text-[#71717A]">
            <span>{formatTime(currentTime)}</span>
            <span>{formatTime(safeDuration)}</span>
          </div>
        </div>

        <div className="space-y-2 border-t border-[#2E2E34] pt-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onToggleRepeat}
              aria-label="Повтор"
              className={`flex-1 h-7 rounded border flex items-center justify-center ${
                repeat ? 'bg-[#84CC16]/15 border-[#84CC16] text-[#84CC16]' : 'bg-[#1E1E22] border-[#2E2E34] text-[#A1A1AA]'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label="Случайно"
              className={`flex-1 h-7 rounded border flex items-center justify-center ${
                shuffle ? 'bg-[#84CC16]/15 border-[#84CC16] text-[#84CC16]' : 'bg-[#1E1E22] border-[#2E2E34] text-[#A1A1AA]'
              }`}
            >
              <Shuffle className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Включить звук' : 'Выключить звук'}
              className="text-[#A1A1AA] hover:text-[#F4F4F5]"
            >
              {isMuted || effectiveVolume === 0 ? (
                <VolumeX className="w-3.5 h-3.5 text-[#FB923C]" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-[#84CC16]" />
              )}
            </button>
            <input
              type="range"
              aria-label="Громкость"
              min={0}
              max={1}
              step={0.01}
              value={effectiveVolume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="flex-1 h-1.5 accent-[#84CC16] bg-[#2E2E34] rounded-lg cursor-pointer"
            />
          </div>
          <button
            type="button"
            onClick={onSaveTrack}
            disabled={!track}
            className="w-full h-8 rounded bg-[#242429] border border-[#2E2E34] hover:border-[#84CC16] hover:text-[#84CC16] disabled:opacity-40 font-mono text-[10px] font-medium text-[#F4F4F5] flex items-center justify-center gap-1.5"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>[ СОХРАНИТЬ К СЕБЕ ]</span>
          </button>
        </div>
      </footer>
    );
  }

  return (
    <footer
      aria-label="Аудиоплеер"
      style={{ minHeight: `${effectivePlayerHeight}px` }}
      className="relative shrink-0 bg-[#18181B] border-y border-[#2E2E34] px-3 lg:px-4 py-2 lg:py-0 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-4 select-none"
    >
      {enableResizeLayout && (
        <div
          role="separator"
          aria-orientation="horizontal"
          title="Потяните вверх/вниз для изменения размера плеера"
          onMouseDown={handleStartResize}
          className="absolute left-0 right-0 top-0 h-1 cursor-row-resize hover:bg-[#84CC16]/60"
        />
      )}
      {/* Track Info */}
      <div className="flex items-center gap-2.5 lg:gap-3 min-w-0 w-48 lg:w-auto lg:min-w-[200px] lg:max-w-[260px]">
        {enableDragLayout && (
          <div
            draggable
            title="Перетащите плеер к любому краю экрана (верх, низ, лево, право)"
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', 'dock:player');
              onStartDockDrag?.();
            }}
            onDragEnd={() => onEndDockDrag?.()}
            className="cursor-grab active:cursor-grabbing text-[#52525B] hover:text-[#84CC16] shrink-0"
          >
            <GripVertical className="h-4 w-4" />
          </div>
        )}
        <div
          style={
            bassPulseEnabled && isPlaying
              ? {
                  transform: `scale(${1 + bassLevel * 0.08})`,
                  boxShadow: `0 0 ${Math.round(6 + bassLevel * 16)}px ${bassPulseColor}a6`,
                  borderColor: bassPulseColor,
                }
              : undefined
          }
          className={`w-12 h-12 shrink-0 bg-[#242429] border border-[#2E2E34] overflow-hidden flex items-center justify-center transition-transform duration-75 ${
            uiStyle === 'minimal' ? 'rounded-xl' : 'rounded'
          }`}
        >
          {track?.cover_url ? (
            <img
              src={track.cover_url}
              alt={track.title}
              className="w-full h-full object-cover"
            />
          ) : (
            <Music className="w-5 h-5 text-[#84CC16]" />
          )}
        </div>
        <div className="min-w-0 flex flex-col gap-0.5">
          <div className="font-mono text-xs font-semibold text-[#F4F4F5] truncate">
            {uiStyle === 'minimal'
              ? track
                ? track.title
                : 'Нет трека'
              : track
                ? `ТРЕК: ${track.title}`
                : 'НЕТ АКТИВНОГО ТРЕКА'}
          </div>
          <div className="font-mono text-[11px] text-[#A1A1AA] truncate">
            {track ? track.artist : 'Выберите трек из медиатеки'}
          </div>
          {uiStyle !== 'minimal' && (
            <div>
              <span
                className={`inline-block font-mono text-[9px] px-1.5 py-0.5 rounded border ${
                  isPlaying
                    ? 'bg-[#84CC16]/15 text-[#84CC16] border-[#84CC16]/40'
                    : 'bg-[#242429] text-[#71717A] border-[#2E2E34]'
                }`}
              >
                {isPlaying ? '[ СЕЙЧАС_ИГРАЕТ ]' : '[ ПАУЗА ]'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Transport Controls */}
      <div className="flex items-center gap-1 lg:gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onPrev}
          disabled={!onPrev}
          aria-label="Предыдущий трек"
          className="w-8 h-8 rounded bg-[#1E1E22] border border-[#2E2E34] flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F5] hover:border-[#3F3F46] disabled:opacity-40 transition-colors"
        >
          <SkipBack className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onTogglePlay}
          disabled={!track}
          aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
          className={
            uiStyle === 'minimal'
              ? 'w-9 h-9 rounded-full bg-white text-[#0E0F13] flex items-center justify-center hover:scale-105 disabled:opacity-40 transition-all shadow-md'
              : 'w-9 h-9 rounded bg-[#84CC16] text-[#141417] flex items-center justify-center hover:brightness-110 disabled:opacity-40 disabled:hover:brightness-100 transition-all shadow-[0_0_12px_rgba(132,204,22,0.3)]'
          }
        >
          {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!onNext}
          aria-label="Следующий трек"
          className="w-8 h-8 rounded bg-[#1E1E22] border border-[#2E2E34] flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F5] hover:border-[#3F3F46] disabled:opacity-40 transition-colors"
        >
          <SkipForward className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onToggleRepeat}
          aria-label="Повтор"
          aria-pressed={repeat}
          className={`w-8 h-8 rounded border flex items-center justify-center transition-colors ${
            repeat
              ? 'bg-[#84CC16]/15 border-[#84CC16] text-[#84CC16]'
              : 'bg-[#1E1E22] border-[#2E2E34] text-[#A1A1AA] hover:text-[#F4F4F5]'
          }`}
        >
          <Repeat className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleShuffle}
          aria-label="Случайно"
          aria-pressed={shuffle}
          className={`w-8 h-8 rounded border flex items-center justify-center transition-colors ${
            shuffle
              ? 'bg-[#84CC16]/15 border-[#84CC16] text-[#84CC16]'
              : 'bg-[#1E1E22] border-[#2E2E34] text-[#A1A1AA] hover:text-[#F4F4F5]'
          }`}
        >
          <Shuffle className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Winamp Waveform & Seek */}
      <div className="flex-1 min-w-[180px] max-w-[420px] flex flex-col gap-1.5">
        <div className="h-7 flex items-end gap-[3px] px-1">
          {bars.map((height, idx) => {
            const peak = peaks[idx] ?? 0;
            const app = isPlaying
              ? getVisualizerBarAppearance(
                  visualizerPresetId as VisualizerPresetId,
                  idx,
                  BAR_COUNT,
                  visualizerGlow,
                  rgbPhase,
                  visualizerGlowColor,
                )
              : null;
            return (
              <div key={idx} className="relative flex-1 h-full flex items-end">
                {isPlaying && peak > 10 && (
                  <span
                    style={{
                      bottom: `${Math.min(94, peak)}%`,
                      background: app?.peakColor ?? '#84CC16',
                    }}
                    className="absolute left-0 right-0 h-[2px] rounded-[1px]"
                  />
                )}
                <span
                  style={{
                    height: `${height}%`,
                    background: isPlaying ? app?.background : '#2E2E34',
                    boxShadow: isPlaying ? app?.boxShadow : undefined,
                  }}
                  className="w-full rounded-[1px] transition-[height] duration-75"
                />
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] text-[#A1A1AA] w-10">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            aria-label="Перемотка"
            min={0}
            max={safeDuration || 100}
            value={Math.min(currentTime, safeDuration || 100)}
            disabled={!track}
            onChange={(e) => onSeek(Number(e.target.value))}
            style={
              bassPulseEnabled && isPlaying
                ? {
                    boxShadow: `0 0 ${Math.round(4 + bassLevel * 12)}px ${bassPulseColor}b3`,
                    accentColor: bassPulseColor,
                  }
                : undefined
            }
            className="flex-1 h-1.5 accent-[#FB923C] bg-[#2E2E34] rounded-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          />
          <span className="font-mono text-[10px] text-[#71717A] w-[76px] text-right">
            {formatTime(currentTime)} / {formatTime(safeDuration)}
          </span>
        </div>
      </div>

      {/* Volume & Save */}
      <div className="flex items-center gap-2 lg:gap-4 shrink-0 min-w-0">
        <div className="flex flex-col gap-1 w-[104px] lg:w-[132px]">
          <div className="flex items-center justify-between font-mono text-[10px]">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Включить звук' : 'Выключить звук'}
              className="flex items-center gap-1 text-[#A1A1AA] hover:text-[#F4F4F5]"
            >
              {isMuted || effectiveVolume === 0 ? (
                <VolumeX className="w-3.5 h-3.5 text-[#FB923C]" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-[#84CC16]" />
              )}
              <span>ГРМ {volumePercent}%</span>
            </button>
          </div>
          <input
            type="range"
            aria-label="Громкость"
            min={0}
            max={1}
            step={0.01}
            value={effectiveVolume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            className="w-full h-1.5 accent-[#84CC16] bg-[#2E2E34] rounded-lg cursor-pointer"
          />
        </div>

        <button
          type="button"
          onClick={onSaveTrack}
          disabled={!track}
          className="h-8 lg:h-9 px-2 lg:px-3 rounded bg-[#242429] border border-[#2E2E34] hover:border-[#84CC16] hover:text-[#84CC16] disabled:opacity-40 font-mono text-[10px] lg:text-[11px] font-medium text-[#F4F4F5] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <BookmarkPlus className="w-3.5 h-3.5" />
          <span>{uiStyle === 'minimal' ? 'Сохранить' : '[ СОХРАНИТЬ К СЕБЕ ]'}</span>
        </button>
      </div>
    </footer>
  );
}
