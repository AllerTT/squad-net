import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getAppConfig } from '../lib/appConfig';
import { supabase } from '../lib/supabase';
import {
  CALL_RING_TIMEOUT_MS,
  ICE_SERVERS,
  buildScreenConstraints,
  clampPeerVolume,
  fetchDynamicIceServers,
  shouldInitiateOffer,
  type ScreenFpsOption,
  type ScreenResolutionKey,
} from '../lib/voiceConfig';

export interface VoiceParticipant {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl?: string | null;
  isMuted: boolean;
  isDeafened: boolean;
  isScreenSharing: boolean;
  isSpeaking: boolean;
}

export interface VoiceInvitePayload {
  callId?: string;
  roomId: string;
  roomType?: 'dm' | 'group';
  roomName?: string;
  fromUserId: string;
  fromHandle: string;
  fromDisplayName: string;
  toUserId: string;
}

export interface OutgoingRingTarget {
  userId: string;
  handle: string;
  callId: string;
  roomId: string;
  roomType: 'dm' | 'group';
}

export interface UseVoiceChannelParams {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl?: string | null;
}

function enhanceOpusSdp(sdp?: string): string | undefined {
  if (!sdp) return sdp;
  const opusMatch = sdp.match(/a=rtpmap:(\d+)\s+opus\/48000\/2/i);
  if (!opusMatch) return sdp;
  const pt = opusMatch[1];
  const fmtpRegex = new RegExp(`a=fmtp:${pt}\\s+([^\\r\\n]+)`, 'i');
  if (fmtpRegex.test(sdp)) {
    return sdp.replace(fmtpRegex, (_m, params: string) => {
      const additions = [
        params.includes('stereo=') ? '' : 'stereo=1',
        params.includes('sprop-stereo=') ? '' : 'sprop-stereo=1',
        params.includes('maxaveragebitrate=') ? '' : 'maxaveragebitrate=192000',
        params.includes('usedtx=') ? '' : 'usedtx=0',
      ]
        .filter(Boolean)
        .join(';');
      return `a=fmtp:${pt} ${additions ? `${params};${additions}` : params}`;
    });
  }
  return sdp.replace(
    new RegExp(`(a=rtpmap:${pt}\\s+opus\\/48000\\/2\\r?\\n)`, 'i'),
    `$1a=fmtp:${pt} minptime=10;useinbandfec=1;stereo=1;sprop-stereo=1;maxaveragebitrate=192000;usedtx=0\r\n`,
  );
}

export interface UseVoiceChannelResult {
  participants: VoiceParticipant[];
  previewParticipants: VoiceParticipant[];
  watchedRoomId: string | null;
  setWatchedRoomId: (roomId: string | null) => void;
  remoteAudioStreams: Record<string, MediaStream>;
  remoteScreenStreams: Record<string, MediaStream>;
  localScreenStream: MediaStream | null;
  isConnected: boolean;
  activeVoiceRoomId: string | null;
  connectedAt: number | null;
  isMuted: boolean;
  isDeafened: boolean;
  isScreenSharing: boolean;
  voiceError: string | null;
  callStatusNotice: string | null;
  voiceLogs?: string[];
  clearVoiceLogs?: () => void;
  voicePingMs?: number | null;
  voiceConnectionType?: 'direct' | 'relay' | null;
  optimizeVoiceLatency?: () => void;
  incomingVoiceInvite: VoiceInvitePayload | null;
  outgoingRings: OutgoingRingTarget[];
  peerVolumes: Record<string, number>;
  joinVoice: (roomId: string, inputDeviceId?: string) => Promise<void>;
  leaveVoice: () => Promise<void>;
  startCall: (params: {
    roomId: string;
    roomType: 'dm' | 'group';
    roomName?: string;
    targets: Array<{ userId: string; handle: string }>;
    inputDeviceId?: string;
  }) => Promise<void>;
  cancelOutgoingCall: (targetUserId?: string) => Promise<void>;
  acceptIncomingCall: (inputDeviceId?: string) => Promise<void>;
  declineIncomingCall: () => Promise<void>;
  toggleMute: () => void;
  toggleDeafen: () => void;
  setPeerVolume: (targetUserId: string, vol: number) => void;
  startScreenShare: (
    sourceId: string | null,
    resolution?: ScreenResolutionKey,
    fps?: ScreenFpsOption,
    shareAudio?: boolean,
  ) => Promise<void>;
  stopScreenShare: () => void;
  inviteMemberToVoice: (
    targetUserId: string,
    targetHandle?: string,
    roomType?: 'dm' | 'group',
    roomName?: string,
  ) => Promise<void>;
  dismissVoiceInvite: () => void;
  clearCallStatusNotice: () => void;
}

interface WebRtcOfferPayload {
  fromUserId: string;
  toUserId: string;
  sdp: RTCSessionDescriptionInit;
}

interface WebRtcAnswerPayload {
  fromUserId: string;
  toUserId: string;
  sdp: RTCSessionDescriptionInit;
}

interface WebRtcIcePayload {
  fromUserId: string;
  toUserId: string;
  candidate: RTCIceCandidateInit;
}

