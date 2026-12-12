import { useCallback, useEffect, useState } from 'react';
import { api, API_BASE } from '../../lib/api';
import { useToast } from '../../lib/toast';
import { useAuth } from '../../lib/auth';
import { PageHeader, EmptyState, PageLoading } from '../../components/ui';

type AdminShot = {
  id: string;
  capturedAt: string;
  employee: { user: { fullName: string } };
  device: { deviceName: string };
  task?: { title: string } | null;
};

type EmpShot = {
  id: string;
  capturedAt: string;
  deviceName: string | null;
  taskTitle: string | null;
};

type ActivityResponse = {
  screenshots: EmpShot[];
};

function authHeader() {
  const raw = localStorage.getItem('pms_tokens');
  const accessToken = raw ? JSON.parse(raw).accessToken : '';
  return { Authorization: `Bearer ${accessToken}` };
}

async function captureDisplayFrame(): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 1 },
    audio: false,
  });
  try {
    const track = stream.getVideoTracks()[0];
    if (!track) throw new Error('No screen track');
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    await new Promise((r) => setTimeout(r, 200));
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(video, 0, 0, width, height);
    return { dataUrl: canvas.toDataURL('image/png'), width, height };
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

export function ScreenshotsPage() {
  const { push } = useToast();
  const { isEmployeeOnly, user } = useAuth();
  const [adminItems, setAdminItems] = useState<AdminShot[]>([]);
  const [empItems, setEmpItems] = useState<EmpShot[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [capturing, setCapturing] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadPreviews = useCallback(
    async (shots: { id: string }[], previewPath: (id: string) => string) => {
      const next: Record<string, string> = {};
      const objectUrls: string[] = [];
      await Promise.all(
        shots.map(async (shot) => {
          try {
            const res = await fetch(previewPath(shot.id), { headers: authHeader() });
            if (!res.ok) return;
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            objectUrls.push(url);
            next[shot.id] = url;
          } catch {
            /* ignore */
          }
        }),
      );
      setPreviews((prev) => {
        Object.values(prev).forEach((u) => URL.revokeObjectURL(u));
        return next;
      });
      return objectUrls;
    },
    [],
  );

  const load = useCallback(async () => {
    if (isEmployeeOnly) {
      const data = await api<ActivityResponse>('/activity/me');
      setEmpItems(data.screenshots);
      await loadPreviews(
        data.screenshots,
        (id) => `${API_BASE}/activity/me/screenshots/${id}/preview`,
      );
      return;
    }
    const shots = await api<AdminShot[]>('/monitoring/screenshots');
    setAdminItems(shots);
    await loadPreviews(
      shots,
      (id) => `${API_BASE}/monitoring/screenshots/${id}/preview`,
    );
  }, [isEmployeeOnly, loadPreviews]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    load()
      .catch((e) => {
        if (!cancelled) push(e instanceof Error ? e.message : 'Failed to load screenshots');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load, push]);

  async function download(id: string) {
    try {
      const data = await api<{ url: string }>(`/monitoring/screenshots/${id}/download`);
      window.open(data.url, '_blank');
      push('Opened signed download URL');
    } catch (e) {
      push(e instanceof Error ? e.message : 'Failed');
    }
  }

  async function captureNow() {
    setCapturing(true);
    try {
      const frame = await captureDisplayFrame();
      await api('/activity/me/screenshots', {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: frame.dataUrl,
          contentType: 'image/png',
          width: frame.width,
          height: frame.height,
        }),
      });
      push('Screenshot uploaded from web');
      await load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Capture failed';
      if (/Permission|NotAllowed|denied/i.test(msg)) {
        push('Screen share permission denied — allow window/screen and retry');
      } else {
        push(msg);
      }
    } finally {
      setCapturing(false);
    }
  }

  const empty = isEmployeeOnly ? empItems.length === 0 : adminItems.length === 0;

  return (
    <div className="page-stack">
      <PageHeader
        title={isEmployeeOnly ? 'My Screenshots' : 'Screenshots'}
        description={
          isEmployeeOnly
            ? 'Capture from the browser (share screen/window) — desktop agent not required.'
            : 'Admin view of employee captures from web or desktop agent.'
        }
        actions={
          isEmployeeOnly || user?.employee ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={capturing}
              onClick={() => void captureNow()}
            >
              {capturing ? 'Capturing…' : 'Capture screenshot (web)'}
            </button>
          ) : undefined
        }
      />

      {loading ? (
        <PageLoading label="Loading screenshots…" />
      ) : (
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
        {empty ? (
          <div className="md:col-span-2 xl:col-span-3">
            <EmptyState
              title="No screenshots yet"
              description={
                isEmployeeOnly
                  ? 'Click Capture screenshot (web), share your screen or window, then confirm.'
                  : 'Captures come from the desktop agent during scheduled work hours.'
              }
            />
          </div>
        ) : isEmployeeOnly ? (
          empItems.map((s) => (
            <div key={s.id} className="card overflow-hidden">
              <div className="aspect-video bg-[var(--bg)] border-b border-[var(--border)]">
                {previews[s.id] ? (
                  <img
                    src={previews[s.id]}
                    alt="Screenshot"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full grid place-items-center text-sm text-[var(--text-muted)]">
                    Loading preview…
                  </div>
                )}
              </div>
              <div className="p-4 space-y-1 text-sm">
                <div>{new Date(s.capturedAt).toLocaleString()}</div>
                <div className="text-[var(--text-muted)]">
                  {s.deviceName || 'Web'} · {s.taskTitle || 'No task'}
                </div>
              </div>
            </div>
          ))
        ) : (
          adminItems.map((s) => (
            <div key={s.id} className="card overflow-hidden">
              <div className="aspect-video bg-[var(--bg)] border-b border-[var(--border)]">
                {previews[s.id] ? (
                  <img
                    src={previews[s.id]}
                    alt={`Screenshot ${s.id}`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full grid place-items-center text-sm text-[var(--text-muted)]">
                    Loading preview…
                  </div>
                )}
              </div>
              <div className="p-4 space-y-2">
                <div className="font-semibold">{s.employee.user.fullName}</div>
                <div className="text-sm text-[var(--text-muted)]">{s.device.deviceName}</div>
                <div className="text-sm">{new Date(s.capturedAt).toLocaleString()}</div>
                <div className="text-sm">Task: {s.task?.title || '—'}</div>
                <button className="btn btn-primary" onClick={() => download(s.id)}>
                  Authorized download
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      )}
    </div>
  );
}
