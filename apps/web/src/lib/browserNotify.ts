/** Desktop / OS push notifications via the browser Notification API. */

const ICON = '/gramik-favicon.png';

export async function ensureBrowserNotifyPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/** Show an OS notification when permission is granted (works with tab in background). */
export function showBrowserNotification(title: string, body?: string | null) {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  try {
    const n = new Notification(title, {
      body: body || undefined,
      icon: ICON,
      badge: ICON,
      tag: `pms-${title.slice(0, 48)}`,
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        /* ignore */
      }
      n.close();
    };
  } catch {
    /* ignore — some browsers block when document is fully hidden without SW */
  }
}

/** Request permission on first click/key (once). */
export function armBrowserNotifyPermission() {
  if (typeof window === 'undefined') return;
  const ask = () => {
    void ensureBrowserNotifyPermission();
    window.removeEventListener('pointerdown', ask);
    window.removeEventListener('keydown', ask);
  };
  window.addEventListener('pointerdown', ask, { once: true });
  window.addEventListener('keydown', ask, { once: true });
}
