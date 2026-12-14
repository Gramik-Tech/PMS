import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  EmptyState,
  PageLoading,
  SectionCard,
  SegmentedControl,
} from '../../components/ui';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import { WorkChatDrawer, type WorkChatTarget } from '../chat/WorkChatDrawer';
import {
  fetchEmployeeChatUnread,
  fetchTaskChatUnread,
} from '../chat/workChatApi';

export type PlanningItem = {
  kind: 'TASK' | 'TICKET';
  id: string;
  title: string;
  ticketNumber: string | null;
  status: string;
  priority: string;
  project: string | null;
  employeeId: string;
  employeeName: string;
  startDate: string | null;
  dueDate: string | null;
  lockTimeSec: number;
  lockTimeHours: number;
  lockTimeLabel: string;
  isTimerActive: boolean;
  timerStartedAt: string | null;
};

export type PlanningResponse = {
  generatedAt: string;
  selfOnly: boolean;
  lockedEmployeeId: string | null;
  date: string;
  range: { from: string; to: string; label: string };
  summary: {
    totalItems: number;
    taskCount: number;
    ticketCount: number;
    totalLockSec: number;
    totalLockLabel: string;
    totalLockHours: number;
    activeTimers: number;
    employeeCount: number;
  };
  employees: { id: string; name: string; employeeCode: string }[];
  items: PlanningItem[];
};

type EmpProfile = {
  id: string;
  employeeCode: string;
  location?: string | null;
  designation?: string | null;
  department?: { id?: string; name: string } | null;
  user: { fullName: string; email: string; isActive: boolean };
};

type Availability =
  | 'ASSIGNED'
  | 'FREE'
  | 'ON_LEAVE'
  | 'ALL_COMPLETED';

type EmpCard = {
  id: string;
  name: string;
  employeeCode: string;
  location: string | null;
  department: string | null;
  items: PlanningItem[];
  availability: Availability;
  taskCount: number;
  ticketCount: number;
  lockSec: number;
  running: number;
  completed: number;
  leaveType: string | null;
  leaveReason: string | null;
};

type Props = {
  planning: PlanningResponse | null;
  loading: boolean;
  planDate: string;
  onPlanDateChange: (date: string) => void;
  planEmployeeId: string;
  onPlanEmployeeIdChange: (id: string) => void;
  onRefresh: () => void;
  now: number;
  onEditTask?: (taskId: string) => void;
};

