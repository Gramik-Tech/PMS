const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

export type GuestOtpPurpose = 'CREATE_TICKET' | 'OPEN_TICKETS';
export type GuestTicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type GuestTicketStatus =
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'WAITING_ON_GUEST'
  | 'RESOLVED'
  | 'CLOSED';

export type TicketTypingPeer = {
  party: 'guest' | 'staff';
  name: string;
};

export type GuestTicket = {
  id: string;
  ticketNumber: string;
  email: string;
  requesterName: string | null;
  title: string;
  description: string;
  category: string | null;
  status: GuestTicketStatus;
  priority: GuestTicketPriority;
  assignedToId?: string | null;
  assignedTo?: { id: string; fullName: string; email: string } | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  commentCount?: number;
  /** Peer messages not yet opened (WhatsApp-style). */
  unreadCount?: number;
  typing?: TicketTypingPeer[];
  call?: import('./ticketCallTypes').TicketCallState;
  comments?: Array<{
    id: string;
    body: string;
    authorEmail: string | null;
    authorName?: string;
    isStaff: boolean;
    createdAt: string;
  }>;
};

export type GuestTicketStats = {
  total: number;
  open: number;
  inProgress: number;
  waitingOnGuest: number;
  resolved: number;
  closed: number;
};

export type TechTeamMember = {
  id: string;
  fullName: string;
  designation: string | null;
  department: string | null;
  availability:
    | 'WORKING_TASK'
    | 'WORKING_TICKET'
    | 'ASSIGNED'
    | 'FREE'
    | 'COMPLETED'
    | 'ON_LEAVE';
  availabilityLabel: string;
  currentProject: string | null;
  currentWorkTitle: string | null;
  currentWorkKind: 'TASK' | 'TICKET' | null;
  isTimerActive: boolean;
  timerStartedAt: string | null;
};

export type TechTeamStatusResponse = {
  generatedAt: string;
  date: string;
  timezone: string;
  members: TechTeamMember[];
};

async function guestFetch<T>(
  path: string,
  options: RequestInit = {},
  guestToken?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (guestToken) headers.set('X-Guest-Token', guestToken);

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      message = Array.isArray(body.message) ? body.message.join(', ') : body.message || message;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export function requestGuestOtp(email: string, purpose: GuestOtpPurpose) {
  return guestFetch<{
    success: boolean;
    email: string;
    purpose: GuestOtpPurpose;
    expiresInSeconds: number;
    delivered: boolean;
    devOtp?: string;
  }>('/guest/otp/request', {
    method: 'POST',
    body: JSON.stringify({ email, purpose }),
  });
}

export function verifyGuestOtp(email: string, purpose: GuestOtpPurpose, otp: string) {
  return guestFetch<{
    success: boolean;
    email: string;
    purpose: GuestOtpPurpose;
    guestToken: string;
  }>('/guest/otp/verify', {
    method: 'POST',
    body: JSON.stringify({ email, purpose, otp }),
  });
}

export function getGuestProfile(guestToken: string) {
  return guestFetch<{ email: string; suggestedName: string | null }>(
    '/guest/profile',
    { method: 'GET' },
    guestToken,
  );
}

export function createGuestTicket(
  guestToken: string,
  payload: {
    title: string;
    description: string;
    requesterName?: string;
    category?: string;
    priority?: GuestTicketPriority;
  },
) {
  return guestFetch<GuestTicket>(
    '/guest/tickets',
    { method: 'POST', body: JSON.stringify(payload) },
    guestToken,
  );
}

export function listGuestTickets(guestToken: string) {
  return guestFetch<GuestTicket[]>('/guest/tickets', { method: 'GET' }, guestToken);
}

export function guestTicketStats(guestToken: string) {
  return guestFetch<GuestTicketStats>('/guest/tickets/stats', { method: 'GET' }, guestToken);
}

export function getGuestTicket(guestToken: string, id: string) {
  return guestFetch<GuestTicket>(`/guest/tickets/${id}`, { method: 'GET' }, guestToken);
}

export function addGuestTicketComment(guestToken: string, id: string, body: string) {
  return guestFetch<GuestTicket>(
    `/guest/tickets/${id}/comments`,
    { method: 'POST', body: JSON.stringify({ body }) },
    guestToken,
  );
}

export function setGuestTicketTyping(guestToken: string, id: string, typing: boolean) {
  return guestFetch<{ success: boolean; typing: TicketTypingPeer[] }>(
    `/guest/tickets/${id}/typing`,
    { method: 'POST', body: JSON.stringify({ typing }) },
    guestToken,
  );
}

export function signalGuestTicketCall(
  guestToken: string,
  id: string,
  payload: import('./ticketCallTypes').TicketCallSignal,
) {
  return guestFetch<{ success: boolean; call: import('./ticketCallTypes').TicketCallState }>(
    `/guest/tickets/${id}/call`,
    { method: 'POST', body: JSON.stringify(payload) },
    guestToken,
  );
}

/** Best-effort hangup on refresh/close (survives page teardown). */
export function hangupGuestTicketCallKeepalive(guestToken: string, id: string) {
  try {
    void fetch(`${API_BASE}/guest/tickets/${id}/call`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': guestToken,
      },
      body: JSON.stringify({ action: 'hangup' }),
      keepalive: true,
    });
  } catch {
    /* ignore */
  }
}

export function fetchGuestIncomingCalls(guestToken: string) {
  return guestFetch<{ calls: import('./ticketCallTypes').TicketCallState[] }>(
    '/guest/calls/incoming',
    { method: 'GET' },
    guestToken,
  );
}

export function fetchTechTeamStatus() {
  return guestFetch<TechTeamStatusResponse>('/guest/tech-team-status', { method: 'GET' });
}

export const TICKET_CATEGORIES = [
  'Application',
  'Integration',
  'Infrastructure',
  'Access',
  'Bug / Issue',
  'Feature Request',
  'General Support',
  'Inventory Ticket',
  'Other',
] as const;
