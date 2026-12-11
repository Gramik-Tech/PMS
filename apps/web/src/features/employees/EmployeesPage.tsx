import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../lib/toast';

type Employee = {
  id: string;
  employeeCode: string;
  designation?: string;
  status: string;
  user: { fullName: string; email: string; isActive: boolean };
  department?: { name: string } | null;
  freeFromTask?: boolean;
  runningTask?: { id: string; title: string; status: string } | null;
};

export function EmployeesPage() {
  const { push } = useToast();
  const [items, setItems] = useState<Employee[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'free' | 'busy'>('all');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: 'Lucknow@123',
    employeeCode: '',
    designation: '',
  });

  async function load() {
    const data = await api<Employee[]>(
      `/employees${search ? `?search=${encodeURIComponent(search)}` : ''}`,
    );
    setItems(data);
  }

  useEffect(() => {
    load().catch((e) => push(e.message));
  }, []);

  const freeCount = useMemo(() => items.filter((e) => e.freeFromTask).length, [items]);
  const busyCount = items.length - freeCount;
  const visible = useMemo(() => {
    if (filter === 'free') return items.filter((e) => e.freeFromTask);
    if (filter === 'busy') return items.filter((e) => !e.freeFromTask);
    return items;
  }, [items, filter]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/employees', { method: 'POST', body: JSON.stringify(form) });
      push('Employee created');
      setShowForm(false);
      setForm({
        fullName: '',
        email: '',
        password: 'Lucknow@123',
        employeeCode: '',
        designation: '',
      });
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="brand-serif text-3xl">Employees</h1>
          <p className="text-[var(--text-muted)] mt-1">
            All employee data with Free from task status for people without a running task.
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm((v) => !v)}>
          {showForm ? 'Close' : 'Add employee'}
        </button>
      </div>

      <div className="toolbar">
        <input
          className="input"
          placeholder="Search name, email, code"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') load().catch((err) => push(err.message));
          }}
        />
        <button className="btn btn-ghost" onClick={() => load().catch((e) => push(e.message))}>
          Search
        </button>
        {(
          [
            ['all', `All (${items.length})`],
            ['free', `Free from task (${freeCount})`],
            ['busy', `Busy (${busyCount})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`btn text-sm ${filter === key ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {showForm ? (
        <form onSubmit={onCreate} className="card p-4 grid md:grid-cols-2 gap-3">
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
          <div className="md:col-span-2">
            <button className="btn btn-primary">Create</button>
          </div>
        </form>
      ) : null}

      <div className="card table-card">
        {visible.length === 0 ? (
          <div className="empty-state">
            <strong>No employees found</strong>
            Add a profile or try a different search/filter.
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Email</th>
                <th>Designation</th>
                <th>Department</th>
                <th>Status</th>
                <th>Availability</th>
                <th>Running task</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((e) => (
                <tr key={e.id}>
                  <td>{e.employeeCode}</td>
                  <td>{e.user.fullName}</td>
                  <td>{e.user.email}</td>
                  <td>{e.designation || '—'}</td>
                  <td>{e.department?.name || '—'}</td>
                  <td>
                    <span className={`badge ${e.status === 'ACTIVE' ? '' : 'status-offline'}`}>
                      {e.status}
                    </span>
                  </td>
                  <td>
                    <span className={`badge ${e.freeFromTask ? 'status-ok' : 'status-review'}`}>
                      {e.freeFromTask ? 'Free from task' : 'Busy'}
                    </span>
                  </td>
                  <td>{e.runningTask?.title || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
