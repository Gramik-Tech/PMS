import { FormEvent, useState } from 'react';
import {
  createGuestTicket,
  GuestTicket,
  GuestTicketPriority,
  TICKET_CATEGORIES,
} from './guestApi';

type Props = {
  email: string;
  guestToken: string;
  onCreated: (ticket: GuestTicket) => void;
  onCancel?: () => void;
};

export function CreateTicketFormCard({ email, guestToken, onCreated, onCancel }: Props) {
  const [requesterName, setRequesterName] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(TICKET_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<GuestTicketPriority>('MEDIUM');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const ticket = await createGuestTicket(guestToken, {
        title,
        description,
        category,
        requesterName: requesterName || undefined,
        priority,
      });
      onCreated(ticket);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create ticket');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="otp-card tk-form-card" onSubmit={onSubmit}>
      <div className="otp-card-head">
        <div className="otp-card-icon" aria-hidden>
          <TicketIcon />
        </div>
        <div>
          <h2>Create Ticket</h2>
          <p>
            Verified as <strong>{email}</strong>. Add subject, category and details below.
          </p>
        </div>
      </div>

      {error && <div className="tk-error">{error}</div>}

      <label className="tk-field">
        <span>Your name (optional)</span>
        <input
          className="input"
          value={requesterName}
          onChange={(e) => setRequesterName(e.target.value)}
          placeholder="Full name"
        />
      </label>

      <label className="tk-field">
        <span>Subject</span>
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Short summary of the issue"
          minLength={3}
          required
          autoFocus
        />
      </label>

      <div className="tk-field-row">
        <label className="tk-field">
          <span>Category</span>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            {TICKET_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="tk-field">
          <span>Priority</span>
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
        </label>
      </div>

      <label className="tk-field">
        <span>Description</span>
        <textarea
          className="input min-h-36 resize-y"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What happened? Steps to reproduce, expected vs actual…"
          minLength={10}
          required
        />
      </label>

      <p className="text-xs text-[var(--text-muted)]">
        Attachments are not enabled yet. Add screenshot/links in the description if needed.
      </p>

      <div className="tk-form-actions">
        {onCancel && (
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onCancel}>
            Back to My Tickets
          </button>
        )}
        <button type="submit" className="otp-submit" disabled={busy} style={{ flex: 1 }}>
          {busy ? 'Creating…' : 'Submit Ticket'}
        </button>
      </div>
    </form>
  );
}

function TicketIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 9.5V6.8A1.8 1.8 0 0 1 5.8 5h12.4A1.8 1.8 0 0 1 20 6.8v2.7a2 2 0 0 0 0 3.8v2.7a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 16v-2.7a2 2 0 0 0 0-3.8Z"
        stroke="currentColor"
        strokeWidth="1.7"
      />
    </svg>
  );
}
