import { Router } from 'express';
import { env } from '../config/env.js';
import { createSender, listSendersByUser } from '../db/queries.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/authGuard.js';
import { provisionEtherealCredentials } from '../services/etherealPool.js';

export const senderRouter = Router();

senderRouter.use(requireAuth);

senderRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const senders = await listSendersByUser(req.user!.userId);
  res.json(
    senders.map((s) => ({
      id: s.id,
      label: s.label,
      smtpHost: s.smtp_host,
      smtpPort: s.smtp_port,
      smtpUser: s.smtp_user,
      hourlyLimit: s.hourly_limit,
      minDelayMs: s.min_delay_ms,
    }))
  );
});

senderRouter.post('/ethereal', async (req: AuthenticatedRequest, res) => {
  try {
    const creds = await provisionEtherealCredentials();
    const label = String(req.body?.label || `Ethereal Sender (${creds.smtpUser.split('@')[0]})`);
    const sender = await createSender({
      userId: req.user!.userId,
      label,
      smtpHost: creds.smtpHost,
      smtpPort: creds.smtpPort,
      smtpUser: creds.smtpUser,
      smtpPass: creds.smtpPass,
      hourlyLimit: Number(req.body?.hourlyLimit || env.defaultMaxEmailsPerHour),
      minDelayMs: Number(req.body?.minDelayMs || env.defaultMinDelayMs),
    });

    res.status(201).json({
      id: sender.id,
      label: sender.label,
      smtpHost: sender.smtp_host,
      smtpPort: sender.smtp_port,
      smtpUser: sender.smtp_user,
      hourlyLimit: sender.hourly_limit,
      minDelayMs: sender.min_delay_ms,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

senderRouter.post('/', async (req: AuthenticatedRequest, res) => {
  const { label, smtpHost, smtpPort, smtpUser, smtpPass, hourlyLimit, minDelayMs } = req.body || {};
  if (!label || !smtpUser || !smtpPass) {
    res.status(400).json({ error: 'label, smtpUser, and smtpPass are required' });
    return;
  }

  const sender = await createSender({
    userId: req.user!.userId,
    label: String(label),
    smtpHost: String(smtpHost || 'smtp.ethereal.email'),
    smtpPort: Number(smtpPort || 587),
    smtpUser: String(smtpUser),
    smtpPass: String(smtpPass),
    hourlyLimit: Number(hourlyLimit || env.defaultMaxEmailsPerHour),
    minDelayMs: Number(minDelayMs || env.defaultMinDelayMs),
  });

  res.status(201).json({
    id: sender.id,
    label: sender.label,
    smtpHost: sender.smtp_host,
    smtpPort: sender.smtp_port,
    smtpUser: sender.smtp_user,
    hourlyLimit: sender.hourly_limit,
    minDelayMs: sender.min_delay_ms,
  });
});