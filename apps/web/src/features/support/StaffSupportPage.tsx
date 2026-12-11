import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import { TICKET_CATEGORIES } from './guestApi';
import {
  commentSupportTicket,
  fetchSupportAssignees,
  fetchSupportStats,
  fetchSupportTicket,
  fetchSupportTickets,
  SupportAssignee,
  SupportStats,
  SupportTicket,
  updateSupportTicket,
} from './staffSupportApi';
import {
  formatTicketDate,
  priorityClass,
  priorityLabel,
  statusClass,
  statusLabel,
} from './ticketUi';

type Mode = 'all' | 'assigned';

export function StaffSupportPage({ mode }: { mode: Mode }) {
  const { hasPermission } = useAuth();
  const { push } = useToast();
  const canAssign = hasPermission('tickets.assign');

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

  const title = mode === 'assigned' ? 'My Assigned Tickets' : 'All Tickets';

  async function refresh() {
    setBusy(true);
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
      setTickets(list);
      setStats(st);
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to load tickets');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, status, priority, category]);

  useEffect(() => {
    if (!canAssign) return;
    fetchSupportAssignees()
      .then(setAssignees)
      .catch(() => setAssignees([]));
  }, [canAssign]);

  const scopedStats = useMemo(() => {
    if (!stats) return null;
    if (mode === 'assigned') {
      const mine = tickets;
      return {
        total: mine.length,
        open: mine.filter((t) => t.status === 'OPEN').length,
        inProgress: mine.filter((t) => t.status === 'IN_PROGRESS').length,
        resolved: mine.filter((t) => t.status === 'RESOLVED').length,
        closed: mine.filter((t) => t.status === 'CLOSED').length,
      };
    }
    return stats;
  }, [stats, mode, tickets]);

  async function openTicket(id: string) {
    try {
      const ticket = await fetchSupportTicket(id);
      setActive(ticket);
      setAssignTo(ticket.assignedToId || '');
      setReply('');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not open ticket');
    }
  }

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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            {mode === 'assigned'
              ? 'Tickets assigned to you'
              : stats?.scope === 'assigned'
                ? 'Showing tickets assigned to you'
                : 'All support desk tickets'}
          </p>
        </div>
        <button className="btn btn-ghost" disabled={busy} onClick={() => void refresh()}>
          Refresh
        </button>
      </div>

      <div className="tk-stats tk-stats-staff">
        <div className="tk-stat tk-stat-green">
          <div>
            <div className="tk-stat-value">{scopedStats?.total ?? 0}</div>
            <div className="tk-stat-label">Total</div>
          </div>
        </div>
        <div className="tk-stat tk-stat-blue">
          <div>
            <div className="tk-stat-value">{scopedStats?.open ?? 0}</div>
            <div className="tk-stat-label">Open</div>
          </div>
        </div>
        <div className="tk-stat tk-stat-teal">
          <div>
            <div className="tk-stat-value">{scopedStats?.inProgress ?? 0}</div>
            <div className="tk-stat-label">In Progress</div>
          </div>
        </div>
        <div className="tk-stat tk-stat-ok">
          <div>
            <div className="tk-stat-value">{scopedStats?.resolved ?? 0}</div>
            <div className="tk-stat-label">Resolved</div>
          </div>
        </div>
        <div className="tk-stat tk-stat-muted">
          <div>
            <div className="tk-stat-value">{scopedStats?.closed ?? 0}</div>
            <div className="tk-stat-label">Closed</div>
          </div>
        </div>
      </div>

      <div className="card p-4 space-y-3">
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
            <option value="">All statuses</option>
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
                <th>Updated</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {tickets.length === 0 ? (
                <tr>
                  <td colSpan={9} className="tk-empty">
                    {busy ? 'Loading…' : 'No tickets found.'}
                  </td>
                </tr>
              ) : (
                tickets.map((t) => (
                  <tr key={t.id}>
                    <td className="tk-mono">{t.ticketNumber}</td>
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
                    <td>{formatTicketDate(t.updatedAt)}</td>
                    <td>
                      <button
                        type="button"
                        className="tk-btn-outline"
                        onClick={() => void openTicket(t.id)}
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {active && (
        <div className="tk-drawer-overlay" onClick={() => setActive(null)}>
          <aside className="tk-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="tk-drawer-scroll">
              <div className="tk-drawer-head">
                <div>
                  <div className="tk-mono text-[var(--accent)]">{active.ticketNumber}</div>
                  <h3>{active.title}</h3>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActive(null)}>
                  Close
                </button>
              </div>

              <p className="text-sm text-[var(--text-muted)]">
                {active.email}
                {active.requesterName ? ` · ${active.requesterName}` : ''}
              </p>
              <p className="tk-drawer-desc">{active.description}</p>

              <div className="space-y-3 mt-4">
                <label className="tk-field">
                  <span>Status</span>
                  <select
                    className="input"
                    value={active.status}
                    onChange={(e) => void saveStatus(e.target.value)}
                  >
                    <option value="OPEN">Open</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="WAITING_ON_GUEST">Waiting on guest</option>
                    <option value="RESOLVED">Resolved</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </label>

                {canAssign && (
                  <div className="tk-field-row">
                    <label className="tk-field" style={{ flex: 1 }}>
                      <span>Assign to employee</span>
                      <select
                        className="input"
                        value={assignTo}
                        onChange={(e) => setAssignTo(e.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {assignees.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.fullName} ({a.email})
                          </option>
                        ))}
                      </select>
                    </label>
                    <button type="button" className="btn btn-primary" onClick={() => void saveAssign()}>
                      Save assign
                    </button>
                  </div>
                )}
              </div>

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
              </div>
            </div>

            <form
              onSubmit={(e) => void sendReply(e)}
              className="tk-reply-form tk-reply-sticky"
            >
              <textarea
                className="input min-h-24 resize-y"
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Reply as support team…"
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
              <p className="tk-muted text-xs" style={{ margin: 0 }}>
                Tip: Ctrl/Cmd + Enter to send
              </p>
            </form>
          </aside>
        </div>
      )}
    </div>
  );
}
