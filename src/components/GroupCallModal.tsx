import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Hand,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Paperclip,
  Phone,
  PhoneOff,
  Send,
  Shield,
  ShieldAlert,
  Smile,
  Sparkles,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  buildGroupMeetingShareUrl,
  fetchMeetingMaxMinutes,
  inspectSuspiciousLinks,
  uploadCallSharedFile,
} from '../lib/cloudStore';
import {
  GROUP_EMOJIS,
  STICKER_BADGES,
  encodeStickerReply,
  parseStickerReply,
} from '../lib/groupPrimeHelpers';
import { supabase } from '../lib/supabase';
import {
  CHAPTER_ATTACHMENT_ACCEPT,
  MAX_GROUP_ATTACHMENT_BYTES,
  attachmentBadgeLabel,
  formatBytes,
  getAttachmentKind,
  isSupportedChapterAttachment,
  type GroupMeetingMode,
  type GroupMeetingRow,
  type GroupWithRole,
} from '../types/journal';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

type CallPresenceMeta = {
  userId: string;
  displayName: string;
  mode: GroupMeetingMode;
  muted: boolean;
  cameraOff: boolean;
  presenting?: boolean;
  handRaised?: boolean;
  handRaisedAt?: number | null;
};

type HostControlAction =
  | 'mute-mic'
  | 'allow-mic'
  | 'disable-camera'
  | 'allow-camera'
  | 'lower-hand';

type HostControlPayload = {
  id: string;
  from: string;
  targetUserId: string | 'all';
  action: HostControlAction;
};

type SignalPayload =
  | {
      type: 'join';
      from: string;
      displayName: string;
      muted: boolean;
      cameraOff: boolean;
      presenting?: boolean;
      handRaised?: boolean;
      handRaisedAt?: number | null;
    }
  | { type: 'offer'; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: 'ice-candidate'; from: string; to: string; candidate: RTCIceCandidateInit }
  | {
      type: 'state';
      from: string;
      muted: boolean;
      cameraOff: boolean;
      presenting?: boolean;
      handRaised?: boolean;
      handRaisedAt?: number | null;
    }
  | { type: 'leave'; from: string }
  | { type: 'meeting-ended'; from: string; reason?: string };

type CallChatMessage =
  | {
      id: string;
      from: string;
      displayName: string;
      kind: 'text';
      text: string;
      createdAt: string;
    }
  | {
      id: string;
      from: string;
      displayName: string;
      kind: 'file';
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      storagePath: string;
      signedUrl: string;
      createdAt: string;
    };

function formatCallDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'M';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatChatTime(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function insertEmojiAtCursor(
  el: HTMLInputElement | null,
  currentValue: string,
  emoji: string,
  applyValue: (next: string) => void
): void {
  if (!el) {
    applyValue(`${currentValue}${emoji}`);
    return;
  }
  const start = el.selectionStart ?? currentValue.length;
  const end = el.selectionEnd ?? start;
  const next = `${currentValue.slice(0, start)}${emoji}${currentValue.slice(end)}`;
  applyValue(next);
  const nextCaret = start + emoji.length;
  window.requestAnimationFrame(() => {
    el.focus();
    try {
      el.setSelectionRange(nextCaret, nextCaret);
    } catch {
      // Ignore selection restrictions.
    }
  });
}

function StreamMediaTile({
  stream,
  displayName,
  avatarUrl,
  isLocal,
  muted,
  cameraOff,
  speaking,
  voiceOnly,
  presenting,
  handRaised,
  isPresentationStage = false,
  canHostModerate = false,
  onHostAction,
}: {
  stream: MediaStream | null;
  displayName: string;
  avatarUrl?: string;
  isLocal: boolean;
  muted: boolean;
  cameraOff: boolean;
  speaking: boolean;
  voiceOnly: boolean;
  presenting?: boolean;
  handRaised?: boolean;
  isPresentationStage?: boolean;
  canHostModerate?: boolean;
  onHostAction?: (action: HostControlAction) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const hasVideoTrack = Boolean(stream && stream.getVideoTracks().some((t) => t.enabled));
  const hasLiveVideo = presenting ? hasVideoTrack : !voiceOnly && !cameraOff && hasVideoTrack;

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = hasLiveVideo ? stream : null;
    }
  }, [stream, hasLiveVideo]);

  useEffect(() => {
    if (!isLocal && audioRef.current) {
      audioRef.current.srcObject = stream;
    }
  }, [stream, isLocal]);

  return (
    <div
      className={`webrtc-tile ${isPresentationStage ? 'webrtc-stage-tile' : ''} ${
        speaking && !muted ? 'is-speaking' : ''
      } ${handRaised && !isPresentationStage ? 'is-hand-raised' : ''}`}
    >
      {hasLiveVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal}
          className={`webrtc-tile-video ${isPresentationStage ? 'contain' : ''} ${
            isLocal && !presenting ? 'mirror' : ''
          }`}
        />
      ) : (
        <div className="webrtc-tile-avatar-stage">
          <div className="webrtc-tile-avatar-ring">
            {avatarUrl ? (
              <img src={avatarUrl} alt={displayName} loading="lazy" />
            ) : (
              <span>{getInitials(displayName)}</span>
            )}
          </div>
          {speaking && !muted && <span className="webrtc-speaking-pill">Speaking</span>}
        </div>
      )}

      {handRaised && !isPresentationStage && (
        <div className="webrtc-hand-raised-pill" aria-label={`${displayName} raised hand`}>
          <Hand size={11} /> Hand Raised
        </div>
      )}

      {!isLocal && !isPresentationStage && <audio ref={audioRef} autoPlay playsInline />}

      <div className="webrtc-tile-footer">
        <div className="webrtc-tile-footer-row">
          <strong>
            {displayName}
            {isLocal ? ' (You)' : ''}
            {isPresentationStage ? ' — Presenting Screen' : ''}
          </strong>
          <div className="webrtc-tile-badges">
            {presenting && !isPresentationStage && (
              <span className="webrtc-badge presenting" title="Presenting screen">
                <Monitor size={11} /> Presenting
              </span>
            )}
            {muted && (
              <span className="webrtc-badge muted" title="Microphone muted">
                <MicOff size={11} />
              </span>
            )}
            {!voiceOnly && cameraOff && !presenting && (
              <span className="webrtc-badge" title="Camera off">
                <VideoOff size={11} />
              </span>
            )}
          </div>
        </div>

        {canHostModerate && !isLocal && !isPresentationStage && onHostAction && (
          <div className="webrtc-tile-host-actions">
            <button
              type="button"
              className="webrtc-host-mini-btn"
              onClick={() => onHostAction(muted ? 'allow-mic' : 'mute-mic')}
              title={muted ? 'Ask participant to unmute mic' : 'Mute participant mic'}
            >
              {muted ? <Mic size={11} /> : <MicOff size={11} />}
              {muted ? 'Request Unmute' : 'Mute Mic'}
            </button>
            {!voiceOnly && (
              <button
                type="button"
                className="webrtc-host-mini-btn"
                onClick={() => onHostAction(cameraOff ? 'allow-camera' : 'disable-camera')}
                title={cameraOff ? 'Allow participant camera' : 'Turn off participant camera'}
              >
                {cameraOff ? <Video size={11} /> : <VideoOff size={11} />}
                {cameraOff ? 'Allow Camera' : 'Camera Off'}
              </button>
            )}
            {handRaised && (
              <button
                type="button"
                className="webrtc-host-mini-btn is-hand"
                onClick={() => onHostAction('lower-hand')}
                title="Lower participant's raised hand"
              >
                <Hand size={11} /> Lower Hand
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function GroupCallModal({
  meeting,
  group,
  currentUserId,
  currentUserDisplayName,
  currentUserAvatarUrl,
  isGroupOwner = false,
  maxCallMinutes = 60,
  canUploadVideos = true,
  maxFileSizeBytes = MAX_GROUP_ATTACHMENT_BYTES,
  resolveParticipant,
  onEndMeeting,
  onLeave,
  onOpenMeetingLink,
}: {
  meeting: GroupMeetingRow;
  group: GroupWithRole;
  currentUserId: string;
  currentUserDisplayName: string;
  currentUserAvatarUrl?: string;
  isGroupOwner?: boolean;
  maxCallMinutes?: number;
  canUploadVideos?: boolean;
  maxFileSizeBytes?: number;
  resolveParticipant: (userId: string) => { label: string; avatarSrc: string };
  onEndMeeting: (meetingId: string, reason?: string) => Promise<void>;
  onLeave: (reason?: string) => void;
  onOpenMeetingLink?: (groupId: string, meetingId: string) => void;
}) {
  const voiceOnly = meeting.mode === 'voice';
  const canModerateCall = Boolean(
    isGroupOwner ||
      meeting.started_by === currentUserId ||
      (!meeting.started_by && meeting.host_id === currentUserId)
  );

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [mediaNotice, setMediaNotice] = useState('');
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(voiceOnly);
  const [hasAudioTrack, setHasAudioTrack] = useState(false);
  const [hasVideoTrack, setHasVideoTrack] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [handRaisedAt, setHandRaisedAt] = useState<number | null>(null);
  const [hostMuteLocked, setHostMuteLocked] = useState(false);
  const [hostCameraLocked, setHostCameraLocked] = useState(false);
  const [unmutePromptOpen, setUnmutePromptOpen] = useState(false);
  const [cameraPromptOpen, setCameraPromptOpen] = useState(false);
  const [peers, setPeers] = useState<Record<string, CallPresenceMeta>>({});
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [speakingIds, setSpeakingIds] = useState<Record<string, boolean>>({});
  const [ending, setEnding] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [effectiveMaxMinutes, setEffectiveMaxMinutes] = useState<number>(maxCallMinutes);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const fallbackStartMsRef = useRef<number>(Date.now());
  const expiredHandledRef = useRef<boolean>(false);

  // Live chat, emoji/sticker & file sharing drawer state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<CallChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatPickerTab, setChatPickerTab] = useState<'' | 'emoji' | 'sticker'>('');
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [uploadingChatFile, setUploadingChatFile] = useState(false);
  const [chatError, setChatError] = useState('');

  const localStreamRef = useRef<MediaStream | null>(null);
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const mutedRef = useRef(muted);
  const cameraOffRef = useRef(cameraOff);
  const presentingRef = useRef(presenting);
  const handRaisedRef = useRef(handRaised);
  const handRaisedAtRef = useRef(handRaisedAt);
  const hasAudioTrackRef = useRef(hasAudioTrack);
  const hasVideoTrackRef = useRef(hasVideoTrack);
  const chatOpenRef = useRef(chatOpen);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const chatFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    cameraOffRef.current = cameraOff;
  }, [cameraOff]);

  useEffect(() => {
    presentingRef.current = presenting;
  }, [presenting]);

  useEffect(() => {
    handRaisedRef.current = handRaised;
  }, [handRaised]);

  useEffect(() => {
    handRaisedAtRef.current = handRaisedAt;
  }, [handRaisedAt]);

  useEffect(() => {
    hasAudioTrackRef.current = hasAudioTrack;
  }, [hasAudioTrack]);

  useEffect(() => {
    hasVideoTrackRef.current = hasVideoTrack;
  }, [hasVideoTrack]);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) {
      setUnreadChatCount(0);
      window.requestAnimationFrame(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      });
    }
  }, [chatOpen]);

  useEffect(() => {
    if (chatOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages.length, chatOpen]);

  const cleanupPeer = (peerId: string) => {
    const pc = pcsRef.current.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      pcsRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    setRemoteStreams((prev) => {
      if (!prev[peerId]) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  };

  const sendSignal = (payload: SignalPayload) => {
    const ch = channelRef.current;
    if (!ch) return;
    void ch.send({ type: 'broadcast', event: 'signal', payload });
  };

  const sendChatBroadcast = (msg: CallChatMessage) => {
    const ch = channelRef.current;
    if (!ch) return;
    void ch.send({ type: 'broadcast', event: 'chat', payload: msg });
  };

  const sendHostControl = (targetUserId: string | 'all', action: HostControlAction) => {
    const ch = channelRef.current;
    if (!ch || !canModerateCall) return;
    const payload: HostControlPayload = {
      id: crypto.randomUUID(),
      from: currentUserId,
      targetUserId,
      action,
    };
    void ch.send({ type: 'broadcast', event: 'host-control', payload });

    // Optimistically reflect target state in host's local UI until peer presence syncs back.
    setPeers((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const uid of Object.keys(next)) {
        if (targetUserId !== 'all' && uid !== targetUserId) continue;
        if (action === 'mute-mic') {
          next[uid] = { ...next[uid], muted: true };
          changed = true;
        } else if (action === 'disable-camera') {
          next[uid] = { ...next[uid], cameraOff: true };
          changed = true;
        } else if (action === 'lower-hand') {
          next[uid] = { ...next[uid], handRaised: false, handRaisedAt: null };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  };

  const syncTrackAndPresence = (
    nextMuted: boolean,
    nextCameraOff: boolean,
    nextPresenting = presentingRef.current,
    nextHandRaised = handRaisedRef.current,
    nextHandRaisedAt = handRaisedAtRef.current
  ) => {
    const meta: CallPresenceMeta = {
      userId: currentUserId,
      displayName: currentUserDisplayName,
      mode: meeting.mode,
      muted: nextMuted,
      cameraOff: nextCameraOff,
      presenting: nextPresenting,
      handRaised: nextHandRaised,
      handRaisedAt: nextHandRaisedAt,
    };
    if (channelRef.current) {
      void channelRef.current.track(meta).catch(() => {});
    }
    sendSignal({
      type: 'state',
      from: currentUserId,
      muted: nextMuted,
      cameraOff: nextCameraOff,
      presenting: nextPresenting,
      handRaised: nextHandRaised,
      handRaisedAt: nextHandRaisedAt,
    });
  };

  const renegotiatePeer = async (peerId: string, pc: RTCPeerConnection) => {
    if (pc.signalingState !== 'stable') return;
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (pc.localDescription) {
        sendSignal({
          type: 'offer',
          from: currentUserId,
          to: peerId,
          sdp: pc.localDescription.toJSON(),
        });
      }
    } catch {
      // Ignore transient renegotiation errors.
    }
  };

  const replaceOrAddOutgoingVideoTrack = async (
    nextVideoTrack: MediaStreamTrack | null,
    ownerStream: MediaStream | null
  ) => {
    for (const [peerId, pc] of pcsRef.current.entries()) {
      const transceiver = pc
        .getTransceivers()
        .find((t) => t.receiver.track?.kind === 'video' || t.sender.track?.kind === 'video');
      let needsRenegotiation = false;

      if (transceiver) {
        if (nextVideoTrack) {
          if (transceiver.direction !== 'sendrecv' && transceiver.direction !== 'sendonly') {
            transceiver.direction = 'sendrecv';
            needsRenegotiation = true;
          }
          await transceiver.sender.replaceTrack(nextVideoTrack).catch(() => {});
        } else {
          await transceiver.sender.replaceTrack(null).catch(() => {});
          if (voiceOnly && transceiver.direction === 'sendrecv') {
            transceiver.direction = 'recvonly';
            needsRenegotiation = true;
          }
        }
      } else if (nextVideoTrack) {
        pc.addTrack(nextVideoTrack, ownerStream ?? new MediaStream([nextVideoTrack]));
        needsRenegotiation = true;
      }

      if (needsRenegotiation) {
        await renegotiatePeer(peerId, pc);
      }
    }
  };

  const createPeerConnection = (peerId: string): RTCPeerConnection => {
    const existing = pcsRef.current.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcsRef.current.set(peerId, pc);

    const stream = localStreamRef.current;
    const activeScreenTrack =
      presentingRef.current && screenStreamRef.current
        ? screenStreamRef.current.getVideoTracks()[0] ?? null
        : null;

    if (stream) {
      const audioTrack = stream.getAudioTracks()[0] ?? null;
      const cameraTrack = stream.getVideoTracks()[0] ?? null;
      const outgoingVideo = activeScreenTrack ?? cameraTrack;

      if (audioTrack) {
        pc.addTrack(audioTrack, stream);
      } else {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }

      if (outgoingVideo) {
        pc.addTrack(outgoingVideo, stream);
      } else {
        // Keep a video transceiver ready so any peer can present their screen mid-call.
        pc.addTransceiver('video', { direction: 'recvonly' });
      }
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
      if (activeScreenTrack && screenStreamRef.current) {
        pc.addTrack(activeScreenTrack, screenStreamRef.current);
      } else {
        pc.addTransceiver('video', { direction: 'recvonly' });
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal({
          type: 'ice-candidate',
          from: currentUserId,
          to: peerId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (event) => {
      setRemoteStreams((prev) => {
        const existingStream = prev[peerId];
        const keptTracks = existingStream
          ? existingStream.getTracks().filter((t) => t.kind !== event.track.kind)
          : [];
        const merged = new MediaStream([...keptTracks, event.track]);
        return { ...prev, [peerId]: merged };
      });
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        cleanupPeer(peerId);
      }
    };

    return pc;
  };

  const initiateOfferTo = async (peerId: string) => {
    if (pcsRef.current.has(peerId)) return;
    const pc = createPeerConnection(peerId);
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (pc.localDescription) {
        sendSignal({
          type: 'offer',
          from: currentUserId,
          to: peerId,
          sdp: pc.localDescription.toJSON(),
        });
      }
    } catch {
      cleanupPeer(peerId);
    }
  };

  // Capture local audio/video gracefully and initialize Supabase Realtime signaling + host control + chat
  useEffect(() => {
    let active = true;

    const initCall = async () => {
      let capturedStream: MediaStream | null = null;
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          capturedStream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: !voiceOnly,
          });
        } catch (firstErr) {
          if (!voiceOnly) {
            try {
              capturedStream = await navigator.mediaDevices.getUserMedia({
                audio: true,
                video: false,
              });
              if (active) {
                setCameraOff(true);
                setMediaNotice('Camera unavailable or blocked — joined with microphone audio.');
              }
            } catch {
              if (active) {
                const msg =
                  firstErr instanceof Error ? firstErr.message : 'Microphone/camera access denied.';
                setMediaNotice(`Listen-only mode (${msg}). Check browser permissions to speak.`);
              }
            }
          } else if (active) {
            const msg =
              firstErr instanceof Error ? firstErr.message : 'Microphone access denied or unavailable.';
            setMediaNotice(`Listen-only mode (${msg}). Check browser permissions to speak.`);
          }
        }
      } else if (active) {
        setMediaNotice('Media devices unavailable in this browser context. Joined in listen-only mode.');
      }

      if (!active) {
        capturedStream?.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = capturedStream;
      cameraTrackRef.current = capturedStream?.getVideoTracks()[0] ?? null;
      setLocalStream(capturedStream);
      const audioExists = Boolean(capturedStream && capturedStream.getAudioTracks().length > 0);
      const videoExists = Boolean(capturedStream && capturedStream.getVideoTracks().length > 0);
      hasAudioTrackRef.current = audioExists;
      hasVideoTrackRef.current = videoExists;
      setHasAudioTrack(audioExists);
      setHasVideoTrack(videoExists);
      if (!audioExists) setMuted(true);
      if (!videoExists) setCameraOff(true);

      if (!supabase) {
        setMediaNotice('Supabase client unavailable for live signaling.');
        return;
      }

      const client = supabase;
      const channel = client.channel(`call:${meeting.room_slug}`, {
        config: {
          broadcast: { self: false },
          presence: { key: currentUserId },
        },
      });
      channelRef.current = channel;

      const syncPresence = () => {
        const state = channel.presenceState<CallPresenceMeta>();
        const nextPeers: Record<string, CallPresenceMeta> = {};
        const presentIds = new Set<string>();

        for (const [key, metas] of Object.entries(state)) {
          const latest = metas[metas.length - 1];
          const uid = latest?.userId || key;
          if (!uid || uid === currentUserId) continue;
          presentIds.add(uid);
          nextPeers[uid] = {
            userId: uid,
            displayName: latest?.displayName || resolveParticipant(uid).label,
            mode: latest?.mode || meeting.mode,
            muted: Boolean(latest?.muted),
            cameraOff: Boolean(latest?.cameraOff),
            presenting: Boolean(latest?.presenting),
            handRaised: Boolean(latest?.handRaised),
            handRaisedAt: typeof latest?.handRaisedAt === 'number' ? latest.handRaisedAt : null,
          };
          if (currentUserId < uid && !pcsRef.current.has(uid)) {
            void initiateOfferTo(uid);
          }
        }

        for (const existingPeerId of Array.from(pcsRef.current.keys())) {
          if (!presentIds.has(existingPeerId)) {
            cleanupPeer(existingPeerId);
          }
        }

        setPeers(nextPeers);
      };

      channel
        .on('presence', { event: 'sync' }, syncPresence)
        .on('presence', { event: 'join' }, ({ key, newPresences }) => {
          const latest = newPresences[newPresences.length - 1] as unknown as
            | CallPresenceMeta
            | undefined;
          const uid = latest?.userId || key;
          if (!uid || uid === currentUserId) return;
          if (currentUserId < uid && !pcsRef.current.has(uid)) {
            void initiateOfferTo(uid);
          }
        })
        .on('presence', { event: 'leave' }, ({ key }) => {
          if (key && key !== currentUserId) {
            cleanupPeer(key);
          }
        })
        .on('broadcast', { event: 'chat' }, ({ payload }) => {
          const msg = payload as CallChatMessage | undefined;
          if (!msg || !msg.id || msg.from === currentUserId) return;
          setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          if (!chatOpenRef.current) {
            setUnreadChatCount((n) => n + 1);
          }
        })
        .on('broadcast', { event: 'host-control' }, ({ payload }) => {
          const ctrl = payload as HostControlPayload | undefined;
          if (!ctrl || ctrl.from === currentUserId) return;
          if (ctrl.targetUserId !== 'all' && ctrl.targetUserId !== currentUserId) return;

          const stream = localStreamRef.current;

          if (ctrl.action === 'mute-mic') {
            if (stream) {
              stream.getAudioTracks().forEach((track) => {
                track.enabled = false;
              });
            }
            mutedRef.current = true;
            setMuted(true);
            setHostMuteLocked(true);
            setUnmutePromptOpen(false);
            setMediaNotice('Muted by group host.');
            syncTrackAndPresence(true, cameraOffRef.current, presentingRef.current);
            return;
          }

          if (ctrl.action === 'allow-mic') {
            setHostMuteLocked(false);
            if (mutedRef.current && hasAudioTrackRef.current) {
              setUnmutePromptOpen(true);
              setMediaNotice('The group host lifted the mic lock and invited you to unmute.');
            } else {
              setMediaNotice('The group host allowed microphones.');
            }
            return;
          }

          if (ctrl.action === 'disable-camera') {
            if (stream) {
              stream.getVideoTracks().forEach((track) => {
                track.enabled = false;
              });
            }
            cameraOffRef.current = true;
            setCameraOff(true);
            setHostCameraLocked(true);
            setCameraPromptOpen(false);
            setMediaNotice('Camera turned off by group host.');
            syncTrackAndPresence(mutedRef.current, true, presentingRef.current);
            return;
          }

          if (ctrl.action === 'allow-camera') {
            setHostCameraLocked(false);
            if (!voiceOnly && hasVideoTrackRef.current && cameraOffRef.current) {
              setCameraPromptOpen(true);
              setMediaNotice('The group host invited you to turn your camera on.');
            } else {
              setMediaNotice('The group host allowed cameras.');
            }
            return;
          }

          if (ctrl.action === 'lower-hand') {
            handRaisedRef.current = false;
            handRaisedAtRef.current = null;
            setHandRaised(false);
            setHandRaisedAt(null);
            setMediaNotice('Your raised hand was lowered by the group host.');
            syncTrackAndPresence(
              mutedRef.current,
              cameraOffRef.current,
              presentingRef.current,
              false,
              null
            );
          }
        })
        .on('broadcast', { event: 'signal' }, async ({ payload }) => {
          const sig = payload as SignalPayload;
          if (!sig || !('type' in sig)) return;

          if (sig.type === 'meeting-ended') {
            const exitNotice =
              sig.reason && sig.reason.toLowerCase().includes('limit')
                ? 'This meeting reached its time limit and ended.'
                : sig.reason || 'The host ended the meeting.';
            onLeave(exitNotice);
            return;
          }

          if (sig.type === 'leave') {
            cleanupPeer(sig.from);
            setPeers((prev) => {
              if (!prev[sig.from]) return prev;
              const next = { ...prev };
              delete next[sig.from];
              return next;
            });
            return;
          }

          if (sig.type === 'state') {
            setPeers((prev) =>
              prev[sig.from]
                ? {
                    ...prev,
                    [sig.from]: {
                      ...prev[sig.from],
                      muted: sig.muted,
                      cameraOff: sig.cameraOff,
                      presenting: Boolean(sig.presenting),
                      handRaised: Boolean(sig.handRaised),
                      handRaisedAt: typeof sig.handRaisedAt === 'number' ? sig.handRaisedAt : null,
                    },
                  }
                : prev
            );
            return;
          }

          if (sig.type === 'join') {
            if (sig.from === currentUserId) return;
            setPeers((prev) => ({
              ...prev,
              [sig.from]: {
                userId: sig.from,
                displayName: sig.displayName || resolveParticipant(sig.from).label,
                mode: meeting.mode,
                muted: sig.muted,
                cameraOff: sig.cameraOff,
                presenting: Boolean(sig.presenting),
                handRaised: Boolean(sig.handRaised),
                handRaisedAt: typeof sig.handRaisedAt === 'number' ? sig.handRaisedAt : null,
              },
            }));
            if (currentUserId < sig.from && !pcsRef.current.has(sig.from)) {
              void initiateOfferTo(sig.from);
            }
            return;
          }

          if ('to' in sig && sig.to !== currentUserId) return;

          if (sig.type === 'offer') {
            const pc = createPeerConnection(sig.from);
            try {
              const polite = currentUserId > sig.from;
              if (pc.signalingState !== 'stable') {
                if (!polite) return;
                await pc.setLocalDescription({ type: 'rollback' });
              }
              await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
              const queued = pendingIceRef.current.get(sig.from) ?? [];
              pendingIceRef.current.delete(sig.from);
              for (const cand of queued) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              }
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (pc.localDescription) {
                sendSignal({
                  type: 'answer',
                  from: currentUserId,
                  to: sig.from,
                  sdp: pc.localDescription.toJSON(),
                });
              }
            } catch {
              cleanupPeer(sig.from);
            }
            return;
          }

          if (sig.type === 'answer') {
            const pc = pcsRef.current.get(sig.from);
            if (!pc) return;
            try {
              await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
              const queued = pendingIceRef.current.get(sig.from) ?? [];
              pendingIceRef.current.delete(sig.from);
              for (const cand of queued) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              }
            } catch {
              cleanupPeer(sig.from);
            }
            return;
          }

          if (sig.type === 'ice-candidate') {
            const pc = pcsRef.current.get(sig.from);
            if (!pc || !pc.remoteDescription) {
              const list = pendingIceRef.current.get(sig.from) ?? [];
              list.push(sig.candidate);
              pendingIceRef.current.set(sig.from, list);
              return;
            }
            await pc.addIceCandidate(new RTCIceCandidate(sig.candidate)).catch(() => {});
          }
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            void channel.track({
              userId: currentUserId,
              displayName: currentUserDisplayName,
              mode: meeting.mode,
              muted: !audioExists || mutedRef.current,
              cameraOff: voiceOnly || !videoExists || cameraOffRef.current,
              presenting: presentingRef.current,
              handRaised: handRaisedRef.current,
              handRaisedAt: handRaisedAtRef.current,
            } satisfies CallPresenceMeta);

            sendSignal({
              type: 'join',
              from: currentUserId,
              displayName: currentUserDisplayName,
              muted: !audioExists || mutedRef.current,
              cameraOff: voiceOnly || !videoExists || cameraOffRef.current,
              presenting: presentingRef.current,
              handRaised: handRaisedRef.current,
              handRaisedAt: handRaisedAtRef.current,
            });
          }
        });
    };

    void initCall();

    return () => {
      active = false;
      sendSignal({ type: 'leave', from: currentUserId });
      for (const peerId of Array.from(pcsRef.current.keys())) {
        cleanupPeer(peerId);
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => {
          t.onended = null;
          t.stop();
        });
        screenStreamRef.current = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      cameraTrackRef.current = null;
      if (channelRef.current && supabase) {
        const ch = channelRef.current;
        channelRef.current = null;
        void ch.untrack().catch(() => {});
        void supabase.removeChannel(ch);
      }
    };
  }, [meeting.id, meeting.room_slug, meeting.mode, currentUserId]);

  // Speaking volume detection across local + remote audio streams
  useEffect(() => {
    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!AudioCtx) return;

    const monitors: { userId: string; analyser: AnalyserNode; source: MediaStreamAudioSourceNode }[] = [];
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioCtx();
      const attachMonitor = (uid: string, stream: MediaStream | null) => {
        if (!ctx || !stream || stream.getAudioTracks().length === 0) return;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        monitors.push({ userId: uid, analyser, source });
      };

      attachMonitor(currentUserId, localStream);
      for (const [peerId, stream] of Object.entries(remoteStreams)) {
        attachMonitor(peerId, stream);
      }
    } catch {
      return;
    }

    if (monitors.length === 0) {
      void ctx?.close().catch(() => {});
      return;
    }

    const buf = new Uint8Array(128);
    const timer = window.setInterval(() => {
      const next: Record<string, boolean> = {};
      for (const mon of monitors) {
        mon.analyser.getByteFrequencyData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i];
        const avg = sum / buf.length;
        next[mon.userId] = avg > 16;
      }
      setSpeakingIds(next);
    }, 180);

    return () => {
      window.clearInterval(timer);
      for (const mon of monitors) {
        try {
          mon.source.disconnect();
        } catch {
          // Ignore disconnect errors.
        }
      }
      void ctx?.close().catch(() => {});
    };
  }, [currentUserId, localStream, remoteStreams]);

  const stopScreenShare = async () => {
    const activeScreen = screenStreamRef.current;
    if (activeScreen) {
      activeScreen.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      screenStreamRef.current = null;
    }
    setScreenStream(null);
    presentingRef.current = false;
    setPresenting(false);

    const camTrack =
      !voiceOnly && cameraTrackRef.current && cameraTrackRef.current.readyState === 'live'
        ? cameraTrackRef.current
        : null;
    if (camTrack) {
      camTrack.enabled = !cameraOffRef.current;
    }
    await replaceOrAddOutgoingVideoTrack(camTrack, localStreamRef.current);
    syncTrackAndPresence(mutedRef.current, cameraOffRef.current, false);
  };

  const toggleScreenShare = async () => {
    if (presentingRef.current) {
      await stopScreenShare();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      setMediaNotice('Screen presentation is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = stream.getVideoTracks()[0];
      if (!screenTrack) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      screenTrack.onended = () => {
        void stopScreenShare();
      };

      screenStreamRef.current = stream;
      setScreenStream(stream);
      presentingRef.current = true;
      setPresenting(true);
      setMediaNotice('');

      await replaceOrAddOutgoingVideoTrack(screenTrack, localStreamRef.current ?? stream);
      syncTrackAndPresence(mutedRef.current, cameraOffRef.current, true);
    } catch (err) {
      if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
        return;
      }
      setMediaNotice(
        err instanceof Error ? `Screen share error: ${err.message}` : 'Could not start screen sharing.'
      );
    }
  };

  const toggleMute = () => {
    const stream = localStreamRef.current;
    if (!stream || stream.getAudioTracks().length === 0) return;
    if (muted && hostMuteLocked) {
      setMediaNotice('Muted by group host — wait for the host to allow microphones.');
      return;
    }
    const nextMuted = !muted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted) {
      setUnmutePromptOpen(false);
    }
    syncTrackAndPresence(nextMuted, cameraOff, presentingRef.current);
  };

  const handleUnmuteNow = () => {
    const stream = localStreamRef.current;
    if (!stream || stream.getAudioTracks().length === 0) return;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = true;
    });
    mutedRef.current = false;
    setHostMuteLocked(false);
    setMuted(false);
    setUnmutePromptOpen(false);
    setMediaNotice('');
    syncTrackAndPresence(false, cameraOffRef.current, presentingRef.current);
  };

  const toggleCamera = () => {
    const stream = localStreamRef.current;
    if (!stream || stream.getVideoTracks().length === 0) return;
    if (cameraOff && hostCameraLocked) {
      setMediaNotice('Camera disabled by group host — wait for the host to allow cameras.');
      return;
    }
    const nextCameraOff = !cameraOff;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !nextCameraOff;
    });
    cameraOffRef.current = nextCameraOff;
    setCameraOff(nextCameraOff);
    if (!nextCameraOff) {
      setCameraPromptOpen(false);
    }
    syncTrackAndPresence(muted, nextCameraOff, presentingRef.current);
  };

  const handleTurnCameraOnNow = () => {
    const stream = localStreamRef.current;
    if (!stream || stream.getVideoTracks().length === 0) return;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = true;
    });
    cameraOffRef.current = false;
    setHostCameraLocked(false);
    setCameraOff(false);
    setCameraPromptOpen(false);
    setMediaNotice('');
    syncTrackAndPresence(mutedRef.current, false, presentingRef.current);
  };

  const toggleHandRaise = () => {
    const nextRaised = !handRaised;
    const nextRaisedAt = nextRaised ? Date.now() : null;
    handRaisedRef.current = nextRaised;
    handRaisedAtRef.current = nextRaisedAt;
    setHandRaised(nextRaised);
    setHandRaisedAt(nextRaisedAt);
    syncTrackAndPresence(
      mutedRef.current,
      cameraOffRef.current,
      presentingRef.current,
      nextRaised,
      nextRaisedAt
    );
  };

  const handleCopyCallLink = async () => {
    const url = buildGroupMeetingShareUrl(group.id, meeting.id);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      /* ignore clipboard restrictions */
    }
  };

  const handleSendChatText = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    setChatError('');
    const msg: CallChatMessage = {
      id: crypto.randomUUID(),
      from: currentUserId,
      displayName: currentUserDisplayName,
      kind: 'text',
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, msg]);
    setChatInput('');
    setChatPickerTab('');
    sendChatBroadcast(msg);
  };

  const handleSendChatSticker = (stickerId: string) => {
    setChatError('');
    const msg: CallChatMessage = {
      id: crypto.randomUUID(),
      from: currentUserId,
      displayName: currentUserDisplayName,
      kind: 'text',
      text: encodeStickerReply(stickerId),
      createdAt: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, msg]);
    setChatPickerTab('');
    sendChatBroadcast(msg);
  };

  const handleChatFileSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (chatFileInputRef.current) {
      chatFileInputRef.current.value = '';
    }
    setChatError('');

    if (!isSupportedChapterAttachment(file)) {
      setChatError('Unsupported file format. Choose an image, MP4 video, PDF, Word, Excel, or PPT file.');
      return;
    }
    if (getAttachmentKind(file.type, file.name) === 'video' && !canUploadVideos) {
      setChatError(`"${file.name}": Video uploads require a Pro or Prime plan.`);
      return;
    }
    const effectiveMaxBytes = maxFileSizeBytes > 0 ? maxFileSizeBytes : MAX_GROUP_ATTACHMENT_BYTES;
    if (file.size > effectiveMaxBytes) {
      setChatError(`"${file.name}" exceeds your plan's ${formatBytes(effectiveMaxBytes)} per-file limit.`);
      return;
    }

    setUploadingChatFile(true);
    try {
      const uploaded = await uploadCallSharedFile(group.id, meeting.id, file);
      const msg: CallChatMessage = {
        id: crypto.randomUUID(),
        from: currentUserId,
        displayName: currentUserDisplayName,
        kind: 'file',
        fileName: uploaded.fileName,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        storagePath: uploaded.storagePath,
        signedUrl: uploaded.signedUrl,
        createdAt: new Date().toISOString(),
      };
      setChatMessages((prev) => [...prev, msg]);
      sendChatBroadcast(msg);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Failed to upload file to call.');
    } finally {
      setUploadingChatFile(false);
    }
  };

  // Sync database-driven max_call_minutes and tick countdown timer every second
  useEffect(() => {
    setEffectiveMaxMinutes(maxCallMinutes);
    let cancelled = false;
    void fetchMeetingMaxMinutes(meeting.started_by || meeting.host_id).then((mins) => {
      if (!cancelled) {
        setEffectiveMaxMinutes(mins);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [meeting.id, meeting.started_by, meeting.host_id, maxCallMinutes]);

  useEffect(() => {
    expiredHandledRef.current = false;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [meeting.id]);

  const parsedStartedMs = new Date(meeting.started_at || meeting.created_at).getTime();
  const startedAtMs = Number.isNaN(parsedStartedMs) ? fallbackStartMsRef.current : parsedStartedMs;
  const hasCallLimit = effectiveMaxMinutes > 0;
  const endsAtMs = hasCallLimit ? startedAtMs + effectiveMaxMinutes * 60_000 : 0;
  const remainingMs = hasCallLimit ? Math.max(0, endsAtMs - nowMs) : 0;
  const elapsedMs = Math.max(0, nowMs - startedAtMs);
  const isTimerWarning = hasCallLimit && remainingMs > 0 && remainingMs <= 5 * 60_000;
  const isTimerExpired = hasCallLimit && remainingMs <= 0;

  useEffect(() => {
    if (!isTimerExpired || expiredHandledRef.current) return;
    expiredHandledRef.current = true;

    for (const peerId of Array.from(pcsRef.current.keys())) {
      cleanupPeer(peerId);
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      screenStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }

    const exitMessage = 'This meeting reached its time limit and ended.';
    if (canModerateCall) {
      sendSignal({
        type: 'meeting-ended',
        from: currentUserId,
        reason: `Meeting ended: ${effectiveMaxMinutes}-minute limit reached.`,
      });
      void onEndMeeting(meeting.id, exitMessage).catch(() => {
        onLeave(exitMessage);
      });
    } else {
      onLeave(exitMessage);
    }
  }, [isTimerExpired, canModerateCall, effectiveMaxMinutes, meeting.id, currentUserId]);

  const handleEndClick = async () => {
    setEnding(true);
    try {
      sendSignal({ type: 'meeting-ended', from: currentUserId });
      await onEndMeeting(meeting.id);
    } finally {
      setEnding(false);
    }
  };

  const remotePeerIds = Array.from(new Set([...Object.keys(peers), ...Object.keys(remoteStreams)]));
  const activeRemotePresenterId =
    !presenting ? remotePeerIds.find((pid) => Boolean(peers[pid]?.presenting)) ?? '' : '';
  const activePresenterId = presenting ? currentUserId : activeRemotePresenterId;
  const isLocalPresentingStage = activePresenterId === currentUserId;
  const activePresenterMeta = activeRemotePresenterId ? peers[activeRemotePresenterId] : undefined;
  const activePresenterParticipant = activeRemotePresenterId
    ? resolveParticipant(activeRemotePresenterId)
    : undefined;

  const sortedParticipantTiles = useMemo(() => {
    const list: {
      userId: string;
      isLocal: boolean;
      handRaised: boolean;
      handRaisedAt: number | null;
    }[] = [
      {
        userId: currentUserId,
        isLocal: true,
        handRaised,
        handRaisedAt,
      },
      ...remotePeerIds.map((pid) => ({
        userId: pid,
        isLocal: false,
        handRaised: Boolean(peers[pid]?.handRaised),
        handRaisedAt: peers[pid]?.handRaisedAt ?? null,
      })),
    ];

    list.sort((a, b) => {
      if (a.handRaised !== b.handRaised) return a.handRaised ? -1 : 1;
      if (a.handRaised && b.handRaised) {
        return (a.handRaisedAt ?? Number.MAX_SAFE_INTEGER) - (b.handRaisedAt ?? Number.MAX_SAFE_INTEGER);
      }
      if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
      return 0;
    });

    return list;
  }, [currentUserId, handRaised, handRaisedAt, remotePeerIds, peers]);

  const raisedHandCount = sortedParticipantTiles.filter((p) => p.handRaised).length;

  return (
    <div
      className="group-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={meeting.title || 'Live Group Call'}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className={`group-meeting-modal webrtc-call-modal ${chatOpen ? 'with-chat' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="group-meeting-modal-head">
          <div>
            <strong>
              {voiceOnly ? 'Live Voice Call' : 'Live Video Meeting'} ·{' '}
              {meeting.title || group.name}
            </strong>
            <span>
              {remotePeerIds.length + 1}{' '}
              {remotePeerIds.length + 1 === 1 ? 'participant' : 'participants'} connected · In-app WebRTC
              {activePresenterId ? ' · Screen presentation active' : ''}
            </span>
          </div>
          <div className="group-meeting-modal-actions">
            {canModerateCall && raisedHandCount > 0 && (
              <span className="webrtc-raised-counter" title={`${raisedHandCount} participant(s) raised hand`}>
                <Hand size={12} /> {raisedHandCount} Hand Raised
              </span>
            )}
            <span
              className={`webrtc-timer-pill ${
                !hasCallLimit ? 'is-unlimited' : isTimerWarning ? 'is-warning' : ''
              }`}
              title={
                hasCallLimit
                  ? `Call limit: ${effectiveMaxMinutes} minutes`
                  : 'Unlimited call duration'
              }
            >
              <Clock size={12} />{' '}
              {hasCallLimit
                ? isTimerWarning
                  ? `Ending in ${formatCallDuration(remainingMs)}`
                  : `Time left · ${formatCallDuration(remainingMs)}`
                : `Unlimited · ${formatCallDuration(elapsedMs)}`}
            </span>
            <button type="button" className="share-chip" onClick={() => void handleCopyCallLink()}>
              {copiedLink ? <Check size={12} /> : <Copy size={12} />}{' '}
              {copiedLink ? 'Copied Call Link' : 'Copy Call Link'}
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Leave call"
              onClick={() => onLeave()}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {canModerateCall && (
          <div className="webrtc-host-bar" role="region" aria-label="Host moderation controls">
            <span className="webrtc-host-label">
              <Shield size={12} /> Host Controls
            </span>
            <div className="webrtc-host-btns">
              <button
                type="button"
                className="share-chip webrtc-host-btn"
                onClick={() => sendHostControl('all', 'mute-mic')}
              >
                <MicOff size={12} /> Mute All Mics
              </button>
              <button
                type="button"
                className="share-chip webrtc-host-btn"
                onClick={() => sendHostControl('all', 'allow-mic')}
              >
                <Mic size={12} /> Allow All Mics
              </button>
              {!voiceOnly && (
                <>
                  <button
                    type="button"
                    className="share-chip webrtc-host-btn"
                    onClick={() => sendHostControl('all', 'disable-camera')}
                  >
                    <VideoOff size={12} /> Turn Off All Cameras
                  </button>
                  <button
                    type="button"
                    className="share-chip webrtc-host-btn"
                    onClick={() => sendHostControl('all', 'allow-camera')}
                  >
                    <Video size={12} /> Allow Cameras
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {(unmutePromptOpen || cameraPromptOpen) && (
          <div className="webrtc-host-prompt" role="alert">
            <div className="webrtc-host-prompt-text">
              {unmutePromptOpen && (
                <span>
                  <Mic size={13} /> Host invited you to unmute your microphone.
                </span>
              )}
              {cameraPromptOpen && (
                <span>
                  <Video size={13} /> Host invited you to turn your camera on.
                </span>
              )}
            </div>
            <div className="webrtc-host-prompt-actions">
              {unmutePromptOpen && (
                <button type="button" className="button button-dark" onClick={handleUnmuteNow}>
                  <Mic size={12} /> Unmute Now
                </button>
              )}
              {cameraPromptOpen && (
                <button type="button" className="button button-dark" onClick={handleTurnCameraOnNow}>
                  <Video size={12} /> Turn Camera On
                </button>
              )}
              <button
                type="button"
                className="share-chip"
                onClick={() => {
                  setUnmutePromptOpen(false);
                  setCameraPromptOpen(false);
                }}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {isTimerWarning && (
          <div className="webrtc-timer-warning-banner" role="alert">
            <Clock size={14} />
            <span>Less than 5 minutes remaining in this meeting.</span>
          </div>
        )}

        {mediaNotice && (
          <div className="webrtc-call-notice" role="status">
            {mediaNotice}
          </div>
        )}

        <div className={`webrtc-body ${chatOpen ? 'chat-open' : ''}`}>
          <div className="webrtc-main-stage">
            {activePresenterId && (
              <div className="webrtc-presentation-stage" aria-label="Active screen presentation">
                <StreamMediaTile
                  stream={
                    isLocalPresentingStage
                      ? screenStream
                      : remoteStreams[activeRemotePresenterId] ?? null
                  }
                  displayName={
                    isLocalPresentingStage
                      ? currentUserDisplayName
                      : activePresenterMeta?.displayName || activePresenterParticipant?.label || 'Presenter'
                  }
                  avatarUrl={
                    isLocalPresentingStage
                      ? currentUserAvatarUrl
                      : activePresenterParticipant?.avatarSrc || undefined
                  }
                  isLocal={isLocalPresentingStage}
                  muted={isLocalPresentingStage ? muted : Boolean(activePresenterMeta?.muted)}
                  cameraOff={false}
                  speaking={Boolean(speakingIds[activePresenterId])}
                  voiceOnly={false}
                  presenting
                  handRaised={
                    isLocalPresentingStage ? handRaised : Boolean(activePresenterMeta?.handRaised)
                  }
                  isPresentationStage
                />
              </div>
            )}

            <div className={`webrtc-grid ${activePresenterId ? 'compact-strip' : ''}`}>
              {sortedParticipantTiles.map((entry) => {
                if (entry.isLocal) {
                  return (
                    <StreamMediaTile
                      key={currentUserId}
                      stream={presenting && screenStream ? screenStream : localStream}
                      displayName={currentUserDisplayName}
                      avatarUrl={currentUserAvatarUrl}
                      isLocal
                      muted={muted}
                      cameraOff={cameraOff}
                      speaking={Boolean(speakingIds[currentUserId])}
                      voiceOnly={voiceOnly}
                      presenting={presenting}
                      handRaised={handRaised}
                    />
                  );
                }

                const meta = peers[entry.userId];
                const info = resolveParticipant(entry.userId);
                return (
                  <StreamMediaTile
                    key={entry.userId}
                    stream={remoteStreams[entry.userId] ?? null}
                    displayName={meta?.displayName || info.label}
                    avatarUrl={info.avatarSrc || undefined}
                    isLocal={false}
                    muted={Boolean(meta?.muted)}
                    cameraOff={voiceOnly || Boolean(meta?.cameraOff)}
                    speaking={Boolean(speakingIds[entry.userId])}
                    voiceOnly={voiceOnly}
                    presenting={Boolean(meta?.presenting)}
                    handRaised={Boolean(meta?.handRaised)}
                    canHostModerate={canModerateCall}
                    onHostAction={(action) => sendHostControl(entry.userId, action)}
                  />
                );
              })}
            </div>
          </div>

          {chatOpen && (
            <aside className="webrtc-side-drawer" aria-label="Call Chat and Files">
              <div className="webrtc-drawer-head">
                <strong>Call Chat &amp; Files</strong>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Close call chat"
                  onClick={() => setChatOpen(false)}
                >
                  <X size={14} />
                </button>
              </div>

              <div className="webrtc-chat-messages">
                {chatMessages.length === 0 ? (
                  <p className="webrtc-chat-empty">
                    Share notes, links, emojis, stickers, presentation PDFs, photos, or spreadsheets live with everyone in this call.
                  </p>
                ) : (
                  chatMessages.map((msg) => {
                    const isSelf = msg.from === currentUserId;
                    if (msg.kind === 'text') {
                      const sticker = parseStickerReply(msg.text);
                      if (sticker) {
                        return (
                          <div className={`webrtc-chat-bubble ${isSelf ? 'self' : ''}`} key={msg.id}>
                            <div className="webrtc-chat-meta">
                              <strong>{isSelf ? 'You' : msg.displayName}</strong>
                              <span>{formatChatTime(msg.createdAt)}</span>
                            </div>
                            <div
                              className="styled-sticker-card"
                              style={{
                                background: `linear-gradient(135deg, ${sticker.bgStart}, ${sticker.bgEnd})`,
                              }}
                            >
                              <span style={{ fontSize: 22 }}>{sticker.emoji}</span>
                              <div>
                                <strong>{sticker.label}</strong>
                                <span style={{ color: sticker.accent }}>LIVE CALL STICKER</span>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      const scan = inspectSuspiciousLinks(msg.text);
                      return (
                        <div className={`webrtc-chat-bubble ${isSelf ? 'self' : ''}`} key={msg.id}>
                          <div className="webrtc-chat-meta">
                            <strong>{isSelf ? 'You' : msg.displayName}</strong>
                            <span>{formatChatTime(msg.createdAt)}</span>
                          </div>
                          <p className="webrtc-chat-text">
                            {(() => {
                              const callRe = /(https?:\/\/[^\s]*?#group=[^\s&]+&meeting=[^\s]+|\/#group=[^\s&]+&meeting=[^\s]+)/g;
                              const parts = msg.text.split(callRe);
                              return parts.map((part, pIdx) => {
                                if (!part) return null;
                                const hashIdx = part.indexOf('#group=');
                                if (hashIdx !== -1 && !scan.flagged) {
                                  const qs = new URLSearchParams(part.slice(hashIdx + 1));
                                  const gid = qs.get('group') ?? '';
                                  const mid = qs.get('meeting') ?? '';
                                  if (gid && mid) {
                                    return (
                                      <button
                                        key={pIdx}
                                        type="button"
                                        className="inline-call-link-btn"
                                        onClick={() => {
                                          if (onOpenMeetingLink) {
                                            onOpenMeetingLink(gid, mid);
                                          } else {
                                            window.location.hash = `#group=${encodeURIComponent(gid)}&meeting=${encodeURIComponent(mid)}`;
                                          }
                                        }}
                                      >
                                        Join Live Call ({mid.slice(0, 8)}…)
                                      </button>
                                    );
                                  }
                                }
                                return <span key={pIdx}>{part}</span>;
                              });
                            })()}
                          </p>
                          {scan.flagged && (
                            <div className="webrtc-chat-warning" role="alert">
                              <ShieldAlert size={12} />
                              <span>
                                Suspicious or shortened link detected — avoid clicking or entering passwords/OTPs.
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    }

                    const kind = getAttachmentKind(msg.mimeType, msg.fileName);
                    return (
                      <div className={`webrtc-chat-bubble ${isSelf ? 'self' : ''}`} key={msg.id}>
                        <div className="webrtc-chat-meta">
                          <strong>{isSelf ? 'You' : msg.displayName}</strong>
                          <span>{formatChatTime(msg.createdAt)}</span>
                        </div>

                        {kind === 'image' && msg.signedUrl ? (
                          <div className="webrtc-chat-media">
                            <a href={msg.signedUrl} target="_blank" rel="noopener noreferrer">
                              <img src={msg.signedUrl} alt={msg.fileName} loading="lazy" />
                            </a>
                            <div className="webrtc-chat-file-row">
                              <span>
                                {msg.fileName} · {formatBytes(msg.sizeBytes)}
                              </span>
                              <a
                                href={msg.signedUrl}
                                download={msg.fileName}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="share-chip"
                              >
                                <Download size={11} /> Save
                              </a>
                            </div>
                          </div>
                        ) : kind === 'video' && msg.signedUrl ? (
                          <div className="webrtc-chat-media">
                            <video src={msg.signedUrl} controls playsInline preload="none" />
                            <div className="webrtc-chat-file-row">
                              <span>
                                {msg.fileName} · {formatBytes(msg.sizeBytes)}
                              </span>
                              <a
                                href={msg.signedUrl}
                                download={msg.fileName}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="share-chip"
                              >
                                <Download size={11} /> Save
                              </a>
                            </div>
                          </div>
                        ) : (
                          <div className="webrtc-chat-file-card">
                            <div className="webrtc-chat-file-info">
                              <span className="webrtc-file-badge">{attachmentBadgeLabel(kind)}</span>
                              <div>
                                <strong>{msg.fileName}</strong>
                                <span>{formatBytes(msg.sizeBytes)}</span>
                              </div>
                            </div>
                            {msg.signedUrl && (
                              <div className="webrtc-chat-file-actions">
                                <a
                                  href={msg.signedUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="share-chip"
                                >
                                  <ExternalLink size={11} /> Preview
                                </a>
                                <a
                                  href={msg.signedUrl}
                                  download={msg.fileName}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="share-chip"
                                >
                                  <Download size={11} /> Download
                                </a>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {chatError && (
                <div className="webrtc-chat-error" role="alert">
                  {chatError}
                </div>
              )}

              {chatPickerTab === 'emoji' && (
                <div className="webrtc-chat-picker">
                  <div className="webrtc-chat-picker-head">
                    <span>Insert Emoji</span>
                    <button type="button" className="share-chip" onClick={() => setChatPickerTab('')}>
                      Close
                    </button>
                  </div>
                  <div className="emoji-picker-grid">
                    {GROUP_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        className="emoji-picker-btn"
                        onClick={() =>
                          insertEmojiAtCursor(chatInputRef.current, chatInput, em, setChatInput)
                        }
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {chatPickerTab === 'sticker' && (
                <div className="webrtc-chat-picker">
                  <div className="webrtc-chat-picker-head">
                    <span>Send Reaction Sticker</span>
                    <button type="button" className="share-chip" onClick={() => setChatPickerTab('')}>
                      Close
                    </button>
                  </div>
                  <div className="webrtc-sticker-grid">
                    {STICKER_BADGES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className="sticker-picker-card"
                        style={{ background: `linear-gradient(135deg, ${st.bgStart}, ${st.bgEnd})` }}
                        onClick={() => handleSendChatSticker(st.id)}
                      >
                        <span className="sticker-picker-emoji">{st.emoji}</span>
                        <strong>{st.label}</strong>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <form className="webrtc-chat-compose" onSubmit={handleSendChatText}>
                <input
                  ref={chatFileInputRef}
                  type="file"
                  accept={CHAPTER_ATTACHMENT_ACCEPT}
                  style={{ display: 'none' }}
                  onChange={(e) => void handleChatFileSelect(e.target.files)}
                />
                <button
                  type="button"
                  className="share-chip webrtc-attach-btn"
                  disabled={uploadingChatFile}
                  title={`Share photo, PDF, Word, Excel, PPT${canUploadVideos ? ', or MP4' : ''} (up to ${formatBytes(
                    maxFileSizeBytes > 0 ? maxFileSizeBytes : MAX_GROUP_ATTACHMENT_BYTES
                  )})`}
                  onClick={() => chatFileInputRef.current?.click()}
                >
                  {uploadingChatFile ? <FileText size={14} /> : <Paperclip size={14} />}
                </button>
                <button
                  type="button"
                  className={`share-chip webrtc-attach-btn ${chatPickerTab === 'emoji' ? 'active' : ''}`}
                  title="Insert emoji"
                  aria-label="Emoji picker"
                  onClick={() => setChatPickerTab((prev) => (prev === 'emoji' ? '' : 'emoji'))}
                >
                  <Smile size={14} />
                </button>
                <button
                  type="button"
                  className={`share-chip webrtc-attach-btn ${chatPickerTab === 'sticker' ? 'active' : ''}`}
                  title="Send celebration sticker card"
                  aria-label="Sticker picker"
                  onClick={() => setChatPickerTab((prev) => (prev === 'sticker' ? '' : 'sticker'))}
                >
                  <Sparkles size={14} />
                </button>
                <input
                  ref={chatInputRef}
                  type="text"
                  placeholder={uploadingChatFile ? 'Uploading file...' : 'Message call or drop link...'}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="button button-dark webrtc-send-btn"
                  disabled={!chatInput.trim()}
                  aria-label="Send chat message"
                >
                  <Send size={13} />
                </button>
              </form>
            </aside>
          )}
        </div>

        <div className="webrtc-controls-bar">
          <button
            type="button"
            className={`share-chip webrtc-ctrl-btn ${muted ? 'off' : ''}`}
            disabled={!hasAudioTrack}
            onClick={toggleMute}
          >
            {muted ? <MicOff size={14} /> : <Mic size={14} />}
            {muted ? 'Unmute Mic' : 'Mute Mic'}
          </button>

          {!voiceOnly && (
            <button
              type="button"
              className={`share-chip webrtc-ctrl-btn ${cameraOff ? 'off' : ''}`}
              disabled={!hasVideoTrack}
              onClick={toggleCamera}
            >
              {cameraOff ? <VideoOff size={14} /> : <Video size={14} />}
              {cameraOff ? 'Camera On' : 'Camera Off'}
            </button>
          )}

          <button
            type="button"
            className={`share-chip webrtc-ctrl-btn ${handRaised ? 'is-hand-raised' : ''}`}
            onClick={toggleHandRaise}
          >
            <Hand size={14} />
            {handRaised ? 'Lower Hand' : 'Raise Hand'}
          </button>

          <button
            type="button"
            className={`share-chip webrtc-ctrl-btn ${presenting ? 'is-presenting' : ''}`}
            onClick={() => void toggleScreenShare()}
          >
            {presenting ? <MonitorOff size={14} /> : <Monitor size={14} />}
            {presenting ? 'Stop Presenting' : 'Present Screen'}
          </button>

          <button
            type="button"
            className={`share-chip webrtc-ctrl-btn ${chatOpen ? 'is-active' : ''}`}
            onClick={() => setChatOpen((prev) => !prev)}
          >
            <MessageSquare size={14} />
            Chat &amp; Files
            {unreadChatCount > 0 && <span className="webrtc-chat-badge">{unreadChatCount}</span>}
          </button>

          <button type="button" className="share-chip webrtc-leave-btn" onClick={() => onLeave()}>
            <Phone size={14} /> Leave Call
          </button>

          {canModerateCall && (
            <button
              type="button"
              className="remove-photo danger webrtc-end-btn"
              disabled={ending}
              onClick={() => void handleEndClick()}
            >
              <PhoneOff size={14} /> {ending ? 'Ending...' : 'End Meeting'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
