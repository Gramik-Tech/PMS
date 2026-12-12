const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

type Tokens = { accessToken: string; refreshToken: string };

export const PMS_AUTH_CLEARED = 'pms:auth-cleared';

function getTokens(): Tokens | null {
  const raw = localStorage.getItem('pms_tokens');
  return raw ? (JSON.parse(raw) as Tokens) : null;
}

export function setTokens(tokens: Tokens | null) {
  if (!tokens) localStorage.removeItem('pms_tokens');
  else localStorage.setItem('pms_tokens', JSON.stringify(tokens));
}

function notifyAuthCleared() {
  window.dispatchEvent(new Event(PMS_AUTH_CLEARED));
}

/** Only one refresh at a time — parallel 401s share this promise (avoids revoke races). */
let refreshInFlight: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const tokens = getTokens();
    if (!tokens?.refreshToken) return null;

    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: tokens.refreshToken }),
    });

    if (!res.ok) {
      setTokens(null);
      notifyAuthCleared();
      return null;
    }

    const data = (await res.json()) as Tokens;
    if (!data?.accessToken || !data?.refreshToken) {
      setTokens(null);
      notifyAuthCleared();
      return null;
    }
    setTokens(data);
    return data.accessToken;
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
  retry = true,
): Promise<T> {
  const tokens = getTokens();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (tokens?.accessToken) headers.set('Authorization', `Bearer ${tokens.accessToken}`);

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 401 && retry) {
    // Login / public auth routes should not trigger refresh+clear.
    if (path.startsWith('/auth/login') || path.startsWith('/auth/refresh')) {
      /* fall through */
    } else {
      const next = await refreshAccessToken();
      if (next) return api<T>(path, options, false);
    }
  }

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
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) return res.json() as Promise<T>;
  return res.text() as Promise<T>;
}

export { API_BASE };
