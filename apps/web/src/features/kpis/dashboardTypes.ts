export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'custom';

export type DashboardFiltersState = {
  preset: DatePreset;
  from: string;
  to: string;
  location: string;
  employeeId: string;
  departmentId: string;
  projectId: string;
  taskStatus: string;
  ticketStatus: string;
};

export const defaultFilters = (): DashboardFiltersState => ({
  preset: 'today',
  from: '',
  to: '',
  location: '',
  employeeId: '',
  departmentId: '',
  projectId: '',
  taskStatus: '',
  ticketStatus: '',
});

export type FilterOptions = {
  locations: { id: string; name: string; employeeCount: number }[];
  employees: {
    id: string;
    name: string;
    employeeCode: string;
    location: string;
    departmentId: string | null;
  }[];
  departments: { id: string; name: string }[];
  projects: { id: string; name: string; status: string }[];
  datePresets: { id: string; label: string }[];
  taskStatuses: string[];
  ticketStatuses: string[];
  selfOnly?: boolean;
  lockedEmployeeId?: string | null;
};

export type OverviewResponse = {
  generatedAt: string;
  timezone: string;
  range: { preset: string; from: string; to: string; label: string };
  cards: {
    totalEmployees: number;
    activeLocations: number;
    employeesWorked: number;
    completedTasks: number;
    runningTasks: number;
    pendingTasks: number;
    totalWorkingHours: number | null;
    averageWorkingHours: number | null;
    highestWorkingHours: { employeeId: string; name: string; hours: number | null } | null;
    ticketsClosed: number;
    openTickets: number;
    runningTickets: number;
    overdueTickets: number;
    ticketClosureRate: number;
  };
  locations: LocationRow[];
  charts: {
    employeesByLocation: { name: string; value: number; pct: number }[];
    workingHoursByLocation: { name: string; hours: number }[];
  };
  leaderboard: LeaderboardRow[];
  workingHoursSummary: {
    totalWorkingHours: number | null;
    averageWorkingHours: number | null;
    completedWorkSessions: number;
    activeTimers: number;
  };
  taskAnalytics: Record<string, number>;
  ticketAnalytics: Record<string, number | boolean>;
  recentTasks: TaskRow[];
  recentTickets: TicketRow[];
  taskStatusChart: { name: string; value: number }[];
};

export type LocationRow = {
  location: string;
  locationLabel: string;
  totalEmployees: number;
  employeesWorked: number;
  completedTasks: number;
  runningTasks: number;
  pendingTasks: number;
  totalWorkingHours: number | null;
  averageWorkingHours: number | null;
  closedTickets: number;
  openTickets: number;
  ticketClosureRate: number;
  employeeSharePct: number;
};

export type EmployeeRow = {
  rank: number;
  id: string;
  employeeCode: string;
  name: string;
  location: string;
  locationLabel: string;
  department: string | null;
  designation: string | null;
  completedTasks: number;
  runningTasks: number;
  pendingTasks: number;
  expectedWorkingHours: number | null;
  actualWorkingHours: number | null;
  workingHoursCompletionPct: number | null;
  closedTickets: number;
  openTickets: number;
  ticketClosureRate: number;
  lastWorkUpdate: string | null;
  hoursRecorded: boolean;
};

export type LeaderboardRow = {
  rank: number;
  employeeId: string;
  name: string;
  location: string;
  actualWorkingHours: number | null;
  completedTasks: number;
  closedTickets: number;
  workingHoursCompletionPct: number | null;
  ticketClosureRate: number;
};

export type TaskRow = {
  id: string;
  title: string;
  project: string | null;
  employeeName: string | null;
  location: string | null;
  priority: string;
  assignedDate: string;
  startDate: string | null;
  dueDate: string | null;
  completionDate: string | null;
  estimatedHours: number | null;
  actualWorkingHours: number | null;
  uiStatus: string;
  progressPercentage: number;
  lastUpdated: string;
};

export type TicketRow = {
  id: string;
  ticketNumber: string;
  subject: string;
  project: string | null;
  createdBy: string | null;
  assignedEmployee: string | null;
  location: string | null;
  priority: string;
  createdAt: string;
  closedAt: string | null;
  uiStatus: string;
  resolutionTimeHours: number | null;
  actualWorkingHours: number | null;
  lastUpdated: string;
  source: string;
};

export function buildQuery(filters: DashboardFiltersState, extra: Record<string, string | number | undefined> = {}) {
  const params = new URLSearchParams();
  params.set('preset', filters.preset);
  if (filters.preset === 'custom') {
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
  }
  if (filters.location) params.set('location', filters.location);
  if (filters.employeeId) params.set('employeeId', filters.employeeId);
  if (filters.departmentId) params.set('departmentId', filters.departmentId);
  if (filters.projectId) params.set('projectId', filters.projectId);
  if (filters.taskStatus) params.set('taskStatus', filters.taskStatus);
  if (filters.ticketStatus) params.set('ticketStatus', filters.ticketStatus);
  for (const [k, v] of Object.entries(extra)) {
    if (v !== undefined && v !== '') params.set(k, String(v));
  }
  return params.toString();
}

export function formatHours(value: number | null | undefined, recorded = true) {
  if (!recorded || value == null) return 'Not Recorded';
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} h`;
}

export function formatPct(value: number | null | undefined) {
  if (value == null) return '—';
  return `${value}%`;
}

export function shortDate(iso?: string | null) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function statusBadgeClass(status: string) {
  const s = status.toLowerCase();
  if (s.includes('closed') || s.includes('completed') || s === 'done') return 'status-ok';
  if (s.includes('running') || s.includes('progress')) return 'status-idle';
  if (s.includes('overdue') || s.includes('hold')) return 'status-offline';
  return '';
}
