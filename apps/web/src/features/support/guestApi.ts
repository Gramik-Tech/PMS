const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

export type GuestOtpPurpose = 'CREATE_TICKET' | 'OPEN_TICKETS';
export type GuestTicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type GuestTicketStatus =
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'WAITING_ON_GUEST'
  | 'RESOLVED'
  | 'CLOSED';

export type GuestTicket = {
  id: string;
  ticketNumber: string;
  email: string;
  requesterName: string | null;
  title: string;
  description: string;
  status: GuestTicketStatus;
  priority: GuestTicketPriority;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  commentCount?: number;
  comments?: Array<{
    id: string;
    body: string;
    authorEmail: string | null;
    isStaff: boolean;
    createdAt: string;
  }>;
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

export function createGuestTicket(
  guestToken: string,
  payload: {
    title: string;
    description: string;
    requesterName?: string;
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
