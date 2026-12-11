import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('pmsAgent', {
  getState: () => ipcRenderer.invoke('agent:getState'),
  login: (payload: { email: string; password: string }) =>
    ipcRenderer.invoke('agent:login', payload),
  acceptPolicy: () => ipcRenderer.invoke('agent:acceptPolicy'),
  pause: (reason?: string) => ipcRenderer.invoke('agent:pause', reason),
  resume: () => ipcRenderer.invoke('agent:resume'),
  captureNow: () => ipcRenderer.invoke('agent:captureNow'),
  openScreenPermission: () => ipcRenderer.invoke('agent:openScreenPermission'),
  getCapturePermission: () => ipcRenderer.invoke('agent:getCapturePermission'),
  logout: () => ipcRenderer.invoke('agent:logout'),
  listTasks: () => ipcRenderer.invoke('emp:listTasks'),
  listProjects: () => ipcRenderer.invoke('emp:listProjects'),
  createTask: (payload: {
    title: string;
    description?: string;
    projectId?: string;
    priority?: string;
  }) => ipcRenderer.invoke('emp:createTask', payload),
  startTimer: (taskId: string) => ipcRenderer.invoke('emp:startTimer', taskId),
  stopTimer: (taskId: string) => ipcRenderer.invoke('emp:stopTimer', taskId),
  activity: (date?: string) => ipcRenderer.invoke('emp:activity', date),
  onStatus: (cb: (payload: unknown) => void) => {
    ipcRenderer.on('monitor:status', (_e, payload) => cb(payload));
  },
});
