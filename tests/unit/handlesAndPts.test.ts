import { describe, expect, it } from 'vitest';
import { handleToSyntheticEmail, validateHandle } from '../../src/lib/handles';
import { canAffordPts } from '../../src/lib/pts';
import { mapSupabaseErrorToRussian } from '../../src/lib/supabaseErrors';

describe('validateHandle', () => {
  it('normalizes valid handle with leading @ and mixed case', () => {
    expect(validateHandle('@Reaktor_99')).toEqual({
      valid: true,
      normalized: 'reaktor_99',
    });
  });

  it('accepts 3 to 24 lowercase alphanumeric and underscore characters', () => {
    expect(validateHandle('abc').valid).toBe(true);
    expect(validateHandle('a'.repeat(24)).valid).toBe(true);
    expect(validateHandle('a'.repeat(25)).valid).toBe(false);
  });

  it('rejects short, spaced, or Cyrillic handles with Russian error mentioning латинск', () => {
    for (const bad of ['аб', 'user name', 'привет']) {
      const res = validateHandle(bad);
      expect(res.valid).toBe(false);
      expect(res.error).toMatch(/латинск/i);
    }
  });

  it('rejects empty or too short handles', () => {
    expect(validateHandle('').valid).toBe(false);
    expect(validateHandle('@ab').valid).toBe(false);
  });
});

describe('handleToSyntheticEmail', () => {
  it('converts handle to synthetic @squadnet.local email', () => {
    expect(handleToSyntheticEmail('reaktor_99')).toBe('reaktor_99@squadnet.local');
    expect(handleToSyntheticEmail('@Reaktor_99')).toBe('reaktor_99@squadnet.local');
  });
});

describe('canAffordPts', () => {
  it('returns true when balance is greater than or equal to cost', () => {
    expect(canAffordPts(500, 100)).toBe(true);
    expect(canAffordPts(100, 100)).toBe(true);
    expect(canAffordPts(0, 0)).toBe(true);
  });

  it('returns false when balance is less than cost or inputs are negative', () => {
    expect(canAffordPts(99, 100)).toBe(false);
    expect(canAffordPts(0, 1)).toBe(false);
    expect(canAffordPts(100, -10)).toBe(false);
  });
});

describe('mapSupabaseErrorToRussian', () => {
  it('translates duplicate user / already registered errors', () => {
    expect(mapSupabaseErrorToRussian({ message: 'User already registered', code: 'user_already_exists' })).toBe(
      'Этот @ID уже занят',
    );
  });

  it('translates invalid login credentials', () => {
    expect(mapSupabaseErrorToRussian({ message: 'Invalid login credentials' })).toBe(
      'Неверный @ID или пароль',
    );
  });

  it('translates Postgres unique violation 23505', () => {
    expect(mapSupabaseErrorToRussian({ code: '23505', message: 'duplicate key value violates unique constraint' })).toBe(
      'Запись или заявка уже существует',
    );
  });

  it('translates rate limit and weak password errors', () => {
    expect(mapSupabaseErrorToRussian({ message: 'For security purposes, you can only request this after 60 seconds (rate limit)' })).toMatch(
      /Слишком много попыток/i,
    );
    expect(mapSupabaseErrorToRussian({ code: 'weak_password', message: 'Password should be at least 6 characters' })).toMatch(
      /Пароль/i,
    );
  });

  it('preserves already-Russian error messages', () => {
    expect(mapSupabaseErrorToRussian(new Error('Недостаточно PTS'))).toBe('Недостаточно PTS');
  });
});
