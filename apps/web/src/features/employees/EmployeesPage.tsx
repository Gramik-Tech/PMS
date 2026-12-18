import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PageHeader,
  SkeletonCards,
  SkeletonTable,
} from '../../components/ui';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import { EmployeeDetailDrawer } from '../kpis/EmployeeDetailDrawer';
import { unlockAudioPlayback } from '../support/callAudio';
import { EmployeePeerCall } from './EmployeePeerCall';
import {
  DatePreset,
  FilterOptions,
  buildQuery,
} from '../kpis/dashboardTypes';
import { EmployeeListTable } from './EmployeeListTable';
import { EmployeeSummaryCards } from './EmployeeSummaryCards';
import {
  AvailabilityKind,
  DayLeaveItem,
  EmployeeListFilters,
  EmployeeMaster,
  KpiEmployeeItem,
  WorkingHoursItem,
  defaultEmployeeListFilters,
} from './employeeTypes';
import { buildDashboardRows, istTodayLabel } from './employeeUtils';

const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this_week', label: 'This Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_week', label: 'Last Week' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'custom', label: 'Custom Range' },
];

type TabKey = EmployeeListFilters['tab'];

export function EmployeesPage() {
  const { push } = useToast();
  const { user, hasPermission } = useAuth();
  const canWrite = hasPermission('employees.write');
  const canKpi = hasPermission('kpi.read');
  const canCall = hasPermission('tickets.read');
  const [peerCall, setPeerCall] = useState<{
    userId: string;
    name: string;
  } | null>(null);

  const [draft, setDraft] = useState<EmployeeListFilters>(defaultEmployeeListFilters);
  const [filters, setFilters] = useState<EmployeeListFilters>(defaultEmployeeListFilters);
  const [masters, setMasters] = useState<EmployeeMaster[]>([]);
  const [kpiItems, setKpiItems] = useState<KpiEmployeeItem[]>([]);
  const [hoursItems, setHoursItems] = useState<WorkingHoursItem[]>([]);
  const [leaveIds, setLeaveIds] = useState<Set<string>>(new Set());
  const [rangeFrom, setRangeFrom] = useState(() => new Date().toISOString());
  const [rangeTo, setRangeTo] = useState(() => new Date().toISOString());
  const [rangeLabel, setRangeLabel] = useState('Today');
  const [filterOptions, setFilterOptions] = useState<FilterOptions | null>(null);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<unknown>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const kpiQs = buildQuery(
        {
          preset: filters.preset,
          from: filters.from,
          to: filters.to,
          location: filters.location,
          employeeId: '',
          departmentId: '',
          projectId: filters.projectId,
          taskStatus: '',
          ticketStatus: '',
        },
        { page: 1, pageSize: 200, sortBy: 'hours' },
      );

      const todayIst = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());

      const requests: Promise<unknown>[] = [
        api<EmployeeMaster[]>('/employees'),
        api<{ date: string; items: DayLeaveItem[] }>(
          `/employees/day-leaves?date=${encodeURIComponent(todayIst)}`,
        ),
        api<{ id: string; name: string }[]>('/employees/departments'),
      ];

      if (canKpi) {
        requests.push(
          api<{
            items: KpiEmployeeItem[];
            range: { from: string; to: string; label: string };
          }>(`/kpis/dashboard/employees?${kpiQs}`),
          api<{
            items: WorkingHoursItem[];
            range: { from: string; to: string; label: string };
          }>(`/kpis/dashboard/working-hours?${kpiQs}`),
          api<FilterOptions>(`/kpis/dashboard/filters?${kpiQs}`),
        );
      }

      const results = await Promise.all(requests);
      const masterList = results[0] as EmployeeMaster[];
      const leaves = results[1] as { date: string; items: DayLeaveItem[] };
      const departmentList = results[2] as { id: string; name: string }[];
      setMasters(masterList);
      setLeaveIds(new Set((leaves.items || []).map((i) => i.employeeId)));
      setDepartments(Array.isArray(departmentList) ? departmentList : []);

      if (canKpi) {
        const empDash = results[3] as {
          items: KpiEmployeeItem[];
          range: { from: string; to: string; label: string };
        };
        const hoursDash = results[4] as {
          items: WorkingHoursItem[];
          range: { from: string; to: string; label: string };
        };
        const options = results[5] as FilterOptions;
        setKpiItems(empDash.items || []);
        setHoursItems(hoursDash.items || []);
        setFilterOptions(options);
        const range = empDash.range || hoursDash.range;
        if (range) {
          setRangeFrom(range.from);
          setRangeTo(range.to);
          setRangeLabel(range.label || filters.preset);
        }
      } else {
        setKpiItems([]);
        setHoursItems([]);
        setFilterOptions(null);
      }
    } catch (e) {
      push(e instanceof Error ? e.message : 'Failed to load employees');
    } finally {
      setLoading(false);
    }
  }, [canKpi, filters, push]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  // Project Managers included; Super Admin still excluded by API list.
  const rows = useMemo(
    () =>
      buildDashboardRows({
        masters,
        kpiItems,
        hoursItems,
        leaveEmployeeIds: leaveIds,
        rangeFrom,
        rangeTo,
      }),
    [masters, kpiItems, hoursItems, leaveIds, rangeFrom, rangeTo],
  );

  const designations = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) if (r.designation) set.add(r.designation);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filters.tab !== 'all' && r.availability !== filters.tab) return false;
      if (filters.availability && r.availability !== filters.availability) return false;
      if (filters.designation && r.designation !== filters.designation) return false;
      if (filters.departmentId && r.departmentId !== filters.departmentId) return false;
      if (filters.location && r.location !== filters.location) return false;
      if (q) {
        const hay = `${r.fullName} ${r.email} ${r.employeeCode} ${r.department || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filters.projectId) {
        // Project filter is applied server-side on KPI metrics; keep rows that still have KPI data.
        const inKpi = kpiItems.some((k) => k.id === r.id);
        if (!inKpi) return false;
      }
      return true;
    });
  }, [rows, filters, kpiItems]);

  const tabCounts = useMemo(() => {
    const base = rows.filter((r) => {
      if (filters.designation && r.designation !== filters.designation) return false;
      if (filters.departmentId && r.departmentId !== filters.departmentId) return false;
      if (filters.location && r.location !== filters.location) return false;
      const q = filters.search.trim().toLowerCase();
      if (q) {
        const hay = `${r.fullName} ${r.email} ${r.employeeCode} ${r.department || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const count = (kind?: AvailabilityKind) =>
      kind ? base.filter((r) => r.availability === kind).length : base.length;
    return {
      all: count(),
      busy: count('busy'),
      assigned: count('assigned'),
      free: count('free'),
      leave: count('leave'),
    };
  }, [rows, filters.search, filters.designation, filters.departmentId, filters.location]);

  function applyDraft() {
    setFilters({ ...draft });
    setPage(1);
  }

  function resetFilters() {
    const next = defaultEmployeeListFilters();
    setDraft(next);
    setFilters(next);
    setPage(1);
  }

  function setTab(tab: TabKey) {
    setFilters((prev) => ({ ...prev, tab, availability: '' }));
    setDraft((prev) => ({ ...prev, tab, availability: '' }));
    setPage(1);
  }

  async function openDetail(employeeId: string) {
    if (!canKpi) {
      push('KPI permission required for employee details');
      return;
    }
    setDetailOpen(true);
    setDetailLoading(true);
    setDetail(null);
    try {
      const qs = buildQuery({
        preset: filters.preset,
        from: filters.from,
        to: filters.to,
        location: '',
        employeeId: '',
        departmentId: '',
        projectId: '',
        taskStatus: '',
        ticketStatus: '',
      });
      const data = await api(`/kpis/dashboard/employees/${employeeId}?${qs}`);
      setDetail(data);
    } catch (e) {
      push(e instanceof Error ? e.message : 'Failed to load details');
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  }

  return (
    <div className="page-stack emp-page">
      <PageHeader
        title="Employees"
        description="Lock-hour ranking, working-hour targets, availability, and employee management."
        actions={
          canWrite ? (
            <Link className="btn btn-primary" to="/employees/new">
              + Add Employee
            </Link>
          ) : null
        }
      />

      <div className="card p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="emp-date-pills">
            {DATE_PRESETS.filter((p) => p.id !== 'custom').map((p) => (
              <button
                key={p.id}
                type="button"
                className={`emp-date-pill ${draft.preset === p.id ? 'is-active' : ''}`}
                onClick={() => {
                  const next = { ...draft, preset: p.id };
                  setDraft(next);
                  setFilters(next);
                  setPage(1);
                }}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              className={`emp-date-pill ${draft.preset === 'custom' ? 'is-active' : ''}`}
              onClick={() => setDraft((prev) => ({ ...prev, preset: 'custom' }))}
            >
              Custom Range
            </button>
          </div>
          <div className="text-xs text-[var(--text-muted)]">
            Asia/Kolkata · {rangeLabel || istTodayLabel()}
          </div>
        </div>

        {draft.preset === 'custom' ? (
          <div className="flex flex-wrap gap-2">
            <label className="text-xs text-[var(--text-muted)] space-y-1">
              From
              <input
                type="date"
                className="input"
                value={draft.from}
                onChange={(e) => setDraft((prev) => ({ ...prev, from: e.target.value }))}
              />
            </label>
            <label className="text-xs text-[var(--text-muted)] space-y-1">
              To
              <input
                type="date"
                className="input"
                value={draft.to}
                onChange={(e) => setDraft((prev) => ({ ...prev, to: e.target.value }))}
              />
            </label>
          </div>
        ) : null}

        <div className="toolbar emp-filter-toolbar">
          <input
            className="input"
            placeholder="Search by name, email or code..."
            value={draft.search}
            onChange={(e) => setDraft((prev) => ({ ...prev, search: e.target.value }))}
          />
          <select
            className="input"
            value={draft.designation}
            onChange={(e) => setDraft((prev) => ({ ...prev, designation: e.target.value }))}
          >
            <option value="">All Designations</option>
            {designations.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            className="input"
            value={draft.departmentId}
            onChange={(e) => setDraft((prev) => ({ ...prev, departmentId: e.target.value }))}
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            className="input"
            value={draft.location}
            onChange={(e) => setDraft((prev) => ({ ...prev, location: e.target.value }))}
          >
            <option value="">All Locations</option>
            <option value="NOIDA">Noida</option>
            <option value="LUCKNOW">Lucknow</option>
          </select>
          <select
            className="input"
            value={draft.projectId}
            onChange={(e) => setDraft((prev) => ({ ...prev, projectId: e.target.value }))}
          >
            <option value="">All Projects</option>
            {(filterOptions?.projects || []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            className="input"
            value={draft.availability}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                availability: e.target.value as EmployeeListFilters['availability'],
              }))
            }
          >
            <option value="">All Availability</option>
            <option value="busy">Busy / Running</option>
            <option value="assigned">Assigned</option>
            <option value="free">Free from Task</option>
            <option value="leave">On Leave</option>
          </select>
          <button type="button" className="btn btn-primary" onClick={applyDraft} disabled={loading}>
            Apply
          </button>
          <button type="button" className="btn btn-ghost" onClick={resetFilters}>
            Reset
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => load().catch(() => undefined)}
            disabled={loading}
          >
            Refresh
          </button>
        </div>
      </div>

      {loading && rows.length === 0 ? (
        <div className="space-y-5">
          <SkeletonCards count={9} />
          <SkeletonTable rows={10} cols={9} />
        </div>
      ) : (
        <>
          <EmployeeSummaryCards rows={filtered} />

          <div className="emp-tabs">
            {(
              [
                ['all', `All Employees (${tabCounts.all})`],
                ['busy', `Busy / Running (${tabCounts.busy})`],
                ['assigned', `Assigned (${tabCounts.assigned})`],
                ['free', `Free from Task (${tabCounts.free})`],
                ['leave', `On Leave (${tabCounts.leave})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`emp-tab ${filters.tab === key ? 'is-active' : ''}`}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <EmployeeListTable
            rows={filtered}
            canWrite={canWrite}
            canCall={canCall}
            selfUserId={user?.id}
            onView={openDetail}
            onCall={(row) => {
              // Unlock speakers/mic in the same click turn so remote audio can play after pickup.
              void unlockAudioPlayback();
              void navigator.mediaDevices
                .getUserMedia({ audio: true, video: false })
                .then((stream) => stream.getTracks().forEach((t) => t.stop()))
                .catch(() => undefined);
              setPeerCall({ userId: row.userId, name: row.fullName });
            }}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </>
      )}

      <EmployeeDetailDrawer
        open={detailOpen}
        loading={detailLoading}
        detail={detail as never}
        onClose={() => setDetailOpen(false)}
      />

      {peerCall ? (
        <EmployeePeerCall
          key={peerCall.userId}
          calleeUserId={peerCall.userId}
          calleeName={peerCall.name}
          onClose={() => setPeerCall(null)}
        />
      ) : null}
    </div>
  );
}
