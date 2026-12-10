import { describe, expect, it } from 'vitest';
import {
  CHAT_ACTION_CATALOG,
  MANUAL_CHALLENGE_COOLDOWN_MS,
  MAX_CUSTOM_PREFIX_LENGTH,
  MAX_ENTRANCE_BANNER_LENGTH,
  MAX_FORCED_TITLE_LENGTH,
  PENALTY_CATALOG,
  PERSONAL_SHOP_CATALOG,
  ROOM_EFFECT_CATALOG,
  canCreateManualChallenge,
  computeDurationCost,
  getActivePurchaseByCategory,
  isPurchaseActive,
  validateCustomPrefix,
  validateEntranceBanner,
  validateForcedTitle,
} from '../../src/lib/shopCatalog';

describe('shopCatalog', () => {
  it('contains all required personal items, room effects, penalties, and chat actions', () => {
    const personalIds = new Set(PERSONAL_SHOP_CATALOG.map((i) => i.id));
    [
      'nick_neon',
      'nick_fire',
      'nick_rainbow',
      'nick_gold',
      'frame_pulse_lime',
      'frame_gold_glow',
      'frame_glitch',
      'frame_fire',
      'bg_cyber_grid',
      'bg_starfield',
      'bg_matrix',
      'bg_retro_sunset',
      'msg_glow',
      'msg_flame',
      'msg_smoke',
      'msg_holo',
      'msg_ice',
      'custom_prefix',
      'self_challenge_pass',
      'entrance_banner',
    ].forEach((id) => expect(personalIds.has(id)).toBe(true));

    const roomIds = new Set(ROOM_EFFECT_CATALOG.map((e) => e.id));
    ['snow', 'autumn', 'spring', 'summer', 'rain', 'matrix'].forEach((id) =>
      expect(roomIds.has(id as never)).toBe(true),
    );

    const penaltyIds = new Set(PENALTY_CATALOG.map((p) => p.id));
    ['forced_title', 'sticker_mute', 'kick_stun', 'duct_tape'].forEach((id) =>
      expect(penaltyIds.has(id as never)).toBe(true),
    );

    const actionIds = new Set(CHAT_ACTION_CATALOG.map((a) => a.id));
    ['bomb_message', 'scratch_message', 'flip_chat'].forEach((id) =>
      expect(actionIds.has(id as never)).toBe(true),
    );

    for (const item of PERSONAL_SHOP_CATALOG) {
      expect(item.cost24h).toBeGreaterThan(0);
    }
    for (const eff of ROOM_EFFECT_CATALOG) {
      expect(eff.costPts).toBeGreaterThan(0);
      expect(eff.durationSec).toBe(86400);
    }
    for (const pen of PENALTY_CATALOG) {
      expect(pen.costPts).toBeGreaterThan(0);
      expect(pen.durationSec).toBeGreaterThan(0);
    }
    for (const act of CHAT_ACTION_CATALOG) {
      expect(act.costPts).toBeGreaterThan(0);
    }
  });

  it('validates custom prefix <= 10 chars', () => {
    expect(MAX_CUSTOM_PREFIX_LENGTH).toBe(10);
    expect(validateCustomPrefix('')).toEqual({
      valid: false,
      value: '',
      error: 'Введите префикс (1–10 символов)',
    });
    expect(validateCustomPrefix('  PRO_123  ')).toEqual({
      valid: true,
      value: 'PRO_123',
    });
    expect(validateCustomPrefix('1234567890')).toEqual({
      valid: true,
      value: '1234567890',
    });
    expect(validateCustomPrefix('12345678901').valid).toBe(false);
  });

  it('validates entrance banner <= 15 chars', () => {
    expect(MAX_ENTRANCE_BANNER_LENGTH).toBe(15);
    expect(validateEntranceBanner('   ').valid).toBe(false);
    expect(validateEntranceBanner('БОСС В СЕТИ!')).toEqual({
      valid: true,
      value: 'БОСС В СЕТИ!',
    });
    expect(validateEntranceBanner('123456789012345')).toEqual({
      valid: true,
      value: '123456789012345',
    });
    expect(validateEntranceBanner('1234567890123456').valid).toBe(false);
  });

  it('validates forced title <= 18 chars', () => {
    expect(MAX_FORCED_TITLE_LENGTH).toBe(18);
    expect(validateForcedTitle('').valid).toBe(false);
    expect(validateForcedTitle('[ГЛАВНЫЙ ФИДЕР]').valid).toBe(true);
    expect(validateForcedTitle('1234567890123456789').valid).toBe(false);
  });

  it('enforces self_challenge_pass and 15-minute cooldown in canCreateManualChallenge', () => {
    const now = 1_700_000_000_000;
    expect(MANUAL_CHALLENGE_COOLDOWN_MS).toBe(15 * 60 * 1000);

    const noPass = canCreateManualChallenge(false, null, now);
    expect(noPass.allowed).toBe(false);

    const firstUse = canCreateManualChallenge(true, null, now);
    expect(firstUse).toEqual({ allowed: true, remainingSec: 0 });

    const duringCooldown = canCreateManualChallenge(true, now - 5 * 60 * 1000, now);
    expect(duringCooldown.allowed).toBe(false);
    expect(duringCooldown.remainingSec).toBe(10 * 60);

    const afterCooldown = canCreateManualChallenge(
      true,
      now - MANUAL_CHALLENGE_COOLDOWN_MS,
      now,
    );
    expect(afterCooldown).toEqual({ allowed: true, remainingSec: 0 });
  });

  it('filters expired purchases and picks latest active purchase by category', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    const expired = {
      id: 'p1',
      category: 'nick_color',
      expires_at: '2026-12-10T11:59:59Z',
      created_at: '2026-12-09T11:59:59Z',
    };
    const activeOlder = {
      id: 'p2',
      category: 'nick_color',
      expires_at: '2026-12-11T12:00:00Z',
      created_at: '2026-12-10T10:00:00Z',
    };
    const activeNewer = {
      id: 'p3',
      category: 'nick_color',
      expires_at: '2026-12-12T12:00:00Z',
      created_at: '2026-12-10T11:00:00Z',
    };

    expect(isPurchaseActive(expired, now)).toBe(false);
    expect(isPurchaseActive(activeOlder, now)).toBe(true);

    const picked = getActivePurchaseByCategory(
      [expired, activeOlder, activeNewer],
      'nick_color',
      now,
    );
    expect(picked?.id).toBe('p3');
    expect(getActivePurchaseByCategory([expired], 'nick_color', now)).toBeNull();
  });

  it('scales duration costs for 24h, 3d, and 7d', () => {
    expect(computeDurationCost(100, '24h')).toBe(100);
    expect(computeDurationCost(100, '3d')).toBe(250);
    expect(computeDurationCost(100, '7d')).toBe(500);
  });
});
