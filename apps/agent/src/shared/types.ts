export type AgentConfig = {
  policy: {
    id: string;
    version: number;
    accepted: boolean;
    config: {
      heartbeatIntervalSeconds: number;
      idleDetectionMinutes: number;
      screenshotIntervalMinutes: number;
      captureOnlyDuringWorkHours: boolean;
      neverCaptureWhenLocked: boolean;
      visibleMonitoringIndicator: boolean;
    };
  };
  workSchedule: {
    timezone?: string;
    days?: Record<string, { start: string; end: string } | null>;
  } | null;
  privacy: Record<string, boolean>;
};

export type QueuedEvent = {
  id: string;
  type: string;
  payload: unknown;
  createdAt: string;
};
