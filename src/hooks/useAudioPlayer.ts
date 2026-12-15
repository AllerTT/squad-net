import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
  buildPlaybackUrl,
  clampSeekTime,
  musicService,
} from '../services/musicService';
import type { PlayerBarProps, PlayerTrack } from '../types/navigation';

export type ListenTogetherMode = 'off' | 'host' | 'listener';

interface DjSyncPayload {
  hostUserId: string;
  track: PlayerTrack | null;
  isPlaying: boolean;
  positionSec: number;
  updatedAt: number;
}

const VOLUME_STORAGE_KEY = 'squad_net_audio_volume';
const MUTED_STORAGE_KEY = 'squad_net_audio_muted';

function readStoredVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw === null) return 0.78;
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) return 0.78;
    return Math.min(1, Math.max(0, parsed));
  } catch {
    return 0.78;
  }
}

function readStoredMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function shouldApplyListenerSync(
  listenTogetherMode: ListenTogetherMode,
  listenerPaused: boolean,
): boolean {
  return listenTogetherMode === 'listener' && !listenerPaused;
}

export interface UseAudioPlayerResult {
  playerProps: PlayerBarProps;
  currentTrack: PlayerTrack | null;
  listenTogetherMode: ListenTogetherMode;
  listenTogetherHostId: string | null;
  listenerPaused: boolean;
  startListenTogether: () => void;
  joinListenTogether: (hostUserId: string) => void;
  stopListenTogether: () => void;
  resyncListener: () => void;
  playTrack: (track: PlayerTrack, queue?: PlayerTrack[]) => void;
  audioError: string | null;
  clearAudioError: () => void;
}

