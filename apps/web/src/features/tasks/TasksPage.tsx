import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../lib/toast';
import { useAuth } from '../../lib/auth';

type TaskStatus =
  | 'NEW'
  | 'TRIAGED'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'BLOCKED'
  | 'REVIEW'
  | 'COMPLETED';

type WorkSession = {
  id: string;
  startedAt: string;
  endedAt?: string | null;
  durationSec: number;
  isActive: boolean;
};

type Task = {
  id: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  priority: string;
  startDate?: string | null;
  dueDate?: string | null;
  createdAt: string;
  estimatedHours?: number;
  actualHours?: number;
  completionPercentage: number;
  assignments: { employee: { user: { fullName: string } } }[];
  project?: { id?: string; name: string } | null;
  workSessions?: WorkSession[];
};

function toDateInput(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

type Project = { id: string; name: string };

type PlanningItem = {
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

type PlanningResponse = {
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

const columns: TaskStatus[] = [
  'NEW',
  'TRIAGED',
  'ASSIGNED',
  'IN_PROGRESS',
  'BLOCKED',
  'REVIEW',
  'COMPLETED',
];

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

function formatTaskDate(iso?: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function activeSession(task: Task) {
  return task.workSessions?.find((s) => s.isActive) || null;
}

function liveElapsedSec(task: Task, nowMs: number) {
  const active = activeSession(task);
  if (!active) return Math.round((task.actualHours || 0) * 3600);
  const base = active.durationSec || 0;
  const running = Math.max(0, Math.floor((nowMs - new Date(active.startedAt).getTime()) / 1000));
  const completedSec = Math.round((task.actualHours || 0) * 3600);
  return completedSec + base + running;
}

function liveLockSec(item: PlanningItem, nowMs: number, generatedAtMs?: number) {
  if (!item.isTimerActive) return item.lockTimeSec;
  const sinceGen = generatedAtMs
    ? Math.max(0, Math.floor((nowMs - generatedAtMs) / 1000))
    : 0;
  return item.lockTimeSec + sinceGen;
}

export function TasksPage({ mode = 'all' }: { mode?: 'all' | 'mine' }) {
  const { push } = useToast();
  const { isEmployeeOnly, user } = useAuth();
  const mineOnly = mode === 'mine' || isEmployeeOnly;
  const myEmployeeId = user?.employee?.id || null;
  const [view, setView] = useState<'planning' | 'kanban' | 'list'>(
    mode === 'mine' ? 'list' : 'planning',
  );
  const [items, setItems] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [search, setSearch] = useState('');
  const [now, setNow] = useState(Date.now());
  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'MEDIUM',
    projectId: '',
    startDate: '',
    dueDate: '',
  });
  const [editing, setEditing] = useState<Task | null>(null);
  const [editForm, setEditForm] = useState({
    title: '',
    description: '',
    priority: 'MEDIUM',
    projectId: '',
    startDate: '',
    dueDate: '',
    status: 'ASSIGNED' as TaskStatus,
  });
  const [editBusy, setEditBusy] = useState(false);

  const [planDate, setPlanDate] = useState(todayIst);
  const [planEmployeeId, setPlanEmployeeId] = useState('');
  const [planning, setPlanning] = useState<PlanningResponse | null>(null);
  const [planLoading, setPlanLoading] = useState(false);

  async function loadPlanning() {
    setPlanLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('date', planDate || todayIst());
      if (planEmployeeId) params.set('employeeId', planEmployeeId);
      const data = await api<PlanningResponse>(`/it/tasks/planning?${params}`);
      setPlanning(data);
      if (
        data.selfOnly &&
        data.lockedEmployeeId &&
        planEmployeeId !== data.lockedEmployeeId
      ) {
        setPlanEmployeeId(data.lockedEmployeeId);
      }
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to load planning');
    } finally {
      setPlanLoading(false);
    }
  }

  async function loadWorkflow() {
    if (mineOnly && !myEmployeeId) {
      setItems([]);
      const projectRows = await api<Project[]>('/projects');
      setProjects(projectRows);
      return;
    }
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (mineOnly && myEmployeeId) params.set('assigneeId', myEmployeeId);
    const q = params.toString() ? `?${params}` : '';
    const [tasks, projectRows] = await Promise.all([
      api<Task[]>(`/it/tasks${q}`),
      api<Project[]>('/projects'),
    ]);
    setItems(tasks);
    setProjects(projectRows);
  }

  useEffect(() => {
    if (mode === 'mine') {
      setView('list');
      if (myEmployeeId) setPlanEmployeeId(myEmployeeId);
    }
  }, [mode, myEmployeeId]);

  useEffect(() => {
    if (view === 'planning') {
      loadPlanning().catch((e) => push(e.message));
    } else {
      loadWorkflow().catch((e) => push(e.message));
    }
  }, [view, planDate, planEmployeeId, mode, myEmployeeId]);

  const hasRunning = useMemo(() => {
    if (view === 'planning') {
      return Boolean(planning?.items.some((t) => t.isTimerActive));
    }
    return items.some((t) => Boolean(activeSession(t)));
  }, [view, planning, items]);

  useEffect(() => {
    if (!hasRunning) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasRunning]);

  const byStatus = useMemo(() => {
    const map = Object.fromEntries(columns.map((c) => [c, [] as Task[]])) as Record<
      TaskStatus,
      Task[]
    >;
    for (const t of items) map[t.status]?.push(t);
    return map;
  }, [items]);

  const generatedAtMs = planning ? new Date(planning.generatedAt).getTime() : undefined;

  const empLockTotals = useMemo(() => {
    if (!planning) return [] as { employeeId: string; name: string; sec: number }[];
    const map = new Map<string, { employeeId: string; name: string; sec: number }>();
    for (const row of planning.items) {
      const cur = map.get(row.employeeId) || {
        employeeId: row.employeeId,
        name: row.employeeName,
        sec: 0,
      };
      cur.sec += liveLockSec(row, now, generatedAtMs);
      map.set(row.employeeId, cur);
    }
    return [...map.values()].sort((a, b) => b.sec - a.sec);
  }, [planning, now, generatedAtMs]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (mineOnly && !myEmployeeId) {
      push('Employee profile required to create My Tasks');
      return;
    }
    try {
      await api('/it/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          priority: form.priority,
          projectId: form.projectId || undefined,
          startDate: form.startDate || undefined,
          dueDate: form.dueDate || undefined,
          // Always attach to self so My Tasks / planning filters can see it.
          assigneeId: myEmployeeId || undefined,
        }),
      });
      push(myEmployeeId ? 'Task created and assigned to you' : 'Task created');
      setForm({
        title: '',
        description: '',
        priority: 'MEDIUM',
        projectId: '',
        startDate: '',
        dueDate: '',
      });
      if (view === 'planning') await loadPlanning();
      else await loadWorkflow();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  function openEdit(task: Task) {
    setEditing(task);
    setEditForm({
      title: task.title,
      description: task.description || '',
      priority: task.priority || 'MEDIUM',
      projectId: task.project?.id || '',
      startDate: toDateInput(task.startDate),
      dueDate: toDateInput(task.dueDate),
      status: task.status,
    });
  }

  async function saveEdit(e?: FormEvent) {
    e?.preventDefault();
    if (!editing) return;
    const title = editForm.title.trim();
    if (title.length < 2) {
      push('Title must be at least 2 characters');
      return;
    }
    setEditBusy(true);
    try {
      await api(`/it/tasks/${editing.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title,
          description: editForm.description.trim() || undefined,
          priority: editForm.priority,
          projectId: editForm.projectId || '',
          startDate: editForm.startDate || '',
          dueDate: editForm.dueDate || '',
        }),
      });
      if (editForm.status !== editing.status) {
        await api(`/it/tasks/${editing.id}/status`, {
          method: 'POST',
          body: JSON.stringify({ status: editForm.status }),
        });
      }
      push('Task updated');
      setEditing(null);
      if (view === 'planning') await loadPlanning();
      else await loadWorkflow();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setEditBusy(false);
    }
  }

  async function startTimer(id: string) {
    try {
      await api(`/it/tasks/${id}/timer/start`, { method: 'POST', body: '{}' });
      push('Timer started');
      setNow(Date.now());
      if (view === 'planning') await loadPlanning();
      else await loadWorkflow();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function stopTimer(id: string) {
    try {
      await api(`/it/tasks/${id}/timer/stop`, { method: 'POST', body: '{}' });
      push('Timer stopped');
      setNow(Date.now());
      if (view === 'planning') await loadPlanning();
      else await loadWorkflow();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function moveStatus(id: string, status: TaskStatus) {
    try {
      await api(`/it/tasks/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      await loadWorkflow();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function markDone(task: Task) {
    try {
      if (activeSession(task)) {
        await api(`/it/tasks/${task.id}/timer/stop`, { method: 'POST', body: '{}' });
      }
      await api(`/it/tasks/${task.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
      push('Task marked done');
      setNow(Date.now());
      await loadWorkflow();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  const totalLiveLock = useMemo(() => {
    if (!planning) return 0;
    return planning.items.reduce((s, i) => s + liveLockSec(i, now, generatedAtMs), 0);
  }, [planning, now, generatedAtMs]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">
            {mode === 'mine'
              ? 'My Tasks'
              : view === 'planning'
                ? isEmployeeOnly
                  ? 'My Task Planning'
                  : 'Task Planning'
                : 'Tasks'}
          </h1>
          <p className="text-[var(--text-muted)] mt-1">
            {mode === 'mine'
              ? 'Your assigned tasks — start/stop timer and mark Done when finished.'
              : view === 'planning'
                ? 'Tickets and tasks with total lock time — default today, filter by employee or date.'
                : isEmployeeOnly
                  ? 'Create tasks, start/stop the timer, and mark Done when finished.'
                  : 'Workflow, assignment, and actual time tracking.'}
          </p>
        </div>
        {mode === 'all' ? (
          <div className="flex gap-2">
            <button
              className={`btn ${view === 'planning' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setView('planning')}
            >
              Planning
            </button>
            {!isEmployeeOnly ? (
              <>
                <button
                  className={`btn ${view === 'kanban' ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setView('kanban')}
                >
                  Kanban
                </button>
                <button
                  className={`btn ${view === 'list' ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setView('list')}
                >
                  List
                </button>
              </>
            ) : (
              <button
                className={`btn ${view === 'list' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setView('list')}
              >
                My Tasks
              </button>
            )}
          </div>
        ) : null}
      </div>

      {mode === 'all' && view === 'planning' ? (
        <>
          <div className="card p-3 space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs text-[var(--text-muted)] space-y-1">
                Date
                <input
                  type="date"
                  className="input"
                  value={planDate}
                  onChange={(e) => setPlanDate(e.target.value || todayIst())}
                />
              </label>
              {!planning?.selfOnly ? (
                <label className="text-xs text-[var(--text-muted)] space-y-1">
                  Employee
                  <select
                    className="input min-w-[200px]"
                    value={planEmployeeId}
                    onChange={(e) => setPlanEmployeeId(e.target.value)}
                  >
                    <option value="">All Employees</option>
                    {(planning?.employees || []).map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="text-xs text-[var(--text-muted)] space-y-1">
                  Employee
                  <input
                    className="input min-w-[180px]"
                    readOnly
                    disabled
                    value={
                      planning?.employees[0]?.name ||
                      user?.fullName ||
                      'You'
                    }
                  />
                </label>
              )}
              <button
                className="btn btn-ghost"
                onClick={() => setPlanDate(todayIst())}
                type="button"
              >
                Today
              </button>
              <button
                className="btn btn-primary"
                onClick={() => loadPlanning().catch((e) => push(e.message))}
                disabled={planLoading}
                type="button"
              >
                {planLoading ? 'Loading…' : 'Refresh'}
              </button>
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              Timezone Asia/Kolkata
              {planDate === todayIst() ? ' · Default: Today' : ''}
              {planning
                ? ` · ${planning.summary.taskCount} tasks · ${planning.summary.ticketCount} tickets · ${planning.summary.activeTimers} live`
                : ''}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="card p-4">
              <div className="text-xs text-[var(--text-muted)]">Total lock time</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                {formatHms(totalLiveLock)}
              </div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-[var(--text-muted)]">Items</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">
                {planning?.summary.totalItems ?? 0}
              </div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-[var(--text-muted)]">Tasks / Tickets</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">
                {planning?.summary.taskCount ?? 0}
                <span className="text-[var(--text-muted)] text-base font-normal"> / </span>
                {planning?.summary.ticketCount ?? 0}
              </div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-[var(--text-muted)]">Employees</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">
                {planning?.summary.employeeCount ?? 0}
              </div>
            </div>
          </div>

          {!planEmployeeId && empLockTotals.length > 1 ? (
            <div className="card p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-2">
                Lock time by employee
              </div>
              <div className="flex flex-wrap gap-2">
                {empLockTotals.map((e) => (
                  <button
                    key={e.employeeId}
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setPlanEmployeeId(e.employeeId)}
                    title="Filter to this employee"
                  >
                    {e.name}
                    <span className="ml-2 tabular-nums font-semibold" style={{ color: 'var(--accent)' }}>
                      {formatHms(e.sec)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="card table-card">
            {!planning || planning.items.length === 0 ? (
              <div className="empty-state">
                <strong>{planLoading ? 'Loading…' : 'No items for this date'}</strong>
                {planLoading
                  ? null
                  : 'Try another date, clear the employee filter, or create a task.'}
              </div>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Title</th>
                    <th>Employee</th>
                    <th>Status</th>
                    <th>Start</th>
                    <th>Due</th>
                    <th>Project</th>
                    <th>Lock time</th>
                    <th>Timer</th>
                  </tr>
                </thead>
                <tbody>
                  {planning.items.map((row) => {
                    const live = liveLockSec(row, now, generatedAtMs);
                    return (
                      <tr
                        key={`${row.kind}:${row.id}:${row.employeeId}`}
                        style={
                          row.isTimerActive
                            ? {
                                background:
                                  'color-mix(in srgb, var(--accent-soft) 70%, transparent)',
                              }
                            : undefined
                        }
                      >
                        <td>
                          <span className="badge">{row.kind === 'TICKET' ? 'Ticket' : 'Task'}</span>
                          {row.ticketNumber ? (
                            <div className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
                              {row.ticketNumber}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          <div className="font-medium">{row.title}</div>
                          <div className="text-xs text-[var(--text-muted)]">{row.priority}</div>
                        </td>
                        <td>{row.employeeName}</td>
                        <td>
                          <span className="badge">{row.status.replaceAll('_', ' ')}</span>
                        </td>
                        <td className="whitespace-nowrap">{formatTaskDate(row.startDate)}</td>
                        <td className="whitespace-nowrap">{formatTaskDate(row.dueDate)}</td>
                        <td>{row.project || '—'}</td>
                        <td>
                          <div
                            className="font-semibold tabular-nums"
                            style={{
                              fontVariantNumeric: 'tabular-nums',
                              color: row.isTimerActive ? 'var(--accent)' : 'var(--text)',
                              fontSize: row.isTimerActive ? '1.1rem' : '0.95rem',
                            }}
                          >
                            {formatHms(live)}
                          </div>
                          <div className="text-xs text-[var(--text-muted)]">
                            {row.lockTimeHours}h on {planning.date}
                          </div>
                        </td>
                        <td>
                          {row.isTimerActive ? (
                            <span className="badge" style={{ color: 'var(--accent)' }}>
                              Locked busy
                            </span>
                          ) : (
                            <span className="text-xs text-[var(--text-muted)]">Stopped</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      ) : null}

      {mode === 'mine' || view !== 'planning' ? (
        <>
          <form onSubmit={onCreate} className="card p-3 flex flex-wrap items-center gap-2">
            <input
              className="input flex-1 min-w-[180px]"
              placeholder="Task title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
            />
            <input
              className="input flex-1 min-w-[180px]"
              placeholder="Description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <select
              className="input flex-1 min-w-[160px]"
              value={form.projectId}
              onChange={(e) => setForm({ ...form, projectId: e.target.value })}
            >
              <option value="">Select project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <label className="text-xs text-[var(--text-muted)] flex flex-col gap-1">
              Start date
              <input
                type="date"
                className="input"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              />
            </label>
            <label className="text-xs text-[var(--text-muted)] flex flex-col gap-1">
              Due date
              <input
                type="date"
                className="input"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              />
            </label>
            <button className="btn btn-primary shrink-0">Create task</button>
          </form>

          {!mineOnly ? (
            <div className="toolbar">
              <input
                className="input"
                placeholder="Search tasks"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button
                className="btn btn-ghost"
                onClick={() => loadWorkflow().catch((e) => push(e.message))}
              >
                Search
              </button>
            </div>
          ) : null}

          {view === 'list' || mineOnly ? (
            <div className="card table-card">
              {items.length === 0 ? (
                <div className="empty-state">
                  <strong>
                    {mineOnly && !myEmployeeId
                      ? 'Employee profile required'
                      : 'No tasks yet'}
                  </strong>
                  {mineOnly && !myEmployeeId
                    ? 'Link an employee profile to your user to use My Tasks.'
                    : 'Create a task to start tracking work.'}
                </div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Project</th>
                      <th>Start</th>
                      <th>Due</th>
                      <th>Status</th>
                      <th>Logged</th>
                      <th>Live timer</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((t) => {
                      const running = activeSession(t);
                      const elapsed = liveElapsedSec(t, now);
                      const isDone = t.status === 'COMPLETED';
                      return (
                        <tr
                          key={t.id}
                          style={
                            running
                              ? {
                                  background:
                                    'color-mix(in srgb, var(--accent-soft) 70%, transparent)',
                                }
                              : undefined
                          }
                        >
                          <td>{t.title}</td>
                          <td>{t.project?.name || '—'}</td>
                          <td className="whitespace-nowrap">
                            {formatTaskDate(t.startDate || t.createdAt)}
                          </td>
                          <td className="whitespace-nowrap">{formatTaskDate(t.dueDate)}</td>
                          <td>
                            <span className="badge">{t.status}</span>
                          </td>
                          <td>
                            {t.actualHours ?? 0}h
                            {t.estimatedHours != null ? ` / ${t.estimatedHours}h` : ''}
                          </td>
                          <td>
                            <div
                              className="font-semibold tabular-nums"
                              style={{
                                fontVariantNumeric: 'tabular-nums',
                                color: running ? 'var(--accent)' : 'var(--text)',
                                fontSize: running ? '1.15rem' : '0.95rem',
                              }}
                            >
                              {formatHms(elapsed)}
                            </div>
                            <div className="text-xs text-[var(--text-muted)]">
                              {running ? 'Running…' : 'Stopped'}
                            </div>
                          </td>
                          <td className="space-x-2">
                            <button
                              className="btn btn-ghost"
                              onClick={() => openEdit(t)}
                            >
                              Edit
                            </button>
                            <button
                              className="btn btn-primary"
                              onClick={() => startTimer(t.id)}
                              disabled={Boolean(running) || isDone}
                            >
                              Start
                            </button>
                            <button
                              className="btn btn-ghost"
                              onClick={() => stopTimer(t.id)}
                              disabled={!running}
                            >
                              Stop
                            </button>
                            {!isDone ? (
                              <button className="btn btn-ghost" onClick={() => markDone(t)}>
                                Done
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          ) : (
            <div className="kanban-board">
              {columns.map((status) => (
                <div key={status} className="kanban-col">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-xs font-semibold tracking-wide uppercase text-[var(--text-muted)]">
                      {status.replaceAll('_', ' ')}
                    </h2>
                    <span className="badge">{byStatus[status].length}</span>
                  </div>
                  <div className="space-y-2">
                    {byStatus[status].length === 0 ? (
                      <div className="kanban-empty">No tasks</div>
                    ) : null}
                    {byStatus[status].map((t) => {
                      const running = activeSession(t);
                      return (
                        <div
                          key={t.id}
                          className="rounded-xl border border-[var(--border)] p-3 bg-[var(--bg-elevated)] shadow-sm"
                        >
                          <div className="font-medium text-sm">{t.title}</div>
                          <div className="text-xs text-[var(--text-muted)] mt-1">
                            {t.assignments[0]?.employee.user.fullName || 'Unassigned'}
                          </div>
                          <div
                            className="mt-2 text-sm font-semibold tabular-nums"
                            style={{ color: running ? 'var(--accent)' : 'var(--text-muted)' }}
                          >
                            {formatHms(liveElapsedSec(t, now))}
                            {running ? ' • live' : ''}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1">
                            <button
                              className="btn btn-ghost btn-sm"
                              onClick={() => openEdit(t)}
                            >
                              Edit
                            </button>
                            <button
                              className="btn btn-ghost btn-sm"
                              onClick={() => startTimer(t.id)}
                              disabled={Boolean(running)}
                            >
                              Start
                            </button>
                            <button
                              className="btn btn-ghost btn-sm"
                              onClick={() => stopTimer(t.id)}
                              disabled={!running}
                            >
                              Stop
                            </button>
                            {status !== 'COMPLETED' ? (
                              <button
                                className="btn btn-ghost btn-sm"
                                onClick={() => moveStatus(t.id, 'COMPLETED')}
                              >
                                Complete
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : null}

      {editing ? (
        <div className="tk-drawer-overlay" onClick={() => setEditing(null)}>
          <aside className="tk-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="tk-drawer-scroll">
              <div className="tk-drawer-head">
                <div>
                  <div className="text-xs text-[var(--text-muted)] uppercase tracking-wide">
                    Edit task
                  </div>
                  <h3>{editing.title}</h3>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setEditing(null)}
                >
                  Close
                </button>
              </div>

              <form onSubmit={(e) => void saveEdit(e)} className="space-y-3 mt-4">
                <label className="tk-field">
                  <span>Title</span>
                  <input
                    className="input"
                    value={editForm.title}
                    onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                    required
                    minLength={2}
                  />
                </label>
                <label className="tk-field">
                  <span>Description</span>
                  <textarea
                    className="input min-h-24 resize-y"
                    value={editForm.description}
                    onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                    placeholder="Optional details…"
                  />
                </label>
                <label className="tk-field">
                  <span>Priority</span>
                  <select
                    className="input"
                    value={editForm.priority}
                    onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })}
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="CRITICAL">Critical</option>
                  </select>
                </label>
                <label className="tk-field">
                  <span>Status</span>
                  <select
                    className="input"
                    value={editForm.status}
                    onChange={(e) =>
                      setEditForm({ ...editForm, status: e.target.value as TaskStatus })
                    }
                  >
                    {columns.map((s) => (
                      <option key={s} value={s}>
                        {s.replaceAll('_', ' ')}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="tk-field">
                  <span>Project</span>
                  <select
                    className="input"
                    value={editForm.projectId}
                    onChange={(e) => setEditForm({ ...editForm, projectId: e.target.value })}
                  >
                    <option value="">No project</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="tk-field-row">
                  <label className="tk-field" style={{ flex: 1 }}>
                    <span>Start date</span>
                    <input
                      type="date"
                      className="input"
                      value={editForm.startDate}
                      onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })}
                    />
                  </label>
                  <label className="tk-field" style={{ flex: 1 }}>
                    <span>Due date</span>
                    <input
                      type="date"
                      className="input"
                      value={editForm.dueDate}
                      onChange={(e) => setEditForm({ ...editForm, dueDate: e.target.value })}
                    />
                  </label>
                </div>
                <div className="flex gap-2 pt-2">
                  <button type="submit" className="btn btn-primary" disabled={editBusy}>
                    {editBusy ? 'Saving…' : 'Save changes'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={editBusy}
                    onClick={() => setEditing(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
