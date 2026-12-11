import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../lib/toast';

type Row = {
  id: string;
  name: string;
  email: string;
  deviceName: string | null;
  osName: string | null;
  status: string;
  currentTask: string | null;
  lastHeartbeatAt: string | null;
  lastScreenshotAt: string | null;
  agentVersion: string | null;
  onBreak: boolean;
};

type Timeline = {
  events: { id: string; eventType: string; occurredAt: string; payload?: unknown }[];
};

export function MonitoringPage() {
  const { push } = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<Timeline | null>(null);

  useEffect(() => {
    api<Row[]>('/monitoring/employees')
      .then(setRows)
      .catch((e) => push(e.message));
  }, []);

  async function openTimeline(id: string) {
    setSelected(id);
    try {
      setTimeline(await api<Timeline>(`/monitoring/employees/${id}/timeline`));
    } catch (e) {
      push(e instanceof Error ? e.message : 'Failed');
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="brand-serif text-3xl">Employee monitoring</h1>
        <p className="text-[var(--text-muted)] mt-1">
          Presence is an activity indicator, not definitive productivity proof.
        </p>
      </div>

      <div className="card table-card">
        {rows.length === 0 ? (
          <div className="empty-state">
            <strong>No employee monitoring data yet</strong>
            Presence appears after employees start work.
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Device</th>
                <th>OS</th>
                <th>Status</th>
                <th>Current task</th>
                <th>Last heartbeat</th>
                <th>Agent</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="font-medium">{r.name}</div>
                    <div className="text-xs text-[var(--text-muted)]">{r.email}</div>
                  </td>
                  <td>{r.deviceName || '—'}</td>
                  <td>{r.osName || '—'}</td>
                  <td>
                    <span
                      className={`badge ${
                        r.onBreak
                          ? 'status-paused'
                          : r.status === 'OFFLINE'
                            ? 'status-offline'
                            : r.status === 'IDLE'
                              ? 'status-idle'
                              : ''
                      }`}
                    >
                      {r.onBreak ? 'PAUSED' : r.status}
                    </span>
                  </td>
                  <td>{r.currentTask || '—'}</td>
                  <td>
                    {r.lastHeartbeatAt
                      ? new Date(r.lastHeartbeatAt).toLocaleString()
                      : '—'}
                  </td>
                  <td>{r.agentVersion || '—'}</td>
                  <td>
                    <button className="btn btn-ghost btn-sm" onClick={() => openTimeline(r.id)}>
                      Timeline
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selected && timeline ? (
        <div className="card p-4">
          <h2 className="font-semibold mb-3">Activity timeline</h2>
          {timeline.events.length === 0 ? (
            <div className="text-[var(--text-muted)]">No events in the selected window.</div>
          ) : (
            <ol className="space-y-3">
              {timeline.events.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <div className="w-1 rounded-full bg-[var(--accent)]" />
                  <div>
                    <div className="font-medium text-sm">{e.eventType}</div>
                    <div className="text-xs text-[var(--text-muted)]">
                      {new Date(e.occurredAt).toLocaleString()}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      ) : null}
    </div>
  );
}
