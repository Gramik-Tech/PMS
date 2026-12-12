import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  EmptyState,
  PageHeader,
  SkeletonCards,
  SectionCard,
} from '../../components/ui';
import { api } from '../../lib/api';
import { useToast } from '../../lib/toast';
import { useAuth } from '../../lib/auth';

type Employee = {
  id: string;
  employeeCode: string;
  user: {
    fullName: string;
    email: string;
    roles?: { role: { key: string; name: string } }[];
  };
};

type ProjectMember = {
  employeeId: string;
  employee: { user: { fullName: string } };
};

type Project = {
  id: string;
  name: string;
  description?: string;
  status: string;
  priority: string;
  progress: number;
  managerId?: string | null;
  manager?: { id?: string; user: { fullName: string } } | null;
  members?: ProjectMember[];
  _count?: { tasks: number };
  taskStats?: { total: number; completed: number };
};

export function ProjectsPage() {
  const { push } = useToast();
  const { isEmployeeOnly, isProjectManager, hasPermission } = useAuth();
  const [items, setItems] = useState<Project[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [form, setForm] = useState({
    name: '',
    description: '',
    priority: 'MEDIUM',
    managerId: '',
    memberIds: [] as string[],
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    description: '',
    status: 'ACTIVE',
    priority: 'MEDIUM',
    progress: 0,
    managerId: '',
    memberIds: [] as string[],
  });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const canWrite = hasPermission('projects.write') && !isEmployeeOnly && !isProjectManager;

  const projectStatuses = ['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] as const;
  const priorities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

  const managerCandidates = useMemo(() => {
    const pms = employees.filter((e) =>
      (e.user.roles || []).some((r) => r.role.key === 'PROJECT_MANAGER'),
    );
    return pms.length ? pms : employees;
  }, [employees]);

  async function load() {
    setItems(await api<Project[]>('/projects'));
  }

  useEffect(() => {
    setLoading(true);
    load()
      .catch((e) => push(e.message))
      .finally(() => setLoading(false));
  }, [push]);

  useEffect(() => {
    if (!canWrite) return;
    api<Employee[]>('/employees')
      .then(setEmployees)
      .catch((e) => push(e.message));
  }, [canWrite, push]);

  function toggleMember(list: string[], id: string) {
    return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          description: form.description,
          priority: form.priority,
          status: 'ACTIVE',
          managerId: form.managerId || undefined,
          memberIds: form.memberIds,
        }),
      });
      push('Project created');
      setForm({
        name: '',
        description: '',
        priority: 'MEDIUM',
        managerId: '',
        memberIds: [],
      });
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  function openEdit(project: Project) {
    setEditingId(project.id);
    setEditForm({
      name: project.name,
      description: project.description || '',
      status: project.status || 'ACTIVE',
      priority: project.priority || 'MEDIUM',
      progress: project.progress || 0,
      managerId: project.managerId || project.manager?.id || '',
      memberIds: (project.members || []).map((m) => m.employeeId),
    });
  }

  async function saveEdit(projectId: string) {
    if (!editForm.name.trim()) {
      push('Project name is required');
      return;
    }
    setSaving(true);
    try {
      await api(`/projects/${projectId}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editForm.name.trim(),
          description: editForm.description.trim() || undefined,
          status: editForm.status,
          priority: editForm.priority,
          progress: Number(editForm.progress) || 0,
          managerId: editForm.managerId || null,
          memberIds: editForm.memberIds,
        }),
      });
      push('Project updated');
      setEditingId(null);
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to update');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-stack">
      <PageHeader
        title={isEmployeeOnly ? 'My Projects' : 'Projects'}
        description={
          isProjectManager
            ? 'All projects — view only, no changes.'
            : isEmployeeOnly
              ? 'Only projects assigned to you are listed here.'
              : 'Create projects and assign a Project Manager + members.'
        }
      />

      {canWrite ? (
        <SectionCard title="Create project">
        <form onSubmit={onCreate} className="space-y-3">
          <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-3">
            <input
              className="input"
              placeholder="Project name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
            <input
              className="input"
              placeholder="Description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <select
              className="input"
              value={form.managerId}
              onChange={(e) => setForm({ ...form, managerId: e.target.value })}
            >
              <option value="">Select manager</option>
              {managerCandidates.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.user.fullName} ({emp.employeeCode})
                </option>
              ))}
            </select>
            <button type="submit" className="btn btn-primary">
              Create project
            </button>
          </div>
          {employees.length > 0 ? (
            <div>
              <div className="text-sm font-medium mb-2">Assign employees (optional)</div>
              <div className="flex flex-wrap gap-2">
                {employees.map((emp) => {
                  const selected = form.memberIds.includes(emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      className={`btn chip ${selected ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() =>
                        setForm({
                          ...form,
                          memberIds: toggleMember(form.memberIds, emp.id),
                        })
                      }
                    >
                      {emp.user.fullName}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="text-sm text-[var(--text-muted)]">
              No people yet. Add Project Managers first, then employees for members.
            </p>
          )}
        </form>
        </SectionCard>
      ) : null}

      {loading && items.length === 0 ? (
        <SkeletonCards count={6} />
      ) : (
      <div className="card-grid">
        {!loading && items.length === 0 ? (
          <div className="md:col-span-2 xl:col-span-3">
            <EmptyState
              title={isEmployeeOnly ? 'No projects assigned to you yet' : 'No projects yet'}
              description={
                isEmployeeOnly
                  ? 'Assigned projects will show up here.'
                  : isProjectManager
                    ? 'Projects created by admins will appear here.'
                    : 'Create a project to start assigning managers and members.'
              }
            />
          </div>
        ) : (
          items.map((p) => (
            <div key={p.id} className="card project-card">
              <div className="flex items-start justify-between gap-2">
                <h2 className="project-card-title">{p.name}</h2>
                <span className="badge">{p.status.replaceAll('_', ' ')}</span>
              </div>
              <p className="text-sm text-[var(--text-muted)] line-clamp-2 min-h-[2.5rem]">
                {p.description || 'No description'}
              </p>
              <div className="project-card-meta">
                <span className="badge">{p.priority}</span>
                <span className="text-xs text-[var(--text-muted)]">
                  {p._count?.tasks ?? 0} tasks
                </span>
              </div>
              <div className="text-sm text-[var(--text-muted)]">
                Manager:{' '}
                <span className="text-[var(--text)] font-medium">
                  {p.manager?.user.fullName || 'Unassigned'}
                </span>
              </div>
              <div className="text-sm text-[var(--text-muted)]">
                Members:{' '}
                <span className="text-[var(--text)]">
                  {(p.members || []).length
                    ? (p.members || []).map((m) => m.employee.user.fullName).join(', ')
                    : 'None'}
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-[var(--text-muted)]">
                  <span>Progress</span>
                  <span className="tabular-nums font-medium text-[var(--text)]">
                    {Math.min(100, Math.max(0, p.progress ?? 0))}%
                    {p.taskStats && p.taskStats.total > 0
                      ? ` · ${p.taskStats.completed}/${p.taskStats.total} tasks`
                      : ''}
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.min(100, Math.max(0, p.progress ?? 0))}%`,
                    }}
                  />
                </div>
              </div>

              {canWrite ? (
                editingId === p.id ? (
                  <div className="pt-2 space-y-3 border-t border-[var(--border)]">
                    <div className="grid gap-2">
                      <label className="block space-y-1">
                        <span className="text-sm font-medium">Name</span>
                        <input
                          className="input"
                          value={editForm.name}
                          onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                          required
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-sm font-medium">Description</span>
                        <input
                          className="input"
                          value={editForm.description}
                          onChange={(e) =>
                            setEditForm({ ...editForm, description: e.target.value })
                          }
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-1">
                          <span className="text-sm font-medium">Status</span>
                          <select
                            className="input"
                            value={editForm.status}
                            onChange={(e) =>
                              setEditForm({ ...editForm, status: e.target.value })
                            }
                          >
                            {projectStatuses.map((s) => (
                              <option key={s} value={s}>
                                {s.replaceAll('_', ' ')}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block space-y-1">
                          <span className="text-sm font-medium">Priority</span>
                          <select
                            className="input"
                            value={editForm.priority}
                            onChange={(e) =>
                              setEditForm({ ...editForm, priority: e.target.value })
                            }
                          >
                            {priorities.map((pr) => (
                              <option key={pr} value={pr}>
                                {pr}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <label className="block space-y-1">
                        <span className="text-sm font-medium">
                          Progress ({editForm.progress}%)
                        </span>
                        <input
                          className="w-full"
                          type="range"
                          min={0}
                          max={100}
                          value={editForm.progress}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              progress: Number(e.target.value) || 0,
                            })
                          }
                        />
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-sm font-medium">Manager</span>
                      <select
                        className="input"
                        value={editForm.managerId}
                        onChange={(e) =>
                          setEditForm({ ...editForm, managerId: e.target.value })
                        }
                      >
                        <option value="">Unassigned</option>
                        {managerCandidates.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.user.fullName} ({emp.employeeCode})
                          </option>
                        ))}
                      </select>
                    </label>
                    <div>
                      <div className="text-sm font-medium mb-2">Members</div>
                      <div className="flex flex-wrap gap-2">
                        {employees.map((emp) => {
                          const selected = editForm.memberIds.includes(emp.id);
                          return (
                            <button
                              key={emp.id}
                              type="button"
                              className={`btn chip ${selected ? 'btn-primary' : 'btn-ghost'}`}
                              onClick={() =>
                                setEditForm({
                                  ...editForm,
                                  memberIds: toggleMember(editForm.memberIds, emp.id),
                                })
                              }
                            >
                              {emp.user.fullName}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={saving}
                        onClick={() => void saveEdit(p.id)}
                      >
                        {saving ? 'Saving…' : 'Save changes'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setEditingId(null)}
                        disabled={saving}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => openEdit(p)}
                  >
                    Edit project
                  </button>
                )
              ) : null}
            </div>
          ))
        )}
      </div>
      )}
    </div>
  );
}
