import { describe, expect, it } from 'vitest';
import {
  ATTACK_CATALOG,
  canTriggerAttack,
  getAttackById,
  type ChatAttackDef,
} from '../../src/lib/chatAttacks';

describe('ATTACK_CATALOG', () => {
  it('contains all 4 required chat attacks with positive PTS costs and Russian labels', () => {
    const ids = ATTACK_CATALOG.map((a) => a.id);
    expect(ids).toEqual(
      expect.arrayContaining(['screen_shake', 'glitch', 'blur_last', 'sfx_horn']),
    );
    expect(ATTACK_CATALOG).toHaveLength(4);

    const byId = Object.fromEntries(ATTACK_CATALOG.map((a) => [a.id, a]));
    expect(byId.screen_shake.costPts).toBe(50);
    expect(byId.glitch.costPts).toBe(40);
    expect(byId.blur_last.costPts).toBe(60);
    expect(byId.sfx_horn.costPts).toBe(30);

    for (const attack of ATTACK_CATALOG) {
      expect(attack.name.length).toBeGreaterThan(0);
      expect(attack.description.length).toBeGreaterThan(0);
      expect(attack.durationMs).toBeGreaterThan(0);
    }
  });

  it('looks up attacks by id via getAttackById', () => {
    const shake = getAttackById('screen_shake');
    expect(shake?.costPts).toBe(50);
    expect(getAttackById('unknown' as ChatAttackDef['id'])).toBeUndefined();
  });
});

describe('canTriggerAttack', () => {
  const shakeAttack = ATTACK_CATALOG.find((a) => a.id === 'screen_shake') ?? {
    id: 'screen_shake' as const,
    name: 'Тряска экрана',
    description: 'Трясёт экран всех участников комнаты',
    costPts: 50,
    durationMs: 1200,
  };

  it('returns allowed: false with Russian reason when PTS balance is insufficient', () => {
    expect(canTriggerAttack(0, shakeAttack)).toEqual({
      allowed: false,
      reason: 'Недостаточно PTS',
    });
    expect(canTriggerAttack(49, shakeAttack)).toEqual({
      allowed: false,
      reason: 'Недостаточно PTS',
    });
    expect(canTriggerAttack(-10, shakeAttack)).toEqual({
      allowed: false,
      reason: 'Недостаточно PTS',
    });
  });

  it('returns allowed: true when PTS balance is equal to or greater than attack cost', () => {
    expect(canTriggerAttack(50, shakeAttack)).toEqual({ allowed: true });
    expect(canTriggerAttack(500, shakeAttack)).toEqual({ allowed: true });
  });
});
