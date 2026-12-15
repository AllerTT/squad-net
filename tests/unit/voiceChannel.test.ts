import { describe, expect, it } from 'vitest';
import {
  buildScreenConstraints,
  clampPeerVolume,
  ICE_SERVERS,
  SCREEN_FPS_OPTIONS,
  SCREEN_RESOLUTIONS,
  shouldInitiateOffer,
} from '../../src/lib/voiceConfig';

describe('voiceConfig', () => {
  it('defines expected screen resolution presets and FPS options', () => {
    expect(SCREEN_RESOLUTIONS['480p']).toEqual({ width: 854, height: 480, label: '480p' });
    expect(SCREEN_RESOLUTIONS['720p']).toEqual({ width: 1280, height: 720, label: '720p' });
    expect(SCREEN_RESOLUTIONS['1080p']).toEqual({ width: 1920, height: 1080, label: '1080p' });
    expect(SCREEN_FPS_OPTIONS).toEqual([30, 60]);
    expect(ICE_SERVERS).toEqual([
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ]);
  });

  it('builds Electron desktopCapturer constraints when sourceId is provided', () => {
    const constraints = buildScreenConstraints('screen:0:0', '1080p', 60);
    expect(constraints.audio).toBe(false);
    expect(constraints.video).toEqual({
      mandatory: {
        chromeMediaSource: 'desktop',
        chromeMediaSourceId: 'screen:0:0',
        maxWidth: 1920,
        maxHeight: 1080,
        maxFrameRate: 60,
      },
    });
  });

  it('builds standard browser video constraints when sourceId is omitted', () => {
    const constraints = buildScreenConstraints(null, '720p', 30);
    expect(constraints.audio).toBe(false);
    expect(constraints.video).toEqual({
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30 },
    });
  });

  it('breaks WebRTC offer glare deterministically with shouldInitiateOffer', () => {
    expect(shouldInitiateOffer('user-a', 'user-b')).toBe(true);
    expect(shouldInitiateOffer('user-b', 'user-a')).toBe(false);
    expect(shouldInitiateOffer('user-a', 'user-a')).toBe(false);
    expect(shouldInitiateOffer('', 'user-b')).toBe(false);
    expect(shouldInitiateOffer('user-a', '')).toBe(false);
  });

  it('clamps peer volume within [0, 2] and handles non-finite inputs', () => {
    expect(clampPeerVolume(-0.5)).toBe(0);
    expect(clampPeerVolume(0)).toBe(0);
    expect(clampPeerVolume(0.75)).toBe(0.75);
    expect(clampPeerVolume(1.5)).toBe(1.5);
    expect(clampPeerVolume(3)).toBe(2);
    expect(clampPeerVolume(Number.NaN)).toBe(1);
    expect(clampPeerVolume(Number.POSITIVE_INFINITY)).toBe(1);
  });
});
