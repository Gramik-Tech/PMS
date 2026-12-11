import { FormEvent, useState } from 'react';
import { useToast } from '../../lib/toast';
import { SupportShell } from './SupportShell';
import {
  addGuestTicketComment,
  getGuestTicket,
  GuestTicket,
  listGuestTickets,
  requestGuestOtp,
  verifyGuestOtp,
} from './guestApi';

type Step = 'email' | 'otp' | 'list' | 'detail';

const statusLabel: Record<string, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  WAITING_ON_GUEST: 'Waiting on you',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};

export function OpenTicketsPage() {
  const { push } = useToast();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [guestToken, setGuestToken] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [tickets, setTickets] = useState<GuestTicket[]>([]);
  const [active, setActive] = useState<GuestTicket | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);

  async function sendOtp(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await requestGuestOtp(email, 'OPEN_TICKETS');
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
      const res = await verifyGuestOtp(email, 'OPEN_TICKETS', otp);
      setGuestToken(res.guestToken);
      const list = await listGuestTickets(res.guestToken);
      setTickets(list);
      setStep('list');
      push(list.length ? `Found ${list.length} ticket(s)` : 'No tickets for this email yet');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Invalid OTP');
    } finally {
      setBusy(false);
    }
  }

  async function openDetail(id: string) {
    setBusy(true);
    try {
      const ticket = await getGuestTicket(guestToken, id);
      setActive(ticket);
      setReply('');
      setStep('detail');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not load ticket');
    } finally {
      setBusy(false);
    }
  }

  async function sendReply(e: FormEvent) {
    e.preventDefault();
    if (!active) return;
    setBusy(true);
    try {
      const ticket = await addGuestTicketComment(guestToken, active.id, reply);
      setActive(ticket);
      setReply('');
      push('Reply added');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not add reply');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SupportShell
      title="Open ticket"
      subtitle="Verify your email to view tickets raised with it."
      backTo="/support"
    >
      {step === 'email' && (
        <form onSubmit={sendOtp} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Email used on the ticket</span>
            <input
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              required
              autoFocus
            />
          </label>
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
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">OTP</span>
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
          </label>
          <button className="btn btn-primary w-full" disabled={busy || otp.length < 6}>
            {busy ? 'Verifying…' : 'Verify & open tickets'}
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

      {step === 'list' && (
        <div className="space-y-3">
          {tickets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
              No tickets found for this email.
            </div>
          ) : (
            tickets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => openDetail(t.id)}
                className="w-full text-left card p-4 transition hover:border-[var(--accent)]/35"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold tracking-wide text-[var(--accent)]">
                      {t.ticketNumber}
                    </div>
                    <div className="mt-1 font-semibold text-[var(--text)]">{t.title}</div>
                  </div>
                  <span className="badge shrink-0">{statusLabel[t.status] || t.status}</span>
                </div>
                <div className="mt-2 text-xs text-[var(--text-muted)]">
                  Updated {new Date(t.updatedAt).toLocaleString()}
                </div>
              </button>
            ))
          )}
        </div>
      )}

      {step === 'detail' && active && (
        <div className="space-y-4">
          <button
            type="button"
            className="text-sm font-semibold text-[var(--accent)]"
            onClick={() => {
              setActive(null);
              setStep('list');
            }}
          >
            ← All tickets
          </button>
          <div>
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs font-semibold tracking-wide text-[var(--accent)]">
                {active.ticketNumber}
              </div>
              <span className="badge">{statusLabel[active.status] || active.status}</span>
            </div>
            <h2 className="mt-2 text-xl font-bold text-[var(--text)]">{active.title}</h2>
            <p className="mt-3 text-sm leading-relaxed whitespace-pre-wrap text-[var(--text)]">
              {active.description}
            </p>
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              Priority {active.priority.toLowerCase()} · Created{' '}
              {new Date(active.createdAt).toLocaleString()}
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Conversation</h3>
            {(active.comments || []).length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No replies yet.</p>
            ) : (
              active.comments?.map((c) => (
                <div
                  key={c.id}
                  className={`rounded-xl px-3 py-2.5 text-sm ${
                    c.isStaff ? 'bg-[var(--accent-soft)]' : 'bg-[var(--bg)] border border-[var(--border)]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[var(--text-muted)] mb-1">
                    {c.isStaff ? 'Support team' : 'You'} ·{' '}
                    {new Date(c.createdAt).toLocaleString()}
                  </div>
                  <div className="whitespace-pre-wrap">{c.body}</div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={sendReply} className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Add a reply</span>
              <textarea
                className="input min-h-24 resize-y"
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Share more detail…"
                minLength={2}
                required
              />
            </label>
            <button className="btn btn-primary w-full" disabled={busy}>
              {busy ? 'Sending…' : 'Send reply'}
            </button>
          </form>
        </div>
      )}
    </SupportShell>
  );
}
