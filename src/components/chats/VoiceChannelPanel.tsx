import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  HeadphoneOff,
  Headphones,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  PhoneCall,
  PhoneOff,
  Radio,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import {
  SCREEN_FPS_OPTIONS,
  SCREEN_RESOLUTIONS,
  type ScreenFpsOption,
  type ScreenResolutionKey,
} from '../../lib/voiceConfig';
import { openScreenPopoutWindow } from '../../lib/screenPopout';
import type {
  UseVoiceChannelResult,
  VoiceInvitePayload,
  VoiceParticipant,
} from '../../hooks/useVoiceChannel';
import type { RoomMember } from '../../types/domain';
import type { ScreenSourceItem } from '../../types/navigation';

function RemoteAudioElement({
  stream,
  volume,
  muted,
  outputDeviceId,
}: {
  stream: MediaStream;
  volume: number;
  muted: boolean;
  outputDeviceId?: string;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
  }, [stream]);

  useEffect(() => {
    const el = audioRef.current as (HTMLAudioElement & {
      setSinkId?: (id: string) => Promise<void>;
    }) | null;
    if (!el || typeof el.setSinkId !== 'function') return;
    const sinkId = outputDeviceId?.trim() || 'default';
    void el.setSinkId(sinkId).catch(() => {});
  }, [outputDeviceId]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    // HTMLMediaElement.volume only accepts [0, 1]
    el.volume = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 1));
    el.muted = muted || volume <= 0;
  }, [volume, muted]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

export function VoiceAudioSink({
  remoteAudioStreams,
  peerVolumes,
  isDeafened,
  currentUserId,
  outputDeviceId,
}: {
  remoteAudioStreams: Record<string, MediaStream>;
  peerVolumes: Record<string, number>;
  isDeafened: boolean;
  currentUserId: string;
  outputDeviceId?: string;
}) {
  const entries = Object.entries(remoteAudioStreams).filter(([uid]) => uid !== currentUserId);
  if (entries.length === 0) return null;

  return (
    <div aria-hidden="true" className="hidden">
      {entries.map(([peerId, stream]) => (
        <RemoteAudioElement
          key={peerId}
          stream={stream}
          volume={peerVolumes[peerId] ?? 1}
          muted={isDeafened}
          outputDeviceId={outputDeviceId}
        />
      ))}
    </div>
  );
}

function StreamVideoStage({
  stream,
  label,
}: {
  stream: MediaStream;
  label: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
  }, [stream]);

  const handleToggleFullscreen = () => {
    const container = containerRef.current;
    if (!container) return;

    if (document.fullscreenElement === container) {
      void document.exitFullscreen?.();
      setIsExpanded(false);
    } else if (typeof container.requestFullscreen === 'function') {
      void container.requestFullscreen().catch(() => {
        setIsExpanded((prev) => !prev);
      });
      setIsExpanded(true);
    } else {
      setIsExpanded((prev) => !prev);
    }
  };

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden border border-[#2E2E34] bg-[#0B0B0D] ${
        isExpanded ? 'fixed inset-4 z-50 flex flex-col' : ''
      }`}
    >
      <div className="flex items-center justify-between border-b border-[#2E2E34] bg-[#141417] px-3 py-1.5 font-mono text-[11px]">
        <span className="flex items-center gap-1.5 font-bold text-[#84CC16]">
          <Radio className="h-3.5 w-3.5 animate-pulse" />
          СТРИМ: {label}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openScreenPopoutWindow(stream, label.replace(/^@/, ''))}
            title="Открыть демонстрацию в отдельном окне"
            className="flex items-center gap-1 border border-[#FB923C]/50 bg-[#FB923C]/10 px-2 py-0.5 text-[10px] font-bold text-[#FB923C] transition-colors hover:bg-[#FB923C] hover:text-[#141417]"
          >
            <ExternalLink className="h-3 w-3" />
            [ В ОТДЕЛЬНОЕ ОКНО ]
          </button>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="flex items-center gap-1 border border-[#2E2E34] bg-[#242429] px-2 py-0.5 text-[10px] font-bold text-[#F4F4F5] transition-colors hover:border-[#84CC16] hover:text-[#84CC16]"
          >
            {isExpanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            [ НА ВЕСЬ ЭКРАН ]
          </button>
        </div>
      </div>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full bg-black object-contain ${isExpanded ? 'min-h-0 flex-1' : 'max-h-72'}`}
      />
    </div>
  );
}

