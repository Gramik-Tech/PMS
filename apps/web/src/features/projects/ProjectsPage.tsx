import { FormEvent, useEffect, useMemo, useState } from 'react';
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
    load().catch((e) => push(e.message));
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
    <div className="space-y-5">
      <div>
        <h1 className="brand-serif text-3xl">
          {isProjectManager ? 'My Projects' : isEmployeeOnly ? 'My Projects' : 'Projects'}
        </h1>
        <p className="text-[var(--text-muted)] mt-1">
          {isProjectManager
            ? 'Status of projects where you are the manager. View only — no changes.'
            : isEmployeeOnly
              ? 'Only projects assigned to you are listed here.'
              : 'Create projects and assign a Project Manager + members.'}
        </p>
      </div>

      {canWrite ? (
        <form onSubmit={onCreate} className="card p-4 space-y-3">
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
            <button className="btn btn-primary">Create project</button>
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
      ) : null}

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
        {items.length === 0 ? (
          <div className="card empty-state md:col-span-2 xl:col-span-3">
            <strong>
              {isProjectManager || isEmployeeOnly
                ? 'No projects assigned to you yet'
                : 'No projects yet'}
            </strong>
            {isProjectManager
              ? 'Projects where you are the manager will show up here.'
              : isEmployeeOnly
                ? 'Assigned projects will show up here.'
                : 'Create a project to start assigning managers and members.'}
          </div>
        ) : (
          items.map((p) => (
            <div key={p.id} className="card p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-semibold text-lg">{p.name}</h2>
                <span className="badge">{p.status}</span>
              </div>
              <p className="text-sm text-[var(--text-muted)] min-h-10">
                {p.description || 'No description'}
              </p>
              <div className="text-sm">
                Status: <span className="font-semibold">{p.status}</span>
              </div>
              <div className="text-sm">Priority: {p.priority}</div>
              <div className="text-sm">Progress: {p.progress || 0}%</div>
              <div className="text-sm">Manager: {p.manager?.user.fullName || 'Unassigned'}</div>
              <div className="text-sm">Tasks: {p._count?.tasks ?? 0}</div>
              <div className="text-sm">
                Members:{' '}
                {(p.members || []).length
                  ? (p.members || []).map((m) => m.employee.user.fullName).join(', ')
                  : 'None'}
              </div>
              <div className="h-2 rounded-full bg-[var(--border)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)]"
                  style={{ width: `${p.progress || 0}%` }}
                />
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
                        className="btn btn-primary"
                        disabled={saving}
                        onClick={() => void saveEdit(p.id)}
                      >
                        {saving ? 'Saving…' : 'Save changes'}
                      </button>
                      <button
                        className="btn btn-ghost"
                        onClick={() => setEditingId(null)}
                        disabled={saving}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button className="btn btn-ghost mt-1" onClick={() => openEdit(p)}>
                    Edit project
                  </button>
                )
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
