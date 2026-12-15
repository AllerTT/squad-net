import { describe, expect, it, vi } from 'vitest';
import { computeSharedGames, parseAiJsonSafe } from '../../src/lib/sharedGames';
import {
  callFreeAiWithFallback,
  type AiEnv,
} from '../../worker/src/aiProviders';

describe('computeSharedGames', () => {
  it('ranks games owned by all selected friends first', () => {
    const selected = ['u1', 'u2', 'u3'];
    const games = [
      { user_id: 'u1', title: 'Dota 2' },
      { user_id: 'u2', title: 'Dota 2' },
      { user_id: 'u1', title: 'Lethal Company' },
      { user_id: 'u2', title: 'lethal company' },
      { user_id: 'u3', title: 'Lethal Company' },
      { user_id: 'u3', title: 'Terraria' },
      // Duplicate entry for u1 should not inflate count
      { user_id: 'u1', title: 'Dota 2' },
      // Unselected user should be ignored
      { user_id: 'u4', title: 'Dota 2' },
    ];

    const result = computeSharedGames(games, selected);

    expect(result).toHaveLength(3);
    expect(result[0]).toMatchObject({
      title: 'Lethal Company',
      ownerCount: 3,
      totalSelected: 3,
      ownedByAll: true,
    });
    expect(result[0].ownerIds.sort()).toEqual(['u1', 'u2', 'u3']);

    expect(result[1]).toMatchObject({
      title: 'Dota 2',
      ownerCount: 2,
      totalSelected: 3,
      ownedByAll: false,
    });
    expect(result[2]).toMatchObject({
      title: 'Terraria',
      ownerCount: 1,
      totalSelected: 3,
      ownedByAll: false,
    });
  });

  it('handles empty games list or empty selectedUserIds', () => {
    expect(computeSharedGames([], ['u1', 'u2'])).toEqual([]);
    expect(
      computeSharedGames([{ user_id: 'u1', title: 'CS2' }], []),
    ).toEqual([]);
  });

  it('supports game_title field as well as title', () => {
    const result = computeSharedGames(
      [
        { user_id: 'u1', game_title: 'Minecraft' },
        { user_id: 'u2', game_title: 'Minecraft' },
      ],
      ['u1', 'u2'],
    );
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('Minecraft');
    expect(result[0].ownedByAll).toBe(true);
  });
});

describe('parseAiJsonSafe', () => {
  it('extracts JSON from markdown-fenced responses', () => {
    const raw = [
      'Вот подборка:',
      '```json',
      '{"title": "Lethal Company", "genre": "Co-op Horror", "max_players": 4}',
      '```',
      'Удачной игры!',
    ].join('\n');

    const parsed = parseAiJsonSafe<{
      title: string;
      genre: string;
      max_players: number;
    }>(raw);

    expect(parsed).toEqual({
      title: 'Lethal Company',
      genre: 'Co-op Horror',
      max_players: 4,
    });
  });

  it('extracts plain JSON and JSON arrays', () => {
    expect(parseAiJsonSafe<{ ok: boolean }>('{"ok":true}')).toEqual({
      ok: true,
    });
    expect(parseAiJsonSafe<Array<{ id: number }>>('[{"id":1},{"id":2}]')).toEqual([
      { id: 1 },
      { id: 2 },
    ]);
  });

  it('returns null safely on invalid or rate-limit text', () => {
    expect(parseAiJsonSafe('')).toBeNull();
    expect(parseAiJsonSafe('429 Too Many Requests: Rate limit exceeded')).toBeNull();
    expect(parseAiJsonSafe('```json\n{broken: json\n```')).toBeNull();
    expect(parseAiJsonSafe('<html><body>502 Bad Gateway</body></html>')).toBeNull();
  });
});

describe('callFreeAiWithFallback', () => {
  const env: AiEnv = {
    GEMINI_API_KEY: 'gem-key',
    GROQ_API_KEY: 'groq-key',
    OPENROUTER_API_KEY: 'or-key',
  };

  it('follows Gemini -> Groq -> OpenRouter :free fallback order', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('generativelanguage.googleapis.com')) {
        calls.push('gemini');
        return new Response('Rate limited', { status: 429 });
      }
      if (url.includes('api.groq.com')) {
        calls.push('groq');
        return new Response('Server error', { status: 500 });
      }
      if (url.includes('openrouter.ai')) {
        calls.push('openrouter');
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: 'Ответ от OpenRouter' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await callFreeAiWithFallback(
      { prompt: 'Посоветуй кооп игру' },
      env,
      fetchMock as unknown as typeof fetch,
    );

    expect(Array.from(new Set(calls))).toEqual(['gemini', 'groq', 'openrouter']);
    expect(result.provider).toBe('openrouter');
    expect(result.text).toBe('Ответ от OpenRouter');
  });

  it('returns Gemini immediately when it succeeds', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Ответ от Gemini' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const result = await callFreeAiWithFallback(
      { prompt: 'Тест' },
      env,
      fetchMock as unknown as typeof fetch,
    );

    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('generativelanguage.googleapis.com');
    expect(result.provider).toBe('gemini');
    expect(result.text).toBe('Ответ от Gemini');
  });

  it('throws a structured Russian error when all providers fail', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response('Unavailable', { status: 503 });
    });

    await expect(
      callFreeAiWithFallback(
        { prompt: 'Тест' },
        env,
        fetchMock as unknown as typeof fetch,
      ),
    ).rejects.toThrow(/провайдер/i);
  });

  it('merges CS 2 / Counter-Strike 2 and Dota 2 aliases by steam_appid into 2/2', () => {
    const games = [
      { user_id: 'u1', title: 'Counter-Strike 2', steam_appid: 730 },
      { user_id: 'u2', title: 'CS 2', steam_appid: null },
      { user_id: 'u1', title: 'Dota 2', steam_appid: 570 },
      { user_id: 'u2', title: 'Dota2', steam_appid: null },
    ];
    const summary = computeSharedGames(games, ['u1', 'u2']);
    expect(summary).toHaveLength(2);
    expect(summary[0].ownerCount).toBe(2);
    expect(summary[0].ownedByAll).toBe(true);
    expect(summary[1].ownerCount).toBe(2);
    expect(summary[1].ownedByAll).toBe(true);
  });
});
