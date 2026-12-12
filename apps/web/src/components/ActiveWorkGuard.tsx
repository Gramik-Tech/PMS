import { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE, api } from '../lib/api';
import {
  ActiveTimerResponse,
  notifyTimerChanged,
  PMS_TIMER_CHANGED,
} from '../lib/activeTimer';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';

type LeaveIntent = 'logout' | 'browser-cancel' | null;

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

const UNLOAD_SNAP_KEY = 'pms_timer_unload_snap';

type UnloadSnap = {
  kind: 'TASK' | 'TICKET';
  id: string;
  at: number;
};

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

function readUnloadSnap(): UnloadSnap | null {
  try {
    const raw = sessionStorage.getItem(UNLOAD_SNAP_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as UnloadSnap;
  } catch {
    return null;
  }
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
  const browserLeavePromptedRef = useRef(false);
  const reloadGuardRef = useRef(false);
  const cancelStopStartedRef = useRef(false);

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

  // F5 / Ctrl+R / Cmd+R → refresh guard (timer must stay open).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r')) {
        reloadGuardRef.current = true;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // After reload: if toolbar refresh stopped the timer, restart the same work.
  useEffect(() => {
    if (!user) return;
    const nav = performance.getEntriesByType('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined;
    const snap = readUnloadSnap();
    sessionStorage.removeItem(UNLOAD_SNAP_KEY);
    if (nav?.type !== 'reload' || !snap?.id || !snap.kind) return;

    let cancelled = false;
    void (async () => {
      try {
        const data = await api<ActiveTimerResponse>('/it/tasks/active-timer');
        if (cancelled) return;
        if (data.active && data.item) {
          setActive(data);
          return;
        }
        // Timer was closed by unload — reopen so refresh does not end the session.
        if (snap.kind === 'TASK') {
          await api(`/it/tasks/${snap.id}/timer/start`, { method: 'POST', body: '{}' });
        } else {
          await api(`/support/tickets/${snap.id}/timer/start`, {
            method: 'POST',
            body: '{}',
          });
        }
        if (cancelled) return;
        notifyTimerChanged();
        await refresh();
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, refresh]);

  const isRunning = Boolean(active?.active && active.item);

  useEffect(() => {
    document.documentElement.classList.toggle('has-active-work', isRunning);
    return () => document.documentElement.classList.remove('has-active-work');
  }, [isRunning]);

  // Keep browser "Leave site?" dialog while a timer is running.
  useEffect(() => {
    if (!isRunning) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      browserLeavePromptedRef.current = true;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isRunning]);

  // Browser Cancel on leave dialog → stop timer (refresh does not use this path).
  useEffect(() => {
    if (!isRunning) return;
    const onBrowserCancel = () => {
      if (!browserLeavePromptedRef.current) return;
      if (!activeRef.current?.active || !activeRef.current.item) return;
      if (cancelStopStartedRef.current) return;
      browserLeavePromptedRef.current = false;
      cancelStopStartedRef.current = true;
      const current = activeRef.current;
      const label = workLabel(current);
      stoppingOnLeaveRef.current = true;
      stopTimerKeepalive(current);
      setActive({ active: false, kind: null, item: null });
      notifyTimerChanged();
      setLeaveIntent(null);
      setFreedNotice({ label });
      push('Browser Cancel — timer band ho gaya. Aap Free from Tasks ho.');
      window.setTimeout(() => {
        cancelStopStartedRef.current = false;
        stoppingOnLeaveRef.current = false;
      }, 800);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') onBrowserCancel();
    };
    window.addEventListener('focus', onBrowserCancel);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onBrowserCancel);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isRunning, push]);

  // Leave / tab close → stop. Refresh → keep (guard) or restore on next load.
  useEffect(() => {
    if (!isRunning) return;
    const onPageHide = (e: PageTransitionEvent) => {
      if (e.persisted) return;
      const current = activeRef.current;
      if (!current?.active || !current.item || !current.kind) return;
      if (stoppingOnLeaveRef.current) return;

      const snap: UnloadSnap = {
        kind: current.kind,
        id: current.item.id,
        at: Date.now(),
      };
      try {
        sessionStorage.setItem(UNLOAD_SNAP_KEY, JSON.stringify(snap));
      } catch {
        /* ignore */
      }

      // Refresh (F5 / Ctrl+R): do not close timer.
      if (reloadGuardRef.current) {
        reloadGuardRef.current = false;
        browserLeavePromptedRef.current = false;
        return;
      }

      // Confirmed leave / tab close — stop timer.
      stoppingOnLeaveRef.current = true;
      browserLeavePromptedRef.current = false;
      stopTimerKeepalive(current);
      setActive({ active: false, kind: null, item: null });
      notifyTimerChanged();
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [isRunning]);

  useEffect(() => {
    if (!isRunning) return;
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
  const isBrowserCancel = leaveIntent === 'browser-cancel';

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
            <h3 id="active-work-modal-title">
              {isBrowserCancel ? 'Browser Cancel — timer band' : 'Leave while timer is running?'}
            </h3>
            <p>
              {isBrowserCancel ? (
                <>
                  Browser pe <strong>Cancel</strong> dabaya — timer <strong>band</strong> ho
                  gaya aur aap <strong>Free from Tasks</strong> ho. Refresh pe timer close
                  nahi hota.
                </>
              ) : (
                <>
                  Agar aap leave karte ho to timer band ho jayega aur aap{' '}
                  <strong>Free from Tasks</strong> ho jayenge. Refresh pe timer chalta
                  rehta hai. Admin / Project Manager ko har 5 minute notification milegi.
                </>
              )}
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
                Stop timer{leaveIntent === 'logout' ? ' & leave' : ''}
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
              Aap ab <strong>Free from Tasks</strong> ho. Header bell pe Admin / PM /
              aapko har 5 minute update milega jab tak naya task Start na ho.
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
