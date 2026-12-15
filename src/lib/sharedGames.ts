export interface SharedGameInput {
  user_id: string;
  title?: string;
  game_title?: string;
  steam_appid?: number | null;
  cover_url?: string | null;
}

export interface SharedGameSummary {
  title: string;
  normalizedTitle: string;
  steam_appid?: number | null;
  cover_url?: string | null;
  ownerIds: string[];
  ownerCount: number;
  totalSelected: number;
  ownedByAll: boolean;
}

const KNOWN_TITLE_TO_APPID: Record<string, number> = {
  'dota 2': 570,
  dota2: 570,
  'counter-strike 2': 730,
  'counter strike 2': 730,
  cs2: 730,
  'cs 2': 730,
  csgo: 730,
  'cs:go': 730,
  'grand theft auto v': 271590,
  'gta 5': 271590,
  'gta v': 271590,
  'pubg: battlegrounds': 578080,
  pubg: 578080,
};

function resolveGameGroupKey(rawTitle: string, steamAppId?: number | null): string {
  const normalized = rawTitle
    .toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const resolvedAppId = steamAppId || KNOWN_TITLE_TO_APPID[normalized] || null;
  if (resolvedAppId) {
    return `appid:${resolvedAppId}`;
  }
  return `title:${normalized}`;
}

/**
 * Aggregates and ranks games owned by the selected squad members.
 * Games owned by all selected members are ranked first, then by owner count descending.
 */
export function computeSharedGames(
  userGames: SharedGameInput[],
  selectedUserIds: string[],
): SharedGameSummary[] {
  const uniqueSelected = Array.from(
    new Set(selectedUserIds.map((id) => id.trim()).filter(Boolean)),
  );
  if (uniqueSelected.length === 0 || userGames.length === 0) {
    return [];
  }

  const selectedSet = new Set(uniqueSelected);
  const byNormalized = new Map<
    string,
    { title: string; steam_appid: number | null; cover_url: string | null; owners: Set<string> }
  >();

  for (const entry of userGames) {
    if (!selectedSet.has(entry.user_id)) {
      continue;
    }

    const rawTitle = (entry.title ?? entry.game_title ?? '').trim();
    if (!rawTitle) {
      continue;
    }

    const normalized = resolveGameGroupKey(rawTitle, entry.steam_appid);
    const existing = byNormalized.get(normalized);
    if (existing) {
      existing.owners.add(entry.user_id);
      if (!existing.steam_appid && entry.steam_appid) {
        existing.steam_appid = entry.steam_appid;
      }
      if (!existing.cover_url && entry.cover_url) {
        existing.cover_url = entry.cover_url;
      }
    } else {
      byNormalized.set(normalized, {
        title: rawTitle,
        steam_appid: entry.steam_appid ?? null,
        cover_url: entry.cover_url ?? null,
        owners: new Set([entry.user_id]),
      });
    }
  }

  const totalSelected = uniqueSelected.length;
  const summaries: SharedGameSummary[] = [];

  for (const [normalizedTitle, item] of byNormalized.entries()) {
    const ownerIds = Array.from(item.owners);
    const ownerCount = ownerIds.length;
    summaries.push({
      title: item.title,
      normalizedTitle,
      ...(item.steam_appid ? { steam_appid: item.steam_appid } : {}),
      ...(item.cover_url ? { cover_url: item.cover_url } : {}),
      ownerIds,
      ownerCount,
      totalSelected,
      ownedByAll: ownerCount === totalSelected,
    });
  }

  return summaries.sort((a, b) => {
    if (a.ownedByAll !== b.ownedByAll) {
      return a.ownedByAll ? -1 : 1;
    }
    if (b.ownerCount !== a.ownerCount) {
      return b.ownerCount - a.ownerCount;
    }
    return a.title.localeCompare(b.title, 'ru');
  });
}

/**
 * Safely parses JSON from an AI response, including markdown-fenced ```json blocks.
 * Returns null if the text does not contain valid JSON.
 */
export function parseAiJsonSafe<T>(raw: string): T | null {
  if (!raw || typeof raw !== 'string') {
    return null;
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  // 1. Direct parse
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Continue to fenced / embedded extraction
  }

  // 2. Markdown code fence extraction (```json ... ``` or ``` ... ```)
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim()) as T;
    } catch {
      // Continue to bracket extraction
    }
  }

  // 3. First balanced-looking object or array slice
  const firstObj = trimmed.indexOf('{');
  const lastObj = trimmed.lastIndexOf('}');
  if (firstObj !== -1 && lastObj > firstObj) {
    try {
      return JSON.parse(trimmed.slice(firstObj, lastObj + 1)) as T;
    } catch {
      // Continue
    }
  }

  const firstArr = trimmed.indexOf('[');
  const lastArr = trimmed.lastIndexOf(']');
  if (firstArr !== -1 && lastArr > firstArr) {
    try {
      return JSON.parse(trimmed.slice(firstArr, lastArr + 1)) as T;
    } catch {
      // Give up
    }
  }

  return null;
}
