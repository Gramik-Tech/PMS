import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addGuestTicketComment,
  getGuestTicket,
  GuestTicket,
  GuestTicketStats,
  guestTicketStats,
  listGuestTickets,
  hangupGuestTicketCallKeepalive,
  setGuestTicketTyping,
  signalGuestTicketCall,
  TICKET_CATEGORIES,
} from './guestApi';
import { touchGuestSession } from './guestSession';
import { TechTeamStatusPanel } from './TechTeamStatusPanel';
import { TicketAudioCall } from './TicketAudioCall';
import {
  formatTicketDate,
  priorityClass,
  priorityLabel,
  statusClass,
  statusLabel,
} from './ticketUi';
import {
  createThreadSoundTracker,
  createUnreadSoundTracker,
} from './ticketMessageSound';
import { useTicketAudioCall } from './useTicketAudioCall';
import { useTicketLiveChat } from './useTicketLiveChat';

type Tab = 'ALL' | 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

type Props = {
  email: string;
  guestToken: string;
  onCreateNew: () => void;
  onSessionExpired: () => void;
};

export function MyTicketsPanel({ email, guestToken, onCreateNew, onSessionExpired }: Props) {
  const [tickets, setTickets] = useState<GuestTicket[]>([]);
  const [stats, setStats] = useState<GuestTicketStats | null>(null);
  const [tab, setTab] = useState<Tab>('ALL');
  const [category, setCategory] = useState('ALL');
  const [priority, setPriority] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<GuestTicket | null>(null);
  const [reply, setReply] = useState('');

  const commentsEndRef = useRef<HTMLDivElement | null>(null);
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = active?.id || null;
  const unreadSoundRef = useRef(createUnreadSoundTracker());
  const threadSoundRef = useRef(createThreadSoundTracker({ peerIsStaff: true }));

  useEffect(() => {
    unreadSoundRef.current.arm();
  }, []);

  async function refresh(opts?: { quiet?: boolean }) {
    if (!opts?.quiet) {
      setBusy(true);
      setError(null);
    }
    try {
      const [list, st] = await Promise.all([
        listGuestTickets(guestToken),
        guestTicketStats(guestToken),
      ]);
      const openId = activeIdRef.current;
      unreadSoundRef.current.onList(list, openId);
      setTickets(
        list.map((t) => (openId === t.id ? { ...t, unreadCount: 0 } : t)),
      );
      setStats(st);
      touchGuestSession();
    } catch (err) {
      if (opts?.quiet) return;
      const msg = err instanceof Error ? err.message : 'Failed to load tickets';
      setError(msg);
      if (/guest session|unauthorized|401/i.test(msg)) onSessionExpired();
    } finally {
      if (!opts?.quiet) setBusy(false);
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guestToken]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void refresh({ quiet: true });
    }, 4000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guestToken, active?.id]);

  const filtered = useMemo(() => {
    return tickets.filter((t) => {
      if (tab !== 'ALL' && t.status !== tab) {
        if (!(tab === 'OPEN' && t.status === 'WAITING_ON_GUEST')) return false;
      }
      if (category !== 'ALL' && (t.category || 'Other') !== category) return false;
      if (priority !== 'ALL' && t.priority !== priority) return false;
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      return true;
    });
  }, [tickets, tab, category, priority, statusFilter]);

  async function openTicket(id: string) {
    setBusy(true);
    try {
      const ticket = await getGuestTicket(guestToken, id);
      threadSoundRef.current.reset(ticket.id, ticket.comments);
      setActive(ticket);
      setReply('');
      setTickets((prev) =>
        prev.map((t) => (t.id === id ? { ...t, unreadCount: 0 } : t)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open ticket');
    } finally {
      setBusy(false);
    }
  }

  const pollActive = useCallback(async () => {
    if (!active?.id) return;
    const ticket = await getGuestTicket(guestToken, active.id);
    threadSoundRef.current.onComments(ticket.id, ticket.comments);
    setActive((prev) => {
      if (!prev || prev.id !== ticket.id) return prev;
      return ticket;
    });
    setTickets((prev) =>
      prev.map((t) => (t.id === ticket.id ? { ...t, unreadCount: 0 } : t)),
    );
  }, [active?.id, guestToken]);

  useEffect(() => {
    commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [active?.id, active?.comments?.length]);

  const publishTyping = useCallback(
    async (typing: boolean) => {
      if (!active?.id) return;
      try {
        await setGuestTicketTyping(guestToken, active.id, typing);
      } catch {
        /* ignore */
      }
    },
    [active?.id, guestToken],
  );

  const callBusy =
    active?.call?.status === 'ringing' || active?.call?.status === 'active';

  useTicketLiveChat({
    enabled: Boolean(active),
    ticketId: active?.id,
    pollMs: callBusy ? 900 : 2000,
    onPoll: pollActive,
    onTyping: publishTyping,
    replyText: reply,
  });

  const audioCall = useTicketAudioCall({
    enabled: Boolean(active),
    ticketId: active?.id,
    party: 'guest',
    remoteCall: active?.call,
    signal: async (payload) => {
      if (!active?.id) return;
      const res = await signalGuestTicketCall(guestToken, active.id, payload);
      if (res?.call) {
        setActive((prev) => (prev ? { ...prev, call: res.call } : prev));
      }
      return res;
    },
    hangupKeepalive: () => {
      if (active?.id) hangupGuestTicketCallKeepalive(guestToken, active.id);
    },
  });

  async function sendReply(e?: FormEvent) {
    e?.preventDefault();
    if (!active) return;
    const body = reply.trim();
    if (body.length < 2) {
      setError('Reply must be at least 2 characters');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      void setGuestTicketTyping(guestToken, active.id, false);
      const ticket = await addGuestTicketComment(guestToken, active.id, body);
      setActive(ticket);
      setReply('');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reply');
    } finally {
      setBusy(false);
    }
  }

  const peerTyping = (active?.typing || []).filter((t) => t.party === 'staff');

  const guestIncoming = useMemo(() => {
    return (
      tickets.find(
        (t) => t.call?.status === 'ringing' && t.call?.role === 'callee',
      ) || null
    );
  }, [tickets]);

  useEffect(() => {
    if (!guestIncoming || active?.id === guestIncoming.id) return;
    void openTicket(guestIncoming.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guestIncoming?.id]);

  return (
    <div className="tk-panel">
      {guestIncoming ? (
        <div className="tk-call-banner is-incoming" style={{ marginBottom: 12 }}>
          <div>
            <strong>Incoming audio call</strong>
            <div className="tk-call-sub">
              {guestIncoming.call?.callerName || 'Support'} · {guestIncoming.ticketNumber}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void openTicket(guestIncoming.id)}
          >
            Pick up
          </button>
        </div>
      ) : null}
      <div className="tk-stats">
        <Stat
          label="Total Tickets"
          value={stats?.total ?? 0}
          tone="green"
          icon={<TicketMini />}
        />
        <Stat label="Open" value={stats?.open ?? 0} tone="blue" icon={<HourglassMini />} />
        <Stat
          label="In Progress"
          value={stats?.inProgress ?? 0}
          tone="teal"
          icon={<ProgressMini />}
        />
        <Stat
          label="Resolved"
          value={stats?.resolved ?? 0}
          tone="ok"
          icon={<CheckMini />}
        />
        <Stat label="Closed" value={stats?.closed ?? 0} tone="muted" icon={<CloseMini />} />
      </div>

      <TechTeamStatusPanel />

      <div className="tk-table-card">
        <div className="tk-table-toolbar">
          <div>
            <h2>My Tickets</h2>
            <p className="tk-muted">Showing tickets for {email}</p>
          </div>
          <div className="tk-toolbar-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refresh()} disabled={busy}>
              Refresh
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={onCreateNew}>
              + Create Ticket
            </button>
          </div>
        </div>

        <div className="tk-tabs">
          {(
            [
              ['ALL', 'All Tickets'],
              ['OPEN', 'Open'],
              ['IN_PROGRESS', 'In Progress'],
              ['RESOLVED', 'Resolved'],
              ['CLOSED', 'Closed'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`tk-tab${tab === key ? ' is-active' : ''}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="tk-filters">
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="ALL">Category</option>
            {TICKET_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select className="input" value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="ALL">Priority</option>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
            <option value="CRITICAL">Critical</option>
          </select>
          <select
            className="input"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">Status</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="WAITING_ON_GUEST">Waiting</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>
        </div>

        {error && <div className="tk-error">{error}</div>}

        <div className="tk-table-wrap">
          <table className="tk-table">
            <thead>
              <tr>
                <th>Ticket No.</th>
                <th>Subject</th>
                <th>Category</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Created On</th>
                <th>Last Update</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="tk-empty">
                    {busy ? 'Loading…' : 'No tickets found for these filters.'}
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const unread = t.unreadCount || 0;
                  return (
                  <tr key={t.id} className={unread > 0 ? 'tk-row-unread' : undefined}>
                    <td className="tk-mono">
                      <span className="tk-unread-inline">
                        {t.ticketNumber}
                        {unread > 0 ? (
                          <span className="tk-unread-badge" title={`${unread} new`}>
                            {unread > 99 ? '99+' : unread}
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td className="tk-subject">{t.title}</td>
                    <td>{t.category || '—'}</td>
                    <td>
                      <span className={priorityClass(t.priority)}>
                        {priorityLabel[t.priority]}
                      </span>
                    </td>
                    <td>
                      <span className={statusClass(t.status)}>
                        {statusLabel[t.status] || t.status}
                      </span>
                    </td>
                    <td>{formatTicketDate(t.createdAt)}</td>
                    <td>{formatTicketDate(t.updatedAt)}</td>
                    <td>
                      <div className="tk-row-actions">
                        <button
                          type="button"
                          className="tk-btn-outline"
                          onClick={() => void openTicket(t.id)}
                        >
                          Open Ticket
                        </button>
                        <button
                          type="button"
                          className="tk-btn-soft"
                          onClick={() => void openTicket(t.id)}
                        >
                          <span className="tk-unread-inline">
                            View Replies ({t.commentCount ?? 0})
                            {unread > 0 ? (
                              <span className="tk-unread-badge">{unread > 99 ? '99+' : unread}</span>
                            ) : null}
                          </span>
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {active && (
        <div className="tk-drawer-overlay" onClick={() => setActive(null)}>
          <aside className="tk-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="tk-drawer-top">
              <div className="tk-drawer-head">
                <div>
                  <div className="tk-mono text-[var(--accent)]">{active.ticketNumber}</div>
                  <h3>{active.title}</h3>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActive(null)}>
                  Close
                </button>
              </div>
              <div className="tk-drawer-meta">
                <span className={statusClass(active.status)}>
                  {statusLabel[active.status] || active.status}
                </span>
                <span className={priorityClass(active.priority)}>
                  {priorityLabel[active.priority]}
                </span>
                {active.category && <span className="tk-badge">{active.category}</span>}
              </div>
              <p className="tk-drawer-desc" title={active.description}>
                {active.description}
              </p>
            </div>

            <div className="tk-drawer-chat">
              <h4 className="tk-drawer-section">
                Conversation ({active.comments?.length || 0})
              </h4>
              <div className="tk-comments">
                {(active.comments || []).length === 0 ? (
                  <p className="tk-muted text-sm">
                    No replies yet. Type below and click <b>Send reply</b>.
                  </p>
                ) : (
                  active.comments?.map((c) => (
                    <div key={c.id} className={`tk-comment${c.isStaff ? ' is-staff' : ''}`}>
                      <div className="tk-comment-meta">
                        {c.authorName || (c.isStaff ? 'Support team' : 'You')} ·{' '}
                        {formatTicketDate(c.createdAt)}
                      </div>
                      <div className="whitespace-pre-wrap">{c.body}</div>
                    </div>
                  ))
                )}
                <div ref={commentsEndRef} />
              </div>
            </div>

            <div className="tk-drawer-foot">
              <div className="tk-typing" aria-live="polite">
                {peerTyping.length > 0
                  ? `${peerTyping.map((t) => t.name).join(', ')} is typing…`
                  : '\u00a0'}
              </div>
              <TicketAudioCall
                ui={audioCall.ui}
                error={audioCall.error}
                muted={audioCall.muted}
                peerName={active.call?.callerName || 'Support'}
                remoteAudioRef={audioCall.remoteAudioRef}
                onCall={() => void audioCall.startCall()}
                onAccept={() => void audioCall.acceptCall()}
                onReject={() => void audioCall.rejectCall()}
                onHangup={() => void audioCall.hangup()}
                onToggleMute={audioCall.toggleMute}
              />
              <form onSubmit={(e) => void sendReply(e)} className="tk-reply-form tk-reply-sticky">
                <textarea
                  className="input"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Add a reply…"
                  rows={2}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void sendReply();
                    }
                  }}
                />
                <button
                  type="submit"
                  className="btn btn-primary w-full"
                  disabled={busy || reply.trim().length < 2}
                >
                  {busy ? 'Sending…' : 'Send reply'}
                </button>
              </form>
            </div>
          </aside>
        </div>
      )}

      <div className="gf-help" style={{ marginTop: 14 }}>
        <div className="gf-help-icon" aria-hidden>
          ?
        </div>
        <p className="gf-help-text">
          <strong>Need Help?</strong> Find answers to common questions or learn how to use the
          support desk.
        </p>
        <Link to="/help" className="gf-help-cta">
          View Help / FAQ
        </Link>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
  icon,
}: {
  label: string;
  value: number;
  tone: string;
  icon: React.ReactNode;
}) {
  return (
    <div className={`tk-stat tk-stat-${tone}`}>
      <div className="tk-stat-icon">{icon}</div>
      <div>
        <div className="tk-stat-value">{value}</div>
        <div className="tk-stat-label">{label}</div>
      </div>
    </div>
  );
}

function TicketMini() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 9.5V6.8A1.8 1.8 0 0 1 5.8 5h12.4A1.8 1.8 0 0 1 20 6.8v2.7a2 2 0 0 0 0 3.8v2.7a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 16v-2.7a2 2 0 0 0 0-3.8Z"
        stroke="currentColor"
        strokeWidth="1.7"
      />
    </svg>
  );
}
function HourglassMini() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 4h12M6 20h12M8 4v3a4 4 0 0 0 8 0V4M8 20v-3a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
function ProgressMini() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 12a8 8 0 1 0 2.3-5.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M4 4v5h5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function CheckMini() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="m8.5 12.2 2.4 2.4 4.6-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
function CloseMini() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="m9 9 6 6M15 9l-6 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
