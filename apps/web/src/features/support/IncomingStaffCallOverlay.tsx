import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { startRingtoneLoop, unlockAudioPlayback, type RingtoneHandle } from './callAudio';
import { TicketAudioCall } from './TicketAudioCall';
import type { TicketCallState } from './ticketCallTypes';
import {
  getPeerCall,
  hangupPeerCallKeepalive,
  hangupSupportTicketCallKeepalive,
  signalPeerCall,
  signalSupportTicketCall,
} from './staffSupportApi';
import { useTicketAudioCall } from './useTicketAudioCall';

type IncomingResponse = { calls: TicketCallState[] };

function isPeerCall(call: TicketCallState | null | undefined) {
  if (!call?.ticketId) return false;
  return call.kind === 'peer' || String(call.ticketId).startsWith('peer_');
}

/**
 * Global ring for assigned ticket calls + Employees list peer calls.
 */
export function IncomingStaffCallOverlay() {
  const { user, hasPermission } = useAuth();
  const canTickets = hasPermission('tickets.read');
  const [incoming, setIncoming] = useState<TicketCallState | null>(null);
  const [remoteCall, setRemoteCall] = useState<TicketCallState | null>(null);
  const ringRef = useRef<RingtoneHandle | null>(null);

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

  const ticketId = remoteCall?.ticketId || incoming?.ticketId || null;
  const peer = isPeerCall(remoteCall) || isPeerCall(incoming);

  useEffect(() => {
    if (!ticketId) return;
    let cancelled = false;
    const tick = async () => {
      try {
        if (peer) {
          const res = await getPeerCall(ticketId);
          if (cancelled || !res.call) return;
          setRemoteCall(res.call);
          if (res.call.status === 'idle' || res.call.status === 'ended') {
            setIncoming(null);
          }
        } else {
          const ticket = await api<{ call?: TicketCallState }>(`/support/tickets/${ticketId}`);
          if (cancelled || !ticket.call) return;
          setRemoteCall(ticket.call);
          if (ticket.call.status === 'idle' || ticket.call.status === 'ended') {
            setIncoming(null);
          }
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
  }, [incoming?.ticketId, peer, remoteCall?.ticketId, remoteCall?.status, ticketId]);

  const audioCall = useTicketAudioCall({
    enabled: Boolean(ticketId && (incoming || remoteCall)),
    ticketId,
    party: 'staff',
    remoteCall,
    signal: async (payload) => {
      if (!ticketId) return;
      if (peer) {
        const res = await signalPeerCall({
          ...payload,
          callId: ticketId,
        });
        if (res?.call) setRemoteCall(res.call);
        return res;
      }
      const res = await signalSupportTicketCall(ticketId, payload);
      if (res?.call) setRemoteCall(res.call);
      return res;
    },
    hangupKeepalive: () => {
      if (!ticketId) return;
      if (peer) hangupPeerCallKeepalive(ticketId);
      else hangupSupportTicketCallKeepalive(ticketId);
    },
  });

  const isRinging =
    (audioCall.ui === 'incoming' || incoming?.status === 'ringing') &&
    audioCall.ui !== 'active' &&
    audioCall.ui !== 'connecting';

  useEffect(() => {
    if (!isRinging) {
      ringRef.current?.stop();
      ringRef.current = null;
      return;
    }
    void unlockAudioPlayback();
    ringRef.current?.stop();
    ringRef.current = startRingtoneLoop();
    return () => {
      ringRef.current?.stop();
      ringRef.current = null;
    };
  }, [isRinging]);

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
    <div className="tk-incoming-overlay" role="dialog" aria-label="Incoming call">
      <div className="tk-incoming-card">
        <div className="tk-incoming-pulse" aria-hidden />
        <div className="tk-incoming-meta">
          <div className="tk-mono text-[var(--accent)]">
            {incoming?.ticketNumber || remoteCall?.ticketNumber || 'Incoming call'}
          </div>
          <h3 className="tk-incoming-caller">
            {incoming?.callerName || remoteCall?.callerName || 'Caller'}
          </h3>
          <p className="tk-incoming-calling">
            {audioCall.ui === 'active'
              ? 'On call'
              : audioCall.ui === 'connecting'
                ? 'Connecting…'
                : `${incoming?.callerTitle || remoteCall?.callerTitle || 'Team'} · Calling`}
          </p>
          <p className="tk-incoming-ticket-title">
            {incoming?.title || remoteCall?.title || 'Incoming audio call'}
          </p>
        </div>
        <TicketAudioCall
          ui={audioCall.ui === 'idle' && incoming ? 'incoming' : audioCall.ui}
          error={audioCall.error}
          muted={audioCall.muted}
          activeSince={audioCall.activeSince}
          hasRemoteAudio={audioCall.hasRemoteAudio}
          peerName={incoming?.callerName || remoteCall?.callerName}
          peerTitle={incoming?.callerTitle || remoteCall?.callerTitle}
          hideIdleButton
          remoteAudioRef={audioCall.remoteAudioRef}
          onCall={() => undefined}
          onAccept={() => {
            ringRef.current?.stop();
            ringRef.current = null;
            void audioCall.acceptCall();
          }}
          onReject={() => {
            ringRef.current?.stop();
            ringRef.current = null;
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
