import type {
  AvailabilityKind,
  EmployeeDashboardRow,
  EmployeeMaster,
  KpiEmployeeItem,
  WorkSchedule,
  WorkingHoursItem,
} from './employeeTypes';

const IST = 'Asia/Kolkata';
const WEEKDAY_TO_KEY: Record<string, string> = {
  Mon: 'mon',
  Tue: 'tue',
  Wed: 'wed',
  Thu: 'thu',
  Fri: 'fri',
  Sat: 'sat',
  Sun: 'sun',
};

const HOURS_PER_WORKING_DAY = 8;

export function formatLocation(location?: string | null) {
  if (location === 'LUCKNOW') return 'Lucknow';
  if (location === 'NOIDA') return 'Noida';
  if (location === 'Lucknow' || location === 'Noida') return location;
  return location || '—';
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export function formatHoursHm(hours: number | null | undefined) {
  if (hours == null || Number.isNaN(hours)) return '—';
  const totalMin = Math.round(Math.max(0, hours) * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatDurationSec(totalSec: number) {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function istParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    weekday: get('weekday'),
  };
}

function istYmd(date: Date) {
  const { year, month, day } = istParts(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function addCalendarDaysYmd(ymd: string, days: number) {
  const [y, m, d] = ymd.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function weekdayKeyForYmd(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  // Noon UTC avoids DST edge cases; weekday label still taken in IST via a Date at that IST noon.
  const probe = new Date(`${ymd}T06:30:00.000Z`);
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: IST,
    weekday: 'short',
  }).format(probe);
  void y;
  void m;
  void d;
  return WEEKDAY_TO_KEY[weekday] || null;
}

/** Count schedule-eligible working days in [from, to] (inclusive, Asia/Kolkata). */
export function countEligibleWorkingDays(
  schedule: WorkSchedule | null | undefined,
  fromIso: string,
  toIso: string,
): number | null {
  if (!schedule?.days) return null;
  const fromYmd = istYmd(new Date(fromIso));
  const toYmd = istYmd(new Date(toIso));
  let cursor = fromYmd;
  let count = 0;
  let guard = 0;
  while (cursor <= toYmd && guard < 800) {
    const key = weekdayKeyForYmd(cursor);
    const window = key ? schedule.days[key] : null;
    if (window?.start && window?.end) count += 1;
    cursor = addCalendarDaysYmd(cursor, 1);
    guard += 1;
  }
  return count;
}

/**
 * Display target: eligible working days × 8h.
 * Weekly offs come from missing keys on the employee's workSchedule (not hardcoded Sat/Sun).
 * Holidays / leave are not subtracted — no company holiday calendar API exists.
 */
export function targetHoursForRange(
  schedule: WorkSchedule | null | undefined,
  fromIso: string,
  toIso: string,
): number | null {
  const days = countEligibleWorkingDays(schedule, fromIso, toIso);
  if (days == null) return null;
  return days * HOURS_PER_WORKING_DAY;
}

export function completionPercentage(actual: number, target: number | null): number | null {
  if (target == null || target <= 0) return null;
  return Math.round((actual / target) * 1000) / 10;
}

export function progressBarColor(pct: number | null): string {
  if (pct == null) return 'var(--text-muted)';
  if (pct < 50) return '#c0352b';
  if (pct < 80) return '#b54708';
  if (pct < 100) return '#2563eb';
  return '#00865e';
}

export function assignLockHourRanks(
  rows: { id: string; lockHours: number }[],
): Map<string, number | null> {
  const ranks = new Map<string, number | null>();
  for (const row of rows) {
    if (row.lockHours <= 0) ranks.set(row.id, null);
  }
  const scored = [...rows]
    .filter((r) => r.lockHours > 0)
    .sort((a, b) => b.lockHours - a.lockHours);
  let lastHours: number | null = null;
  let lastRank = 0;
  scored.forEach((row, index) => {
    if (lastHours != null && row.lockHours === lastHours) {
      ranks.set(row.id, lastRank);
    } else {
      lastRank = index + 1;
      lastHours = row.lockHours;
      ranks.set(row.id, lastRank);
    }
  });
  return ranks;
}

export function resolveAvailability(input: {
  onLeaveToday: boolean;
  status: string;
  hasRunningTimer: boolean;
  pendingTasks: number;
  runningTasks: number;
}): { kind: AvailabilityKind; label: string } {
  if (input.onLeaveToday || input.status === 'ON_LEAVE') {
    return { kind: 'leave', label: 'On Leave' };
  }
  if (input.hasRunningTimer) {
    return { kind: 'busy', label: 'Busy / Running' };
  }
  if (input.pendingTasks > 0 || input.runningTasks > 0) {
    return { kind: 'assigned', label: 'Assigned' };
  }
  return { kind: 'free', label: 'Free from Task' };
}

export function buildDashboardRows(args: {
  masters: EmployeeMaster[];
  kpiItems: KpiEmployeeItem[];
  hoursItems: WorkingHoursItem[];
  leaveEmployeeIds: Set<string>;
  rangeFrom: string;
  rangeTo: string;
}): EmployeeDashboardRow[] {
  const kpiById = new Map(args.kpiItems.map((k) => [k.id, k]));
  const hoursById = new Map(args.hoursItems.map((h) => [h.employeeId, h]));

  const base = args.masters
    .filter((m) => !(m.user.roles || []).some((r) => r.role.key === 'SUPER_ADMIN'))
    .map((m) => {
      const kpi = kpiById.get(m.id);
      const hours = hoursById.get(m.id);
      const lockHours = Math.max(0, kpi?.actualWorkingHours ?? hours?.actualWorkingHours ?? 0);
      const workingHours = lockHours;
      const targetHours = targetHoursForRange(m.workSchedule, args.rangeFrom, args.rangeTo);
      const completionPct = completionPercentage(workingHours, targetHours);
      const runningTimerStartedAt = hours?.runningTimer?.startedAt || null;
      const onLeaveToday = args.leaveEmployeeIds.has(m.id) || m.status === 'ON_LEAVE';
      const pendingTasks = kpi?.pendingTasks ?? 0;
      const runningTasks = kpi?.runningTasks ?? 0;
      const availability = resolveAvailability({
        onLeaveToday,
        status: m.status,
        hasRunningTimer: Boolean(runningTimerStartedAt),
        pendingTasks,
        runningTasks,
      });
      const roleKey = m.user.roles?.[0]?.role.key || null;

      return {
        id: m.id,
        employeeCode: m.employeeCode,
        fullName: m.user.fullName,
        email: m.user.email,
        designation: m.designation || kpi?.designation || null,
        location: m.location || null,
        locationLabel: formatLocation(m.location || kpi?.location),
        department: m.department?.name || kpi?.department || null,
        departmentId: m.departmentId || m.department?.id || null,
        status: m.status,
        isActive: m.user.isActive,
        roleKey,
        reportingManagerId: m.reportingManagerId || null,
        reportingManagerName: m.reportingManager?.user.fullName || null,
        workSchedule: m.workSchedule || null,
        lockHours,
        workingHours,
        targetHours,
        completionPct,
        rank: null as number | null,
        pendingTasks,
        runningTasks,
        runningTimerStartedAt,
        runningTimerTitle: hours?.runningTimer?.taskTitle || m.runningTask?.title || null,
        availability: availability.kind,
        availabilityLabel: availability.label,
        onLeaveToday,
        freeFromTask: availability.kind === 'free',
      } satisfies EmployeeDashboardRow;
    });

  const ranks = assignLockHourRanks(base);
  return base
    .map((row) => ({ ...row, rank: ranks.get(row.id) ?? null }))
    .sort((a, b) => {
      if (a.rank == null && b.rank == null) return a.fullName.localeCompare(b.fullName);
      if (a.rank == null) return 1;
      if (b.rank == null) return -1;
      if (a.rank !== b.rank) return a.rank - b.rank;
      return b.lockHours - a.lockHours;
    });
}

export function istTodayLabel() {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date());
}
