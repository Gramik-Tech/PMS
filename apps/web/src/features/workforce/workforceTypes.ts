export type WorkforceAvailability =
  | 'WORKING_TASK'
  | 'WORKING_TICKET'
  | 'ASSIGNED'
  | 'FREE'
  | 'COMPLETED'
  | 'ON_LEAVE';

export type CurrentWork = {
  kind: 'TASK' | 'TICKET';
  id: string;
  code: string | null;
  title: string;
  project: string | null;
  startedAt: string | null;
};

export type WorkforceEmployeeRow = {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  designation: string | null;
  location: string | null;
  locationLabel: string;
  departmentId: string | null;
  department: string | null;
  availability: WorkforceAvailability;
  availabilityLabel: string;
  onLeave: boolean;
  lockHours: number;
  workingHours: number;
  targetHours: number;
  completionPct: number | null;
  lockSec: number;
  assignedTaskCount: number;
  assignedTicketCount: number;
  completedTaskCount: number;
  currentProject: string | null;
  currentWork: CurrentWork | null;
  timerStartedAt: string | null;
  isTimerActive: boolean;
  rank: number | null;
};

export type WorkforceLiveResponse = {
  generatedAt: string;
  timezone: string;
  date: string;
  isToday: boolean;
  range: { from: string; to: string; label: string };
  summary: {
    totalEmployees: number;
    workingTask: number;
    workingTicket: number;
    assigned: number;
    free: number;
    completed: number;
    onLeave: number;
    activeTimers: number;
    totalLockHours: number;
    actualWorkingHours: number;
    totalTargetHours: number;
    completionPct: number | null;
  };
  statusDonut: {
    key: WorkforceAvailability;
    label: string;
    count: number;
    pct: number;
  }[];
  taskOverview: {
    total: number;
    completed: number;
    running: number;
    pending: number;
    overdue: number;
  };
  ticketOverview: {
    total: number;
    open: number;
    running: number;
    resolved: number;
    closed: number;
  };
  filters: {
    locations: { value: string; label: string }[];
    departments: { id: string; name: string }[];
  };
  employees: WorkforceEmployeeRow[];
};

export type WorkforceEmployeeDetail = {
  generatedAt: string;
  date: string;
  profile: {
    id: string;
    employeeCode: string;
    fullName: string;
    email: string;
    designation: string | null;
    location: string | null;
    locationLabel: string;
    department: string | null;
    onLeave: boolean;
    leaveType: string | null;
  };
  summary: {
    availability: WorkforceAvailability;
    availabilityLabel: string;
    lockHours: number;
    workingHours: number;
    targetHours: number;
    completionPct: number | null;
    assignedTaskCount: number;
    assignedTicketCount: number;
    completedTaskCount: number;
    currentProject: string | null;
    currentWork: CurrentWork | null;
    isTimerActive: boolean;
    timerStartedAt: string | null;
  } | null;
  tasks: {
    id: string;
    code: string | null;
    title: string;
    project: string | null;
    priority: string;
    status: string;
    assignedAt: string;
    dueDate: string | null;
    lockHours: number;
    workingHours: number;
    isTimerActive: boolean;
    timerStartedAt: string | null;
  }[];
  tickets: {
    id: string;
    code: string;
    title: string;
    category: string | null;
    priority: string;
    status: string;
    assignedAt: string;
    lockHours: number;
    workingHours: number;
    isTimerActive: boolean;
    timerStartedAt: string | null;
  }[];
  activity: {
    id: string;
    kind: 'TASK' | 'TICKET';
    title: string;
    label: string;
    at: string;
    endedAt: string | null;
    durationSec: number;
    isActive: boolean;
  }[];
  timesheet: {
    id: string;
    kind: 'TASK' | 'TICKET';
    label: string;
    title: string;
    startedAt: string;
    endedAt: string | null;
    durationSec: number;
    isActive: boolean;
  }[];
};

export const AVAILABILITY_COLORS: Record<WorkforceAvailability, string> = {
  WORKING_TASK: '#00865e',
  WORKING_TICKET: '#7c3aed',
  ASSIGNED: '#d97706',
  FREE: '#2563eb',
  COMPLETED: '#059669',
  ON_LEAVE: '#ea580c',
};
