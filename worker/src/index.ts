import { parseAiJsonSafe } from '../../src/lib/sharedGames';
import { callFreeAiWithFallback, type AiEnv } from './aiProviders';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

interface DailyCoopPayload {
  title: string;
  genre: string;
  max_players: number;
  description: string;
  cover_url?: string | null;
}

export async function fetchSteamCoverUrl(title: string): Promise<string | null> {
  const rawTitle = title.trim();
  if (!rawTitle) return null;

  const cleanedTitle = rawTitle.split('(')[0].split(':')[0].trim();
  const terms = Array.from(new Set([cleanedTitle, rawTitle].filter(Boolean)));
  const locales: Array<{ cc: 'ru' | 'us'; l: 'russian' | 'english' }> = [
    { cc: 'ru', l: 'russian' },
    { cc: 'us', l: 'english' },
  ];

  for (const term of terms) {
    for (const { cc, l } of locales) {
      try {
        const searchUrl = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&l=${l}&cc=${cc}`;
        const res = await fetch(searchUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) continue;
        const data = (await res.json()) as {
          items?: Array<{
            id?: number;
            header_image?: string;
            tiny_image?: string;
            capsule_231x87?: string;
          }>;
        };
        const item = data.items?.[0];
        if (!item) continue;
        if (typeof item.id === 'number' && item.id > 0) {
          return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.id}/header.jpg`;
        }
        if (item.header_image || item.tiny_image || item.capsule_231x87) {
          return item.header_image ?? item.tiny_image ?? item.capsule_231x87 ?? null;
        }
      } catch {
        // Try next locale/term
      }
    }
  }

  return null;
}

interface ChallengePayload {
  title: string;
  description: string;
  difficulty: string;
}

interface EventPayload {
  title: string;
  description: string;
  effect?: 'fire' | 'neon' | 'glitch' | 'rainbow';
  missions: Array<{
    code: string;
    kind?: 'auto' | 'game';
    auto_rule?: 'send_meme' | 'react_message' | 'start_stream' | 'voice_chat' | null;
    title: string;
    description: string;
    reward_pts: number;
  }>;
}

async function verifySupabaseJwt(
  request: Request,
  env: AiEnv,
): Promise<{ ok: true } | { ok: false; response: Response }> {
  const authHeader = request.headers.get('Authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();

  if (!token) {
    return {
      ok: false,
      response: jsonResponse(
        { ok: false, error: 'Требуется авторизация (отсутствует токен доступа)' },
        401,
      ),
    };
  }

  const supabaseApiKey = env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!env.SUPABASE_URL || !supabaseApiKey) {
    return {
      ok: false,
      response: jsonResponse(
        { ok: false, error: 'Проверка авторизации не настроена на сервере' },
        503,
      ),
    };
  }

  try {
    const authRes = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
      method: 'GET',
      signal: AbortSignal.timeout(8000),
      headers: {
        apikey: supabaseApiKey,
        Authorization: `Bearer ${token}`,
      },
    });

    if (!authRes.ok) {
      return {
        ok: false,
        response: jsonResponse(
          { ok: false, error: 'Сессия недействительна или истекла. Войдите заново' },
          401,
        ),
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      response: jsonResponse(
        { ok: false, error: 'Не удалось проверить токен авторизации' },
        401,
      ),
    };
  }
}

