import type { GuestTicketPriority, GuestTicketStatus } from './guestApi';

export const statusLabel: Record<GuestTicketStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  WAITING_ON_GUEST: 'Waiting',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};

export const priorityLabel: Record<GuestTicketPriority, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
};

export function statusClass(status: string) {
  switch (status) {
    case 'OPEN':
      return 'tk-badge tk-badge-open';
    case 'IN_PROGRESS':
      return 'tk-badge tk-badge-progress';
    case 'WAITING_ON_GUEST':
      return 'tk-badge tk-badge-wait';
    case 'RESOLVED':
      return 'tk-badge tk-badge-resolved';
    case 'CLOSED':
      return 'tk-badge tk-badge-closed';
    default:
      return 'tk-badge';
  }
}

export function priorityClass(priority: string) {
  switch (priority) {
    case 'LOW':
      return 'tk-badge tk-badge-prio-low';
    case 'MEDIUM':
      return 'tk-badge tk-badge-prio-med';
    case 'HIGH':
      return 'tk-badge tk-badge-prio-high';
    case 'CRITICAL':
      return 'tk-badge tk-badge-prio-crit';
    default:
      return 'tk-badge';
  }
}

export function formatTicketDate(value: string) {
  const d = new Date(value);
  return d.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
