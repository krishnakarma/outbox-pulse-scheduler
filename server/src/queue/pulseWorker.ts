import { DelayedError, Job, Worker } from 'bullmq';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { createRedisClient } from '../config/redis.js';
import {
  getDispatchById,
  getSenderById,
  markDispatchDeferred,
  markDispatchFailed,
  markDispatchSent,
} from '../db/queries.js';
import {
  evictTransporterForSender,
  getTransporterForSender,
} from '../services/etherealPool.js';
import { indexDispatchDocument } from '../services/searchIndexer.js';
import { notifySlackRateLimitHit } from '../services/slackNotifier.js';
import { CADENCE_QUEUE_NAME, DispatchJobPayload } from './cadenceQueue.js';
import { acquireSendSlot } from './quotaLua.js';

export function startPulseWorker(): Worker<DispatchJobPayload> {
  const worker = new Worker<DispatchJobPayload>(
    CADENCE_QUEUE_NAME,
    async (job: Job<DispatchJobPayload>, token?: string) => {
      const dispatch = await getDispatchById(job.data.dispatchId);
      if (!dispatch || dispatch.status === 'SENT') {
        return;
      }

      const sender = await getSenderById(dispatch.sender_id);
      if (!sender) {
        const failed = await markDispatchFailed(dispatch.id, 'Sender identity no longer exists');
        if (failed) await indexDispatchDocument(failed);
        return;
      }

      const decision = await acquireSendSlot(
        sender.id,
        dispatch.hourly_limit_snapshot,
        dispatch.min_delay_ms_snapshot
      );

      if (decision.outcome === 'PACING_WAIT') {
        await job.moveToDelayed(decision.delayUntilMs, token);
        throw new DelayedError();
      }

      if (decision.outcome === 'QUOTA_EXCEEDED') {
        const nextRunDate = new Date(decision.delayUntilMs);
        const deferred = await markDispatchDeferred(dispatch.id, nextRunDate);
        if (deferred) {
          await indexDispatchDocument(deferred);
        }

        await notifySlackRateLimitHit({
          userId: dispatch.user_id,
          senderId: sender.id,
          senderEmail: sender.smtp_user,
          hourlyLimit: dispatch.hourly_limit_snapshot,
          hourBucket: decision.hourBucket,
          nextResumeIso: nextRunDate.toISOString(),
        });

        await job.moveToDelayed(decision.delayUntilMs, token);
        throw new DelayedError();
      }

      try {
        const transporter = getTransporterForSender(sender);
        const info = await transporter.sendMail({
          from: `"${sender.label}" <${sender.smtp_user}>`,
          to: dispatch.recipient_email,
          subject: dispatch.subject,
          text: dispatch.body,
        });

        const previewUrl = nodemailer.getTestMessageUrl(info) || null;
        const sentRow = await markDispatchSent(dispatch.id, info.messageId, previewUrl);
        if (sentRow) {
          await indexDispatchDocument(sentRow);
        }
      } catch (err) {
        evictTransporterForSender(sender);
        const reason = (err as Error).message || 'SMTP transport error';
        if (job.attemptsMade + 1 >= (job.opts.attempts || 3)) {
          const failedRow = await markDispatchFailed(dispatch.id, reason);
          if (failedRow) await indexDispatchDocument(failedRow);
        }
        throw err;
      }
    },
    {
      connection: createRedisClient(),
      concurrency: env.workerConcurrency,
    }
  );

  worker.on('failed', (job, err) => {
    console.error(`[Worker] Job ${job?.id} failed:`, err.message);
  });

  console.log(`[Worker] PulseWorker active (concurrency=${env.workerConcurrency})`);
  return worker;
}