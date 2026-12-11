import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { EmployeeTaskRow, EmployeeWorkforceBoard } from './EmployeeWorkforceBoard';

type Workforce = {
  total: number;
  freeFromTask: number;
  busyOnTask: number;
  employeeTaskBoard: EmployeeTaskRow[];
};

type Summary = {
  employees: {
    total: number;
    active: number;
    idle: number;
    offline: number;
    freeFromTask?: number;
    busyOnTask?: number;
  };
  tasks: {
    total: number;
    pending: number;
    inProgress: number;
    completed: number;
    overdue: number;
    byStatus: { status: string; count: number }[];
  };
  screenshotsCapturedToday: number;
  deviceHealth: { deviceName: string; healthy: boolean; lastPresence: string }[];
  employeeActivityChart: { date: string; activeSeconds: number; idleSeconds: number }[];
  teamProductivitySummary: {
    activeSeconds: number;
    idleSeconds: number;
    tasksCompleted: number;
  };
  employeeTaskBoard?: EmployeeTaskRow[];
};

function MetricGroup({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: number | string }[];
}) {
  return (
    <div className="card metric-card p-4">
      <h2>{title}</h2>
      <div className="metric-list">
        {rows.map((row) => (
          <div key={row.label}>
            <span>{row.label}</span>
            <strong>{row.value}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { isEmployeeOnly } = useAuth();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [workforce, setWorkforce] = useState<Workforce | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (isEmployeeOnly) {
      api<Workforce>('/dashboard/workforce')
        .then(setWorkforce)
        .catch((e) => setError(e.message));
      return;
    }
    api<Summary>('/dashboard/summary')
      .then(setSummary)
      .catch((e) => setError(e.message));
  }, [isEmployeeOnly]);

  if (error) {
    return <div className="card p-6 text-[var(--danger)]">{error}</div>;
  }

  if (isEmployeeOnly) {
    if (!workforce) {
      return <div className="text-[var(--text-muted)]">Loading dashboard…</div>;
    }
    return (
      <div className="space-y-5">
        <div>
          <h1 className="brand-serif text-3xl">Dashboard</h1>
          <p className="text-[var(--text-muted)] mt-1">
            Team availability — who is free and who has a running task.
          </p>
        </div>
        <div className="metric-grid">
          <MetricGroup
            title="Workforce"
            rows={[
              { label: 'Total employees', value: workforce.total },
              { label: 'Free from task', value: workforce.freeFromTask },
              { label: 'Busy on task', value: workforce.busyOnTask },
            ]}
          />
        </div>
        <EmployeeWorkforceBoard
          rows={workforce.employeeTaskBoard}
          freeFromTask={workforce.freeFromTask}
          busyOnTask={workforce.busyOnTask}
        />
      </div>
    );
  }

  if (!summary) {
    return <div className="text-[var(--text-muted)]">Loading dashboard…</div>;
  }

  const employeeRows = summary.employeeTaskBoard || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="brand-serif text-3xl">Dashboard</h1>
          <p className="text-[var(--text-muted)] mt-1">
            Live workforce, task, and device health overview.
          </p>
        </div>
      </div>

      <div className="metric-grid">
        <MetricGroup
          title="Workforce"
          rows={[
            { label: 'Total employees', value: summary.employees.total },
            { label: 'Free from task', value: summary.employees.freeFromTask ?? 0 },
            { label: 'Busy on task', value: summary.employees.busyOnTask ?? 0 },
            { label: 'Active', value: summary.employees.active },
            { label: 'Idle', value: summary.employees.idle },
            { label: 'Offline', value: summary.employees.offline },
          ]}
        />
        <MetricGroup
          title="Tasks"
          rows={[
            { label: 'Total tasks', value: summary.tasks.total },
            { label: 'Pending', value: summary.tasks.pending },
            { label: 'In progress', value: summary.tasks.inProgress },
            { label: 'Completed', value: summary.tasks.completed },
            { label: 'Overdue', value: summary.tasks.overdue },
          ]}
        />
        <MetricGroup
          title="Activity"
          rows={[
            { label: 'Screenshots today', value: summary.screenshotsCapturedToday },
            {
              label: 'Team active hours (7d)',
              value: (summary.teamProductivitySummary.activeSeconds / 3600).toFixed(1),
            },
            {
              label: 'Tasks completed (7d)',
              value: summary.teamProductivitySummary.tasksCompleted,
            },
          ]}
        />
      </div>

      <div className="grid xl:grid-cols-2 gap-4">
        <div className="card p-4">
          <h2 className="font-semibold mb-3">Task completion</h2>
          {summary.tasks.byStatus.length === 0 ? (
            <div className="h-56 grid place-items-center text-sm text-[var(--text-muted)]">
              No task status data yet.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.tasks.byStatus}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="status" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                  <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="var(--accent)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card p-4">
          <h2 className="font-semibold mb-3">Employee activity (7d)</h2>
          {summary.employeeActivityChart.length === 0 ? (
            <div className="h-56 grid place-items-center text-sm text-[var(--text-muted)]">
              No activity recorded in the last 7 days.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.employeeActivityChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="date" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                  <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="activeSeconds" fill="var(--accent)" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="idleSeconds" fill="#94a3b8" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <EmployeeWorkforceBoard
        rows={employeeRows}
        freeFromTask={summary.employees.freeFromTask ?? 0}
        busyOnTask={summary.employees.busyOnTask ?? 0}
      />

      <div className="card table-card">
        <div className="px-4 py-3 border-b border-[var(--border)] font-semibold">
          Device health
        </div>
        {summary.deviceHealth.length === 0 ? (
          <div className="empty-state">
            <strong>No devices enrolled yet</strong>
            Desktop agents appear here after enrollment.
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Device</th>
                <th>Presence</th>
                <th>Health</th>
              </tr>
            </thead>
            <tbody>
              {summary.deviceHealth.map((d, i) => (
                <tr key={`${d.deviceName}-${i}`}>
                  <td>{d.deviceName}</td>
                  <td>
                    <span className="badge">{d.lastPresence}</span>
                  </td>
                  <td>{d.healthy ? 'Healthy' : 'Stale / offline'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
