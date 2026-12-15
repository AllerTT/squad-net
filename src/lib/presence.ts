import type { Profile, UserStatus } from '../types/domain';

export const PRESENCE_STALE_MS = 2 * 60 * 1000;

export function getEffectiveProfileStatus(
  profile: Pick<Profile, 'status' | 'updated_at'> | null | undefined,
  nowMs: number = Date.now(),
): UserStatus {
  if (!profile) return 'offline';
  if (profile.status === 'offline' || profile.status === 'invisible') {
    return 'offline';
  }
  if (profile.updated_at) {
    const updatedMs = Date.parse(profile.updated_at);
    if (Number.isFinite(updatedMs) && nowMs - updatedMs > PRESENCE_STALE_MS) {
      return 'offline';
    }
  }
  return profile.status;
}

export function isProfileActuallyOnline(
  profile: Pick<Profile, 'status' | 'updated_at'> | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  return getEffectiveProfileStatus(profile, nowMs) !== 'offline';
}
