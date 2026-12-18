/** Broadcast when a task/ticket timer starts or stops so the leave guard refreshes. */
export const PMS_TIMER_CHANGED = 'pms:timer-changed';

export function notifyTimerChanged() {
  window.dispatchEvent(new Event(PMS_TIMER_CHANGED));
}

export type ActiveTimerResponse = {
  active: boolean;
  kind: 'TASK' | 'TICKET' | null;
  item: {
    id: string;
    title: string;
    code: string | null;
    status: string;
    startedAt: string;
    sessionId: string;
  } | null;
  /** ISO time employee became free (no active timer / not on break). */
  freeSince?: string | null;
  /** Frozen free-from-task seconds locked when the current work timer started. */
  lockedFreeSec?: number | null;
  /** Prior free segments already counted today (before the open freeSince segment). */
  dailyFreeSec?: number | null;
  /** True while the free clock should tick (working day, 09:30–19:00 IST). */
  freeClockRunning?: boolean | null;
};
