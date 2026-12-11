import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../lib/toast';
import {
  EmployeeTaskRow,
  EmployeeWorkforceBoard,
} from '../dashboard/EmployeeWorkforceBoard';

type Workforce = {
  total: number;
  freeFromTask: number;
  busyOnTask: number;
  employeeTaskBoard: EmployeeTaskRow[];
};

export function EmployeesPage() {
  const { push } = useToast();
  const [workforce, setWorkforce] = useState<Workforce | null>(null);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: 'Lucknow@123',
    employeeCode: '',
    designation: '',
    location: 'NOIDA',
  });

  async function load() {
    const data = await api<Workforce>('/dashboard/workforce');
    setWorkforce(data);
  }

  useEffect(() => {
    load().catch((e) => push(e.message));
  }, []);

  const filteredRows = useMemo(() => {
    const rows = workforce?.employeeTaskBoard || [];
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        (e.location || '').toLowerCase().includes(q) ||
        (e.taskTitle || '').toLowerCase().includes(q) ||
        (e.projectName || '').toLowerCase().includes(q),
    );
  }, [workforce, search]);

  const freeCount = useMemo(
    () => filteredRows.filter((e) => e.freeFromTask).length,
    [filteredRows],
  );
  const busyCount = filteredRows.length - freeCount;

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
        location: 'NOIDA',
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
            Name, project, task, completed hours, running timer, and availability.
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm((v) => !v)}>
          {showForm ? 'Close' : 'Add employee'}
        </button>
      </div>

      <div className="toolbar">
        <input
          className="input"
          placeholder="Search name, email, code, location, project, task"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button className="btn btn-ghost" onClick={() => load().catch((e) => push(e.message))}>
          Refresh
        </button>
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
          <div className="md:col-span-2">
            <button className="btn btn-primary">Create</button>
          </div>
        </form>
      ) : null}

      {!workforce ? (
        <div className="text-[var(--text-muted)]">Loading employees…</div>
      ) : (
        <EmployeeWorkforceBoard
          rows={filteredRows}
          freeFromTask={freeCount}
          busyOnTask={busyCount}
        />
      )}
    </div>
  );
}
