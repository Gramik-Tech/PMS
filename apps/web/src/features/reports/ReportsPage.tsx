import { useEffect, useState } from 'react';
import { api, API_BASE } from '../../lib/api';
import { useToast } from '../../lib/toast';
import {
  PageHeader,
  EmptyState,
  PageLoading,
  SegmentedControl,
  SectionCard,
} from '../../components/ui';

type Report = {
  period: string;
  pendingTasks: number;
  overdueTasks: number;
  screenshotCoverage: number;
  teamProductivity: {
    activeSeconds: number;
    idleSeconds: number;
    tasksCompleted: number;
  };
  workingHours: {
    employee: string;
    date: string;
    activeSeconds: number;
    idleSeconds: number;
  }[];
};

const PERIOD_OPTIONS = [
  { value: 'daily' as const, label: 'Daily' },
  { value: 'weekly' as const, label: 'Weekly' },
  { value: 'monthly' as const, label: 'Monthly' },
];

export function ReportsPage() {
  const { push } = useToast();
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [data, setData] = useState<Report | null>(null);

  useEffect(() => {
    setData(null);
    api<Report>(`/reports?period=${period}`)
      .then(setData)
      .catch((e) => push(e.message));
  }, [period]);

  function exportUrl(kind: 'csv' | 'xlsx') {
    const tokens = localStorage.getItem('pms_tokens');
    const accessToken = tokens ? JSON.parse(tokens).accessToken : '';
    return `${API_BASE}/reports/export.${kind}?period=${period}&access_token=${accessToken}`;
  }

  async function download(kind: 'csv' | 'xlsx') {
    try {
      const tokens = localStorage.getItem('pms_tokens');
      const accessToken = tokens ? JSON.parse(tokens).accessToken : '';
      const res = await fetch(`${API_BASE}/reports/export.${kind}?period=${period}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pms-report.${kind}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      push(e instanceof Error ? e.message : 'Export failed');
    }
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Reports & analytics"
        description="Daily, weekly, and monthly productivity insights."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              options={PERIOD_OPTIONS}
              value={period}
              onChange={setPeriod}
              aria-label="Report period"
            />
            <button type="button" className="btn btn-ghost" onClick={() => download('csv')}>
              CSV
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => download('xlsx')}>
              Excel
            </button>
          </div>
        }
      />

      {!data ? (
        <PageLoading label="Loading report…" />
      ) : (
        <>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="card stat-card px-4 py-3.5">
              <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                Pending tasks
              </div>
              <div className="mt-1.5 text-[1.55rem] font-semibold leading-none">
                {data.pendingTasks}
              </div>
            </div>
            <div className="card stat-card px-4 py-3.5">
              <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                Overdue tasks
              </div>
              <div className="mt-1.5 text-[1.55rem] font-semibold leading-none">
                {data.overdueTasks}
              </div>
            </div>
            <div className="card stat-card px-4 py-3.5">
              <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                Screenshots
              </div>
              <div className="mt-1.5 text-[1.55rem] font-semibold leading-none">
                {data.screenshotCoverage}
              </div>
            </div>
            <div className="card stat-card px-4 py-3.5">
              <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                Tasks completed
              </div>
              <div className="mt-1.5 text-[1.55rem] font-semibold leading-none">
                {data.teamProductivity.tasksCompleted}
              </div>
            </div>
          </div>

          <SectionCard title="Working hours" flush>
            {data.workingHours.length === 0 ? (
              <EmptyState
                title="No summary rows yet"
                description="Agent activity will populate working hours."
                compact
              />
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Date</th>
                    <th>Active (h)</th>
                    <th>Idle (h)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.workingHours.map((r, i) => (
                    <tr key={`${r.employee}-${r.date}-${i}`}>
                      <td>{r.employee}</td>
                      <td>{new Date(r.date).toISOString().slice(0, 10)}</td>
                      <td>{(r.activeSeconds / 3600).toFixed(2)}</td>
                      <td>{(r.idleSeconds / 3600).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </SectionCard>
          <p className="text-xs text-[var(--text-muted)] hidden">{exportUrl('csv')}</p>
        </>
      )}
    </div>
  );
}