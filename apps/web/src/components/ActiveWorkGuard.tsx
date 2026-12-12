import { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE, api } from '../lib/api';
import {
  ActiveTimerResponse,
  notifyTimerChanged,
  PMS_TIMER_CHANGED,
} from '../lib/activeTimer';
import { useAuth } from '../lib/auth';
import {
  FREE_FROM_TASK_MESSAGE,
  PMS_FREE_FROM_TASK_SCHEDULED,
  ensureNotificationPermission,
  getFreeFromTaskNotifyAt,
  markFreeFromTaskNotificationShown,
  scheduleFreeFromTaskNotification,
  showFreeFromTaskBrowserNotification,
} from '../lib/freeFromTaskNotify';
import { useToast } from '../lib/toast';

type LeaveIntent = 'logout' | null;

function workLabel(active: ActiveTimerResponse | null) {
  if (!active?.item) return 'this work';
  const code = active.item.code?.trim();
  const title = active.item.title?.trim() || 'Untitled';
  return code ? `${code} — ${title}` : title;
}

function readAccessToken() {
  try {
    const raw = localStorage.getItem('pms_tokens');
    if (!raw) return null;
    return (JSON.parse(raw) as { accessToken?: string }).accessToken || null;
  } catch {
    return null;
  }
}

function stopTimerKeepalive(active: ActiveTimerResponse) {
  if (!active.item || !active.kind) return;
  const token = readAccessToken();
  if (!token) return;
  const path =
    active.kind === 'TASK'
      ? `/it/tasks/${active.item.id}/timer/stop`
      : `/support/tickets/${active.item.id}/timer/stop`;
  void fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: '{}',
    keepalive: true,
  });
}

