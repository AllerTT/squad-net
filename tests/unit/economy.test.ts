import { describe, expect, it } from 'vitest';
import {
  computeWeeklyStreakOutcome,
  validatePtsTransfer,
} from '../../src/services/economyService';

describe('computeWeeklyStreakOutcome', () => {
  it('awards +100 PTS on first claim of the week (Monday)', () => {
    const res = computeWeeklyStreakOutcome(null, 0, null, '2026-04-13'); // Monday
    expect(res).toEqual({
      alreadyClaimed: false,
      newStreakDays: 1,
      newWeekStart: '2026-04-13',
      dailyPts: 100,
      weeklyBonusPts: 0,
      totalDelta: 100,
      isSundayBonus: false,
    });
  });

  it('returns 0 added when already claimed today', () => {
    const res = computeWeeklyStreakOutcome('2026-04-14', 2, '2026-04-13', '2026-04-14');
    expect(res.alreadyClaimed).toBe(true);
    expect(res.totalDelta).toBe(0);
    expect(res.dailyPts).toBe(0);
    expect(res.weeklyBonusPts).toBe(0);
    expect(res.newStreakDays).toBe(2);
  });

  it('increments streak on consecutive day within the same Mon-Sun week', () => {
    const res = computeWeeklyStreakOutcome('2026-04-13', 1, '2026-04-13', '2026-04-14'); // Tuesday
    expect(res).toEqual({
      alreadyClaimed: false,
      newStreakDays: 2,
      newWeekStart: '2026-04-13',
      dailyPts: 100,
      weeklyBonusPts: 0,
      totalDelta: 100,
      isSundayBonus: false,
    });
  });

  it('resets streak to 1 when a day is missed in the same week', () => {
    // Claimed Monday, skipped Tuesday, claiming Wednesday
    const res = computeWeeklyStreakOutcome('2026-04-13', 1, '2026-04-13', '2026-04-15');
    expect(res.alreadyClaimed).toBe(false);
    expect(res.newStreakDays).toBe(1);
    expect(res.newWeekStart).toBe('2026-04-13');
    expect(res.totalDelta).toBe(100);
    expect(res.isSundayBonus).toBe(false);
  });

  it('resets streak to 1 when crossing into a new Mon-Sun week', () => {
    // Claimed Sunday 2026-04-19 with 7-day streak, now Monday 2026-04-20
    const res = computeWeeklyStreakOutcome('2026-04-19', 7, '2026-04-13', '2026-04-20');
    expect(res.alreadyClaimed).toBe(false);
    expect(res.newStreakDays).toBe(1);
    expect(res.newWeekStart).toBe('2026-04-20');
    expect(res.totalDelta).toBe(100);
    expect(res.isSundayBonus).toBe(false);
  });

  it('awards +100 + 500 = +600 PTS on Sunday 7/7 streak', () => {
    // Saturday 2026-04-18 was day 6 of week starting Monday 2026-04-13
    const res = computeWeeklyStreakOutcome('2026-04-18', 6, '2026-04-13', '2026-04-19');
    expect(res).toEqual({
      alreadyClaimed: false,
      newStreakDays: 7,
      newWeekStart: '2026-04-13',
      dailyPts: 100,
      weeklyBonusPts: 500,
      totalDelta: 600,
      isSundayBonus: true,
    });
  });

  it('does NOT award 500 bonus on Sunday if streak is less than 7', () => {
    // Missed a day earlier in the week, so streak on Sunday is only 3
    const res = computeWeeklyStreakOutcome('2026-04-18', 2, '2026-04-13', '2026-04-19');
    expect(res.newStreakDays).toBe(3);
    expect(res.weeklyBonusPts).toBe(0);
    expect(res.totalDelta).toBe(100);
    expect(res.isSundayBonus).toBe(false);
  });
});

describe('validatePtsTransfer', () => {
  it('rejects transferring to self', () => {
    const res = validatePtsTransfer('user-1', 'user-1', 50, 500);
    expect(res.valid).toBe(false);
    expect(res.error).toBeTruthy();
  });

  it('rejects non-positive or non-integer amounts', () => {
    expect(validatePtsTransfer('user-1', 'user-2', 0, 500).valid).toBe(false);
    expect(validatePtsTransfer('user-1', 'user-2', -25, 500).valid).toBe(false);
    expect(validatePtsTransfer('user-1', 'user-2', 12.5, 500).valid).toBe(false);
  });

  it('rejects amount exceeding sender balance', () => {
    const res = validatePtsTransfer('user-1', 'user-2', 600, 500);
    expect(res.valid).toBe(false);
    expect(res.error).toBeTruthy();
  });

  it('accepts valid transfer within balance', () => {
    const res = validatePtsTransfer('user-1', 'user-2', 250, 500);
    expect(res).toEqual({ valid: true });
  });
});
