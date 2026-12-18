import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/ui';
import type { AvailabilityKind, EmployeeDashboardRow } from './employeeTypes';
import {
  formatDurationSec,
  formatHoursHm,
  initials,
  progressBarColor,
} from './employeeUtils';

function useNow(enabled: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [enabled]);
  return now;
}

function LiveTimer({ startedAt }: { startedAt?: string | null }) {
  const now = useNow(Boolean(startedAt));
  if (!startedAt) return <span className="text-[var(--text-muted)]">—</span>;
  const elapsedSec = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
  return (
    <span className="font-semibold tabular-nums text-[var(--accent)]">
      {formatDurationSec(elapsedSec)}
    </span>
  );
}

function RankBadge({ rank }: { rank: number | null }) {
  if (rank == null) {
    return <span className="emp-rank emp-rank-none" title="Unranked (0 lock hours)">—</span>;
  }
  if (rank === 1) {
    return (
      <span className="emp-rank emp-rank-gold" title="Rank 1">
        1
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="emp-rank emp-rank-silver" title="Rank 2">
        2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="emp-rank emp-rank-bronze" title="Rank 3">
        3
      </span>
    );
  }
  return <span className="emp-rank emp-rank-num">{rank}</span>;
}

function CompletionCell({ pct }: { pct: number | null }) {
  if (pct == null) {
    return <span className="text-[var(--text-muted)]">N/A</span>;
  }
  const width = Math.min(100, Math.max(0, pct));
  const color = progressBarColor(pct);
  return (
    <div className="emp-completion">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="tabular-nums font-semibold" style={{ color }}>
          {pct}%
        </span>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${width}%`, background: color }} />
      </div>
    </div>
  );
}

function availabilityClass(kind: AvailabilityKind) {
  if (kind === 'busy') return 'status-review';
  if (kind === 'assigned') return 'status-idle';
  if (kind === 'leave') return 'status-offline';
  return 'status-ok';
}

export function EmployeeListTable({
  rows,
  canWrite,
  canCall,
  selfUserId,
  onView,
  onCall,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  rows: EmployeeDashboardRow[];
  canWrite: boolean;
  canCall?: boolean;
  selfUserId?: string | null;
  onView: (id: string) => void;
  onCall?: (row: EmployeeDashboardRow) => void;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * pageSize;
  const pageRows = rows.slice(start, start + pageSize);

  return (
    <div className="card table-card emp-table-card">
      {pageRows.length === 0 ? (
        <EmptyState
          title="No employees match these filters"
          description="Try resetting filters or changing the date range."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="table emp-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Rank</th>
                <th>Employee</th>
                <th>Email</th>
                <th>Designation</th>
                <th>Department</th>
                <th>Location</th>
                <th>Lock Hours</th>
                <th>Working / Target</th>
                <th>Completion</th>
                <th>Running Timer</th>
                <th>Availability</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row, idx) => (
                <tr key={row.id}>
                  <td className="tabular-nums text-[var(--text-muted)]">{start + idx + 1}</td>
                  <td>
                    <RankBadge rank={row.rank} />
                  </td>
                  <td>
                    <div className="emp-person">
                      <div className="emp-avatar" aria-hidden>
                        {initials(row.fullName)}
                      </div>
                      <div>
                        <div className="font-semibold leading-tight">{row.fullName}</div>
                        <div className="text-xs text-[var(--text-muted)]">{row.employeeCode}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="emp-email">{row.email}</div>
                  </td>
                  <td>{row.designation || '—'}</td>
                  <td>{row.department || '—'}</td>
                  <td>{row.locationLabel}</td>
                  <td>
                    <span
                      className={`tabular-nums font-semibold ${
                        row.rank != null && row.rank <= 3 ? 'text-[var(--accent)]' : ''
                      }`}
                    >
                      {formatHoursHm(row.lockHours)}
                    </span>
                  </td>
                  <td className="tabular-nums whitespace-nowrap">
                    {formatHoursHm(row.workingHours)}
                    {' / '}
                    {row.targetHours == null ? 'N/A' : formatHoursHm(row.targetHours)}
                  </td>
                  <td>
                    <CompletionCell pct={row.completionPct} />
                  </td>
                  <td>
                    <LiveTimer startedAt={row.runningTimerStartedAt} />
                    {row.runningTimerTitle ? (
                      <div className="text-[11px] text-[var(--text-muted)] max-w-[140px] truncate">
                        {row.runningTimerTitle}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    <span className={`badge ${availabilityClass(row.availability)}`}>
                      {row.availabilityLabel}
                    </span>
                  </td>
                  <td>
                    <div className="flex items-center gap-1.5">
                      {canCall && onCall && row.userId && row.userId !== selfUserId ? (
                        <button
                          type="button"
                          className="btn btn-primary emp-icon-btn"
                          title={`Call ${row.fullName}`}
                          aria-label={`Call ${row.fullName}`}
                          onClick={() => onCall(row)}
                        >
                          Call
                        </button>
                      ) : null}
                      {canWrite ? (
                        <Link
                          className="btn btn-ghost emp-icon-btn"
                          to={`/employees/${row.id}/edit`}
                          title="Edit employee"
                          aria-label={`Edit ${row.fullName}`}
                        >
                          Edit
                        </Link>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-ghost emp-icon-btn"
                        title="View details"
                        aria-label={`View ${row.fullName}`}
                        onClick={() => onView(row.id)}
                      >
                        View
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="emp-table-footer">
        <div className="text-sm text-[var(--text-muted)]">
          Showing {total === 0 ? 0 : start + 1} – {Math.min(start + pageSize, total)} of {total}{' '}
          employees
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-sm text-[var(--text-muted)] flex items-center gap-2">
            Rows per page
            <select
              className="input w-auto py-1"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
            >
              {[10, 20, 50].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
          >
            ‹
          </button>
          <span className="emp-page-pill">{safePage}</span>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={safePage >= pageCount}
            onClick={() => onPageChange(safePage + 1)}
          >
            ›
          </button>
        </div>
      </div>
    </div>
  );
}
