import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import {
  ensureBrowserNotifyPermission,
  getBrowserNotifyPermission,
  showBrowserNotification,
} from '../lib/browserNotify';
import {
  armNotificationSoundUnlock,
  playNotificationChime,
  unlockNotificationSound,
} from '../lib/notificationSound';
import { useToast } from '../lib/toast';

type AppNotification = {
  id: string;
  type: string;
  title: string;
  body?: string | null;
  isRead: boolean;
  createdAt: string;
};

export function NotificationBell() {
  const { push } = useToast();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const seenIds = useRef<Set<string>>(new Set());
  const primed = useRef(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [list, countRes] = await Promise.all([
        api<AppNotification[]>('/notifications'),
        api<{ count: number }>('/notifications/unread-count'),
      ]);
      setItems(list);
      setUnread(countRes.count);

      if (!primed.current) {
        for (const n of list) seenIds.current.add(n.id);
        primed.current = true;
        return;
      }

      let playedSound = false;
      for (const n of list) {
        if (seenIds.current.has(n.id)) continue;
        seenIds.current.add(n.id);
        if (n.type === 'FREE_FROM_TASK' || !n.isRead) {
          push(n.title);
          if (getBrowserNotifyPermission() === 'granted') {
            showBrowserNotification(n.title, n.body);
          }
          if (!playedSound) {
            playNotificationChime();
            playedSound = true;
          }
        }
      }
    } catch {
      /* ignore poll errors */
    }
  }, [push]);

  useEffect(() => {
    armNotificationSoundUnlock();
    void refresh();
    const t = window.setInterval(() => void refresh(), 20_000);
    return () => window.clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  async function markOne(id: string) {
    try {
      await api(`/notifications/${id}/read`, { method: 'POST', body: '{}' });
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnread((c) => Math.max(0, c - 1));
    } catch {
      /* ignore */
    }
  }

  async function markAll() {
    try {
      await api('/notifications/read-all', { method: 'POST', body: '{}' });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnread(0);
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="notif-bell" ref={rootRef}>
      <button
        type="button"
        className="header-icon-btn notif-bell-btn"
        aria-label="Notifications"
        title="Notifications"
        onClick={() => {
          void unlockNotificationSound();
          void ensureBrowserNotifyPermission();
          setOpen((v) => !v);
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M12 3a5.5 5.5 0 0 0-5.5 5.5v2.1c0 .7-.2 1.4-.6 2L4.6 14.4c-.7 1 .1 2.4 1.4 2.4h12c1.3 0 2.1-1.4 1.4-2.4l-1.3-1.8c-.4-.6-.6-1.3-.6-2V8.5A5.5 5.5 0 0 0 12 3Z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="M10 18a2 2 0 0 0 4 0"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
        {unread > 0 ? <span className="notif-bell-badge">{unread > 9 ? '9+' : unread}</span> : null}
      </button>

      {open ? (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <div className="notif-panel-head">
            <strong>Notifications</strong>
            {unread > 0 ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void markAll()}>
                Mark all read
              </button>
            ) : null}
          </div>
          <div className="notif-panel-list">
            {items.length === 0 ? (
              <div className="notif-empty">No notifications yet</div>
            ) : (
              items.slice(0, 20).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className={`notif-item ${n.isRead ? '' : 'is-unread'}`}
                  onClick={() => void markOne(n.id)}
                >
                  <div className="notif-item-title">{n.title}</div>
                  {n.body ? <div className="notif-item-body">{n.body}</div> : null}
                  <div className="notif-item-time">
                    {new Date(n.createdAt).toLocaleString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
