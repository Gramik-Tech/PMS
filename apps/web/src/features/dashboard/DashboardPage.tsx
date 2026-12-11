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

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="card p-4">
      <div className="text-xs uppercase tracking-wide text-[var(--text-muted)]">{label}</div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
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
    <div className="space-y-6">
      <div>
        <h1 className="brand-serif text-3xl">Dashboard</h1>
        <p className="text-[var(--text-muted)] mt-1">
          Live workforce, task, and device health overview.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Stat label="Total employees" value={data.employees.total} />
        <Stat label="Active" value={data.employees.active} />
        <Stat label="Idle" value={data.employees.idle} />
        <Stat label="Offline" value={data.employees.offline} />
        <Stat label="Total tasks" value={data.tasks.total} />
        <Stat label="Pending" value={data.tasks.pending} />
        <Stat label="In progress" value={data.tasks.inProgress} />
        <Stat label="Completed" value={data.tasks.completed} />
        <Stat label="Overdue" value={data.tasks.overdue} />
        <Stat label="Screenshots today" value={data.screenshotsCapturedToday} />
        <Stat
          label="Team active hours (7d)"
          value={(data.teamProductivitySummary.activeSeconds / 3600).toFixed(1)}
        />
        <Stat
          label="Tasks completed (7d)"
          value={data.teamProductivitySummary.tasksCompleted}
        />
      </div>

      <div className="grid xl:grid-cols-2 gap-4">
        <div className="card p-4">
          <h2 className="font-semibold mb-3">Task completion</h2>
          <div className="h-64">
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
        </div>

        <div className="card p-4">
          <h2 className="font-semibold mb-3">Employee activity (7d)</h2>
          <div className="h-64">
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
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border)] font-semibold">
          Device health
        </div>
        {data.deviceHealth.length === 0 ? (
          <div className="p-6 text-[var(--text-muted)]">No devices enrolled yet.</div>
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
