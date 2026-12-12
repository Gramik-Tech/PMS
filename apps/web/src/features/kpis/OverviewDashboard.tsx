import {
  Cell,
  Bar,
  BarChart,
  CartesianGrid,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState, PageError, Skeleton } from '../../components/ui';
import {
  OverviewResponse,
  formatHours,
  formatPct,
  shortDate,
  statusBadgeClass,
} from './dashboardTypes';

const COLORS = ['#00865e', '#003c40', '#68f59a', '#b54708', '#061d2b'];

function OverviewSkeleton() {
  return (
    <div className="page-stack">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7">
        {Array.from({ length: 14 }).map((_, i) => (
          <div key={i} className="card skeleton-card">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-16 mt-3" />
            <Skeleton className="h-3 w-20 mt-2" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="card p-4 space-y-3">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-40 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function OverviewDashboard({
  data,
  loading,
  error,
  onCardClick,
  onLocationClick,
  onEmployeeClick,
  onRankBy,
  rankBy,
}: {
  data: OverviewResponse | null;
  loading: boolean;
  error?: string | null;
  onCardClick: (key: string) => void;
  onLocationClick: (location: string) => void;
  onEmployeeClick: (id: string) => void;
  onRankBy: (rankBy: string) => void;
  rankBy: string;
}) {
  if (loading && !data) return <OverviewSkeleton />;
  if (error && !data) {
    return <PageError message={error} />;
  }
  if (!data) {
    return (
      <div className="card">
        <EmptyState
          title="No dashboard data"
          description="Nothing to show for this period. Try another date range or clear filters."
        />
      </div>
    );
  }

  const c = data.cards;
  const cards = [
    { key: 'employees', label: 'Total Employees', value: c.totalEmployees, hint: 'Active workforce' },
    { key: 'locations', label: 'Active Locations', value: c.activeLocations, hint: 'Locations' },
    { key: 'worked', label: 'Employees Worked', value: c.employeesWorked, hint: 'With recorded hours' },
    { key: 'tasks_done', label: 'Completed Tasks', value: c.completedTasks, hint: 'In selected range' },
    { key: 'tasks_running', label: 'Running Tasks', value: c.runningTasks, hint: 'In progress' },
    { key: 'tasks_pending', label: 'Pending Tasks', value: c.pendingTasks, hint: 'Not started' },
    {
      key: 'hours',
      label: 'Total Working Hours',
      value: formatHours(c.totalWorkingHours, c.totalWorkingHours != null),
      hint: 'From work sessions',
    },
    {
      key: 'avg_hours',
      label: 'Average Working Hours',
      value: formatHours(c.averageWorkingHours, c.averageWorkingHours != null),
      hint: 'Per employee worked',
    },
    {
      key: 'top_hours',
      label: 'Highest Working Hours',
      value: c.highestWorkingHours?.name || '—',
      hint: c.highestWorkingHours?.hours != null ? `${c.highestWorkingHours.hours} h` : 'Not Recorded',
    },
    { key: 'tickets_closed', label: 'Tickets Closed', value: c.ticketsClosed, hint: 'Closure events' },
    { key: 'tickets_open', label: 'Open Tickets', value: c.openTickets, hint: 'Awaiting work' },
    { key: 'tickets_running', label: 'Running Tickets', value: c.runningTickets, hint: 'In progress' },
    { key: 'tickets_overdue', label: 'Overdue Tickets', value: c.overdueTickets, hint: 'Past due' },
    {
      key: 'closure_rate',
      label: 'Ticket Closure Rate',
      value: formatPct(c.ticketClosureRate),
      hint: 'Closed / eligible',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7">
        {cards.map((card) => (
          <button
            key={card.key}
            type="button"
            className="card stat-card p-3.5 text-left hover:border-[var(--accent)] transition"
            onClick={() => onCardClick(card.key)}
          >
            <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)] font-semibold">
              {card.label}
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums truncate tracking-tight">
              {card.value}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] mt-1">{card.hint}</div>
          </button>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card p-4">
          <h3 className="font-semibold mb-2">Employees by Location</h3>
          {data.charts.employeesByLocation.length ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.charts.employeesByLocation}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={2}
                  >
                    {data.charts.employeesByLocation.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty />
          )}
          <div className="flex flex-wrap gap-2 text-xs mt-2">
            {data.charts.employeesByLocation.map((l, i) => (
              <button
                key={l.name}
                className="btn btn-ghost"
                style={{ borderColor: COLORS[i % COLORS.length] }}
                onClick={() =>
                  onLocationClick(data.locations.find((x) => x.locationLabel === l.name)?.location || '')
                }
              >
                {l.name}: {l.value} ({l.pct}%)
              </button>
            ))}
          </div>
        </div>

        <div className="card p-4">
          <h3 className="font-semibold mb-2">Task Status</h3>
          {data.taskStatusChart.some((x) => x.value > 0) ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.taskStatusChart.filter((x) => x.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={50}
                    outerRadius={80}
                  >
                    {data.taskStatusChart.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty />
          )}
        </div>

        <div className="card p-4">
          <h3 className="font-semibold mb-2">Working Hours by Location</h3>
          {data.charts.workingHoursByLocation.some((x) => x.hours > 0) ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.workingHoursByLocation}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={12} />
                  <YAxis stroke="var(--text-muted)" fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="hours" fill="var(--accent)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty label="No recorded working hours in this period." />
          )}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-semibold">Top Working Employees</h3>
            <select
              className="input"
              style={{ width: 180 }}
              value={rankBy}
              onChange={(e) => onRankBy(e.target.value)}
            >
              <option value="hours">Highest Working Hours</option>
              <option value="most_tasks">Most Completed Tasks</option>
              <option value="most_tickets">Most Tickets Closed</option>
              <option value="highest_closure">Highest Ticket Closure Rate</option>
            </select>
          </div>
          <div className="space-y-2">
            {data.leaderboard.length ? (
              data.leaderboard.map((row) => (
                <button
                  key={row.employeeId}
                  type="button"
                  className="w-full flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-left hover:bg-[var(--bg-muted)]"
                  onClick={() => onEmployeeClick(row.employeeId)}
                >
                  <div>
                    <div className="font-medium">
                      #{row.rank} {row.name}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">{row.location}</div>
                  </div>
                  <div className="text-right text-sm tabular-nums">
                    <div>{formatHours(row.actualWorkingHours, row.actualWorkingHours != null)}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {row.completedTasks} tasks · {row.closedTickets} tickets
                    </div>
                  </div>
                </button>
              ))
            ) : (
              <Empty />
            )}
          </div>
        </div>

        <div className="card p-4 overflow-auto">
          <h3 className="font-semibold mb-3">Location Performance</h3>
          <table className="table text-sm">
            <thead>
              <tr>
                <th>Location</th>
                <th>Emp</th>
                <th>Hours</th>
                <th>Tasks</th>
                <th>Closure</th>
              </tr>
            </thead>
            <tbody>
              {data.locations.map((l) => (
                <tr
                  key={l.location}
                  className="cursor-pointer hover:bg-[var(--bg-muted)]"
                  onClick={() => onLocationClick(l.location)}
                >
                  <td>{l.locationLabel}</td>
                  <td>{l.totalEmployees}</td>
                  <td>{formatHours(l.totalWorkingHours, l.totalWorkingHours != null)}</td>
                  <td>{l.completedTasks}</td>
                  <td>{formatPct(l.ticketClosureRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card p-4">
          <h3 className="font-semibold mb-3">Ticket Summary</h3>
          <div className="space-y-3">
            {[
              ['Closed', data.cards.ticketsClosed, 'var(--success)'],
              ['Running', data.cards.runningTickets, '#003c40'],
              ['Open', data.cards.openTickets, 'var(--warning)'],
              ['Overdue', data.cards.overdueTickets, 'var(--danger)'],
            ].map(([label, count, color]) => {
              const total =
                data.cards.ticketsClosed +
                data.cards.runningTickets +
                data.cards.openTickets +
                data.cards.overdueTickets;
              const pct = total ? Math.round((Number(count) / total) * 100) : 0;
              return (
                <div key={String(label)}>
                  <div className="flex justify-between text-sm mb-1">
                    <span>{label}</span>
                    <span className="tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--bg-muted)] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, background: String(color) }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="card p-4 overflow-auto">
        <h3 className="font-semibold mb-3">Recent Tickets</h3>
        {data.recentTickets.length ? (
          <table className="table text-sm">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Subject</th>
                <th>Employee</th>
                <th>Status</th>
                <th>Created</th>
                <th>TAT</th>
              </tr>
            </thead>
            <tbody>
              {data.recentTickets.map((t) => (
                <tr key={`${t.source}-${t.id}`}>
                  <td className="font-mono text-xs">{t.ticketNumber}</td>
                  <td>{t.subject}</td>
                  <td>{t.assignedEmployee || '—'}</td>
                  <td>
                    <span className={`badge ${statusBadgeClass(t.uiStatus)}`}>{t.uiStatus}</span>
                  </td>
                  <td>{shortDate(t.createdAt)}</td>
                  <td>{t.resolutionTimeHours != null ? `${t.resolutionTimeHours} h` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty label="No tickets in this period." />
        )}
      </div>
    </div>
  );
}

function Empty({ label = 'No data available.' }: { label?: string }) {
  return <div className="py-10 text-center text-sm text-[var(--text-muted)]">{label}</div>;
}
