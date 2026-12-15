import crypto from 'node:crypto';
import { Router } from 'express';
import { env } from '../config/env.js';
import {
  getSenderById,
  insertIdempotentDispatch,
  listDispatchesByTab,
} from '../db/queries.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/authGuard.js';
import { enqueueDispatchJob } from '../queue/cadenceQueue.js';
import { indexDispatchDocument, searchUserDispatches } from '../services/searchIndexer.js';

export const dispatchRouter = Router();

dispatchRouter.use(requireAuth);

dispatchRouter.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const tab = req.query.tab === 'sent' ? 'sent' : 'scheduled';
    const rows = await listDispatchesByTab(req.user!.userId, tab);
    res.json(rows);
  } catch (err) {
    console.error('[Dispatches] List fetch error:', (err as Error).message);
    res.status(500).json({ error: (err as Error).message });
  }
});

dispatchRouter.get('/search', async (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '');
  const status = String(req.query.status || 'ALL');
  try {
    const results = await searchUserDispatches(req.user!.userId, q, status);
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

dispatchRouter.post('/schedule', async (req: AuthenticatedRequest, res) => {
  try {
    const {
      senderId,
      recipients,
      subject,
      body,
      startTime,
      delayBetweenSeconds,
      hourlyLimit,
      batchKey,
    } = req.body || {};

    if (!senderId || !Array.isArray(recipients) || recipients.length === 0 || !subject || !body) {
      res.status(400).json({
        error: 'senderId, non-empty recipients array, subject, and body are required',
      });
      return;
    }

    const sender = await getSenderById(String(senderId));
    if (!sender || sender.user_id !== req.user!.userId) {
      res.status(404).json({ error: 'Selected sender identity not found' });
      return;
    }

    const baseStartMs = startTime ? new Date(startTime).getTime() : Date.now();
    if (Number.isNaN(baseStartMs)) {
      res.status(400).json({ error: 'Invalid startTime format' });
      return;
    }

    const stepDelayMs = Math.max(
      0,
      Number(delayBetweenSeconds !== undefined ? Number(delayBetweenSeconds) * 1000 : sender.min_delay_ms)
    );
    const resolvedHourlyLimit = Math.max(
      1,
      Number(hourlyLimit || sender.hourly_limit || env.defaultMaxEmailsPerHour)
    );
    const resolvedMinDelayMs = Math.max(250, stepDelayMs || sender.min_delay_ms);

    const uniqueEmails = Array.from(
      new Set(
        recipients
          .map((r: unknown) => String(r).trim().toLowerCase())
          .filter((e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
      )
    );

    if (uniqueEmails.length === 0) {
      res.status(400).json({ error: 'No valid email addresses provided' });
      return;
    }

    const effectiveBatchSalt = String(batchKey || `${baseStartMs}:${subject.slice(0, 32)}`);
    const createdDispatches = [];

    for (let i = 0; i < uniqueEmails.length; i++) {
      const recipient = uniqueEmails[i];
      const scheduledFor = new Date(baseStartMs + i * stepDelayMs);

      const idempotencyKey = crypto
        .createHash('sha256')
        .update(`${req.user!.userId}:${sender.id}:${effectiveBatchSalt}:${recipient}`)
        .digest('hex');

      const inserted = await insertIdempotentDispatch({
        userId: req.user!.userId,
        senderId: sender.id,
        idempotencyKey,
        recipientEmail: recipient,
        subject: String(subject),
        body: String(body),
        scheduledFor,
        hourlyLimitSnapshot: resolvedHourlyLimit,
        minDelayMsSnapshot: resolvedMinDelayMs,
      });

      if (inserted) {
        console.log(`[Schedule] Saved in Postgres: ${inserted.id} (${recipient})`);
        await enqueueDispatchJob(inserted.id, scheduledFor);
        console.log(`[Schedule] Enqueued in BullMQ: ${inserted.id}`);

        indexDispatchDocument(inserted).catch((err) =>
          console.error(`[Elastic] Non-blocking index warning for ${inserted.id}:`, (err as Error).message)
        );

        createdDispatches.push(inserted);
      }
    }

    res.status(201).json({
      scheduledCount: createdDispatches.length,
      duplicatesSkipped: uniqueEmails.length - createdDispatches.length,
      dispatches: createdDispatches,
    });
  } catch (err) {
    console.error('[Schedule] Batch scheduling failed:', err);
    res.status(500).json({ error: (err as Error).message || 'Failed to schedule batch' });
  }
});