export interface IncomingVoiceInviteBannerProps {
  invite: VoiceInvitePayload;
  streamerMode?: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

export function IncomingVoiceInviteBanner({
  invite,
  streamerMode = false,
  onAccept,
  onDecline,
}: IncomingVoiceInviteBannerProps) {
  const callerHandle = streamerMode ? '***' : (invite.fromDisplayName || `@${invite.fromHandle}`);

  return (
    <div
      role="alert"
      className="fixed bottom-5 right-5 z-50 w-80 border-2 border-[#84CC16] bg-[#18181B] p-3.5 shadow-2xl animate-modal-enter"
    >
      <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] font-bold tracking-wider text-[#84CC16]">
        <span className="flex items-center gap-1.5">
          <PhoneCall className="h-3.5 w-3.5 animate-pulse" />
          [ ВЫЗОВ В ВОЙС ]
        </span>
        <button
          type="button"
          onClick={onDecline}
          aria-label="Закрыть вызов"
          className="text-[#71717A] hover:text-[#F4F4F5]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <p className="mb-3 font-mono text-xs text-[#F4F4F5]">
        <strong className="text-[#84CC16]">{callerHandle}</strong> приглашает вас в голосовой канал
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onAccept}
          className="flex flex-1 items-center justify-center gap-1.5 border border-[#84CC16] bg-[#84CC16] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#141417] transition-colors hover:bg-[#a3e635]"
        >
          <PhoneCall className="h-3.5 w-3.5" />
          [ ПОДКЛЮЧИТЬСЯ ]
        </button>
        <button
          type="button"
          onClick={onDecline}
          className="flex items-center justify-center gap-1 border border-[#2E2E34] bg-[#242429] px-2.5 py-1.5 font-mono text-[11px] text-[#A1A1AA] transition-colors hover:border-red-500/60 hover:text-red-400"
        >
          [ ОТКЛОНИТЬ ]
        </button>
      </div>
    </div>
  );
}

export interface VoiceChannelPanelProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  roomTitle: string;
  currentUserId: string;
  roomMembers: RoomMember[];
  streamerMode?: boolean;
  voice: UseVoiceChannelResult;
  previewParticipants?: VoiceParticipant[];
  onSendVoiceInvitePing?: (member: RoomMember) => Promise<void> | void;
}

const RESOLUTION_KEYS = Object.keys(SCREEN_RESOLUTIONS) as ScreenResolutionKey[];

