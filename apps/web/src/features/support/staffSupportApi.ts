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
