import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
  buildScreenConstraints,
  clampPeerVolume,
  ICE_SERVERS,
  shouldInitiateOffer,
  type ScreenFpsOption,
  type ScreenResolutionKey,
} from '../lib/voiceConfig';

export interface VoiceParticipant {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  isMuted: boolean;
  isDeafened: boolean;
  isScreenSharing: boolean;
  isSpeaking: boolean;
}

export interface VoiceInvitePayload {
  roomId: string;
  fromUserId: string;
  fromHandle: string;
  fromDisplayName: string;
  toUserId: string;
}

export interface UseVoiceChannelOptions {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl?: string | null;
}

export interface UseVoiceChannelResult {
  participants: VoiceParticipant[];
  remoteAudioStreams: Record<string, MediaStream>;
  remoteScreenStreams: Record<string, MediaStream>;
  localScreenStream: MediaStream | null;
  isConnected: boolean;
  activeVoiceRoomId: string | null;
  isMuted: boolean;
  isDeafened: boolean;
  isScreenSharing: boolean;
  voiceError: string | null;
  incomingVoiceInvite: VoiceInvitePayload | null;
  peerVolumes: Record<string, number>;
  joinVoice: (roomId: string, inputDeviceId?: string) => Promise<void>;
  leaveVoice: () => Promise<void>;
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
  inviteMemberToVoice: (targetUserId: string) => Promise<void>;
  dismissVoiceInvite: () => void;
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

export function useVoiceChannel(options: UseVoiceChannelOptions): UseVoiceChannelResult {
  const { userId, handle, displayName, avatarUrl = null } = options;

  const [participants, setParticipants] = useState<VoiceParticipant[]>([]);
  const [remoteAudioStreams, setRemoteAudioStreams] = useState<Record<string, MediaStream>>({});
  const [remoteScreenStreams, setRemoteScreenStreams] = useState<Record<string, MediaStream>>({});
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [activeVoiceRoomId, setActiveVoiceRoomId] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [incomingVoiceInvite, setIncomingVoiceInvite] = useState<VoiceInvitePayload | null>(null);
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});

  const channelRef = useRef<RealtimeChannel | null>(null);
  const activeRoomIdRef = useRef<string | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const localAudioStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const screenSendersRef = useRef<Map<string, RTCRtpSender[]>>(new Map());
  const audioContextRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const joinSessionRef = useRef(0);

  const presenceFlagsRef = useRef({
    isMuted: false,
    isDeafened: false,
    isScreenSharing: false,
    isSpeaking: false,
  });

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

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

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

      pc.ontrack = (event) => {
        const stream = event.streams[0] ?? new MediaStream([event.track]);
        if (event.track.kind === 'audio') {
          setRemoteAudioStreams((prev) => ({ ...prev, [peerId]: stream }));
        } else if (event.track.kind === 'video') {
          setRemoteScreenStreams((prev) => ({ ...prev, [peerId]: stream }));
          event.track.onended = () => removeRemoteScreen(peerId);
          stream.onremovetrack = (removeEvent) => {
            if (removeEvent.track.kind === 'video') {
              removeRemoteScreen(peerId);
            }
          };
        }
      };

      let iceRestarted = false;
      pc.onconnectionstatechange = () => {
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
              // Fall through to closePeer
            }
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
        const offer = await pc.createOffer();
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
    if (presenceFlagsRef.current.isSpeaking) {
      presenceFlagsRef.current.isSpeaking = false;
    }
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
        speakingTimerRef.current = setInterval(() => {
          if (presenceFlagsRef.current.isMuted || presenceFlagsRef.current.isDeafened) {
            if (presenceFlagsRef.current.isSpeaking) {
              presenceFlagsRef.current.isSpeaking = false;
              void syncPresence();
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
            now - lastSpeakingSyncAt >= 250
          ) {
            lastSpeakingSyncAt = now;
            presenceFlagsRef.current.isSpeaking = nextSpeaking;
            void syncPresence();
          }
        }, 120);
      } catch {
        // AudioContext unavailable in restricted environments
      }
    },
    [stopSpeakingDetector, syncPresence],
  );

  const stopScreenShare = useCallback(() => {
    const stream = localScreenStreamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      localScreenStreamRef.current = null;
    }

    for (const [peerId, pc] of peersRef.current.entries()) {
      const senders = screenSendersRef.current.get(peerId) ?? [];
      for (const sender of senders) {
        try {
          pc.removeTrack(sender);
        } catch {
          // Ignore already removed sender
        }
      }
      screenSendersRef.current.delete(peerId);
      if (senders.length > 0 && pc.signalingState === 'stable') {
        void sendOfferToPeer(peerId, pc);
      }
    }

    setLocalScreenStream(null);
    setIsScreenSharing(false);
    presenceFlagsRef.current.isScreenSharing = false;
    void syncPresence();
  }, [sendOfferToPeer, syncPresence]);

  const cleanupVoice = useCallback(async () => {
    stopSpeakingDetector();

    if (localScreenStreamRef.current) {
      for (const track of localScreenStreamRef.current.getTracks()) {
        track.stop();
      }
      localScreenStreamRef.current = null;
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
        // Ignore untrack failures on teardown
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
    setIsConnected(false);
    setActiveVoiceRoomId(null);
    setIsMuted(false);
    setIsDeafened(false);
    setIsScreenSharing(false);
  }, [closePeer, stopSpeakingDetector]);

  const leaveVoice = useCallback(async () => {
    joinSessionRef.current += 1;
    await cleanupVoice();
  }, [cleanupVoice]);

  const joinVoice = useCallback(
    async (roomId: string, inputDeviceId?: string) => {
      if (!supabase) {
        setVoiceError('Supabase не настроен');
        return;
      }
      if (!userId || !roomId) {
        return;
      }

      if (activeRoomIdRef.current === roomId && channelRef.current) {
        return;
      }

      const mySessionId = ++joinSessionRef.current;
      await cleanupVoice();
      if (joinSessionRef.current !== mySessionId) {
        return;
      }
      setVoiceError(null);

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
        if (joinSessionRef.current !== mySessionId) {
          return;
        }
        const message = err instanceof Error ? err.message : 'Нет доступа к микрофону';
        setVoiceError(message);
        return;
      }

      if (joinSessionRef.current !== mySessionId) {
        for (const track of audioStream.getTracks()) {
          track.stop();
        }
        return;
      }

      localAudioStreamRef.current = audioStream;
      startSpeakingDetector(audioStream);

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
        setParticipants(list);

        for (const participant of list) {
          if (participant.userId === userId) continue;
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
            if (shouldInitiateOffer(userId, data.fromUserId)) {
              // Impolite peer ignores colliding offer
              return;
            }
            // Polite peer rolls back local offer before accepting remote offer
            await pc.setLocalDescription({ type: 'rollback' });
          }
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          await flushPendingIce(data.fromUserId, pc);
          const answer = await pc.createAnswer();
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
          const message = err instanceof Error ? err.message : 'Ошибка обработки WebRTC offer';
          setVoiceError(message);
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
          const message = err instanceof Error ? err.message : 'Ошибка обработки WebRTC answer';
          setVoiceError(message);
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
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Ошибка обработки ICE-кандидата';
          setVoiceError(message);
        }
      });

      channel.on('broadcast', { event: 'voice_invite' }, ({ payload }) => {
        const data = payload as VoiceInvitePayload;
        if (data && data.toUserId === userId) {
          setIncomingVoiceInvite(data);
        }
      });

      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setIsConnected(true);
          setActiveVoiceRoomId(roomId);
          void syncPresence();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setVoiceError('Ошибка подключения к голосовому каналу');
        }
      });
    },
    [
      cleanupVoice,
      closePeer,
      createPeerConnection,
      flushPendingIce,
      sendOfferToPeer,
      startSpeakingDetector,
      syncPresence,
      userId,
    ],
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !presenceFlagsRef.current.isMuted;
    presenceFlagsRef.current.isMuted = nextMuted;
    if (nextMuted) {
      presenceFlagsRef.current.isSpeaking = false;
    }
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
    if (nextDeafened) {
      presenceFlagsRef.current.isSpeaking = false;
    }
    setIsDeafened(nextDeafened);
    void syncPresence();
  }, [syncPresence]);

  const setPeerVolume = useCallback((targetUserId: string, vol: number) => {
    const clamped = clampPeerVolume(vol);
    setPeerVolumes((prev) => ({ ...prev, [targetUserId]: clamped }));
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
        if (sourceId) {
          try {
            screenStream = await navigator.mediaDevices.getUserMedia(constraints);
          } catch (firstErr) {
            if (!shareAudio) throw firstErr;
            const fallbackConstraints = buildScreenConstraints(sourceId, resolution, fps, false);
            screenStream = await navigator.mediaDevices.getUserMedia(fallbackConstraints);
          }
        } else {
          screenStream = await navigator.mediaDevices.getDisplayMedia(constraints);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Не удалось начать трансляцию экрана';
        setVoiceError(message);
        return;
      }

      if (localScreenStreamRef.current) {
        for (const track of localScreenStreamRef.current.getTracks()) {
          track.stop();
        }
      }

      localScreenStreamRef.current = screenStream;
      setLocalScreenStream(screenStream);
      setIsScreenSharing(true);
      presenceFlagsRef.current.isScreenSharing = true;

      for (const track of screenStream.getVideoTracks()) {
        track.onended = () => {
          stopScreenShare();
        };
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
          nextSenders.push(pc.addTrack(track, screenStream));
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

  const inviteMemberToVoice = useCallback(
    async (targetUserId: string) => {
      const channel = channelRef.current;
      const roomId = activeRoomIdRef.current;
      if (!channel || !roomId || !targetUserId) return;
      await channel.send({
        type: 'broadcast',
        event: 'voice_invite',
        payload: {
          roomId,
          fromUserId: userId,
          fromHandle: handle,
          fromDisplayName: displayName,
          toUserId: targetUserId,
        } satisfies VoiceInvitePayload,
      });
    },
    [displayName, handle, userId],
  );

  const dismissVoiceInvite = useCallback(() => {
    setIncomingVoiceInvite(null);
  }, []);

  const leaveVoiceRef = useRef(leaveVoice);
  useEffect(() => {
    leaveVoiceRef.current = leaveVoice;
  }, [leaveVoice]);

  useEffect(() => {
    return () => {
      void leaveVoiceRef.current();
    };
  }, []);

  return {
    participants,
    remoteAudioStreams,
    remoteScreenStreams,
    localScreenStream,
    isConnected,
    activeVoiceRoomId,
    isMuted,
    isDeafened,
    isScreenSharing,
    voiceError,
    incomingVoiceInvite,
    peerVolumes,
    joinVoice,
    leaveVoice,
    toggleMute,
    toggleDeafen,
    setPeerVolume,
    startScreenShare,
    stopScreenShare,
    inviteMemberToVoice,
    dismissVoiceInvite,
  };
}
