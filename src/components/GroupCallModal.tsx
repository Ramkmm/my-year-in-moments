import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  Check,
  Copy,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { buildGroupMeetingShareUrl } from '../lib/cloudStore';
import { supabase } from '../lib/supabase';
import type { GroupMeetingMode, GroupMeetingRow, GroupWithRole } from '../types/journal';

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
};

type SignalPayload =
  | { type: 'join'; from: string; displayName: string; muted: boolean; cameraOff: boolean }
  | { type: 'offer'; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: 'ice-candidate'; from: string; to: string; candidate: RTCIceCandidateInit }
  | { type: 'state'; from: string; muted: boolean; cameraOff: boolean }
  | { type: 'leave'; from: string }
  | { type: 'meeting-ended'; from: string };

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'M';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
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
}: {
  stream: MediaStream | null;
  displayName: string;
  avatarUrl?: string;
  isLocal: boolean;
  muted: boolean;
  cameraOff: boolean;
  speaking: boolean;
  voiceOnly: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const hasLiveVideo =
    !voiceOnly && !cameraOff && Boolean(stream && stream.getVideoTracks().some((t) => t.enabled));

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
    <div className={`webrtc-tile ${speaking && !muted ? 'is-speaking' : ''}`}>
      {hasLiveVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal}
          className={`webrtc-tile-video ${isLocal ? 'mirror' : ''}`}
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

      {!isLocal && <audio ref={audioRef} autoPlay playsInline />}

      <div className="webrtc-tile-footer">
        <strong>
          {displayName}
          {isLocal ? ' (You)' : ''}
        </strong>
        <div className="webrtc-tile-badges">
          {muted && (
            <span className="webrtc-badge muted" title="Microphone muted">
              <MicOff size={11} />
            </span>
          )}
          {!voiceOnly && cameraOff && (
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

  const localStreamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const mutedRef = useRef(muted);
  const cameraOffRef = useRef(cameraOff);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    cameraOffRef.current = cameraOff;
  }, [cameraOff]);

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

  const createPeerConnection = (peerId: string): RTCPeerConnection => {
    const existing = pcsRef.current.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcsRef.current.set(peerId, pc);

    const stream = localStreamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
      if (!voiceOnly) {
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
      const incomingStream =
        event.streams[0] ??
        (() => {
          const fallback = new MediaStream();
          fallback.addTrack(event.track);
          return fallback;
        })();
      setRemoteStreams((prev) => ({ ...prev, [peerId]: incomingStream }));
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

  // Capture local audio/video gracefully and initialize Supabase Realtime signaling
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
                ? { ...prev, [sig.from]: { ...prev[sig.from], muted: sig.muted, cameraOff: sig.cameraOff } }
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
            } satisfies CallPresenceMeta);

            sendSignal({
              type: 'join',
              from: currentUserId,
              displayName: currentUserDisplayName,
              muted: !audioExists || mutedRef.current,
              cameraOff: voiceOnly || !videoExists || cameraOffRef.current,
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
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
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

  const syncTrackAndPresence = (nextMuted: boolean, nextCameraOff: boolean) => {
    const meta: CallPresenceMeta = {
      userId: currentUserId,
      displayName: currentUserDisplayName,
      mode: meeting.mode,
      muted: nextMuted,
      cameraOff: nextCameraOff,
    };
    if (channelRef.current) {
      void channelRef.current.track(meta).catch(() => {});
    }
    sendSignal({ type: 'state', from: currentUserId, muted: nextMuted, cameraOff: nextCameraOff });
  };

  const toggleMute = () => {
    const stream = localStreamRef.current;
    if (!stream || stream.getAudioTracks().length === 0) return;
    const nextMuted = !muted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMuted(nextMuted);
    syncTrackAndPresence(nextMuted, cameraOff);
  };

  const toggleCamera = () => {
    const stream = localStreamRef.current;
    if (!stream || stream.getVideoTracks().length === 0) return;
    const nextCameraOff = !cameraOff;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !nextCameraOff;
    });
    setCameraOff(nextCameraOff);
    syncTrackAndPresence(muted, nextCameraOff);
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

  return (
    <div
      className="group-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={meeting.title || 'Live Group Call'}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="group-meeting-modal webrtc-call-modal" onClick={(e) => e.stopPropagation()}>
        <div className="group-meeting-modal-head">
          <div>
            <strong>
              {voiceOnly ? 'Live Voice Call' : 'Live Video Meeting'} ·{' '}
              {meeting.title || group.name}
            </strong>
            <span>
              {remotePeerIds.length + 1}{' '}
              {remotePeerIds.length + 1 === 1 ? 'participant' : 'participants'} connected · In-app WebRTC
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

        <div className="webrtc-grid">
          <StreamMediaTile
            stream={localStream}
            displayName={currentUserDisplayName}
            avatarUrl={currentUserAvatarUrl}
            isLocal
            muted={muted}
            cameraOff={cameraOff}
            speaking={Boolean(speakingIds[currentUserId])}
            voiceOnly={voiceOnly}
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
              />
            );
          })}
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
