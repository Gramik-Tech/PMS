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

type Summary = {
  employees: {
    total: number;
    active: number;
    idle: number;
    offline: number;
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
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Summary>('/dashboard/summary')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) {
    return <div className="card p-6 text-[var(--danger)]">{error}</div>;
  }
  if (!data) {
    return <div className="text-[var(--text-muted)]">Loading dashboard…</div>;
  }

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
            { label: 'Total employees', value: data.employees.total },
            { label: 'Active', value: data.employees.active },
            { label: 'Idle', value: data.employees.idle },
            { label: 'Offline', value: data.employees.offline },
          ]}
        />
        <MetricGroup
          title="Tasks"
          rows={[
            { label: 'Total tasks', value: data.tasks.total },
            { label: 'Pending', value: data.tasks.pending },
            { label: 'In progress', value: data.tasks.inProgress },
            { label: 'Completed', value: data.tasks.completed },
            { label: 'Overdue', value: data.tasks.overdue },
          ]}
        />
        <MetricGroup
          title="Activity"
          rows={[
            { label: 'Screenshots today', value: data.screenshotsCapturedToday },
            {
              label: 'Team active hours (7d)',
              value: (data.teamProductivitySummary.activeSeconds / 3600).toFixed(1),
            },
            { label: 'Tasks completed (7d)', value: data.teamProductivitySummary.tasksCompleted },
          ]}
        />
      </div>

      <div className="grid xl:grid-cols-2 gap-4">
        <div className="card p-4">
          <h2 className="font-semibold mb-3">Task completion</h2>
          {data.tasks.byStatus.length === 0 ? (
            <div className="h-56 grid place-items-center text-sm text-[var(--text-muted)]">
              No task status data yet.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.tasks.byStatus}>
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
          {data.employeeActivityChart.length === 0 ? (
            <div className="h-56 grid place-items-center text-sm text-[var(--text-muted)]">
              No activity recorded in the last 7 days.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.employeeActivityChart}>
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

      <div className="card table-card">
        <div className="px-4 py-3 border-b border-[var(--border)] font-semibold">
          Device health
        </div>
        {data.deviceHealth.length === 0 ? (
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
              {data.deviceHealth.map((d, i) => (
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
