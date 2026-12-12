const NOTIFY_AT_KEY = 'pms_free_from_task_notify_at';
const NOTIFY_DONE_KEY = 'pms_free_from_task_notify_done';
export const FREE_FROM_TASK_MESSAGE = 'You are free from task';
export const FREE_FROM_TASK_DELAY_MS = 5 * 60 * 1000;
export const PMS_FREE_FROM_TASK_SCHEDULED = 'pms:free-from-task-scheduled';

export function scheduleFreeFromTaskNotification(delayMs = FREE_FROM_TASK_DELAY_MS) {
  const at = Date.now() + delayMs;
  localStorage.setItem(NOTIFY_AT_KEY, String(at));
  localStorage.removeItem(NOTIFY_DONE_KEY);
  void ensureNotificationPermission();
  window.dispatchEvent(new Event(PMS_FREE_FROM_TASK_SCHEDULED));
  return at;
}

export async function ensureNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported' as const;
  if (Notification.permission === 'granted') return 'granted' as const;
  if (Notification.permission === 'denied') return 'denied' as const;
  try {
    return (await Notification.requestPermission()) as NotificationPermission;
  } catch {
    return 'denied' as const;
  }
}

export function getFreeFromTaskNotifyAt(): number | null {
  const raw = localStorage.getItem(NOTIFY_AT_KEY);
  if (!raw) return null;
  const at = Number(raw);
  return Number.isFinite(at) ? at : null;
}

export function clearFreeFromTaskNotification() {
  localStorage.removeItem(NOTIFY_AT_KEY);
  localStorage.removeItem(NOTIFY_DONE_KEY);
}

export function markFreeFromTaskNotificationShown() {
  localStorage.setItem(NOTIFY_DONE_KEY, '1');
  localStorage.removeItem(NOTIFY_AT_KEY);
}

export function wasFreeFromTaskNotificationShown() {
  return localStorage.getItem(NOTIFY_DONE_KEY) === '1';
}

export function showFreeFromTaskBrowserNotification() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    new Notification('Gramik PMS', {
      body: FREE_FROM_TASK_MESSAGE,
      tag: 'pms-free-from-task',
    });
  } catch {
    /* ignore */
  }
}
