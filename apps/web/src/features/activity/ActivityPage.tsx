import { useEffect, useState } from 'react';
import { api, API_BASE } from '../../lib/api';
import { useToast } from '../../lib/toast';

type ActivityResponse = {
  date: string;
  trackedSeconds: number;
  trackedHours: number;
  activeSeconds: number;
  idleSeconds: number;
  pausedSeconds: number;
  activityPercent: number;
  screenshotCount: number;
  sessions: {
    id: string;
    taskTitle: string | null;
    startedAt: string;
    endedAt?: string | null;
    durationSec: number;
    isActive: boolean;
  }[];
  screenshots: {
    id: string;
    capturedAt: string;
    deviceName: string | null;
    taskTitle: string | null;
  }[];
};

function todayLocal() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatHms(totalSec: number) {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="card stat-card px-4 py-3.5">
      <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">{label}</div>
      <div className="mt-1.5 text-[1.35rem] font-semibold leading-none tabular-nums">{value}</div>
      {hint ? <div className="text-xs text-[var(--text-muted)] mt-1.5">{hint}</div> : null}
    </div>
  );
}

export function ActivityPage() {
  const { push } = useToast();
  const [date, setDate] = useState(todayLocal());
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];

    async function load() {
      setLoading(true);
      try {
        const result = await api<ActivityResponse>(`/activity/me?date=${encodeURIComponent(date)}`);
        if (cancelled) return;
        setData(result);

        const next: Record<string, string> = {};
        const raw = localStorage.getItem('pms_tokens');
        const accessToken = raw ? JSON.parse(raw).accessToken : '';
        await Promise.all(
          result.screenshots.map(async (shot) => {
            try {
              const res = await fetch(`${API_BASE}/activity/me/screenshots/${shot.id}/preview`, {
                headers: { Authorization: `Bearer ${accessToken}` },
              });
              if (!res.ok) return;
              const blob = await res.blob();
              const url = URL.createObjectURL(blob);
              objectUrls.push(url);
              next[shot.id] = url;
            } catch {
              /* ignore */
            }
          }),
        );
        if (!cancelled) setPreviews(next);
      } catch (e) {
        push(e instanceof Error ? e.message : 'Failed to load activity');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
      objectUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [date, push]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">My Activity</h1>
          <p className="text-[var(--text-muted)] mt-1">
            Daily tracked hours, idle time, activity %, and your screenshots.
          </p>
        </div>
        <label className="space-y-1">
          <span className="text-sm text-[var(--text-muted)]">Date</span>
          <input
            className="input"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
      </div>

      {loading && !data ? (
        <div className="text-[var(--text-muted)]">Loading activity…</div>
      ) : data ? (
        <>
          <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-3">
            <StatCard
              label="Tracked hours"
              value={formatHms(data.trackedSeconds)}
              hint={`${data.trackedHours} h from task timer`}
            />
            <StatCard
              label="Active time"
              value={formatHms(data.activeSeconds)}
              hint="Keyboard/mouse activity (agent)"
            />
            <StatCard
              label="Idle time"
              value={formatHms(data.idleSeconds)}
              hint="System on, but no input ≥ 5 min"
            />
            <StatCard
              label="Activity %"
              value={
                data.activeSeconds + data.idleSeconds > 0
                  ? `${data.activityPercent}%`
                  : '—'
              }
              hint="Active ÷ (Active + Idle)"
            />
            <StatCard
              label="Screenshots"
              value={String(data.screenshotCount)}
              hint={`On ${data.date}`}
            />
          </div>

          <div className="card p-4">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 className="font-semibold">Activity mix</h2>
              <span className="text-sm text-[var(--text-muted)]">
                {data.activeSeconds + data.idleSeconds > 0
                  ? `${data.activityPercent}% active`
                  : 'No agent samples yet'}
              </span>
            </div>
            {data.activeSeconds + data.idleSeconds > 0 ? (
              <>
                <div className="h-3 rounded-full bg-[var(--border)] overflow-hidden flex">
                  <div
                    className="h-full bg-[var(--accent)]"
                    style={{ width: `${Math.min(100, data.activityPercent)}%` }}
                  />
                  <div
                    className="h-full bg-[var(--sd-teal,#003c40)]"
                    style={{
                      width: `${Math.min(
                        100,
                        (data.idleSeconds / (data.activeSeconds + data.idleSeconds)) * 100,
                      )}%`,
                    }}
                  />
                </div>
                <div className="mt-2 flex gap-4 text-xs text-[var(--text-muted)]">
                  <span>Active (using PC)</span>
                  <span>Idle (PC on, no input)</span>
                  {data.pausedSeconds > 0 ? (
                    <span>Paused {formatHms(data.pausedSeconds)}</span>
                  ) : null}
                </div>
              </>
            ) : (
              <p className="text-sm text-[var(--text-muted)]">
                Idle/Active tab agent online hone aur heartbeat aane ke baad fill hoga.
                Idle ka matlab system band nahi — input nahi milna.
              </p>
            )}
          </div>

          <div className="card table-card">
            <div className="px-4 py-3 border-b border-[var(--border)] font-semibold">
              Task timer sessions
            </div>
            {data.sessions.length === 0 ? (
              <div className="empty-state">
                <strong>No timer sessions on this date</strong>
                Start a task timer to record sessions.
              </div>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Task</th>
                    <th>Started</th>
                    <th>Ended</th>
                    <th>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sessions.map((s) => (
                    <tr key={s.id}>
                      <td>{s.taskTitle || '—'}</td>
                      <td>{new Date(s.startedAt).toLocaleTimeString()}</td>
                      <td>
                        {s.isActive
                          ? 'Running'
                          : s.endedAt
                            ? new Date(s.endedAt).toLocaleTimeString()
                            : '—'}
                      </td>
                      <td className="tabular-nums font-semibold">{formatHms(s.durationSec)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div>
            <h2 className="font-semibold mb-3">Screenshots</h2>
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
              {data.screenshots.length === 0 ? (
                <div className="card empty-state md:col-span-2 xl:col-span-3">
                  <strong>No screenshots for this date</strong>
                  Captures from this day will appear here.
                </div>
              ) : (
                data.screenshots.map((s) => (
                  <div key={s.id} className="card overflow-hidden">
                    <div className="aspect-video bg-[var(--bg)] border-b border-[var(--border)]">
                      {previews[s.id] ? (
                        <img
                          src={previews[s.id]}
                          alt="Activity screenshot"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full grid place-items-center text-sm text-[var(--text-muted)]">
                          Loading…
                        </div>
                      )}
                    </div>
                    <div className="p-3 text-sm space-y-1">
                      <div>{new Date(s.capturedAt).toLocaleString()}</div>
                      <div className="text-[var(--text-muted)]">
                        {s.deviceName || 'Device'} · {s.taskTitle || 'No task'}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
