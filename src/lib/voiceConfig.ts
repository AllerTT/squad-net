export type ScreenResolutionKey = '480p' | '720p' | '1080p';
export type ScreenFpsOption = 30 | 60;

export interface ScreenResolutionPreset {
  width: number;
  height: number;
  label: ScreenResolutionKey;
}

export const SCREEN_RESOLUTIONS: Record<ScreenResolutionKey, ScreenResolutionPreset> = {
  '480p': { width: 854, height: 480, label: '480p' },
  '720p': { width: 1280, height: 720, label: '720p' },
  '1080p': { width: 1920, height: 1080, label: '1080p' },
};

export const SCREEN_FPS_OPTIONS: readonly ScreenFpsOption[] = [30, 60];

export const CALL_RING_TIMEOUT_MS = 30_000;

export const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

let cachedIceServers: { servers: RTCIceServer[]; expiresAt: number } | null = null;

export async function fetchDynamicIceServers(accessToken?: string | null): Promise<RTCIceServer[]> {
  if (cachedIceServers && Date.now() < cachedIceServers.expiresAt) {
    return cachedIceServers.servers;
  }
  const workerUrl = (import.meta.env.VITE_WORKER_URL as string | undefined)?.trim();
  if (!workerUrl || !accessToken) {
    return ICE_SERVERS;
  }
  try {
    const res = await fetch(`${workerUrl.replace(/\/+$/, '')}/voice/ice-servers`, {
      signal: AbortSignal.timeout(5000),
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return ICE_SERVERS;
    const data = (await res.json()) as { ok?: boolean; iceServers?: RTCIceServer[] };
    if (data.ok && Array.isArray(data.iceServers) && data.iceServers.length > 0) {
      cachedIceServers = {
        servers: data.iceServers,
        expiresAt: Date.now() + 60 * 60 * 1000,
      };
      return data.iceServers;
    }
  } catch {
    // Fallback to STUN
  }
  return ICE_SERVERS;
}

export function buildScreenConstraints(
  sourceId?: string | null,
  resolution: ScreenResolutionKey = '720p',
  fps: ScreenFpsOption = 30,
  shareAudio: boolean = false,
): MediaStreamConstraints {
  const preset = SCREEN_RESOLUTIONS[resolution] ?? SCREEN_RESOLUTIONS['720p'];
  const frameRate = fps === 60 ? 60 : 30;

  if (sourceId && sourceId.trim().length > 0) {
    return {
      audio: shareAudio
        ? ({
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: sourceId,
            },
          } as unknown as MediaTrackConstraints)
        : false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: sourceId,
          maxWidth: preset.width,
          maxHeight: preset.height,
          maxFrameRate: frameRate,
        },
      } as unknown as MediaTrackConstraints,
    };
  }

  return {
    audio: shareAudio,
    video: {
      width: { ideal: preset.width },
      height: { ideal: preset.height },
      frameRate: { ideal: frameRate },
    },
  };
}

/**
 * Deterministic WebRTC offer initiator tie-breaker to prevent offer glare in mesh topologies.
 */
export function shouldInitiateOffer(selfId: string, peerId: string): boolean {
  if (!selfId || !peerId || selfId === peerId) {
    return false;
  }
  return selfId < peerId;
}

export function clampPeerVolume(vol: number): number {
  if (!Number.isFinite(vol)) {
    return 1;
  }
  return Math.min(2, Math.max(0, vol));
}
