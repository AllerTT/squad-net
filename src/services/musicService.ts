import { requireSupabase } from '../lib/supabase';
import { mapSupabaseErrorToRussian } from '../lib/supabaseErrors';
import type { Playlist, Track } from '../types/domain';
import type { PlayerTrack, RemoteMusicSearchResult } from '../types/navigation';

export type MusicUrlKind = 'direct' | 'hitmo' | 'youtube' | 'invalid';

const DIRECT_AUDIO_EXT_RE = /\.(mp3|ogg|wav|flac|m4a|aac|opus|webm|mpeg)$/i;

export function classifyMusicUrl(url: string): MusicUrlKind {
  const trimmed = url.trim();
  if (!trimmed) return 'invalid';

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return 'invalid';
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'invalid';
  }

  const host = parsed.hostname.toLowerCase();

  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtu.be'
  ) {
    return 'youtube';
  }

  if (
    host === 'hitmotop.com' ||
    host === 'rus.hitmotop.com' ||
    host === 'hitmo.top' ||
    host.endsWith('.hitmotop.com') ||
    host.endsWith('.hitmo.top')
  ) {
    return 'hitmo';
  }

  if (DIRECT_AUDIO_EXT_RE.test(parsed.pathname)) {
    return 'direct';
  }

  return 'invalid';
}

export function clampSeekTime(sec: number, duration: number): number {
  if (!Number.isFinite(sec) || !Number.isFinite(duration) || duration <= 0) {
    return 0;
  }
  return Math.min(duration, Math.max(0, sec));
}

