import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { ensureDispatchIndex } from './config/elastic.js';
import { env } from './config/env.js';
import { pgPool } from './config/postgres.js';
import { redis } from './config/redis.js';
import { runMigrations } from './db/migrate.js';
import { reconcilePendingDispatches } from './queue/bootReconciler.js';
import { buildQueueMonitorRouter, cadenceQueue } from './queue/cadenceQueue.js';
import { startPulseWorker } from './queue/pulseWorker.js';
import { authRouter } from './routes/authRoutes.js';
import { dispatchRouter } from './routes/dispatchRoutes.js';
import { senderRouter } from './routes/senderRoutes.js';

async function bootstrap(): Promise<void> {
  await runMigrations();
  await ensureDispatchIndex();

  const worker = startPulseWorker();

  // Run reconciliation in background so HTTP server never blocks on startup
  reconcilePendingDispatches().catch((err) =>
    console.error('[Reconciler] Startup reconciliation warning:', (err as Error).message)
  );

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    cors({
      origin: env.clientUrl,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'outbox-pulse-scheduler' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/senders', senderRouter);
  app.use('/api/dispatches', dispatchRouter);
  app.use('/admin/queues', buildQueueMonitorRouter());

  const server = app.listen(env.port, () => {
    console.log(`[Server] Listening on http://localhost:${env.port}`);
    console.log(`[Queue UI] BullMQ Monitor at http://localhost:${env.port}/admin/queues`);
  });

  const shutdown = async () => {
    console.log('\n[Server] Shutting down gracefully...');
    server.close();
    await worker.close();
    await cadenceQueue.close();
    await redis.quit();
    await pgPool.end();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[Fatal] Server startup failed:', err);
  process.exit(1);
});