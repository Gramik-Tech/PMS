import {
  powerMonitor,
  desktopCapturer,
  systemPreferences,
  shell,
  nativeImage,
  screen,
} from 'electron';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { mkdtemp, readFile, unlink, rmdir } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import screenshot from 'screenshot-desktop';
import { agentFetch, userFetch } from './api';
import { store } from './store';
import { enqueue, flushQueue } from './offline-queue';
import { isWithinWorkHours } from './schedule';
import { AgentConfig } from '../shared/types';

const execFileAsync = promisify(execFile);
const MIN_SCREENSHOT_BYTES = 40_000; // real desktop PNGs are typically >> this
const PERMISSION_HINT =
  'Blank/empty screen capture. On macOS: System Settings → Privacy & Security → Screen Recording → enable Gramik PMS, then fully quit and reopen the app.';

export class MonitorService {
  private heartbeatTimer?: NodeJS.Timeout;
  private screenshotTimer?: NodeJS.Timeout;
  private config: AgentConfig | null = null;
  private presence: 'ACTIVE' | 'IDLE' | 'LOCKED' | 'PAUSED' = 'ACTIVE';
  private lastHeartbeatAt = Date.now();
  private lastPresence: 'ACTIVE' | 'IDLE' | 'LOCKED' | 'PAUSED' = 'ACTIVE';

  async bootstrap() {
    this.config = await agentFetch<AgentConfig>('/agent/config');
    powerMonitor.on('lock-screen', () => {
      this.presence = 'LOCKED';
      void this.stopActiveTimerIfIdle('LOCKED');
    });
    powerMonitor.on('unlock-screen', () => {
      this.presence = 'ACTIVE';
    });
    powerMonitor.on('user-did-become-active', () => {
      if (this.presence !== 'PAUSED' && this.presence !== 'LOCKED') {
        this.presence = 'ACTIVE';
      }
    });

    await agentFetch('/agent/sessions/start', {
      method: 'POST',
      body: JSON.stringify({ startedAt: new Date().toISOString() }),
    }).catch(() => undefined);

    this.schedule();
    await flushQueue();
    return this.config;
  }

  /** OS-level idle seconds since last keyboard/mouse input (not power-off). */
  private systemIdleSeconds() {
    try {
      return powerMonitor.getSystemIdleTime();
    } catch {
      return 0;
    }
  }

  private refreshPresence(idleThresholdSec: number) {
    if (this.presence === 'PAUSED') return;
    // Screen lock is definitive offline-from-work signal for capture rules.
    // Otherwise ACTIVE vs IDLE is based on real input idle time.
    const idleSec = this.systemIdleSeconds();
    if (this.presence === 'LOCKED') return;
    this.presence = idleSec >= idleThresholdSec ? 'IDLE' : 'ACTIVE';
  }

  getConfig() {
    return this.config;
  }

  async acceptPolicy() {
    if (!this.config) return;
    await agentFetch('/agent/policy/accept', {
      method: 'POST',
      body: JSON.stringify({
        policyId: this.config.policy.id,
        policyVersion: this.config.policy.version,
      }),
    });
    store.set('policyAcceptedVersion', this.config.policy.version);
    this.config.policy.accepted = true;
  }

