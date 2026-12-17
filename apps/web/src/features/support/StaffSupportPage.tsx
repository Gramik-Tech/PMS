import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  EmptyState,
  PageHeader,
  PageLoading,
  SectionCard,
} from '../../components/ui';
import { notifyTimerChanged } from '../../lib/activeTimer';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import { TICKET_CATEGORIES } from './guestApi';
import {
  commentSupportTicket,
  fetchSupportAssignees,
  fetchSupportStats,
  fetchSupportTicket,
  fetchSupportTickets,
  hangupSupportTicketCallKeepalive,
  setSupportTicketTyping,
  signalSupportTicketCall,
  startSupportTicketTimer,
  stopSupportTicketTimer,
  SupportAssignee,
  SupportStats,
  SupportTicket,
  updateSupportTicket,
} from './staffSupportApi';
import { TicketAudioCall } from './TicketAudioCall';
import { TicketDescription } from './TicketDescription';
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

type Mode = 'all' | 'assigned';

function formatHms(totalSec: number) {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function liveElapsedSec(ticket: SupportTicket, nowMs: number) {
  const active = ticket.activeTimer;
  const completedSec = Math.round((ticket.actualHours || 0) * 3600);
  if (!active?.isActive) return completedSec;
  const running = Math.max(
    0,
    Math.floor((nowMs - new Date(active.startedAt).getTime()) / 1000),
  );
  return completedSec + (active.durationSec || 0) + running;
}

export function StaffSupportPage({ mode }: { mode: Mode }) {
  const { hasPermission, user } = useAuth();
  const { push } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const canAssign = hasPermission('tickets.assign');
  const canWrite = hasPermission('tickets.write');
  const myEmployeeId = user?.employee?.id || null;

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [stats, setStats] = useState<SupportStats | null>(null);
  const [assignees, setAssignees] = useState<SupportAssignee[]>([]);
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<SupportTicket | null>(null);
  const [reply, setReply] = useState('');
  const [assignTo, setAssignTo] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [timerBusy, setTimerBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const commentsEndRef = useRef<HTMLDivElement | null>(null);
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = active?.id || null;
  const unreadSoundRef = useRef(createUnreadSoundTracker());
  const threadSoundRef = useRef(createThreadSoundTracker({ peerIsStaff: false }));

  const title = mode === 'assigned' ? 'My Assigned Tickets' : 'All Tickets';

  useEffect(() => {
    unreadSoundRef.current.arm();
  }, []);

  // Deep link from daily email: /support-desk?ticketId=…
  useEffect(() => {
    const ticketId = searchParams.get('ticketId');
    if (!ticketId) return;
    let cancelled = false;
    (async () => {
      try {
        const ticket = await fetchSupportTicket(ticketId);
        if (cancelled) return;
        setActive(ticket);
        const next = new URLSearchParams(searchParams);
        next.delete('ticketId');
        setSearchParams(next, { replace: true });
      } catch (err) {
        push(err instanceof Error ? err.message : 'Could not open ticket from link');
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  async function refresh(opts?: { quiet?: boolean }) {
    if (!opts?.quiet) setBusy(true);
    try {
      const params: Record<string, string | undefined> = {
        status: status || undefined,
        priority: priority || undefined,
        category: category || undefined,
        q: q || undefined,
        mine: mode === 'assigned' ? '1' : undefined,
      };
      const [list, st] = await Promise.all([
        fetchSupportTickets(params),
        fetchSupportStats(),
      ]);
      const openId = activeIdRef.current;
      unreadSoundRef.current.onList(list, openId);
      setTickets(
        list.map((t) => (openId === t.id ? { ...t, unreadCount: 0 } : t)),
      );
      setStats(st);
    } catch (err) {
      if (!opts?.quiet) {
        push(err instanceof Error ? err.message : 'Failed to load tickets');
      }
    } finally {
      if (!opts?.quiet) setBusy(false);
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, status, priority, category]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void refresh({ quiet: true });
    }, 4000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, status, priority, category, q, active?.id]);

  useEffect(() => {
    if (!canAssign) return;
    fetchSupportAssignees()
      .then(setAssignees)
      .catch(() => setAssignees([]));
  }, [canAssign]);

  const hasRunning = useMemo(
    () =>
      tickets.some((t) => t.activeTimer?.isActive) ||
      Boolean(active?.activeTimer?.isActive),
    [tickets, active],
  );

  useEffect(() => {
    if (!hasRunning) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasRunning]);

  // Default list hides CLOSED until the Closed filter is selected.
  const visibleTickets = useMemo(() => {
    if (status) return tickets;
    return tickets.filter((t) => t.status !== 'CLOSED');
  }, [tickets, status]);

  const scopedStats = useMemo(() => {
    if (!stats) return null;
    if (mode === 'assigned') {
      const mine = visibleTickets;
      return {
        total: mine.length,
        open: mine.filter((t) => t.status === 'OPEN').length,
        inProgress: mine.filter((t) => t.status === 'IN_PROGRESS').length,
        resolved: mine.filter((t) => t.status === 'RESOLVED').length,
        closed: mine.filter((t) => t.status === 'CLOSED').length,
      };
    }
    return stats;
  }, [stats, mode, visibleTickets]);

  async function openTicket(id: string) {
    try {
      const ticket = await fetchSupportTicket(id);
      threadSoundRef.current.reset(ticket.id, ticket.comments);
      setActive(ticket);
      setAssignTo(ticket.assignedToId || '');
      setReply('');
      setTickets((prev) =>
        prev.map((t) => (t.id === id ? { ...t, unreadCount: 0 } : t)),
      );
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not open ticket');
    }
  }

  const pollActive = useCallback(async () => {
    if (!active?.id) return;
    const ticket = await fetchSupportTicket(active.id);
    threadSoundRef.current.onComments(ticket.id, ticket.comments);
    setActive((prev) => {
      if (!prev || prev.id !== ticket.id) return prev;
      return ticket;
    });
    setTickets((prev) =>
      prev.map((t) => (t.id === ticket.id ? { ...t, unreadCount: 0 } : t)),
    );
  }, [active?.id]);

  useEffect(() => {
    commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [active?.id, active?.comments?.length]);

  const publishTyping = useCallback(
    async (typing: boolean) => {
      if (!active?.id) return;
      try {
        await setSupportTicketTyping(active.id, typing);
      } catch {
        /* ignore */
      }
    },
    [active?.id],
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

  const peerTyping = (active?.typing || []).filter((t) => t.party === 'guest');

  const audioCall = useTicketAudioCall({
    enabled: Boolean(active),
    ticketId: active?.id,
    party: 'staff',
    remoteCall: active?.call,
    signal: async (payload) => {
      if (!active?.id) return;
      const res = await signalSupportTicketCall(active.id, payload);
      if (res?.call) {
        setActive((prev) => (prev ? { ...prev, call: res.call } : prev));
      }
      return res;
    },
    hangupKeepalive: () => {
      if (active?.id) hangupSupportTicketCallKeepalive(active.id);
    },
  });

  async function saveAssign() {
    if (!active || !canAssign) return;
    try {
      const ticket = await updateSupportTicket(active.id, {
        assignedToId: assignTo || null,
      });
      setActive(ticket);
      push(assignTo ? 'Ticket assigned' : 'Ticket unassigned');
      await refresh();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Assign failed');
    }
  }

  async function saveStatus(next: string) {
    if (!active) return;
    try {
      const ticket = await updateSupportTicket(active.id, { status: next as any });
      setActive(ticket);
      push('Status updated');
      await refresh();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Update failed');
    }
  }

  async function sendReply(e?: FormEvent) {
    e?.preventDefault();
    if (!active) return;
    const body = reply.trim();
    if (body.length < 2) {
      push('Reply must be at least 2 characters');
      return;
    }
    setReplyBusy(true);
    try {
      void setSupportTicketTyping(active.id, false);
      const ticket = await commentSupportTicket(active.id, body);
      setActive(ticket);
      setReply('');
      push('Reply sent');
      await refresh();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Reply failed');
    } finally {
      setReplyBusy(false);
    }
  }

  function canRunTimer(ticket: SupportTicket) {
    if (!canWrite || !myEmployeeId) return false;
    if (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') return false;
    if (canAssign) return true;
    return !ticket.assignedToId || ticket.assignedToId === user?.id;
  }

  async function startTimer(ticketId: string) {
    setTimerBusy(true);
    try {
      const ticket = await startSupportTicketTimer(ticketId);
      notifyTimerChanged();
      if (active?.id === ticketId) setActive(ticket);
      push('Timer started — you are locked busy on this ticket');
      setNow(Date.now());
      await refresh();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not start timer');
    } finally {
      setTimerBusy(false);
    }
  }

  async function stopTimer(ticketId: string) {
    setTimerBusy(true);
    try {
      const ticket = await stopSupportTicketTimer(ticketId);
      notifyTimerChanged();
      if (active?.id === ticketId) setActive(ticket);
      push('Timer stopped');
      setNow(Date.now());
      await refresh();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not stop timer');
    } finally {
      setTimerBusy(false);
    }
  }

  const subtitle =
    mode === 'assigned'
      ? 'Tickets assigned to you — start timer anytime to lock busy.'
      : stats?.scope === 'assigned'
        ? 'Showing tickets assigned to you'
        : 'All support desk tickets';

  return (
    <div className="page-stack">
      <PageHeader
        title={title}
        description={subtitle}
        actions={
          <button className="btn btn-ghost" disabled={busy} onClick={() => void refresh()}>
            Refresh
          </button>
        }
      />

      <div className="tk-stats tk-stats-staff">
        <div className="tk-stat">
          <div className="tk-stat-icon" aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path
                d="M4 9.5V6.8A1.8 1.8 0 0 1 5.8 5h12.4A1.8 1.8 0 0 1 20 6.8v2.7a2 2 0 0 0 0 3.8v2.7a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 16v-2.7a2 2 0 0 0 0-3.8Z"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div>
            <div className="tk-stat-value">{scopedStats?.total ?? 0}</div>
            <div className="tk-stat-label">Total</div>
          </div>
        </div>
        <div className="tk-stat tk-stat-blue">
          <div className="tk-stat-icon" aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="7" stroke="currentColor" strokeWidth="1.7" />
            </svg>
          </div>
          <div>
            <div className="tk-stat-value">{scopedStats?.open ?? 0}</div>
            <div className="tk-stat-label">Open</div>
          </div>
        </div>
        <div className="tk-stat tk-stat-teal">
          <div className="tk-stat-icon" aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path
                d="M12 6v6l4 2"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
              <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.7" />
            </svg>
          </div>
          <div>
            <div className="tk-stat-value">{scopedStats?.inProgress ?? 0}</div>
            <div className="tk-stat-label">In Progress</div>
          </div>
        </div>
        <div className="tk-stat tk-stat-ok">
          <div className="tk-stat-icon" aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path
                d="M5 13l4 4L19 7"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div>
            <div className="tk-stat-value">{scopedStats?.resolved ?? 0}</div>
            <div className="tk-stat-label">Resolved</div>
          </div>
        </div>
        <div className="tk-stat tk-stat-muted">
          <div className="tk-stat-icon" aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path
                d="M6 6l12 12M18 6L6 18"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div>
            <div className="tk-stat-value">{scopedStats?.closed ?? 0}</div>
            <div className="tk-stat-label">Closed</div>
          </div>
        </div>
      </div>

      <SectionCard title="Ticket list" description="Search and filter, then open a row for replies and timer controls." flush>
        <div className="section-card-body space-y-3 pb-0">
          <div className="toolbar">
            <input
              className="input"
              placeholder="Search ticket / subject / email"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void refresh();
              }}
            />
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All except closed</option>
              <option value="OPEN">Open</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="WAITING_ON_GUEST">Waiting</option>
              <option value="RESOLVED">Resolved</option>
              <option value="CLOSED">Closed</option>
            </select>
            <select className="input" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="">All priorities</option>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {TICKET_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button className="btn btn-primary" onClick={() => void refresh()}>
              Apply
            </button>
          </div>
        </div>

        {busy && visibleTickets.length === 0 ? (
          <PageLoading label="Loading tickets…" />
        ) : (
        <div className="tk-table-wrap">
          <table className="tk-table">
            <thead>
              <tr>
                <th>Ticket No.</th>
                <th>Subject</th>
                <th>Requester</th>
                <th>Category</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Assignee</th>
                <th>Timer</th>
                <th>Updated</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleTickets.length === 0 ? (
                <tr>
                  <td colSpan={10} className="tk-empty p-0 border-0">
                    <EmptyState
                      compact
                      title="No tickets found"
                      description="Adjust filters or search terms and apply again."
                    />
                  </td>
                </tr>
              ) : (
                visibleTickets.map((t) => {
                  const running = Boolean(t.activeTimer?.isActive);
                  const elapsed = liveElapsedSec(t, now);
                  const unread = t.unreadCount || 0;
                  return (
                    <tr
                      key={t.id}
                      className={unread > 0 ? 'tk-row-unread' : undefined}
                      style={
                        running
                          ? {
                              background:
                                'color-mix(in srgb, var(--accent-soft) 70%, transparent)',
                            }
                          : undefined
                      }
                    >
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
                      <td>{t.email}</td>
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
                      <td>{t.assignedTo?.fullName || '—'}</td>
                      <td>
                        <div
                          className="font-semibold tabular-nums"
                          style={{
                            color: running ? 'var(--accent)' : 'var(--text)',
                            fontSize: running ? '1.05rem' : '0.9rem',
                          }}
                        >
                          {formatHms(elapsed)}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {running ? 'Locked busy' : 'Stopped'}
                        </div>
                      </td>
                      <td>{formatTicketDate(t.updatedAt)}</td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            className="tk-btn-outline"
                            onClick={() => void openTicket(t.id)}
                          >
                            <span className="tk-unread-inline">
                              Open
                              {unread > 0 ? (
                                <span className="tk-unread-badge">
                                  {unread > 99 ? '99+' : unread}
                                </span>
                              ) : null}
                            </span>
                          </button>
                          {canRunTimer(t) && (
                            <>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={running || timerBusy}
                                onClick={() => void startTimer(t.id)}
                              >
                                Start
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                disabled={!running || timerBusy}
                                onClick={() => void stopTimer(t.id)}
                              >
                                Stop
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        )}
      </SectionCard>

      {active && (
        <div className="tk-drawer-overlay" onClick={() => setActive(null)}>
          <aside className="tk-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="tk-drawer-top">
              <div className="tk-drawer-head">
                <div>
                  <div className="tk-mono text-[var(--accent)]">{active.ticketNumber}</div>
                  <h3>{active.title}</h3>
                  <p className="text-xs text-[var(--text-muted)]" style={{ margin: '4px 0 0' }}>
                    {active.email}
                    {active.requesterName ? ` · ${active.requesterName}` : ''}
                  </p>
                </div>
                <div className="tk-drawer-head-actions">
                  {audioCall.ui === 'idle' || audioCall.ui === 'ended' ? (
                    <>
                      {audioCall.error ||
                      active.call?.status === 'ringing' ||
                      active.call?.status === 'active' ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm tk-call-end"
                          onClick={() => void audioCall.hangup()}
                        >
                          End call
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm tk-header-call-btn"
                        onClick={() => void audioCall.startCall()}
                        title="Call ticket creator"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                          <path
                            d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2a1.2 1.2 0 0 1 1.2-.3c1.3.4 2.7.7 4.1.7a1.2 1.2 0 0 1 1.2 1.2V20a1.2 1.2 0 0 1-1.2 1.2C11.4 21.2 2.8 12.6 2.8 2.8A1.2 1.2 0 0 1 4 1.6h3.2A1.2 1.2 0 0 1 8.4 2.8c0 1.4.2 2.8.7 4.1a1.2 1.2 0 0 1-.3 1.2L6.6 10.8Z"
                            stroke="currentColor"
                            strokeWidth="1.7"
                            strokeLinejoin="round"
                          />
                        </svg>
                        Call
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm tk-call-end"
                      onClick={() => void audioCall.hangup()}
                    >
                      End call
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActive(null)}>
                    Close
                  </button>
                </div>
              </div>
              <TicketDescription text={active.description} />

              <div className="tk-drawer-controls">
                {canRunTimer(active) && (
                  <div className="tk-timer-box">
                    <div>
                      <div className="tk-muted text-xs">Work timer</div>
                      <div
                        className="font-semibold tabular-nums text-xl"
                        style={{
                          color: active.activeTimer?.isActive
                            ? 'var(--accent)'
                            : 'var(--text)',
                        }}
                      >
                        {formatHms(liveElapsedSec(active, now))}
                      </div>
                      <div className="text-xs text-[var(--text-muted)]">
                        {active.activeTimer?.isActive ? 'Running' : 'Stopped'}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={Boolean(active.activeTimer?.isActive) || timerBusy}
                        onClick={() => void startTimer(active.id)}
                      >
                        Start
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={!active.activeTimer?.isActive || timerBusy}
                        onClick={() => void stopTimer(active.id)}
                      >
                        Stop
                      </button>
                    </div>
                  </div>
                )}

                <div className={`tk-drawer-controls-row${canAssign ? ' is-assign' : ''}`}>
                  <label className="tk-field">
                    <span>Status</span>
                    <select
                      className="input"
                      value={active.status}
                      onChange={(e) => void saveStatus(e.target.value)}
                    >
                      <option value="OPEN">Open</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="WAITING_ON_GUEST">Waiting</option>
                      <option value="RESOLVED">Resolved</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </label>
                  {canAssign && (
                    <>
                      <label className="tk-field">
                        <span>Assign</span>
                        <select
                          className="input"
                          value={assignTo}
                          onChange={(e) => setAssignTo(e.target.value)}
                        >
                          <option value="">Unassigned</option>
                          {assignees.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.fullName}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => void saveAssign()}
                      >
                        Save
                      </button>
                    </>
                  )}
                </div>
              </div>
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
                        {c.authorName || (c.isStaff ? 'Support' : 'Guest')} ·{' '}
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
                peerName={active.call?.callerName || active.requesterName || active.email}
                peerTitle={active.call?.callerTitle}
                hideIdleButton
                remoteAudioRef={audioCall.remoteAudioRef}
                onCall={() => void audioCall.startCall()}
                onAccept={() => void audioCall.acceptCall()}
                onReject={() => void audioCall.rejectCall()}
                onHangup={() => void audioCall.hangup()}
                onToggleMute={audioCall.toggleMute}
              />
              <form
                onSubmit={(e) => void sendReply(e)}
                className="tk-reply-form tk-reply-sticky"
              >
                <textarea
                  className="input"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Reply as support team…"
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
                  disabled={replyBusy || reply.trim().length < 2}
                >
                  {replyBusy ? 'Sending…' : 'Send reply'}
                </button>
              </form>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
