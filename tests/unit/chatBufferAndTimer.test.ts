import { describe, expect, it } from 'vitest';
import { formatExpiryCountdown } from '../../src/lib/imageCompression';
import { extractImageFromClipboardData } from '../../src/lib/linkify';

describe('formatExpiryCountdown', () => {
  const baseNow = Date.UTC(2026, 0, 1, 12, 0, 0);

  it('returns null when expiresAt is missing, invalid, or already expired', () => {
    expect(formatExpiryCountdown(null, baseNow)).toBeNull();
    expect(formatExpiryCountdown(undefined, baseNow)).toBeNull();
    expect(formatExpiryCountdown('not-a-date', baseNow)).toBeNull();
    expect(formatExpiryCountdown(new Date(baseNow).toISOString(), baseNow)).toBeNull();
    expect(formatExpiryCountdown(new Date(baseNow - 60_000).toISOString(), baseNow)).toBeNull();
  });

  it('formats <1m when less than 60 seconds remain', () => {
    const expiresAt = new Date(baseNow + 45_000).toISOString();
    expect(formatExpiryCountdown(expiresAt, baseNow)).toBe('<1м');
  });

  it('formats minutes only when less than 1 hour remains', () => {
    const expiresAt = new Date(baseNow + 45 * 60_000).toISOString();
    expect(formatExpiryCountdown(expiresAt, baseNow)).toBe('45м');
  });

  it('formats hours and minutes when 1 hour or more remains', () => {
    const expiresAt = new Date(baseNow + (23 * 60 + 45) * 60_000).toISOString();
    expect(formatExpiryCountdown(expiresAt, baseNow)).toBe('23ч 45м');
  });

  it('formats exact hours cleanly', () => {
    const expiresAt = new Date(baseNow + 2 * 60 * 60_000).toISOString();
    expect(formatExpiryCountdown(expiresAt, baseNow)).toBe('2ч 0м');
  });
});

describe('extractImageFromClipboardData', () => {
  it('returns null when clipboardData is empty or has no images', () => {
    expect(extractImageFromClipboardData(null)).toBeNull();
    expect(extractImageFromClipboardData(undefined)).toBeNull();
    expect(
      extractImageFromClipboardData({
        items: [
          {
            kind: 'string',
            type: 'text/plain',
            getAsFile: () => null,
          },
        ],
        files: [],
      }),
    ).toBeNull();
  });

  it('extracts an image File from clipboardData.items', () => {
    const fakeFile = new File(['png-bytes'], 'screenshot.png', { type: 'image/png' });
    const result = extractImageFromClipboardData({
      items: [
        {
          kind: 'string',
          type: 'text/plain',
          getAsFile: () => null,
        },
        {
          kind: 'file',
          type: 'image/png',
          getAsFile: () => fakeFile,
        },
      ],
    });
    expect(result).toBe(fakeFile);
  });

  it('falls back to clipboardData.files for image/gif files', () => {
    const gifFile = new File(['gif-bytes'], 'anim.gif', { type: 'image/gif' });
    const result = extractImageFromClipboardData({
      items: [],
      files: [gifFile],
    });
    expect(result).toBe(gifFile);
  });
});