export function ActiveWorkGuard() {
  const { user, logout } = useAuth();
  const { push } = useToast();
  const [active, setActive] = useState<ActiveTimerResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaveIntent, setLeaveIntent] = useState<LeaveIntent>(null);
  const [freedNotice, setFreedNotice] = useState<{ label: string } | null>(null);
  const activeRef = useRef<ActiveTimerResponse | null>(null);
  const stoppingOnLeaveRef = useRef(false);
  const notifyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const data = await api<ActiveTimerResponse>('/it/tasks/active-timer');
      setActive(data);
    } catch {
      /* ignore transient errors */
    }
  }, [user]);

  const fireFreeFromTaskNotification = useCallback(() => {
    markFreeFromTaskNotificationShown();
    showFreeFromTaskBrowserNotification();
    push(FREE_FROM_TASK_MESSAGE);
  }, [push]);

  const armDelayedFreeNotification = useCallback(() => {
    if (notifyTimerRef.current != null) {
      window.clearTimeout(notifyTimerRef.current);
      notifyTimerRef.current = null;
    }
    const at = getFreeFromTaskNotifyAt();
    if (at == null) return;
    const delay = Math.max(0, at - Date.now());
    notifyTimerRef.current = window.setTimeout(() => {
      notifyTimerRef.current = null;
      fireFreeFromTaskNotification();
    }, delay);
  }, [fireFreeFromTaskNotification]);

  useEffect(() => {
    void refresh();
    const poll = window.setInterval(() => void refresh(), 15000);
    const onChange = () => void refresh();
    window.addEventListener(PMS_TIMER_CHANGED, onChange);
    window.addEventListener('focus', onChange);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener(PMS_TIMER_CHANGED, onChange);
      window.removeEventListener('focus', onChange);
    };
  }, [refresh]);

  useEffect(() => {
    armDelayedFreeNotification();
    const onScheduled = () => armDelayedFreeNotification();
    window.addEventListener(PMS_FREE_FROM_TASK_SCHEDULED, onScheduled);
    return () => {
      window.removeEventListener(PMS_FREE_FROM_TASK_SCHEDULED, onScheduled);
      if (notifyTimerRef.current != null) {
        window.clearTimeout(notifyTimerRef.current);
        notifyTimerRef.current = null;
      }
    };
  }, [armDelayedFreeNotification]);

  const isRunning = Boolean(active?.active && active.item);

  useEffect(() => {
    document.documentElement.classList.toggle('has-active-work', isRunning);
    return () => document.documentElement.classList.remove('has-active-work');
  }, [isRunning]);

  // No browser "Leave site?" dialog — Chrome cannot customize it.
  // Leaving / closing the tab auto-stops the timer (Free from Tasks).
  useEffect(() => {
    if (!isRunning) return;
    const onPageHide = () => {
      const current = activeRef.current;
      if (!current?.active || !current.item || stoppingOnLeaveRef.current) return;
      stoppingOnLeaveRef.current = true;
      stopTimerKeepalive(current);
      scheduleFreeFromTaskNotification();
      setActive({ active: false, kind: null, item: null });
      notifyTimerChanged();
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [isRunning]);

  useEffect(() => {
    if (!isRunning) return;
    void ensureNotificationPermission();
    const onClickCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest('button');
      if (!btn) return;
      const text = (btn.textContent || '').trim().toLowerCase();
      if (text !== 'logout') return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveIntent('logout');
    };
    document.addEventListener('click', onClickCapture, true);
    return () => document.removeEventListener('click', onClickCapture, true);
  }, [isRunning]);

  useEffect(() => {
    if (!freedNotice) return;
    const t = window.setTimeout(() => setFreedNotice(null), 4200);
    return () => window.clearTimeout(t);
  }, [freedNotice]);

  function afterFreed(label: string) {
    scheduleFreeFromTaskNotification();
    armDelayedFreeNotification();
    setFreedNotice({ label });
    push('Timer stopped — you are Free from Tasks');
  }

  async function stopTimerOnly() {
    if (!active?.item || !active.kind) return;
    const label = workLabel(active);
    setBusy(true);
    try {
      stoppingOnLeaveRef.current = true;
      if (active.kind === 'TASK') {
        await api(`/it/tasks/${active.item.id}/timer/stop`, {
          method: 'POST',
          body: '{}',
        });
      } else {
        await api(`/support/tickets/${active.item.id}/timer/stop`, {
          method: 'POST',
          body: '{}',
        });
      }
      notifyTimerChanged();
      setActive({ active: false, kind: null, item: null });
      const intent = leaveIntent;
      setLeaveIntent(null);
      afterFreed(label);
      if (intent === 'logout') await logout();
    } catch (err) {
      stoppingOnLeaveRef.current = false;
      push(err instanceof Error ? err.message : 'Failed to stop timer');
    } finally {
      setBusy(false);
    }
  }

  async function completeWork() {
    if (!active?.item || !active.kind) return;
    const label = workLabel(active);
    setBusy(true);
    try {
      stoppingOnLeaveRef.current = true;
      if (active.kind === 'TASK') {
        await api(`/it/tasks/${active.item.id}/timer/stop`, {
          method: 'POST',
          body: '{}',
        });
        await api(`/it/tasks/${active.item.id}/status`, {
          method: 'POST',
          body: JSON.stringify({ status: 'COMPLETED' }),
        });
      } else {
        await api(`/support/tickets/${active.item.id}/timer/stop`, {
          method: 'POST',
          body: '{}',
        });
        await api(`/support/tickets/${active.item.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'RESOLVED' }),
        });
      }
      notifyTimerChanged();
      setActive({ active: false, kind: null, item: null });
      const intent = leaveIntent;
      setLeaveIntent(null);
      afterFreed(label);
      if (intent === 'logout') await logout();
    } catch (err) {
      stoppingOnLeaveRef.current = false;
      push(err instanceof Error ? err.message : 'Failed to complete');
    } finally {
      setBusy(false);
    }
  }

  const label = active?.item ? workLabel(active) : '';
  const kindLabel = active?.kind === 'TICKET' ? 'ticket' : 'task';

  return (
    <>
      {isRunning && active?.item ? (
        <div className="active-work-bar" role="status" aria-live="polite">
          <div className="active-work-bar-copy">
            <span className="active-work-dot" aria-hidden />
            <div>
              <div className="active-work-title">You are working on this {kindLabel}</div>
              <div className="active-work-label">{label}</div>
            </div>
          </div>
          <div className="active-work-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy}
              onClick={() => void stopTimerOnly()}
            >
              Stop timer
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={() => void completeWork()}
            >
              Complete
            </button>
          </div>
        </div>
      ) : null}

      {leaveIntent ? (
        <div
          className="active-work-overlay"
          onClick={() => !busy && setLeaveIntent(null)}
        >
          <div
            className="active-work-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="active-work-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="active-work-modal-icon" aria-hidden>
              <span className="active-work-modal-pulse" />
            </div>
            <h3 id="active-work-modal-title">Leave while timer is running?</h3>
            <p>
              Agar aap leave karte ho to timer band ho jayega aur aap{' '}
              <strong>Free from Tasks</strong> ho jayenge. 5 minute baad notification
              aayegi: <em>{FREE_FROM_TASK_MESSAGE}</em>
            </p>
            <p className="active-work-modal-task">
              Current {kindLabel}: <strong>{label}</strong>
            </p>
            <div className="active-work-modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => setLeaveIntent(null)}
              >
                Keep working
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void stopTimerOnly()}
              >
                Stop timer & leave
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {freedNotice ? (
        <div
          className="active-work-overlay active-work-overlay-success"
          onClick={() => setFreedNotice(null)}
        >
          <div
            className="active-work-modal active-work-modal-success"
            role="status"
            aria-live="polite"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="active-work-modal-icon is-success" aria-hidden>
              ✓
            </div>
            <h3>Timer band ho gaya</h3>
            <p>
              Aap ab <strong>Free from Tasks</strong> ho. 5 minute baad notification
              aayegi: <em>{FREE_FROM_TASK_MESSAGE}</em>
            </p>
            {freedNotice.label ? (
              <p className="active-work-modal-task">{freedNotice.label}</p>
            ) : null}
            <div className="active-work-modal-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setFreedNotice(null)}
              >
                Okay
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