async function generateAndStoreDailyCoop(env: AiEnv): Promise<{
  game: DailyCoopPayload;
  provider: string;
}> {
  let recentTitles: string[] = [];
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const historyRes = await fetch(
        `${env.SUPABASE_URL}/rest/v1/daily_coop_games?select=title&order=game_date.desc&limit=30`,
        {
          method: 'GET',
          signal: AbortSignal.timeout(8000),
          headers: {
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          },
        },
      );
      if (historyRes.ok) {
        const rows = (await historyRes.json()) as Array<{ title?: string }>;
        recentTitles = rows
          .map((r) => r.title?.trim())
          .filter((t): t is string => Boolean(t));
      }
    } catch {
      // Non-fatal history lookup
    }
  }

  const exclusionClause =
    recentTitles.length > 0
      ? ` Не предлагай игры из этого списка недавних рекомендаций: ${recentTitles.join(', ')}.`
      : '';

  const ai = await callFreeAiWithFallback(
    {
      jsonMode: true,
      systemPrompt:
        'Ты — игровой куратор SQUAD_NET. Отвечай строго валидным JSON на русском языке без лишнего текста.',
      prompt:
        `Выбери одну отличную кооперативную игру с высокими отзывами (из любых доступных на ПК/Steam игр, не ограничиваясь библиотекой отряда) для компании друзей на вечер.${exclusionClause} Верни JSON: {"title": string, "genre": string, "max_players": number, "description": string (1-2 предложения на русском)}.`,
    },
    env,
  );

  const parsed = parseAiJsonSafe<DailyCoopPayload>(ai.text);
  if (!parsed || !parsed.title) {
    throw new Error('ИИ вернул некорректный формат кооп-игры дня');
  }

  const coverUrl = await fetchSteamCoverUrl(parsed.title);

  const game: DailyCoopPayload = {
    title: parsed.title,
    genre: parsed.genre || 'Кооператив',
    max_players: Number(parsed.max_players) || 4,
    description:
      parsed.description || 'Отличный выбор для совместного прохождения.',
    cover_url: coverUrl,
  };

  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    const today = new Date().toISOString().slice(0, 10);
    const storeRes = await fetch(`${env.SUPABASE_URL}/rest/v1/daily_coop_games`, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        'Content-Type': 'application/json',
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        game_date: today,
        title: game.title,
        genre: game.genre,
        max_players: game.max_players,
        description: game.description,
        image_url: coverUrl,
      }),
    });

    if (!storeRes.ok) {
      throw new Error(`Не удалось сохранить кооп-игру дня (код ${storeRes.status})`);
    }
  }

  return { game, provider: ai.provider };
}

interface SteamGameRow {
  appid: number;
  name: string;
  playtime_forever?: number;
  img_icon_url?: string;
}

