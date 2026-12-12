import { useEffect, useState } from 'react';
import { PageLoading } from '../../components/ui';
import { api } from '../../lib/api';
import { formatDurationSec, formatHoursHm, initials } from '../employees/employeeUtils';
import {
  AVAILABILITY_COLORS,
  WorkforceEmployeeDetail,
  WorkforceEmployeeRow,
} from './workforceTypes';

type Tab = 'overview' | 'tasks' | 'tickets' | 'activity' | 'timesheet';

function formatClock(iso?: string | null) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

function formatDay(iso?: string | null) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

export function WorkforceEmployeeDrawer({
  employee,
  date,
  onClose,
  nowMs,
}: {
  employee: WorkforceEmployeeRow;
  date: string;
  onClose: () => void;
  nowMs: number;
}) {
  const [tab, setTab] = useState<Tab>('overview');
  const [detail, setDetail] = useState<WorkforceEmployeeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api<WorkforceEmployeeDetail>(
      `/dashboard/workforce-live/employees/${employee.id}?date=${encodeURIComponent(date)}`,
    )
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [employee.id, date]);

  const summary = detail?.summary;
  const availability = summary?.availability || employee.availability;
  const availabilityLabel = summary?.availabilityLabel || employee.availabilityLabel;
  const color = AVAILABILITY_COLORS[availability];

  const liveLockHours = (() => {
    const base = summary?.lockHours ?? employee.lockHours;
    if (!summary?.isTimerActive && !employee.isTimerActive) return base;
    const started = summary?.timerStartedAt || employee.timerStartedAt;
    if (!started) return base;
    const extra = Math.max(0, (nowMs - new Date(started).getTime()) / 3600000);
    // Server already includes active overlap in lockHours snapshot; show snapshot.
    void extra;
    return base;
  })();

  return (
    <div className="wf-drawer-overlay" onClick={onClose}>
      <aside className="wf-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="wf-drawer-head gap-4 pb-4">
          <div className="wf-drawer-identity gap-3.5 min-w-0 flex-1">
            <div className="wf-avatar lg shrink-0">{initials(employee.fullName)}</div>
            <div className="min-w-0 space-y-1.5">
              <div className="wf-drawer-name leading-tight">{employee.fullName}</div>
              <div className="wf-drawer-meta flex-wrap gap-x-2 gap-y-1">
                <span
                  className="wf-status-pill"
                  style={{ background: `color-mix(in srgb, ${color} 18%, white)`, color }}
                >
                  {availabilityLabel}
                </span>
                <span className="text-[var(--text-muted)]">{employee.employeeCode}</span>
                <span>{employee.designation || '—'}</span>
              </div>
              <div className="text-xs text-[var(--text-muted)] truncate">
                {employee.email} · {employee.locationLabel}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm shrink-0"
            onClick={onClose}
            aria-label="Close employee details"
          >
            Close
          </button>
        </div>

        <div className="wf-drawer-tabs">
          {(
            [
              ['overview', 'Overview'],
              ['tasks', `Tasks (${detail?.tasks.length ?? employee.assignedTaskCount})`],
              ['tickets', `Tickets (${detail?.tickets.length ?? employee.assignedTicketCount})`],
              ['activity', 'Activity'],
              ['timesheet', 'Timesheet'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`wf-drawer-tab ${tab === key ? 'active' : ''}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="wf-drawer-body pt-1">
          {loading ? (
            <PageLoading label="Loading employee details…" />
          ) : error ? (
            <div className="text-[var(--danger)] p-4">{error}</div>
          ) : availability === 'ON_LEAVE' && tab === 'overview' ? (
            <div className="wf-empty">
              <strong>On Leave</strong>
              <p>This employee is marked unavailable for the selected date.</p>
            </div>
          ) : availability === 'FREE' &&
            tab === 'overview' &&
            !(detail?.tasks.length || detail?.tickets.length) ? (
            <div className="wf-empty">
              <strong>Free for Task</strong>
              <p>No outstanding tasks or tickets assigned for this date.</p>
            </div>
          ) : null}

          {!loading && !error && tab === 'overview' ? (
            <div className="space-y-4">
              <div className="wf-stat-grid">
                <div className="wf-stat">
                  <span>Working Hours</span>
                  <strong>
                    {formatHoursHm(liveLockHours)} / {formatHoursHm(summary?.targetHours ?? 8)}
                    {summary?.completionPct != null ? ` (${summary.completionPct}%)` : ''}
                  </strong>
                </div>
                <div className="wf-stat">
                  <span>Lock Hours</span>
                  <strong>{formatHoursHm(summary?.lockHours ?? employee.lockHours)}</strong>
                </div>
                <div className="wf-stat">
                  <span>Completed</span>
                  <strong>{summary?.completedTaskCount ?? employee.completedTaskCount}</strong>
                </div>
                <div className="wf-stat">
                  <span>Assigned open</span>
                  <strong>
                    {(summary?.assignedTaskCount ?? 0) + (summary?.assignedTicketCount ?? 0)}
                  </strong>
                </div>
              </div>

              <div>
                <h4 className="wf-section-title">Today&apos;s assignments</h4>
                {(detail?.tasks || []).length === 0 ? (
                  <div className="text-sm text-[var(--text-muted)]">No tasks</div>
                ) : (
                  <ul className="wf-assign-list">
                    {detail!.tasks.slice(0, 8).map((t) => (
                      <li key={t.id}>
                        <div className="font-medium text-sm">
                          {t.code ? `${t.code} · ` : ''}
                          {t.title}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {t.status.replaceAll('_', ' ')} · {t.priority} ·{' '}
                          {formatHoursHm(t.lockHours)}
                          {t.isTimerActive ? ' · Running' : ''}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className="wf-section-title">Tickets</h4>
                {(detail?.tickets || []).length === 0 ? (
                  <div className="text-sm text-[var(--text-muted)]">No tickets</div>
                ) : (
                  <ul className="wf-assign-list">
                    {detail!.tickets.slice(0, 6).map((t) => (
                      <li key={t.id}>
                        <div className="font-medium text-sm">
                          {t.code} · {t.title}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {t.status.replaceAll('_', ' ')} · {t.priority}
                          {t.isTimerActive ? ' · Running' : ''}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}

          {!loading && !error && tab === 'tasks' ? (
            <div className="tk-table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Title</th>
                    <th>Project</th>
                    <th>Status</th>
                    <th>Lock</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail?.tasks || []).map((t) => (
                    <tr key={t.id}>
                      <td className="tabular-nums text-xs whitespace-nowrap">{t.code || '—'}</td>
                      <td>{t.title}</td>
                      <td>{t.project || '—'}</td>
                      <td>{t.status.replaceAll('_', ' ')}</td>
                      <td className="tabular-nums">{formatHoursHm(t.lockHours)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!detail?.tasks.length ? (
                <div className="wf-empty">
                  <strong>No tasks</strong>
                </div>
              ) : null}
            </div>
          ) : null}

          {!loading && !error && tab === 'tickets' ? (
            <div className="tk-table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Subject</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Lock</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail?.tickets || []).map((t) => (
                    <tr key={t.id}>
                      <td className="tabular-nums text-xs">{t.code}</td>
                      <td>{t.title}</td>
                      <td>{t.category || '—'}</td>
                      <td>{t.status.replaceAll('_', ' ')}</td>
                      <td className="tabular-nums">{formatHoursHm(t.lockHours)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!detail?.tickets.length ? (
                <div className="wf-empty">
                  <strong>No tickets</strong>
                </div>
              ) : null}
            </div>
          ) : null}

          {!loading && !error && tab === 'activity' ? (
            <ul className="wf-assign-list">
              {(detail?.activity || []).map((a) => (
                <li key={a.id}>
                  <div className="font-medium text-sm">
                    {a.kind}: {a.label} — {a.title}
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {formatClock(a.at)}
                    {a.endedAt ? ` → ${formatClock(a.endedAt)}` : a.isActive ? ' → Running' : ''} ·{' '}
                    {formatDurationSec(a.durationSec)}
                  </div>
                </li>
              ))}
              {!detail?.activity.length ? (
                <div className="wf-empty">
                  <strong>No activity</strong>
                  <p>No work sessions for this date.</p>
                </div>
              ) : null}
            </ul>
          ) : null}

          {!loading && !error && tab === 'timesheet' ? (
            <div className="tk-table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Work</th>
                    <th>Start</th>
                    <th>End</th>
                    <th>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail?.timesheet || []).map((s) => (
                    <tr key={s.id}>
                      <td>{s.kind}</td>
                      <td>
                        {s.label}
                        <div className="text-xs text-[var(--text-muted)]">{s.title}</div>
                      </td>
                      <td>{formatClock(s.startedAt)}</td>
                      <td>{s.isActive ? 'Running' : formatClock(s.endedAt)}</td>
                      <td className="tabular-nums">{formatDurationSec(s.durationSec)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!detail?.timesheet.length ? (
                <div className="wf-empty">
                  <strong>No timesheet entries</strong>
                </div>
              ) : null}
            </div>
          ) : null}

          {!loading && detail ? (
            <div className="text-[11px] text-[var(--text-muted)] mt-4">
              Date {formatDay(detail.date)} · Read-only view
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
