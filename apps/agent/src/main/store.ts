import Store from 'electron-store';
import { QueuedEvent } from '../shared/types';

const DEFAULT_API = process.env.AGENT_API_BASE_URL || 'http://127.0.0.1:4000/api/v1';

type Schema = {
  apiBaseUrl: string;
  deviceToken?: string;
  accessToken?: string;
  deviceId?: string;
  employeeId?: string;
  userFullName?: string;
  fingerprint: string;
  offlineQueue: QueuedEvent[];
  policyAcceptedVersion?: number;
};

export const store = new Store<Schema>({
  name: 'pms-agent',
  encryptionKey: 'pms-agent-local-queue-key',
  defaults: {
    apiBaseUrl: DEFAULT_API,
    fingerprint: '',
    offlineQueue: [],
  },
});

/** Migrate old localhost / env drift so packaged app can reach local API. */
(() => {
  const current = store.get('apiBaseUrl') || '';
  if (
    !current ||
    current.includes('localhost:4000') ||
    current.includes('127.0.0.1:4000')
  ) {
    store.set('apiBaseUrl', DEFAULT_API);
  }
})();
