import { Link } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { initials } from '../employees/employeeUtils';
import type { WorkforceEmployeeRow } from './workforceTypes';

type UiStatus = 'working' | 'break' | 'free' | 'assigned' | 'completed';

const AVATAR_TONES = ['green', 'blue', 'orange', 'violet', 'teal', 'rose'] as const;

function uiStatus(row: WorkforceEmployeeRow): UiStatus {
  if (row.availability === 'ON_LEAVE') return 'break';
  if (row.availability === 'WORKING_TASK' || row.availability === 'WORKING_TICKET') {
    return 'working';
  }
  if (row.availability === 'FREE') return 'free';
  if (row.availability === 'COMPLETED') return 'completed';
  return 'assigned';
}

function formatClock(iso: string) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

function formatLiveStamp(iso: string) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

function formatDuration(ms: number) {
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h <= 0) return `${m} min`;
  return `${h} hr ${String(m).padStart(2, '0')} min`;
}

function sinceBlock(row: WorkforceEmployeeRow, nowMs: number) {
  const status = uiStatus(row);
  if (status === 'break') {
    return { icon: 'coffee' as const, text: 'On leave', duration: null as string | null };
  }
  if (row.timerStartedAt && row.isTimerActive) {
    const started = new Date(row.timerStartedAt).getTime();
    return {
      icon: 'timer' as const,
      text: `Since ${formatClock(row.timerStartedAt)}`,
      duration: formatDuration(nowMs - started),
    };
  }
  if (status === 'free') {
    return { icon: 'timer' as const, text: 'Free from task', duration: null };
  }
  if (status === 'assigned') {
    return { icon: 'timer' as const, text: 'Assigned — timer not started', duration: null };
  }
  if (status === 'completed') {
    return { icon: 'timer' as const, text: 'Work completed for today', duration: null };
  }
  return { icon: 'timer' as const, text: '—', duration: null };
}

function StatusBadge({ status, label }: { status: UiStatus; label: string }) {
  const cls =
    status === 'working'
      ? 'dev-live__badge--working'
      : status === 'break'
        ? 'dev-live__badge--break'
        : status === 'free'
          ? 'dev-live__badge--free'
          : status === 'completed'
            ? 'dev-live__badge--done'
            : 'dev-live__badge--assigned';

  return (
    <span className={`dev-live__badge ${cls}`}>
      {status === 'break' ? (
        <span className="dev-live__badge-icon" aria-hidden>
          ❚❚
        </span>
      ) : (
        <span className="dev-live__dot" aria-hidden />
      )}
      {status === 'working'
        ? 'Working'
        : status === 'break'
          ? 'Break'
          : status === 'free'
            ? 'Free'
            : label}
    </span>
  );
}

export function DeveloperLiveStatus({
  employees,
  generatedAt,
  nowMs,
  refreshing,
  onRefresh,
  onSelect,
}: {
  employees: WorkforceEmployeeRow[];
  generatedAt: string;
  nowMs: number;
  refreshing?: boolean;
  onRefresh: () => void;
  onSelect: (row: WorkforceEmployeeRow) => void;
}) {
  const { hasPermission, isEmployeeOnly } = useAuth();
  const canAssign = hasPermission('tasks.write') && !isEmployeeOnly;

  return (
    <section className="card dev-live" aria-labelledby="dev-live-title">
      <header className="dev-live__head">
        <h2 id="dev-live-title" className="dev-live__title-pill">
          Developer Live Status (Current Working)
        </h2>
        <div className="dev-live__meta">
          <span className="live-dot" aria-hidden />
          <span className="dev-live__meta-text">
            Live Update: <strong>{formatLiveStamp(generatedAt)}</strong>
          </span>
          <button
            type="button"
            className="dev-live__refresh"
            onClick={onRefresh}
            aria-label="Refresh live status"
            title="Refresh"
          >
            <svg
              className={refreshing ? 'dev-live__spin' : undefined}
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
          </button>
        </div>
      </header>

      <div className="tk-table-wrap">
        <table className="table dev-live__table">
          <thead>
            <tr>
              <th>#</th>
              <th>Developer Name</th>
              <th>Project / Work</th>
              <th>Current Status</th>
              <th>Since / Duration</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {employees.map((row, index) => {
              const status = uiStatus(row);
              const since = sinceBlock(row, nowMs);
              const tone = AVATAR_TONES[index % AVATAR_TONES.length];
              const workTitle =
                row.currentWork?.title ||
                row.currentProject ||
                (status === 'free' ? 'Free from Task' : '—');
              const workHref =
                row.currentWork?.kind === 'TICKET'
                  ? '/support-desk'
                  : row.currentWork
                    ? '/tasks'
                    : null;

              return (
                <tr
                  key={row.id}
                  className="wf-row-click"
                  onClick={() => onSelect(row)}
                >
                  <td className="tabular-nums text-[var(--text-muted)]">{index + 1}</td>
                  <td>
                    <div className="dev-live__person">
                      <span className={`dev-live__avatar dev-live__avatar--${tone}`} aria-hidden>
                        {initials(row.fullName)}
                      </span>
                      <span className="dev-live__person-text">
                        <span className="dev-live__name">{row.fullName}</span>
                        <span className="dev-live__role">
                          {row.designation || row.department || 'Developer'}
                        </span>
                      </span>
                    </div>
                  </td>
                  <td>
                    {status === 'free' || !workHref ? (
                      <span className="dev-live__project-muted">{workTitle}</span>
                    ) : (
                      <Link
                        className="dev-live__project"
                        to={workHref}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {workTitle}
                        <span className="dev-live__ext" aria-hidden>
                          ↗
                        </span>
                      </Link>
                    )}
                  </td>
                  <td>
                    <StatusBadge status={status} label={row.availabilityLabel} />
                  </td>
                  <td>
                    <div className="dev-live__since">
                      <span className="dev-live__since-icon" aria-hidden>
                        {since.icon === 'coffee' ? '☕' : '⏱'}
                      </span>
                      <span>
                        {since.text}
                        {since.duration ? (
                          <>
                            {' '}
                            <span className="dev-live__duration">({since.duration})</span>
                          </>
                        ) : null}
                      </span>
                    </div>
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {status === 'free' && canAssign ? (
                      <Link className="btn btn-primary btn-sm dev-live__assign" to="/tasks">
                        + Assign Task
                      </Link>
                    ) : row.currentWork ? (
                      <Link
                        className="btn btn-ghost btn-sm"
                        to={row.currentWork.kind === 'TICKET' ? '/support-desk' : '/tasks'}
                      >
                        View {row.currentWork.kind === 'TICKET' ? 'Ticket' : 'Task'} ↗
                      </Link>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => onSelect(row)}
                      >
                        View
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!employees.length ? (
          <div className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">
            No developers match the current filters.
          </div>
        ) : null}
      </div>
    </section>
  );
}
