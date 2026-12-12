import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import {
  fetchGuestIncomingCalls,
  getGuestTicket,
  signalGuestTicketCall,
} from './guestApi';
import { loadGuestSession } from './guestSession';
import { TicketAudioCall } from './TicketAudioCall';
import type { TicketCallState } from './ticketCallTypes';
import { useTicketAudioCall } from './useTicketAudioCall';

function playRingtone(ctx: AudioContext) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = 880;
  gain.gain.value = 0.05;
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.18);
  window.setTimeout(() => {
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.value = 660;
    gain2.gain.value = 0.05;
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start();
    osc2.stop(ctx.currentTime + 0.22);
  }, 220);
}

/**
 * Global ring for ticket creator on public Support Desk pages (before tech team login).
 * Works on /, /open, /create, /help when guest OTP session is present.
 */
export function IncomingGuestCallOverlay() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [incoming, setIncoming] = useState<TicketCallState | null>(null);
  const [remoteCall, setRemoteCall] = useState<TicketCallState | null>(null);
  const [guestToken, setGuestToken] = useState<string | null>(null);
  const ringCtxRef = useRef<AudioContext | null>(null);
  const ringTimerRef = useRef<number | null>(null);

  const isPublicSupport =
    pathname === '/' ||
    pathname === '/open' ||
    pathname === '/create' ||
    pathname === '/help' ||
    pathname.startsWith('/support');

  useEffect(() => {
    if (user || !isPublicSupport) {
      setGuestToken(null);
      return;
    }
    const sync = () => {
      const session = loadGuestSession();
      setGuestToken(session?.guestToken || null);
    };
    sync();
    const id = window.setInterval(sync, 2000);
    return () => window.clearInterval(id);
  }, [isPublicSupport, user, pathname]);

  const poll = useCallback(async () => {
    if (!guestToken || user || !isPublicSupport) return;
    try {
      const res = await fetchGuestIncomingCalls(guestToken);
      const next = res.calls?.[0] || null;
      setIncoming(next);
      if (next?.ticketId) {
        setRemoteCall((prev) => {
          if (prev && prev.ticketId === next.ticketId && prev.status === 'active') return prev;
          return next;
        });
      }
    } catch {
      /* ignore */
    }
  }, [guestToken, isPublicSupport, user]);

  useEffect(() => {
    if (!guestToken || user || !isPublicSupport) return;
    void poll();
    const id = window.setInterval(() => void poll(), 1000);
    return () => window.clearInterval(id);
  }, [guestToken, isPublicSupport, poll, user]);

  useEffect(() => {
    const ticketId = remoteCall?.ticketId || incoming?.ticketId;
    if (!ticketId || !guestToken) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const ticket = await getGuestTicket(guestToken, ticketId);
        if (cancelled || !ticket.call) return;
        setRemoteCall(ticket.call);
        if (ticket.call.status === 'idle' || ticket.call.status === 'ended') {
          setIncoming(null);
        }
      } catch {
        /* ignore */
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 900);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [guestToken, incoming?.ticketId, remoteCall?.ticketId, remoteCall?.status]);

  const ticketId = remoteCall?.ticketId || incoming?.ticketId || null;

  const audioCall = useTicketAudioCall({
    enabled: Boolean(guestToken && ticketId && (incoming || remoteCall)),
    ticketId,
    party: 'guest',
    remoteCall,
    signal: async (payload) => {
      if (!ticketId || !guestToken) return;
      const res = await signalGuestTicketCall(guestToken, ticketId, payload);
      if (res?.call) setRemoteCall(res.call);
      return res;
    },
  });

  useEffect(() => {
    const ringing = audioCall.ui === 'incoming' || incoming?.status === 'ringing';
    if (!ringing) {
      if (ringTimerRef.current) window.clearInterval(ringTimerRef.current);
      ringTimerRef.current = null;
      return;
    }
    try {
      ringCtxRef.current = ringCtxRef.current || new AudioContext();
      const ctx = ringCtxRef.current;
      playRingtone(ctx);
      ringTimerRef.current = window.setInterval(() => playRingtone(ctx), 1600);
    } catch {
      /* blocked until gesture */
    }
    return () => {
      if (ringTimerRef.current) window.clearInterval(ringTimerRef.current);
      ringTimerRef.current = null;
    };
  }, [audioCall.ui, incoming?.status]);

  if (user || !isPublicSupport || !guestToken) return null;
  if (!incoming && audioCall.ui === 'idle') return null;
  if (!ticketId) return null;

  const show =
    audioCall.ui === 'incoming' ||
    audioCall.ui === 'connecting' ||
    audioCall.ui === 'active' ||
    incoming?.status === 'ringing';

  if (!show) return null;

  return (
    <div className="tk-incoming-overlay" role="dialog" aria-label="Incoming support call">
      <div className="tk-incoming-card">
        <div className="tk-incoming-pulse" aria-hidden />
        <div className="tk-incoming-meta">
          <div className="tk-mono text-[var(--accent)]">
            {incoming?.ticketNumber || remoteCall?.ticketNumber || 'Support call'}
          </div>
          <h3 className="tk-incoming-caller">
            {incoming?.callerName || remoteCall?.callerName || 'Support team'}
          </h3>
          <p className="tk-incoming-calling">
            {incoming?.callerTitle || remoteCall?.callerTitle || 'Support'}
            {' · '}
            Calling
          </p>
          <p className="tk-incoming-ticket-title">
            {incoming?.title || remoteCall?.title || 'Incoming audio call'}
          </p>
        </div>
        <TicketAudioCall
          ui={audioCall.ui === 'idle' && incoming ? 'incoming' : audioCall.ui}
          error={audioCall.error}
          muted={audioCall.muted}
          peerName={incoming?.callerName || remoteCall?.callerName}
          peerTitle={incoming?.callerTitle || remoteCall?.callerTitle}
          hideIdleButton
          remoteAudioRef={audioCall.remoteAudioRef}
          onCall={() => undefined}
          onAccept={() => void audioCall.acceptCall()}
          onReject={() => {
            void audioCall.rejectCall();
            setIncoming(null);
            setRemoteCall(null);
          }}
          onHangup={() => {
            void audioCall.hangup();
            setIncoming(null);
            setRemoteCall(null);
          }}
          onToggleMute={audioCall.toggleMute}
        />
      </div>
    </div>
  );
}
