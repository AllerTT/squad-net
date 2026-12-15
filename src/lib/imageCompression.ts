/**
 * Client-side image compression and 24h ephemeral media TTL helpers.
 */

export async function compressImageFile(
  file: File | Blob,
  maxDim = 1280,
  quality = 0.82,
): Promise<Blob> {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function' ||
    typeof Image === 'undefined'
  ) {
    return file;
  }

  if (file.type === 'image/gif') {
    return file;
  }

  const probeCanvas = document.createElement('canvas');
  const probeCtx = probeCanvas.getContext?.('2d');
  if (!probeCtx) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      return file;
    }

    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return file;
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const compressed = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/webp', quality);
    });

    if (!compressed || compressed.size === 0) {
      return file;
    }

    return compressed.size < file.size || scale < 1 ? compressed : file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function isMediaExpired(
  expiresAt?: string | null,
  now?: number,
  metadata?: Record<string, unknown> | null,
): boolean {
  if (metadata?.saved_to_memes === true) return false;
  if (!expiresAt) return false;
  const ts = Date.parse(expiresAt);
  if (Number.isNaN(ts)) return false;
  return (now ?? Date.now()) >= ts;
}

export function createMediaExpiresAt(ttlHours = 24, now = Date.now()): string {
  return new Date(now + ttlHours * 3600 * 1000).toISOString();
}

export function formatExpiryCountdown(
  expiresAt?: string | null,
  nowMs = Date.now(),
): string | null {
  if (!expiresAt) return null;
  const ts = Date.parse(expiresAt);
  if (Number.isNaN(ts)) return null;
  const diffMs = ts - nowMs;
  if (diffMs <= 0) return null;

  const totalMinutes = Math.floor(diffMs / 60_000);
  if (totalMinutes < 1) return '<1м';

  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours >= 1) {
    return `${hours}ч ${mins}м`;
  }
  return `${mins}м`;
}
