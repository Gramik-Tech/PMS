import { useCallback, useEffect, useRef, useState } from 'react';
import type { TicketCallParty, TicketCallSignal, TicketCallState } from './ticketCallTypes';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

type Options = {
  enabled: boolean;
  ticketId: string | null | undefined;
  party: TicketCallParty;
  /** Latest call snapshot from ticket poll (includes drained ICE). */
  remoteCall: TicketCallState | null | undefined;
  signal: (payload: TicketCallSignal) => Promise<{ call?: TicketCallState } | void>;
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
}: Options) {
  const [ui, setUi] = useState<LocalCallUi>('idle');
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const makingOfferRef = useRef(false);
  const appliedAnswerRef = useRef(false);
  const appliedOfferRef = useRef(false);
  const seenIceRef = useRef(new Set<string>());
  const signalRef = useRef(signal);
  signalRef.current = signal;

  const cleanup = useCallback(() => {
    makingOfferRef.current = false;
    appliedAnswerRef.current = false;
    appliedOfferRef.current = false;
    seenIceRef.current.clear();
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }
  }, []);

  const ensurePc = useCallback(async () => {
    if (pcRef.current) return pcRef.current;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    localStreamRef.current = stream;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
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
      const el = remoteAudioRef.current;
      if (!el) return;
      el.srcObject = ev.streams[0] || new MediaStream([ev.track]);
      void el.play().catch(() => undefined);
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'connected') setUi('active');
      if (st === 'failed' || st === 'disconnected' || st === 'closed') {
        /* remote hangup handled via signal */
      }
    };
    pcRef.current = pc;
    return pc;
  }, [ticketId]);

  const startCall = useCallback(async () => {
    if (!enabled || !ticketId) return;
    setError(null);
    setUi('calling');
    makingOfferRef.current = true;
    try {
      const pc = await ensurePc();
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
  }, [cleanup, enabled, ensurePc, ticketId]);

  const acceptCall = useCallback(async () => {
    if (!enabled || !ticketId || !remoteCall?.offer) return;
    setError(null);
    setUi('connecting');
    try {
      const pc = await ensurePc();
      if (!appliedOfferRef.current) {
        await pc.setRemoteDescription(remoteCall.offer as RTCSessionDescriptionInit);
        appliedOfferRef.current = true;
      }
      for (const ice of remoteCall.ice || []) {
        if (!ice.candidate || seenIceRef.current.has(ice.candidate)) continue;
        seenIceRef.current.add(ice.candidate);
        try {
          await pc.addIceCandidate(ice);
        } catch {
          /* ignore */
        }
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const sdp = pc.localDescription;
      if (!sdp?.sdp) throw new Error('Could not create answer');
      await signalRef.current({
        action: 'accept',
        sdp: { type: sdp.type, sdp: sdp.sdp },
      });
      setUi('active');
    } catch (err) {
      cleanup();
      setUi('idle');
      setError(err instanceof Error ? err.message : 'Could not accept call');
      void signalRef.current({ action: 'reject' });
    }
  }, [cleanup, enabled, ensurePc, remoteCall, ticketId]);

  const hangup = useCallback(async () => {
    try {
      await signalRef.current({ action: 'hangup' });
    } catch {
      /* ignore */
    }
    cleanup();
    setUi('idle');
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

  // React to remote signaling from ticket poll.
  useEffect(() => {
    if (!enabled || !ticketId) return;
    const call = remoteCall;

    if (call?.status === 'ended') {
      if (ui !== 'idle' && ui !== 'ended') {
        cleanup();
        setUi('ended');
        window.setTimeout(() => setUi('idle'), 1500);
      }
      return;
    }

    if (!call || call.status === 'idle') {
      // Keep local "calling" while invite is in flight; only clear active/incoming.
      if (ui === 'incoming' || ui === 'connecting' || ui === 'active') {
        cleanup();
        setUi('idle');
      }
      return;
    }

    if (call.status === 'ringing' && call.role === 'callee') {
      if (ui === 'idle' || ui === 'ended') setUi('incoming');
    }

    void (async () => {
      // Caller: apply answer once call becomes active
      if (
        call.status === 'active' &&
        call.answer &&
        (makingOfferRef.current || call.role === 'caller') &&
        !appliedAnswerRef.current
      ) {
        try {
          const peer = pcRef.current || (await ensurePc());
          await peer.setRemoteDescription(call.answer as RTCSessionDescriptionInit);
          appliedAnswerRef.current = true;
          makingOfferRef.current = true;
          setUi('active');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Call connect failed');
        }
      }

      const peer = pcRef.current;
      if (!peer) return;
      for (const ice of call.ice || []) {
        if (!ice.candidate || seenIceRef.current.has(ice.candidate)) continue;
        seenIceRef.current.add(ice.candidate);
        try {
          await peer.addIceCandidate(ice);
        } catch {
          /* ignore early ICE */
        }
      }
    })();
  }, [cleanup, enabled, ensurePc, remoteCall, ticketId, ui]);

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

  return {
    ui,
    error,
    muted,
    remoteAudioRef,
    startCall,
    acceptCall,
    rejectCall,
    hangup,
    toggleMute,
  };
}
