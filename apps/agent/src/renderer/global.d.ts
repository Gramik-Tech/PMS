export {};

declare global {
  interface Window {
    pmsAgent: {
      getState: () => Promise<any>;
      login: (payload: { email: string; password: string }) => Promise<any>;
      acceptPolicy: () => Promise<any>;
      pause: (reason?: string) => Promise<any>;
      resume: () => Promise<any>;
      captureNow: () => Promise<any>;
      openScreenPermission: () => Promise<any>;
      getCapturePermission: () => Promise<{
        granted: boolean;
        status: string;
        platform: string;
        message: string;
      }>;
      logout: () => Promise<any>;
      listTasks: () => Promise<any>;
      listProjects: () => Promise<any>;
      createTask: (payload: {
        title: string;
        description?: string;
        projectId?: string;
        priority?: string;
      }) => Promise<any>;
      startTimer: (taskId: string) => Promise<any>;
      stopTimer: (taskId: string) => Promise<any>;
      activity: (date?: string) => Promise<any>;
      onStatus: (cb: (payload: unknown) => void) => void;
    };
  }
}
