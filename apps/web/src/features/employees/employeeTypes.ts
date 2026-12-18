import type { DatePreset } from '../kpis/dashboardTypes';

export type WorkSchedule = {
  timezone?: string;
  days?: Record<string, { start: string; end: string } | null | undefined>;
};

export type EmployeeMaster = {
  id: string;
  employeeCode: string;
  designation?: string | null;
  location?: string | null;
  status: string;
  departmentId?: string | null;
  reportingManagerId?: string | null;
  joiningDate?: string | null;
  workSchedule?: WorkSchedule | null;
  department?: { id: string; name: string } | null;
  reportingManager?: { user: { fullName: string } } | null;
  user: {
    id: string;
    fullName: string;
    email: string;
    isActive: boolean;
    roles?: { role: { key: string; name: string } }[];
  };
  runningTask?: { id: string; title: string; status: string } | null;
  freeFromTask: boolean;
};

export type KpiEmployeeItem = {
  id: string;
  employeeCode: string;
  name: string;
  email?: string;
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
  hoursRecorded: boolean;
  runningTickets?: number;
};

export type WorkingHoursItem = {
  employeeId: string;
  name: string;
  location: string;
  expectedWorkingHours: number | null;
  actualWorkingHours: number | null;
  workingHoursCompletionPct: number | null;
  hoursRecorded: boolean;
  runningTimer: { taskId?: string; taskTitle: string; startedAt: string } | null;
};

export type DayLeaveItem = {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  date: string;
  leaveType: string;
  reason?: string | null;
};

export type AvailabilityKind = 'busy' | 'assigned' | 'free' | 'leave';

export type EmployeeDashboardRow = {
  id: string;
  /** Auth user id — used for staff↔staff Call. */
  userId: string;
  employeeCode: string;
  fullName: string;
  email: string;
  designation: string | null;
  location: string | null;
  locationLabel: string;
  department: string | null;
  departmentId: string | null;
  status: string;
  isActive: boolean;
  roleKey: string | null;
  reportingManagerId: string | null;
  reportingManagerName: string | null;
  workSchedule: WorkSchedule | null;
  lockHours: number;
  workingHours: number;
  targetHours: number | null;
  completionPct: number | null;
  rank: number | null;
  pendingTasks: number;
  runningTasks: number;
  runningTimerStartedAt: string | null;
  runningTimerTitle: string | null;
  availability: AvailabilityKind;
  availabilityLabel: string;
  onLeaveToday: boolean;
  freeFromTask: boolean;
};

export type EmployeeListFilters = {
  preset: DatePreset;
  from: string;
  to: string;
  search: string;
  designation: string;
  departmentId: string;
  location: string;
  projectId: string;
  availability: '' | AvailabilityKind;
  tab: 'all' | AvailabilityKind;
};

export const defaultEmployeeListFilters = (): EmployeeListFilters => ({
  preset: 'today',
  from: '',
  to: '',
  search: '',
  designation: '',
  departmentId: '',
  location: '',
  projectId: '',
  availability: '',
  tab: 'all',
});

export type EmployeeFormState = {
  fullName: string;
  email: string;
  password: string;
  employeeCode: string;
  designation: string;
  departmentId: string;
  location: string;
  role: string;
  reportingManagerId: string;
  status: string;
};
