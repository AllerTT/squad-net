import type { IpcMain, Protocol } from 'electron';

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

const HITMO_ORIGIN = 'https://rus.hitmotop.com';
const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const FETCH_TIMEOUT_MS = 12000;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

function stripTags(input: string): string {
  return decodeHtmlEntities(input.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '));
}

function normalizeHitmoUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) return `${HITMO_ORIGIN}${trimmed}`;
  return trimmed;
}

export function parseDurationToSec(raw: string | number | undefined): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  }
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }
  const parts = trimmed.split(':').map((p) => Number.parseInt(p.trim(), 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return 0;
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

function isHitmoHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'hitmotop.com' ||
    host === 'rus.hitmotop.com' ||
    host === 'hitmo.top' ||
    host.endsWith('.hitmotop.com') ||
    host.endsWith('.hitmo.top')
  );
}

function isDirectAudioPath(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const lowerPath = parsed.pathname.toLowerCase();
    return (
      /\.(mp3|ogg|wav|flac|m4a|aac|opus|webm|mpeg)$/i.test(lowerPath) ||
      lowerPath.includes('/get/music/')
    );
  } catch {
    return false;
  }
}

export function mapHttpStatusToRussianError(status: number): string {
  if (status === 403) {
    return 'Доступ к аудиопотоку запрещён сервером (403)';
  }
  if (status === 404) {
    return 'Аудиофайл не найден на сервере (404)';
  }
  if (status === 429) {
    return 'Слишком много запросов к источнику аудио (429)';
  }
  if (status >= 500) {
    return `Сервер источника аудио временно недоступен (${status})`;
  }
  return `Ошибка загрузки аудиопотока (${status})`;
}

interface HitmoMusmeta {
  id?: string | number;
  title?: string;
  artist?: string;
  url?: string;
  img?: string;
  duration?: string | number;
}

