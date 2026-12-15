import { redis } from '../config/redis.js';
import { getUserById } from '../db/queries.js';

export async function notifySlackRateLimitHit(params: {
  userId: string;
  senderId: string;
  senderEmail: string;
  hourlyLimit: number;
  hourBucket: string;
  nextResumeIso: string;
}): Promise<void> {
  const lockKey = `slack:notified:${params.senderId}:${params.hourBucket}`;
  const acquired = await redis.set(lockKey, '1', 'EX', 3600, 'NX');
  if (!acquired) {
    return;
  }

  const user = await getUserById(params.userId);
  if (!user || !user.slack_access_token || !user.slack_channel_id) {
    return;
  }

  const text = [
    `:warning: *Hourly Rate Limit Reached — Outbox Pulse*`,
    `• *Sender:* \`${params.senderEmail}\``,
    `• *Hourly Cap:* ${params.hourlyLimit} emails/hr`,
    `• *Action:* Overflow emails were safely deferred (not dropped) and will resume at *${params.nextResumeIso}*.`,
  ].join('\n');

  try {
    const response = await fetch('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${user.slack_access_token}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({
        channel: user.slack_channel_id,
        text,
      }),
    });

    const data = (await response.json()) as { ok: boolean; error?: string };
    if (!data.ok) {
      console.error('[Slack] chat.postMessage error:', data.error);
    }
  } catch (err) {
    console.error('[Slack] Failed to deliver rate-limit alert:', (err as Error).message);
  }
}