import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatHours, formatPct, shortDate } from './dashboardTypes';

type Detail = {
  profile: {
    id: string;
    name: string;
    email: string;
    employeeCode: string;
    location: string;
    department: string | null;
    designation: string | null;
  };
  metrics: {
    completedTasks: number;
    runningTasks: number;
    pendingTasks: number;
    closedTickets: number;
    openTickets: number;
    expectedWorkingHours: number | null;
    actualWorkingHours: number | null;
    workingHoursCompletionPct: number | null;
    hoursRecorded: boolean;
  } | null;
  workLog: {
    id: string;
    taskTitle: string;
    startedAt: string;
    endedAt: string | null;
    durationSec: number;
    isActive: boolean;
  }[];
  dailyWorkingHours: { date: string; hours: number }[];
  checkIns: {
    id: string;
    status: string;
    currentWork: string | null;
    askedAt: string;
    project: string | null;
  }[];
};

export function EmployeeDetailDrawer({
  open,
  loading,
  detail,
  onClose,
}: {
  open: boolean;
  loading: boolean;
  detail: Detail | null;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside
        className="h-full w-full max-w-xl bg-[var(--bg-elevated)] border-l border-[var(--border)] shadow-xl overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-3">
          <div>
            <h2 className="font-semibold text-lg">Employee performance</h2>
            <p className="text-xs text-[var(--text-muted)]">Selected date range applied</p>
          </div>
          <button className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>

        {loading || !detail ? (
          <div className="p-6 text-[var(--text-muted)]">Loading employee details…</div>
        ) : (
          <div className="p-4 space-y-4">
            <div className="card p-4">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] grid place-items-center font-bold">
                  {detail.profile.name
                    .split(' ')
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join('')
                    .toUpperCase()}
                </div>
                <div>
                  <div className="font-semibold text-lg">{detail.profile.name}</div>
                  <div className="text-sm text-[var(--text-muted)]">
                    {detail.profile.employeeCode} · {detail.profile.location}
                    {detail.profile.department ? ` · ${detail.profile.department}` : ''}
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {detail.profile.designation || '—'} · {detail.profile.email}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Metric
                label="Actual hours"
                value={formatHours(
                  detail.metrics?.actualWorkingHours,
                  detail.metrics?.hoursRecorded ?? false,
                )}
              />
              <Metric
                label="Expected hours"
                value={
                  detail.metrics?.expectedWorkingHours != null
                    ? `${detail.metrics.expectedWorkingHours} h`
                    : '—'
                }
              />
              <Metric
                label="Completion"
                value={formatPct(detail.metrics?.workingHoursCompletionPct)}
              />
              <Metric label="Tasks done" value={detail.metrics?.completedTasks ?? 0} />
              <Metric label="Running tasks" value={detail.metrics?.runningTasks ?? 0} />
              <Metric label="Pending tasks" value={detail.metrics?.pendingTasks ?? 0} />
              <Metric label="Closed tickets" value={detail.metrics?.closedTickets ?? 0} />
              <Metric label="Open tickets" value={detail.metrics?.openTickets ?? 0} />
            </div>

            <div className="card p-4">
              <h3 className="font-semibold mb-2">Daily working hours</h3>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={detail.dailyWorkingHours}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="date" hide />
                    <YAxis stroke="var(--text-muted)" fontSize={11} />
                    <Tooltip />
                    <Bar dataKey="hours" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-4">
              <h3 className="font-semibold mb-2">Work log timeline</h3>
              <div className="space-y-2 max-h-64 overflow-auto">
                {detail.workLog.length ? (
                  detail.workLog.map((w) => (
                    <div
                      key={w.id}
                      className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm"
                    >
                      <div className="font-medium">{w.taskTitle}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {shortDate(w.startedAt)}
                        {w.isActive ? ' · Running' : w.endedAt ? ` → ${shortDate(w.endedAt)}` : ''}
                        {` · ${Math.round(w.durationSec / 60)} min`}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-sm text-[var(--text-muted)]">No work sessions in range.</div>
                )}
              </div>
            </div>

            <div className="card p-4">
              <h3 className="font-semibold mb-2">Recent check-ins</h3>
              <div className="space-y-2">
                {detail.checkIns.length ? (
                  detail.checkIns.map((c) => (
                    <div key={c.id} className="text-sm border-b border-[var(--border)] pb-2">
                      <div className="font-medium">{c.currentWork || c.status}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {shortDate(c.askedAt)}
                        {c.project ? ` · ${c.project}` : ''}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-sm text-[var(--text-muted)]">No check-ins in range.</div>
                )}
              </div>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="card p-3">
      <div className="text-[11px] text-[var(--text-muted)] uppercase">{label}</div>
      <div className="font-semibold tabular-nums mt-1">{value}</div>
    </div>
  );
}
