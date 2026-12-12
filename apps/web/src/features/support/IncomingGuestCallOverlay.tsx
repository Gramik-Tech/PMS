import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import {
  fetchGuestIncomingCalls,
  getGuestTicket,
  hangupGuestTicketCallKeepalive,
  signalGuestTicketCall,
} from './guestApi';
import { loadGuestSession } from './guestSession';
import { startRingtoneLoop, unlockAudioPlayback, type RingtoneHandle } from './callAudio';
import { TicketAudioCall } from './TicketAudioCall';
import type { TicketCallState } from './ticketCallTypes';
import { useTicketAudioCall } from './useTicketAudioCall';

/**
 * Global ring for ticket creator on public Support Desk pages (before tech team login).
 */
export function IncomingGuestCallOverlay() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [incoming, setIncoming] = useState<TicketCallState | null>(null);
  const [remoteCall, setRemoteCall] = useState<TicketCallState | null>(null);
  const [guestToken, setGuestToken] = useState<string | null>(null);
  const [soundArmed, setSoundArmed] = useState(false);
  const ringRef = useRef<RingtoneHandle | null>(null);

  const isPublicSupport =
    pathname === '/' ||
    pathname === '/open' ||
    pathname === '/create' ||
    pathname === '/help' ||
    pathname.startsWith('/support');

  // Arm audio on first user gesture anywhere on public pages (needed for ring).
  useEffect(() => {
    if (user || !isPublicSupport) return;
    const arm = () => {
      void unlockAudioPlayback().then(() => setSoundArmed(true));
      window.removeEventListener('pointerdown', arm);
      window.removeEventListener('keydown', arm);
      window.removeEventListener('touchstart', arm);
    };
    window.addEventListener('pointerdown', arm, { once: true });
    window.addEventListener('keydown', arm, { once: true });
    window.addEventListener('touchstart', arm, { once: true });
    return () => {
      window.removeEventListener('pointerdown', arm);
      window.removeEventListener('keydown', arm);
      window.removeEventListener('touchstart', arm);
    };
  }, [isPublicSupport, user]);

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
      } else if (!remoteCall || remoteCall.status === 'ringing') {
        setRemoteCall(null);
      }
    } catch {
      /* ignore */
    }
  }, [guestToken, isPublicSupport, remoteCall, user]);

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
    hangupKeepalive: () => {
      if (ticketId && guestToken) hangupGuestTicketCallKeepalive(guestToken, ticketId);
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
    ringRef.current?.stop();
    ringRef.current = startRingtoneLoop();
    return () => {
      ringRef.current?.stop();
      ringRef.current = null;
    };
  }, [isRinging, soundArmed]);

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
          {!soundArmed ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ marginTop: 8 }}
              onClick={() => {
                void unlockAudioPlayback().then(() => setSoundArmed(true));
              }}
            >
              Enable ring sound
            </button>
          ) : null}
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
