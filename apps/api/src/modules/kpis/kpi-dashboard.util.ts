export const IST = 'Asia/Kolkata';

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'custom';

export type WorkSchedule = {
  timezone?: string;
  days?: Record<string, { start: string; end: string } | null | undefined>;
} | null;

export type TimeInterval = { start: number; end: number };

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export function formatIstDate(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function startOfIstDay(dateInput: Date | string): Date {
  const dateStr =
    typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)
      ? dateInput
      : formatIstDate(typeof dateInput === 'string' ? new Date(dateInput) : dateInput);
  return new Date(`${dateStr}T00:00:00+05:30`);
}

export function endOfIstDay(dateInput: Date | string): Date {
  const start = startOfIstDay(dateInput);
  return new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
}

export function addIstDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setTime(next.getTime() + days * 24 * 60 * 60 * 1000);
  return startOfIstDay(next);
}

/** Monday = start of week in IST (business week). */
export function startOfIstWeek(now = new Date()): Date {
  const today = startOfIstDay(now);
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: IST,
    weekday: 'short',
  }).format(today);
  const map: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  };
  const offset = map[weekday] ?? 0;
  return addIstDays(today, -offset);
}

export function startOfIstMonth(now = new Date()): Date {
  const [y, m] = formatIstDate(now).split('-').map(Number);
  return new Date(`${y}-${String(m).padStart(2, '0')}-01T00:00:00+05:30`);
}

export function resolveDateRange(params: {
  preset?: DatePreset | string;
  from?: string;
  to?: string;
  now?: Date;
}): { from: Date; to: Date; preset: DatePreset; label: string } {
  const now = params.now ?? new Date();
  const preset = (params.preset || 'today') as DatePreset;

  if (preset === 'custom' && params.from && params.to) {
    const from = startOfIstDay(params.from);
    const to = endOfIstDay(params.to);
    return {
      from,
      to,
      preset,
      label: `${formatIstDate(from)} – ${formatIstDate(to)}`,
    };
  }

  const todayStart = startOfIstDay(now);
  const todayEnd = endOfIstDay(now);

  switch (preset) {
    case 'yesterday': {
      const from = addIstDays(todayStart, -1);
      return {
        from,
        to: endOfIstDay(from),
        preset,
        label: formatIstDate(from),
      };
    }
    case 'this_week': {
      const from = startOfIstWeek(now);
      return { from, to: todayEnd, preset, label: `${formatIstDate(from)} – ${formatIstDate(now)}` };
    }
    case 'last_week': {
      const thisWeek = startOfIstWeek(now);
      const from = addIstDays(thisWeek, -7);
      const to = endOfIstDay(addIstDays(thisWeek, -1));
      return {
        from,
        to,
        preset,
        label: `${formatIstDate(from)} – ${formatIstDate(to)}`,
      };
    }
    case 'this_month': {
      const from = startOfIstMonth(now);
      return { from, to: todayEnd, preset, label: `${formatIstDate(from)} – ${formatIstDate(now)}` };
    }
    case 'last_month': {
      const thisMonth = startOfIstMonth(now);
      const lastMonthEnd = endOfIstDay(addIstDays(thisMonth, -1));
      const from = startOfIstMonth(lastMonthEnd);
      return {
        from,
        to: lastMonthEnd,
        preset,
        label: `${formatIstDate(from)} – ${formatIstDate(lastMonthEnd)}`,
      };
    }
    case 'today':
    default:
      return {
        from: todayStart,
        to: todayEnd,
        preset: 'today',
        label: formatIstDate(now),
      };
  }
}

