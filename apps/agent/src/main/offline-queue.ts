import { randomUUID } from 'crypto';
import { store } from './store';
import { agentFetch } from './api';
import { QueuedEvent } from '../shared/types';

export function enqueue(type: string, payload: unknown) {
  const queue = store.get('offlineQueue');
  queue.push({
    id: randomUUID(),
    type,
    payload,
    createdAt: new Date().toISOString(),
  });
  store.set('offlineQueue', queue.slice(-500));
}

export async function flushQueue() {
  const queue = [...store.get('offlineQueue')];
  if (!queue.length) return;

  const remaining: QueuedEvent[] = [];
  for (const event of queue) {
    try {
      if (event.type === 'activity') {
        await agentFetch('/agent/activity/batch', {
          method: 'POST',
          body: JSON.stringify({ samples: [event.payload] }),
        });
      } else if (event.type === 'heartbeat') {
        await agentFetch('/agent/heartbeat', {
          method: 'POST',
          body: JSON.stringify(event.payload),
        });
      } else {
        remaining.push(event);
      }
    } catch {
      remaining.push(event);
    }
  }
  store.set('offlineQueue', remaining);
}
