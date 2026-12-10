export interface MentionCandidate {
  handle: string;
  display_name: string;
}

export const EVERYONE_MENTION: MentionCandidate = {
  handle: 'все',
  display_name: 'Упомянуть всех в чате',
};

const MENTION_REGEX = /(^|[\s([{"'«])@([a-zA-Zа-яА-ЯёЁ0-9_-]+)/g;

export function extractMentions(text: string): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const match of text.matchAll(MENTION_REGEX)) {
    const handle = match[2]?.toLowerCase();
    if (handle && !seen.has(handle)) {
      seen.add(handle);
      result.push(handle);
    }
  }

  return result;
}

export function filterMentionSuggestions(
  query: string,
  members: MentionCandidate[],
): MentionCandidate[] {
  const q = query.trim().toLowerCase().replace(/^@/, '');
  const seen = new Set<string>();
  const pool: MentionCandidate[] = [];

  const hasEveryone = members.some((m) => m.handle.toLowerCase() === 'все');
  if (!hasEveryone) {
    pool.push(EVERYONE_MENTION);
  }

  for (const m of members) {
    const key = m.handle.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    pool.push(m);
  }

  if (!q) {
    return pool;
  }

  return pool.filter(
    (item) =>
      item.handle.toLowerCase().includes(q) ||
      item.display_name.toLowerCase().includes(q),
  );
}

export function doesMessageMentionUser(
  text: string | null | undefined,
  userHandle?: string | null,
): boolean {
  if (!text) return false;
  const mentions = extractMentions(text);
  if (mentions.includes('все')) return true;
  if (!userHandle) return false;
  return mentions.includes(userHandle.toLowerCase());
}

export function getActiveMentionQuery(
  text: string,
  cursorPos: number = text.length,
): { query: string; startIndex: number; endIndex: number } | null {
  const before = text.slice(0, cursorPos);
  const match = /(^|[\s([{"'«])@([a-zA-Zа-яА-ЯёЁ0-9_-]*)$/.exec(before);
  if (!match) return null;

  const atIndex = before.lastIndexOf('@');
  if (atIndex === -1) return null;

  return {
    query: match[2] ?? '',
    startIndex: atIndex,
    endIndex: cursorPos,
  };
}

export interface TextSegment {
  type: 'text' | 'mention';
  value: string;
  handle?: string;
}

export function splitTextWithMentions(text: string): TextSegment[] {
  if (!text) return [];
  const segments: TextSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(MENTION_REGEX)) {
    const fullMatchIndex = match.index ?? 0;
    const prefix = match[1] ?? '';
    const handle = match[2] ?? '';
    const mentionStart = fullMatchIndex + prefix.length;
    const mentionEnd = mentionStart + 1 + handle.length;

    if (mentionStart > lastIndex) {
      segments.push({
        type: 'text',
        value: text.slice(lastIndex, mentionStart),
      });
    }

    segments.push({
      type: 'mention',
      value: `@${handle}`,
      handle: handle.toLowerCase(),
    });

    lastIndex = mentionEnd;
  }

  if (lastIndex < text.length) {
    segments.push({
      type: 'text',
      value: text.slice(lastIndex),
    });
  }

  return segments;
}