function parseHm(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

const WEEKDAY_TO_KEY: Record<string, (typeof DAY_KEYS)[number]> = {
  Mon: 'mon',
  Tue: 'tue',
  Wed: 'wed',
  Thu: 'thu',
  Fri: 'fri',
  Sat: 'sat',
  Sun: 'sun',
};

/** Expected working hours for a single IST calendar day from employee schedule. */
export function expectedHoursForIstDay(
  schedule: WorkSchedule,
  istDate: Date | string,
): number | null {
  if (!schedule?.days) return null;
  const dayStart = startOfIstDay(istDate);
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: IST,
    weekday: 'short',
  }).format(dayStart);
  const dayKey = WEEKDAY_TO_KEY[weekday];
  if (!dayKey) return 0;
  const window = schedule.days[dayKey];
  if (!window?.start || !window?.end) return 0;
  const minutes = Math.max(0, parseHm(window.end) - parseHm(window.start));
  return minutes / 60;
}

export function expectedHoursForRange(
  schedule: WorkSchedule,
  from: Date,
  to: Date,
): number | null {
  if (!schedule?.days) return null;
  let total = 0;
  let cursor = startOfIstDay(from);
  const last = startOfIstDay(to);
  while (cursor.getTime() <= last.getTime()) {
    const dayHours = expectedHoursForIstDay(schedule, cursor);
    if (dayHours == null) return null;
    total += dayHours;
    cursor = addIstDays(cursor, 1);
  }
  return total;
}

/** Merge overlapping [start,end) ms intervals and return total seconds. */
export function mergeOverlapSeconds(intervals: TimeInterval[]): number {
  if (!intervals.length) return 0;
  const sorted = [...intervals]
    .filter((i) => i.end > i.start)
    .sort((a, b) => a.start - b.start);
  if (!sorted.length) return 0;

  let totalMs = 0;
  let curStart = sorted[0].start;
  let curEnd = sorted[0].end;

  for (let i = 1; i < sorted.length; i += 1) {
    const next = sorted[i];
    if (next.start <= curEnd) {
      curEnd = Math.max(curEnd, next.end);
    } else {
      totalMs += curEnd - curStart;
      curStart = next.start;
      curEnd = next.end;
    }
  }
  totalMs += curEnd - curStart;
  return Math.max(0, Math.floor(totalMs / 1000));
}

export function sessionOverlapInterval(
  startedAt: Date,
  endedAt: Date | null | undefined,
  rangeFrom: Date,
  rangeTo: Date,
  now = new Date(),
): TimeInterval | null {
  const end = endedAt ?? now;
  const start = Math.max(startedAt.getTime(), rangeFrom.getTime());
  const finish = Math.min(end.getTime(), rangeTo.getTime(), now.getTime());
  if (finish <= start) return null;
  return { start, end: finish };
}

export function hoursFromSeconds(sec: number | null | undefined): number | null {
  if (sec == null) return null;
  return Math.round((sec / 3600) * 100) / 100;
}

export function completionPct(actual: number | null, expected: number | null): number | null {
  if (actual == null || expected == null || expected <= 0) return null;
  return Math.round((actual / expected) * 1000) / 10;
}

export function remainingHours(actual: number | null, expected: number | null): number | null {
  if (actual == null || expected == null) return null;
  return Math.max(0, Math.round((expected - actual) * 100) / 100);
}

export function safeRate(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export function isTicketCategory(category?: string | null): boolean {
  if (!category) return false;
  return /ticket|support|incident|help\s*_?desk|bug/i.test(category);
}

export function mapTaskUiStatus(status: string, dueDate?: Date | null, now = new Date()): string {
  if (status === 'COMPLETED') return 'Completed';
  if (status === 'BLOCKED') return 'On Hold';
  if (status === 'IN_PROGRESS' || status === 'REVIEW') return 'Running';
  if (dueDate && dueDate < now && status !== 'COMPLETED') return 'Overdue';
  return 'Pending';
}

export function mapTicketUiStatus(status: string, dueDate?: Date | null, now = new Date()): string {
  if (status === 'COMPLETED') return 'Closed';
  if (status === 'IN_PROGRESS' || status === 'REVIEW') return 'Running';
  if (status === 'ASSIGNED') return 'Assigned';
  if (status === 'BLOCKED') return 'On Hold';
  if (dueDate && dueDate < now) return 'Overdue';
  if (status === 'NEW' || status === 'TRIAGED') return 'Open';
  return 'Open';
}
