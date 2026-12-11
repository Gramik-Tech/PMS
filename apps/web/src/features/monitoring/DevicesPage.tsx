import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../lib/toast';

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

  useEffect(() => {
    api<Device[]>('/monitoring/devices')
      .then(setItems)
      .catch((e) => push(e.message));
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="brand-serif text-3xl">Devices</h1>
        <p className="text-[var(--text-muted)] mt-1">Enrolled desktop monitoring agents.</p>
      </div>
      <div className="card table-card">
        {items.length === 0 ? (
          <div className="empty-state">
            <strong>No devices enrolled</strong>
            Desktop monitoring agents appear here after they enroll.
          </div>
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
      </div>
    </div>
  );
}
