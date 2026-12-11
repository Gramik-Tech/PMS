import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE, api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import { DashboardFilterBar } from './DashboardFilterBar';
import { EmployeeDetailDrawer } from './EmployeeDetailDrawer';
import { KpiManagementPanels } from './KpiManagementPanels';
import { OverviewDashboard } from './OverviewDashboard';
import {
  DashboardFiltersState,
  EmployeeRow,
  FilterOptions,
  OverviewResponse,
  TaskRow,
  TicketRow,
  buildQuery,
  defaultFilters,
  formatHours,
  formatPct,
  shortDate,
  statusBadgeClass,
} from './dashboardTypes';

const DASHBOARD_TABS = [
  'Overview',
  'Employees',
  'Locations',
  'Tasks',
  'Tickets',
  'Working Hours',
  'KPI Reports',
  'Check-ins',
  'KPIs',
  'Library',
] as const;

type DashTab = (typeof DASHBOARD_TABS)[number];

function getTokens() {
  const raw = localStorage.getItem('pms_tokens');
  return raw ? (JSON.parse(raw) as { accessToken: string }) : null;
}

export function KpisPage() {
  const { push } = useToast();
  const { hasPermission, isEmployeeOnly, user } = useAuth();
  const canWrite = hasPermission('kpi.write');

  const visibleTabs = useMemo(
    () =>
      DASHBOARD_TABS.filter((t) => {
        if (t === 'Library') return canWrite;
        // Employees only see their own performance — hide team-wide boards.
        if (isEmployeeOnly && (t === 'Employees' || t === 'Locations')) return false;
        return true;
      }),
    [canWrite, isEmployeeOnly],
  );

  const [tab, setTab] = useState<DashTab>('Overview');
  const [draft, setDraft] = useState<DashboardFiltersState>(defaultFilters);
  const [filters, setFilters] = useState<DashboardFiltersState>(defaultFilters);
  const [options, setOptions] = useState<FilterOptions | null>(null);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [empTotal, setEmpTotal] = useState(0);
  const [empPage, setEmpPage] = useState(1);
  const [empSearch, setEmpSearch] = useState('');
  const [locations, setLocations] = useState<OverviewResponse['locations']>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [hoursItems, setHoursItems] = useState<
    {
      employeeId: string;
      name: string;
      location: string;
      expectedWorkingHours: number | null;
      actualWorkingHours: number | null;
      remainingWorkingHours: number | null;
      workingHoursCompletionPct: number | null;
      hoursRecorded: boolean;
      runningTimer: { taskTitle: string; startedAt: string } | null;
      displayHours: number | string | null;
    }[]
  >([]);
  const [rankBy, setRankBy] = useState('hours');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<any>(null);

  const qs = useMemo(() => buildQuery(filters), [filters]);

  const loadFilters = useCallback(async () => {
    const data = await api<FilterOptions>(`/kpis/dashboard/filters?${buildQuery(filters)}`);
    setOptions(data);
    // Lock regular employees to their own profile even if a stale filter is present.
    if (data.selfOnly && data.lockedEmployeeId) {
      setFilters((prev) =>
        prev.employeeId === data.lockedEmployeeId
          ? prev
          : { ...prev, employeeId: data.lockedEmployeeId || '' },
      );
      setDraft((prev) =>
        prev.employeeId === data.lockedEmployeeId
          ? prev
          : { ...prev, employeeId: data.lockedEmployeeId || '' },
      );
    }
  }, [filters]);

  const loadOverview = useCallback(async () => {
    const data = await api<OverviewResponse>(
      `/kpis/dashboard/overview?${buildQuery(filters, { rankBy })}`,
    );
    setOverview(data);
    setLocations(data.locations);
    setLastUpdated(data.generatedAt);
  }, [filters, rankBy]);

  const loadEmployees = useCallback(async () => {
    const data = await api<{ items: EmployeeRow[]; total: number }>(
      `/kpis/dashboard/employees?${buildQuery(filters, {
        page: empPage,
        pageSize: 20,
        search: empSearch || undefined,
        sortBy: 'hours',
      })}`,
    );
    setEmployees(data.items);
    setEmpTotal(data.total);
  }, [filters, empPage, empSearch]);

  const loadLocations = useCallback(async () => {
    const data = await api<{ locations: OverviewResponse['locations'] }>(
      `/kpis/dashboard/locations?${qs}`,
    );
    setLocations(data.locations);
  }, [qs]);

  const loadTasks = useCallback(async () => {
    const data = await api<{ items: TaskRow[] }>(`/kpis/dashboard/tasks?${qs}&page=1&pageSize=50`);
    setTasks(data.items);
  }, [qs]);

  const loadTickets = useCallback(async () => {
    const data = await api<{ items: TicketRow[] }>(
      `/kpis/dashboard/tickets?${qs}&page=1&pageSize=50`,
    );
    setTickets(data.items);
  }, [qs]);

  const loadHours = useCallback(async () => {
    const data = await api<{ items: typeof hoursItems }>(`/kpis/dashboard/working-hours?${qs}`);
    setHoursItems(data.items);
  }, [qs]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await loadFilters();
      if (tab === 'Overview' || tab === 'KPI Reports') await loadOverview();
      if (tab === 'Employees') await loadEmployees();
      if (tab === 'Locations') await loadLocations();
      if (tab === 'Tasks') await loadTasks();
      if (tab === 'Tickets') await loadTickets();
      if (tab === 'Working Hours') await loadHours();
      if (tab === 'Overview') {
        const lb = await api<{ items: OverviewResponse['leaderboard'] }>(
          `/kpis/dashboard/leaderboard?${buildQuery(filters, { rankBy, limit: 10 })}`,
        );
        setOverview((prev) => (prev ? { ...prev, leaderboard: lb.items } : prev));
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to load dashboard';
      setError(msg);
      push(msg);
    } finally {
      setLoading(false);
    }
  }, [
    tab,
    filters,
    rankBy,
    loadFilters,
    loadOverview,
    loadEmployees,
    loadLocations,
    loadTasks,
    loadTickets,
    loadHours,
    push,
  ]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Auto-refresh every 60s while tab visible; pause when hidden
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (['KPIs', 'Library', 'Check-ins'].includes(tab)) return;
      void refresh();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [refresh, tab]);

  async function openEmployee(id: string) {
    if (isEmployeeOnly && user?.employee?.id && id !== user.employee.id) {
      push('You can only view your own performance');
      return;
    }
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const data = await api(`/kpis/dashboard/employees/${id}?${qs}`);
      setDetail(data);
    } catch (e) {
      push(e instanceof Error ? e.message : 'Failed to load employee');
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  }

  async function downloadExport(report: string, format: 'csv' | 'xlsx' | 'pdf') {
    try {
      const tokens = getTokens();
      const url = `${API_BASE}/kpis/dashboard/export?${buildQuery(filters, { report, format })}`;
      const res = await fetch(url, {
        headers: tokens?.accessToken ? { Authorization: `Bearer ${tokens.accessToken}` } : {},
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `kpi_${report}.${format === 'xlsx' ? 'xlsx' : format}`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      push(e instanceof Error ? e.message : 'Export failed');
    }
  }

  function onCardClick(key: string) {
    if (key.startsWith('tasks')) setTab('Tasks');
    else if (key.startsWith('tickets') || key === 'closure_rate') setTab('Tickets');
    else if (key.includes('hours') || key === 'worked' || key === 'avg_hours' || key === 'top_hours')
      setTab('Working Hours');
    else if (key === 'locations') setTab('Locations');
    else setTab('Employees');
  }

  function applyLocation(location: string) {
    const next = { ...filters, location };
    setDraft(next);
    setFilters(next);
    setTab('Overview');
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">
            {isEmployeeOnly ? 'My Performance Dashboard' : 'KPI Management Dashboard'}
          </h1>
          <p className="text-[var(--text-muted)] mt-1">
            {isEmployeeOnly
              ? 'Track your tasks, working hours, tickets, and KPI progress for the selected date range.'
              : 'Track employee performance, tasks, working hours, and ticket resolution — by location and employee.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-ghost" onClick={() => void downloadExport('employees', 'xlsx')}>
            Export Excel
          </button>
          <button className="btn btn-ghost" onClick={() => void downloadExport('employees', 'csv')}>
            Export CSV
          </button>
          <button className="btn btn-ghost" onClick={() => void downloadExport('dashboard', 'pdf')}>
            Export PDF
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {visibleTabs.map((item) => (
          <button
            key={item}
            className={`btn chip ${tab === item ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setTab(item)}
          >
            {item}
          </button>
        ))}
      </div>

      {!['KPIs', 'Library', 'Check-ins'].includes(tab) ? (
        <DashboardFilterBar
          filters={filters}
          draft={draft}
          options={options}
          loading={loading}
          lastUpdated={lastUpdated}
          onDraftChange={setDraft}
          onApply={() => {
            setEmpPage(1);
            setFilters({ ...draft });
          }}
          onReset={() => {
            const next = defaultFilters();
            setDraft(next);
            setFilters(next);
            setEmpPage(1);
            setEmpSearch('');
          }}
          onRefresh={() => void refresh()}
        />
      ) : null}

      {tab === 'Overview' ? (
        <OverviewDashboard
          data={overview}
          loading={loading}
          error={error}
          rankBy={rankBy}
          onRankBy={setRankBy}
          onCardClick={onCardClick}
          onLocationClick={applyLocation}
          onEmployeeClick={(id) => void openEmployee(id)}
        />
      ) : null}

      {tab === 'Employees' ? (
        <div className="card p-4 space-y-3">
          <div className="flex flex-wrap gap-2 justify-between">
            <input
              className="input"
              style={{ maxWidth: 280 }}
              placeholder="Search employees…"
              value={empSearch}
              onChange={(e) => {
                setEmpPage(1);
                setEmpSearch(e.target.value);
              }}
            />
            <button className="btn btn-ghost" onClick={() => void downloadExport('employees', 'xlsx')}>
              Export
            </button>
          </div>
          <div className="overflow-auto">
            <table className="table text-sm">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Employee</th>
                  <th>ID</th>
                  <th>Location</th>
                  <th>Department</th>
                  <th>Designation</th>
                  <th>Done</th>
                  <th>Running</th>
                  <th>Pending</th>
                  <th>Expected</th>
                  <th>Actual</th>
                  <th>Hours %</th>
                  <th>Closed</th>
                  <th>Open</th>
                  <th>Closure %</th>
                  <th>Last update</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {employees.length ? (
                  employees.map((row) => (
                    <tr key={row.id}>
                      <td>{row.rank}</td>
                      <td className="font-medium">{row.name}</td>
                      <td className="font-mono text-xs">{row.employeeCode}</td>
                      <td>{row.locationLabel}</td>
                      <td>{row.department || '—'}</td>
                      <td>{row.designation || '—'}</td>
                      <td>{row.completedTasks}</td>
                      <td>{row.runningTasks}</td>
                      <td>{row.pendingTasks}</td>
                      <td>
                        {row.expectedWorkingHours != null ? `${row.expectedWorkingHours} h` : '—'}
                      </td>
                      <td>{formatHours(row.actualWorkingHours, row.hoursRecorded)}</td>
                      <td>{formatPct(row.workingHoursCompletionPct)}</td>
                      <td>{row.closedTickets}</td>
                      <td>{row.openTickets}</td>
                      <td>{formatPct(row.ticketClosureRate)}</td>
                      <td>{shortDate(row.lastWorkUpdate)}</td>
                      <td>
                        <button className="btn btn-ghost btn-sm" onClick={() => void openEmployee(row.id)}>
                          View
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={17} className="text-center text-[var(--text-muted)] py-8">
                      No employees found for these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-[var(--text-muted)]">
              {empTotal} employees · page {empPage}
            </span>
            <div className="flex gap-2">
              <button
                className="btn btn-ghost"
                disabled={empPage <= 1}
                onClick={() => setEmpPage((p) => Math.max(1, p - 1))}
              >
                Prev
              </button>
              <button
                className="btn btn-ghost"
                disabled={empPage * 20 >= empTotal}
                onClick={() => setEmpPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'Locations' ? (
        <div className="card p-4 overflow-auto">
          <div className="flex justify-between mb-3">
            <h3 className="font-semibold">Location-wise performance</h3>
            <button className="btn btn-ghost" onClick={() => void downloadExport('locations', 'xlsx')}>
              Export
            </button>
          </div>
          <table className="table text-sm">
            <thead>
              <tr>
                <th>Location</th>
                <th>Employees</th>
                <th>Worked</th>
                <th>Done</th>
                <th>Running</th>
                <th>Pending</th>
                <th>Hours</th>
                <th>Avg Hours</th>
                <th>Closed</th>
                <th>Open</th>
                <th>Closure %</th>
              </tr>
            </thead>
            <tbody>
              {locations.map((l) => (
                <tr
                  key={l.location}
                  className="cursor-pointer hover:bg-[var(--bg-muted)]"
                  onClick={() => applyLocation(l.location)}
                >
                  <td className="font-medium">{l.locationLabel}</td>
                  <td>{l.totalEmployees}</td>
                  <td>{l.employeesWorked}</td>
                  <td>{l.completedTasks}</td>
                  <td>{l.runningTasks}</td>
                  <td>{l.pendingTasks}</td>
                  <td>{formatHours(l.totalWorkingHours, l.totalWorkingHours != null)}</td>
                  <td>{formatHours(l.averageWorkingHours, l.averageWorkingHours != null)}</td>
                  <td>{l.closedTickets}</td>
                  <td>{l.openTickets}</td>
                  <td>{formatPct(l.ticketClosureRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'Tasks' ? (
        <div className="card p-4 overflow-auto">
          <div className="flex justify-between mb-3">
            <h3 className="font-semibold">Task monitoring</h3>
            <button className="btn btn-ghost" onClick={() => void downloadExport('tasks', 'xlsx')}>
              Export
            </button>
          </div>
          <table className="table text-sm">
            <thead>
              <tr>
                <th>Task ID</th>
                <th>Title</th>
                <th>Project</th>
                <th>Employee</th>
                <th>Location</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Progress</th>
                <th>Actual Hours</th>
                <th>Due</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {tasks.length ? (
                tasks.map((t) => (
                  <tr key={t.id}>
                    <td className="font-mono text-xs" title={t.id}>
                      TASK-{t.id.slice(-6).toUpperCase()}
                    </td>
                    <td>{t.title}</td>
                    <td>{t.project || '—'}</td>
                    <td>{t.employeeName || '—'}</td>
                    <td>{t.location || '—'}</td>
                    <td>{t.priority}</td>
                    <td>
                      <span className={`badge ${statusBadgeClass(t.uiStatus)}`}>{t.uiStatus}</span>
                    </td>
                    <td>{t.progressPercentage}%</td>
                    <td>{t.actualWorkingHours ?? '—'}</td>
                    <td>{shortDate(t.dueDate)}</td>
                    <td>
                      <Link className="btn btn-ghost btn-sm" to="/tasks">
                        View
                      </Link>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={11} className="text-center text-[var(--text-muted)] py-8">
                    No tasks for this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'Tickets' ? (
        <div className="card p-4 overflow-auto">
          <div className="flex justify-between mb-3">
            <h3 className="font-semibold">Ticket details</h3>
            <button className="btn btn-ghost" onClick={() => void downloadExport('tickets', 'xlsx')}>
              Export
            </button>
          </div>
          <table className="table text-sm">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Subject</th>
                <th>Project</th>
                <th>Employee</th>
                <th>Location</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Created</th>
                <th>Closed</th>
                <th>TAT</th>
                <th>Hours</th>
              </tr>
            </thead>
            <tbody>
              {tickets.length ? (
                tickets.map((t) => (
                  <tr key={`${t.source}-${t.id}`}>
                    <td className="font-mono text-xs">{t.ticketNumber}</td>
                    <td>{t.subject}</td>
                    <td>{t.project || '—'}</td>
                    <td>{t.assignedEmployee || '—'}</td>
                    <td>{t.location || '—'}</td>
                    <td>{t.priority}</td>
                    <td>
                      <span className={`badge ${statusBadgeClass(t.uiStatus)}`}>{t.uiStatus}</span>
                    </td>
                    <td>{shortDate(t.createdAt)}</td>
                    <td>{shortDate(t.closedAt)}</td>
                    <td>{t.resolutionTimeHours != null ? `${t.resolutionTimeHours} h` : '—'}</td>
                    <td>{t.actualWorkingHours ?? '—'}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={11} className="text-center text-[var(--text-muted)] py-8">
                    No tickets for this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'Working Hours' ? (
        <div className="card p-4 overflow-auto">
          <div className="flex justify-between mb-3">
            <h3 className="font-semibold">Working hours</h3>
            <button
              className="btn btn-ghost"
              onClick={() => void downloadExport('working_hours', 'xlsx')}
            >
              Export
            </button>
          </div>
          <table className="table text-sm">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Location</th>
                <th>Expected</th>
                <th>Actual</th>
                <th>Remaining</th>
                <th>Completion %</th>
                <th>Running timer</th>
              </tr>
            </thead>
            <tbody>
              {hoursItems.map((r) => (
                <tr key={r.employeeId}>
                  <td>
                    <button className="font-medium" onClick={() => void openEmployee(r.employeeId)}>
                      {r.name}
                    </button>
                  </td>
                  <td>{r.location}</td>
                  <td>{r.expectedWorkingHours != null ? `${r.expectedWorkingHours} h` : '—'}</td>
                  <td>
                    {typeof r.displayHours === 'string'
                      ? r.displayHours
                      : formatHours(r.actualWorkingHours, r.hoursRecorded)}
                  </td>
                  <td>
                    {r.remainingWorkingHours != null ? `${r.remainingWorkingHours} h` : '—'}
                  </td>
                  <td>{formatPct(r.workingHoursCompletionPct)}</td>
                  <td>{r.runningTimer?.taskTitle || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'KPI Reports' ? (
        <div className="card p-6 space-y-4">
          <h3 className="font-semibold">Reports & export</h3>
          <p className="text-sm text-[var(--text-muted)]">
            Exports respect the current filters and Asia/Kolkata date range ({overview?.range.label ||
              'Today'}
            ).
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ['employees', 'Employee Performance Report'],
              ['locations', 'Location-Wise Performance Report'],
              ['working_hours', 'Working Hours Report'],
              ['tasks', 'Task Completion Report'],
              ['tickets', 'Ticket Closure Report'],
              ['dashboard', 'Complete KPI Dashboard Report'],
            ].map(([report, label]) => (
              <div key={report} className="rounded-lg border border-[var(--border)] p-4 space-y-2">
                <div className="font-medium">{label}</div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-ghost btn-sm" onClick={() => void downloadExport(report, 'xlsx')}>
                    Excel
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => void downloadExport(report, 'csv')}>
                    CSV
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => void downloadExport(report, 'pdf')}>
                    PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {tab === 'KPIs' || tab === 'Library' || tab === 'Check-ins' ? (
        <KpiManagementPanels tab={tab} />
      ) : null}

      <EmployeeDetailDrawer
        open={detailOpen}
        loading={detailLoading}
        detail={detail}
        onClose={() => setDetailOpen(false)}
      />
    </div>
  );
}
