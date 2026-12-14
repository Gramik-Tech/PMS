import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  armNotificationSoundUnlock,
  playNotificationChime,
} from '../../lib/notificationSound';
import { useToast } from '../../lib/toast';
import {
  fetchEmployeeChat,
  fetchTaskChat,
  sendEmployeeChat,
  sendTaskChat,
  type WorkChatMessage,
} from './workChatApi';

export type WorkChatTarget =
  | { kind: 'employee'; employeeId: string; title: string }
  | { kind: 'task'; taskId: string; title: string };

type Props = {
  target: WorkChatTarget | null;
  onClose: () => void;
};

export function WorkChatDrawer({ target, onClose }: Props) {
  const { push } = useToast();
  const [messages, setMessages] = useState<WorkChatMessage[]>([]);
  const [subtitle, setSubtitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const seenIds = useRef<Set<string>>(new Set());
  const primed = useRef(false);
  const targetKey = target
    ? target.kind === 'employee'
      ? `emp:${target.employeeId}`
      : `task:${target.taskId}`
    : '';

  const load = useCallback(
    async (opts?: { quiet?: boolean }) => {
      if (!target) return;
      if (!opts?.quiet) setLoading(true);
      try {
        if (target.kind === 'employee') {
          const thread = await fetchEmployeeChat(target.employeeId);
          applyMessages(thread.messages);
          setSubtitle('Employee chat');
        } else {
          const thread = await fetchTaskChat(target.taskId);
          applyMessages(thread.messages);
          setSubtitle(
            thread.taskNumber
              ? `Task chat · ${thread.taskNumber}`
              : 'Task chat',
          );
        }
      } catch (err) {
        if (!opts?.quiet) {
          push(err instanceof Error ? err.message : 'Failed to load chat');
        }
      } finally {
        if (!opts?.quiet) setLoading(false);
      }
    },
    [push, target],
  );

  function applyMessages(next: WorkChatMessage[]) {
    if (!primed.current) {
      for (const m of next) seenIds.current.add(m.id);
      primed.current = true;
      setMessages(next);
      return;
    }
    let played = false;
    for (const m of next) {
      if (seenIds.current.has(m.id)) continue;
      seenIds.current.add(m.id);
      if (!m.mine && !played) {
        playNotificationChime();
        played = true;
      }
    }
    setMessages(next);
  }

  useEffect(() => {
    armNotificationSoundUnlock();
  }, []);

  useEffect(() => {
    seenIds.current.clear();
    primed.current = false;
    setMessages([]);
    setText('');
    if (!target) return;
    void load();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void load({ quiet: true });
    }, 2500);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, targetKey]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (!target) return;
    const body = text.trim();
    if (body.length < 1) {
      push('Type a message first');
      return;
    }
    setBusy(true);
    try {
      const msg =
        target.kind === 'employee'
          ? await sendEmployeeChat(target.employeeId, body)
          : await sendTaskChat(target.taskId, body);
      seenIds.current.add(msg.id);
      setMessages((prev) => [...prev, msg]);
      setText('');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Send failed');
    } finally {
      setBusy(false);
    }
  }

  if (!target) return null;

  return (
    <div className="tk-drawer-overlay" onClick={onClose}>
      <aside className="tk-drawer work-chat-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="tk-drawer-scroll">
          <div className="tk-drawer-head">
            <div>
              <div className="text-xs text-[var(--text-muted)] uppercase tracking-wide">
                {subtitle}
              </div>
              <h3>{target.title}</h3>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              Close
            </button>
          </div>

          <div className="tk-drawer-chat work-chat-body">
            <div className="tk-comments">
              {loading && messages.length === 0 ? (
                <div className="text-sm text-[var(--text-muted)] px-1 py-3">Loading…</div>
              ) : messages.length === 0 ? (
                <div className="text-sm text-[var(--text-muted)] px-1 py-3">
                  No messages yet. Say hello —
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`tk-comment${m.mine ? ' is-staff' : ''}`}
                  >
                    <div className="tk-comment-meta">
                      {m.mine ? 'You' : m.authorName} ·{' '}
                      {new Date(m.createdAt).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                    <div>{m.body}</div>
                  </div>
                ))
              )}
              <div ref={endRef} />
            </div>

            <form
              onSubmit={(e) => void send(e)}
              className="tk-reply-form tk-reply-sticky"
            >
              <textarea
                className="input"
                rows={2}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={
                  target.kind === 'employee'
                    ? 'Message this employee…'
                    : 'Message about this task…'
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || text.trim().length < 1}
              >
                {busy ? 'Sending…' : 'Send'}
              </button>
            </form>
          </div>
        </div>
      </aside>
    </div>
  );
}
