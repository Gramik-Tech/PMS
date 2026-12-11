import {
  app,
  BrowserWindow,
  ipcMain,
  Tray,
  Menu,
  nativeImage,
} from 'electron';
import path from 'path';
import { hostname } from 'os';
import { randomUUID } from 'crypto';
import { store } from './store';
import { agentFetch, userFetch } from './api';
import { MonitorService } from './monitor';
import {
  getCapturePermissionStatus,
  openCapturePermissionSettings,
} from './permissions';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
const monitor = new MonitorService();

function ensureFingerprint() {
  if (!store.get('fingerprint')) {
    store.set('fingerprint', `${hostname()}-${randomUUID()}`);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 920,
    height: 720,
    minWidth: 760,
    minHeight: 560,
    title: 'Gramik PMS',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '../../src/renderer/index.html'));
}

function createTray() {
  const image = nativeImage.createEmpty();
  tray = new Tray(image);
  tray.setToolTip('Gramik PMS — monitoring active');
  tray.setTitle('GPMS');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Gramik PMS', click: () => mainWindow?.show() },
      {
        label: 'Pause monitoring',
        click: () => void monitor.pause('tray-pause'),
      },
      {
        label: 'Resume monitoring',
        click: () => void monitor.resume(),
      },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]),
  );
}

async function startMonitoringIfReady() {
  if (!store.get('deviceToken')) return null;
  const config = await monitor.bootstrap();
  mainWindow?.webContents.send('monitor:status', {
    running: true,
    config,
    userFullName: store.get('userFullName'),
  });
  return config;
}

app.whenReady().then(async () => {
  if (process.platform === 'darwin') {
    app.setName('Gramik PMS');
  }
  ensureFingerprint();
  createWindow();
  createTray();

  ipcMain.handle('agent:getState', async () => {
    const capturePermission = await getCapturePermissionStatus();
    return {
      enrolled: Boolean(store.get('deviceToken') && store.get('accessToken')),
      userFullName: store.get('userFullName'),
      deviceId: store.get('deviceId'),
      config: monitor.getConfig(),
      capturePermission,
    };
  });

  ipcMain.handle('agent:getCapturePermission', async () => getCapturePermissionStatus());

  ipcMain.handle(
    'agent:login',
    async (_evt, payload: { email: string; password: string }) => {
      const result = await agentFetch<{
        deviceToken: string;
        accessToken: string;
        deviceId: string;
        employeeId: string;
        user: { fullName: string };
      }>(
        '/agent/enroll',
        {
          method: 'POST',
          body: JSON.stringify({
            email: payload.email,
            password: payload.password,
            deviceName: hostname(),
            deviceFingerprint: store.get('fingerprint'),
            osName: process.platform === 'darwin' ? 'macOS' : 'Windows',
            osVersion: process.getSystemVersion?.() || process.version,
            agentVersion: '1.0.0',
          }),
        },
        false,
      );

      store.set('deviceToken', result.deviceToken);
      store.set('accessToken', result.accessToken);
      store.set('deviceId', result.deviceId);
      store.set('employeeId', result.employeeId);
      store.set('userFullName', result.user.fullName);
      const config = await startMonitoringIfReady();
      return { ok: true, config, userFullName: result.user.fullName };
    },
  );

  ipcMain.handle('agent:acceptPolicy', async () => {
    await monitor.acceptPolicy();
    return { ok: true };
  });

  ipcMain.handle('agent:pause', async (_e, reason?: string) => {
    await monitor.pause(reason);
    return { ok: true };
  });

  ipcMain.handle('agent:resume', async () => {
    await monitor.resume();
    return { ok: true };
  });

  ipcMain.handle('agent:captureNow', async () => {
    return monitor.captureNow(true);
  });

  ipcMain.handle('agent:openScreenPermission', async () => {
    await openCapturePermissionSettings();
    return { ok: true };
  });

  ipcMain.handle('agent:logout', async () => {
    monitor.stop();
    store.delete('deviceToken');
    store.delete('accessToken');
    store.delete('deviceId');
    store.delete('employeeId');
    store.delete('userFullName');
    return { ok: true };
  });

  ipcMain.handle('emp:listTasks', async () => userFetch('/it/tasks'));
  ipcMain.handle('emp:listProjects', async () => userFetch('/projects'));
  ipcMain.handle(
    'emp:createTask',
    async (
      _e,
      payload: { title: string; description?: string; projectId?: string; priority?: string },
    ) =>
      userFetch('/it/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: payload.title,
          description: payload.description || '',
          priority: payload.priority || 'MEDIUM',
          projectId: payload.projectId || undefined,
        }),
      }),
  );
  ipcMain.handle('emp:startTimer', async (_e, taskId: string) =>
    userFetch(`/it/tasks/${taskId}/timer/start`, { method: 'POST', body: '{}' }),
  );
  ipcMain.handle('emp:stopTimer', async (_e, taskId: string) =>
    userFetch(`/it/tasks/${taskId}/timer/stop`, { method: 'POST', body: '{}' }),
  );
  ipcMain.handle('emp:activity', async (_e, date?: string) => {
    const q = date ? `?date=${encodeURIComponent(date)}` : '';
    return userFetch(`/activity/me${q}`);
  });

  try {
    await startMonitoringIfReady();
  } catch {
    /* wait for login / policy */
  }
});

app.on('window-all-closed', () => {
  // Keep running in tray.
});

app.on('before-quit', () => {
  monitor.stop();
});
