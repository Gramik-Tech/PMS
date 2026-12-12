const KEY = 'pms_guest_session';
/** Keep guest logged in for 14 days (matches JWT_GUEST_EXPIRES_IN default). */
const MAX_AGE_MS = 14 * 24 * 60 * 60_000;

export type GuestSession = {
  email: string;
  guestToken: string;
  purpose: 'CREATE_TICKET' | 'OPEN_TICKETS';
  savedAt: number;
};

function readRaw(): string | null {
  try {
    const fromLocal = localStorage.getItem(KEY);
    if (fromLocal) return fromLocal;
    // Migrate older sessionStorage sessions once.
    const fromSession = sessionStorage.getItem(KEY);
    if (fromSession) {
      localStorage.setItem(KEY, fromSession);
      sessionStorage.removeItem(KEY);
      return fromSession;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function saveGuestSession(session: Omit<GuestSession, 'savedAt'>) {
  const payload: GuestSession = { ...session, savedAt: Date.now() };
  try {
    localStorage.setItem(KEY, JSON.stringify(payload));
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore quota */
  }
  return payload;
}

/** Refresh soft clock so active guests stay signed in. */
export function touchGuestSession() {
  const current = loadGuestSession();
  if (!current) return null;
  return saveGuestSession({
    email: current.email,
    guestToken: current.guestToken,
    purpose: current.purpose,
  });
}

export function loadGuestSession(): GuestSession | null {
  try {
    const raw = readRaw();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GuestSession;
    if (!parsed?.guestToken || !parsed?.email) return null;
    if (Date.now() - (parsed.savedAt || 0) > MAX_AGE_MS) {
      clearGuestSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearGuestSession() {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
