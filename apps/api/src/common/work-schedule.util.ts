export type WorkSchedule = {
  timezone?: string;
  days?: Record<string, { start: string; end: string } | null>;
} | null;

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

function parseHm(value: string) {
  const [h, m] = value.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

/** Wall-clock minutes in Asia/Kolkata (employee default timezone). */
function minutesInTimezone(now: Date, timeZone = 'Asia/Kolkata') {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const weekday = parts.find((p) => p.type === 'weekday')?.value?.toLowerCase() || '';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value || 0);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value || 0);

  const map: Record<string, (typeof DAY_KEYS)[number]> = {
    sun: 'sun',
    mon: 'mon',
    tue: 'tue',
    wed: 'wed',
    thu: 'thu',
    fri: 'fri',
    sat: 'sat',
  };
  const key = map[weekday.slice(0, 3)] || DAY_KEYS[now.getUTCDay()];
  return { key, minutes: hour * 60 + minute };
}

export function isWithinWorkHours(schedule: WorkSchedule, now = new Date()): boolean {
  if (!schedule?.days) return true;
  const tz = schedule.timezone || 'Asia/Kolkata';
  const { key, minutes } = minutesInTimezone(now, tz);
  const window = schedule.days[key];
  if (!window) return false;
  return minutes >= parseHm(window.start) && minutes <= parseHm(window.end);
}
