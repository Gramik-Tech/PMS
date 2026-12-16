/** Desktop / OS push notifications via the browser Notification API. */

const ICON = '/gramik-favicon.png';

export type BrowserNotifyPerm = NotificationPermission | 'unsupported';

export function getBrowserNotifyPermission(): BrowserNotifyPerm {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function ensureBrowserNotifyPermission(): Promise<BrowserNotifyPerm> {
  const current = getBrowserNotifyPermission();
  if (current !== 'default') return current;
  try {
    return await Notification.requestPermission();
  } catch {
    return getBrowserNotifyPermission();
  }
}

/** Show an OS notification when permission is granted (works with tab in background). */
export function showBrowserNotification(title: string, body?: string | null) {
  if (getBrowserNotifyPermission() !== 'granted') return;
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
