import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../lib/toast';
import {
  createGuestTicket,
  GuestTicket,
  GuestTicketPriority,
  requestGuestOtp,
  verifyGuestOtp,
} from './guestApi';
import { SupportShell } from './SupportShell';

type Step = 'email' | 'otp' | 'form' | 'done';

export function CreateTicketPage() {
  const { push } = useToast();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [guestToken, setGuestToken] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [requesterName, setRequesterName] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<GuestTicketPriority>('MEDIUM');
  const [created, setCreated] = useState<GuestTicket | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendOtp(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await requestGuestOtp(email, 'CREATE_TICKET');
      setDevOtp(res.devOtp || null);
      setStep('otp');
      push(res.delivered ? 'OTP sent to your email' : 'OTP ready (check console / tip below)');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to send OTP');
    } finally {
      setBusy(false);
    }
  }

  async function confirmOtp(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await verifyGuestOtp(email, 'CREATE_TICKET', otp);
      setGuestToken(res.guestToken);
      setStep('form');
      push('Email verified');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Invalid OTP');
    } finally {
      setBusy(false);
    }
  }

  async function submitTicket(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const ticket = await createGuestTicket(guestToken, {
        title,
        description,
        requesterName: requesterName || undefined,
        priority,
      });
      setCreated(ticket);
      setStep('done');
      push(`Ticket ${ticket.ticketNumber} created`);
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not create ticket');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SupportShell
      title="Create ticket"
      subtitle="Verify your email, then describe the issue."
      backTo="/support"
    >
      {step === 'email' && (
        <form onSubmit={sendOtp} className="space-y-4">
          <Field label="Your email">
            <input
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              required
              autoFocus
            />
          </Field>
          <button className="btn btn-primary w-full" disabled={busy}>
            {busy ? 'Sending OTP…' : 'Send OTP'}
          </button>
        </form>
      )}

      {step === 'otp' && (
        <form onSubmit={confirmOtp} className="space-y-4">
          <p className="text-sm text-[var(--text-muted)]">
            Enter the 6-digit code sent to <strong className="text-[var(--text)]">{email}</strong>
          </p>
          {devOtp && (
            <div className="rounded-xl border border-dashed border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--text)]">
              Dev OTP: <strong className="tracking-widest">{devOtp}</strong>
            </div>
          )}
          <Field label="OTP">
            <input
              className="input tracking-[0.35em] text-center text-lg font-semibold"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              required
              autoFocus
            />
          </Field>
          <button className="btn btn-primary w-full" disabled={busy || otp.length < 6}>
            {busy ? 'Verifying…' : 'Verify OTP'}
          </button>
          <button
            type="button"
            className="btn btn-ghost w-full"
            disabled={busy}
            onClick={() => {
              setOtp('');
              setStep('email');
            }}
          >
            Change email
          </button>
        </form>
      )}

      {step === 'form' && (
        <form onSubmit={submitTicket} className="space-y-4">
          <Field label="Your name (optional)">
            <input
              className="input"
              value={requesterName}
              onChange={(e) => setRequesterName(e.target.value)}
              placeholder="Full name"
            />
          </Field>
          <Field label="Subject">
            <input
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Short summary"
              minLength={3}
              required
              autoFocus
            />
          </Field>
          <Field label="Description">
            <textarea
              className="input min-h-36 resize-y"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What happened? Steps to reproduce, expected vs actual…"
              minLength={10}
              required
            />
          </Field>
          <Field label="Priority">
            <select
              className="input"
              value={priority}
              onChange={(e) => setPriority(e.target.value as GuestTicketPriority)}
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </Field>
          <button className="btn btn-primary w-full" disabled={busy}>
            {busy ? 'Creating…' : 'Submit ticket'}
          </button>
        </form>
      )}

      {step === 'done' && created && (
        <div className="space-y-5 text-center">
          <div className="mx-auto h-14 w-14 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] grid place-items-center">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path
                d="M5 12.5l4.5 4.5L19 7.5"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div>
            <h2 className="text-2xl font-bold text-[var(--text)]">Ticket created</h2>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Save this number to track updates with the same email.
            </p>
          </div>
          <div className="card px-4 py-5 bg-[var(--bg-muted)]">
            <div className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Ticket number</div>
            <div className="mt-1 text-2xl font-bold tracking-wide text-[var(--text)]">
              {created.ticketNumber}
            </div>
            <div className="mt-3 text-sm font-medium">{created.title}</div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Link to="/support/open" className="btn btn-primary">
              Open tickets
            </Link>
            <Link to="/support" className="btn btn-ghost">
              Back to support
            </Link>
          </div>
        </div>
      )}
    </SupportShell>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}
