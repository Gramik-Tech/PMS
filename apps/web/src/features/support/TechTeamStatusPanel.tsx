import { useCallback, useEffect, useState } from 'react';
import { fetchTechTeamStatus, TechTeamMember, TechTeamStatusResponse } from './guestApi';

const AVATAR_TONES = ['green', 'blue', 'orange', 'violet', 'teal', 'rose'] as const;

type UiStatus = 'working' | 'break' | 'free' | 'assigned' | 'completed';

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function uiStatus(m: TechTeamMember): UiStatus {
  if (m.availability === 'ON_LEAVE') return 'break';
  if (m.availability === 'WORKING_TASK' || m.availability === 'WORKING_TICKET') return 'working';
  if (m.availability === 'FREE') return 'free';
  if (m.availability === 'COMPLETED') return 'completed';
  return 'assigned';
}

function formatLiveStamp(iso: string) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

function formatClock(iso: string) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

function formatDuration(ms: number) {
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h <= 0) return `${m} min`;
  return `${h} hr ${String(m).padStart(2, '0')} min`;
}

function sinceBlock(m: TechTeamMember, nowMs: number) {
  const status = uiStatus(m);
  if (status === 'break') {
    return { icon: 'coffee' as const, text: 'On leave', duration: null as string | null };
  }
  if (m.timerStartedAt && m.isTimerActive) {
    const started = new Date(m.timerStartedAt).getTime();
    return {
      icon: 'timer' as const,
      text: `Since ${formatClock(m.timerStartedAt)}`,
      duration: formatDuration(nowMs - started),
    };
  }
  if (status === 'free') return { icon: 'timer' as const, text: 'Free from task', duration: null };
  if (status === 'assigned') {
    return { icon: 'timer' as const, text: 'Assigned — not started', duration: null };
  }
  if (status === 'completed') {
    return { icon: 'timer' as const, text: 'Work completed for today', duration: null };
  }
  return { icon: 'timer' as const, text: '—', duration: null };
}

function StatusBadge({ status, label }: { status: UiStatus; label: string }) {
  const cls =
    status === 'working'
      ? 'dev-live__badge--working'
      : status === 'break'
        ? 'dev-live__badge--break'
        : status === 'free'
          ? 'dev-live__badge--free'
          : status === 'completed'
            ? 'dev-live__badge--done'
            : 'dev-live__badge--assigned';

  return (
    <span className={`dev-live__badge ${cls}`}>
      {status === 'break' ? (
        <span className="dev-live__badge-icon" aria-hidden>
          ❚❚
        </span>
      ) : (
        <span className="dev-live__dot" aria-hidden />
      )}
      {status === 'working'
        ? 'Working'
        : status === 'break'
          ? 'Break'
          : status === 'free'
            ? 'Free'
            : label}
    </span>
  );
}

export function TechTeamStatusPanel() {
  const [data, setData] = useState<TechTeamStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());
  const [spinning, setSpinning] = useState(false);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setSpinning(true);
    setError(null);
    try {
      const res = await fetchTechTeamStatus();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load tech team status');
    } finally {
      setLoading(false);
      window.setTimeout(() => setSpinning(false), 400);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void load({ silent: true });
    }, 30000);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const members = data?.members || [];

  return (
    <section className="card dev-live tech-team-status" aria-labelledby="tech-team-status-title">
      <header className="dev-live__head">
        <h2 id="tech-team-status-title" className="dev-live__title-pill">
          Tech Team Status (Current Working)
        </h2>
        <div className="dev-live__meta">
          <span className="live-dot" aria-hidden />
          <span className="dev-live__meta-text">
            Live Update:{' '}
            <strong>{data ? formatLiveStamp(data.generatedAt) : '—'}</strong>
          </span>
          <button
            type="button"
            className="dev-live__refresh"
            onClick={() => void load()}
            aria-label="Refresh tech team status"
            title="Refresh"
          >
            <svg
              className={spinning ? 'dev-live__spin' : undefined}
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
          </button>
        </div>
      </header>

      {error ? <div className="tk-error mx-1 mb-2">{error}</div> : null}

      <div className="tk-table-wrap">
        <table className="table dev-live__table">
          <thead>
            <tr>
              <th>#</th>
              <th>Developer Name</th>
              <th>Project / Work</th>
              <th>Current Status</th>
              <th>Since / Duration</th>
            </tr>
          </thead>
          <tbody>
            {loading && !members.length ? (
              <tr>
                <td colSpan={5} className="tk-empty">
                  Loading tech team…
                </td>
              </tr>
            ) : !members.length ? (
              <tr>
                <td colSpan={5} className="tk-empty">
                  No tech team members available right now.
                </td>
              </tr>
            ) : (
              members.map((row, index) => {
                const status = uiStatus(row);
                const since = sinceBlock(row, nowMs);
                const tone = AVATAR_TONES[index % AVATAR_TONES.length];
                const workTitle =
                  row.currentWorkTitle ||
                  row.currentProject ||
                  (status === 'free' ? 'Free from Task' : '—');

                return (
                  <tr key={row.id}>
                    <td className="tabular-nums text-[var(--text-muted)]">{index + 1}</td>
                    <td>
                      <div className="dev-live__person">
                        <span
                          className={`dev-live__avatar dev-live__avatar--${tone}`}
                          aria-hidden
                        >
                          {initials(row.fullName)}
                        </span>
                        <span className="dev-live__person-text">
                          <span className="dev-live__name">{row.fullName}</span>
                          <span className="dev-live__role">
                            {row.designation || row.department || 'Developer'}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td>
                      <span
                        className={
                          status === 'free' || workTitle === '—'
                            ? 'dev-live__project-muted'
                            : 'dev-live__project-plain'
                        }
                      >
                        {workTitle}
                      </span>
                    </td>
                    <td>
                      <StatusBadge status={status} label={row.availabilityLabel} />
                    </td>
                    <td>
                      <div className="dev-live__since">
                        <span className="dev-live__since-icon" aria-hidden>
                          {since.icon === 'coffee' ? '☕' : '⏱'}
                        </span>
                        <span>
                          {since.text}
                          {since.duration ? (
                            <>
                              {' '}
                              <span className="dev-live__duration">({since.duration})</span>
                            </>
                          ) : null}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
