import { formatIstDate, IST } from '../kpis/kpi-dashboard.util';

/** Free-from-task clock runs 09:30–19:00 IST on working days only. */
export const FREE_WINDOW_START_HM = '09:30';
export const FREE_WINDOW_END_HM = '19:00';
/** ISO weekdays: 1=Mon … 6=Sat. Sunday is off. */
export const FREE_WORKING_DAYS = [1, 2, 3, 4, 5, 6];

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export function istWeekday(now = new Date()): number {
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: IST,
    weekday: 'short',
  }).format(now);
  return WEEKDAY_MAP[weekday] || 1;
}

export function isFreeWorkingDay(now = new Date()): boolean {
  return FREE_WORKING_DAYS.includes(istWeekday(now));
}

export function freeWindowForIstDay(dateStr: string) {
  return {
    start: new Date(`${dateStr}T${FREE_WINDOW_START_HM}:00+05:30`),
    end: new Date(`${dateStr}T${FREE_WINDOW_END_HM}:00+05:30`),
  };
}

/** Seconds of today's free window that have already elapsed (0 before 09:30 / on off days). */
export function elapsedFreeWindowSec(now = new Date()): number {
  if (!isFreeWorkingDay(now)) return 0;
  const { start, end } = freeWindowForIstDay(formatIstDate(now));
  const until = Math.min(now.getTime(), end.getTime());
  if (until <= start.getTime()) return 0;
  return Math.floor((until - start.getTime()) / 1000);
}

/** True while the free clock should tick (working day, 09:30 inclusive to 19:00 exclusive). */
export function isFreeClockRunning(now = new Date()): boolean {
  if (!isFreeWorkingDay(now)) return false;
  const { start, end } = freeWindowForIstDay(formatIstDate(now));
  const t = now.getTime();
  return t >= start.getTime() && t < end.getTime();
}

/** Overlap of [from, to] with today's 09:30–19:00 window. */
export function clippedFreeSeconds(from: Date, to: Date, now = to): number {
  if (!isFreeWorkingDay(now)) return 0;
  const { start, end } = freeWindowForIstDay(formatIstDate(now));
  const a = Math.max(from.getTime(), start.getTime());
  const b = Math.min(to.getTime(), end.getTime(), now.getTime());
  if (b <= a) return 0;
  return Math.floor((b - a) / 1000);
}

/** Keep stored daily totals inside the elapsed working window. */
export function capDailyFreeSec(stored: number, now = new Date()): number {
  const elapsed = elapsedFreeWindowSec(now);
  return Math.max(0, Math.min(Math.floor(stored || 0), elapsed));
}

/** Prior segments cannot exceed the window time before the current freeSince. */
export function capPriorDailyFreeSec(
  stored: number,
  freeSince: Date,
  now = new Date(),
): number {
  const until = new Date(Math.min(now.getTime(), freeSince.getTime()));
  return capDailyFreeSec(stored, until);
}
