import { describe, expect, it } from 'vitest';
import { compressImageFile, isMediaExpired } from '../../src/lib/imageCompression';
import {
  doesMessageMentionUser,
  extractMentions,
  filterMentionSuggestions,
} from '../../src/lib/mentions';

describe('mentions helpers', () => {
  it('extracts unique lowercase mentions and ignores emails', () => {
    const text = 'Привет @Alex, @все го в катку! Пиши на test@gmail.com или @alex и @Operator_1.';
    expect(extractMentions(text)).toEqual(['alex', 'все', 'operator_1']);
  });

  it('returns empty array when no mentions are present', () => {
    expect(extractMentions('Обычное сообщение без тегов')).toEqual([]);
  });

  it('filters mention suggestions by handle or display_name and includes @все', () => {
    const members = [
      { handle: 'cyber_fox', display_name: 'Алиса' },
      { handle: 'tank_pro', display_name: 'Дмитрий' },
    ];

    const all = filterMentionSuggestions('', members);
    expect(all.map((m) => m.handle)).toEqual(['все', 'cyber_fox', 'tank_pro']);

    const byDisplay = filterMentionSuggestions('алис', members);
    expect(byDisplay.map((m) => m.handle)).toEqual(['cyber_fox']);

    const byEveryone = filterMentionSuggestions('вс', members);
    expect(byEveryone.map((m) => m.handle)).toEqual(['все']);
  });

  it('detects when message mentions current user or @все', () => {
    expect(doesMessageMentionUser('Го @все в лобби', 'cyber_fox')).toBe(true);
    expect(doesMessageMentionUser('Эй @CYBER_FOX проверь чат', 'cyber_fox')).toBe(true);
    expect(doesMessageMentionUser('Эй @tank_pro проверь чат', 'cyber_fox')).toBe(false);
    expect(doesMessageMentionUser(null, 'cyber_fox')).toBe(false);
  });
});

describe('imageCompression & 24h TTL helpers', () => {
  it('compressImageFile gracefully returns original blob when canvas is unavailable', async () => {
    const original = new Blob(['fake-image-bytes'], { type: 'image/png' });
    const result = await compressImageFile(original);
    expect(result).toBe(original);
  });

  it('isMediaExpired accurately checks ISO expiration timestamps', () => {
    const now = Date.UTC(2026, 11, 10, 12, 0, 0);
    expect(isMediaExpired(null, now)).toBe(false);
    expect(isMediaExpired(undefined, now)).toBe(false);
    expect(isMediaExpired('not-a-date', now)).toBe(false);

    const future = new Date(now + 60_000).toISOString();
    const past = new Date(now - 60_000).toISOString();
    const exact = new Date(now).toISOString();

    expect(isMediaExpired(future, now)).toBe(false);
    expect(isMediaExpired(past, now)).toBe(true);
    expect(isMediaExpired(exact, now)).toBe(true);
  });
});