function todayIst(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatHms(totalSec: number) {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatLocation(location?: string | null) {
  if (location === 'LUCKNOW') return 'Lucknow';
  if (location === 'NOIDA') return 'Noida';
  return location || null;
}

function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

function isCompletedStatus(status: string) {
  return status === 'COMPLETED' || status === 'RESOLVED' || status === 'CLOSED';
}

function liveLockSec(item: PlanningItem, nowMs: number, generatedAtMs?: number) {
  if (!item.isTimerActive) return item.lockTimeSec;
  const sinceGen = generatedAtMs
    ? Math.max(0, Math.floor((nowMs - generatedAtMs) / 1000))
    : 0;
  return item.lockTimeSec + sinceGen;
}

function availabilityLabel(a: Availability) {
  switch (a) {
    case 'FREE':
      return 'Free from Tasks';
    case 'ON_LEAVE':
      return 'On Leave';
    case 'ALL_COMPLETED':
      return 'All Tasks Completed';
    default:
      return 'Assigned';
  }
}

function priorityClass(p: string) {
  const x = p.toUpperCase();
  if (x === 'CRITICAL' || x === 'HIGH') return 'plan-badge plan-badge-critical';
  if (x === 'MEDIUM') return 'plan-badge plan-badge-medium';
  return 'plan-badge plan-badge-low';
}

function statusClass(s: string) {
  if (isCompletedStatus(s)) return 'plan-badge plan-badge-ok';
  if (s.includes('PROGRESS') || s === 'IN_PROGRESS') return 'plan-badge plan-badge-progress';
  return 'plan-badge plan-badge-neutral';
}

export function TaskPlanningBoard({
  planning,
  loading,
  planDate,
  onPlanDateChange,
  planEmployeeId,
  onPlanEmployeeIdChange,
  onRefresh,
  now,
  onEditTask,
}: Props) {
  const { push } = useToast();
  const { hasPermission, isEmployeeOnly } = useAuth();
  const canAssign = hasPermission('tasks.assign') || hasPermission('tasks.write');
  const canManageLeave = hasPermission('employees.write');
  const canReadEmployees = hasPermission('employees.read');

  const [profiles, setProfiles] = useState<EmpProfile[]>([]);
  const [location, setLocation] = useState('');
  const [department, setDepartment] = useState('');
  const [availFilter, setAvailFilter] = useState<Availability | ''>('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<'employees' | 'tasks' | 'tickets'>('employees');
  const [sort, setSort] = useState<'name' | 'hours'>('name');

  const [leaveModal, setLeaveModal] = useState<{
    employeeId: string;
    name: string;
    hasWork: boolean;
  } | null>(null);
  const [leaveType, setLeaveType] = useState<'FULL_DAY' | 'HALF_DAY'>('FULL_DAY');
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leavesByEmp, setLeavesByEmp] = useState<
    Map<string, { leaveType: string; reason: string | null }>
  >(new Map());

  const [assignModal, setAssignModal] = useState<{
    employeeId: string;
    name: string;
  } | null>(null);
  const [assignForm, setAssignForm] = useState({
    title: '',
    description: '',
    priority: 'MEDIUM',
  });
  const [assignBusy, setAssignBusy] = useState(false);
  const [chatTarget, setChatTarget] = useState<WorkChatTarget | null>(null);
  const [empUnread, setEmpUnread] = useState<Record<string, number>>({});
  const [taskUnread, setTaskUnread] = useState<Record<string, number>>({});

  async function loadLeaves(date: string) {
    try {
      const data = await api<{
        date: string;
        items: Array<{
          employeeId: string;
          leaveType: string;
          reason: string | null;
        }>;
      }>(`/employees/day-leaves?date=${encodeURIComponent(date)}`);
      const map = new Map<string, { leaveType: string; reason: string | null }>();
      for (const row of data.items) {
        map.set(row.employeeId, { leaveType: row.leaveType, reason: row.reason });
      }
      setLeavesByEmp(map);
    } catch {
      setLeavesByEmp(new Map());
    }
  }

  useEffect(() => {
    if (!canReadEmployees) {
      setProfiles([]);
      return;
    }
    api<EmpProfile[]>('/employees')
      .then(setProfiles)
      .catch(() => setProfiles([]));
  }, [canReadEmployees]);

  useEffect(() => {
    void loadLeaves(planDate);
  }, [planDate, planning?.generatedAt]);

  useEffect(() => {
    if (!planning) return;
    const empIds = planning.employees.map((e) => e.id);
    const taskIds = planning.items.filter((i) => i.kind === 'TASK').map((i) => i.id);
    let cancelled = false;
    const tick = async () => {
      try {
        const [emp, task] = await Promise.all([
          empIds.length ? fetchEmployeeChatUnread(empIds) : Promise.resolve(null),
          taskIds.length ? fetchTaskChatUnread(taskIds) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        if (emp) setEmpUnread(emp.byEmployeeId || {});
        if (task) setTaskUnread(task.byTaskId || {});
      } catch {
        /* ignore */
      }
    };
    void tick();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void tick();
    }, 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [planning?.generatedAt, chatTarget]);

  const generatedAtMs = planning ? new Date(planning.generatedAt).getTime() : undefined;

  const profileById = useMemo(() => {
    const m = new Map<string, EmpProfile>();
    for (const p of profiles) m.set(p.id, p);
    return m;
  }, [profiles]);

  const locations = useMemo(() => {
    const set = new Set<string>();
    for (const p of profiles) {
      if (p.location) set.add(p.location);
    }
    return [...set].sort();
  }, [profiles]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const p of profiles) {
      if (p.department?.name) set.add(p.department.name);
    }
    return [...set].sort();
  }, [profiles]);

  const cards = useMemo(() => {
    if (!planning) return [] as EmpCard[];

    const itemsByEmp = new Map<string, PlanningItem[]>();
    for (const item of planning.items) {
      const list = itemsByEmp.get(item.employeeId) || [];
      list.push(item);
      itemsByEmp.set(item.employeeId, list);
    }

    const baseEmps =
      planEmployeeId
        ? planning.employees.filter((e) => e.id === planEmployeeId)
        : planning.employees;

    const rows: EmpCard[] = baseEmps.map((e) => {
      const items = itemsByEmp.get(e.id) || [];
      const profile = profileById.get(e.id);
      const taskCount = items.filter((i) => i.kind === 'TASK').length;
      const ticketCount = items.filter((i) => i.kind === 'TICKET').length;
      const lockSec = items.reduce(
        (s, i) => s + liveLockSec(i, now, generatedAtMs),
        0,
      );
      const running = items.filter((i) => i.isTimerActive).length;
      const completed = items.filter((i) => isCompletedStatus(i.status)).length;
      const leave = leavesByEmp.get(e.id);
      let availability: Availability = 'FREE';
      if (leave) availability = 'ON_LEAVE';
      else if (items.length === 0) availability = 'FREE';
      else if (items.every((i) => isCompletedStatus(i.status))) availability = 'ALL_COMPLETED';
      else availability = 'ASSIGNED';

      return {
        id: e.id,
        name: e.name,
        employeeCode: e.employeeCode,
        location: formatLocation(profile?.location) || null,
        department: profile?.department?.name || null,
        items,
        availability,
        taskCount,
        ticketCount,
        lockSec,
        running,
        completed,
        leaveType: leave?.leaveType || null,
        leaveReason: leave?.reason || null,
      };
    });

    return rows.filter((r) => {
      if (location && (profileById.get(r.id)?.location || '') !== location) return false;
      if (department && (r.department || '') !== department) return false;
      if (availFilter && r.availability !== availFilter) return false;
      return true;
    });
  }, [
    planning,
    planEmployeeId,
    profileById,
    location,
    department,
    availFilter,
    now,
    generatedAtMs,
    leavesByEmp,
  ]);

  const sortedCards = useMemo(() => {
    const rows = [...cards];
    if (sort === 'hours') rows.sort((a, b) => b.lockSec - a.lockSec);
    else rows.sort((a, b) => a.name.localeCompare(b.name));
    return rows;
  }, [cards, sort]);

  const summary = useMemo(() => {
    const totalEmployees = cards.length;
    const taskAssigned = cards.filter((c) => c.availability === 'ASSIGNED').length;
    const free = cards.filter((c) => c.availability === 'FREE').length;
    const onLeave = cards.filter((c) => c.availability === 'ON_LEAVE').length;
    const completedTasks = cards.reduce(
      (s, c) => s + c.items.filter((i) => i.kind === 'TASK' && isCompletedStatus(i.status)).length,
      0,
    );
    const runningTasks = cards.reduce((s, c) => s + c.running, 0);
    const totalTickets = cards.reduce((s, c) => s + c.ticketCount, 0);
    const totalHoursSec = cards.reduce((s, c) => s + c.lockSec, 0);
    return {
      totalEmployees,
      taskAssigned,
      free,
      onLeave,
      completedTasks,
      runningTasks,
      totalTickets,
      totalHoursSec,
    };
  }, [cards]);

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function expandAll() {
    setExpanded(new Set(sortedCards.map((c) => c.id)));
  }

  function collapseAll() {
    setExpanded(new Set());
  }

  function resetFilters() {
    onPlanDateChange(todayIst());
    onPlanEmployeeIdChange('');
    setLocation('');
    setDepartment('');
    setAvailFilter('');
  }

  function clickSummary(key: Availability | 'ALL' | 'RUNNING' | 'TICKETS' | 'COMPLETED') {
    if (key === 'ALL') setAvailFilter('');
    else if (key === 'ASSIGNED' || key === 'FREE' || key === 'ON_LEAVE' || key === 'ALL_COMPLETED') {
      setAvailFilter(key);
    } else if (key === 'RUNNING') {
      setAvailFilter('ASSIGNED');
    } else if (key === 'COMPLETED') {
      setAvailFilter('ALL_COMPLETED');
    } else if (key === 'TICKETS') {
      setTab('tickets');
    }
    setTab('employees');
  }

  async function submitAssign(e: FormEvent) {
    e.preventDefault();
    if (!assignModal) return;
    const title = assignForm.title.trim();
    if (title.length < 2) {
      push('Title must be at least 2 characters');
      return;
    }
    setAssignBusy(true);
    try {
      await api('/it/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description: assignForm.description.trim() || undefined,
          priority: assignForm.priority,
          assigneeId: assignModal.employeeId,
        }),
      });
      push(`Task assigned to ${assignModal.name}`);
      setAssignModal(null);
      setAssignForm({ title: '', description: '', priority: 'MEDIUM' });
      onRefresh();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Assign failed');
    } finally {
      setAssignBusy(false);
    }
  }

  async function confirmLeave() {
    if (!leaveModal) return;
    setLeaveBusy(true);
    try {
      await api(`/employees/${leaveModal.employeeId}/day-leave`, {
        method: 'POST',
        body: JSON.stringify({
          date: planDate,
          leaveType,
          reason: leaveReason.trim() || undefined,
        }),
      });
      push(`${leaveModal.name} marked on leave`);
      setLeaveModal(null);
      setLeaveReason('');
      setLeaveType('FULL_DAY');
      await loadLeaves(planDate);
      onRefresh();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not mark leave');
    } finally {
      setLeaveBusy(false);
    }
  }

  async function removeLeave(employeeId: string, name: string) {
    setLeaveBusy(true);
    try {
      await api(
        `/employees/${employeeId}/day-leave?date=${encodeURIComponent(planDate)}`,
        { method: 'DELETE' },
      );
      push(`Leave removed for ${name}`);
      await loadLeaves(planDate);
      onRefresh();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not remove leave');
    } finally {
      setLeaveBusy(false);
    }
  }

  const filteredFlatItems = useMemo(() => {
    const items = sortedCards.flatMap((c) =>
      c.items.map((i) => ({ ...i, _empName: c.name, _empId: c.id })),
    );
    if (tab === 'tasks') return items.filter((i) => i.kind === 'TASK');
    if (tab === 'tickets') return items.filter((i) => i.kind === 'TICKET');
    return items;
  }, [sortedCards, tab]);

  return (
    <div className="plan-board space-y-4">
      <SectionCard
        title="Filters"
        description="Asia/Kolkata · pick a date and narrow by location, department, or availability."
        bodyClassName="space-y-3"
      >
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-[var(--text-muted)] space-y-1">
            Date
            <input
              type="date"
              className="input"
              value={planDate}
              onChange={(e) => onPlanDateChange(e.target.value || todayIst())}
            />
          </label>
          {canReadEmployees && locations.length ? (
            <label className="text-xs text-[var(--text-muted)] space-y-1">
              Location
              <select
                className="input min-w-[140px]"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              >
                <option value="">All Locations</option>
                {locations.map((l) => (
                  <option key={l} value={l}>
                    {formatLocation(l)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {canReadEmployees && departments.length ? (
            <label className="text-xs text-[var(--text-muted)] space-y-1">
              Department
              <select
                className="input min-w-[160px]"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {!planning?.selfOnly ? (
            <label className="text-xs text-[var(--text-muted)] space-y-1">
              Employee
              <select
                className="input min-w-[180px]"
                value={planEmployeeId}
                onChange={(e) => onPlanEmployeeIdChange(e.target.value)}
              >
                <option value="">All Employees</option>
                {(planning?.employees || []).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="text-xs text-[var(--text-muted)] space-y-1">
            Availability
            <select
              className="input min-w-[160px]"
              value={availFilter}
              onChange={(e) => setAvailFilter(e.target.value as Availability | '')}
            >
              <option value="">All Status</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="FREE">Free from Tasks</option>
              <option value="ALL_COMPLETED">All Tasks Completed</option>
              <option value="ON_LEAVE">On Leave</option>
            </select>
          </label>
          <button className="btn btn-ghost" type="button" onClick={() => onPlanDateChange(todayIst())}>
            Today
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={loading}
            onClick={onRefresh}
          >
            {loading ? 'Loading…' : 'Refresh'}
          </button>
          <button className="btn btn-ghost" type="button" onClick={resetFilters}>
            Reset Filters
          </button>
        </div>
        <p className="text-xs text-[var(--text-muted)] m-0">
          {planDate === todayIst() ? 'Viewing today' : `Viewing ${planDate}`}
        </p>
      </SectionCard>

      <div className="plan-summary-grid">
        <button type="button" className="plan-summary plan-summary-mint" onClick={() => clickSummary('ALL')}>
          <span className="plan-summary-label">Total Employees</span>
          <span className="plan-summary-value">{summary.totalEmployees}</span>
        </button>
        <button type="button" className="plan-summary plan-summary-green" onClick={() => clickSummary('ASSIGNED')}>
          <span className="plan-summary-label">Task Assigned</span>
          <span className="plan-summary-value">{summary.taskAssigned}</span>
        </button>
        <button type="button" className="plan-summary plan-summary-blue" onClick={() => clickSummary('FREE')}>
          <span className="plan-summary-label">Free from Tasks</span>
          <span className="plan-summary-value">{summary.free}</span>
        </button>
        <button type="button" className="plan-summary plan-summary-amber" onClick={() => clickSummary('ON_LEAVE')}>
          <span className="plan-summary-label">On Leave</span>
          <span className="plan-summary-value">{summary.onLeave}</span>
        </button>
        <button type="button" className="plan-summary" onClick={() => clickSummary('COMPLETED')}>
          <span className="plan-summary-label">Completed (Tasks)</span>
          <span className="plan-summary-value">{summary.completedTasks}</span>
        </button>
        <button type="button" className="plan-summary" onClick={() => clickSummary('RUNNING')}>
          <span className="plan-summary-label">Running (Tasks)</span>
          <span className="plan-summary-value">{summary.runningTasks}</span>
        </button>
        <button type="button" className="plan-summary" onClick={() => clickSummary('TICKETS')}>
          <span className="plan-summary-label">Tickets</span>
          <span className="plan-summary-value">{summary.totalTickets}</span>
        </button>
        <div className="plan-summary">
          <span className="plan-summary-label">Total Hours</span>
          <span className="plan-summary-value tabular-nums">{formatHms(summary.totalHoursSec)}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          aria-label="Planning data view"
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            {
              value: 'employees',
              label: 'Employee wise',
              count: sortedCards.length,
            },
            {
              value: 'tasks',
              label: 'Assigned tasks',
              count: sortedCards.reduce((s, c) => s + c.taskCount, 0),
            },
            {
              value: 'tickets',
              label: 'Tickets',
              count: summary.totalTickets,
            },
          ]}
        />
        <div className="flex flex-wrap gap-2 items-center">
          <select
            className="input"
            style={{ width: 'auto' }}
            value={sort}
            onChange={(e) => setSort(e.target.value as 'name' | 'hours')}
          >
            <option value="name">Name A–Z</option>
            <option value="hours">Hours high–low</option>
          </select>
          {tab === 'employees' ? (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={expandAll}>
                Expand All
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={collapseAll}>
                Collapse All
              </button>
            </>
          ) : null}
        </div>
      </div>

      {loading && !planning ? (
        <PageLoading label="Loading task planning…" />
      ) : tab === 'employees' ? (
        <div className="space-y-3">
          {sortedCards.length === 0 ? (
            <EmptyState
              title="No employees match filters"
              description="Try clearing filters or picking another date."
              action={
                <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
                  Reset filters
                </button>
              }
            />
          ) : (
            sortedCards.map((card) => {
              const open = expanded.has(card.id);
              return (
                <div key={card.id} className="plan-emp-card">
                  <div className="plan-emp-head">
                    <button
                      type="button"
                      className="plan-emp-main"
                      onClick={() => toggle(card.id)}
                      aria-expanded={open}
                    >
                      <div className="plan-avatar">{initials(card.name)}</div>
                      <div className="min-w-0 text-left">
                        <div className="font-semibold truncate">{card.name}</div>
                        <div className="text-xs text-[var(--text-muted)] truncate">
                          {[card.department, card.location].filter(Boolean).join(' · ') ||
                            card.employeeCode}
                        </div>
                      </div>
                      <span
                        className={`plan-avail ${
                          card.availability === 'FREE'
                            ? 'is-free'
                            : card.availability === 'ON_LEAVE'
                              ? 'is-leave'
                              : 'is-assigned'
                        }`}
                      >
                        {availabilityLabel(card.availability)}
                      </span>
                      <div className="plan-emp-stats">
                        {card.availability === 'ON_LEAVE' ? (
                          <span>
                            {card.leaveType === 'HALF_DAY' ? 'Half Day' : 'Full Day'}
                            {card.leaveReason ? ` · ${card.leaveReason}` : ' · Leave'}
                          </span>
                        ) : (
                          <>
                            <span>{card.taskCount} Tasks</span>
                            <span>
                              {card.ticketCount} Ticket{card.ticketCount === 1 ? '' : 's'}
                            </span>
                            <span className="tabular-nums">
                              {formatHms(card.lockSec)} hrs
                            </span>
                          </>
                        )}
                      </div>
                    </button>
                    <div className="plan-emp-actions">
                      {canManageLeave && !isEmployeeOnly ? (
                        card.availability === 'ON_LEAVE' ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: '#b91c1c' }}
                            disabled={leaveBusy}
                            onClick={() => void removeLeave(card.id, card.name)}
                          >
                            Remove Leave
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              setLeaveModal({
                                employeeId: card.id,
                                name: card.name,
                                hasWork: card.items.length > 0,
                              })
                            }
                          >
                            Mark On Leave
                          </button>
                        )
                      ) : null}
                      {canAssign && !isEmployeeOnly ? (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() =>
                            setAssignModal({ employeeId: card.id, name: card.name })
                          }
                        >
                          + Assign Task
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          setChatTarget({
                            kind: 'employee',
                            employeeId: card.id,
                            title: card.name,
                          })
                        }
                      >
                        Chat
                        {(empUnread[card.id] || 0) > 0 ? (
                          <span className="work-chat-badge">
                            {empUnread[card.id] > 9 ? '9+' : empUnread[card.id]}
                          </span>
                        ) : null}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => toggle(card.id)}
                        aria-label={open ? 'Collapse' : 'Expand'}
                      >
                        {open ? '▴' : '▾'}
                      </button>
                    </div>
                  </div>

                  {open ? (
                    <div className="plan-emp-body">
                      {card.items.length === 0 ? (
                        <div className="plan-empty-row text-sm text-[var(--text-muted)] px-3 py-4">
                          No tasks or tickets assigned for the selected date.
                        </div>
                      ) : (
                        <div className="tk-table-wrap">
                          <table className="table plan-table">
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>Type</th>
                                <th>ID</th>
                                <th>Title</th>
                                <th>Project</th>
                                <th>Priority</th>
                                <th>Status</th>
                                <th>Lock Time</th>
                                <th>Working Hours</th>
                                <th>Timer</th>
                                <th>Action</th>
                              </tr>
                            </thead>
                            <tbody>
                              {card.items.map((row, idx) => {
                                const live = liveLockSec(row, now, generatedAtMs);
                                return (
                                  <tr key={`${row.kind}:${row.id}`}>
                                    <td>{idx + 1}</td>
                                    <td>
                                      <span
                                        className={`plan-badge ${
                                          row.kind === 'TICKET'
                                            ? 'plan-badge-ticket'
                                            : 'plan-badge-task'
                                        }`}
                                      >
                                        {row.kind === 'TICKET' ? 'Ticket' : 'Task'}
                                      </span>
                                    </td>
                                    <td className="tabular-nums text-xs">
                                      {row.ticketNumber || row.id.slice(-8)}
                                    </td>
                                    <td className="font-medium">{row.title}</td>
                                    <td>{row.project || '—'}</td>
                                    <td>
                                      <span className={priorityClass(row.priority)}>
                                        {row.priority}
                                      </span>
                                    </td>
                                    <td>
                                      <span className={statusClass(row.status)}>
                                        {row.status.replaceAll('_', ' ')}
                                      </span>
                                    </td>
                                    <td className="tabular-nums font-semibold">
                                      {formatHms(live)}
                                    </td>
                                    <td className="tabular-nums">
                                      {live > 0 ? formatHms(live) : '—'}
                                    </td>
                                    <td>
                                      {row.isTimerActive ? (
                                        <span className="plan-badge plan-badge-progress">
                                          Locked busy
                                        </span>
                                      ) : (
                                        <span className="text-xs text-[var(--text-muted)]">
                                          Stopped
                                        </span>
                                      )}
                                    </td>
                                    <td>
                                      <div className="flex flex-wrap gap-1">
                                        {row.kind === 'TASK' ? (
                                          <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            onClick={() =>
                                              setChatTarget({
                                                kind: 'task',
                                                taskId: row.id,
                                                title: row.title,
                                              })
                                            }
                                          >
                                            Chat
                                            {(taskUnread[row.id] || 0) > 0 ? (
                                              <span className="work-chat-badge">
                                                {taskUnread[row.id] > 9
                                                  ? '9+'
                                                  : taskUnread[row.id]}
                                              </span>
                                            ) : null}
                                          </button>
                                        ) : null}
                                        {row.kind === 'TASK' && onEditTask && canAssign ? (
                                          <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => onEditTask(row.id)}
                                          >
                                            View Details
                                          </button>
                                        ) : row.kind === 'TICKET' ? (
                                          <Link
                                            to="/support-desk"
                                            className="btn btn-ghost btn-sm"
                                          >
                                            View Details
                                          </Link>
                                        ) : null}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="card table-card">
          {filteredFlatItems.length === 0 ? (
            <EmptyState
              compact
              title={`No ${tab === 'tickets' ? 'tickets' : 'tasks'} for this date`}
            />
          ) : (
            <table className="table plan-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Employee</th>
                  <th>Type</th>
                  <th>ID</th>
                  <th>Title</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Lock Time</th>
                </tr>
              </thead>
              <tbody>
                {filteredFlatItems.map((row, idx) => (
                  <tr key={`${row.kind}:${row.id}:${row._empId}`}>
                    <td>{idx + 1}</td>
                    <td>{row._empName}</td>
                    <td>
                      <span
                        className={`plan-badge ${
                          row.kind === 'TICKET' ? 'plan-badge-ticket' : 'plan-badge-task'
                        }`}
                      >
                        {row.kind === 'TICKET' ? 'Ticket' : 'Task'}
                      </span>
                    </td>
                    <td className="tabular-nums text-xs">
                      {row.ticketNumber || '—'}
                    </td>
                    <td>{row.title}</td>
                    <td>
                      <span className={priorityClass(row.priority)}>{row.priority}</span>
                    </td>
                    <td>
                      <span className={statusClass(row.status)}>
                        {row.status.replaceAll('_', ' ')}
                      </span>
                    </td>
                    <td className="tabular-nums">
                      {formatHms(liveLockSec(row, now, generatedAtMs))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {leaveModal ? (
        <div className="tk-drawer-overlay" onClick={() => setLeaveModal(null)}>
          <div className="plan-modal card" onClick={(e) => e.stopPropagation()}>
            <h3 className="section-card-title text-lg">Mark On Leave</h3>
            <p className="section-card-desc mt-1">
              {leaveModal.name} · {planDate}
            </p>
            {leaveModal.hasWork ? (
              <div className="mt-3 rounded-lg border border-amber-300/60 bg-amber-50/80 dark:bg-amber-950/30 px-3 py-2 text-sm">
                This employee already has assigned tasks/tickets for this date. Leave will be
                marked without removing that work.
              </div>
            ) : null}
            <label className="tk-field mt-3">
              <span>Leave type</span>
              <select
                className="input"
                value={leaveType}
                onChange={(e) =>
                  setLeaveType(e.target.value as 'FULL_DAY' | 'HALF_DAY')
                }
              >
                <option value="FULL_DAY">Full Day</option>
                <option value="HALF_DAY">Half Day</option>
              </select>
            </label>
            <label className="tk-field mt-2">
              <span>Reason (optional)</span>
              <input
                className="input"
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="Personal / Sick / …"
              />
            </label>
            <div className="flex gap-2 mt-4">
              <button
                type="button"
                className="btn btn-primary"
                disabled={leaveBusy}
                onClick={() => void confirmLeave()}
              >
                {leaveBusy ? 'Saving…' : 'Confirm Leave'}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={leaveBusy}
                onClick={() => setLeaveModal(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {assignModal ? (
        <div className="tk-drawer-overlay" onClick={() => setAssignModal(null)}>
          <div className="plan-modal card" onClick={(e) => e.stopPropagation()}>
            <h3 className="section-card-title text-lg">Assign Task</h3>
            <p className="section-card-desc mt-1">To {assignModal.name}</p>
            <form onSubmit={(e) => void submitAssign(e)} className="space-y-3 mt-3">
              <label className="tk-field">
                <span>Title</span>
                <input
                  className="input"
                  value={assignForm.title}
                  onChange={(e) => setAssignForm({ ...assignForm, title: e.target.value })}
                  required
                  minLength={2}
                />
              </label>
              <label className="tk-field">
                <span>Description</span>
                <textarea
                  className="input min-h-20 resize-y"
                  value={assignForm.description}
                  onChange={(e) =>
                    setAssignForm({ ...assignForm, description: e.target.value })
                  }
                />
              </label>
              <label className="tk-field">
                <span>Priority</span>
                <select
                  className="input"
                  value={assignForm.priority}
                  onChange={(e) => setAssignForm({ ...assignForm, priority: e.target.value })}
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="CRITICAL">Critical</option>
                </select>
              </label>
              <div className="flex gap-2">
                <button type="submit" className="btn btn-primary" disabled={assignBusy}>
                  {assignBusy ? 'Assigning…' : 'Assign Task'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setAssignModal(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <WorkChatDrawer target={chatTarget} onClose={() => setChatTarget(null)} />
    </div>
  );
}
