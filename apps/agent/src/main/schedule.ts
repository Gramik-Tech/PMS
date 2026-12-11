type Schedule = {
  timezone?: string;
  days?: Record<string, { start: string; end: string } | null>;
} | null;

function parseHm(value: string) {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

const dayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function isWithinWorkHours(schedule: Schedule, now = new Date()): boolean {
  if (!schedule?.days) return true;
  const key = dayKeys[now.getDay()];
  const window = schedule.days[key];
  if (!window) return false;
  const minutes = now.getHours() * 60 + now.getMinutes();
  return minutes >= parseHm(window.start) && minutes <= parseHm(window.end);
}