  async pause(reason?: string) {
    this.presence = 'PAUSED';
    await agentFetch('/agent/pause', {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  async resume() {
    await agentFetch('/agent/resume', { method: 'POST', body: '{}' });
    this.presence = 'ACTIVE';
  }

  stop() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.screenshotTimer) clearInterval(this.screenshotTimer);
  }

  private schedule() {
    const cfg = this.config?.policy.config;
    const heartbeatSec = cfg?.heartbeatIntervalSeconds || 60;
    const heartbeatMs = heartbeatSec * 1000;
    const screenshotMs = (cfg?.screenshotIntervalMinutes || 15) * 60 * 1000;
    const idleThresholdSec = (cfg?.idleDetectionMinutes || 10) * 60;

    this.heartbeatTimer = setInterval(() => {
      void this.tickHeartbeat(idleThresholdSec, heartbeatSec);
    }, heartbeatMs);

    this.screenshotTimer = setInterval(() => {
      void this.captureScreenshot();
    }, screenshotMs);

    void this.tickHeartbeat(idleThresholdSec, heartbeatSec);
  }

  /** Stop running task/ticket timer when OS goes idle / locked for the policy window. */
  private async stopActiveTimerIfIdle(_reason: 'IDLE' | 'LOCKED') {
    if (!store.get('accessToken')) return;
    try {
      const active = await userFetch<{
        active: boolean;
        kind: 'TASK' | 'TICKET' | null;
        item: { id: string } | null;
      }>('/it/tasks/active-timer');
      if (!active?.active || !active.item || !active.kind) return;
      const path =
        active.kind === 'TASK'
          ? `/it/tasks/${active.item.id}/timer/stop`
          : `/support/tickets/${active.item.id}/timer/stop`;
      await userFetch(path, { method: 'POST', body: '{}' });
    } catch {
      /* ignore — user may not be signed in on agent */
    }
  }

  private async tickHeartbeat(idleThresholdSec: number, heartbeatSec: number) {
    this.refreshPresence(idleThresholdSec);
    if (
      (this.presence === 'IDLE' || this.presence === 'LOCKED') &&
      this.lastPresence !== this.presence
    ) {
      void this.stopActiveTimerIfIdle(this.presence);
    }
    this.lastPresence = this.presence;

    const elapsedSec = Math.max(
      1,
      Math.min(heartbeatSec, Math.round((Date.now() - this.lastHeartbeatAt) / 1000)),
    );
    this.lastHeartbeatAt = Date.now();

    const activeSec =
      this.presence === 'ACTIVE' ? elapsedSec : 0;
    const idleSec =
      this.presence === 'IDLE' ? elapsedSec : 0;

    const payload = {
      presence: this.presence,
      agentVersion: '1.0.0',
      meta: {
        platform: process.platform,
        systemIdleSec: this.systemIdleSeconds(),
        note: 'IDLE means no keyboard/mouse input, not system powered off',
      },
    };

    try {
      await agentFetch('/agent/heartbeat', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await agentFetch('/agent/activity/batch', {
        method: 'POST',
        body: JSON.stringify({
          samples: [
            {
              sampledAt: new Date().toISOString(),
              presence: this.presence,
              activeSec,
              idleSec,
            },
          ],
        }),
      });
      await flushQueue();
    } catch {
      enqueue('heartbeat', payload);
      enqueue('activity', {
        sampledAt: new Date().toISOString(),
        presence: this.presence,
        activeSec,
        idleSec,
      });
    }
  }

  async captureNow(force = false) {
    return this.captureScreenshot(force);
  }

  openScreenPermissionSettings() {
    if (process.platform !== 'darwin') return;
    // Prefer opening System Settings app; deep links are flaky across macOS versions.
    void execFileAsync('open', ['/System/Applications/System Settings.app']).catch(() => {
      void shell.openExternal(
        'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
      );
    });
  }

  /** Reject tiny / solid-color captures (permission denied often yields black/pink blanks). */
  private assertRealDesktopPng(png: Buffer): { width: number; height: number } {
    if (!png?.byteLength || png.byteLength < MIN_SCREENSHOT_BYTES) {
      throw new Error(PERMISSION_HINT);
    }
    const image = nativeImage.createFromBuffer(png);
    if (image.isEmpty()) throw new Error(PERMISSION_HINT);
    const { width, height } = image.getSize();
    if (width < 640 || height < 400) throw new Error(PERMISSION_HINT);

    const bitmap = image.getBitmap();
    if (!bitmap?.byteLength) throw new Error(PERMISSION_HINT);

    // Sample BGRA pixels; require visible color variance (not a flat fill).
    const pixelCount = Math.floor(bitmap.byteLength / 4);
    const step = Math.max(1, Math.floor(pixelCount / 800));
    let minL = 255;
    let maxL = 0;
    let samples = 0;
    for (let i = 0; i < bitmap.byteLength - 3; i += step * 4) {
      const b = bitmap[i];
      const g = bitmap[i + 1];
      const r = bitmap[i + 2];
      const l = (r + g + b) / 3;
      if (l < minL) minL = l;
      if (l > maxL) maxL = l;
      samples += 1;
    }
    const range = maxL - minL;
    if (samples < 50 || range < 18) {
      throw new Error(PERMISSION_HINT);
    }
    return { width, height };
  }

  private async grabViaScreencaptureCli(): Promise<Buffer | null> {
    if (process.platform !== 'darwin') return null;
    const dir = await mkdtemp(path.join(tmpdir(), 'pms-shot-'));
    const file = path.join(dir, 'screen.png');
    try {
      await execFileAsync('screencapture', ['-x', '-t', 'png', file], { timeout: 15_000 });
      const png = await readFile(file);
      return png;
    } catch {
      return null;
    } finally {
      await unlink(file).catch(() => undefined);
      await rmdir(dir).catch(() => undefined);
    }
  }

  private async grabScreenPng(): Promise<{ png: Buffer; width?: number; height?: number }> {
    const attempts: Buffer[] = [];

    // 1) Native full-display capture
    try {
      const img = await screenshot({ format: 'png' });
      if (Buffer.isBuffer(img)) attempts.push(img);
    } catch {
      /* fall through */
    }

    // 2) macOS screencapture CLI
    const cli = await this.grabViaScreencaptureCli();
    if (cli) attempts.push(cli);

    // 3) Electron desktopCapturer (needs Screen Recording)
    try {
      const display = screen.getPrimaryDisplay();
      const { width, height } = display.size;
      const scale = display.scaleFactor || 1;
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: {
          width: Math.round(width * scale),
          height: Math.round(height * scale),
        },
      });
      const primary = sources[0];
      if (primary) {
        const png = primary.thumbnail.toPNG();
        if (png?.byteLength) attempts.push(Buffer.from(png));
      }
    } catch {
      /* fall through */
    }

    let lastError: Error | null = null;
    for (const png of attempts) {
      try {
        const size = this.assertRealDesktopPng(png);
        return { png, width: size.width, height: size.height };
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(PERMISSION_HINT);
      }
    }

    throw lastError || new Error(PERMISSION_HINT);
  }