export function buildPlaybackUrl(sourceUrl: string): string {
  const trimmed = sourceUrl.trim();
  if (!trimmed) return '';
  if (
    typeof window !== 'undefined' &&
    window.squadElectron &&
    (trimmed.startsWith('http://') || trimmed.startsWith('https://'))
  ) {
    return `squad-audio://stream?url=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

function deriveTitleFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1] ?? '';
    const cleaned = decodeURIComponent(last).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim();
    return cleaned || 'Без названия';
  } catch {
    return 'Без названия';
  }
}

export function trackToPlayerTrack(track: Track): PlayerTrack {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    duration_sec: track.duration_sec,
    source_url: track.source_url,
    ...(track.cover_url ? { cover_url: track.cover_url } : {}),
  };
}

export const musicService = {
  async listMyTracks(userId: string): Promise<Track[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('tracks')
      .select('*')
      .eq('uploader_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return (data ?? []) as Track[];
  },

  async listFriendsTracks(excludeUserId?: string): Promise<Track[]> {
    const client = requireSupabase();
    let query = client
      .from('tracks')
      .select('*')
      .eq('is_public', true)
      .order('created_at', { ascending: false })
      .limit(100);

    if (excludeUserId) {
      query = query.neq('uploader_id', excludeUserId);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return (data ?? []) as Track[];
  },

  async listPlaylists(userId: string): Promise<Playlist[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('playlists')
      .select('*')
      .eq('owner_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return (data ?? []) as Playlist[];
  },

  async createPlaylist(userId: string, name: string): Promise<Playlist> {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('Введите название плейлиста');
    }

    const client = requireSupabase();
    const { data, error } = await client
      .from('playlists')
      .insert({
        owner_id: userId,
        title: trimmed,
        is_public: false,
      })
      .select('*')
      .single();

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return data as Playlist;
  },

  async listPlaylistTracks(playlistId: string): Promise<Track[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('playlist_tracks')
      .select('position, track:tracks(*)')
      .eq('playlist_id', playlistId)
      .order('position', { ascending: true })
      .order('added_at', { ascending: true });

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return ((data ?? []) as unknown as Array<{ track?: Track | null }>)
      .map((row) => row.track)
      .filter((t): t is Track => Boolean(t));
  },

  async addTrackToPlaylist(playlistId: string, trackId: string): Promise<void> {
    const client = requireSupabase();
    const { error } = await client
      .from('playlist_tracks')
      .upsert(
        { playlist_id: playlistId, track_id: trackId },
        { onConflict: 'playlist_id,track_id', ignoreDuplicates: true },
      );

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async deleteTrack(trackId: string): Promise<void> {
    const client = requireSupabase();
    const { error } = await client.from('tracks').delete().eq('id', trackId);
    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async removeTrackFromPlaylist(playlistId: string, trackId: string): Promise<void> {
    const client = requireSupabase();
    const { error } = await client
      .from('playlist_tracks')
      .delete()
      .eq('playlist_id', playlistId)
      .eq('track_id', trackId);
    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async deletePlaylist(playlistId: string): Promise<void> {
    const client = requireSupabase();
    const { error } = await client.from('playlists').delete().eq('id', playlistId);
    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
  },

  async addTrackByLink(
    userId: string,
    url: string,
    title?: string,
    artist?: string,
  ): Promise<Track> {
    const trimmedUrl = url.trim();
    const kind = classifyMusicUrl(trimmedUrl);

    if (kind === 'invalid') {
      throw new Error(
        'Некорректная ссылка. Поддерживаются прямые ссылки на аудио (.mp3, .ogg, .flac) и Hitmo',
      );
    }

    if (kind === 'youtube') {
      throw new Error(
        'Ссылки YouTube не поддерживаются для прямого стриминга. Используйте прямую ссылку на аудио или поиск Hitmo',
      );
    }

    let resolvedStreamUrl = trimmedUrl;
    let resolvedTitle = title?.trim() || '';
    let resolvedArtist = artist?.trim() || '';
    let resolvedCover: string | null = null;
    let resolvedDuration = 0;

    if (kind === 'hitmo' && typeof window !== 'undefined' && window.squadElectron?.musicResolve) {
      const resolved = await window.squadElectron.musicResolve(trimmedUrl);
      if (!resolved.ok || !resolved.streamUrl) {
        throw new Error(resolved.error ?? 'Не удалось получить аудиопоток со страницы Hitmo');
      }
      resolvedStreamUrl = resolved.streamUrl;
      if (!resolvedTitle && resolved.title) resolvedTitle = resolved.title;
      if (!resolvedArtist && resolved.artist) resolvedArtist = resolved.artist;
      if (resolved.cover_url) resolvedCover = resolved.cover_url;
      if (resolved.duration_sec) resolvedDuration = resolved.duration_sec;
    }

    const finalTitle = resolvedTitle || deriveTitleFromUrl(resolvedStreamUrl);
    const finalArtist = resolvedArtist || 'Неизвестный исполнитель';

    const client = requireSupabase();
    const { data, error } = await client
      .from('tracks')
      .insert({
        uploader_id: userId,
        title: finalTitle,
        artist: finalArtist,
        duration_sec: resolvedDuration,
        source_url: resolvedStreamUrl,
        cover_url: resolvedCover,
        is_public: true,
      })
      .select('*')
      .single();

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return data as Track;
  },

  async saveTrackToAccount(userId: string, track: PlayerTrack | Track): Promise<Track> {
    const client = requireSupabase();

    const { data: existing, error: checkErr } = await client
      .from('tracks')
      .select('*')
      .eq('uploader_id', userId)
      .eq('source_url', track.source_url)
      .limit(1)
      .maybeSingle();

    if (checkErr) {
      throw new Error(mapSupabaseErrorToRussian(checkErr));
    }
    if (existing) {
      return existing as Track;
    }

    const { data, error } = await client
      .from('tracks')
      .insert({
        uploader_id: userId,
        title: track.title,
        artist: track.artist,
        duration_sec: track.duration_sec ?? 0,
        source_url: track.source_url,
        cover_url: track.cover_url ?? null,
        is_public: true,
      })
      .select('*')
      .single();

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }
    return data as Track;
  },

  async searchRemoteTracks(query: string): Promise<RemoteMusicSearchResult> {
    const trimmed = query.trim();
    if (!trimmed) {
      return { tracks: [] };
    }

    if (typeof window === 'undefined' || !window.squadElectron?.musicSearch) {
      return {
        tracks: [],
        error: 'Удалённый поиск доступен только в десктоп-приложении SQUAD_NET',
      };
    }

    return window.squadElectron.musicSearch(trimmed);
  },
};
