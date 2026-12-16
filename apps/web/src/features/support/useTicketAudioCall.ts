import { useCallback, useEffect, useRef, useState } from 'react';
import { attachRemoteAudio, startRingtoneLoop, unlockAudioPlayback, type RingtoneHandle } from './callAudio';
import type { TicketCallParty, TicketCallSignal, TicketCallState } from './ticketCallTypes';

/** Browser WebRTC only — no Twilio/Zoom. STUN + public TURN for NAT (audio). */
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.relay.metered.ca:80' },
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

type Options = {
  enabled: boolean;
  ticketId: string | null | undefined;
  party: TicketCallParty;
  remoteCall: TicketCallState | null | undefined;
  signal: (payload: TicketCallSignal) => Promise<{ call?: TicketCallState } | void>;
  /** Refresh/close: clear call for both sides (keepalive fetch). */
  hangupKeepalive?: () => void;
};

export type LocalCallUi =
  | 'idle'
  | 'calling'
  | 'incoming'
  | 'connecting'
  | 'active'
  | 'ended';

export function useTicketAudioCall({
  enabled,
  ticketId,
  party,
  remoteCall,
  signal,
  hangupKeepalive,
}: Options) {
  const [ui, setUi] = useState<LocalCallUi>('idle');
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [activeSince, setActiveSince] = useState<number | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const makingOfferRef = useRef(false);
  const appliedAnswerRef = useRef(false);
  const appliedOfferRef = useRef(false);
  const seenIceRef = useRef(new Set<string>());
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const ringbackRef = useRef<RingtoneHandle | null>(null);
  const signalRef = useRef(signal);
  signalRef.current = signal;
  const hangupKeepaliveRef = useRef(hangupKeepalive);
  hangupKeepaliveRef.current = hangupKeepalive;
  const ticketIdRef = useRef(ticketId);
  ticketIdRef.current = ticketId;
  const uiRef = useRef(ui);
  uiRef.current = ui;
  const inCallUi = (u: LocalCallUi) =>
    u === 'calling' || u === 'incoming' || u === 'connecting' || u === 'active';

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    const pending = pendingIceRef.current.splice(0);
    for (const ice of pending) {
      try {
        await pc.addIceCandidate(ice);
      } catch {
        /* ignore */
      }
    }
  }, []);

  const stopRingback = useCallback(() => {
    ringbackRef.current?.stop();
    ringbackRef.current = null;
  }, []);

  const cleanup = useCallback(() => {
    stopRingback();
    makingOfferRef.current = false;
    appliedAnswerRef.current = false;
    appliedOfferRef.current = false;
    seenIceRef.current.clear();
    pendingIceRef.current = [];
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }
  }, [stopRingback]);

  const wirePc = useCallback(
    (pc: RTCPeerConnection) => {
      pc.onicecandidate = (ev) => {
        if (!ev.candidate || !ticketId) return;
        const init = ev.candidate.toJSON();
        if (!init.candidate) return;
        void signalRef.current({
          action: 'ice',
          ice: {
            candidate: init.candidate,
            sdpMid: init.sdpMid ?? null,
            sdpMLineIndex: init.sdpMLineIndex ?? null,
          },
        });
      };

      pc.ontrack = (ev) => {
        ev.track.enabled = true;
        const remote =
          ev.streams[0] ||
          (() => {
            const ms = remoteStreamRef.current || new MediaStream();
            if (!ms.getTracks().some((t) => t.id === ev.track.id)) {
              ms.addTrack(ev.track);
            }
            remoteStreamRef.current = ms;
            return ms;
          })();
        if (ev.streams[0] && !remote.getTracks().some((t) => t.id === ev.track.id)) {
          remote.addTrack(ev.track);
        }
        remoteStreamRef.current = remote;
        attachRemoteAudio(remoteAudioRef.current, remote);
        // Track can start muted/live later — re-attach when it unmutes.
        ev.track.onunmute = () => {
          ev.track.enabled = true;
          attachRemoteAudio(remoteAudioRef.current, remote);
        };
        ev.track.onmute = () => {
          // Some browsers briefly mute — keep trying to play.
          window.setTimeout(() => attachRemoteAudio(remoteAudioRef.current, remote), 200);
        };
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') {
          stopRingback();
          setUi('active');
          setActiveSince((prev) => prev ?? Date.now());
          remoteStreamRef.current?.getAudioTracks().forEach((t) => {
            t.enabled = true;
          });
          if (remoteStreamRef.current) {
            attachRemoteAudio(remoteAudioRef.current, remoteStreamRef.current);
          }
        }
      };

      pc.oniceconnectionstatechange = () => {
        const ice = pc.iceConnectionState;
        if (ice === 'connected' || ice === 'completed') {
          stopRingback();
          setUi('active');
          setActiveSince((prev) => prev ?? Date.now());
          if (remoteStreamRef.current) {
            attachRemoteAudio(remoteAudioRef.current, remoteStreamRef.current);
          }
        }
      };
    },
    [stopRingback, ticketId],
  );

  const getMic = useCallback(async () => {
    if (localStreamRef.current) return localStreamRef.current;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
    localStreamRef.current = stream;
    return stream;
  }, []);

  /** Caller: add local track before createOffer. */
  const ensurePcAsCaller = useCallback(async () => {
    if (pcRef.current) return pcRef.current;
    const stream = await getMic();
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    wirePc(pc);
    const audioTrack = stream.getAudioTracks()[0];
    if (audioTrack) {
      pc.addTrack(audioTrack, stream);
    } else {
      pc.addTransceiver('audio', { direction: 'sendrecv' });
    }
    pcRef.current = pc;
    return pc;
  }, [getMic, wirePc]);

  /**
   * Callee: create PC without local m-line first, setRemoteDescription(offer),
   * then addTrack so we reuse the offer's audio transceiver (avoids silent one-way).
   */
  const ensurePcAsCallee = useCallback(async () => {
    if (pcRef.current) return pcRef.current;
    await getMic();
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    wirePc(pc);
    pcRef.current = pc;
    return pc;
  }, [getMic, wirePc]);

  const attachLocalToAnswer = useCallback(async (pc: RTCPeerConnection) => {
    const stream = await getMic();
    const audioTrack = stream.getAudioTracks()[0];
    if (!audioTrack) return;

    const audioTx =
      pc.getTransceivers().find((t) => t.receiver?.track?.kind === 'audio') ||
      pc.getTransceivers().find((t) => !t.sender?.track) ||
      pc.getTransceivers()[0];

    if (audioTx) {
      await audioTx.sender.replaceTrack(audioTrack);
      try {
        audioTx.direction = 'sendrecv';
      } catch {
        /* older browsers */
      }
    } else {
      pc.addTrack(audioTrack, stream);
    }
  }, [getMic]);

  const addIceSafe = useCallback(
    async (pc: RTCPeerConnection, ice: RTCIceCandidateInit) => {
      if (!ice.candidate) return;
      if (seenIceRef.current.has(ice.candidate)) return;
      seenIceRef.current.add(ice.candidate);
      if (!pc.remoteDescription) {
        pendingIceRef.current.push(ice);
        return;
      }
      try {
        await pc.addIceCandidate(ice);
      } catch {
        /* ignore */
      }
    },
    [],
  );

  const startCall = useCallback(async () => {
    if (!enabled || !ticketId) return;
    setError(null);
    setUi('calling');
    makingOfferRef.current = true;
    appliedAnswerRef.current = false;
    appliedOfferRef.current = false;
    seenIceRef.current.clear();
    pendingIceRef.current = [];
    try {
      await unlockAudioPlayback();
      // Clear any stuck in-memory session before inviting (refresh leftovers).
      try {
        await signalRef.current({ action: 'hangup' });
      } catch {
        /* ignore */
      }
      cleanup();
      makingOfferRef.current = true;
      stopRingback();
      ringbackRef.current = startRingtoneLoop();
      const pc = await ensurePcAsCaller();
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      const sdp = pc.localDescription;
      if (!sdp?.sdp) throw new Error('Could not create offer');
      await signalRef.current({
        action: 'invite',
        sdp: { type: sdp.type, sdp: sdp.sdp },
      });
    } catch (err) {
      cleanup();
      setUi('idle');
      setError(err instanceof Error ? err.message : 'Could not start call');
    }
  }, [cleanup, enabled, ensurePcAsCaller, stopRingback, ticketId]);

  const acceptCall = useCallback(async () => {
    if (!enabled || !ticketId || !remoteCall?.offer) return;
    setError(null);
    setUi('connecting');
    stopRingback();
    try {
      // Must unlock + play from the Pick up click (user gesture) before await gaps.
      await unlockAudioPlayback();
      if (remoteAudioRef.current) {
        remoteAudioRef.current.muted = false;
        remoteAudioRef.current.volume = 1;
        void remoteAudioRef.current.play().catch(() => undefined);
      }

      const pc = await ensurePcAsCallee();
      if (!appliedOfferRef.current) {
        await pc.setRemoteDescription(remoteCall.offer as RTCSessionDescriptionInit);
        appliedOfferRef.current = true;
        await attachLocalToAnswer(pc);
        await flushPendingIce(pc);
      }
      for (const ice of remoteCall.ice || []) {
        await addIceSafe(pc, ice);
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const sdp = pc.localDescription;
      if (!sdp?.sdp) throw new Error('Could not create answer');
      await signalRef.current({
        action: 'accept',
        sdp: { type: sdp.type, sdp: sdp.sdp },
      });
      if (remoteStreamRef.current) {
        attachRemoteAudio(remoteAudioRef.current, remoteStreamRef.current);
      }
      setUi('active');
      setActiveSince((prev) => prev ?? Date.now());
    } catch (err) {
      cleanup();
      setUi('idle');
      setActiveSince(null);
      setError(err instanceof Error ? err.message : 'Could not accept call');
      void signalRef.current({ action: 'reject' });
    }
  }, [
    addIceSafe,
    attachLocalToAnswer,
    cleanup,
    enabled,
    ensurePcAsCallee,
    flushPendingIce,
    remoteCall,
    stopRingback,
    ticketId,
  ]);

  const hangup = useCallback(async () => {
    try {
      await signalRef.current({ action: 'hangup' });
    } catch {
      /* ignore */
    }
    hangupKeepaliveRef.current?.();
    cleanup();
    setError(null);
    setUi('idle');
    setActiveSince(null);
    setMuted(false);
  }, [cleanup]);

  const rejectCall = useCallback(async () => {
    try {
      await signalRef.current({ action: 'reject' });
    } catch {
      /* ignore */
    }
    cleanup();
    setUi('idle');
    setActiveSince(null);
  }, [cleanup]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !muted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  }, [muted]);

  useEffect(() => {
    if (!enabled || !ticketId) return;
    const call = remoteCall;

    if (call?.status === 'ended') {
      if (ui !== 'idle' && ui !== 'ended') {
        cleanup();
        setError(null);
        setUi('ended');
        window.setTimeout(() => setUi('idle'), 1500);
      }
      return;
    }

    if (!call || call.status === 'idle') {
      if (ui === 'incoming' || ui === 'connecting' || ui === 'active' || ui === 'calling') {
        cleanup();
        setError(null);
        setUi('idle');
      }
      return;
    }

    if (call.status === 'ringing' && call.role === 'callee') {
      if (ui === 'idle' || ui === 'ended') setUi('incoming');
    }

    void (async () => {
      if (
        call.status === 'active' &&
        call.answer &&
        (makingOfferRef.current || call.role === 'caller') &&
        !appliedAnswerRef.current
      ) {
        try {
          const peer = pcRef.current || (await ensurePcAsCaller());
          await peer.setRemoteDescription(call.answer as RTCSessionDescriptionInit);
          appliedAnswerRef.current = true;
          makingOfferRef.current = true;
          await flushPendingIce(peer);
          stopRingback();
          setUi('active');
          setActiveSince((prev) => prev ?? Date.now());
          if (remoteStreamRef.current) {
            attachRemoteAudio(remoteAudioRef.current, remoteStreamRef.current);
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Call connect failed');
        }
      }

      const peer = pcRef.current;
      if (!peer) return;
      for (const ice of call.ice || []) {
        await addIceSafe(peer, ice);
      }
    })();
  }, [
    addIceSafe,
    cleanup,
    enabled,
    ensurePcAsCaller,
    flushPendingIce,
    remoteCall,
    stopRingback,
    ticketId,
    ui,
  ]);

  useEffect(() => {
    if (!enabled) {
      cleanup();
      setUi('idle');
    }
  }, [cleanup, enabled]);

  useEffect(() => {
    return () => {
      cleanup();
    };
  }, [cleanup, ticketId]);

  // Keep trying to play remote audio while on call (autoplay policies).
  useEffect(() => {
    if (ui !== 'active' && ui !== 'connecting') return;
    const id = window.setInterval(() => {
      const el = remoteAudioRef.current;
      const stream = remoteStreamRef.current;
      if (el && stream) attachRemoteAudio(el, stream);
    }, 800);
    return () => window.clearInterval(id);
  }, [ui]);

  // Stop ringback once connected / left calling.
  useEffect(() => {
    if (ui !== 'calling') stopRingback();
  }, [stopRingback, ui]);

  // Heartbeat so the other side drops the call if we refresh / go offline.
  useEffect(() => {
    if (!enabled || !ticketId || !inCallUi(ui)) return;
    const beat = () => {
      void signalRef.current({ action: 'heartbeat' }).catch(() => undefined);
    };
    beat();
    const id = window.setInterval(beat, 2500);
    return () => window.clearInterval(id);
  }, [enabled, ticketId, ui]);

  // Refresh / tab close → end call for both sides immediately.
  useEffect(() => {
    const leave = () => {
      if (!ticketIdRef.current || !inCallUi(uiRef.current)) return;
      hangupKeepaliveRef.current?.();
    };
    window.addEventListener('pagehide', leave);
    window.addEventListener('beforeunload', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('beforeunload', leave);
    };
  }, []);

  useEffect(() => {
    if (ui === 'active' || ui === 'connecting') return;
    setActiveSince(null);
  }, [ui]);

  return {
    ui,
    error,
    muted,
    activeSince,
    remoteAudioRef,
    startCall,
    acceptCall,
    rejectCall,
    hangup,
    toggleMute,
  };
}
