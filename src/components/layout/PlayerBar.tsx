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
} from 'lucide-react';
import type { PlayerBarProps } from '../../types/navigation';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const WAVEFORM_BARS = [
  32, 54, 40, 78, 64, 48, 90, 72, 38, 60, 84, 50, 96, 68, 44, 74, 88, 52, 62,
  80, 42, 70, 58, 86, 46, 66, 76, 36, 56, 44,
];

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
}: PlayerBarProps) {
  const safeDuration = duration > 0 ? duration : track?.duration_sec ?? 0;
  const progressRatio = safeDuration > 0 ? Math.min(1, Math.max(0, currentTime / safeDuration)) : 0;
  const effectiveVolume = isMuted ? 0 : volume;
  const volumePercent = Math.round(effectiveVolume * 100);

  return (
    <footer
      aria-label="Аудиоплеер"
      className="min-h-[78px] shrink-0 bg-[#18181B] border-t border-[#2E2E34] px-3 lg:px-4 py-2 lg:py-0 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-4 select-none"
    >
      {/* Track Info */}
      <div className="flex items-center gap-2.5 lg:gap-3 min-w-0 w-48 lg:w-auto lg:min-w-[200px] lg:max-w-[260px]">
        <div className="w-12 h-12 shrink-0 rounded bg-[#242429] border border-[#2E2E34] overflow-hidden flex items-center justify-center">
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
            {track ? `ТРЕК: ${track.title}` : 'НЕТ АКТИВНОГО ТРЕКА'}
          </div>
          <div className="font-mono text-[11px] text-[#A1A1AA] truncate">
            {track ? track.artist : 'Выберите трек из медиатеки'}
          </div>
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
          className="w-9 h-9 rounded bg-[#84CC16] text-[#141417] flex items-center justify-center hover:brightness-110 disabled:opacity-40 disabled:hover:brightness-100 transition-all shadow-[0_0_12px_rgba(132,204,22,0.3)]"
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
        <div className="h-6 flex items-end gap-[3px] px-1">
          {WAVEFORM_BARS.map((height, idx) => {
            const barPos = (idx + 1) / WAVEFORM_BARS.length;
            const isPlayed = barPos <= progressRatio;
            return (
              <span
                key={idx}
                style={{ height: `${height}%` }}
                className={`flex-1 rounded-[1px] transition-colors ${
                  isPlayed
                    ? idx % 3 === 0
                      ? 'bg-[#FB923C]'
                      : 'bg-[#84CC16]'
                    : 'bg-[#2E2E34]'
                }`}
              />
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
          <span>[ СОХРАНИТЬ К СЕБЕ ]</span>
        </button>
      </div>
    </footer>
  );
}
