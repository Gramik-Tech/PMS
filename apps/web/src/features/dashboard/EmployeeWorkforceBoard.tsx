import { useEffect, useMemo, useState } from 'react';

export type EmployeeTaskRow = {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  designation?: string | null;
  location?: string | null;
  department?: string | null;
  status: string;
  isActive: boolean;
  freeFromTask: boolean;
  projectName?: string | null;
  taskTitle?: string | null;
  workingHoursCompleted?: number;
  workingHoursCompletedSec?: number;
  workingHoursTodayBaseSec?: number;
  currentTimerStartedAt?: string | null;
  dayStartedAt?: string | null;
  runningTask?: {
    id: string;
    title: string;
    status: string;
    projectName?: string | null;
  } | null;
};

function formatLocation(location?: string | null) {
  if (location === 'LUCKNOW') return 'Lucknow';
  if (location === 'NOIDA') return 'Noida';
  return location || '—';
}

function formatDuration(totalSec: number) {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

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
      {formatDuration(elapsedSec)}
    </span>
  );
}

/** Today closed sessions + live portion of current running timer. */
function WorkingHoursToday({
  baseSec = 0,
  timerStartedAt,
  dayStartedAt,
}: {
  baseSec?: number;
  timerStartedAt?: string | null;
  dayStartedAt?: string | null;
}) {
  const now = useNow(Boolean(timerStartedAt));
  let liveSec = 0;
  if (timerStartedAt) {
    const startMs = new Date(timerStartedAt).getTime();
    const dayMs = dayStartedAt ? new Date(dayStartedAt).getTime() : startMs;
    const from = Math.max(startMs, dayMs);
    liveSec = Math.max(0, Math.floor((now - from) / 1000));
  }
  return (
    <span className="tabular-nums">{formatDuration(baseSec + liveSec)}</span>
  );
}

export function EmployeeWorkforceBoard({
  rows,
  freeFromTask,
  busyOnTask,
}: {
  rows: EmployeeTaskRow[];
  freeFromTask: number;
  busyOnTask: number;
}) {
  const [empFilter, setEmpFilter] = useState<'all' | 'free' | 'busy'>('all');

  const filteredEmployees = useMemo(() => {
    if (empFilter === 'free') return rows.filter((e) => e.freeFromTask);
    if (empFilter === 'busy') return rows.filter((e) => !e.freeFromTask);
    return rows;
  }, [rows, empFilter]);

  return (
    <div className="card table-card">
      <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-semibold">All employees</div>
          <div className="text-sm text-[var(--text-muted)]">
            Free from task = no active running timer.
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['all', `All (${rows.length})`],
              ['free', `Free (${freeFromTask})`],
              ['busy', `Busy (${busyOnTask})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`btn text-sm ${empFilter === key ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setEmpFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {filteredEmployees.length === 0 ? (
        <div className="empty-state">
          <strong>No employees in this filter</strong>
          Try All or Free from task.
        </div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Location</th>
              <th>Project</th>
              <th>Task</th>
              <th>Working Hours completed</th>
              <th>Current Running timer</th>
              <th>Availability</th>
            </tr>
          </thead>
          <tbody>
            {filteredEmployees.map((e) => (
              <tr key={e.id}>
                <td>
                  <div className="font-medium">{e.fullName}</div>
                  <div className="text-xs text-[var(--text-muted)]">{e.employeeCode}</div>
                </td>
                <td>{formatLocation(e.location)}</td>
                <td>{e.projectName || e.runningTask?.projectName || '—'}</td>
                <td>{e.taskTitle || e.runningTask?.title || '—'}</td>
                <td>
                  <WorkingHoursToday
                    baseSec={e.workingHoursTodayBaseSec ?? 0}
                    timerStartedAt={e.currentTimerStartedAt}
                    dayStartedAt={e.dayStartedAt}
                  />
                </td>
                <td>
                  <LiveTimer startedAt={e.currentTimerStartedAt} />
                </td>
                <td>
                  <span className={`badge ${e.freeFromTask ? 'status-ok' : 'status-review'}`}>
                    {e.freeFromTask ? 'Free from task' : 'Busy'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