export function VoiceChannelPanel({
  isOpen,
  onClose,
  roomId,
  roomTitle,
  currentUserId,
  roomMembers,
  streamerMode = false,
  voice,
  previewParticipants = [],
  onSendVoiceInvitePing,
}: VoiceChannelPanelProps) {
  const [isScreenSetupOpen, setIsScreenSetupOpen] = useState(false);
  const [selectedResolution, setSelectedResolution] = useState<ScreenResolutionKey>('720p');
  const [selectedFps, setSelectedFps] = useState<ScreenFpsOption>(30);
  const [screenSources, setScreenSources] = useState<ScreenSourceItem[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [loadingSources, setLoadingSources] = useState(false);
  const [showVoiceLogs, setShowVoiceLogs] = useState(false);
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [invitedUserIds, setInvitedUserIds] = useState<Record<string, boolean>>({});
  const [shareAudio, setShareAudio] = useState(true);

  const isConnectedToThisRoom = voice.isConnected && voice.activeVoiceRoomId === roomId;
  const displayedParticipants = isConnectedToThisRoom ? voice.participants : previewParticipants;

  const participantIds = useMemo(
    () => new Set(voice.participants.map((p) => p.userId)),
    [voice.participants],
  );

  const invitableMembers = useMemo(
    () =>
      roomMembers.filter(
        (m) => m.user_id !== currentUserId && !participantIds.has(m.user_id),
      ),
    [currentUserId, participantIds, roomMembers],
  );

  const activeScreenStreams = useMemo(() => {
    const items: Array<{ key: string; label: string; stream: MediaStream }> = [];
    if (voice.localScreenStream) {
      items.push({
        key: `local-${currentUserId}`,
        label: 'ВАШ ЭКРАН',
        stream: voice.localScreenStream,
      });
    }
    for (const [peerId, stream] of Object.entries(voice.remoteScreenStreams)) {
      const peer = voice.participants.find((p) => p.userId === peerId);
      const label = streamerMode
        ? '@***'
        : peer?.handle
          ? `@${peer.handle}`
          : `@${peerId.slice(0, 6)}`;
      items.push({ key: `remote-${peerId}`, label, stream });
    }
    return items;
  }, [
    currentUserId,
    streamerMode,
    voice.localScreenStream,
    voice.participants,
    voice.remoteScreenStreams,
  ]);

  const handleOpenScreenSetup = async () => {
    if (voice.isScreenSharing) {
      voice.stopScreenShare();
      setIsScreenSetupOpen(false);
      return;
    }

    const nextOpen = !isScreenSetupOpen;
    setIsScreenSetupOpen(nextOpen);
    if (!nextOpen) return;

    if (typeof window !== 'undefined' && window.squadElectron?.getScreenSources) {
      setLoadingSources(true);
      try {
        const sources = await window.squadElectron.getScreenSources();
        setScreenSources(sources);
        setSelectedSourceId(sources[0]?.id ?? null);
      } catch {
        setScreenSources([]);
        setSelectedSourceId(null);
      } finally {
        setLoadingSources(false);
      }
    } else {
      setScreenSources([]);
      setSelectedSourceId(null);
    }
  };

  const handleStartStream = async () => {
    await voice.startScreenShare(selectedSourceId, selectedResolution, selectedFps, shareAudio);
    setIsScreenSetupOpen(false);
  };

  const handleInviteMember = async (member: RoomMember) => {
    const targetHandle = member.profile?.handle ?? 'оператор';
    await voice.inviteMemberToVoice(member.user_id, targetHandle, 'group', roomTitle);
    await onSendVoiceInvitePing?.(member);
    setInvitedUserIds((prev) => ({ ...prev, [member.user_id]: true }));
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-label="Панель голосового чата"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden border border-[#2E2E34] bg-[#18181B] shadow-2xl animate-modal-enter">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2E2E34] bg-[#141417] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                isConnectedToThisRoom || voice.participants.length > 0
                  ? 'animate-pulse bg-[#84CC16]'
                  : 'bg-[#71717A]'
              }`}
            />
            <span className="font-mono text-sm font-bold tracking-wider text-[#F4F4F5]">
              [ ВОЙС ЧАТ ]
            </span>
            <span className="border border-[#2E2E34] bg-[#242429] px-2 py-0.5 font-mono text-xs text-[#84CC16]">
              {roomTitle}
            </span>
            <span className="font-mono text-xs text-[#A1A1AA]">
              ({voice.participants.length})
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Свернуть панель войс чата"
            className="flex items-center gap-1 border border-[#2E2E34] bg-[#242429] px-2.5 py-1 font-mono text-[11px] text-[#A1A1AA] transition-colors hover:border-[#84CC16] hover:text-[#F4F4F5]"
          >
            <X className="h-3.5 w-3.5" />
            [ СВЕРНУТЬ ]
          </button>
        </div>

        {/* Error / Call Status / Outgoing Rings */}
        {voice.voiceError && (
          <div className="border-b border-red-500/40 bg-red-500/10 px-4 py-2 font-mono text-xs text-red-400">
            {voice.voiceError}
          </div>
        )}
        {voice.callStatusNotice && (
          <div className="flex items-center justify-between border-b border-[#FB923C]/40 bg-[#FB923C]/10 px-4 py-2 font-mono text-xs text-[#FB923C]">
            <span>{voice.callStatusNotice}</span>
            <button
              type="button"
              onClick={voice.clearCallStatusNotice}
              className="text-[#FB923C] hover:text-[#F4F4F5]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {voice.outgoingRings.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#84CC16]/40 bg-[#84CC16]/10 px-4 py-2 font-mono text-xs text-[#84CC16]">
            <span className="flex items-center gap-2">
              <PhoneCall className="h-3.5 w-3.5 animate-pulse" />
              Вызов:{' '}
              {voice.outgoingRings
                .map((r) => (streamerMode ? '@***' : `@${r.handle}`))
                .join(', ')}{' '}
              (ожидание ответа до 30 сек...)
            </span>
            <button
              type="button"
              onClick={() => void voice.cancelOutgoingCall()}
              className="border border-red-500/60 bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-400 hover:bg-red-500 hover:text-[#141417]"
            >
              [ СБРОСИТЬ ВЫЗОВ ]
            </button>
          </div>
        )}

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#2E2E34] bg-[#1E1E22] px-4 py-3">
          {isConnectedToThisRoom ? (
            <button
              type="button"
              onClick={() => void voice.leaveVoice()}
              className="flex items-center gap-1.5 border border-red-500/60 bg-red-500/15 px-3 py-1.5 font-mono text-xs font-bold text-red-400 transition-colors hover:bg-red-500 hover:text-[#141417]"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              [ ОТКЛЮЧИТЬСЯ ]
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void voice.joinVoice(roomId)}
              className="flex items-center gap-1.5 border border-[#84CC16] bg-[#84CC16] px-3 py-1.5 font-mono text-xs font-bold text-[#141417] transition-colors hover:bg-[#a3e635]"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              [ ПОДКЛЮЧИТЬСЯ ]
            </button>
          )}

          <button
            type="button"
            disabled={!isConnectedToThisRoom}
            onClick={voice.toggleMute}
            className={`flex items-center gap-1.5 border px-3 py-1.5 font-mono text-xs font-bold transition-colors disabled:opacity-40 ${
              voice.isMuted
                ? 'border-red-500/60 bg-red-500/15 text-red-400'
                : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16]'
            }`}
          >
            {voice.isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            {voice.isMuted ? '[ МИКРОФОН ВЫКЛ ]' : '[ МИКРОФОН ]'}
          </button>

          <button
            type="button"
            disabled={!isConnectedToThisRoom}
            onClick={voice.toggleDeafen}
            className={`flex items-center gap-1.5 border px-3 py-1.5 font-mono text-xs font-bold transition-colors disabled:opacity-40 ${
              voice.isDeafened
                ? 'border-red-500/60 bg-red-500/15 text-red-400'
                : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16]'
            }`}
          >
            {voice.isDeafened ? (
              <HeadphoneOff className="h-3.5 w-3.5" />
            ) : (
              <Headphones className="h-3.5 w-3.5" />
            )}
            {voice.isDeafened ? '[ ЗВУК ВЫКЛ ]' : '[ ЗВУК ]'}
          </button>

          <button
            type="button"
            disabled={!isConnectedToThisRoom}
            onClick={() => void handleOpenScreenSetup()}
            className={`flex items-center gap-1.5 border px-3 py-1.5 font-mono text-xs font-bold transition-colors disabled:opacity-40 ${
              voice.isScreenSharing
                ? 'border-[#84CC16] bg-[#84CC16]/20 text-[#84CC16]'
                : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16]'
            }`}
          >
            {voice.isScreenSharing ? (
              <>
                <MonitorOff className="h-3.5 w-3.5" />
                [ СТОП СТРИМ ]
              </>
            ) : (
              <>
                <Monitor className="h-3.5 w-3.5" />
                [ ДЕМОНСТРАЦИЯ ЭКРАНА ]
              </>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {/* Screen Share Setup */}
          {isScreenSetupOpen && !voice.isScreenSharing && (
            <div className="border border-[#84CC16]/60 bg-[#141417] p-3.5">
              <div className="mb-3 flex items-center justify-between border-b border-[#2E2E34] pb-2 font-mono text-xs font-bold text-[#84CC16]">
                <span>[ НАСТРОЙКА ДЕМОНСТРАЦИИ ЭКРАНА ]</span>
                <button
                  type="button"
                  onClick={() => setIsScreenSetupOpen(false)}
                  className="text-[#71717A] hover:text-[#F4F4F5]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 font-mono text-[11px] font-bold text-[#A1A1AA]">
                    РАЗРЕШЕНИЕ
                  </div>
                  <div className="flex gap-1.5">
                    {RESOLUTION_KEYS.map((res) => (
                      <button
                        key={res}
                        type="button"
                        onClick={() => setSelectedResolution(res)}
                        className={`flex-1 border px-2.5 py-1.5 font-mono text-xs font-bold transition-colors ${
                          selectedResolution === res
                            ? 'border-[#84CC16] bg-[#84CC16] text-[#141417]'
                            : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16]'
                        }`}
                      >
                        {res}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 font-mono text-[11px] font-bold text-[#A1A1AA]">
                    FPS
                  </div>
                  <div className="flex gap-1.5">
                    {SCREEN_FPS_OPTIONS.map((fps) => (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => setSelectedFps(fps)}
                        className={`flex-1 border px-2.5 py-1.5 font-mono text-xs font-bold transition-colors ${
                          selectedFps === fps
                            ? 'border-[#84CC16] bg-[#84CC16] text-[#141417]'
                            : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16]'
                        }`}
                      >
                        {fps} FPS
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-3">
                <div className="mb-1.5 font-mono text-[11px] font-bold text-[#A1A1AA]">
                  ИСТОЧНИК (ЭКРАН / ОКНО ИГРЫ)
                </div>
                {loadingSources ? (
                  <p className="py-3 font-mono text-xs text-[#71717A]">
                    Поиск экранов и окон...
                  </p>
                ) : screenSources.length > 0 ? (
                  <div className="grid max-h-52 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
                    {screenSources.map((src) => {
                      const active = selectedSourceId === src.id;
                      return (
                        <button
                          key={src.id}
                          type="button"
                          onClick={() => setSelectedSourceId(src.id)}
                          className={`flex flex-col border p-1.5 text-left transition-colors ${
                            active
                              ? 'border-[#84CC16] bg-[#84CC16]/15'
                              : 'border-[#2E2E34] bg-[#242429] hover:border-[#84CC16]/60'
                          }`}
                        >
                          {src.thumbnailDataUrl && (
                            <img
                              src={src.thumbnailDataUrl}
                              alt={src.name}
                              className="mb-1.5 h-20 w-full border border-[#2E2E34] bg-black object-cover"
                            />
                          )}
                          <span className="truncate font-mono text-[11px] font-bold text-[#F4F4F5]">
                            {src.name}
                          </span>
                          <span className="font-mono text-[10px] text-[#71717A]">
                            {src.kind === 'screen' ? 'ЭКРАН' : 'ОКНО'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="border border-[#2E2E34] bg-[#242429] px-3 py-2 font-mono text-xs text-[#A1A1AA]">
                    Системный выбор окна откроется через браузер (getDisplayMedia).
                  </div>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#2E2E34] pt-2.5">
                <label className="flex cursor-pointer items-center gap-2 font-mono text-xs text-[#F4F4F5]">
                  <input
                    type="checkbox"
                    checked={shareAudio}
                    onChange={(e) => setShareAudio(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#84CC16]"
                  />
                  <span>Транслировать звук экрана/приложения</span>
                </label>
                <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsScreenSetupOpen(false)}
                  className="border border-[#2E2E34] bg-[#242429] px-3 py-1.5 font-mono text-xs text-[#A1A1AA] hover:text-[#F4F4F5]"
                >
                  [ ОТМЕНА ]
                </button>
                <button
                  type="button"
                  onClick={() => void handleStartStream()}
                  className="border border-[#84CC16] bg-[#84CC16] px-3 py-1.5 font-mono text-xs font-bold text-[#141417] hover:bg-[#a3e635]"
                >
                  [ НАЧАТЬ СТРИМ ]
                </button>
                </div>
              </div>
            </div>
          )}

          {/* Active Screen Share Stage */}
          {activeScreenStreams.length > 0 && (
            <div className="space-y-3">
              {activeScreenStreams.map((item) => (
                <StreamVideoStage key={item.key} stream={item.stream} label={item.label} />
              ))}
            </div>
          )}

          {/* Participants Grid */}
          <div>
            <div className="mb-2 font-mono text-[11px] font-bold tracking-wider text-[#A1A1AA]">
              [ В КАНАЛЕ ({displayedParticipants.length}) ]
            </div>
            {displayedParticipants.length === 0 ? (
              <div className="border border-dashed border-[#2E2E34] bg-[#141417] px-4 py-6 text-center font-mono text-xs text-[#71717A]">
                Пока никого нет. Нажмите [ ПОДКЛЮЧИТЬСЯ ], чтобы войти в войс-чат.
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {displayedParticipants.map((p) => {
                  const isSelf = p.userId === currentUserId;
                  const handleLabel = streamerMode ? '***' : (p.displayName || `@${p.handle}`);
                  const volPercent = Math.round((voice.peerVolumes[p.userId] ?? 1) * 100);
                  return (
                    <div
                      key={p.userId}
                      className={`flex flex-col gap-2 border p-3 transition-all ${
                        p.isSpeaking
                          ? 'border-[#84CC16] bg-[#1E2418] shadow-[0_0_12px_rgba(132,204,22,0.45)]'
                          : 'border-[#2E2E34] bg-[#1E1E22]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#2E2E34] bg-[#141417] font-mono text-xs font-bold text-[#84CC16]">
                            {p.avatarUrl ? (
                              <img
                                src={p.avatarUrl}
                                alt={handleLabel}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              handleLabel.replace(/^@/, '').slice(0, 2).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-mono text-xs font-bold text-[#F4F4F5]">
                              {handleLabel}
                              {isSelf ? ' (ВЫ)' : ''}
                            </div>
                            <div className="font-mono text-[10px] text-[#71717A]">
                              {p.isSpeaking ? 'ГОВОРИТ...' : 'В КАНАЛЕ'}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {p.isMuted && (
                            <span
                              title="Микрофон выключен"
                              className="border border-red-500/50 bg-red-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-400"
                            >
                              МИК ВЫКЛ
                            </span>
                          )}
                          {p.isDeafened && (
                            <span
                              title="Звук выключен"
                              className="border border-red-500/50 bg-red-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-400"
                            >
                              ЗВУК ВЫКЛ
                            </span>
                          )}
                          {p.isScreenSharing && (
                            <span className="border border-[#84CC16]/60 bg-[#84CC16]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#84CC16]">
                              СТРИМ
                            </span>
                          )}
                        </div>
                      </div>

                      {!isSelf && (
                        <div className="flex items-center gap-2 border-t border-[#2E2E34] pt-2">
                          <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#A1A1AA]" />
                          <input
                            type="range"
                            min={0}
                            max={200}
                            value={volPercent}
                            aria-label={`Громкость ${handleLabel}`}
                            onChange={(e) =>
                              voice.setPeerVolume(p.userId, Number(e.target.value) / 100)
                            }
                            className="h-1.5 flex-1 cursor-pointer accent-[#84CC16]"
                          />
                          <span className="w-10 text-right font-mono text-[10px] text-[#A1A1AA]">
                            {volPercent}%
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Invite Channel Members */}
          <div className="border-t border-[#2E2E34] pt-3">
            <div className="mb-2 flex items-center gap-1.5 font-mono text-[11px] font-bold tracking-wider text-[#A1A1AA]">
              <UserPlus className="h-3.5 w-3.5 text-[#84CC16]" />
              [ ПОЗВАТЬ В ВОЙС ]
            </div>
            {invitableMembers.length === 0 ? (
              <p className="font-mono text-xs text-[#71717A]">
                Все участники комнаты уже в голосовом канале.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {invitableMembers.map((member) => {
                  const prof = member.profile;
                  const handleLabel = streamerMode
                    ? '***'
                    : prof?.display_name
                      ? prof.display_name
                      : prof?.handle
                        ? `@${prof.handle}`
                        : `@${member.user_id.slice(0, 6)}`;
                  const invited = Boolean(invitedUserIds[member.user_id]);
                  return (
                    <div
                      key={member.user_id}
                      className="flex items-center justify-between gap-2 border border-[#2E2E34] bg-[#141417] px-3 py-2"
                    >
                      <span className="truncate font-mono text-xs text-[#F4F4F5]">
                        {handleLabel}
                      </span>
                      <button
                        type="button"
                        disabled={!isConnectedToThisRoom}
                        onClick={() => void handleInviteMember(member)}
                        className="shrink-0 border border-[#84CC16]/60 bg-[#242429] px-2.5 py-1 font-mono text-[10px] font-bold text-[#84CC16] transition-colors hover:bg-[#84CC16] hover:text-[#141417] disabled:opacity-40"
                      >
                        {invited ? '[ ПРИГЛАШЁН ]' : '[ ПОЗВАТЬ ]'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Diagnostic Voice Log */}
          <div className="border-t border-[#2E2E34] pt-2">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowVoiceLogs((prev) => !prev)}
                className="font-mono text-[10px] font-bold text-[#71717A] hover:text-[#F4F4F5]"
              >
                {showVoiceLogs ? '▼' : '▶'} [ ЛОГ ВОЙСА ({voice.voiceLogs?.length ?? 0}) ]
              </button>
              {showVoiceLogs && (voice.voiceLogs?.length ?? 0) > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const text = (voice.voiceLogs ?? []).join('\n');
                      void navigator.clipboard?.writeText(text).catch(() => {});
                      setCopiedLogs(true);
                      setTimeout(() => setCopiedLogs(false), 1500);
                    }}
                    className="border border-[#2E2E34] bg-[#242429] px-2 py-0.5 font-mono text-[10px] text-[#84CC16] hover:border-[#84CC16]"
                  >
                    {copiedLogs ? '[ СКОПИРОВАНО ]' : '[ КОПИРОВАТЬ ЛОГ ]'}
                  </button>
                  <button
                    type="button"
                    onClick={() => voice.clearVoiceLogs?.()}
                    className="border border-[#2E2E34] bg-[#242429] px-2 py-0.5 font-mono text-[10px] text-[#A1A1AA] hover:text-[#F4F4F5]"
                  >
                    [ ОЧИСТИТЬ ]
                  </button>
                </div>
              )}
            </div>
            {showVoiceLogs && (
              <div className="mt-2 max-h-40 overflow-y-auto border border-[#2E2E34] bg-[#141417] p-2 font-mono text-[10px] leading-relaxed text-[#A1A1AA]">
                {(voice.voiceLogs?.length ?? 0) === 0 ? (
                  <div className="text-[#71717A]">Событий пока нет</div>
                ) : (
                  voice.voiceLogs!.map((line, i) => (
                    <div key={i} className="break-all">
                      {line}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <VoiceAudioSink
          remoteAudioStreams={voice.remoteAudioStreams}
          peerVolumes={voice.peerVolumes}
          isDeafened={voice.isDeafened}
          currentUserId={currentUserId}
        />
      </div>
    </div>
  );
}
