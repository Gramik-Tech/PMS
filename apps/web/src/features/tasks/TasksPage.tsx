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
  status: TaskStatus;
  priority: string;
  dueDate?: string | null;
  createdAt: string;
  estimatedHours?: number;
  actualHours?: number;
  completionPercentage: number;
  assignments: { employee: { user: { fullName: string } } }[];
  project?: { name: string } | null;
  workSessions?: WorkSession[];
};

type Project = { id: string; name: string };

const columns: TaskStatus[] = [
  'NEW',
  'TRIAGED',
  'ASSIGNED',
  'IN_PROGRESS',
  'BLOCKED',
  'REVIEW',
  'COMPLETED',
];

function formatHms(totalSec: number) {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatTaskDate(iso: string) {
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
  // actualHours already includes completed sessions; add current open session running time
  const completedSec = Math.round((task.actualHours || 0) * 3600);
  return completedSec + base + running;
}

export function TasksPage() {
  const { push } = useToast();
  const { isEmployeeOnly } = useAuth();
  const [items, setItems] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [view, setView] = useState<'kanban' | 'list'>(isEmployeeOnly ? 'list' : 'kanban');
  const [search, setSearch] = useState('');
  const [now, setNow] = useState(Date.now());
  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'MEDIUM',
    projectId: '',
  });

  async function load() {
    const q = search ? `?search=${encodeURIComponent(search)}` : '';
    const [tasks, projectRows] = await Promise.all([
      api<Task[]>(`/it/tasks${q}`),
      api<Project[]>('/projects'),
    ]);
    setItems(tasks);
    setProjects(projectRows);
  }

  useEffect(() => {
    load().catch((e) => push(e.message));
  }, []);

  const hasRunning = useMemo(
    () => items.some((t) => Boolean(activeSession(t))),
    [items],
  );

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

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/it/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          priority: form.priority,
          projectId: form.projectId || undefined,
        }),
      });
      push(isEmployeeOnly ? 'Task created and assigned to you' : 'Task created');
      setForm({ title: '', description: '', priority: 'MEDIUM', projectId: '' });
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function startTimer(id: string) {
    try {
      await api(`/it/tasks/${id}/timer/start`, { method: 'POST', body: '{}' });
      push('Timer started');
      setNow(Date.now());
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function stopTimer(id: string) {
    try {
      await api(`/it/tasks/${id}/timer/stop`, { method: 'POST', body: '{}' });
      push('Timer stopped');
      setNow(Date.now());
      await load();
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
      await load();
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
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="brand-serif text-3xl">
            {isEmployeeOnly ? 'My Tasks' : 'Tasks'}
          </h1>
          <p className="text-[var(--text-muted)] mt-1">
            {isEmployeeOnly
              ? 'Create tasks, start/stop the timer, and mark Done when finished.'
              : 'Workflow, assignment, and actual time tracking.'}
          </p>
        </div>
        {!isEmployeeOnly ? (
          <div className="flex gap-2">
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
          </div>
        ) : null}
      </div>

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
        <button className="btn btn-primary shrink-0">Create task</button>
      </form>

      {!isEmployeeOnly ? (
        <div className="toolbar">
          <input
            className="input"
            placeholder="Search tasks"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button className="btn btn-ghost" onClick={() => load().catch((e) => push(e.message))}>
            Search
          </button>
        </div>
      ) : null}

      {view === 'list' || isEmployeeOnly ? (
        <div className="card table-card">
          {items.length === 0 ? (
            <div className="empty-state">
              <strong>No tasks yet</strong>
              Create a task to start tracking work.
            </div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Project</th>
                  <th>Date</th>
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
                          ? { background: 'color-mix(in srgb, var(--accent-soft) 70%, transparent)' }
                          : undefined
                      }
                    >
                      <td>{t.title}</td>
                      <td>{t.project?.name || '—'}</td>
                      <td className="whitespace-nowrap">{formatTaskDate(t.createdAt)}</td>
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
    </div>
  );
}
