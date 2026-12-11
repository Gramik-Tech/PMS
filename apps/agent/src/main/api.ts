import { store } from './store';

async function parseError(res: Response) {
  let message = `API error (${res.status})`;
  try {
    const body = await res.json();
    message = body.message || message;
  } catch {
    /* ignore */
  }
  throw new Error(Array.isArray(message) ? message.join(', ') : message);
}

export async function agentFetch<T>(
  path: string,
  options: RequestInit = {},
  useDeviceToken = true,
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (useDeviceToken && store.get('deviceToken')) {
    headers.set('Authorization', `Bearer ${store.get('deviceToken')}`);
  }

  try {
    const res = await fetch(`${store.get('apiBaseUrl')}${path}`, { ...options, headers });
    if (!res.ok) await parseError(res);
    return res.json() as Promise<T>;
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        `Cannot reach Gramik PMS API at ${store.get('apiBaseUrl')}. Start the API server and try again.`,
      );
    }
    throw error;
  }
}

/** Employee/user JWT calls (tasks, projects, activity). */
export async function userFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  const token = store.get('accessToken');
  if (!token) throw new Error('Not signed in');
  headers.set('Authorization', `Bearer ${token}`);

  try {
    const res = await fetch(`${store.get('apiBaseUrl')}${path}`, { ...options, headers });
    if (!res.ok) await parseError(res);
    return res.json() as Promise<T>;
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        `Cannot reach Gramik PMS API at ${store.get('apiBaseUrl')}. Start the API server and try again.`,
      );
    }
    throw error;
  }
}
