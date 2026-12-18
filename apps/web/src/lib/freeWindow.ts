const IST = 'Asia/Kolkata';
const FREE_WORKING_DAYS = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);

function istParts(nowMs: number) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(nowMs));
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  return {
    dateStr: `${get('year')}-${get('month')}-${get('day')}`,
    weekday: get('weekday'),
  };
}

export function isFreeClockRunning(nowMs = Date.now()): boolean {
  const { dateStr, weekday } = istParts(nowMs);
  if (!FREE_WORKING_DAYS.has(weekday)) return false;
  const start = new Date(`${dateStr}T09:30:00+05:30`).getTime();
  const end = new Date(`${dateStr}T19:00:00+05:30`).getTime();
  return nowMs >= start && nowMs < end;
}

export function elapsedFreeWindowSec(nowMs = Date.now()): number {
  const { dateStr, weekday } = istParts(nowMs);
  if (!FREE_WORKING_DAYS.has(weekday)) return 0;
  const start = new Date(`${dateStr}T09:30:00+05:30`).getTime();
  const end = new Date(`${dateStr}T19:00:00+05:30`).getTime();
  const until = Math.min(nowMs, end);
  if (until <= start) return 0;
  return Math.floor((until - start) / 1000);
}

export function liveFreeSegmentSec(freeSinceIso: string, nowMs = Date.now()): number {
  const { dateStr, weekday } = istParts(nowMs);
  if (!FREE_WORKING_DAYS.has(weekday)) return 0;
  const start = new Date(`${dateStr}T09:30:00+05:30`).getTime();
  const end = new Date(`${dateStr}T19:00:00+05:30`).getTime();
  const freeSince = new Date(freeSinceIso).getTime();
  const a = Math.max(freeSince, start);
  const b = Math.min(nowMs, end);
  if (b <= a) return 0;
  return Math.floor((b - a) / 1000);
}

/** Header free clock: prior daily total + live segment, clipped to 09:30–19:00. */
export function headerFreeElapsedSec(
  dailyFreeSec: number,
  freeSinceIso: string | null,
  nowMs = Date.now(),
): number {
  const elapsed = elapsedFreeWindowSec(nowMs);
  if (elapsed <= 0) return 0;
  const prior = Math.max(0, Math.floor(dailyFreeSec || 0));
  const live = freeSinceIso ? liveFreeSegmentSec(freeSinceIso, nowMs) : 0;
  return Math.min(elapsed, prior + live);
}