export function useAudioPlayer(
  userId: string | null,
  activeRoomId: string | null,
): UseAudioPlayerResult {
  const [currentTrack, setCurrentTrack] = useState<PlayerTrack | null>(null);
  const [queue, setQueue] = useState<PlayerTrack[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState<number>(() => readStoredVolume());
  const [isMuted, setIsMuted] = useState<boolean>(() => readStoredMuted());
  const [repeat, setRepeat] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const [listenTogetherMode, setListenTogetherMode] = useState<ListenTogetherMode>('off');
  const [listenTogetherHostId, setListenTogetherHostId] = useState<string | null>(null);
  const [listenerPaused, setListenerPaused] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const listenerPausedRef = useRef(false);
  const latestHostSyncRef = useRef<DjSyncPayload | null>(null);
  const stateRef = useRef({
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    repeat,
    shuffle,
    queue,
    listenTogetherMode,
    userId,
  });

  stateRef.current = {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    repeat,
    shuffle,
    queue,
    listenTogetherMode,
    userId,
  };

  const broadcastSync = useCallback(
    (override?: Partial<Pick<DjSyncPayload, 'track' | 'isPlaying' | 'positionSec'>>) => {
      const channel = channelRef.current;
      const { userId: uid, listenTogetherMode: mode } = stateRef.current;
      if (!channel || mode !== 'host' || !uid) return;

      const payload: DjSyncPayload = {
        hostUserId: uid,
        track: override?.track !== undefined ? override.track : stateRef.current.currentTrack,
        isPlaying: override?.isPlaying !== undefined ? override.isPlaying : stateRef.current.isPlaying,
        positionSec:
          override?.positionSec !== undefined
            ? override.positionSec
            : stateRef.current.currentTime,
        updatedAt: Date.now(),
      };

      void channel.send({
        type: 'broadcast',
        event: 'dj_sync',
        payload,
      });
    },
    [],
  );

  const loadAndPlayAudio = useCallback(
    (track: PlayerTrack, shouldPlay: boolean, seekSec = 0) => {
      const audio = audioRef.current;
      setAudioError(null);
      setCurrentTrack(track);
      setDuration(track.duration_sec || 0);
      setCurrentTime(seekSec);

      if (!audio) return;

      const playbackUrl = buildPlaybackUrl(track.source_url);
      if (!playbackUrl) {
        setIsPlaying(false);
        setAudioError('У трека отсутствует ссылка на аудиопоток');
        return;
      }

      if (audio.src !== playbackUrl) {
        if (
          playbackUrl.startsWith('squad-audio://') ||
          playbackUrl.startsWith('blob:') ||
          playbackUrl.startsWith('data:')
        ) {
          audio.crossOrigin = 'anonymous';
        } else {
          audio.removeAttribute('crossorigin');
        }
        audio.src = playbackUrl;
        audio.load();
      }

      if (shouldPlay && !analyserRef.current) {
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            const source = ctx.createMediaElementSource(audio);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 128;
            analyser.smoothingTimeConstant = 0.78;
            source.connect(analyser);
            analyser.connect(ctx.destination);
            audioCtxRef.current = ctx;
            analyserRef.current = analyser;
            freqBufferRef.current = new Uint8Array(analyser.frequencyBinCount);
          }
        } catch {
          // Fallback if AudioContext/MediaElementSource fails
        }
      }
      if (shouldPlay && audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }

      if (seekSec > 0) {
        audio.currentTime = seekSec;
      }

      if (shouldPlay) {
        void audio
          .play()
          .then(() => {
            setIsPlaying(true);
          })
          .catch(() => {
            setIsPlaying(false);
            setAudioError(
              'Не удалось запустить воспроизведение. Проверьте доступность ссылки',
            );
          });
      } else {
        audio.pause();
        setIsPlaying(false);
      }
    },
    [],
  );

  const playTrack = useCallback(
    (track: PlayerTrack, nextQueue?: PlayerTrack[]) => {
      if (nextQueue) {
        setQueue(nextQueue);
      }
      loadAndPlayAudio(track, true, 0);
      if (stateRef.current.listenTogetherMode === 'host') {
        broadcastSync({ track, isPlaying: true, positionSec: 0 });
      }
    },
    [broadcastSync, loadAndPlayAudio],
  );

  const handleNext = useCallback(() => {
    const { queue: q, currentTrack: curr, shuffle: isShuffle } = stateRef.current;
    if (q.length === 0) return;

    let nextIndex = 0;
    if (isShuffle && q.length > 1) {
      const currentIdx = curr ? q.findIndex((t) => t.id === curr.id) : -1;
      do {
        nextIndex = Math.floor(Math.random() * q.length);
      } while (nextIndex === currentIdx);
    } else if (curr) {
      const idx = q.findIndex((t) => t.id === curr.id);
      nextIndex = idx >= 0 ? (idx + 1) % q.length : 0;
    }

    const nextTrack = q[nextIndex];
    if (nextTrack) {
      playTrack(nextTrack);
    }
  }, [playTrack]);

  const handlePrev = useCallback(() => {
    const { queue: q, currentTrack: curr } = stateRef.current;
    if (q.length === 0) return;
    const idx = curr ? q.findIndex((t) => t.id === curr.id) : 0;
    const prevIdx = idx > 0 ? idx - 1 : q.length - 1;
    const prevTrack = q[prevIdx];
    if (prevTrack) {
      playTrack(prevTrack);
    }
  }, [playTrack]);

  // Initialize HTML5 Audio element
  useEffect(() => {
    if (typeof Audio === 'undefined') return;

    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = isMuted ? 0 : volume;
    audioRef.current = audio;

    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime || 0);
    };

    const onDurationChange = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };

    const onEnded = () => {
      if (stateRef.current.repeat) {
        audio.currentTime = 0;
        void audio.play().catch(() => setIsPlaying(false));
        return;
      }
      if (stateRef.current.queue.length > 1) {
        handleNext();
      } else {
        setIsPlaying(false);
      }
    };

    const onError = () => {
      setIsPlaying(false);
      setAudioError('Ошибка загрузки аудиопотока (403/404 или недоступный источник)');
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('durationchange', onDurationChange);
    audio.addEventListener('loadedmetadata', onDurationChange);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('durationchange', onDurationChange);
      audio.removeEventListener('loadedmetadata', onDurationChange);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      audioRef.current = null;
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
        analyserRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handleNext]);

  // Sync volume & mute to Audio + localStorage
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
      localStorage.setItem(MUTED_STORAGE_KEY, String(isMuted));
    } catch {
      // Ignore storage quota errors
    }
  }, [volume, isMuted]);

  const applyHostSyncPayload = useCallback(
    (data: DjSyncPayload) => {
      if (!data.track) return;

      const elapsed =
        data.isPlaying && Number.isFinite(data.updatedAt)
          ? Math.max(0, (Date.now() - data.updatedAt) / 1000)
          : 0;
      const rawTargetPos = data.positionSec + elapsed;
      const maxDur = data.track.duration_sec || stateRef.current.duration || 0;
      const targetPos = maxDur > 0 ? clampSeekTime(rawTargetPos, maxDur) : rawTargetPos;

      const curr = stateRef.current.currentTrack;
      if (!curr || curr.source_url !== data.track.source_url) {
        loadAndPlayAudio(data.track, data.isPlaying, targetPos);
        return;
      }

      const audio = audioRef.current;
      if (audio) {
        const drift = Math.abs((audio.currentTime || 0) - targetPos);
        if (drift > 2) {
          audio.currentTime = targetPos;
          setCurrentTime(targetPos);
        }
        if (data.isPlaying && audio.paused) {
          void audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
        } else if (!data.isPlaying && !audio.paused) {
          audio.pause();
          setIsPlaying(false);
        }
      }
    },
    [loadAndPlayAudio],
  );

  // Manage Listen Together Realtime channel
  useEffect(() => {
    if (channelRef.current && supabase) {
      void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    if (listenTogetherMode === 'off' || !activeRoomId || !supabase) {
      return;
    }

    const channel = supabase.channel(`listen-together:${activeRoomId}`, {
      config: { broadcast: { self: false } },
    });

    if (listenTogetherMode === 'listener') {
      channel.on('broadcast', { event: 'dj_sync' }, ({ payload }) => {
        const data = payload as DjSyncPayload | undefined;
        if (!data) return;
        if (listenTogetherHostId && data.hostUserId !== listenTogetherHostId) {
          return;
        }
        if (!data.track) return;

        latestHostSyncRef.current = data;
        if (!shouldApplyListenerSync(stateRef.current.listenTogetherMode, listenerPausedRef.current)) {
          return;
        }

        applyHostSyncPayload(data);
      });
    }

    channel.subscribe();
    channelRef.current = channel;

    let heartbeat: ReturnType<typeof setInterval> | null = null;
    if (listenTogetherMode === 'host') {
      heartbeat = setInterval(() => {
        if (stateRef.current.isPlaying) {
          broadcastSync();
        }
      }, 5000);
    }

    return () => {
      if (heartbeat) clearInterval(heartbeat);
      if (supabase) {
        void supabase.removeChannel(channel);
      }
      channelRef.current = null;
    };
  }, [listenTogetherMode, listenTogetherHostId, activeRoomId, broadcastSync, applyHostSyncPayload]);

  const startListenTogether = useCallback(() => {
    if (!userId) {
      setAudioError('Войдите в аккаунт, чтобы запустить режим «Слушать вместе»');
      return;
    }
    if (!activeRoomId) {
      setAudioError('Выберите или создайте комнату чата для совместного прослушивания');
      return;
    }
    setAudioError(null);
    listenerPausedRef.current = false;
    setListenerPaused(false);
    latestHostSyncRef.current = null;
    setListenTogetherHostId(userId);
    setListenTogetherMode('host');
  }, [userId, activeRoomId]);

  const joinListenTogether = useCallback(
    (hostInput: string) => {
      if (!activeRoomId) {
        setAudioError('Выберите комнату чата для подключения к трансляции');
        return;
      }
      setAudioError(null);
      listenerPausedRef.current = false;
      setListenerPaused(false);
      latestHostSyncRef.current = null;
      const trimmed = hostInput.trim();
      if (!trimmed) {
        setListenTogetherHostId(null);
        setListenTogetherMode('listener');
        return;
      }

      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          trimmed,
        );
      if (isUuid || !supabase) {
        setListenTogetherHostId(trimmed);
        setListenTogetherMode('listener');
        return;
      }

      const cleanHandle = trimmed.replace(/^@+/, '').toLowerCase();
      void supabase
        .from('profiles')
        .select('id')
        .eq('handle', cleanHandle)
        .maybeSingle()
        .then(({ data, error }) => {
          if (error || !data?.id) {
            setAudioError(`Пользователь @${cleanHandle} не найден`);
            return;
          }
          setListenTogetherHostId(data.id as string);
          setListenTogetherMode('listener');
        });
    },
    [activeRoomId],
  );

  const stopListenTogether = useCallback(() => {
    listenerPausedRef.current = false;
    setListenerPaused(false);
    latestHostSyncRef.current = null;
    setListenTogetherMode('off');
    setListenTogetherHostId(null);
  }, []);

  const resyncListener = useCallback(() => {
    listenerPausedRef.current = false;
    setListenerPaused(false);
    if (latestHostSyncRef.current) {
      applyHostSyncPayload(latestHostSyncRef.current);
      return;
    }
    const audio = audioRef.current;
    const track = stateRef.current.currentTrack;
    if (audio && track) {
      if (!audio.src && track.source_url) {
        audio.src = buildPlaybackUrl(track.source_url);
      }
      void audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          setIsPlaying(false);
          setAudioError('Не удалось воспроизвести трек');
        });
    }
  }, [applyHostSyncPayload]);

  const onTogglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!currentTrack) return;

    if (stateRef.current.listenTogetherMode === 'listener') {
      if (isPlaying) {
        if (audio) {
          audio.pause();
        }
        setIsPlaying(false);
        listenerPausedRef.current = true;
        setListenerPaused(true);
        return;
      }

      listenerPausedRef.current = false;
      setListenerPaused(false);
      if (latestHostSyncRef.current) {
        applyHostSyncPayload(latestHostSyncRef.current);
        return;
      }
    }

    if (!audio) {
      const next = !isPlaying;
      setIsPlaying(next);
      broadcastSync({ isPlaying: next });
      return;
    }

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      broadcastSync({ isPlaying: false });
    } else {
      if (!audio.src && currentTrack.source_url) {
        audio.src = buildPlaybackUrl(currentTrack.source_url);
      }
      void audio
        .play()
        .then(() => {
          setIsPlaying(true);
          broadcastSync({ isPlaying: true });
        })
        .catch(() => {
          setIsPlaying(false);
          setAudioError('Не удалось воспроизвести трек');
        });
    }
  }, [currentTrack, isPlaying, broadcastSync, applyHostSyncPayload]);

  const onSeek = useCallback(
    (sec: number) => {
      const safeDuration = duration > 0 ? duration : currentTrack?.duration_sec ?? 0;
      const clamped = clampSeekTime(sec, safeDuration);
      setCurrentTime(clamped);
      if (audioRef.current) {
        audioRef.current.currentTime = clamped;
      }
      broadcastSync({ positionSec: clamped });
    },
    [duration, currentTrack, broadcastSync],
  );

  const onVolumeChange = useCallback(
    (v: number) => {
      const clamped = Math.min(1, Math.max(0, v));
      setVolume(clamped);
      if (clamped > 0 && isMuted) {
        setIsMuted(false);
      }
    },
    [isMuted],
  );

  const onToggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const onToggleRepeat = useCallback(() => {
    setRepeat((prev) => !prev);
  }, []);

  const onToggleShuffle = useCallback(() => {
    setShuffle((prev) => !prev);
  }, []);

  const onSaveTrack = useCallback(() => {
    if (!userId || !currentTrack) return;
    void musicService.saveTrackToAccount(userId, currentTrack).catch((err) => {
      setAudioError(err instanceof Error ? err.message : 'Не удалось сохранить трек');
    });
  }, [userId, currentTrack]);

  const clearAudioError = useCallback(() => {
    setAudioError(null);
  }, []);

  const getFrequencyData = useCallback((): Uint8Array | null => {
    const analyser = analyserRef.current;
    const buf = freqBufferRef.current;
    if (!analyser || !buf) return null;
    analyser.getByteFrequencyData(buf);
    return buf;
  }, []);

  const playerProps: PlayerBarProps = useMemo(
    () => ({
      track: currentTrack,
      isPlaying,
      currentTime,
      duration: duration > 0 ? duration : currentTrack?.duration_sec ?? 0,
      volume,
      isMuted,
      repeat,
      shuffle,
      onTogglePlay,
      onPrev: queue.length > 1 ? handlePrev : undefined,
      onNext: queue.length > 1 ? handleNext : undefined,
      onToggleRepeat,
      onToggleShuffle,
      onSeek,
      onVolumeChange,
      onToggleMute,
      onSaveTrack,
      getFrequencyData,
    }),
    [
      currentTrack,
      isPlaying,
      currentTime,
      duration,
      volume,
      isMuted,
      repeat,
      shuffle,
      onTogglePlay,
      queue.length,
      handlePrev,
      handleNext,
      onToggleRepeat,
      onToggleShuffle,
      onSeek,
      onVolumeChange,
      onToggleMute,
      onSaveTrack,
      getFrequencyData,
    ],
  );

  return {
    playerProps,
    currentTrack,
    listenTogetherMode,
    listenTogetherHostId,
    listenerPaused,
    startListenTogether,
    joinListenTogether,
    stopListenTogether,
    resyncListener,
    playTrack,
    audioError,
    clearAudioError,
  };
}
