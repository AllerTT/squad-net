import { useCallback, useEffect, useMemo, useState, type FormEvent, type MouseEvent as ReactMouseEvent } from 'react';
import {
  ArrowLeft,
  BookmarkPlus,
  Disc3,
  Download,
  FolderOpen,
  Link2,
  ListMusic,
  Music,
  Play,
  Plus,
  Radio,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { ListenTogetherMode } from '../../hooks/useAudioPlayer';
import {
  DEFAULT_APP_CONFIG,
  DEFAULT_MUSIC_RIGHT_ORDER,
  getAppConfig,
  saveAppConfig,
  type SideDock,
} from '../../lib/appConfig';
import { isSupabaseConfigured } from '../../lib/supabase';
import { friendsService } from '../../services/friendsService';
import { musicService, trackToPlayerTrack } from '../../services/musicService';
import type { Playlist, Profile, Track } from '../../types/domain';
import type { PlayerTrack } from '../../types/navigation';

export interface MusicViewProps {
  userId: string | null;
  activeRoomId: string | null;
  currentTrack: PlayerTrack | null;
  isPlaying: boolean;
  listenTogetherMode: ListenTogetherMode;
  listenerPaused?: boolean;
  audioError: string | null;
  onPlayTrack: (track: PlayerTrack, queue?: PlayerTrack[]) => void;
  onStartListenTogether: () => void;
  onJoinListenTogether: (hostUserId: string) => void;
  onStopListenTogether: () => void;
  onResyncListener?: () => void;
  onClearError?: () => void;
}

type LibraryTab = 'my' | 'friends' | 'playlists';

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '00:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MusicView({
  userId,
  activeRoomId,
  currentTrack,
  isPlaying,
  listenTogetherMode,
  listenerPaused = false,
  audioError,
  onPlayTrack,
  onStartListenTogether,
  onJoinListenTogether,
  onStopListenTogether,
  onResyncListener,
  onClearError,
}: MusicViewProps) {
  const [libraryTab, setLibraryTab] = useState<LibraryTab>('my');
  const [libraryFilter, setLibraryFilter] = useState('');
  const [myTracks, setMyTracks] = useState<Track[]>([]);
  const [friendsTracks, setFriendsTracks] = useState<Track[]>([]);
  const [friendProfiles, setFriendProfiles] = useState<Profile[]>([]);
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);

  // Add by link form
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkArtist, setLinkArtist] = useState('');
  const [addingLink, setAddingLink] = useState(false);

  // Create playlist form
  const [playlistName, setPlaylistName] = useState('');
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<Track[]>([]);
  const [loadingPlaylistTracks, setLoadingPlaylistTracks] = useState(false);

  // Remote search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlayerTrack[]>([]);
  const [searching, setSearching] = useState(false);

  // Listen together join input
  const [joinHostId, setJoinHostId] = useState('');

  // Feedback
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [musicLibraryWidth, setMusicLibraryWidth] = useState<number>(
    () => getAppConfig().musicLibraryWidth,
  );
  const [musicSidebarDock, setMusicSidebarDock] = useState<SideDock>(
    () => getAppConfig().musicSidebarDock,
  );
  const [musicRightOrder, setMusicRightOrder] = useState<string[]>(
    () => getAppConfig().musicRightOrder,
  );
  const [enableDragLayout, setEnableDragLayout] = useState<boolean>(
    () => getAppConfig().enableDragLayout,
  );
  const [enableResizeLayout, setEnableResizeLayout] = useState<boolean>(
    () => getAppConfig().enableResizeLayout,
  );
  const [draggingMusicSidebar, setDraggingMusicSidebar] = useState(false);
  const [draggedRightCard, setDraggedRightCard] = useState<string | null>(null);
  const [downloadDir, setDownloadDir] = useState<string>(
    () => getAppConfig().musicDownloadDir,
  );
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      const cfg = getAppConfig();
      setMusicLibraryWidth(cfg.musicLibraryWidth);
      setMusicSidebarDock(cfg.musicSidebarDock);
      setMusicRightOrder(cfg.musicRightOrder);
      setEnableDragLayout(cfg.enableDragLayout);
      setEnableResizeLayout(cfg.enableResizeLayout);
      setDownloadDir(cfg.musicDownloadDir);
    };
    window.addEventListener('squad:app-config-changed', sync);
    return () => window.removeEventListener('squad:app-config-changed', sync);
  }, []);

  const effectiveMusicDock = enableDragLayout
    ? musicSidebarDock
    : DEFAULT_APP_CONFIG.musicSidebarDock;
  const effectiveMusicWidth = enableResizeLayout
    ? musicLibraryWidth
    : DEFAULT_APP_CONFIG.musicLibraryWidth;
  const effectiveRightOrder = enableDragLayout
    ? musicRightOrder
    : [...DEFAULT_MUSIC_RIGHT_ORDER];

  const handleStartResizeLibrary = (e: ReactMouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = musicLibraryWidth;
    let latestW = startW;
    const onMove = (ev: MouseEvent) => {
      const delta = musicSidebarDock === 'right' ? startX - ev.clientX : ev.clientX - startX;
      latestW = Math.min(620, Math.max(260, Math.round(startW + delta)));
      setMusicLibraryWidth(latestW);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      void saveAppConfig({ musicLibraryWidth: latestW });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleChooseDownloadFolder = async () => {
    const picker = window.squadElectron?.chooseDownloadFolder;
    if (!picker) {
      setStatusMessage('Выбор папки доступен в десктопной версии приложения');
      return;
    }
    const chosen = await picker();
    if (chosen) {
      setDownloadDir(chosen);
      await saveAppConfig({ musicDownloadDir: chosen });
      setStatusMessage(`Папка для скачивания: ${chosen}`);
    }
  };

  const handleDownloadTrack = async (track: {
    id: string;
    title: string;
    artist: string;
    source_url: string;
  }) => {
    setLocalError(null);
    setStatusMessage(null);
    setDownloadingId(track.id);
    try {
      const filename = `${track.artist} - ${track.title}`;
      const dl = window.squadElectron?.downloadAudioFile;
      if (dl) {
        let resolvedUrl = track.source_url;
        if (window.squadElectron?.musicResolve && !/\.(mp3|wav|ogg|m4a|flac)(\?|$)/i.test(resolvedUrl)) {
          try {
            const res = await window.squadElectron.musicResolve(resolvedUrl);
            if (res.ok && res.streamUrl) resolvedUrl = res.streamUrl;
          } catch {
            // Keep original URL
          }
        }
        const result = await dl(resolvedUrl, filename, downloadDir || undefined);
        if (!result.ok) {
          throw new Error(result.error ?? 'Не удалось скачать трек');
        }
        setStatusMessage(`Скачано: ${result.filePath}`);
      } else {
        const a = document.createElement('a');
        a.href = track.source_url;
        a.download = `${filename}.mp3`;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setStatusMessage(`Запущено скачивание: ${filename}`);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Ошибка скачивания');
    } finally {
      setDownloadingId(null);
    }
  };

  const loadLibrary = useCallback(async () => {
    if (!userId || !isSupabaseConfigured()) return;
    setLoadingLibrary(true);
    try {
      const [mine, friends, lists, friendships] = await Promise.all([
        musicService.listMyTracks(userId),
        musicService.listFriendsTracks(userId),
        musicService.listPlaylists(userId),
        friendsService.listFriends(userId).catch(() => []),
      ]);
      const acceptedProfiles = friendships
        .filter((f) => f.status === 'accepted')
        .map((f) => (f.requester_id === userId ? f.addressee : f.requester))
        .filter((p): p is Profile => Boolean(p));
      setMyTracks(mine);
      setFriendsTracks(friends);
      setPlaylists(lists);
      setFriendProfiles(acceptedProfiles);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Не удалось загрузить медиатеку');
    } finally {
      setLoadingLibrary(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  const filteredMyTracks = useMemo(() => {
    const q = libraryFilter.trim().toLowerCase();
    if (!q) return myTracks;
    return myTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q),
    );
  }, [myTracks, libraryFilter]);

  const filteredFriendsTracks = useMemo(() => {
    const q = libraryFilter.trim().toLowerCase();
    if (!q) return friendsTracks;
    return friendsTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q),
    );
  }, [friendsTracks, libraryFilter]);

  const handleAddByLink = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setStatusMessage(null);

    if (!userId) {
      setLocalError('Войдите в аккаунт, чтобы добавлять треки в медиатеку');
      return;
    }

    setAddingLink(true);
    try {
      const created = await musicService.addTrackByLink(
        userId,
        linkUrl,
        linkTitle,
        linkArtist,
      );
      setMyTracks((prev) => [created, ...prev]);
      setLinkUrl('');
      setLinkTitle('');
      setLinkArtist('');
      setLibraryTab('my');
      setStatusMessage(`Трек «${created.title}» добавлен в медиатеку`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Ошибка добавления ссылки');
    } finally {
      setAddingLink(false);
    }
  };

  const handleCreatePlaylist = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setStatusMessage(null);

    if (!userId) {
      setLocalError('Войдите в аккаунт, чтобы создать плейлист');
      return;
    }

    setCreatingPlaylist(true);
    try {
      const created = await musicService.createPlaylist(userId, playlistName);
      setPlaylists((prev) => [created, ...prev]);
      setPlaylistName('');
      setStatusMessage(`Плейлист «${created.title}» создан`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Ошибка создания плейлиста');
    } finally {
      setCreatingPlaylist(false);
    }
  };

  const handleSelectPlaylist = async (playlistId: string) => {
    if (selectedPlaylistId === playlistId) {
      setSelectedPlaylistId(null);
      setPlaylistTracks([]);
      return;
    }
    setSelectedPlaylistId(playlistId);
    setLoadingPlaylistTracks(true);
    setLocalError(null);
    try {
      const tracks = await musicService.listPlaylistTracks(playlistId);
      setPlaylistTracks(tracks);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Не удалось загрузить треки плейлиста',
      );
    } finally {
      setLoadingPlaylistTracks(false);
    }
  };

  const handleAddToPlaylist = async (playlistId: string, track: Track) => {
    if (!playlistId) return;
    setLocalError(null);
    try {
      await musicService.addTrackToPlaylist(playlistId, track.id);
      if (selectedPlaylistId === playlistId) {
        const refreshed = await musicService.listPlaylistTracks(playlistId);
        setPlaylistTracks(refreshed);
      }
      const pl = playlists.find((p) => p.id === playlistId);
      setStatusMessage(
        `Трек «${track.title}» добавлен в плейлист «${pl?.title ?? ''}»`,
      );
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Не удалось добавить трек в плейлист',
      );
    }
  };

  const handleSearchRemote = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setStatusMessage(null);

    if (!searchQuery.trim()) return;

    setSearching(true);
    try {
      const res = await musicService.searchRemoteTracks(searchQuery);
      if (res.error) {
        setLocalError(res.error);
      }
      setSearchResults(res.tracks);
      if (!res.error && res.tracks.length === 0) {
        setStatusMessage('По вашему запросу ничего не найдено');
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Ошибка поиска треков');
    } finally {
      setSearching(false);
    }
  };

  const handleSaveTrack = async (track: PlayerTrack | Track) => {
    setLocalError(null);
    setStatusMessage(null);

    if (!userId) {
      setLocalError('Войдите в аккаунт, чтобы сохранять треки');
      return;
    }

    try {
      const saved = await musicService.saveTrackToAccount(userId, track);
      setMyTracks((prev) =>
        prev.some((t) => t.id === saved.id) ? prev : [saved, ...prev],
      );
      setStatusMessage(`Трек «${saved.title}» сохранён к вам в библиотеку`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Не удалось сохранить трек');
    }
  };

  const handleDeleteTrack = async (trackId: string) => {
    setLocalError(null);
    setStatusMessage(null);
    try {
      await musicService.deleteTrack(trackId);
      setMyTracks((prev) => prev.filter((t) => t.id !== trackId));
      setPlaylistTracks((prev) => prev.filter((t) => t.id !== trackId));
      setStatusMessage('Трек удалён из вашей библиотеки');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Не удалось удалить трек');
    }
  };

  const handleRemoveFromPlaylist = async (playlistId: string, trackId: string) => {
    setLocalError(null);
    try {
      await musicService.removeTrackFromPlaylist(playlistId, trackId);
      setPlaylistTracks((prev) => prev.filter((t) => t.id !== trackId));
      setStatusMessage('Трек убран из плейлиста');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Не удалось убрать трек из плейлиста');
    }
  };

  const handleDeletePlaylist = async (playlistId: string) => {
    setLocalError(null);
    try {
      await musicService.deletePlaylist(playlistId);
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      if (selectedPlaylistId === playlistId) {
        setSelectedPlaylistId(null);
        setPlaylistTracks([]);
      }
      setStatusMessage('Плейлист удалён');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Не удалось удалить плейлист');
    }
  };

  const visibleError = localError || audioError;
  const activeTrackCount =
    libraryTab === 'friends' ? filteredFriendsTracks.length : filteredMyTracks.length;

  const reorderRightCard = (targetId: string) => {
    if (!draggedRightCard || draggedRightCard === targetId) return;
    const next = [...musicRightOrder];
    const fromIdx = next.indexOf(draggedRightCard);
    const toIdx = next.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    next.splice(fromIdx, 1);
    next.splice(toIdx, 0, draggedRightCard);
    setMusicRightOrder(next);
    setDraggedRightCard(null);
    void saveAppConfig({ musicRightOrder: next });
  };

  return (
    <div
      className={`relative h-full w-full flex bg-[#141417] text-[#F4F4F5] overflow-hidden ${
        effectiveMusicDock === 'right' ? 'flex-row-reverse' : 'flex-row'
      }`}
    >
      {/* Left Library Column */}
      <aside
        style={{ width: `${effectiveMusicWidth}px` }}
        className={`relative shrink-0 bg-[#18181B] flex flex-col min-w-[260px] max-w-[620px] ${
          effectiveMusicDock === 'right' ? 'border-l border-[#2E2E34]' : 'border-r border-[#2E2E34]'
        }`}
      >
        {enableDragLayout && (
          <div
            draggable
            title="Перетащите панель библиотеки влево или вправо"
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', 'dock:music-sidebar');
              requestAnimationFrame(() => setDraggingMusicSidebar(true));
            }}
            onDragEnd={() => setDraggingMusicSidebar(false)}
            className="flex items-center justify-center border-b border-[#2E2E34] bg-[#141417] py-0.5 font-mono text-[9px] text-[#52525B] cursor-grab active:cursor-grabbing hover:text-[#84CC16]"
          >
            ⋮⋮ БИБЛИОТЕКА
          </div>
        )}
        {enableResizeLayout && (
          <div
            role="separator"
            aria-orientation="vertical"
            title="Потяните для изменения ширины окна музыки"
            onMouseDown={handleStartResizeLibrary}
            className={`absolute top-0 bottom-0 z-10 w-1 cursor-col-resize hover:bg-[#84CC16]/60 ${
              effectiveMusicDock === 'right' ? 'left-0' : 'right-0'
            }`}
          />
        )}
        <div className="p-4 border-b border-[#2E2E34] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-mono text-xs font-semibold tracking-wide text-[#F4F4F5]">
              [ СОХРАНЁННАЯ БИБЛИОТЕКА ]
            </h2>
            <span className="font-mono text-[10px] text-[#84CC16] bg-[#242429] border border-[#2E2E34] px-2 py-0.5 rounded">
              [{activeTrackCount} ТРЕКОВ]
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 rounded border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-[10px]">
            <span className="truncate text-[#A1A1AA]" title={downloadDir || 'Загрузки (по умолчанию)'}>
              Папка: {downloadDir || 'Загрузки'}
            </span>
            <button
              type="button"
              onClick={() => void handleChooseDownloadFolder()}
              className="inline-flex shrink-0 items-center gap-1 border border-[#2E2E34] bg-[#242429] px-2 py-0.5 text-[#84CC16] hover:border-[#84CC16]"
            >
              <FolderOpen className="h-3 w-3" />
              [ ПАПКА ]
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={libraryFilter}
              onChange={(e) => setLibraryFilter(e.target.value)}
              placeholder="ПОИСК В МЕДИАТЕКЕ..."
              aria-label="Поиск в медиатеке"
              className="w-full h-8 pl-8 pr-3 rounded bg-[#1E1E22] border border-[#2E2E34] focus:border-[#84CC16] outline-none font-mono text-xs text-[#F4F4F5] placeholder:text-[#71717A]"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setLibraryTab('my')}
              className={`flex-1 whitespace-nowrap py-1.5 px-2 rounded border font-mono text-[10px] transition-colors ${
                libraryTab === 'my'
                  ? 'bg-[#84CC16]/15 border-[#84CC16] text-[#84CC16]'
                  : 'bg-[#1E1E22] border-[#2E2E34] text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              [ МОИ ТРЕКИ ]
            </button>
            <button
              type="button"
              onClick={() => {
                setLibraryTab('friends');
                setSelectedFriendId(null);
              }}
              className={`flex-1 whitespace-nowrap py-1.5 px-2 rounded border font-mono text-[10px] transition-colors ${
                libraryTab === 'friends'
                  ? 'bg-[#84CC16]/15 border-[#84CC16] text-[#84CC16]'
                  : 'bg-[#1E1E22] border-[#2E2E34] text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              [ ТРЕКИ ДРУЗЕЙ ]
            </button>
            <button
              type="button"
              onClick={() => setLibraryTab('playlists')}
              className={`flex-1 whitespace-nowrap py-1.5 px-2 rounded border font-mono text-[10px] transition-colors ${
                libraryTab === 'playlists'
                  ? 'bg-[#84CC16]/15 border-[#84CC16] text-[#84CC16]'
                  : 'bg-[#1E1E22] border-[#2E2E34] text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              [ ПЛЕЙЛИСТЫ ]
            </button>
          </div>
        </div>

        {/* Library List */}
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
          {loadingLibrary && (
            <div className="font-mono text-xs text-[#71717A] p-3 text-center">
              ЗАГРУЗКА МЕДИАТЕКИ...
            </div>
          )}

          {libraryTab === 'my' &&
            !loadingLibrary &&
            (filteredMyTracks.length === 0 ? (
              <div className="border border-dashed border-[#2E2E34] rounded p-4 text-center font-mono text-xs text-[#71717A]">
                У вас пока нет сохранённых треков. Добавьте ссылку или найдите трек через поиск.
              </div>
            ) : (
              filteredMyTracks.map((track) => {
                const isActive = currentTrack?.source_url === track.source_url;
                const queue = filteredMyTracks.map(trackToPlayerTrack);
                return (
                  <div
                    key={track.id}
                    onClick={() => onPlayTrack(trackToPlayerTrack(track), queue)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onPlayTrack(trackToPlayerTrack(track), queue);
                      }
                    }}
                    className={`group p-2.5 rounded border cursor-pointer transition-colors flex items-center gap-3 ${
                      isActive
                        ? 'bg-[#242429] border-[#84CC16]'
                        : 'bg-[#1E1E22] border-[#2E2E34] hover:border-[#3F3F46]'
                    }`}
                  >
                    <div className="w-11 h-11 shrink-0 rounded bg-[#141417] border border-[#2E2E34] overflow-hidden flex items-center justify-center">
                      {track.cover_url ? (
                        <img
                          src={track.cover_url}
                          alt={track.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Music
                          className={`w-4 h-4 ${
                            isActive ? 'text-[#84CC16]' : 'text-[#A1A1AA]'
                          }`}
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-xs font-semibold text-[#F4F4F5] truncate">
                        {track.title}
                      </div>
                      <div className="font-mono text-[11px] text-[#A1A1AA] truncate">
                        {track.artist} • [{formatDuration(track.duration_sec)}]
                      </div>
                      <div className="flex items-center gap-1 mt-1">
                        {track.is_public && (
                          <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-[#141417] border border-[#2E2E34] text-[#A1A1AA]">
                            [ОБЩИЙ]
                          </span>
                        )}
                        {isActive && (
                          <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-[#84CC16]/15 border border-[#84CC16]/40 text-[#84CC16]">
                            {isPlaying ? '[ИГРАЕТ]' : '[ВЫБРАН]'}
                          </span>
                        )}
                      </div>
                    </div>
                    {playlists.length > 0 && (
                      <select
                        aria-label={`Добавить ${track.title} в плейлист`}
                        defaultValue=""
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const plId = e.target.value;
                          if (plId) {
                            void handleAddToPlaylist(plId, track);
                            e.target.value = '';
                          }
                        }}
                        className="h-7 max-w-[96px] shrink-0 rounded border border-[#2E2E34] bg-[#141417] px-1 font-mono text-[10px] text-[#A1A1AA] hover:border-[#84CC16] focus:outline-none"
                      >
                        <option value="">+ ПЛ</option>
                        {playlists.map((pl) => (
                          <option key={pl.id} value={pl.id}>
                            {pl.title}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      disabled={downloadingId === track.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDownloadTrack(track);
                      }}
                      title="Скачать трек"
                      aria-label={`Скачать ${track.title}`}
                      className="h-7 w-7 shrink-0 rounded border border-[#2E2E34] bg-[#141417] flex items-center justify-center text-[#A1A1AA] hover:border-[#84CC16] hover:text-[#84CC16] disabled:opacity-40"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    {userId && track.uploader_id === userId && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteTrack(track.id);
                        }}
                        title="Удалить трек"
                        aria-label={`Удалить ${track.title}`}
                        className="h-7 w-7 shrink-0 rounded border border-[#2E2E34] bg-[#141417] flex items-center justify-center text-[#71717A] hover:border-red-500/60 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <Play className="w-4 h-4 text-[#84CC16] opacity-0 group-hover:opacity-100 shrink-0 transition-opacity" />
                  </div>
                );
              })
            ))}

          {libraryTab === 'friends' &&
            !loadingLibrary &&
            (() => {
              if (!selectedFriendId) {
                const q = libraryFilter.trim().toLowerCase();
                const visibleFriends = friendProfiles.filter(
                  (f) =>
                    !q ||
                    f.display_name.toLowerCase().includes(q) ||
                    f.handle.toLowerCase().includes(q),
                );
                if (visibleFriends.length === 0) {
                  return (
                    <div className="border border-dashed border-[#2E2E34] rounded p-4 text-center font-mono text-xs text-[#71717A]">
                      {friendProfiles.length === 0
                        ? 'Добавьте друзей, чтобы видеть их треки.'
                        : 'Друзья не найдены.'}
                    </div>
                  );
                }
                return visibleFriends.map((friend) => {
                  const count = friendsTracks.filter((t) => t.uploader_id === friend.id).length;
                  return (
                    <button
                      key={friend.id}
                      type="button"
                      onClick={() => setSelectedFriendId(friend.id)}
                      className="flex w-full items-center justify-between gap-3 rounded border border-[#2E2E34] bg-[#1E1E22] p-2.5 text-left transition-colors hover:border-[#84CC16]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded border border-[#2E2E34] bg-[#141417] font-mono text-xs font-bold text-[#84CC16]">
                          {friend.avatar_url ? (
                            <img
                              src={friend.avatar_url}
                              alt={friend.display_name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            (friend.display_name || friend.handle).slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-mono text-xs font-bold text-[#F4F4F5]">
                            {friend.display_name || `@${friend.handle}`}
                          </div>
                          <div className="truncate font-mono text-[10px] text-[#71717A]">
                            @{friend.handle}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 rounded border border-[#2E2E34] bg-[#141417] px-2 py-0.5 font-mono text-[10px] text-[#84CC16]">
                        {count} трек.
                      </span>
                    </button>
                  );
                });
              }

              const selectedFriend = friendProfiles.find((f) => f.id === selectedFriendId);
              const selectedFriendTracks = filteredFriendsTracks.filter(
                (t) => t.uploader_id === selectedFriendId,
              );
              const queue = selectedFriendTracks.map(trackToPlayerTrack);

              return (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 border-b border-[#2E2E34] pb-2">
                    <button
                      type="button"
                      onClick={() => setSelectedFriendId(null)}
                      className="inline-flex items-center gap-1 rounded border border-[#2E2E34] bg-[#1E1E22] px-2.5 py-1 font-mono text-[10px] font-bold text-[#F4F4F5] hover:border-[#84CC16] hover:text-[#84CC16]"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      [ НАЗАД ]
                    </button>
                    <span className="truncate font-mono text-xs font-bold text-[#84CC16]">
                      {selectedFriend
                        ? selectedFriend.display_name || `@${selectedFriend.handle}`
                        : 'Треки друга'}
                    </span>
                  </div>

                  {selectedFriendTracks.length === 0 ? (
                    <div className="border border-dashed border-[#2E2E34] rounded p-4 text-center font-mono text-xs text-[#71717A]">
                      У этого друга пока нет прикреплённых треков.
                    </div>
                  ) : (
                    selectedFriendTracks.map((track) => {
                      const isActive = currentTrack?.source_url === track.source_url;
                      return (
                        <div
                          key={track.id}
                          className={`p-2.5 rounded border transition-colors flex items-center gap-3 ${
                            isActive
                              ? 'bg-[#242429] border-[#84CC16]'
                              : 'bg-[#1E1E22] border-[#2E2E34] hover:border-[#3F3F46]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onPlayTrack(trackToPlayerTrack(track), queue)}
                            className="w-9 h-9 shrink-0 rounded bg-[#141417] border border-[#2E2E34] flex items-center justify-center text-[#84CC16] hover:border-[#84CC16]"
                            aria-label={`Воспроизвести ${track.title}`}
                          >
                            <Play className="w-4 h-4" />
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="font-mono text-xs font-semibold text-[#F4F4F5] truncate">
                              {track.title}
                            </div>
                            <div className="font-mono text-[11px] text-[#A1A1AA] truncate">
                              {track.artist} • [{formatDuration(track.duration_sec)}]
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {playlists.length > 0 && (
                              <select
                                aria-label={`Добавить ${track.title} в плейлист`}
                                defaultValue=""
                                onChange={(e) => {
                                  const plId = e.target.value;
                                  if (plId) {
                                    void handleAddToPlaylist(plId, track);
                                    e.target.value = '';
                                  }
                                }}
                                className="h-8 max-w-[90px] rounded border border-[#2E2E34] bg-[#141417] px-1 font-mono text-[10px] text-[#A1A1AA] hover:border-[#84CC16] focus:outline-none"
                              >
                                <option value="">+ ПЛ</option>
                                {playlists.map((pl) => (
                                  <option key={pl.id} value={pl.id}>
                                    {pl.title}
                                  </option>
                                ))}
                              </select>
                            )}
                            <button
                              type="button"
                              disabled={downloadingId === track.id}
                              onClick={() => void handleDownloadTrack(track)}
                              title="Скачать трек"
                              aria-label={`Скачать ${track.title}`}
                              className="h-8 px-2 rounded bg-[#242429] border border-[#2E2E34] hover:border-[#84CC16] text-[#F4F4F5] hover:text-[#84CC16] font-mono text-[10px] flex items-center gap-1 shrink-0 disabled:opacity-40"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSaveTrack(track)}
                              title="Сохранить к себе"
                              aria-label={`Сохранить ${track.title}`}
                              className="h-8 px-2 rounded bg-[#242429] border border-[#2E2E34] hover:border-[#84CC16] text-[#F4F4F5] hover:text-[#84CC16] font-mono text-[10px] flex items-center gap-1 shrink-0"
                            >
                              <BookmarkPlus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              );
            })()}

          {libraryTab === 'playlists' && (
            <div className="flex flex-col gap-3">
              <form onSubmit={(e) => void handleCreatePlaylist(e)} className="flex gap-1.5">
                <input
                  type="text"
                  value={playlistName}
                  onChange={(e) => setPlaylistName(e.target.value)}
                  placeholder="Название плейлиста..."
                  aria-label="Название нового плейлиста"
                  className="flex-1 h-8 px-2.5 rounded bg-[#1E1E22] border border-[#2E2E34] focus:border-[#84CC16] outline-none font-mono text-xs text-[#F4F4F5] placeholder:text-[#71717A]"
                />
                <button
                  type="submit"
                  disabled={creatingPlaylist}
                  className="h-8 px-2.5 rounded bg-[#84CC16] text-[#141417] font-mono text-[11px] font-semibold flex items-center gap-1 hover:brightness-110 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>СОЗДАТЬ</span>
                </button>
              </form>

              {playlists.length === 0 ? (
                <div className="border border-dashed border-[#2E2E34] rounded p-4 text-center font-mono text-xs text-[#71717A]">
                  Плейлистов пока нет. Создайте первый плейлист выше.
                </div>
              ) : (
                playlists.map((pl) => {
                  const isExpanded = selectedPlaylistId === pl.id;
                  return (
                    <div
                      key={pl.id}
                      className={`rounded border transition-colors ${
                        isExpanded
                          ? 'border-[#84CC16] bg-[#242429]'
                          : 'border-[#2E2E34] bg-[#1E1E22]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 p-3">
                        <button
                          type="button"
                          onClick={() => void handleSelectPlaylist(pl.id)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <div className="w-9 h-9 shrink-0 rounded bg-[#242429] border border-[#2E2E34] flex items-center justify-center text-[#FB923C]">
                            <ListMusic className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="font-mono text-xs font-semibold text-[#F4F4F5] truncate">
                              {pl.title}
                            </div>
                            <div className="font-mono text-[10px] text-[#71717A]">
                              {pl.is_public ? '[ ОТКРЫТЫЙ ]' : '[ ЛИЧНЫЙ ]'}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeletePlaylist(pl.id)}
                          title="Удалить плейлист"
                          aria-label={`Удалить плейлист ${pl.title}`}
                          className="h-7 w-7 shrink-0 rounded border border-[#2E2E34] bg-[#141417] flex items-center justify-center text-[#71717A] hover:border-red-500/60 hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="border-t border-[#2E2E34] px-3 py-2 space-y-1.5">
                          {loadingPlaylistTracks ? (
                            <p className="font-mono text-[11px] text-[#71717A]">
                              ЗАГРУЗКА...
                            </p>
                          ) : playlistTracks.length === 0 ? (
                            <p className="font-mono text-[11px] text-[#71717A]">
                              Плейлист пуст. Добавьте треки через «+ ПЛ».
                            </p>
                          ) : (
                            playlistTracks.map((tr) => {
                              const queue = playlistTracks.map(trackToPlayerTrack);
                              return (
                                <div
                                  key={tr.id}
                                  className="flex w-full items-center justify-between gap-2 rounded border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 hover:border-[#84CC16]"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onPlayTrack(trackToPlayerTrack(tr), queue)
                                    }
                                    className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                                  >
                                    <div className="min-w-0">
                                      <div className="truncate font-mono text-[11px] text-[#F4F4F5]">
                                        {tr.title}
                                      </div>
                                      <div className="truncate font-mono text-[10px] text-[#71717A]">
                                        {tr.artist}
                                      </div>
                                    </div>
                                    <Play className="h-3.5 w-3.5 shrink-0 text-[#84CC16]" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoveFromPlaylist(pl.id, tr.id)}
                                    title="Убрать из плейлиста"
                                    aria-label={`Убрать ${tr.title} из плейлиста`}
                                    className="h-6 w-6 shrink-0 rounded border border-[#2E2E34] bg-[#1E1E22] flex items-center justify-center text-[#71717A] hover:border-red-500/60 hover:text-red-400"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Right Main Area */}
      <main className="flex-1 min-w-0 flex flex-col overflow-y-auto p-4 lg:p-5 gap-4 lg:gap-5">
        {/* Alerts */}
        {visibleError && (
          <div
            role="alert"
            className="rounded border border-[#FB923C] bg-[#FB923C]/10 px-4 py-2.5 flex items-center justify-between gap-3"
          >
            <span className="font-mono text-xs text-[#FB923C]">{visibleError}</span>
            <button
              type="button"
              onClick={() => {
                setLocalError(null);
                onClearError?.();
              }}
              aria-label="Закрыть ошибку"
              className="text-[#FB923C] hover:text-[#F4F4F5]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {statusMessage && (
          <div className="rounded border border-[#84CC16]/60 bg-[#84CC16]/10 px-4 py-2 flex items-center justify-between gap-3">
            <span className="font-mono text-xs text-[#84CC16]">{statusMessage}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              aria-label="Закрыть уведомление"
              className="text-[#84CC16] hover:text-[#F4F4F5]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {draggingMusicSidebar && enableDragLayout && (
          <div className="pointer-events-none absolute inset-0 z-50 flex justify-between bg-black/30 p-3 font-mono text-xs font-bold">
            {(['left', 'right'] as const).map((side) => (
              <div
                key={side}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  setMusicSidebarDock(side);
                  setDraggingMusicSidebar(false);
                  void saveAppConfig({ musicSidebarDock: side });
                }}
                className="pointer-events-auto flex w-28 items-center justify-center border-2 border-dashed border-[#84CC16] bg-[#141417]/85 text-[#84CC16] hover:bg-[#84CC16]/20"
              >
                {side === 'left' ? '◀ ВЛЕВО' : 'ВПРАВО ▶'}
              </div>
            ))}
          </div>
        )}
        {/* Listen Together Panel */}
        <section
          draggable={enableDragLayout}
          onDragStart={() => {
            if (enableDragLayout) setDraggedRightCard('listen_together');
          }}
          onDragOver={(e) => {
            if (enableDragLayout && draggedRightCard && draggedRightCard !== 'listen_together') e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (enableDragLayout) reorderRightCard('listen_together');
          }}
          onDragEnd={() => setDraggedRightCard(null)}
          style={{ order: effectiveRightOrder.indexOf('listen_together') }}
          className={`rounded-lg border border-[#2E2E34] bg-[#18181B] p-4 flex flex-col gap-3 ${
            enableDragLayout ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-[#FB923C]" />
              <h3 className="font-mono text-xs font-semibold text-[#F4F4F5]">
                [ СЛУШАТЬ ВМЕСТЕ ]
              </h3>
            </div>
            <span
              className={`font-mono text-[10px] px-2 py-0.5 rounded border ${
                listenTogetherMode === 'host'
                  ? 'bg-[#84CC16]/15 border-[#84CC16] text-[#84CC16]'
                  : listenTogetherMode === 'listener'
                    ? 'bg-[#FB923C]/15 border-[#FB923C] text-[#FB923C]'
                    : 'bg-[#242429] border-[#2E2E34] text-[#71717A]'
              }`}
            >
              {listenTogetherMode === 'host'
                ? '[ ХОСТ_DJ // ТРАНСЛЯЦИЯ ]'
                : listenTogetherMode === 'listener'
                  ? '[ СЛУШАТЕЛЬ // СИНХРОНИЗАЦИЯ ]'
                  : '[ РЕЖИМ: ВЫКЛ ]'}
            </span>
          </div>

          <p className="font-mono text-[11px] text-[#A1A1AA]">
            {activeRoomId
              ? `Активная комната для синхронизации: ${activeRoomId.slice(0, 8)}...`
              : 'Для совместного прослушивания выберите комнату во вкладке Чаты.'}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            {listenTogetherMode === 'off' ? (
              <>
                <button
                  type="button"
                  onClick={onStartListenTogether}
                  className="h-8 px-3 rounded bg-[#FB923C] text-[#141417] font-mono text-xs font-semibold hover:brightness-110 flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>[ СТАТЬ ХОСТОМ DJ ]</span>
                </button>
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <input
                    type="text"
                    value={joinHostId}
                    onChange={(e) => setJoinHostId(e.target.value)}
                    placeholder="@handle или ID хоста"
                    aria-label="ID или @handle хоста для подключения"
                    className="h-8 min-w-0 flex-1 sm:flex-initial px-2.5 rounded bg-[#1E1E22] border border-[#2E2E34] focus:border-[#84CC16] outline-none font-mono text-xs text-[#F4F4F5] placeholder:text-[#71717A]"
                  />
                  <button
                    type="button"
                    onClick={() => onJoinListenTogether(joinHostId)}
                    className="h-8 px-3 rounded bg-[#242429] border border-[#2E2E34] hover:border-[#84CC16] hover:text-[#84CC16] font-mono text-xs text-[#F4F4F5] shrink-0"
                  >
                    [ ПОДКЛЮЧИТЬСЯ ]
                  </button>
                </div>
              </>
            ) : (
              <>
                {listenTogetherMode === 'listener' && listenerPaused && (
                  <button
                    type="button"
                    onClick={onResyncListener}
                    className="h-8 px-3 rounded bg-[#FB923C]/15 border border-[#FB923C] text-[#FB923C] font-mono text-xs font-semibold hover:bg-[#FB923C] hover:text-[#141417] transition-colors"
                  >
                    [ НА ПАУЗЕ — СИНХР. ]
                  </button>
                )}
                <button
                  type="button"
                  onClick={onStopListenTogether}
                  className="h-8 px-3 rounded bg-[#242429] border border-[#FB923C] text-[#FB923C] font-mono text-xs hover:bg-[#FB923C]/10"
                >
                  [ ОТКЛЮЧИТЬСЯ ]
                </button>
              </>
            )}
          </div>
        </section>

        {/* Add Track By Link */}
        <section
          draggable={enableDragLayout}
          onDragStart={() => {
            if (enableDragLayout) setDraggedRightCard('add_link');
          }}
          onDragOver={(e) => {
            if (enableDragLayout && draggedRightCard && draggedRightCard !== 'add_link') e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (enableDragLayout) reorderRightCard('add_link');
          }}
          onDragEnd={() => setDraggedRightCard(null)}
          style={{ order: effectiveRightOrder.indexOf('add_link') }}
          className={`rounded-lg border border-[#2E2E34] bg-[#18181B] p-4 flex flex-col gap-3 ${
            enableDragLayout ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#84CC16]" />
            <h3 className="font-mono text-xs font-semibold text-[#F4F4F5]">
              [ ДОБАВИТЬ ПО ССЫЛКЕ ]
            </h3>
          </div>
          <p className="font-mono text-[11px] text-[#71717A]">
            Прямые ссылки на аудио (.mp3, .ogg, .flac, .m4a) или страницы Hitmo. Без скачивания на диск.
          </p>
          <form onSubmit={(e) => void handleAddByLink(e)} className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <input
              type="url"
              required
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://rus.hitmotop.com/... или .mp3"
              aria-label="Ссылка на аудиопоток"
              className="md:col-span-2 h-9 px-3 rounded bg-[#1E1E22] border border-[#2E2E34] focus:border-[#84CC16] outline-none font-mono text-xs text-[#F4F4F5] placeholder:text-[#71717A]"
            />
            <input
              type="text"
              value={linkTitle}
              onChange={(e) => setLinkTitle(e.target.value)}
              placeholder="Название (необяз.)"
              aria-label="Название трека"
              className="h-9 px-3 rounded bg-[#1E1E22] border border-[#2E2E34] focus:border-[#84CC16] outline-none font-mono text-xs text-[#F4F4F5] placeholder:text-[#71717A]"
            />
            <input
              type="text"
              value={linkArtist}
              onChange={(e) => setLinkArtist(e.target.value)}
              placeholder="Исполнитель (необяз.)"
              aria-label="Исполнитель трека"
              className="h-9 px-3 rounded bg-[#1E1E22] border border-[#2E2E34] focus:border-[#84CC16] outline-none font-mono text-xs text-[#F4F4F5] placeholder:text-[#71717A]"
            />
            <div className="md:col-span-4 flex justify-end">
              <button
                type="submit"
                disabled={addingLink}
                className="h-9 px-4 rounded bg-[#84CC16] text-[#141417] font-mono text-xs font-semibold hover:brightness-110 disabled:opacity-50"
              >
                {addingLink ? 'ПРОВЕРКА ПОТОКА...' : '[ ДОБАВИТЬ ТРЕК ]'}
              </button>
            </div>
          </form>
        </section>

        {/* Remote Search */}
        <section
          draggable={enableDragLayout}
          onDragStart={() => {
            if (enableDragLayout) setDraggedRightCard('search');
          }}
          onDragOver={(e) => {
            if (enableDragLayout && draggedRightCard && draggedRightCard !== 'search') e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (enableDragLayout) reorderRightCard('search');
          }}
          onDragEnd={() => setDraggedRightCard(null)}
          style={{ order: effectiveRightOrder.indexOf('search') }}
          className={`rounded-lg border border-[#2E2E34] bg-[#18181B] p-4 flex flex-col gap-3 flex-1 min-h-[240px] ${
            enableDragLayout ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          <div className="flex items-center gap-2">
            <Disc3 className="w-4 h-4 text-[#84CC16]" />
            <h3 className="font-mono text-xs font-semibold text-[#F4F4F5]">
              [ ПОИСК ]
            </h3>
          </div>

          <form onSubmit={(e) => void handleSearchRemote(e)} className="flex gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Введите исполнителя или название трека (Hitmo)..."
              aria-label="Поиск музыки по Hitmo"
              className="flex-1 h-9 px-3 rounded bg-[#1E1E22] border border-[#2E2E34] focus:border-[#84CC16] outline-none font-mono text-xs text-[#F4F4F5] placeholder:text-[#71717A]"
            />
            <button
              type="submit"
              disabled={searching}
              className="h-9 px-4 rounded bg-[#242429] border border-[#84CC16] text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417] font-mono text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {searching ? 'ПОИСК...' : '[ НАЙТИ ]'}
            </button>
          </form>

          <div className="flex flex-col gap-2 overflow-y-auto">
            {searchResults.length === 0 ? (
              <div className="border border-dashed border-[#2E2E34] rounded p-6 text-center font-mono text-xs text-[#71717A]">
                Введите запрос выше, чтобы найти музыку и воспроизвести её без скачивания.
              </div>
            ) : (
              searchResults.map((item) => {
                const isActive = currentTrack?.source_url === item.source_url;
                return (
                  <div
                    key={item.id}
                    className={`p-2.5 rounded border flex items-center justify-between gap-3 ${
                      isActive
                        ? 'bg-[#242429] border-[#84CC16]'
                        : 'bg-[#1E1E22] border-[#2E2E34]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 shrink-0 rounded bg-[#141417] border border-[#2E2E34] overflow-hidden flex items-center justify-center">
                        {item.cover_url ? (
                          <img
                            src={item.cover_url}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Music className="w-4 h-4 text-[#84CC16]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-semibold text-[#F4F4F5] truncate">
                          {item.title}
                        </div>
                        <div className="font-mono text-[11px] text-[#A1A1AA] truncate">
                          {item.artist} • [{formatDuration(item.duration_sec)}]
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPlayTrack(item, searchResults)}
                        className="h-8 px-3 rounded bg-[#84CC16] text-[#141417] font-mono text-[11px] font-semibold hover:brightness-110 flex items-center gap-1"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>[ ИГРАТЬ ]</span>
                      </button>
                      <button
                        type="button"
                        disabled={downloadingId === item.id}
                        onClick={() => void handleDownloadTrack(item)}
                        title="Скачать трек"
                        aria-label={`Скачать ${item.title}`}
                        className="h-8 px-2.5 rounded bg-[#242429] border border-[#2E2E34] hover:border-[#84CC16] text-[#F4F4F5] hover:text-[#84CC16] font-mono text-[11px] flex items-center gap-1 disabled:opacity-40"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveTrack(item)}
                        className="h-8 px-3 rounded bg-[#242429] border border-[#2E2E34] hover:border-[#84CC16] text-[#F4F4F5] hover:text-[#84CC16] font-mono text-[11px] flex items-center gap-1"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        <span>[ К СЕБЕ ]</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
