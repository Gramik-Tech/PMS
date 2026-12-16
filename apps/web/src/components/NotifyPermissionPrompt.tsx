import { useCallback, useEffect, useState } from 'react';
import {
  ensureBrowserNotifyPermission,
  getBrowserNotifyPermission,
  type BrowserNotifyPerm,
} from '../lib/browserNotify';
import { unlockNotificationSound } from '../lib/notificationSound';

const DISMISS_KEY = 'pms_notify_perm_dismissed_at';
/** Re-ask after this long if still not granted. */
const REASK_MS = 30 * 60 * 1000;

function recentlyDismissed(): boolean {
  try {
    const raw = sessionStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const at = Number(raw);
    return Number.isFinite(at) && Date.now() - at < REASK_MS;
  } catch {
    return false;
  }
}

function markDismissed() {
  try {
    sessionStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}

function clearDismissed() {
  try {
    sessionStorage.removeItem(DISMISS_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * If OS/browser notification permission is missing, show a clear Allow prompt.
 * Native permission dialog runs only after the user clicks Allow.
 */
export function NotifyPermissionPrompt() {
  const [perm, setPerm] = useState<BrowserNotifyPerm>(() => getBrowserNotifyPermission());
  const [hidden, setHidden] = useState(() => recentlyDismissed());
  const [busy, setBusy] = useState(false);

  const refreshPerm = useCallback(() => {
    const next = getBrowserNotifyPermission();
    setPerm(next);
    if (next === 'granted') {
      clearDismissed();
      setHidden(false);
    }
  }, []);

  useEffect(() => {
    refreshPerm();
    const onFocus = () => refreshPerm();
    const onVis = () => {
      if (document.visibilityState === 'visible') refreshPerm();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    const id = window.setInterval(refreshPerm, 15_000);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(id);
    };
  }, [refreshPerm]);

  useEffect(() => {
    if (perm === 'granted' || perm === 'unsupported') return;
    if (hidden) {
      const left = (() => {
        try {
          const at = Number(sessionStorage.getItem(DISMISS_KEY) || '0');
          return Math.max(0, REASK_MS - (Date.now() - at));
        } catch {
          return 0;
        }
      })();
      const t = window.setTimeout(() => {
        clearDismissed();
        setHidden(false);
      }, left || REASK_MS);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [perm, hidden]);

  async function onAllow() {
    setBusy(true);
    try {
      void unlockNotificationSound();
      const next = await ensureBrowserNotifyPermission();
      setPerm(next);
      if (next === 'granted') clearDismissed();
    } finally {
      setBusy(false);
    }
  }

  if (perm === 'granted' || perm === 'unsupported' || hidden) return null;

  const denied = perm === 'denied';

  return (
    <div className="notify-perm-banner" role="dialog" aria-live="polite" aria-label="Notification permission">
      <div className="notify-perm-copy">
        <strong>Push notifications allow karein</strong>
        <span>
          {denied
            ? 'Browser ne notifications block kar di hain. Site settings (lock icon) se Notifications → Allow karein.'
            : 'Free-from-task alerts OS pe aane ke liye permission zaroori hai. Allow dabaye.'}
        </span>
      </div>
      <div className="notify-perm-actions">
        {!denied ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={() => void onAllow()}
          >
            Allow notifications
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-sm" onClick={refreshPerm}>
            Check again
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            markDismissed();
            setHidden(true);
          }}
        >
          Later
        </button>
      </div>
    </div>
  );
}
