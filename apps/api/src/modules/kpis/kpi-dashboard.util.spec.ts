import {
  completionPct,
  expectedHoursForIstDay,
  expectedHoursForRange,
  mergeOverlapSeconds,
  remainingHours,
  resolveDateRange,
  safeRate,
  sessionOverlapInterval,
  startOfIstDay,
} from './kpi-dashboard.util';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function approx(a: number, b: number, eps = 0.01) {
  return Math.abs(a - b) < eps;
}

const schedule = {
  timezone: 'Asia/Kolkata',
  days: {
    mon: { start: '09:00', end: '18:00' },
    tue: { start: '09:00', end: '18:00' },
    wed: { start: '09:00', end: '18:00' },
    thu: { start: '09:00', end: '18:00' },
    fri: { start: '09:00', end: '18:00' },
  },
};

// Fixed IST Monday 2026-03-09
const monday = new Date('2026-03-09T10:00:00+05:30');

assert(resolveDateRange({ preset: 'today', now: monday }).preset === 'today', 'default today');
assert(
  resolveDateRange({ preset: 'today', now: monday }).label === '2026-03-09',
  'today label IST',
);

const overlap = mergeOverlapSeconds([
  { start: 0, end: 1000 },
  { start: 500, end: 1500 },
  { start: 2000, end: 2500 },
]);
assert(overlap === 2, `overlap merge expected 2s got ${overlap}`);

const from = startOfIstDay(monday);
const to = new Date(from.getTime() + 24 * 60 * 60 * 1000 - 1);
const interval = sessionOverlapInterval(
  new Date('2026-03-09T08:00:00+05:30'),
  new Date('2026-03-09T11:00:00+05:30'),
  from,
  to,
  new Date('2026-03-09T12:00:00+05:30'),
);
assert(interval != null, 'session overlap exists');
assert(
  mergeOverlapSeconds([interval!]) === 3 * 3600,
  'session clipped to day should be 3h from 08-11',
);

const expectedMon = expectedHoursForIstDay(schedule, monday);
assert(expectedMon === 9, `expected Monday hours 9 got ${expectedMon}`);
assert(expectedHoursForIstDay(schedule, new Date('2026-03-08T10:00:00+05:30')) === 0, 'Sunday 0');
assert(expectedHoursForRange(null, from, to) === null, 'missing schedule => null');

assert(completionPct(4.5, 9) === 50, 'completion pct');
assert(remainingHours(10, 9) === 0, 'remaining floor 0');
assert(safeRate(1, 0) === 0, 'zero denominator');
assert(approx(safeRate(1, 4), 25), 'rate 25');

// eslint-disable-next-line no-console
console.log('kpi-dashboard.util.spec.ts: all assertions passed');
