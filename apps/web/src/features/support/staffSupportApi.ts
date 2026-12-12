import { api } from '../../lib/api';
import type { GuestTicket, GuestTicketPriority, GuestTicketStatus } from './guestApi';

export type SupportTicketWorkSession = {
  id: string;
  employeeId: string;
  startedAt: string;
  durationSec: number;
  isActive: boolean;
};

export type SupportTicket = GuestTicket & {
  assignedAt?: string | null;
  actualHours?: number;
  workSessions?: SupportTicketWorkSession[];
  activeTimer?: SupportTicketWorkSession | null;
};

export type SupportStats = {
  total: number;
  open: number;
  inProgress: number;
  waitingOnGuest: number;
  resolved: number;
  closed: number;
  scope: 'all' | 'assigned';
};

export type SupportAssignee = {
  id: string;
  fullName: string;
  email: string;
  roles: string[];
};

export function fetchSupportStats() {
  return api<SupportStats>('/support/tickets/stats');
}

export function fetchSupportTickets(params: Record<string, string | undefined> = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) qs.set(k, v);
  });
  const q = qs.toString();
  return api<SupportTicket[]>(`/support/tickets${q ? `?${q}` : ''}`);
}

export function fetchSupportTicket(id: string) {
  return api<SupportTicket>(`/support/tickets/${id}`);
}

export function updateSupportTicket(
  id: string,
  payload: {
    status?: GuestTicketStatus;
    priority?: GuestTicketPriority;
    category?: string;
    assignedToId?: string | null;
  },
) {
  return api<SupportTicket>(`/support/tickets/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function commentSupportTicket(id: string, body: string) {
  return api<SupportTicket>(`/support/tickets/${id}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
}

export function setSupportTicketTyping(id: string, typing: boolean) {
  return api<{ success: boolean; typing: Array<{ party: string; name: string }> }>(
    `/support/tickets/${id}/typing`,
    {
      method: 'POST',
      body: JSON.stringify({ typing }),
    },
  );
}

export function signalSupportTicketCall(
  id: string,
  payload: import('./ticketCallTypes').TicketCallSignal,
) {
  return api<{ success: boolean; call: import('./ticketCallTypes').TicketCallState }>(
    `/support/tickets/${id}/call`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

/** Best-effort hangup on refresh/close (survives page teardown). */
export function hangupSupportTicketCallKeepalive(id: string) {
  try {
    const raw = localStorage.getItem('pms_tokens');
    const tokens = raw ? (JSON.parse(raw) as { accessToken?: string }) : null;
    const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (tokens?.accessToken) headers.Authorization = `Bearer ${tokens.accessToken}`;
    void fetch(`${API_BASE}/support/tickets/${id}/call`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'hangup' }),
      keepalive: true,
    });
  } catch {
    /* ignore */
  }
}

export function signalPeerCall(payload: import('./ticketCallTypes').TicketCallSignal) {
  return api<{ success: boolean; call: import('./ticketCallTypes').TicketCallState }>(
    '/support/peer-calls',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function getPeerCall(callId: string) {
  return api<{ call: import('./ticketCallTypes').TicketCallState }>(
    `/support/peer-calls/${callId}`,
  );
}

export function hangupPeerCallKeepalive(callId: string) {
  try {
    const raw = localStorage.getItem('pms_tokens');
    const tokens = raw ? (JSON.parse(raw) as { accessToken?: string }) : null;
    const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (tokens?.accessToken) headers.Authorization = `Bearer ${tokens.accessToken}`;
    void fetch(`${API_BASE}/support/peer-calls`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'hangup', callId }),
      keepalive: true,
    });
  } catch {
    /* ignore */
  }
}

export function fetchSupportAssignees() {
  return api<SupportAssignee[]>('/support/tickets/assignees');
}

export function startSupportTicketTimer(id: string) {
  return api<SupportTicket>(`/support/tickets/${id}/timer/start`, {
    method: 'POST',
    body: '{}',
  });
}

export function stopSupportTicketTimer(id: string) {
  return api<SupportTicket>(`/support/tickets/${id}/timer/stop`, {
    method: 'POST',
    body: '{}',
  });
}
