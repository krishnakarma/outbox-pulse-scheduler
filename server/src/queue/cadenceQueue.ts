import { Queue } from 'bullmq';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { createRedisClient } from '../config/redis.js';

export const CADENCE_QUEUE_NAME = 'outbox-cadence-dispatch';

export interface DispatchJobPayload {
  dispatchId: string;
}

export const cadenceQueue = new Queue<DispatchJobPayload>(CADENCE_QUEUE_NAME, {
  connection: createRedisClient(),
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 3000,
    },
    removeOnComplete: { count: 500 },
    removeOnFail: { count: 500 },
  },
});

export async function enqueueDispatchJob(dispatchId: string, scheduledFor: Date): Promise<void> {
  const delayMs = Math.max(0, scheduledFor.getTime() - Date.now());
  await cadenceQueue.add(
    'send-email',
    { dispatchId },
    {
      jobId: dispatchId,
      delay: delayMs,
    }
  );
}

export function buildQueueMonitorRouter() {
  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath('/admin/queues');

  createBullBoard({
    queues: [new BullMQAdapter(cadenceQueue)],
    serverAdapter,
  });

  return serverAdapter.getRouter();
}