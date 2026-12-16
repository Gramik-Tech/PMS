export const SystemRole = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  IT_MANAGER: 'IT_MANAGER',
  PROJECT_MANAGER: 'PROJECT_MANAGER',
  TEAM_LEADER: 'TEAM_LEADER',
  EMPLOYEE: 'EMPLOYEE',
} as const;
export type SystemRole = (typeof SystemRole)[keyof typeof SystemRole];

/** Single source of truth for role display names (keys stay stable). */
export const ROLE_LABELS: Record<SystemRole, string> = {
  [SystemRole.SUPER_ADMIN]: 'Gramik',
  [SystemRole.ADMIN]: 'Super Admin',
  [SystemRole.IT_MANAGER]: 'IT Manager',
  [SystemRole.PROJECT_MANAGER]: 'Project Manager',
  [SystemRole.TEAM_LEADER]: 'Team Leader',
  [SystemRole.EMPLOYEE]: 'Employee',
};

export function roleLabel(key: string | null | undefined): string {
  if (!key) return '—';
  return ROLE_LABELS[key as SystemRole] ?? key.replace(/_/g, ' ');
}

export const PermissionKey = {
  TASKS_READ: 'tasks.read',
  TASKS_WRITE: 'tasks.write',
  TASKS_ASSIGN: 'tasks.assign',
  EMPLOYEES_READ: 'employees.read',
  EMPLOYEES_WRITE: 'employees.write',
  PROJECTS_READ: 'projects.read',
  PROJECTS_WRITE: 'projects.write',
  SCREENSHOTS_READ: 'screenshots.read',
  SCREENSHOTS_DOWNLOAD: 'screenshots.download',
  MONITORING_READ: 'monitoring.read',
  MONITORING_EMPLOYEES: 'monitoring.employees',
  MONITORING_REPORTS: 'monitoring.reports',
  DEVICES_READ: 'devices.read',
  DEVICES_WRITE: 'devices.write',
  SETTINGS_READ: 'settings.read',
  SETTINGS_WRITE: 'settings.write',
  AUDIT_READ: 'audit.read',
  KPI_READ: 'kpi.read',
  KPI_WRITE: 'kpi.write',
  KPI_REVIEW: 'kpi.review',
  KPI_CHECKIN: 'kpi.checkin',
  TICKETS_READ: 'tickets.read',
  TICKETS_WRITE: 'tickets.write',
  TICKETS_ASSIGN: 'tickets.assign',
} as const;
export type PermissionKey = (typeof PermissionKey)[keyof typeof PermissionKey];

export const TaskStatus = {
  NEW: 'NEW',
  TRIAGED: 'TRIAGED',
  ASSIGNED: 'ASSIGNED',
  IN_PROGRESS: 'IN_PROGRESS',
  BLOCKED: 'BLOCKED',
  REVIEW: 'REVIEW',
  COMPLETED: 'COMPLETED',
} as const;
export type TaskStatus = (typeof TaskStatus)[keyof typeof TaskStatus];

export const TaskPriority = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
} as const;
export type TaskPriority = (typeof TaskPriority)[keyof typeof TaskPriority];

export const ProjectStatus = {
  PLANNING: 'PLANNING',
  ACTIVE: 'ACTIVE',
  ON_HOLD: 'ON_HOLD',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;
export type ProjectStatus = (typeof ProjectStatus)[keyof typeof ProjectStatus];

export const EmployeeStatus = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  ON_LEAVE: 'ON_LEAVE',
} as const;
export type EmployeeStatus = (typeof EmployeeStatus)[keyof typeof EmployeeStatus];

export const PresenceStatus = {
  ACTIVE: 'ACTIVE',
  IDLE: 'IDLE',
  LOCKED: 'LOCKED',
  OFFLINE: 'OFFLINE',
  PAUSED: 'PAUSED',
} as const;
export type PresenceStatus = (typeof PresenceStatus)[keyof typeof PresenceStatus];

export const WorkSessionAction = {
  START: 'START',
  PAUSE: 'PAUSE',
  RESUME: 'RESUME',
  STOP: 'STOP',
  COMPLETE: 'COMPLETE',
  SUBMIT_REVIEW: 'SUBMIT_REVIEW',
} as const;
export type WorkSessionAction = (typeof WorkSessionAction)[keyof typeof WorkSessionAction];

export const AgentEventType = {
  SHIFT_STARTED: 'SHIFT_STARTED',
  ACTIVE: 'ACTIVE',
  IDLE: 'IDLE',
  LOCKED: 'LOCKED',
  BREAK_PAUSE: 'BREAK_PAUSE',
  BREAK_RESUME: 'BREAK_RESUME',
  TASK_STARTED: 'TASK_STARTED',
  TASK_PAUSED: 'TASK_PAUSED',
  TASK_RESUMED: 'TASK_RESUMED',
  TASK_COMPLETED: 'TASK_COMPLETED',
  DEVICE_DISCONNECTED: 'DEVICE_DISCONNECTED',
  DEVICE_RECONNECTED: 'DEVICE_RECONNECTED',
  SCREENSHOT_CAPTURED: 'SCREENSHOT_CAPTURED',
  HEARTBEAT: 'HEARTBEAT',
  POLICY_ACCEPTED: 'POLICY_ACCEPTED',
} as const;
export type AgentEventType = (typeof AgentEventType)[keyof typeof AgentEventType];

