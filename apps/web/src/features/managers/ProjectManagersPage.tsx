import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../lib/toast';
import { useAuth } from '../../lib/auth';
import { PageHeader, EmptyState, SkeletonTable, SectionCard } from '../../components/ui';

type Employee = {
  id: string;
  employeeCode: string;
  designation?: string;
  location?: string;
  status: string;
  user: {
    fullName: string;
    email: string;
    isActive: boolean;
    roles?: { role: { key: string; name: string } }[];
  };
};

function formatLocation(location?: string) {
  if (location === 'LUCKNOW') return 'Lucknow';
  if (location === 'NOIDA') return 'Noida';
  return location || '—';
}

export function ProjectManagersPage() {
  const { push } = useToast();
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('employees.write');
  const [items, setItems] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: 'Lucknow@123',
    employeeCode: '',
    designation: 'Project Manager',
    location: 'LUCKNOW',
  });

  async function load() {
    const data = await api<Employee[]>('/employees');
    setItems(data);
  }

  useEffect(() => {
    setLoading(true);
    load()
      .catch((e) => push(e.message))
      .finally(() => setLoading(false));
  }, [push]);

  const managers = useMemo(
    () =>
      items.filter((e) =>
        (e.user.roles || []).some((r) => r.role.key === 'PROJECT_MANAGER'),
      ),
    [items],
  );

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/employees', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          role: 'PROJECT_MANAGER',
          designation: form.designation || 'Project Manager',
          location: form.location === 'LUCKNOW' ? 'LUCKNOW' : 'NOIDA',
        }),
      });
      push('Project manager created');
      setShowForm(false);
      setForm({
        fullName: '',
        email: '',
        password: 'Lucknow@123',
        employeeCode: '',
        designation: 'Project Manager',
        location: 'LUCKNOW',
      });
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Project Managers"
        description="Create managers, then assign them on a project. They can only view their project status — no edits."
        actions={
          canWrite ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowForm((v) => !v)}
            >
              {showForm ? 'Close' : 'Add project manager'}
            </button>
          ) : undefined
        }
      />

      {canWrite && showForm ? (
        <SectionCard title="New project manager">
        <form onSubmit={onCreate} className="grid md:grid-cols-2 gap-3">
          {(
            [
              ['fullName', 'Full name'],
              ['email', 'Email'],
              ['employeeCode', 'Employee code'],
              ['designation', 'Designation'],
              ['password', 'Password'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="space-y-1">
              <span className="text-sm">{label}</span>
              <input
                className="input"
                type={key === 'password' ? 'password' : key === 'email' ? 'email' : 'text'}
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                required={key !== 'designation'}
              />
            </label>
          ))}
          <label className="space-y-1">
            <span className="text-sm">Location</span>
            <select
              className="input"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              required
            >
              <option value="NOIDA">Noida</option>
              <option value="LUCKNOW">Lucknow</option>
            </select>
          </label>
          <div className="md:col-span-2 text-xs text-[var(--text-muted)]">
            Role is fixed to <b>PROJECT_MANAGER</b> (view-only: Dashboard, Projects, All
            Tickets, Employees, Task Planning).
          </div>
          <div className="md:col-span-2">
            <button type="submit" className="btn btn-primary">
              Create project manager
            </button>
          </div>
        </form>
        </SectionCard>
      ) : null}

      {loading ? (
        <SkeletonTable rows={5} cols={6} />
      ) : (
      <SectionCard title="All project managers" flush>
        {managers.length === 0 ? (
          <EmptyState
            title="No project managers yet"
            description="Add a project manager, then assign them when creating or editing a project."
            compact
          />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Email</th>
                <th>Location</th>
                <th>Designation</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {managers.map((e) => (
                <tr key={e.id}>
                  <td>{e.employeeCode}</td>
                  <td>{e.user.fullName}</td>
                  <td>{e.user.email}</td>
                  <td>{formatLocation(e.location)}</td>
                  <td>{e.designation || 'Project Manager'}</td>
                  <td>
                    <span className="badge">{e.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </SectionCard>
      )}
    </div>
  );
}