  private async captureScreenshot(force = false) {
    const cfg = this.config?.policy.config;
    if (!cfg) return { ok: false, reason: 'no-config' };
    if (!force) {
      if (cfg.neverCaptureWhenLocked && this.presence === 'LOCKED') {
        return { ok: false, reason: 'locked' };
      }
      if (this.presence === 'PAUSED') return { ok: false, reason: 'paused' };
      if (
        cfg.captureOnlyDuringWorkHours &&
        !isWithinWorkHours(this.config?.workSchedule || null)
      ) {
        return { ok: false, reason: 'outside-work-hours' };
      }
    } else if (this.presence === 'LOCKED' && cfg.neverCaptureWhenLocked) {
      return { ok: false, reason: 'locked' };
    }

    if (process.platform === 'darwin') {
      try {
        const status = systemPreferences.getMediaAccessStatus('screen');
        if (status === 'denied') {
          this.openScreenPermissionSettings();
          return {
            ok: false,
            reason:
              'Screen Recording permission denied. Enable PMS Agent in macOS Privacy settings, then restart.',
          };
        }
      } catch {
        /* older electron may not support screen media status */
      }
    }

    try {
      const { png, width, height } = await this.grabScreenPng();
      const capturedAt = new Date().toISOString();
      const presign = await agentFetch<{
        url: string;
        key: string;
        mode?: 's3' | 'direct';
        uploadToken?: string;
      }>('/agent/screenshots/presign', {
        method: 'POST',
        body: JSON.stringify({ contentType: 'image/png', capturedAt }),
      });

      if (presign.mode === 'direct' && presign.uploadToken) {
        await agentFetch('/agent/screenshots/direct-upload', {
          method: 'POST',
          body: JSON.stringify({
            uploadToken: presign.uploadToken,
            imageBase64: png.toString('base64'),
            contentType: 'image/png',
          }),
        });
      } else {
        const put = await fetch(presign.url, {
          method: 'PUT',
          headers: { 'Content-Type': 'image/png' },
          body: new Uint8Array(png),
        });
        if (!put.ok) throw new Error('Upload failed');
      }

      const shot = await agentFetch<{ id: string }>('/agent/screenshots/complete', {
        method: 'POST',
        body: JSON.stringify({
          storageKey: presign.key,
          capturedAt,
          contentType: 'image/png',
          sizeBytes: png.byteLength,
          width,
          height,
        }),
      });
      return { ok: true, screenshotId: shot.id, key: presign.key, sizeBytes: png.byteLength };
    } catch (error) {
      return {
        ok: false,
        reason: error instanceof Error ? error.message : 'capture-failed',
      };
    }
  }
}