export const DEFAULT_MONITORING_POLICY = {
  heartbeatIntervalSeconds: 60,
  idleDetectionMinutes: 10,
  screenshotIntervalMinutes: 15,
  allowOverlappingTimers: false,
  captureOnlyDuringWorkHours: true,
  neverCaptureWhenLocked: true,
  visibleMonitoringIndicator: true,
} as const;

export const ALL_PERMISSIONS = Object.values(PermissionKey);

export const ROLE_PERMISSIONS: Record<SystemRole, PermissionKey[]> = {
  [SystemRole.SUPER_ADMIN]: ALL_PERMISSIONS,
  // Admin: ops (employees/projects/tasks/KPIs) — no employee monitoring suite.
  [SystemRole.ADMIN]: [
    PermissionKey.TASKS_READ,
    PermissionKey.TASKS_WRITE,
    PermissionKey.TASKS_ASSIGN,
    PermissionKey.EMPLOYEES_READ,
    PermissionKey.EMPLOYEES_WRITE,
    PermissionKey.PROJECTS_READ,
    PermissionKey.PROJECTS_WRITE,
    PermissionKey.MONITORING_READ,
    PermissionKey.SETTINGS_READ,
    PermissionKey.SETTINGS_WRITE,
    PermissionKey.AUDIT_READ,
    PermissionKey.KPI_READ,
    PermissionKey.KPI_WRITE,
    PermissionKey.KPI_REVIEW,
    PermissionKey.KPI_CHECKIN,
    PermissionKey.TICKETS_READ,
    PermissionKey.TICKETS_WRITE,
    PermissionKey.TICKETS_ASSIGN,
  ],
  [SystemRole.IT_MANAGER]: [
    PermissionKey.TASKS_READ,
    PermissionKey.TASKS_WRITE,
    PermissionKey.TASKS_ASSIGN,
    PermissionKey.EMPLOYEES_READ,
    PermissionKey.EMPLOYEES_WRITE,
    PermissionKey.PROJECTS_READ,
    PermissionKey.PROJECTS_WRITE,
    PermissionKey.SCREENSHOTS_READ,
    PermissionKey.SCREENSHOTS_DOWNLOAD,
    PermissionKey.MONITORING_READ,
    PermissionKey.MONITORING_EMPLOYEES,
    PermissionKey.MONITORING_REPORTS,
    PermissionKey.DEVICES_READ,
    PermissionKey.DEVICES_WRITE,
    PermissionKey.SETTINGS_READ,
    PermissionKey.AUDIT_READ,
    PermissionKey.KPI_READ,
    PermissionKey.KPI_WRITE,
    PermissionKey.KPI_REVIEW,
    PermissionKey.KPI_CHECKIN,
    PermissionKey.TICKETS_READ,
    PermissionKey.TICKETS_WRITE,
    PermissionKey.TICKETS_ASSIGN,
  ],
  // Project managers: Dashboard / Projects / All Tickets / Employees / Task Planning (view-only).
  // kpi.read is for Employees page metrics only — KPI menu is hidden in the PM portal.
  [SystemRole.PROJECT_MANAGER]: [
    PermissionKey.MONITORING_READ,
    PermissionKey.PROJECTS_READ,
    PermissionKey.TICKETS_READ,
    PermissionKey.EMPLOYEES_READ,
    PermissionKey.TASKS_READ,
    PermissionKey.KPI_READ,
  ],
  [SystemRole.TEAM_LEADER]: [
    PermissionKey.TASKS_READ,
    PermissionKey.TASKS_WRITE,
    PermissionKey.TASKS_ASSIGN,
    PermissionKey.EMPLOYEES_READ,
    PermissionKey.PROJECTS_READ,
    PermissionKey.MONITORING_READ,
    PermissionKey.MONITORING_EMPLOYEES,
    PermissionKey.SCREENSHOTS_READ,
    PermissionKey.DEVICES_READ,
    PermissionKey.KPI_READ,
    PermissionKey.KPI_WRITE,
    PermissionKey.KPI_REVIEW,
    PermissionKey.KPI_CHECKIN,
    PermissionKey.TICKETS_READ,
    PermissionKey.TICKETS_WRITE,
    PermissionKey.TICKETS_ASSIGN,
  ],
  [SystemRole.EMPLOYEE]: [
    PermissionKey.TASKS_READ,
    PermissionKey.TASKS_WRITE,
    PermissionKey.PROJECTS_READ,
    PermissionKey.KPI_READ,
    PermissionKey.KPI_CHECKIN,
    PermissionKey.TICKETS_READ,
    PermissionKey.TICKETS_WRITE,
  ],
};
