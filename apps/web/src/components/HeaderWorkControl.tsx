import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import {
  ActiveTimerResponse,
  notifyTimerChanged,
  PMS_TIMER_CHANGED,
} from '../lib/activeTimer';
import { headerFreeElapsedSec } from '../lib/freeWindow';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';

const BREAK_KEY = 'pms_work_break';

type BreakSnapshot = {
  kind: 'TASK' | 'TICKET';
  id: string;
  code: string | null;
  title: string;
  brokeAt: string;
};

type Mode = 'idle' | 'working' | 'break' | 'free';

function readBreak(): BreakSnapshot | null {
  try {
    const raw = sessionStorage.getItem(BREAK_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as BreakSnapshot;
  } catch {
    return null;
  }
}

function writeBreak(snap: BreakSnapshot | null) {
  if (!snap) sessionStorage.removeItem(BREAK_KEY);
  else sessionStorage.setItem(BREAK_KEY, JSON.stringify(snap));
}

function formatHms(totalSec: number) {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function HeaderWorkControl() {
  const { user } = useAuth();
  const { push } = useToast();
  const navigate = useNavigate();
  const [active, setActive] = useState<ActiveTimerResponse | null>(null);
  const [breakSnap, setBreakSnap] = useState<BreakSnapshot | null>(() => readBreak());
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const rootRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const data = await api<ActiveTimerResponse>('/it/tasks/active-timer');
      setActive(data);
      if (data.active && data.item) {
        writeBreak(null);
        setBreakSnap(null);
      }
    } catch {
      /* ignore */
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

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const freeSince = active?.freeSince ?? null;
  const dailyFreeSec =
    typeof active?.dailyFreeSec === 'number' && active.dailyFreeSec > 0
      ? active.dailyFreeSec
      : 0;
  const lockedFreeSec =
    typeof active?.lockedFreeSec === 'number' && active.lockedFreeSec > 0
      ? active.lockedFreeSec
      : dailyFreeSec > 0
        ? dailyFreeSec
        : null;
  const mode: Mode =
    active?.active && active.item
      ? 'working'
      : breakSnap
        ? 'break'
        : freeSince
          ? 'free'
          : 'idle';

  // Working: CODE · WORKING · 00:00:00 — Free (no task timer): FREE · day total (red)
  // While working, also show locked FREE · day total next to the work clock.
  const code =
    mode === 'working'
      ? active?.item?.code || '—'
      : mode === 'break'
        ? breakSnap?.code || '—'
        : mode === 'free'
          ? 'FREE'
          : '—';

  const title =
    mode === 'working'
      ? active?.item?.title || ''
      : mode === 'break'
        ? breakSnap?.title || ''
        : mode === 'free'
          ? 'Free from task (09:30–19:00, working days)'
          : '';

  const elapsedSec = useMemo(() => {
    if (mode === 'working' && active?.item?.startedAt) {
      return (nowMs - new Date(active.item.startedAt).getTime()) / 1000;
    }
    if (mode === 'break' && breakSnap?.brokeAt) {
      return (nowMs - new Date(breakSnap.brokeAt).getTime()) / 1000;
    }
    // Free clock counts 09:30–19:00 IST on working days only; resets next working day.
    if (mode === 'free') {
      if (active?.freeClockRunning !== false && freeSince) {
        return headerFreeElapsedSec(dailyFreeSec, freeSince, nowMs);
      }
      return dailyFreeSec;
    }
    return 0;
  }, [mode, active, breakSnap, freeSince, dailyFreeSec, nowMs]);

  const statusLabel =
    mode === 'working' ? 'Working' : mode === 'break' ? 'Break' : mode === 'free' ? null : 'Idle';
  const primaryLabel =
    mode === 'working' ? 'Break' : mode === 'break' ? 'Start' : 'Start';
  const showTimer = mode === 'working' || mode === 'break' || mode === 'free';
  const showLockedFree = mode === 'working' && lockedFreeSec != null;

  async function stopTimer(reason?: 'BREAK') {
    if (!active?.item || !active.kind) return;
    const body = JSON.stringify(reason ? { reason } : {});
    if (active.kind === 'TASK') {
      await api(`/it/tasks/${active.item.id}/timer/stop`, { method: 'POST', body });
    } else {
      await api(`/support/tickets/${active.item.id}/timer/stop`, {
        method: 'POST',
        body,
      });
    }
  }

  async function goBreak() {
    if (!active?.item || !active.kind) return;
    setBusy(true);
    try {
      const snap: BreakSnapshot = {
        kind: active.kind,
        id: active.item.id,
        code: active.item.code,
        title: active.item.title,
        brokeAt: new Date().toISOString(),
      };
      await stopTimer('BREAK');
      writeBreak(snap);
      setBreakSnap(snap);
      setActive({ active: false, kind: null, item: null });
      notifyTimerChanged();
      push('On break — timer paused');
      setMenuOpen(false);
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not start break');
    } finally {
      setBusy(false);
    }
  }

  async function goStart() {
    setBusy(true);
    try {
      if (breakSnap) {
        if (breakSnap.kind === 'TASK') {
          await api(`/it/tasks/${breakSnap.id}/timer/start`, { method: 'POST', body: '{}' });
        } else {
          await api(`/support/tickets/${breakSnap.id}/timer/start`, {
            method: 'POST',
            body: '{}',
          });
        }
        writeBreak(null);
        setBreakSnap(null);
        notifyTimerChanged();
        await refresh();
        push('Timer started');
        setMenuOpen(false);
        return;
      }
      setMenuOpen(false);
      navigate('/my-tasks');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not start timer');
    } finally {
      setBusy(false);
    }
  }

  async function goStop() {
    if (!active?.item || !active.kind) {
      // Ending break without a running timer → mark free for real.
      setBusy(true);
      try {
        if (breakSnap) {
          await api('/notifications/break/end', { method: 'POST', body: '{}' });
        }
        writeBreak(null);
        setBreakSnap(null);
        notifyTimerChanged();
        await refresh();
        push('Break ended');
        setMenuOpen(false);
      } catch (err) {
        push(err instanceof Error ? err.message : 'Could not end break');
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    try {
      await stopTimer();
      writeBreak(null);
      setBreakSnap(null);
      notifyTimerChanged();
      await refresh();
      push('Timer stopped');
      setMenuOpen(false);
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not stop timer');
    } finally {
      setBusy(false);
    }
  }

  async function goClose() {
    const kind = active?.kind || breakSnap?.kind;
    const id = active?.item?.id || breakSnap?.id;
    if (!kind || !id) {
      setMenuOpen(false);
      return;
    }
    setBusy(true);
    try {
      if (active?.active && active.item) {
        await stopTimer();
      } else if (breakSnap) {
        await api('/notifications/break/end', { method: 'POST', body: '{}' });
      }
      if (kind === 'TASK') {
        await api(`/it/tasks/${id}/status`, {
          method: 'POST',
          body: JSON.stringify({ status: 'COMPLETED' }),
        });
      } else {
        await api(`/support/tickets/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'RESOLVED' }),
        });
      }
      writeBreak(null);
      setBreakSnap(null);
      notifyTimerChanged();
      await refresh();
      push('Closed — marked done');
      setMenuOpen(false);
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not close');
    } finally {
      setBusy(false);
    }
  }

  function onPrimary() {
    if (busy) return;
    if (mode === 'working') void goBreak();
    else void goStart();
  }

  if (!user) return null;

  return (
    <div className="header-work" ref={rootRef}>
      {showLockedFree ? (
        <div
          className="header-work-meta header-work-meta--free"
          title="Free from task (09:30–19:00, locked while working)"
        >
          <span className="header-work-code">FREE</span>
          <span className="header-work-sep" aria-hidden>
            ·
          </span>
          <span className="header-work-timer tabular-nums">{formatHms(lockedFreeSec)}</span>
        </div>
      ) : null}
      <div
        className={`header-work-meta header-work-meta--${mode}`}
        title={title || undefined}
      >
        <span className="header-work-code">{code}</span>
        {statusLabel ? (
          <>
            <span className="header-work-sep" aria-hidden>
              ·
            </span>
            <span className="header-work-status">{statusLabel}</span>
          </>
        ) : null}
        {showTimer ? (
          <>
            <span className="header-work-sep" aria-hidden>
              ·
            </span>
            <span className="header-work-timer tabular-nums">{formatHms(elapsedSec)}</span>
          </>
        ) : null}
      </div>

      <div className="header-work-btn-wrap">
        <button
          type="button"
          className={`header-work-btn header-work-btn--${mode}`}
          disabled={busy}
          onClick={onPrimary}
          title={
            mode === 'working'
              ? 'Break'
              : mode === 'break'
                ? 'Resume / Start'
                : 'Start from My Tasks'
          }
        >
          {primaryLabel}
        </button>
        <button
          type="button"
          className="header-work-chevron"
          disabled={busy}
          aria-label="Work actions"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          ▾
        </button>
        {menuOpen ? (
          <div className="header-work-menu" role="menu">
            <button
              type="button"
              role="menuitem"
              disabled={busy || mode === 'working'}
              onClick={() => void goStart()}
            >
              Start
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={busy || mode !== 'working'}
              onClick={() => void goBreak()}
            >
              Break
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={busy || (mode !== 'working' && mode !== 'break')}
              onClick={() => void goStop()}
            >
              Stop
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={busy || (mode !== 'working' && mode !== 'break')}
              onClick={() => void goClose()}
            >
              Close
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
