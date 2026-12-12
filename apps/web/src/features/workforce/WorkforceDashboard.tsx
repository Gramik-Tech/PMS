import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  EmptyState,
  PageError,
  PageHeader,
  SkeletonCards,
  SkeletonTable,
} from '../../components/ui';
import { api } from '../../lib/api';
import { formatHoursHm, initials } from '../employees/employeeUtils';
import { DeveloperLiveStatus } from './DeveloperLiveStatus';
import { WorkforceEmployeeDrawer } from './WorkforceEmployeeDrawer';
import {
  AVAILABILITY_COLORS,
  WorkforceAvailability,
  WorkforceEmployeeRow,
  WorkforceLiveResponse,
} from './workforceTypes';

function istTodayYmd() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatUpdated(iso: string) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

function formatDateLabel(ymd: string, isToday: boolean) {
  const [y, m, d] = ymd.split('-').map(Number);
  const label = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, d, 6, 30)));
  return isToday ? `${label} (Today)` : label;
}

function liveTimerLabel(row: WorkforceEmployeeRow, nowMs: number) {
  if (!row.isTimerActive || !row.timerStartedAt) return '—';
  const sec = Math.max(0, Math.floor((nowMs - new Date(row.timerStartedAt).getTime()) / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function RankBadge({ rank }: { rank: number | null }) {
  if (rank == null) return <span className="text-[var(--text-muted)]">—</span>;
  if (rank === 1) return <span className="wf-medal gold" title="Rank 1">🥇 {rank}</span>;
  if (rank === 2) return <span className="wf-medal silver" title="Rank 2">🥈 {rank}</span>;
  if (rank === 3) return <span className="wf-medal bronze" title="Rank 3">🥉 {rank}</span>;
  return <span className="tabular-nums">{rank}</span>;
}

function SummaryCard({
  label,
  value,
  tone,
  active,
  onClick,
}: {
  label: string;
  value: number;
  tone: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`wf-summary-card ${active ? 'active' : ''}`}
      style={{ ['--wf-tone' as string]: tone }}
      onClick={onClick}
    >
      <div className="wf-summary-top">
        <span className="wf-summary-swatch" aria-hidden />
        <div className="wf-summary-label">{label}</div>
      </div>
      <div className="wf-summary-value">{value}</div>
    </button>
  );
}

export function WorkforceDashboard() {
  const [date, setDate] = useState(istTodayYmd);
  const [location, setLocation] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [search, setSearch] = useState('');
  const [availability, setAvailability] = useState<'' | WorkforceAvailability | 'WORKING_ASSIGNED'>(
    '',
  );
  const [data, setData] = useState<WorkforceLiveResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<WorkforceEmployeeRow | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const inFlight = useRef(false);
  const searchRef = useRef(search);
  searchRef.current = search;

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (inFlight.current) return;
      inFlight.current = true;
      if (!opts?.silent) setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      params.set('date', date);
      if (location) params.set('location', location);
      if (departmentId) params.set('departmentId', departmentId);
      const q = searchRef.current.trim();
      if (q) params.set('search', q);
      // Combo card is filtered client-side; API gets a single availability or none.
      if (availability && availability !== 'WORKING_ASSIGNED') {
        params.set('availability', availability);
      }
      try {
        const res = await api<WorkforceLiveResponse>(
          `/dashboard/workforce-live?${params.toString()}`,
        );
        setData(res);
        setSelected((prev) => {
          if (!prev) return null;
          return res.employees.find((e) => e.id === prev.id) || prev;
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load dashboard');
      } finally {
        setLoading(false);
        inFlight.current = false;
      }
    },
    [date, location, departmentId, availability],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Debounced search
  useEffect(() => {
    const t = window.setTimeout(() => void load({ silent: true }), 300);
    return () => window.clearTimeout(t);
  }, [search, load]);

  // Auto-refresh every 30s when tab visible
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'hidden') return;
      void load({ silent: true });
    };
    const id = window.setInterval(tick, 30000);
    const onVis = () => {
      if (document.visibilityState === 'visible') void load({ silent: true });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [load]);

  // Live clock for running timers
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Roll date at midnight IST
  useEffect(() => {
    const id = window.setInterval(() => {
      const today = istTodayYmd();
      setDate((prev) => (prev !== today && data?.isToday ? today : prev));
    }, 60000);
    return () => window.clearInterval(id);
  }, [data?.isToday]);

  const donutData = useMemo(
    () =>
      (data?.statusDonut || [])
        .filter((d) => d.count > 0)
        .map((d) => ({
          name: d.label,
          key: d.key,
          value: d.count,
          pct: d.pct,
          color: AVAILABILITY_COLORS[d.key],
        })),
    [data],
  );

  const taskBars = useMemo(() => {
    if (!data) return [];
    return [
      { name: 'Completed', value: data.taskOverview.completed, fill: '#00865e' },
      { name: 'In Progress', value: data.taskOverview.running, fill: '#16a34a' },
      { name: 'Pending', value: data.taskOverview.pending, fill: '#94a3b8' },
      { name: 'Overdue', value: data.taskOverview.overdue, fill: '#dc2626' },
    ];
  }, [data]);

  const ticketBars = useMemo(() => {
    if (!data) return [];
    return [
      { name: 'Resolved', value: data.ticketOverview.resolved, fill: '#00865e' },
      { name: 'In Progress', value: data.ticketOverview.running, fill: '#7c3aed' },
      { name: 'Open', value: data.ticketOverview.open, fill: '#2563eb' },
      { name: 'Closed', value: data.ticketOverview.closed, fill: '#64748b' },
    ];
  }, [data]);

  function resetFilters() {
    setDate(istTodayYmd());
    setLocation('');
    setDepartmentId('');
    setSearch('');
    setAvailability('');
  }

  function filterByAvailability(key: '' | WorkforceAvailability | 'WORKING_ASSIGNED') {
    setAvailability((prev) => (prev === key ? '' : key));
  }

  const visibleEmployees = useMemo(() => {
    if (!data) return [];
    if (availability === 'WORKING_ASSIGNED') {
      return data.employees.filter(
        (e) => e.availability === 'WORKING_TASK' || e.availability === 'ASSIGNED',
      );
    }
    return data.employees;
  }, [data, availability]);

  return (
    <div className="wf-page page-stack">
      <PageHeader
        title="Dashboard"
        description="Live workforce, tasks, and tickets for the selected day."
        meta={
          data ? (
            <>
              {data.isToday ? <span className="live-dot" aria-label="Live" title="Live" /> : null}
              <span className="text-xs text-[var(--text-muted)]">
                {formatDateLabel(data.date, data.isToday)}
                {' · '}
                Updated {formatUpdated(data.generatedAt)}
                {' · '}
                Read-only
              </span>
            </>
          ) : null
        }
      />

      <div className="card wf-filter-bar">
        <div className="wf-filter-fields">
          <label className="wf-filter-field">
            <span>Date</span>
            <input
              type="date"
              className="input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className="wf-filter-field">
            <span>Location</span>
            <select
              className="input"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            >
              <option value="">All locations</option>
              {(data?.filters.locations || []).map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <label className="wf-filter-field">
            <span>Department</span>
            <select
              className="input"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
            >
              <option value="">All departments</option>
              {(data?.filters.departments || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="wf-filter-field wf-filter-search">
            <span>Search</span>
            <input
              className="input"
              placeholder="Employee name or code…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        <div className="wf-filter-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load()}>
            Refresh
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
            Reset
          </button>
        </div>
      </div>

      {error ? <PageError message={error} onRetry={() => void load()} /> : null}

      {loading && !data ? (
        <div className="space-y-5">
          <SkeletonCards count={5} />
          <SkeletonTable rows={8} cols={10} />
        </div>
      ) : data ? (
        <>
          <DeveloperLiveStatus
            employees={visibleEmployees}
            generatedAt={data.generatedAt}
            nowMs={nowMs}
            refreshing={loading}
            onRefresh={() => void load()}
            onSelect={setSelected}
          />

          <div className="wf-summary-grid">
            <SummaryCard
              label="Total Employees"
              value={data.summary.totalEmployees}
              tone="#00865e"
              active={!availability}
              onClick={() => filterByAvailability('')}
            />
            <SummaryCard
              label="Assigned / Working"
              value={data.summary.workingTask + data.summary.assigned}
              tone="#16a34a"
              active={availability === 'WORKING_ASSIGNED'}
              onClick={() => filterByAvailability('WORKING_ASSIGNED')}
            />
            <SummaryCard
              label="Free for Task"
              value={data.summary.free}
              tone="#2563eb"
              active={availability === 'FREE'}
              onClick={() => filterByAvailability('FREE')}
            />
            <SummaryCard
              label="On Leave"
              value={data.summary.onLeave}
              tone="#ea580c"
              active={availability === 'ON_LEAVE'}
              onClick={() => filterByAvailability('ON_LEAVE')}
            />
            <SummaryCard
              label="Working on Ticket"
              value={data.summary.workingTicket}
              tone="#7c3aed"
              active={availability === 'WORKING_TICKET'}
              onClick={() => filterByAvailability('WORKING_TICKET')}
            />
          </div>

          <div className="wf-charts-grid">
            <div className="card wf-panel">
              <h2 className="wf-card-title">Workforce Status</h2>
              <div className="wf-donut-wrap">
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={58}
                      outerRadius={88}
                      paddingAngle={2}
                      onClick={(entry) => {
                        const key = (entry as { key?: WorkforceAvailability }).key;
                        if (key) filterByAvailability(key);
                      }}
                    >
                      {donutData.map((d) => (
                        <Cell key={d.key} fill={d.color} cursor="pointer" />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value, name, item) => {
                        const pct = (item?.payload as { pct?: number })?.pct;
                        return [`${value} (${pct ?? 0}%)`, String(name)];
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="wf-donut-center">
                  <strong>{data.summary.totalEmployees}</strong>
                  <span>Employees</span>
                </div>
              </div>
              <div className="wf-legend">
                {data.statusDonut.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    className="wf-legend-item"
                    onClick={() => filterByAvailability(d.key)}
                  >
                    <span
                      className="wf-legend-dot"
                      style={{ background: AVAILABILITY_COLORS[d.key] }}
                    />
                    {d.label}: {d.count} ({d.pct}%)
                  </button>
                ))}
              </div>
            </div>

            <div className="card wf-panel">
              <h2 className="wf-card-title">Task &amp; Ticket Overview</h2>
              <div className="wf-overview-metrics">
                <div>
                  <span>Total Tasks</span>
                  <strong>{data.taskOverview.total}</strong>
                </div>
                <div>
                  <span>Total Tickets</span>
                  <strong>{data.ticketOverview.total}</strong>
                </div>
                <div>
                  <span>Completed Tasks</span>
                  <strong>{data.taskOverview.completed}</strong>
                </div>
                <div>
                  <span>Running Tasks</span>
                  <strong>{data.taskOverview.running}</strong>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                <div>
                  <div className="text-xs text-[var(--text-muted)] mb-1">Task Status</div>
                  <ResponsiveContainer width="100%" height={140}>
                    <BarChart data={taskBars}>
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis allowDecimals={false} width={28} tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                        {taskBars.map((b) => (
                          <Cell key={b.name} fill={b.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div>
                  <div className="text-xs text-[var(--text-muted)] mb-1">Ticket Status</div>
                  <ResponsiveContainer width="100%" height={140}>
                    <BarChart data={ticketBars}>
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis allowDecimals={false} width={28} tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                        {ticketBars.map((b) => (
                          <Cell key={b.name} fill={b.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="card wf-panel">
              <h2 className="wf-card-title">Today&apos;s Working Hours</h2>
              <div className="wf-hours-grid">
                <div>
                  <span>Total Lock Hours</span>
                  <strong>{formatHoursHm(data.summary.totalLockHours)}</strong>
                </div>
                <div>
                  <span>Actual Working Hours</span>
                  <strong>{formatHoursHm(data.summary.actualWorkingHours)}</strong>
                </div>
                <div>
                  <span>Total Target Hours</span>
                  <strong>{formatHoursHm(data.summary.totalTargetHours)}</strong>
                </div>
                <div>
                  <span>Completion</span>
                  <strong>
                    {data.summary.completionPct == null
                      ? '—'
                      : `${data.summary.completionPct}%`}
                  </strong>
                </div>
                <div>
                  <span>Active Timers</span>
                  <strong>{data.summary.activeTimers}</strong>
                </div>
              </div>
              <div className="wf-hours-bar mt-3">
                <div
                  className="wf-hours-bar-fill"
                  style={{
                    width: `${Math.min(100, data.summary.completionPct || 0)}%`,
                  }}
                />
              </div>
            </div>
          </div>

          <div className="card table-card">
            <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-2">
              <h2 className="wf-card-title m-0">Today&apos;s Employee Status</h2>
              <span className="text-xs text-[var(--text-muted)]">
                {visibleEmployees.length} shown · sorted by lock hours
              </span>
            </div>
            <div className="tk-table-wrap">
              <table className="table wf-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Employee</th>
                    <th>Designation</th>
                    <th>Location</th>
                    <th>Project / Work</th>
                    <th>Status</th>
                    <th>Tasks</th>
                    <th>Tickets</th>
                    <th>Working Hours</th>
                    <th>Timer</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleEmployees.map((row) => {
                    const color = AVAILABILITY_COLORS[row.availability];
                    return (
                      <tr
                        key={row.id}
                        className="wf-row-click"
                        onClick={() => setSelected(row)}
                      >
                        <td>
                          <RankBadge rank={row.rank} />
                        </td>
                        <td>
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="wf-avatar">{initials(row.fullName)}</div>
                            <div className="min-w-0">
                              <div className="font-medium truncate">{row.fullName}</div>
                              <div className="text-xs text-[var(--text-muted)]">
                                {row.employeeCode}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>{row.designation || '—'}</td>
                        <td>{row.locationLabel}</td>
                        <td className="max-w-[220px]">
                          <div className="truncate font-medium text-sm">
                            {row.currentWork?.title || '—'}
                          </div>
                          <div className="text-xs text-[var(--text-muted)] truncate">
                            {row.currentProject ||
                              (row.currentWork?.code ? row.currentWork.code : '')}
                          </div>
                        </td>
                        <td>
                          <span
                            className="wf-status-pill"
                            style={{
                              background: `color-mix(in srgb, ${color} 16%, transparent)`,
                              color,
                            }}
                          >
                            {row.availabilityLabel}
                          </span>
                        </td>
                        <td className="tabular-nums">
                          {row.completedTaskCount}/{row.assignedTaskCount + row.completedTaskCount}
                        </td>
                        <td className="tabular-nums">{row.assignedTicketCount}</td>
                        <td>
                          <div className="tabular-nums text-sm font-semibold">
                            {formatHoursHm(row.workingHours)}
                            {row.targetHours > 0 ? ` / ${formatHoursHm(row.targetHours)}` : ''}
                          </div>
                          {row.completionPct != null ? (
                            <div className="wf-mini-bar">
                              <div
                                style={{
                                  width: `${Math.min(100, row.completionPct)}%`,
                                  background: color,
                                }}
                              />
                            </div>
                          ) : null}
                        </td>
                        <td className="tabular-nums font-semibold">
                          {liveTimerLabel(row, nowMs)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!visibleEmployees.length ? (
                <EmptyState
                  compact
                  title="No employees match filters"
                  description="Try clearing availability filters or widening your search."
                  action={
                    <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
                      Reset filters
                    </button>
                  }
                />
              ) : null}
            </div>
          </div>
        </>
      ) : null}

      {selected ? (
        <WorkforceEmployeeDrawer
          employee={selected}
          date={date}
          nowMs={nowMs}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </div>
  );
}
