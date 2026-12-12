import { DashboardFiltersState, FilterOptions } from './dashboardTypes';

export function DashboardFilterBar({
  filters,
  draft,
  options,
  loading,
  lastUpdated,
  onDraftChange,
  onApply,
  onReset,
  onRefresh,
}: {
  filters: DashboardFiltersState;
  draft: DashboardFiltersState;
  options: FilterOptions | null;
  loading?: boolean;
  lastUpdated?: string | null;
  onDraftChange: (next: DashboardFiltersState) => void;
  onApply: () => void;
  onReset: () => void;
  onRefresh: () => void;
}) {
  const selfOnly = Boolean(options?.selfOnly);
  const employees = (options?.employees || []).filter((e) =>
    draft.location ? e.location === draft.location : true,
  );

  return (
    <div className="card p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-[var(--text)]">Filters</span>
          <span aria-hidden>·</span>
          <span>Timezone Asia/Kolkata</span>
          {filters.preset === 'today' ? (
            <>
              <span aria-hidden>·</span>
              <span>Default: Today</span>
            </>
          ) : null}
          {selfOnly ? (
            <>
              <span aria-hidden>·</span>
              <span>Your performance only</span>
            </>
          ) : null}
          {lastUpdated ? (
            <>
              <span aria-hidden>·</span>
              <span>Updated {new Date(lastUpdated).toLocaleTimeString('en-IN')}</span>
            </>
          ) : null}
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onRefresh} disabled={loading}>
          Refresh
        </button>
      </div>
      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-8">
        <label className="text-xs text-[var(--text-muted)] space-y-1">
          Date Range
          <select
            className="input w-full"
            value={draft.preset}
            onChange={(e) =>
              onDraftChange({ ...draft, preset: e.target.value as DashboardFiltersState['preset'] })
            }
          >
            {(options?.datePresets || [
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: 'this_week', label: 'This Week' },
              { id: 'last_week', label: 'Last Week' },
              { id: 'this_month', label: 'This Month' },
              { id: 'last_month', label: 'Last Month' },
              { id: 'custom', label: 'Custom Date Range' },
            ]).map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        {draft.preset === 'custom' ? (
          <>
            <label className="text-xs text-[var(--text-muted)] space-y-1">
              From
              <input
                type="date"
                className="input w-full"
                value={draft.from}
                onChange={(e) => onDraftChange({ ...draft, from: e.target.value })}
              />
            </label>
            <label className="text-xs text-[var(--text-muted)] space-y-1">
              To
              <input
                type="date"
                className="input w-full"
                value={draft.to}
                onChange={(e) => onDraftChange({ ...draft, to: e.target.value })}
              />
            </label>
          </>
        ) : null}
        {!selfOnly ? (
          <label className="text-xs text-[var(--text-muted)] space-y-1">
            Location
            <select
              className="input w-full"
              value={draft.location}
              onChange={(e) =>
                onDraftChange({
                  ...draft,
                  location: e.target.value,
                  employeeId: '',
                })
              }
            >
              <option value="">All Locations</option>
              {(options?.locations || []).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {!selfOnly ? (
          <label className="text-xs text-[var(--text-muted)] space-y-1">
            Employee
            <select
              className="input w-full"
              value={draft.employeeId}
              onChange={(e) => onDraftChange({ ...draft, employeeId: e.target.value })}
            >
              <option value="">All Employees</option>
              {employees.map((e) => (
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
              className="input w-full"
              disabled
              value={employees[0]?.name || 'You'}
              readOnly
            />
          </label>
        )}
        {!selfOnly ? (
          <label className="text-xs text-[var(--text-muted)] space-y-1">
            Department
            <select
              className="input w-full"
              value={draft.departmentId}
              onChange={(e) => onDraftChange({ ...draft, departmentId: e.target.value })}
            >
              <option value="">All Departments</option>
              {(options?.departments || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="text-xs text-[var(--text-muted)] space-y-1">
          Project
          <select
            className="input w-full"
            value={draft.projectId}
            onChange={(e) => onDraftChange({ ...draft, projectId: e.target.value })}
          >
            <option value="">All Projects</option>
            {(options?.projects || []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[var(--text-muted)] space-y-1">
          Task Status
          <select
            className="input w-full"
            value={draft.taskStatus}
            onChange={(e) => onDraftChange({ ...draft, taskStatus: e.target.value })}
          >
            <option value="">All (Running / Done)</option>
            {(options?.taskStatuses || []).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[var(--text-muted)] space-y-1">
          Ticket Status
          <select
            className="input w-full"
            value={draft.ticketStatus}
            onChange={(e) => onDraftChange({ ...draft, ticketStatus: e.target.value })}
          >
            <option value="">All (Open / Running / Closed)</option>
            {(options?.ticketStatuses || []).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={onApply} disabled={loading}>
          Apply Filters
        </button>
        <button className="btn btn-ghost" onClick={onReset} disabled={loading}>
          Reset
        </button>
      </div>
    </div>
  );
}