function parseMusmetaBlock(block: string): HitmoMusmeta | null {
  const singleMatch = block.match(/data-musmeta='([^']+)'/i);
  const doubleMatch = block.match(/data-musmeta="([^"]+)"/i);
  const raw = singleMatch?.[1] ?? doubleMatch?.[1];
  if (!raw) return null;

  try {
    const decoded = decodeHtmlEntities(raw);
    const parsed = JSON.parse(decoded) as HitmoMusmeta;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function extractHitmoTracksFromHtml(html: string): RemoteTrackResult[] {
  if (!html || typeof html !== 'string') return [];

  const results: RemoteTrackResult[] = [];
  const seenUrls = new Set<string>();

  const liMatches = html.match(/<li[^>]*class="[^"]*tracks__item[^"]*"[^>]*>[\s\S]*?<\/li>/gi) ?? [];
  const blocks = liMatches.length > 0 ? liMatches : [html];

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const meta = parseMusmetaBlock(block);

    const fulltimeMatch = block.match(/class="[^"]*track__fulltime[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const durationFromHtml = parseDurationToSec(fulltimeMatch ? stripTags(fulltimeMatch[1]) : undefined);

    if (meta?.url) {
      const sourceUrl = normalizeHitmoUrl(meta.url);
      if (sourceUrl && !seenUrls.has(sourceUrl)) {
        seenUrls.add(sourceUrl);
        const durationSec = parseDurationToSec(meta.duration) || durationFromHtml;
        const coverUrl = meta.img ? normalizeHitmoUrl(meta.img) : undefined;
        results.push({
          id: meta.id ? `hitmo-${String(meta.id)}` : `hitmo-${i + 1}`,
          title: decodeHtmlEntities(meta.title || 'Без названия'),
          artist: decodeHtmlEntities(meta.artist || 'Неизвестный исполнитель'),
          duration_sec: durationSec,
          source_url: sourceUrl,
          ...(coverUrl ? { cover_url: coverUrl } : {}),
        });
      }
      continue;
    }

    const linkMatch = block.match(/href="([^"]*(?:\.mp3|\/get\/music\/)[^"]*)"/i);
    if (!linkMatch) continue;

    const sourceUrl = normalizeHitmoUrl(linkMatch[1]);
    if (!sourceUrl || seenUrls.has(sourceUrl)) continue;
    seenUrls.add(sourceUrl);

    const titleMatch = block.match(/class="[^"]*track__title[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const artistMatch = block.match(/class="[^"]*track__desc[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const imgMatch =
      block.match(/<img[^>]*src="([^"]+)"/i) ??
      block.match(/background-image:\s*url\(['"]?([^'")]+)['"]?\)/i);

    const coverUrl = imgMatch?.[1] ? normalizeHitmoUrl(imgMatch[1]) : undefined;
    results.push({
      id: `hitmo-${i + 1}`,
      title: titleMatch ? stripTags(titleMatch[1]) : 'Без названия',
      artist: artistMatch ? stripTags(artistMatch[1]) : 'Неизвестный исполнитель',
      duration_sec: durationFromHtml,
      source_url: sourceUrl,
      ...(coverUrl ? { cover_url: coverUrl } : {}),
    });
  }

  return results;
}

function buildUpstreamHeaders(targetUrl: string, rangeHeader?: string | null): Record<string, string> {
  let referer = HITMO_ORIGIN + '/';
  try {
    const parsed = new URL(targetUrl);
    referer = isHitmoHost(parsed.hostname) ? `${HITMO_ORIGIN}/` : `${parsed.origin}/`;
  } catch {
    // Fallback to HITMO_ORIGIN
  }

  const headers: Record<string, string> = {
    'User-Agent': DEFAULT_USER_AGENT,
    Referer: referer,
    'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
  };

  if (rangeHeader) {
    headers.Range = rangeHeader;
  }

  return headers;
}

export async function searchHitmoTracks(query: string): Promise<MusicSearchResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { tracks: [] };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const searchUrl = `${HITMO_ORIGIN}/search?q=${encodeURIComponent(trimmed)}`;
    const response = await fetch(searchUrl, {
      headers: {
        'User-Agent': DEFAULT_USER_AGENT,
        Referer: `${HITMO_ORIGIN}/`,
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        tracks: [],
        error: mapHttpStatusToRussianError(response.status),
      };
    }

    const html = await response.text();
    const tracks = extractHitmoTracksFromHtml(html);
    return { tracks };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      tracks: [],
      error: isAbort
        ? 'Превышено время ожидания ответа от Hitmo'
        : 'Не удалось подключиться к поиску Hitmo. Проверьте соединение',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveMusicUrl(rawUrl: string): Promise<MusicResolveResponse> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Некорректная ссылка на аудиопоток' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Поддерживаются только ссылки HTTP и HTTPS' };
  }

  if (isDirectAudioPath(parsed.toString())) {
    return { ok: true, streamUrl: parsed.toString() };
  }

  if (!isHitmoHost(parsed.hostname)) {
    return {
      ok: false,
      error: 'Поддерживаются только прямые ссылки на аудио (.mp3, .ogg, .flac) и Hitmo',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(parsed.toString(), {
      headers: buildUpstreamHeaders(parsed.toString()),
      signal: controller.signal,
    });

    if (!response.ok) {
      return { ok: false, error: mapHttpStatusToRussianError(response.status) };
    }

    const html = await response.text();
    const tracks = extractHitmoTracksFromHtml(html);
    if (tracks.length === 0) {
      return { ok: false, error: 'Не удалось извлечь аудиопоток со страницы Hitmo' };
    }

    const first = tracks[0];
    return {
      ok: true,
      streamUrl: first.source_url,
      title: first.title,
      artist: first.artist,
      cover_url: first.cover_url,
      duration_sec: first.duration_sec,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      error: isAbort
        ? 'Превышено время ожидания при загрузке страницы Hitmo'
        : 'Не удалось подключиться к источнику аудио',
    };
  } finally {
    clearTimeout(timer);
  }
}

function textErrorResponse(message: string, status: number): Response {
  return new Response(message, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
}

export function registerMusicProtocol(protocol: Protocol): void {
  protocol.handle('squad-audio', async (request) => {
    let targetUrl: string | null = null;
    try {
      const reqUrl = new URL(request.url);
      targetUrl = reqUrl.searchParams.get('url');
    } catch {
      return textErrorResponse('Некорректный формат запроса squad-audio://', 400);
    }

    if (!targetUrl) {
      return textErrorResponse('Не указан параметр url для аудиопотока', 400);
    }

    const resolved = await resolveMusicUrl(targetUrl);
    if (!resolved.ok || !resolved.streamUrl) {
      return textErrorResponse(resolved.error ?? 'Не удалось разрешить аудиопоток', 400);
    }

    const rangeHeader = request.headers.get('range');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const upstream = await fetch(resolved.streamUrl, {
        headers: buildUpstreamHeaders(resolved.streamUrl, rangeHeader),
        redirect: 'follow',
        signal: controller.signal,
      });

      if (!upstream.ok && upstream.status !== 206) {
        return textErrorResponse(mapHttpStatusToRussianError(upstream.status), upstream.status);
      }

      const responseHeaders = new Headers();
      responseHeaders.set('Content-Type', upstream.headers.get('content-type') || 'audio/mpeg');
      responseHeaders.set('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');

      const contentLength = upstream.headers.get('content-length');
      if (contentLength) {
        responseHeaders.set('Content-Length', contentLength);
      }

      const contentRange = upstream.headers.get('content-range');
      if (contentRange) {
        responseHeaders.set('Content-Range', contentRange);
      }

      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: responseHeaders,
      });
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return textErrorResponse(
        isAbort
          ? 'Превышено время ожидания аудиопотока'
          : 'Не удалось подключиться к источнику аудио',
        502,
      );
    } finally {
      clearTimeout(timer);
    }
  });
}

export function registerMusicIpc(ipcMain: IpcMain): void {
  ipcMain.handle('music:search', async (_event, query: unknown) => {
    const safeQuery = typeof query === 'string' ? query : '';
    return searchHitmoTracks(safeQuery);
  });

  ipcMain.handle('music:resolve', async (_event, url: unknown) => {
    const safeUrl = typeof url === 'string' ? url : '';
    return resolveMusicUrl(safeUrl);
  });
}
