import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { TicketAudioCall } from './TicketAudioCall';
import type { TicketCallState } from './ticketCallTypes';
import { signalSupportTicketCall } from './staffSupportApi';
import { useTicketAudioCall } from './useTicketAudioCall';

type IncomingResponse = { calls: TicketCallState[] };

function playRingtone(ctx: AudioContext) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = 880;
  gain.gain.value = 0.04;
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.18);
  window.setTimeout(() => {
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.value = 660;
    gain2.gain.value = 0.04;
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start();
    osc2.stop(ctx.currentTime + 0.22);
  }, 220);
}

/**
 * Global ring for the assigned employee — works even if ticket drawer is closed.
 */
export function IncomingStaffCallOverlay() {
  const { user, hasPermission } = useAuth();
  const canTickets = hasPermission('tickets.read');
  const [incoming, setIncoming] = useState<TicketCallState | null>(null);
  const [remoteCall, setRemoteCall] = useState<TicketCallState | null>(null);
  const ringCtxRef = useRef<AudioContext | null>(null);
  const ringTimerRef = useRef<number | null>(null);

  const poll = useCallback(async () => {
    if (!user || !canTickets) return;
    try {
      const res = await api<IncomingResponse>('/support/calls/incoming');
      const next = res.calls?.[0] || null;
      setIncoming(next);
      if (next?.ticketId) {
        setRemoteCall((prev) => {
          if (prev && prev.ticketId === next.ticketId && prev.status === 'active') return prev;
          return next;
        });
      } else {
        setRemoteCall((prev) =>
          prev && (prev.status === 'active' || prev.status === 'ringing') ? prev : null,
        );
      }
    } catch {
      /* ignore */
    }
  }, [canTickets, user]);

  useEffect(() => {
    if (!user || !canTickets) return;
    void poll();
    const id = window.setInterval(() => void poll(), 1000);
    return () => window.clearInterval(id);
  }, [canTickets, poll, user]);

  // Keep polling call state on the active ticket while ringing/in-call from overlay.
  useEffect(() => {
    const ticketId = remoteCall?.ticketId || incoming?.ticketId;
    if (!ticketId) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const ticket = await api<{ call?: TicketCallState }>(`/support/tickets/${ticketId}`);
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
  }, [incoming?.ticketId, remoteCall?.ticketId, remoteCall?.status]);

  const ticketId = remoteCall?.ticketId || incoming?.ticketId || null;

  const audioCall = useTicketAudioCall({
    enabled: Boolean(ticketId && (incoming || remoteCall)),
    ticketId,
    party: 'staff',
    remoteCall,
    signal: async (payload) => {
      if (!ticketId) return;
      const res = await signalSupportTicketCall(ticketId, payload);
      if (res?.call) setRemoteCall(res.call);
      return res;
    },
  });

  // Ringtone while incoming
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
      /* autoplay / AudioContext may be blocked until gesture */
    }
    return () => {
      if (ringTimerRef.current) window.clearInterval(ringTimerRef.current);
      ringTimerRef.current = null;
    };
  }, [audioCall.ui, incoming?.status]);

  if (!user || !canTickets) return null;
  if (!incoming && audioCall.ui === 'idle') return null;
  if (!ticketId) return null;

  const show =
    audioCall.ui === 'incoming' ||
    audioCall.ui === 'connecting' ||
    audioCall.ui === 'active' ||
    incoming?.status === 'ringing';

  if (!show) return null;

  return (
    <div className="tk-incoming-overlay" role="dialog" aria-label="Incoming ticket call">
      <div className="tk-incoming-card">
        <div className="tk-incoming-pulse" aria-hidden />
        <div className="tk-incoming-meta">
          <div className="tk-mono text-[var(--accent)]">
            {incoming?.ticketNumber || remoteCall?.ticketNumber || 'Ticket call'}
          </div>
          <h3 className="tk-incoming-caller">
            {incoming?.callerName || remoteCall?.callerName || 'Caller'}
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
