import type { EmployeeDashboardRow } from './employeeTypes';
import { formatHoursHm } from './employeeUtils';

function Card({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="card stat-card emp-summary-card px-3.5 py-3 border border-[var(--border)]">
      <div className="text-[11px] uppercase tracking-wide font-semibold text-[var(--text-muted)]">
        {label}
      </div>
      <div className="mt-1.5 text-lg font-bold tabular-nums truncate text-[var(--text)]">{value}</div>
      {hint ? <div className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">{hint}</div> : null}
    </div>
  );
}

export function EmployeeSummaryCards({ rows }: { rows: EmployeeDashboardRow[] }) {
  const totalEmployees = rows.length;
  const totalLock = rows.reduce((s, r) => s + r.lockHours, 0);
  const totalWorking = rows.reduce((s, r) => s + r.workingHours, 0);
  const totalTarget = rows.reduce((s, r) => s + (r.targetHours || 0), 0);
  const avgCompletion =
    totalTarget > 0 ? Math.round((totalWorking / totalTarget) * 1000) / 10 : null;
  const top = [...rows].filter((r) => r.lockHours > 0).sort((a, b) => b.lockHours - a.lockHours)[0];
  const busy = rows.filter((r) => r.availability === 'busy').length;
  const free = rows.filter((r) => r.availability === 'free').length;
  const leave = rows.filter((r) => r.availability === 'leave').length;

  return (
    <div className="emp-summary-grid">
      <Card label="Total Employees" value={totalEmployees} hint="Active workforce in view" />
      <Card label="Total Lock Hours" value={formatHoursHm(totalLock)} hint="Recorded timer hours" />
      <Card
        label="Working Hours Completed"
        value={formatHoursHm(totalWorking)}
        hint="Same source as lock hours"
      />
      <Card
        label="Total Target Hours"
        value={totalTarget > 0 ? formatHoursHm(totalTarget) : 'N/A'}
        hint="Eligible days × 8h"
      />
      <Card
        label="Average Completion"
        value={avgCompletion == null ? 'N/A' : `${avgCompletion}%`}
        hint="Total working ÷ total target"
      />
      <Card
        label="Highest Lock Hours"
        value={top?.fullName || '—'}
        hint={top ? formatHoursHm(top.lockHours) : 'No recorded hours'}
      />
      <Card label="Currently Busy" value={busy} hint="Active running timer" />
      <Card label="Free from Task" value={free} hint="No timer and no assigned work" />
      <Card label="On Leave" value={leave} hint="Status or day leave today" />
    </div>
  );
}
