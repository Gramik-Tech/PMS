import {
  FormEvent,
  KeyboardEvent,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
} from 'react';

const OTP_LEN = 6;
const RESEND_SECONDS = 60;

type Props = {
  mode: 'create' | 'track';
  email: string;
  onEmailChange: (email: string) => void;
  otp: string;
  onOtpChange: (otp: string) => void;
  otpSent: boolean;
  busy: boolean;
  devOtp?: string | null;
  onSendOtp: () => Promise<void> | void;
  onVerify: () => Promise<void> | void;
  onChangeEmail: () => void;
};

export function EmailOtpCard({
  mode,
  email,
  onEmailChange,
  otp,
  onOtpChange,
  otpSent,
  busy,
  devOtp,
  onSendOtp,
  onVerify,
  onChangeEmail,
}: Props) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!otpSent) {
      setSecondsLeft(0);
      return;
    }
    setSecondsLeft(RESEND_SECONDS);
  }, [otpSent, email]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [secondsLeft]);

  const digits = Array.from({ length: OTP_LEN }, (_, i) => otp[i] || '');

  function setDigitAt(index: number, value: string) {
    const next = digits.map((d, i) => (i === index ? value : d));
    onOtpChange(next.join('').slice(0, OTP_LEN));
  }

  function handleDigitChange(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      setDigitAt(index, '');
      return;
    }
    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, OTP_LEN - index).split('');
      const next = [...digits];
      chars.forEach((ch, offset) => {
        next[index + offset] = ch;
      });
      onOtpChange(next.join('').slice(0, OTP_LEN));
      const focusAt = Math.min(index + chars.length, OTP_LEN - 1);
      inputsRef.current[focusAt]?.focus();
      return;
    }
    setDigitAt(index, cleaned);
    if (index < OTP_LEN - 1) inputsRef.current[index + 1]?.focus();
  }

  function handleKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
      setDigitAt(index - 1, '');
    }
    if (e.key === 'ArrowLeft' && index > 0) inputsRef.current[index - 1]?.focus();
    if (e.key === 'ArrowRight' && index < OTP_LEN - 1) inputsRef.current[index + 1]?.focus();
  }

  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LEN);
    if (!pasted) return;
    onOtpChange(pasted);
    inputsRef.current[Math.min(pasted.length, OTP_LEN) - 1]?.focus();
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!otpSent) {
      await onSendOtp();
      return;
    }
    if (otp.length < OTP_LEN) return;
    await onVerify();
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const canResend = otpSent && secondsLeft <= 0 && !busy;

  const subtitle =
    mode === 'create'
      ? 'Enter your email address and verify with OTP to create a ticket.'
      : 'Enter your email address and verify with OTP to track your tickets.';

  const ctaLabel = !otpSent
    ? busy
      ? 'Sending OTP…'
      : 'Send OTP'
    : busy
      ? 'Verifying…'
      : mode === 'create'
        ? 'Verify & Continue'
        : 'Verify & Track';

  return (
    <form className="otp-card" onSubmit={onSubmit}>
      <div className="otp-card-head">
        <div className="otp-card-icon" aria-hidden>
          <EnvelopeIcon />
        </div>
        <div>
          <h2>Email &amp; OTP</h2>
          <p>{subtitle}</p>
        </div>
      </div>

      <div className="otp-step">
        <div className="otp-step-badge" aria-hidden>
          1
        </div>
        <div className="otp-step-body">
          <div className="otp-step-label-row">
            <label htmlFor="guest-email" className="otp-step-label">
              Email Address
            </label>
            {otpSent && (
              <button type="button" className="otp-change-email" onClick={onChangeEmail} disabled={busy}>
                Change email
              </button>
            )}
          </div>
          <div className={`otp-email-wrap${otpSent ? ' is-locked' : ''}`}>
            <span className="otp-email-icon" aria-hidden>
              <EnvelopeIcon small />
            </span>
            <input
              id="guest-email"
              className="otp-email-input"
              type="email"
              value={email}
              onChange={(e) => onEmailChange(e.target.value)}
              placeholder="Enter your work email (e.g. name@gramik.in)"
              required
              disabled={otpSent || busy}
              autoFocus={!otpSent}
              autoComplete="email"
            />
          </div>
        </div>
      </div>

      <div className={`otp-step${otpSent ? '' : ' is-disabled'}`}>
        <div className="otp-step-badge" aria-hidden>
          2
        </div>
        <div className="otp-step-body">
          <label className="otp-step-label">Verify with OTP</label>
          <div className="otp-row">
            <div className="otp-boxes" role="group" aria-label="One-time password">
              {digits.map((digit, index) => (
                <input
                  key={index}
                  ref={(el) => {
                    inputsRef.current[index] = el;
                  }}
                  className="otp-box"
                  inputMode="numeric"
                  autoComplete={index === 0 ? 'one-time-code' : 'off'}
                  maxLength={1}
                  value={digit}
                  disabled={!otpSent || busy}
                  onChange={(e) => handleDigitChange(index, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(index, e)}
                  onPaste={handlePaste}
                  aria-label={`Digit ${index + 1}`}
                />
              ))}
            </div>

            <div className="otp-timer-box">
              <span className="otp-timer-clock" aria-hidden>
                <ClockIcon />
              </span>
              <span className="otp-timer-value">{otpSent ? `${mm}:${ss}` : '01:00'}</span>
              <button
                type="button"
                className="otp-resend"
                disabled={!canResend}
                onClick={() => void onSendOtp()}
              >
                Resend OTP
              </button>
            </div>
          </div>

          {devOtp && otpSent && (
            <div className="otp-dev-tip">
              Dev OTP: <strong>{devOtp}</strong>
            </div>
          )}
        </div>
      </div>

      <button
        type="submit"
        className="otp-submit"
        disabled={busy || !email || (otpSent && otp.length < OTP_LEN)}
      >
        <SendIcon />
        <span>{ctaLabel}</span>
      </button>
    </form>
  );
}

function EnvelopeIcon({ small = false }: { small?: boolean }) {
  const size = small ? 18 : 22;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="m4 7 8 6 8-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 8v4.5l3 1.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 11.5 20 4l-5.5 16-3-6.5L4 11.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}
