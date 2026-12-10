import { describe, expect, it } from 'vitest';
import {
  MAX_CUSTOM_TITLE_LENGTH,
  MAX_SHOUT_TEXT_LENGTH,
  NEON_COLOR_PRESETS,
  PERSONAL_SHOP_CATALOG,
  computeDurationCost,
  filterEnabledPurchases,
  getMessageFxPresentation,
  getTitleDisplayStyle,
  toggleDisabledEffectId,
  validateCustomTitle,
  validateShoutText,
} from '../../src/lib/shopCatalog';
import { formatPtsReasonRu } from '../../src/services/economyService';
import type { UserPenalty, UserPurchase } from '../../src/types/domain';

const futureIso = new Date(Date.now() + 3600_000).toISOString();

describe('Task 13: Custom Titles, Neon Messages, Active Effects & PTS History', () => {
  it('validates custom title length (1..15 chars)', () => {
    expect(MAX_CUSTOM_TITLE_LENGTH).toBe(15);
    expect(validateCustomTitle('').valid).toBe(false);
    expect(validateCustomTitle('   ').valid).toBe(false);
    expect(validateCustomTitle('123456789012345').valid).toBe(true);
    expect(validateCustomTitle('1234567890123456').valid).toBe(false);
    expect(validateCustomTitle('  Киберволк  ')).toEqual({
      valid: true,
      value: 'Киберволк',
    });
  });

  it('computes 3h / 24h / 3d / 7d costs including custom_title 3h', () => {
    const customTitleItem = PERSONAL_SHOP_CATALOG.find((i) => i.id === 'custom_title');
    expect(customTitleItem).toBeDefined();
    expect(customTitleItem?.cost24h).toBe(120);
    expect(computeDurationCost(120, '3h')).toBe(40);
    expect(computeDurationCost(120, '24h')).toBe(120);
    expect(computeDurationCost(120, '3d')).toBe(300);
    expect(computeDurationCost(120, '7d')).toBe(600);
  });

  it('validates fullscreen shout text (1..20 chars)', () => {
    expect(MAX_SHOUT_TEXT_LENGTH).toBe(20);
    expect(validateShoutText('').valid).toBe(false);
    expect(validateShoutText('А'.repeat(20)).valid).toBe(true);
    expect(validateShoutText('А'.repeat(21)).valid).toBe(false);
  });

  it('returns animated neon message presentation with selectable color', () => {
    expect(NEON_COLOR_PRESETS.map((c) => c.id)).toEqual([
      'cyan',
      'lime',
      'violet',
      'pink',
      'orange',
      'gold',
    ]);

    const glowCyan: UserPurchase = {
      id: 'p-glow-1',
      user_id: 'u1',
      item_id: 'msg_glow',
      category: 'message_fx',
      payload: { color: 'cyan' },
      expires_at: futureIso,
      created_at: new Date().toISOString(),
    };
    const pres = getMessageFxPresentation(glowCyan);
    expect(pres.className).toContain('shop-msg-glow');
    expect(pres.className).toContain('shop-msg-glow-cyan');

    const glowDefault: UserPurchase = {
      ...glowCyan,
      payload: {},
    };
    expect(getMessageFxPresentation(glowDefault).className).toContain('shop-msg-glow-lime');
  });

  it('resolves title text and style with disabledEffectIds and forced_title priority', () => {
    const purchases: UserPurchase[] = [
      {
        id: 'p-title',
        user_id: 'u1',
        item_id: 'custom_title',
        category: 'custom_title',
        payload: { title: 'ЛЕГЕНДА' },
        expires_at: futureIso,
        created_at: new Date().toISOString(),
      },
      {
        id: 'p-style',
        user_id: 'u1',
        item_id: 'title_rgb',
        category: 'title_style',
        payload: {},
        expires_at: futureIso,
        created_at: new Date().toISOString(),
      },
    ];

    const normal = getTitleDisplayStyle(purchases, 'Ночной дозор', [], []);
    expect(normal.text).toBe('ЛЕГЕНДА');
    expect(normal.isCustom).toBe(true);
    expect(normal.className).toContain('shop-title-rgb');

    // Disabling custom_title falls back to profile active_title
    const disabledTitle = getTitleDisplayStyle(purchases, 'Ночной дозор', [], ['p-title']);
    expect(disabledTitle.text).toBe('Ночной дозор');
    expect(disabledTitle.isCustom).toBe(false);

    // Forced title penalty overrides custom title
    const penalties: UserPenalty[] = [
      {
        id: 'pen-1',
        target_user_id: 'u1',
        applied_by: 'u2',
        room_id: 'r1',
        penalty_type: 'forced_title',
        payload: { title: '[ФИДЕР]' },
        expires_at: futureIso,
        created_at: new Date().toISOString(),
      },
    ];
    const forced = getTitleDisplayStyle(purchases, 'Ночной дозор', penalties, []);
    expect(forced.text).toBe('[ФИДЕР]');
    expect(forced.isForced).toBe(true);
  });

  it('toggles disabled effect ids and filters enabled purchases', () => {
    let disabled: string[] = [];
    disabled = toggleDisabledEffectId(disabled, 'p1');
    expect(disabled).toEqual(['p1']);
    disabled = toggleDisabledEffectId(disabled, 'p2');
    expect(disabled).toEqual(['p1', 'p2']);
    disabled = toggleDisabledEffectId(disabled, 'p1');
    expect(disabled).toEqual(['p2']);

    const purchases: UserPurchase[] = [
      {
        id: 'p1',
        user_id: 'u1',
        item_id: 'nick_neon',
        category: 'nick_color',
        payload: {},
        expires_at: futureIso,
        created_at: new Date().toISOString(),
      },
      {
        id: 'p2',
        user_id: 'u1',
        item_id: 'msg_glow',
        category: 'message_fx',
        payload: {},
        expires_at: futureIso,
        created_at: new Date().toISOString(),
      },
    ];
    const enabled = filterEnabledPurchases(purchases, disabled);
    expect(enabled.map((p) => p.id)).toEqual(['p1']);
  });

  it('formats pts_ledger reasons in Russian', () => {
    expect(formatPtsReasonRu('daily_claim')).toContain('Ежедневная');
    expect(formatPtsReasonRu('daily_login')).toBe('Ежедневный вход');
    expect(formatPtsReasonRu('starting_bonus')).toBe('Стартовый бонус');
    expect(formatPtsReasonRu('reaction_reward')).toBe('Награда за реакцию');
    expect(formatPtsReasonRu('quote_reward')).toBe('Награда за цитату');
    expect(formatPtsReasonRu('party_invite_reward')).toBe('Бонус за сбор пати');
    expect(formatPtsReasonRu('bet_escrow')).toBe('Ставка в мини-пари');
    expect(formatPtsReasonRu('bet_win_bonus')).toBe('Бонус за победу в пари');
    expect(formatPtsReasonRu('spend')).toBe('Трата PTS');
    expect(formatPtsReasonRu('weekly_streak_bonus')).toBe('Бонус за неделю Пн–Вс');
    expect(formatPtsReasonRu('admin_adjustment')).toBe('Корректировка баланса');
    expect(formatPtsReasonRu('shop:nick_neon')).toContain('Покупка');
    expect(formatPtsReasonRu('change_neon_color:cyan')).toContain('Смена цвета неона');
    expect(formatPtsReasonRu('fullscreen_shout:fire')).toContain('Полноэкранный крик');
    expect(formatPtsReasonRu('shop_purchase:custom_title')).toContain('Покупка');
  });
});
