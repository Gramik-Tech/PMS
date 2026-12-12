import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import {
  ActiveTimerResponse,
  notifyTimerChanged,
  PMS_TIMER_CHANGED,
} from '../lib/activeTimer';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';

type LeaveIntent = 'logout' | 'close' | null;

function workLabel(active: ActiveTimerResponse | null) {
  if (!active?.item) return 'this work';
  const code = active.item.code?.trim();
  const title = active.item.title?.trim() || 'Untitled';
  return code ? `${code} — ${title}` : title;
}

export function ActiveWorkGuard() {
  const { user, logout } = useAuth();
  const { push } = useToast();
  const [active, setActive] = useState<ActiveTimerResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaveIntent, setLeaveIntent] = useState<LeaveIntent>(null);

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

  const isRunning = Boolean(active?.active && active.item);

  useEffect(() => {
    document.documentElement.classList.toggle('has-active-work', isRunning);
    return () => document.documentElement.classList.remove('has-active-work');
  }, [isRunning]);

  useEffect(() => {
    if (!isRunning) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = `You are working on ${workLabel(active)}. Stop or complete the timer before leaving.`;
      return e.returnValue;
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isRunning, active]);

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

  async function stopTimerOnly() {
    if (!active?.item || !active.kind) return;
    setBusy(true);
    try {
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
      push('Timer stopped');
      notifyTimerChanged();
      setActive({ active: false, kind: null, item: null });
      const intent = leaveIntent;
      setLeaveIntent(null);
      if (intent === 'logout') await logout();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to stop timer');
    } finally {
      setBusy(false);
    }
  }

  async function completeWork() {
    if (!active?.item || !active.kind) return;
    setBusy(true);
    try {
      if (active.kind === 'TASK') {
        await api(`/it/tasks/${active.item.id}/timer/stop`, {
          method: 'POST',
          body: '{}',
        });
        await api(`/it/tasks/${active.item.id}/status`, {
          method: 'POST',
          body: JSON.stringify({ status: 'COMPLETED' }),
        });
        push('Task completed');
      } else {
        await api(`/support/tickets/${active.item.id}/timer/stop`, {
          method: 'POST',
          body: '{}',
        });
        await api(`/support/tickets/${active.item.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'RESOLVED' }),
        });
        push('Ticket resolved');
      }
      notifyTimerChanged();
      setActive({ active: false, kind: null, item: null });
      const intent = leaveIntent;
      setLeaveIntent(null);
      if (intent === 'logout') await logout();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to complete');
    } finally {
      setBusy(false);
    }
  }

  if (!isRunning || !active?.item) return null;

  const label = workLabel(active);
  const kindLabel = active.kind === 'TICKET' ? 'ticket' : 'task';

  return (
    <>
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
            <h3 id="active-work-modal-title">Timer still running</h3>
            <p>
              You are working on <strong>{label}</strong>. Stop or complete it before
              {leaveIntent === 'logout' ? ' logging out' : ' leaving'}.
            </p>
            <div className="active-work-modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => setLeaveIntent(null)}
              >
                Stay
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => void stopTimerOnly()}
              >
                Stop timer
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void completeWork()}
              >
                Complete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
