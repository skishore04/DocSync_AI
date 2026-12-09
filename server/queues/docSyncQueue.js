import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import { createRedisConnection } from '../config/redis.js';

export const DOC_SYNC_QUEUE_NAME = 'doc-sync-queue';

/**
 * BullMQ worker rate limiter: guards Gemini/OpenAI and GitHub APIs against bursts (e.g. 15 jobs / 60s).
 */
export const DOC_SYNC_RATE_LIMITER = {
  max: env.workerRateLimitMax,
  duration: env.workerRateLimitDurationMs,
};

let docSyncQueue = null;
let queueConnection = null;

export function getDocSyncQueue() {
  if (!docSyncQueue) {
    queueConnection = createRedisConnection();
    docSyncQueue = new Queue(DOC_SYNC_QUEUE_NAME, {
      connection: queueConnection,
      defaultJobOptions: {
        attempts: env.bullmqAttempts,
        backoff: {
          type: 'exponential',
          delay: env.bullmqBackoffMs,
        },
        removeOnComplete: { count: 200 },
        removeOnFail: { count: 200 },
      },
    });
  }
  return docSyncQueue;
}

export const queueActions = {
  async enqueueDocSyncJob(payload) {
    const queue = getDocSyncQueue();
    return queue.add('analyze-doc-drift', payload, {
      jobId: payload.queueJobId || payload.deliveryId || undefined,
    });
  },
};

export async function enqueueDocSyncJob(payload) {
  return queueActions.enqueueDocSyncJob(payload);
}

export async function closeDocSyncQueue() {
  if (docSyncQueue) {
    await docSyncQueue.close();
    docSyncQueue = null;
  }
  if (queueConnection) {
    await queueConnection.quit();
    queueConnection = null;
  }
}
