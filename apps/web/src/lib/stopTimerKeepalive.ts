/** Best-effort timer stop on tab/browser close (survives page teardown). */

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

export function stopTimerKeepalive(kind: 'TASK' | 'TICKET', id: string) {
  try {
    const raw = localStorage.getItem('pms_tokens');
    const tokens = raw ? (JSON.parse(raw) as { accessToken?: string }) : null;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (tokens?.accessToken) headers.Authorization = `Bearer ${tokens.accessToken}`;
    const path =
      kind === 'TASK'
        ? `/it/tasks/${id}/timer/stop`
        : `/support/tickets/${id}/timer/stop`;
    void fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers,
      body: '{}',
      keepalive: true,
    });
  } catch {
    /* ignore */
  }
}
