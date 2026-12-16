import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { TicketAudioCall } from '../support/TicketAudioCall';
import type { TicketCallSignal, TicketCallState } from '../support/ticketCallTypes';
import {
  getPeerCall,
  hangupPeerCallKeepalive,
  signalPeerCall,
} from '../support/staffSupportApi';
import { useTicketAudioCall } from '../support/useTicketAudioCall';

type Props = {
  calleeUserId: string;
  calleeName: string;
  onClose: () => void;
};

/**
 * Outbound staff↔staff call started from Employees list.
 */
export function EmployeePeerCall({ calleeUserId, calleeName, onClose }: Props) {
  const { user } = useAuth();
  const [remoteCall, setRemoteCall] = useState<TicketCallState | null>(null);
  const callIdRef = useRef<string | null>(null);
  const pendingIceRef = useRef<TicketCallSignal[]>([]);
  // Stable channel key so WebRTC PC is not torn down when server assigns callId.
  const channelKey = `peer-out-${calleeUserId}`;

  const audioCall = useTicketAudioCall({
    enabled: Boolean(user && calleeUserId),
    ticketId: channelKey,
    party: 'staff',
    remoteCall,
    signal: async (payload) => {
      // ICE can fire before invite returns a callId — queue until we have one.
      if (payload.action === 'ice' && !callIdRef.current) {
        pendingIceRef.current.push(payload);
        return;
      }

      const res = await signalPeerCall({
        ...payload,
        callId: callIdRef.current || undefined,
        calleeUserId: payload.action === 'invite' ? calleeUserId : undefined,
      });

      if (res?.call?.ticketId) {
        callIdRef.current = res.call.ticketId;
        setRemoteCall(res.call);

        const queued = pendingIceRef.current.splice(0);
        for (const icePayload of queued) {
          try {
            await signalPeerCall({
              ...icePayload,
              callId: callIdRef.current,
            });
          } catch {
            /* ignore stale ICE */
          }
        }
      }
      return res;
    },
    hangupKeepalive: () => {
      if (callIdRef.current) hangupPeerCallKeepalive(callIdRef.current);
    },
  });

  useEffect(() => {
    const id = callIdRef.current;
    if (!id) return;
    let cancelled = false;
    const tick = async () => {
      const cid = callIdRef.current;
      if (!cid) return;
      try {
        const res = await getPeerCall(cid);
        if (cancelled || !res.call) return;
        setRemoteCall(res.call);
        if (res.call.status === 'idle' || res.call.status === 'ended') {
          window.setTimeout(() => onClose(), 800);
        }
      } catch {
        /* ignore */
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 900);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [remoteCall?.ticketId, onClose]);

  useEffect(() => {
    if (audioCall.ui !== 'idle') return;
    void audioCall.startCall();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start once on mount
  }, []);

  if (!user) return null;

  const statusLabel =
    audioCall.ui === 'active'
      ? 'On call'
      : audioCall.ui === 'connecting'
        ? 'Connecting…'
        : audioCall.ui === 'ended'
          ? 'Call ended'
          : 'Calling…';

  return (
    <div className="tk-incoming-overlay" role="dialog" aria-label="Calling employee">
      <div className="tk-incoming-card">
        <div className="tk-incoming-pulse" aria-hidden />
        <div className="tk-incoming-meta">
          <div className="tk-mono text-[var(--accent)]">Team call</div>
          <h3 className="tk-incoming-caller">{calleeName}</h3>
          <p className="tk-incoming-calling">{statusLabel}</p>
          <p className="tk-incoming-ticket-title">
            Free browser audio · no third-party call app
          </p>
        </div>
        <TicketAudioCall
          ui={audioCall.ui === 'idle' ? 'calling' : audioCall.ui}
          error={audioCall.error}
          muted={audioCall.muted}
          activeSince={audioCall.activeSince}
          hasRemoteAudio={audioCall.hasRemoteAudio}
          peerName={calleeName}
          peerTitle="Employee"
          hideIdleButton
          remoteAudioRef={audioCall.remoteAudioRef}
          onCall={() => undefined}
          onAccept={() => undefined}
          onReject={() => {
            void audioCall.hangup();
            onClose();
          }}
          onHangup={() => {
            void audioCall.hangup();
            onClose();
          }}
          onToggleMute={audioCall.toggleMute}
        />
      </div>
    </div>
  );
}
