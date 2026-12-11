import { desktopCapturer, screen, systemPreferences, shell, nativeImage } from 'electron';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export type CapturePermissionStatus = {
  granted: boolean;
  status: 'granted' | 'denied' | 'not-determined' | 'restricted' | 'unknown' | 'failed';
  platform: NodeJS.Platform;
  message: string;
};

async function probeWindowsOrLinuxCapture(): Promise<boolean> {
  try {
    const display = screen.getPrimaryDisplay();
    const { width, height } = display.size;
    const scale = display.scaleFactor || 1;
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: {
        width: Math.min(1280, Math.round(width * scale)),
        height: Math.min(720, Math.round(height * scale)),
      },
    });
    const primary = sources[0];
    if (!primary) return false;
    const png = primary.thumbnail.toPNG();
    if (!png?.byteLength || png.byteLength < 8_000) return false;
    const image = nativeImage.createFromBuffer(png);
    if (image.isEmpty()) return false;
    const size = image.getSize();
    return size.width >= 320 && size.height >= 200;
  } catch {
    return false;
  }
}

export async function getCapturePermissionStatus(): Promise<CapturePermissionStatus> {
  const platform = process.platform;

  if (platform === 'darwin') {
    let status: CapturePermissionStatus['status'] = 'unknown';
    try {
      status = systemPreferences.getMediaAccessStatus('screen') as CapturePermissionStatus['status'];
    } catch {
      status = 'unknown';
    }
    const granted = status === 'granted';
    return {
      granted,
      status,
      platform,
      message: granted
        ? 'Screen Recording is enabled for Gramik PMS.'
        : 'Enable Screen Recording for Gramik PMS in System Settings → Privacy & Security → Screen Recording, then click Check again.',
    };
  }

  if (platform === 'win32') {
    const ok = await probeWindowsOrLinuxCapture();
    return {
      granted: ok,
      status: ok ? 'granted' : 'denied',
      platform,
      message: ok
        ? 'Screen capture is available.'
        : 'Windows blocked screen capture for Gramik PMS. Allow screen capture for this app in Windows privacy / graphics settings, then click Check again.',
    };
  }

  const ok = await probeWindowsOrLinuxCapture();
  return {
    granted: ok,
    status: ok ? 'granted' : 'failed',
    platform,
    message: ok
      ? 'Screen capture is available.'
      : 'Screen capture is not available. Grant capture permission and click Check again.',
  };
}

export async function openCapturePermissionSettings() {
  if (process.platform === 'darwin') {
    try {
      await execFileAsync('open', [
        'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
      ]);
      return;
    } catch {
      /* fall through */
    }
    try {
      await execFileAsync('open', ['/System/Applications/System Settings.app']);
      return;
    } catch {
      void shell.openExternal(
        'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
      );
    }
    return;
  }

  if (process.platform === 'win32') {
    try {
      await execFileAsync('cmd', ['/c', 'start', 'ms-settings:privacy-graphicscapture']);
    } catch {
      try {
        await execFileAsync('cmd', ['/c', 'start', 'ms-settings:privacy']);
      } catch {
        /* ignore */
      }
    }
  }
}
