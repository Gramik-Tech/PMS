import { useEffect, useState, type RefObject } from 'react';
import type { LocalCallUi } from './useTicketAudioCall';

type Props = {
  ui: LocalCallUi;
  error: string | null;
  muted: boolean;
  activeSince?: number | null;
  hasRemoteAudio?: boolean;
  peerName?: string | null;
  peerTitle?: string | null;
  hideIdleButton?: boolean;
  remoteAudioRef: RefObject<HTMLAudioElement | null>;
  onCall: () => void;
  onAccept: () => void;
  onReject: () => void;
  onHangup: () => void;
  onToggleMute: () => void;
};

function formatCallTimer(totalSec: number) {
  const s = Math.max(0, Math.floor(totalSec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function TicketAudioCall({
  ui,
  error,
  muted,
  activeSince = null,
  hasRemoteAudio = false,
  peerName,
  peerTitle,
  hideIdleButton,
  remoteAudioRef,
  onCall,
  onAccept,
  onReject,
  onHangup,
  onToggleMute,
}: Props) {
  const busy = ui === 'calling' || ui === 'connecting' || ui === 'active' || ui === 'incoming';
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (ui !== 'active' || !activeSince) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [ui, activeSince]);

  const elapsedLabel =
    ui === 'active' && activeSince
      ? formatCallTimer((now - activeSince) / 1000)
      : null;

  return (
    <div className={`tk-call${busy ? ' is-busy' : ''}`}>
      <audio ref={remoteAudioRef} autoPlay playsInline />
      {ui === 'incoming' ? (
        <div className="tk-call-banner is-incoming">
          <div>
            <strong className="tk-call-caller-name">{peerName || 'Support'}</strong>
            <div className="tk-call-sub">
              {peerTitle ? `${peerTitle} · Calling` : 'Calling…'}
            </div>
          </div>
          <div className="tk-call-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={onAccept}>
              Pick up
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onReject}>
              Decline
            </button>
          </div>
        </div>
      ) : null}

      {ui === 'calling' || ui === 'connecting' || ui === 'active' ? (
        <div className={`tk-call-banner${ui === 'active' ? ' is-active' : ''}`}>
          <div>
            <strong>
              {ui === 'active'
                ? 'On call'
                : ui === 'connecting'
                  ? 'Connecting…'
                  : 'Calling…'}
            </strong>
            {elapsedLabel ? (
              <div className="tk-call-timer" aria-live="polite">
                {elapsedLabel}
              </div>
            ) : (
              <div className="tk-call-sub">
                {ui === 'connecting'
                  ? 'Connecting audio…'
                  : 'Free audio · peer-to-peer · no third-party call app'}
              </div>
            )}
            {ui === 'active' && !hasRemoteAudio ? (
              <div className="tk-call-sub">Waiting for other side mic…</div>
            ) : null}
          </div>
          <div className="tk-call-actions">
            {ui === 'active' || ui === 'connecting' ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onToggleMute}>
                {muted ? 'Unmute' : 'Mute'}
              </button>
            ) : null}
            <button type="button" className="btn btn-ghost btn-sm tk-call-end" onClick={onHangup}>
              End
            </button>
          </div>
        </div>
      ) : null}

      {ui === 'ended' ? <div className="tk-call-note">Call ended</div> : null}
      {error ? (
        <div className="tk-call-error">
          <span>{error}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onHangup}>
            Clear call
          </button>
        </div>
      ) : null}

      {!hideIdleButton && (ui === 'idle' || ui === 'ended') ? (
        <button type="button" className="tk-call-btn" onClick={onCall}>
          <span className="tk-call-btn-icon" aria-hidden>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
              <path
                d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2a1.2 1.2 0 0 1 1.2-.3c1.3.4 2.7.7 4.1.7a1.2 1.2 0 0 1 1.2 1.2V20a1.2 1.2 0 0 1-1.2 1.2C11.4 21.2 2.8 12.6 2.8 2.8A1.2 1.2 0 0 1 4 1.6h3.2A1.2 1.2 0 0 1 8.4 2.8c0 1.4.2 2.8.7 4.1a1.2 1.2 0 0 1-.3 1.2L6.6 10.8Z"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          Audio call
        </button>
      ) : null}
    </div>
  );
}
