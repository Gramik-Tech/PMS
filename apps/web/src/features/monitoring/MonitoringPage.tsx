import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../lib/toast';
import {
  PageHeader,
  EmptyState,
  SkeletonTable,
  SectionCard,
} from '../../components/ui';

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
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<Timeline | null>(null);

  useEffect(() => {
    setLoading(true);
    api<Row[]>('/monitoring/employees')
      .then(setRows)
      .catch((e) => push(e.message))
      .finally(() => setLoading(false));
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
    <div className="page-stack">
      <PageHeader
        title="Employee monitoring"
        description="Presence is an activity indicator, not definitive productivity proof."
      />

      {loading ? (
        <SkeletonTable rows={8} cols={8} />
      ) : (
        <SectionCard flush>
          {rows.length === 0 ? (
            <EmptyState
              title="No employee monitoring data yet"
              description="Presence appears after employees start work."
              compact
            />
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
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => openTimeline(r.id)}
                      >
                        Timeline
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </SectionCard>
      )}

      {selected && timeline ? (
        <SectionCard title="Activity timeline">
          {timeline.events.length === 0 ? (
            <EmptyState
              title="No events in the selected window"
              description="Activity from the monitoring agent will appear here."
              compact
            />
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
        </SectionCard>
      ) : null}
    </div>
  );
}