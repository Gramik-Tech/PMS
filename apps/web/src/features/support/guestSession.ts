const KEY = 'pms_guest_session';

export type GuestSession = {
  email: string;
  guestToken: string;
  purpose: 'CREATE_TICKET' | 'OPEN_TICKETS';
  savedAt: number;
};

export function saveGuestSession(session: Omit<GuestSession, 'savedAt'>) {
  const payload: GuestSession = { ...session, savedAt: Date.now() };
  sessionStorage.setItem(KEY, JSON.stringify(payload));
  return payload;
}

export function loadGuestSession(): GuestSession | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GuestSession;
    if (!parsed?.guestToken || !parsed?.email) return null;
    // 30 minutes soft expiry (token itself may expire earlier)
    if (Date.now() - parsed.savedAt > 30 * 60_000) {
      clearGuestSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearGuestSession() {
  sessionStorage.removeItem(KEY);
}