export function useVoiceChannel({
  userId,
  handle,
  displayName,
  avatarUrl = null,
}: UseVoiceChannelParams): UseVoiceChannelResult {
  const [participants, setParticipants] = useState<VoiceParticipant[]>([]);
  const [previewParticipants, setPreviewParticipants] = useState<VoiceParticipant[]>([]);
  const [watchedRoomId, setWatchedRoomId] = useState<string | null>(null);
  const [remoteAudioStreams, setRemoteAudioStreams] = useState<Record<string, MediaStream>>({});
  const [remoteScreenStreams, setRemoteScreenStreams] = useState<Record<string, MediaStream>>({});
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [activeVoiceRoomId, setActiveVoiceRoomId] = useState<string | null>(null);
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [callStatusNotice, setCallStatusNotice] = useState<string | null>(null);
  const [voiceLogs, setVoiceLogs] = useState<string[]>([]);
  const [voicePingMs, setVoicePingMs] = useState<number | null>(null);
  const [voiceConnectionType, setVoiceConnectionType] = useState<'direct' | 'relay' | null>(null);

  const appendVoiceLog = useCallback((msg: string) => {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}.${String(now.getMilliseconds()).padStart(3, '0')}`;
    const entry = `[${ts}] ${msg}`;
    // eslint-disable-next-line no-console
    console.info('[VOICE]', entry);
    setVoiceLogs((prev) => [...prev.slice(-79), entry]);
  }, []);

  const clearVoiceLogs = useCallback(() => {
    setVoiceLogs([]);
  }, []);
  const [incomingVoiceInvite, setIncomingVoiceInvite] = useState<VoiceInvitePayload | null>(null);
  const [outgoingRings, setOutgoingRings] = useState<OutgoingRingTarget[]>([]);
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});

  const channelRef = useRef<RealtimeChannel | null>(null);
  const previewChannelRef = useRef<RealtimeChannel | null>(null);
  const activeRoomIdRef = useRef<string | null>(null);
  const joiningRoomRef = useRef<string | null>(null);
  const isConnectedRef = useRef(false);
  const iceServersRef = useRef<RTCIceServer[]>(ICE_SERVERS);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const localAudioStreamRef = useRef<MediaStream | null>(null);
  const rawMicStreamRef = useRef<MediaStream | null>(null);
  const micGainNodeRef = useRef<GainNode | null>(null);
  const micGainContextRef = useRef<AudioContext | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const screenStreamIdsRef = useRef<Map<string, string>>(new Map());
  const screenSendersRef = useRef<Map<string, RTCRtpSender[]>>(new Map());
  const audioContextRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const joinSessionRef = useRef(0);

  const outgoingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const outgoingRingsRef = useRef<OutgoingRingTarget[]>([]);

  useEffect(() => {
    const syncGain = () => {
      if (micGainNodeRef.current) {
        micGainNodeRef.current.gain.value = getAppConfig().voiceInputGain ?? 1.0;
      }
    };
    window.addEventListener('squad:app-config-changed', syncGain);
    return () => window.removeEventListener('squad:app-config-changed', syncGain);
  }, []);

  const presenceFlagsRef = useRef({
    isMuted: false,
    isDeafened: false,
    isScreenSharing: false,
    isSpeaking: false,
  });

  const sendSignalToUser = useCallback(
    async (targetUserId: string, event: string, payload: Record<string, unknown>) => {
      if (!supabase || !targetUserId) return;
      const tempCh = supabase.channel(`user-calls:${targetUserId}`);
      try {
        const subscribed = await new Promise<boolean>((resolve) => {
          const timeout = setTimeout(() => resolve(false), 5000);
          tempCh.subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              clearTimeout(timeout);
              resolve(true);
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              clearTimeout(timeout);
              resolve(false);
            }
          });
        });
        if (subscribed) {
          await tempCh.send({ type: 'broadcast', event, payload });
          appendVoiceLog(`signal -> ${event} to ${targetUserId.slice(0, 6)} OK`);
        } else {
          appendVoiceLog(`signal -> ${event} to ${targetUserId.slice(0, 6)} TIMEOUT/ERR`);
        }
      } finally {
        void supabase.removeChannel(tempCh);
      }
    },
    [appendVoiceLog],
  );

  const clearOutgoingRing = useCallback((targetUserId: string) => {
    const timer = outgoingTimersRef.current.get(targetUserId);
    if (timer) {
      clearTimeout(timer);
      outgoingTimersRef.current.delete(targetUserId);
    }
    outgoingRingsRef.current = outgoingRingsRef.current.filter(
      (r) => r.userId !== targetUserId,
    );
    setOutgoingRings([...outgoingRingsRef.current]);
  }, []);

  const clearAllOutgoingRings = useCallback(
    async (notifyCancel: boolean) => {
      const current = [...outgoingRingsRef.current];
      for (const timer of outgoingTimersRef.current.values()) {
        clearTimeout(timer);
      }
      outgoingTimersRef.current.clear();
      outgoingRingsRef.current = [];
      setOutgoingRings([]);
      if (notifyCancel) {
        await Promise.all(
          current.map((r) =>
            sendSignalToUser(r.userId, 'call_cancel', {
              callId: r.callId,
              fromUserId: userId,
            }),
          ),
        );
      }
    },
    [sendSignalToUser, userId],
  );

  const syncPresence = useCallback(async () => {
    const channel = channelRef.current;
    if (!channel || !userId) return;
    await channel.track({
      userId,
      handle,
      displayName,
      avatarUrl: avatarUrl ?? null,
      ...presenceFlagsRef.current,
    } satisfies VoiceParticipant);
  }, [avatarUrl, displayName, handle, userId]);

  const removeRemoteScreen = useCallback((peerId: string) => {
    setRemoteScreenStreams((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const closePeer = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peersRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    screenSendersRef.current.delete(peerId);
    setRemoteAudioStreams((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
    setRemoteScreenStreams((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const flushPendingIce = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(peerId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(peerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }, []);

  const createPeerConnection = useCallback(
    (peerId: string): RTCPeerConnection => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      appendVoiceLog(`RTC createPeer(${peerId.slice(0, 6)}) iceServers=${iceServersRef.current.length}`);

      if (localAudioStreamRef.current) {
        for (const track of localAudioStreamRef.current.getAudioTracks()) {
          pc.addTrack(track, localAudioStreamRef.current);
        }
      }

      if (localScreenStreamRef.current) {
        const senders: RTCRtpSender[] = [];
        for (const track of localScreenStreamRef.current.getTracks()) {
          senders.push(pc.addTrack(track, localScreenStreamRef.current));
        }
        screenSendersRef.current.set(peerId, senders);
      }

      pc.onicecandidate = (event) => {
        if (!event.candidate || !channelRef.current) return;
        const candStr = event.candidate.candidate || '';
        const typMatch = candStr.match(/\btyp\s+(host|srflx|prflx|relay)\b/);
        if (typMatch) {
          appendVoiceLog(`ICE cand(${peerId.slice(0, 6)}): ${typMatch[1]}`);
        }
        void channelRef.current.send({
          type: 'broadcast',
          event: 'webrtc_ice',
          payload: {
            fromUserId: userId,
            toUserId: peerId,
            candidate: event.candidate.toJSON(),
          } satisfies WebRtcIcePayload,
        });
      };

      pc.oniceconnectionstatechange = () => {
        appendVoiceLog(`ICE state(${peerId.slice(0, 6)}): ${pc.iceConnectionState}`);
      };

      pc.ontrack = (event) => {
        const stream = event.streams[0] ?? new MediaStream([event.track]);
        const receiverWithHint = event.receiver as RTCRtpReceiver & {
          playoutDelayHint?: number;
        };
        if (typeof receiverWithHint?.playoutDelayHint === 'number' || 'playoutDelayHint' in (receiverWithHint ?? {})) {
          try {
            receiverWithHint.playoutDelayHint = 0.02;
          } catch {
            // Ignore unsupported playoutDelayHint
          }
        }
        appendVoiceLog(
          `RTC ontrack(${peerId.slice(0, 6)}): ${event.track.kind} stream=${stream.id.slice(0, 6)} v=${stream.getVideoTracks().length} a=${stream.getAudioTracks().length}`,
        );
        if (event.track.kind === 'video') {
          screenStreamIdsRef.current.set(peerId, stream.id);
          setRemoteScreenStreams((prev) => ({ ...prev, [peerId]: stream }));
          setRemoteAudioStreams((prev) => {
            if (prev[peerId]?.id !== stream.id) return prev;
            const next = { ...prev };
            delete next[peerId];
            return next;
          });
          event.track.onended = () => removeRemoteScreen(peerId);
          stream.onremovetrack = (removeEvent) => {
            if (removeEvent.track.kind === 'video') {
              removeRemoteScreen(peerId);
            }
          };
        } else if (event.track.kind === 'audio') {
          const isScreenAudio =
            stream.getVideoTracks().length > 0 ||
            screenStreamIdsRef.current.get(peerId) === stream.id;
          if (isScreenAudio) {
            setRemoteScreenStreams((prev) => ({ ...prev, [peerId]: stream }));
          } else {
            setRemoteAudioStreams((prev) => ({ ...prev, [peerId]: stream }));
          }
        }
      };

      let iceRestarted = false;
      pc.onconnectionstatechange = () => {
        appendVoiceLog(`RTC conn(${peerId.slice(0, 6)}): ${pc.connectionState}`);
        if (pc.connectionState === 'connected') {
          iceRestarted = false;
        } else if (pc.connectionState === 'disconnected' && !iceRestarted) {
          iceRestarted = true;
          try {
            pc.restartIce?.();
          } catch {
            // Ignore
          }
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (pc.connectionState === 'failed' && !iceRestarted) {
            iceRestarted = true;
            try {
              pc.restartIce?.();
              return;
            } catch {
              // Fall through
            }
          }
          if (pc.connectionState === 'failed') {
            setVoiceError('WebRTC-соединение не установлено (проверьте сеть/NAT)');
          }
          closePeer(peerId);
        }
      };

      peersRef.current.set(peerId, pc);
      return pc;
    },
    [closePeer, removeRemoteScreen, userId],
  );

  const sendOfferToPeer = useCallback(
    async (peerId: string, pc: RTCPeerConnection) => {
      const channel = channelRef.current;
      if (!channel) return;
      try {
        const rawOffer = await pc.createOffer();
        const offer: RTCSessionDescriptionInit = {
          type: rawOffer.type,
          sdp: enhanceOpusSdp(rawOffer.sdp),
        };
        await pc.setLocalDescription(offer);
        await channel.send({
          type: 'broadcast',
          event: 'webrtc_offer',
          payload: {
            fromUserId: userId,
            toUserId: peerId,
            sdp: offer,
          } satisfies WebRtcOfferPayload,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Ошибка WebRTC offer';
        setVoiceError(message);
      }
    },
    [userId],
  );

  const stopSpeakingDetector = useCallback(() => {
    if (speakingTimerRef.current) {
      clearInterval(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    presenceFlagsRef.current.isSpeaking = false;
  }, []);

  const startSpeakingDetector = useCallback(
    (stream: MediaStream) => {
      stopSpeakingDetector();
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      try {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        audioContextRef.current = ctx;

        const buffer = new Uint8Array(analyser.fftSize);
        let lastSpeakingSyncAt = 0;
        const emitSpeaking = (speaking: boolean) => {
          presenceFlagsRef.current.isSpeaking = speaking;
          setParticipants((prev) =>
            prev.map((p) => (p.userId === userId ? { ...p, isSpeaking: speaking } : p)),
          );
          if (channelRef.current && isConnectedRef.current) {
            void channelRef.current.send({
              type: 'broadcast',
              event: 'speaking_state',
              payload: { userId, isSpeaking: speaking },
            });
          }
        };

        speakingTimerRef.current = setInterval(() => {
          if (presenceFlagsRef.current.isMuted || presenceFlagsRef.current.isDeafened) {
            if (presenceFlagsRef.current.isSpeaking) {
              emitSpeaking(false);
            }
            return;
          }
          analyser.getByteTimeDomainData(buffer);
          let sumSq = 0;
          for (let i = 0; i < buffer.length; i += 1) {
            const norm = (buffer[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / buffer.length);
          const nextSpeaking = rms > 0.025;
          const now = Date.now();
          if (
            nextSpeaking !== presenceFlagsRef.current.isSpeaking &&
            now - lastSpeakingSyncAt >= 600
          ) {
            lastSpeakingSyncAt = now;
            emitSpeaking(nextSpeaking);
          }
        }, 150);
      } catch {
        // AudioContext unavailable
      }
    },
    [stopSpeakingDetector, userId],
  );

  const stopScreenShare = useCallback(() => {
    if (localScreenStreamRef.current) {
      for (const track of localScreenStreamRef.current.getTracks()) {
        track.stop();
      }
      localScreenStreamRef.current = null;
    }
    if (rawMicStreamRef.current) {
      for (const track of rawMicStreamRef.current.getTracks()) {
        track.stop();
      }
      rawMicStreamRef.current = null;
    }
    micGainNodeRef.current = null;
    if (micGainContextRef.current) {
      void micGainContextRef.current.close().catch(() => {});
      micGainContextRef.current = null;
    }
    setLocalScreenStream(null);
    setIsScreenSharing(false);
    presenceFlagsRef.current.isScreenSharing = false;

    for (const [peerId, senders] of screenSendersRef.current.entries()) {
      const pc = peersRef.current.get(peerId);
      if (pc) {
        for (const sender of senders) {
          try {
            pc.removeTrack(sender);
          } catch {
            // Ignore
          }
        }
        if (pc.signalingState === 'stable') {
          void sendOfferToPeer(peerId, pc);
        }
      }
    }
    screenSendersRef.current.clear();
    void syncPresence();
  }, [sendOfferToPeer, syncPresence]);

  const cleanupVoice = useCallback(async (reason = 'unknown') => {
    appendVoiceLog(`cleanupVoice(${reason}) prevRoom=${activeRoomIdRef.current?.slice(0, 6) ?? 'none'}`);
    stopSpeakingDetector();
    await clearAllOutgoingRings(true);

    if (localScreenStreamRef.current) {
      for (const track of localScreenStreamRef.current.getTracks()) {
        track.stop();
      }
      localScreenStreamRef.current = null;
    }
    if (rawMicStreamRef.current) {
      for (const track of rawMicStreamRef.current.getTracks()) {
        track.stop();
      }
      rawMicStreamRef.current = null;
    }
    micGainNodeRef.current = null;
    if (micGainContextRef.current) {
      void micGainContextRef.current.close().catch(() => {});
      micGainContextRef.current = null;
    }

    if (localAudioStreamRef.current) {
      for (const track of localAudioStreamRef.current.getTracks()) {
        track.stop();
      }
      localAudioStreamRef.current = null;
    }

    for (const peerId of Array.from(peersRef.current.keys())) {
      closePeer(peerId);
    }

    const channel = channelRef.current;
    channelRef.current = null;
    activeRoomIdRef.current = null;

    if (channel && supabase) {
      try {
        await channel.untrack();
      } catch {
        // Ignore
      }
      await supabase.removeChannel(channel);
    }

    presenceFlagsRef.current = {
      isMuted: false,
      isDeafened: false,
      isScreenSharing: false,
      isSpeaking: false,
    };

    setParticipants([]);
    setRemoteAudioStreams({});
    setRemoteScreenStreams({});
    setLocalScreenStream(null);
    isConnectedRef.current = false;
    setIsConnected(false);
    setActiveVoiceRoomId(null);
    setConnectedAt(null);
    setIsMuted(false);
    setIsDeafened(false);
    setIsScreenSharing(false);
  }, [clearAllOutgoingRings, closePeer, stopSpeakingDetector]);

  const leaveVoice = useCallback(async (reason = 'user_leave') => {
    joinSessionRef.current += 1;
    await cleanupVoice(reason);
  }, [cleanupVoice]);

  const leaveVoiceRef = useRef(leaveVoice);
  useEffect(() => {
    leaveVoiceRef.current = leaveVoice;
  }, [leaveVoice]);

  const joinVoice = useCallback(
    async (roomId: string, inputDeviceId?: string) => {
      if (!supabase) {
        setVoiceError('Supabase не настроен');
        return;
      }
      if (!userId || !roomId) return;
      if (joiningRoomRef.current === roomId) {
        appendVoiceLog(`joinVoice(${roomId.slice(0, 6)}) ignored (already joining)`);
        return;
      }
      if (
        activeRoomIdRef.current === roomId &&
        channelRef.current &&
        isConnectedRef.current &&
        supabase.getChannels().includes(channelRef.current)
      ) {
        return;
      }

      joiningRoomRef.current = roomId;
      const mySessionId = ++joinSessionRef.current;
      appendVoiceLog(`joinVoice(${roomId.slice(0, 6)}) session=${mySessionId}`);
      if (previewChannelRef.current) {
        const prevCh = previewChannelRef.current;
        previewChannelRef.current = null;
        await supabase.removeChannel(prevCh);
      }
      await cleanupVoice('join_reset');
      if (joinSessionRef.current !== mySessionId) {
        appendVoiceLog(`joinVoice aborted(1) session=${mySessionId}`);
        if (joiningRoomRef.current === roomId) joiningRoomRef.current = null;
        return;
      }
      setVoiceError(null);
      setCallStatusNotice(null);

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        iceServersRef.current = await fetchDynamicIceServers(
          sessionData.session?.access_token ?? null,
        );
        const hasTurn = iceServersRef.current.some((s) =>
          String(s.urls).includes('turn:'),
        );
        appendVoiceLog(
          `ICE servers=${iceServersRef.current.length} hasTurn=${hasTurn}`,
        );
      } catch {
        iceServersRef.current = ICE_SERVERS;
        appendVoiceLog('ICE fetch failed, using STUN fallback');
      }

      if (joinSessionRef.current !== mySessionId) return;

      const baseAudioConstraints: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      };
      const requestedDeviceId = inputDeviceId?.trim();

      let audioStream: MediaStream;
      try {
        try {
          audioStream = await navigator.mediaDevices.getUserMedia({
            audio: requestedDeviceId
              ? { ...baseAudioConstraints, deviceId: { exact: requestedDeviceId } }
              : baseAudioConstraints,
            video: false,
          });
        } catch {
          if (!requestedDeviceId) throw new Error('Нет доступа к микрофону');
          audioStream = await navigator.mediaDevices.getUserMedia({
            audio: baseAudioConstraints,
            video: false,
          });
        }
      } catch (err) {
        if (joinSessionRef.current !== mySessionId) return;
        if (joiningRoomRef.current === roomId) joiningRoomRef.current = null;
        const message = err instanceof Error ? err.message : 'Нет доступа к микрофону';
        appendVoiceLog(`getUserMedia ERROR: ${message}`);
        setVoiceError(message);
        return;
      }

      if (joinSessionRef.current !== mySessionId) {
        if (joiningRoomRef.current === roomId) joiningRoomRef.current = null;
        for (const track of audioStream.getTracks()) track.stop();
        return;
      }

      rawMicStreamRef.current = audioStream;
      let outgoingAudioStream = audioStream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          const ctx = new AudioCtx();
          const source = ctx.createMediaStreamSource(audioStream);
          const gainNode = ctx.createGain();
          gainNode.gain.value = getAppConfig().voiceInputGain ?? 1.0;
          const dest = ctx.createMediaStreamDestination();
          source.connect(gainNode);
          gainNode.connect(dest);
          micGainContextRef.current = ctx;
          micGainNodeRef.current = gainNode;
          outgoingAudioStream = dest.stream;
        } catch {
          // Fallback to raw audioStream if AudioContext fails
        }
      }

      localAudioStreamRef.current = outgoingAudioStream;
      startSpeakingDetector(outgoingAudioStream);

      // Remove any existing read-only preview channel with the same topic before subscribing
      const existingChannels = supabase
        .getChannels()
        .filter((c) => c.topic === `realtime:voice-room:${roomId}`);
      if (existingChannels.length > 0) {
        await Promise.all(existingChannels.map((c) => supabase!.removeChannel(c)));
      }

      const channel = supabase.channel(`voice-room:${roomId}`, {
        config: {
          presence: { key: userId },
          broadcast: { self: false },
        },
      });

      channelRef.current = channel;
      activeRoomIdRef.current = roomId;

      channel.on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<VoiceParticipant>();
        const byUser = new Map<string, VoiceParticipant>();
        for (const entries of Object.values(state)) {
          for (const entry of entries) {
            if (entry && entry.userId) {
              byUser.set(entry.userId, entry);
            }
          }
        }
        const list = Array.from(byUser.values());
        appendVoiceLog(
          `presence sync: ${list.length} users [${list.map((u) => u.userId.slice(0, 6)).join(',')}]`,
        );
        setParticipants(list);

        for (const participant of list) {
          if (participant.userId === userId) continue;
          clearOutgoingRing(participant.userId);
          if (!peersRef.current.has(participant.userId) && shouldInitiateOffer(userId, participant.userId)) {
            const pc = createPeerConnection(participant.userId);
            void sendOfferToPeer(participant.userId, pc);
          }
        }

        for (const existingPeerId of Array.from(peersRef.current.keys())) {
          if (!byUser.has(existingPeerId)) {
            closePeer(existingPeerId);
          }
        }
      });

      channel.on('broadcast', { event: 'webrtc_offer' }, async ({ payload }) => {
        try {
          const data = payload as WebRtcOfferPayload;
          if (!data || data.toUserId !== userId) return;
          const pc = createPeerConnection(data.fromUserId);
          if (pc.signalingState !== 'stable') {
            if (shouldInitiateOffer(userId, data.fromUserId)) return;
            await pc.setLocalDescription({ type: 'rollback' });
          }
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          await flushPendingIce(data.fromUserId, pc);
          const rawAnswer = await pc.createAnswer();
          const answer: RTCSessionDescriptionInit = {
            type: rawAnswer.type,
            sdp: enhanceOpusSdp(rawAnswer.sdp),
          };
          await pc.setLocalDescription(answer);
          await channel.send({
            type: 'broadcast',
            event: 'webrtc_answer',
            payload: {
              fromUserId: userId,
              toUserId: data.fromUserId,
              sdp: answer,
            } satisfies WebRtcAnswerPayload,
          });
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : 'Ошибка WebRTC offer');
        }
      });

      channel.on('broadcast', { event: 'webrtc_answer' }, async ({ payload }) => {
        try {
          const data = payload as WebRtcAnswerPayload;
          if (!data || data.toUserId !== userId) return;
          const pc = peersRef.current.get(data.fromUserId);
          if (!pc) return;
          if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            await flushPendingIce(data.fromUserId, pc);
          }
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : 'Ошибка WebRTC answer');
        }
      });

      channel.on('broadcast', { event: 'webrtc_ice' }, async ({ payload }) => {
        try {
          const data = payload as WebRtcIcePayload;
          if (!data || data.toUserId !== userId || !data.candidate) return;
          const pc = peersRef.current.get(data.fromUserId);
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
          } else {
            const queue = pendingIceRef.current.get(data.fromUserId) ?? [];
            queue.push(data.candidate);
            pendingIceRef.current.set(data.fromUserId, queue);
          }
        } catch {
          // Ignore stale ICE
        }
      });

      channel.on('broadcast', { event: 'speaking_state' }, ({ payload }) => {
        const data = payload as { userId?: string; isSpeaking?: boolean };
        if (!data?.userId) return;
        setParticipants((prev) =>
          prev.map((p) =>
            p.userId === data.userId ? { ...p, isSpeaking: Boolean(data.isSpeaking) } : p,
          ),
        );
      });

      channel.subscribe((status, err) => {
        appendVoiceLog(
          `voice-room status=${status}${err?.message ? ` err=${err.message}` : ''} isCurrent=${channelRef.current === channel}`,
        );
        if (channelRef.current !== channel) return;
        if (status === 'SUBSCRIBED') {
          if (joiningRoomRef.current === roomId) joiningRoomRef.current = null;
          isConnectedRef.current = true;
          setIsConnected(true);
          setActiveVoiceRoomId(roomId);
          setConnectedAt((prev) => prev ?? Date.now());
          void syncPresence();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (joiningRoomRef.current === roomId) joiningRoomRef.current = null;
          if (!isConnectedRef.current) {
            setVoiceError(
              err?.message
                ? `Ошибка голосового канала: ${err.message}`
                : `Ошибка подключения к голосовому каналу (${status})`,
            );
          }
        } else if (status === 'CLOSED') {
          if (joiningRoomRef.current === roomId) joiningRoomRef.current = null;
          if (!isConnectedRef.current) {
            setVoiceError('Голосовой канал закрыт до подключения (CLOSED)');
          }
        }
      });
    },
    [
      cleanupVoice,
      clearOutgoingRing,
      closePeer,
      createPeerConnection,
      flushPendingIce,
      sendOfferToPeer,
      startSpeakingDetector,
      syncPresence,
      userId,
    ],
  );

  // Global incoming call channel (always active across all tabs)
  useEffect(() => {
    if (!supabase || !userId) return;
    const client = supabase;
    const callCh = client.channel(`user-calls:${userId}`, {
      config: { broadcast: { self: false } },
    });

    callCh.on('broadcast', { event: 'call_ring' }, ({ payload }) => {
      const data = payload as VoiceInvitePayload;
      appendVoiceLog(`recv call_ring from=${data?.fromUserId?.slice(0, 6) ?? '?'} room=${data?.roomId?.slice(0, 6) ?? '?'}`);
      if (!data || data.toUserId !== userId) return;
      if (activeRoomIdRef.current === data.roomId) return;
      setIncomingVoiceInvite(data);
    });

    callCh.on('broadcast', { event: 'call_cancel' }, ({ payload }) => {
      const data = payload as { callId?: string };
      appendVoiceLog(`recv call_cancel callId=${data?.callId ?? '?'}`);
      setIncomingVoiceInvite((prev) => {
        if (!prev) return null;
        if (!data?.callId || prev.callId === data.callId) return null;
        return prev;
      });
    });

    callCh.on('broadcast', { event: 'call_accept' }, ({ payload }) => {
      const data = payload as { fromUserId?: string };
      appendVoiceLog(`recv call_accept from=${data?.fromUserId?.slice(0, 6) ?? '?'}`);
      if (data?.fromUserId) {
        clearOutgoingRing(data.fromUserId);
      }
    });

    callCh.on('broadcast', { event: 'call_decline' }, ({ payload }) => {
      const data = payload as {
        fromUserId?: string;
        fromHandle?: string;
        roomType?: 'dm' | 'group';
      };
      appendVoiceLog(`recv call_decline from=${data?.fromUserId?.slice(0, 6) ?? '?'} type=${data?.roomType ?? '?'}`);
      if (!data?.fromUserId) return;
      const target = outgoingRingsRef.current.find((r) => r.userId === data.fromUserId);
      clearOutgoingRing(data.fromUserId);
      const label = data.fromHandle ? `@${data.fromHandle}` : 'Пользователь';
      setCallStatusNotice(`${label} отклонил(а) вызов`);

      if ((target?.roomType ?? data.roomType) === 'dm') {
        void leaveVoiceRef.current();
      }
    });

    callCh.subscribe();
    return () => {
      void client.removeChannel(callCh);
    };
  }, [clearOutgoingRing, userId]);

  const startCall = useCallback(
    async ({
      roomId,
      roomType,
      roomName,
      targets,
      inputDeviceId,
    }: {
      roomId: string;
      roomType: 'dm' | 'group';
      roomName?: string;
      targets: Array<{ userId: string; handle: string }>;
      inputDeviceId?: string;
    }) => {
      await joinVoice(roomId, inputDeviceId);
      if (!activeRoomIdRef.current) return;

      for (const target of targets) {
        if (!target.userId || target.userId === userId) continue;
        clearOutgoingRing(target.userId);
        const callId = `${userId}-${target.userId}-${Date.now()}`;
        const ringEntry: OutgoingRingTarget = {
          userId: target.userId,
          handle: target.handle,
          callId,
          roomId,
          roomType,
        };
        outgoingRingsRef.current = [...outgoingRingsRef.current, ringEntry];
        setOutgoingRings([...outgoingRingsRef.current]);

        void sendSignalToUser(target.userId, 'call_ring', {
          callId,
          roomId,
          roomType,
          roomName,
          fromUserId: userId,
          fromHandle: handle,
          fromDisplayName: displayName,
          toUserId: target.userId,
        } satisfies VoiceInvitePayload);

        const timer = setTimeout(() => {
          const stillWaiting = outgoingRingsRef.current.find(
            (r) => r.userId === target.userId && r.callId === callId,
          );
          if (!stillWaiting) return;
          clearOutgoingRing(target.userId);
          void sendSignalToUser(target.userId, 'call_cancel', {
            callId,
            fromUserId: userId,
          });
          if (roomType === 'dm') {
            appendVoiceLog('DM ring timeout (30s) -> leaving voice');
            setCallStatusNotice(`@${target.handle} не отвечает (30 сек)`);
            void leaveVoiceRef.current();
          } else {
            setCallStatusNotice(`@${target.handle} не ответил(а) на вызов`);
          }
        }, CALL_RING_TIMEOUT_MS);

        outgoingTimersRef.current.set(target.userId, timer);
      }
    },
    [clearOutgoingRing, displayName, handle, joinVoice, sendSignalToUser, userId],
  );

  const cancelOutgoingCall = useCallback(
    async (targetUserId?: string) => {
      if (targetUserId) {
        const ring = outgoingRingsRef.current.find((r) => r.userId === targetUserId);
        clearOutgoingRing(targetUserId);
        if (ring) {
          await sendSignalToUser(targetUserId, 'call_cancel', {
            callId: ring.callId,
            fromUserId: userId,
          });
          if (ring.roomType === 'dm') {
            await leaveVoice();
          }
        }
        return;
      }
      await clearAllOutgoingRings(true);
      await leaveVoice();
    },
    [clearAllOutgoingRings, clearOutgoingRing, leaveVoice, sendSignalToUser, userId],
  );

  const acceptIncomingCall = useCallback(
    async (inputDeviceId?: string) => {
      const inv = incomingVoiceInvite;
      if (!inv) return;
      setIncomingVoiceInvite(null);
      await joinVoice(inv.roomId, inputDeviceId);
      await sendSignalToUser(inv.fromUserId, 'call_accept', {
        callId: inv.callId,
        fromUserId: userId,
      });
    },
    [incomingVoiceInvite, joinVoice, sendSignalToUser, userId],
  );

  const declineIncomingCall = useCallback(async () => {
    const inv = incomingVoiceInvite;
    if (!inv) return;
    setIncomingVoiceInvite(null);
    await sendSignalToUser(inv.fromUserId, 'call_decline', {
      callId: inv.callId,
      fromUserId: userId,
      fromHandle: handle,
      roomType: inv.roomType ?? 'group',
    });
  }, [handle, incomingVoiceInvite, sendSignalToUser, userId]);

  const inviteMemberToVoice = useCallback(
    async (
      targetUserId: string,
      targetHandle = 'оператор',
      roomType: 'dm' | 'group' = 'group',
      roomName?: string,
    ) => {
      const roomId = activeRoomIdRef.current;
      if (!roomId || !targetUserId) return;
      await startCall({
        roomId,
        roomType,
        roomName,
        targets: [{ userId: targetUserId, handle: targetHandle }],
      });
    },
    [startCall],
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !presenceFlagsRef.current.isMuted;
    presenceFlagsRef.current.isMuted = nextMuted;
    if (nextMuted) presenceFlagsRef.current.isSpeaking = false;
    if (localAudioStreamRef.current) {
      for (const track of localAudioStreamRef.current.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
    }
    setIsMuted(nextMuted);
    void syncPresence();
  }, [syncPresence]);

  const toggleDeafen = useCallback(() => {
    const nextDeafened = !presenceFlagsRef.current.isDeafened;
    presenceFlagsRef.current.isDeafened = nextDeafened;
    if (nextDeafened) presenceFlagsRef.current.isSpeaking = false;
    setIsDeafened(nextDeafened);
    void syncPresence();
  }, [syncPresence]);

  const setPeerVolume = useCallback((targetUserId: string, vol: number) => {
    setPeerVolumes((prev) => ({ ...prev, [targetUserId]: clampPeerVolume(vol) }));
  }, []);

  const startScreenShare = useCallback(
    async (
      sourceId: string | null,
      resolution: ScreenResolutionKey = '720p',
      fps: ScreenFpsOption = 30,
      shareAudio: boolean = true,
    ) => {
      setVoiceError(null);
      const constraints = buildScreenConstraints(sourceId, resolution, fps, shareAudio);

      let screenStream: MediaStream;
      try {
        if (shareAudio && window.squadElectron?.setPendingScreenSource) {
          await window.squadElectron.setPendingScreenSource(sourceId);
          const dims =
            resolution === '1080p'
              ? { width: 1920, height: 1080 }
              : resolution === '480p'
                ? { width: 854, height: 480 }
                : { width: 1280, height: 720 };
          try {
            screenStream = await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: true,
            });
            const vTrack = screenStream.getVideoTracks()[0];
            if (vTrack) {
              void vTrack
                .applyConstraints({
                  width: { ideal: dims.width, max: dims.width },
                  height: { ideal: dims.height, max: dims.height },
                  frameRate: { ideal: fps, max: fps },
                })
                .catch(() => {});
            }
          } catch (dispErr) {
            appendVoiceLog(
              `getDisplayMedia fallback: ${dispErr instanceof Error ? dispErr.message : 'err'}`,
            );
            // Try legacy desktopCapturer with audio=true before falling back to video-only
            if (sourceId) {
              try {
                screenStream = await navigator.mediaDevices.getUserMedia(
                  buildScreenConstraints(sourceId, resolution, fps, true),
                );
                appendVoiceLog('getUserMedia(audio=true) fallback OK');
              } catch (gumErr) {
                appendVoiceLog(
                  `getUserMedia(audio=true) failed: ${gumErr instanceof Error ? gumErr.message : 'err'}`,
                );
                screenStream = await navigator.mediaDevices.getUserMedia(
                  buildScreenConstraints(sourceId, resolution, fps, false),
                );
              }
            } else {
              screenStream = await navigator.mediaDevices.getDisplayMedia(constraints);
            }
          }
        } else if (sourceId) {
          try {
            screenStream = await navigator.mediaDevices.getUserMedia(constraints);
          } catch (firstErr) {
            if (!shareAudio) throw firstErr;
            screenStream = await navigator.mediaDevices.getUserMedia(
              buildScreenConstraints(sourceId, resolution, fps, false),
            );
          }
        } else {
          screenStream = await navigator.mediaDevices.getDisplayMedia(constraints);
        }
      } catch (err) {
        setVoiceError(
          err instanceof Error ? err.message : 'Не удалось начать трансляцию экрана',
        );
        return;
      }

      if (localScreenStreamRef.current) {
        for (const track of localScreenStreamRef.current.getTracks()) track.stop();
      }

      localScreenStreamRef.current = screenStream;
      setLocalScreenStream(screenStream);
      setIsScreenSharing(true);
      presenceFlagsRef.current.isScreenSharing = true;

      appendVoiceLog(
        `screenShare started: video=${screenStream.getVideoTracks().length} audio=${screenStream.getAudioTracks().length}`,
      );

      for (const track of screenStream.getAudioTracks()) {
        if ('contentHint' in track) {
          track.contentHint = 'music';
        }
        void track
          .applyConstraints({
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          })
          .catch(() => {});
      }

      for (const track of screenStream.getVideoTracks()) {
        track.onended = () => stopScreenShare();
      }

      for (const [peerId, pc] of peersRef.current.entries()) {
        const previousSenders = screenSendersRef.current.get(peerId) ?? [];
        for (const sender of previousSenders) {
          try {
            pc.removeTrack(sender);
          } catch {
            // Ignore
          }
        }
        const nextSenders: RTCRtpSender[] = [];
        for (const track of screenStream.getTracks()) {
          const sender = pc.addTrack(track, screenStream);
          nextSenders.push(sender);
          try {
            const params = sender.getParameters();
            if (params.encodings && params.encodings.length > 0) {
              params.encodings[0].maxBitrate =
                track.kind === 'audio' ? 256_000 : 2_500_000;
              void sender.setParameters(params).catch(() => {});
            }
          } catch {
            // Ignore sender.setParameters error
          }
        }
        screenSendersRef.current.set(peerId, nextSenders);
        if (pc.signalingState === 'stable') {
          void sendOfferToPeer(peerId, pc);
        }
      }

      void syncPresence();
    },
    [sendOfferToPeer, stopScreenShare, syncPresence],
  );

  const dismissVoiceInvite = useCallback(() => {
    void declineIncomingCall();
  }, [declineIncomingCall]);

  const clearCallStatusNotice = useCallback(() => {
    setCallStatusNotice(null);
  }, []);

  // Watch active room's voice channel presence when not connected to it
  useEffect(() => {
    if (!supabase || !userId || !watchedRoomId || (isConnected && activeVoiceRoomId === watchedRoomId)) {
      setPreviewParticipants([]);
      return;
    }
    if (channelRef.current || activeRoomIdRef.current === watchedRoomId) {
      return;
    }
    const client = supabase;
    const ch = client.channel(`voice-room:${watchedRoomId}`, {
      config: { presence: { key: `room-bar-${userId}` } },
    });
    previewChannelRef.current = ch;

    ch.on('presence', { event: 'sync' }, () => {
      if (previewChannelRef.current !== ch) return;
      const state = ch.presenceState<VoiceParticipant>();
      const byUser = new Map<string, VoiceParticipant>();
      for (const entries of Object.values(state)) {
        for (const entry of entries) {
          if (entry && entry.userId) {
            byUser.set(entry.userId, entry);
          }
        }
      }
      setPreviewParticipants(Array.from(byUser.values()));
    });

    ch.subscribe();
    return () => {
      if (previewChannelRef.current === ch) {
        previewChannelRef.current = null;
        void client.removeChannel(ch);
      }
    };
  }, [activeVoiceRoomId, isConnected, userId, watchedRoomId]);

  useEffect(() => {
    return () => {
      void leaveVoiceRef.current();
    };
  }, []);

  useEffect(() => {
    if (!isConnected) {
      setVoicePingMs(null);
      setVoiceConnectionType(null);
      return;
    }
    let cancelled = false;
    const pollStats = async () => {
      if (cancelled || peersRef.current.size === 0) {
        if (!cancelled) {
          setVoicePingMs(null);
          setVoiceConnectionType(null);
        }
        return;
      }
      let maxRttMs: number | null = null;
      let connType: 'direct' | 'relay' | null = null;
      for (const pc of peersRef.current.values()) {
        try {
          const stats = await pc.getStats();
          let activePairId: string | null = null;
          stats.forEach((report) => {
            if (
              report.type === 'transport' &&
              'selectedCandidatePairId' in report &&
              typeof report.selectedCandidatePairId === 'string'
            ) {
              activePairId = report.selectedCandidatePairId;
            }
          });
          stats.forEach((report) => {
            if (report.type === 'candidate-pair') {
              const pair = report as RTCStats & {
                id?: string;
                state?: string;
                nominated?: boolean;
                currentRoundTripTime?: number;
                remoteCandidateId?: string;
                localCandidateId?: string;
              };
              const isSelected = activePairId
                ? pair.id === activePairId
                : pair.nominated || pair.state === 'succeeded';
              if (isSelected && typeof pair.currentRoundTripTime === 'number') {
                const rttMs = Math.round(pair.currentRoundTripTime * 1000);
                maxRttMs = maxRttMs === null ? rttMs : Math.max(maxRttMs, rttMs);
                const remoteCand = pair.remoteCandidateId
                  ? (stats.get(pair.remoteCandidateId) as { candidateType?: string } | undefined)
                  : undefined;
                const localCand = pair.localCandidateId
                  ? (stats.get(pair.localCandidateId) as { candidateType?: string } | undefined)
                  : undefined;
                const isRelay =
                  remoteCand?.candidateType === 'relay' ||
                  localCand?.candidateType === 'relay';
                connType = isRelay ? 'relay' : (connType ?? 'direct');
              }
            }
          });
        } catch {
          // Ignore getStats error
        }
      }
      if (!cancelled) {
        setVoicePingMs(maxRttMs);
        setVoiceConnectionType(connType);
      }
    };
    void pollStats();
    const timer = setInterval(() => void pollStats(), 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isConnected, participants.length]);

  const optimizeVoiceLatency = useCallback(() => {
    for (const [peerId, pc] of peersRef.current.entries()) {
      for (const receiver of pc.getReceivers()) {
        const r = receiver as RTCRtpReceiver & { playoutDelayHint?: number };
        if ('playoutDelayHint' in r) {
          try {
            r.playoutDelayHint = 0.02;
          } catch {
            // Ignore
          }
        }
      }
      try {
        pc.restartIce?.();
        if (pc.signalingState === 'stable') {
          void sendOfferToPeer(peerId, pc);
        }
        appendVoiceLog(`optimizeVoiceLatency -> restartIce(${peerId.slice(0, 6)})`);
      } catch {
        // Ignore
      }
    }
  }, [appendVoiceLog, sendOfferToPeer]);

  return {
    participants,
    previewParticipants,
    watchedRoomId,
    setWatchedRoomId,
    remoteAudioStreams,
    remoteScreenStreams,
    localScreenStream,
    isConnected,
    activeVoiceRoomId,
    connectedAt,
    isMuted,
    isDeafened,
    isScreenSharing,
    voiceError,
    callStatusNotice,
    voiceLogs,
    clearVoiceLogs,
    voicePingMs,
    voiceConnectionType,
    optimizeVoiceLatency,
    incomingVoiceInvite,
    outgoingRings,
    peerVolumes,
    joinVoice,
    leaveVoice,
    startCall,
    cancelOutgoingCall,
    acceptIncomingCall,
    declineIncomingCall,
    toggleMute,
    toggleDeafen,
    setPeerVolume,
    startScreenShare,
    stopScreenShare,
    inviteMemberToVoice,
    dismissVoiceInvite,
    clearCallStatusNotice,
  };
}
