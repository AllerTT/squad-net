import { describe, expect, it } from 'vitest';
import {
  formatUpdaterBadgeLabel,
  INITIAL_UPDATER_STATE,
  reduceUpdaterState,
  type UpdaterBannerState,
} from '../../src/lib/updaterState';

describe('updaterState', () => {
  it('returns null badge label for non-actionable states', () => {
    const states: UpdaterBannerState[] = [
      { status: 'idle' },
      { status: 'checking' },
      { status: 'up-to-date', version: '1.4.2' },
      { status: 'error', error: 'Network error' },
    ];

    for (const s of states) {
      expect(formatUpdaterBadgeLabel(s)).toBeNull();
    }
  });

  it('formats available, downloading, and downloaded labels in Russian', () => {
    expect(formatUpdaterBadgeLabel({ status: 'available', version: '1.5.0' })).toBe(
      '[ ОБНОВЛЕНИЕ v1.5.0 ]',
    );
    expect(formatUpdaterBadgeLabel({ status: 'available' })).toBe('[ ОБНОВЛЕНИЕ ]');

    expect(formatUpdaterBadgeLabel({ status: 'downloading', progress: 42.6 })).toBe(
      '[ ЗАГРУЗКА 43% ]',
    );
    expect(formatUpdaterBadgeLabel({ status: 'downloading' })).toBe('[ ЗАГРУЗКА... ]');

    expect(formatUpdaterBadgeLabel({ status: 'downloaded', version: '1.5.0' })).toBe(
      '[ ПЕРЕЗАПУСТИТЬ v1.5.0 ]',
    );
    expect(formatUpdaterBadgeLabel({ status: 'downloaded' })).toBe('[ ПЕРЕЗАПУСТИТЬ ]');
  });

  it('transitions state cleanly and preserves discovered version across download events', () => {
    let state = INITIAL_UPDATER_STATE;
    state = reduceUpdaterState(state, { status: 'checking' });
    expect(state.status).toBe('checking');

    state = reduceUpdaterState(state, { status: 'available', version: '1.5.0' });
    expect(state).toEqual({ status: 'available', version: '1.5.0' });
    expect(formatUpdaterBadgeLabel(state)).toBe('[ ОБНОВЛЕНИЕ v1.5.0 ]');

    state = reduceUpdaterState(state, { status: 'downloading', progress: 55 });
    expect(state).toEqual({ status: 'downloading', version: '1.5.0', progress: 55 });
    expect(formatUpdaterBadgeLabel(state)).toBe('[ ЗАГРУЗКА 55% ]');

    state = reduceUpdaterState(state, { status: 'downloaded' });
    expect(state).toEqual({ status: 'downloaded', version: '1.5.0' });
    expect(formatUpdaterBadgeLabel(state)).toBe('[ ПЕРЕЗАПУСТИТЬ v1.5.0 ]');

    state = reduceUpdaterState(state, { status: 'error', error: 'Checksum mismatch' });
    expect(state).toEqual({
      status: 'error',
      version: '1.5.0',
      error: 'Checksum mismatch',
    });
    expect(formatUpdaterBadgeLabel(state)).toBeNull();
  });
});