function mapSteamGames(rawGames: SteamGameRow[]) {
  return rawGames
    .sort((a, b) => (b.playtime_forever ?? 0) - (a.playtime_forever ?? 0))
    .slice(0, 100)
    .map((g) => ({
      appid: g.appid,
      title: g.name,
      hours_played: Math.round(((g.playtime_forever ?? 0) / 60) * 10) / 10,
      cover_url: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.appid}/header.jpg`,
    }));
}

export async function handleSteamGames(steamId: string, env: AiEnv): Promise<Response> {
  const cleanId = steamId.trim();
  if (!/^\d{17}$/.test(cleanId)) {
    return jsonResponse(
      {
        ok: false,
        error: 'Укажите корректный 17-значный SteamID64',
      },
      400,
    );
  }

  if (!env.STEAM_API_KEY) {
    return jsonResponse(
      {
        ok: false,
        error: 'Ключ Steam API не настроен на сервере',
      },
      503,
    );
  }

  const steamUrl =
    `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/` +
    `?key=${encodeURIComponent(env.STEAM_API_KEY)}` +
    `&steamid=${encodeURIComponent(cleanId)}` +
    `&include_appinfo=true&include_played_free_games=true&format=json`;

  const res = await fetch(steamUrl, { signal: AbortSignal.timeout(8000) });
  if (res.status !== 401 && res.status !== 403 && !res.ok) {
    return jsonResponse(
      {
        ok: false,
        error: `Ошибка Steam API (код ${res.status}). Попробуйте позже`,
      },
      502,
    );
  }

  let rawGames: SteamGameRow[] | undefined;
  if (res.ok) {
    const data = (await res.json()) as {
      response?: {
        games?: SteamGameRow[];
      };
    };
    rawGames = data.response?.games;
  }

  if (rawGames && rawGames.length > 0) {
    return jsonResponse({ ok: true, games: mapSteamGames(rawGames) });
  }

  // Fallback 1: GetRecentlyPlayedGames
  try {
    const recentUrl =
      `https://api.steampowered.com/IPlayerService/GetRecentlyPlayedGames/v0001/` +
      `?key=${encodeURIComponent(env.STEAM_API_KEY)}` +
      `&steamid=${encodeURIComponent(cleanId)}&format=json`;
    const recentRes = await fetch(recentUrl, {
      signal: AbortSignal.timeout(8000),
    });
    if (recentRes.ok) {
      const recentData = (await recentRes.json()) as {
        response?: {
          games?: SteamGameRow[];
        };
      };
      const recentGames = recentData.response?.games;
      if (recentGames && recentGames.length > 0) {
        return jsonResponse({ ok: true, games: mapSteamGames(recentGames) });
      }
    }
  } catch {
    // Non-fatal fallback
  }

  // Fallback 2: Check GetPlayerSummaries to distinguish hidden profile vs hidden Game Details
  let visibilityState: number | undefined;
  try {
    const summaryUrl =
      `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/` +
      `?key=${encodeURIComponent(env.STEAM_API_KEY)}` +
      `&steamids=${encodeURIComponent(cleanId)}&format=json`;
    const summaryRes = await fetch(summaryUrl, {
      signal: AbortSignal.timeout(8000),
    });
    if (summaryRes.ok) {
      const summaryData = (await summaryRes.json()) as {
        response?: {
          players?: Array<{ communityvisibilitystate?: number }>;
        };
      };
      visibilityState = summaryData.response?.players?.[0]?.communityvisibilitystate;
    }
  } catch {
    // Non-fatal check
  }

  const errorMessage =
    visibilityState === 3
      ? 'Профиль Steam открыт, но «Доступ к игровой информации» скрыт или библиотека игр пуста. Откройте «Доступ к игровой информации» в настройках приватности Steam.'
      : 'Профиль Steam скрыт. Откройте «Мой профиль» и «Доступ к игровой информации» в настройках приватности Steam.';

  return jsonResponse(
    {
      ok: false,
      error: errorMessage,
    },
    403,
  );
}

export default {
  async fetch(request: Request, env: AiEnv): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const authCheck = await verifySupabaseJwt(request, env);
    if (!authCheck.ok) {
      return authCheck.response;
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');

    try {
      if (path === '/ai/daily-coop') {
        const result = await generateAndStoreDailyCoop(env);
        return jsonResponse({ ok: true, ...result });
      }

      if (path === '/ai/advisor' && request.method === 'POST') {
        const body = (await request.json()) as {
          prompt?: string;
          sharedGames?: string[];
        };
        const userPrompt = body.prompt?.trim();
        if (!userPrompt) {
          return jsonResponse({ ok: false, error: 'Введите вопрос для ИИ-советника' }, 400);
        }

        const gamesContext =
          body.sharedGames && body.sharedGames.length > 0
            ? `Общие игры отряда: ${body.sharedGames.join(', ')}.`
            : 'Список общих игр пока пуст.';

        const ai = await callFreeAiWithFallback(
          {
            systemPrompt:
              'Ты — Гаусс, харизматичный тактический ИИ-советник для геймеров SQUAD_NET. Учитывай библиотеку отряда как контекст и ориентир, но свободно рекомендуй новые релизы и любые внешние игры, подходящие под запрос. Отвечай кратко, по делу и на русском языке (2-4 предложения). При желании можешь выделять важные слова тегами [gold]...[/gold], [lime]...[/lime], [cyan]...[/cyan], [b]...[/b] или [s]...[/s].',
            prompt: `${gamesContext}\nЗапрос игрока: ${userPrompt}`,
          },
          env,
        );

        return jsonResponse({ ok: true, reply: ai.text, provider: ai.provider });
      }

      if (path === '/ai/challenge' && request.method === 'POST') {
        const body = (await request.json()) as {
          gameTitle?: string;
          playerCount?: number;
          conditions?: string;
        };
        const gameTitle = body.gameTitle?.trim() || 'Любая кооп-игра';
        const playerCount = Number(body.playerCount) || 4;
        const conditions = body.conditions?.trim() || 'Без ограничений';

        const ai = await callFreeAiWithFallback(
          {
            jsonMode: true,
            systemPrompt:
              'Ты — Гаусс, генератор фановых игровых челленджей для SQUAD_NET. Отвечай строго JSON на русском языке.',
            prompt: `Придумай челлендж для игры "${gameTitle}" на ${playerCount} игроков. Особые условия: "${conditions}". Верни JSON: {"title": string, "description": string, "difficulty": "Лёгкий" | "Средний" | "Хардкор"}.`,
          },
          env,
        );

        const parsed = parseAiJsonSafe<ChallengePayload>(ai.text);
        const challenge: ChallengePayload = parsed?.title
          ? parsed
          : {
              title: `Операция: ${gameTitle}`,
              description: ai.text,
              difficulty: 'Средний',
            };

        return jsonResponse({ ok: true, challenge, provider: ai.provider });
      }

      if (path === '/ai/event' && request.method === 'POST') {
        const body = (await request.json()) as {
          roomId?: string;
          sharedGames?: string[];
          activePlayingGames?: string[];
        };
        const gamesList = body.sharedGames?.join(', ') || 'Lethal Company, Dota 2, Terraria';
        const activeNowList =
          body.activePlayingGames && body.activePlayingGames.length > 0
            ? body.activePlayingGames.join(', ')
            : 'нет запущенных игр';

        const ai = await callFreeAiWithFallback(
          {
            jsonMode: true,
            systemPrompt:
              'Ты — Гаусс, эпичный гейм-мастер SQUAD_NET. Создай конкретное, понятное игровое событие-соревнование («Кто первый выполнит — забирает PTS») и 3 миссии на русском языке строго в JSON. Обязательно объясни смысл и условие события без воды! В полях title и description используй теги: [rainbow]...[/rainbow], [fire]...[/fire], [gold]...[/gold], [lime]...[/lime], [cyan]...[/cyan], [s]...[/s], [b]...[/b]. Первые 1-2 миссии делай игровыми (kind: "game", с чётким условием для игры из списка; повышенный шанс для игр, запущенных прямо сейчас, но можно и другую игру из библиотеки), а 1 миссию делай внутри мессенджера (kind: "auto", auto_rule: "send_meme" | "react_message" | "start_stream" | "voice_chat").',
            prompt: `Общие игры отряда: ${gamesList}. Сейчас игроки онлайн играют в: ${activeNowList}. Верни JSON: {"title": string, "description": string, "effect": "fire" | "neon" | "glitch" | "rainbow", "missions": [{"code": string, "kind": "game" | "auto", "auto_rule": "send_meme" | "react_message" | "start_stream" | "voice_chat" | null, "title": string, "description": string, "reward_pts": number}]}.`,
          },
          env,
        );

        const parsed = parseAiJsonSafe<EventPayload>(ai.text);
        if (!parsed || !parsed.title) {
          return jsonResponse(
            { ok: false, error: 'Не удалось разобрать ответ ИИ для события' },
            502,
          );
        }

        return jsonResponse({ ok: true, event: parsed, provider: ai.provider });
      }

      if (path === '/ai/verify-mission' && request.method === 'POST') {
        const body = (await request.json()) as {
          missionTitle?: string;
          missionDescription?: string;
          imageBase64?: string;
          imageMimeType?: string;
        };
        if (!body.imageBase64) {
          return jsonResponse({ ok: false, error: 'Прикрепите скриншот для проверки' }, 400);
        }
        if (!env.GEMINI_API_KEY) {
          return jsonResponse({ ok: false, error: 'Ключ Gemini не настроен' }, 503);
        }

        const ai = await callFreeAiWithFallback(
          {
            jsonMode: true,
            imageBase64: body.imageBase64,
            imageMimeType: body.imageMimeType || 'image/jpeg',
            systemPrompt:
              'Ты — Гаусс, судья миссий SQUAD_NET. Проверь приложенный игровой скриншот на соответствие заданию. Будь справедливым, но дружелюбным к игрокам. Ответь строго в JSON: {"passed": boolean, "confidence": number, "reason": string} на русском языке (1-2 предложения).',
            prompt: `Задание: "${body.missionTitle ?? 'Миссия'}". Условие: "${body.missionDescription ?? 'Выполнить условие в игре'}". Оцени скриншот и верни JSON.`,
          },
          { GEMINI_API_KEY: env.GEMINI_API_KEY },
        );

        const parsed = parseAiJsonSafe<{
          passed?: boolean;
          confidence?: number;
          reason?: string;
        }>(ai.text);

        return jsonResponse({
          ok: true,
          passed: Boolean(parsed?.passed),
          confidence: Number(parsed?.confidence ?? (parsed?.passed ? 90 : 20)),
          reason:
            parsed?.reason?.trim() ||
            (parsed?.passed
              ? 'Гаусс подтверждает выполнение задания!'
              : 'На скриншоте не видно выполнения условия миссии.'),
        });
      }

      if (path === '/voice/ice-servers') {
        const fallbackStun: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun.cloudflare.com:3478' },
        ];
        const keyId = env.CLOUDFLARE_TURN_KEY_ID?.trim();
        const apiToken = env.CLOUDFLARE_TURN_API_TOKEN?.trim();
        if (!keyId || !apiToken) {
          return jsonResponse({ ok: true, iceServers: fallbackStun, turnEnabled: false });
        }
        try {
          const cfRes = await fetch(
            `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
            {
              method: 'POST',
              signal: AbortSignal.timeout(6000),
              headers: {
                Authorization: `Bearer ${apiToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ ttl: 86400 }),
            },
          );
          if (!cfRes.ok) {
            return jsonResponse({ ok: true, iceServers: fallbackStun, turnEnabled: false });
          }
          const cfData = (await cfRes.json()) as {
            iceServers?: Array<{ urls: string | string[]; username?: string; credential?: string }>;
          };
          const servers = Array.isArray(cfData.iceServers) && cfData.iceServers.length > 0
            ? [...fallbackStun, ...cfData.iceServers]
            : fallbackStun;
          return jsonResponse({ ok: true, iceServers: servers, turnEnabled: true });
        } catch {
          return jsonResponse({ ok: true, iceServers: fallbackStun, turnEnabled: false });
        }
      }

      if (path === '/steam/games') {
        let steamId = url.searchParams.get('steamId') ?? '';
        if (!steamId && request.method === 'POST') {
          const body = (await request.json()) as { steamId?: string };
          steamId = body.steamId ?? '';
        }
        return await handleSteamGames(steamId, env);
      }

      return jsonResponse({ ok: false, error: 'Маршрут не найден' }, 404);
    } catch (err) {
      if (err instanceof SyntaxError) {
        return jsonResponse(
          { ok: false, error: 'Некорректный формат JSON в теле запроса' },
          400,
        );
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Внутренняя ошибка воркера. Попробуйте позже';
      return jsonResponse({ ok: false, error: message }, 502);
    }
  },

  async scheduled(
    _event: { scheduledTime?: number; cron?: string },
    env: AiEnv,
    ctx: { waitUntil(promise: Promise<unknown>): void },
  ): Promise<void> {
    ctx.waitUntil(generateAndStoreDailyCoop(env));
  },
};
