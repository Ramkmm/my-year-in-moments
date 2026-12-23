import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Paperclip,
  Phone,
  PhoneOff,
  Send,
  ShieldAlert,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  buildGroupMeetingShareUrl,
  inspectSuspiciousLinks,
  uploadCallSharedFile,
} from '../lib/cloudStore';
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
};

type SignalPayload =
  | {
      type: 'join';
      from: string;
      displayName: string;
      muted: boolean;
      cameraOff: boolean;
      presenting?: boolean;
    }
  | { type: 'offer'; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: 'ice-candidate'; from: string; to: string; candidate: RTCIceCandidateInit }
  | { type: 'state'; from: string; muted: boolean; cameraOff: boolean; presenting?: boolean }
  | { type: 'leave'; from: string }
  | { type: 'meeting-ended'; from: string };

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
  isPresentationStage = false,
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
  isPresentationStage?: boolean;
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
      }`}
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
              <img src={avatarUrl} alt={displayName} />
            ) : (
              <span>{getInitials(displayName)}</span>
            )}
          </div>
          {speaking && !muted && <span className="webrtc-speaking-pill">Speaking</span>}
        </div>
      )}

      {!isLocal && !isPresentationStage && <audio ref={audioRef} autoPlay playsInline />}

      <div className="webrtc-tile-footer">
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
    </div>
  );
}

export function GroupCallModal({
  meeting,
  group,
  currentUserId,
  currentUserDisplayName,
  currentUserAvatarUrl,
  isOwnerOrHost,
  resolveParticipant,
  onEndMeeting,
  onLeave,
}: {
  meeting: GroupMeetingRow;
  group: GroupWithRole;
  currentUserId: string;
  currentUserDisplayName: string;
  currentUserAvatarUrl?: string;
  isOwnerOrHost: boolean;
  resolveParticipant: (userId: string) => { label: string; avatarSrc: string };
  onEndMeeting: (meetingId: string) => Promise<void>;
  onLeave: () => void;
}) {
  const voiceOnly = meeting.mode === 'voice';
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [mediaNotice, setMediaNotice] = useState('');
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(voiceOnly);
  const [hasAudioTrack, setHasAudioTrack] = useState(false);
  const [hasVideoTrack, setHasVideoTrack] = useState(false);
  const [peers, setPeers] = useState<Record<string, CallPresenceMeta>>({});
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [speakingIds, setSpeakingIds] = useState<Record<string, boolean>>({});
  const [ending, setEnding] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Live chat & file sharing drawer state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<CallChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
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
  const chatOpenRef = useRef(chatOpen);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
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

  const syncTrackAndPresence = (
    nextMuted: boolean,
    nextCameraOff: boolean,
    nextPresenting = presentingRef.current
  ) => {
    const meta: CallPresenceMeta = {
      userId: currentUserId,
      displayName: currentUserDisplayName,
      mode: meeting.mode,
      muted: nextMuted,
      cameraOff: nextCameraOff,
      presenting: nextPresenting,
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

  // Capture local audio/video gracefully and initialize Supabase Realtime signaling + chat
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
        .on('broadcast', { event: 'signal' }, async ({ payload }) => {
          const sig = payload as SignalPayload;
          if (!sig || !('type' in sig)) return;

          if (sig.type === 'meeting-ended') {
            onLeave();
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
            } satisfies CallPresenceMeta);

            sendSignal({
              type: 'join',
              from: currentUserId,
              displayName: currentUserDisplayName,
              muted: !audioExists || mutedRef.current,
              cameraOff: voiceOnly || !videoExists || cameraOffRef.current,
              presenting: presentingRef.current,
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
    const nextMuted = !muted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMuted(nextMuted);
    syncTrackAndPresence(nextMuted, cameraOff, presentingRef.current);
  };

  const toggleCamera = () => {
    const stream = localStreamRef.current;
    if (!stream || stream.getVideoTracks().length === 0) return;
    const nextCameraOff = !cameraOff;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !nextCameraOff;
    });
    setCameraOff(nextCameraOff);
    syncTrackAndPresence(muted, nextCameraOff, presentingRef.current);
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
    if (file.size > MAX_GROUP_ATTACHMENT_BYTES) {
      setChatError(`"${file.name}" exceeds the 50 MB per-file limit (${formatBytes(file.size)}).`);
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
            <button type="button" className="share-chip" onClick={() => void handleCopyCallLink()}>
              {copiedLink ? <Check size={12} /> : <Copy size={12} />}{' '}
              {copiedLink ? 'Copied Call Link' : 'Copy Call Link'}
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Leave call"
              onClick={onLeave}
            >
              <X size={16} />
            </button>
          </div>
        </div>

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
                  muted={
                    isLocalPresentingStage ? muted : Boolean(activePresenterMeta?.muted)
                  }
                  cameraOff={false}
                  speaking={Boolean(speakingIds[activePresenterId])}
                  voiceOnly={false}
                  presenting
                  isPresentationStage
                />
              </div>
            )}

            <div className={`webrtc-grid ${activePresenterId ? 'compact-strip' : ''}`}>
              <StreamMediaTile
                stream={presenting && screenStream ? screenStream : localStream}
                displayName={currentUserDisplayName}
                avatarUrl={currentUserAvatarUrl}
                isLocal
                muted={muted}
                cameraOff={cameraOff}
                speaking={Boolean(speakingIds[currentUserId])}
                voiceOnly={voiceOnly}
                presenting={presenting}
              />

              {remotePeerIds.map((peerId) => {
                const meta = peers[peerId];
                const info = resolveParticipant(peerId);
                return (
                  <StreamMediaTile
                    key={peerId}
                    stream={remoteStreams[peerId] ?? null}
                    displayName={meta?.displayName || info.label}
                    avatarUrl={info.avatarSrc || undefined}
                    isLocal={false}
                    muted={Boolean(meta?.muted)}
                    cameraOff={voiceOnly || Boolean(meta?.cameraOff)}
                    speaking={Boolean(speakingIds[peerId])}
                    voiceOnly={voiceOnly}
                    presenting={Boolean(meta?.presenting)}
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
                    Share notes, links, presentation PDFs, slides, photos, or spreadsheets live with everyone in this call.
                  </p>
                ) : (
                  chatMessages.map((msg) => {
                    const isSelf = msg.from === currentUserId;
                    if (msg.kind === 'text') {
                      const scan = inspectSuspiciousLinks(msg.text);
                      return (
                        <div className={`webrtc-chat-bubble ${isSelf ? 'self' : ''}`} key={msg.id}>
                          <div className="webrtc-chat-meta">
                            <strong>{isSelf ? 'You' : msg.displayName}</strong>
                            <span>{formatChatTime(msg.createdAt)}</span>
                          </div>
                          <p className="webrtc-chat-text">{msg.text}</p>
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
                              <img src={msg.signedUrl} alt={msg.fileName} />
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
                            <video src={msg.signedUrl} controls playsInline />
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
                  title="Share photo, PDF, Word, Excel, PPT, or MP4 (up to 50 MB)"
                  onClick={() => chatFileInputRef.current?.click()}
                >
                  {uploadingChatFile ? <FileText size={14} /> : <Paperclip size={14} />}
                </button>
                <input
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

          <button type="button" className="share-chip webrtc-leave-btn" onClick={onLeave}>
            <Phone size={14} /> Leave Call
          </button>

          {isOwnerOrHost && (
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
