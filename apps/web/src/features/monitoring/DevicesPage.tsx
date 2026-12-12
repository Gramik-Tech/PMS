import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../lib/toast';
import { PageHeader, EmptyState, SkeletonTable, SectionCard } from '../../components/ui';

type Device = {
  id: string;
  deviceName: string;
  osName?: string;
  osVersion?: string;
  agentVersion?: string;
  lastHeartbeatAt?: string;
  lastPresence: string;
  enrolledAt: string;
  employee?: { user: { fullName: string; email: string } } | null;
};

export function DevicesPage() {
  const { push } = useToast();
  const [items, setItems] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api<Device[]>('/monitoring/devices')
      .then(setItems)
      .catch((e) => push(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="page-stack">
      <PageHeader
        title="Devices"
        description="Enrolled desktop monitoring agents."
      />

      {loading ? (
        <SkeletonTable rows={6} cols={6} />
      ) : (
        <SectionCard flush>
          {items.length === 0 ? (
            <EmptyState
              title="No devices enrolled"
              description="Desktop monitoring agents appear here after they enroll."
              compact
            />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Employee</th>
                  <th>OS</th>
                  <th>Agent</th>
                  <th>Presence</th>
                  <th>Last heartbeat</th>
                </tr>
              </thead>
              <tbody>
                {items.map((d) => (
                  <tr key={d.id}>
                    <td>{d.deviceName}</td>
                    <td>{d.employee?.user.fullName || '—'}</td>
                    <td>
                      {d.osName || '—'} {d.osVersion || ''}
                    </td>
                    <td>{d.agentVersion || '—'}</td>
                    <td>
                      <span className="badge">{d.lastPresence}</span>
                    </td>
                    <td>
                      {d.lastHeartbeatAt
                        ? new Date(d.lastHeartbeatAt).toLocaleString()
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </SectionCard>
      )}
    </div>
  );
}