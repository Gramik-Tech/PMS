import { useMemo, useState } from 'react';

export type EmployeeTaskRow = {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  designation?: string | null;
  department?: string | null;
  status: string;
  isActive: boolean;
  freeFromTask: boolean;
  runningTask?: { id: string; title: string; status: string } | null;
};

export function EmployeeWorkforceBoard({
  rows,
  freeFromTask,
  busyOnTask,
}: {
  rows: EmployeeTaskRow[];
  freeFromTask: number;
  busyOnTask: number;
}) {
  const [empFilter, setEmpFilter] = useState<'all' | 'free' | 'busy'>('all');

  const filteredEmployees = useMemo(() => {
    if (empFilter === 'free') return rows.filter((e) => e.freeFromTask);
    if (empFilter === 'busy') return rows.filter((e) => !e.freeFromTask);
    return rows;
  }, [rows, empFilter]);

  return (
    <div className="card table-card">
      <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-semibold">All employees</div>
          <div className="text-sm text-[var(--text-muted)]">
            Free from task = no running / in-progress task.
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['all', `All (${rows.length})`],
              ['free', `Free (${freeFromTask})`],
              ['busy', `Busy (${busyOnTask})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`btn text-sm ${empFilter === key ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setEmpFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {filteredEmployees.length === 0 ? (
        <div className="empty-state">
          <strong>No employees in this filter</strong>
          Try All or Free from task.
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
              <th>Availability</th>
              <th>Running task</th>
            </tr>
          </thead>
          <tbody>
            {filteredEmployees.map((e) => (
              <tr key={e.id}>
                <td>{e.employeeCode}</td>
                <td>{e.fullName}</td>
                <td>{e.email}</td>
                <td>{e.designation || '—'}</td>
                <td>{e.department || '—'}</td>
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
  );
}
