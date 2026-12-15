import { pgPool } from '../config/postgres.js';

export interface UserRow {
  id: string;
  google_id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  slack_access_token: string | null;
  slack_channel_id: string | null;
  slack_team_name: string | null;
}

export interface SenderRow {
  id: string;
  user_id: string;
  label: string;
  smtp_host: string;
  smtp_port: number;
  smtp_user: string;
  smtp_pass: string;
  hourly_limit: number;
  min_delay_ms: number;
}

export type DispatchStatus = 'SCHEDULED' | 'DEFERRED' | 'SENT' | 'FAILED';

export interface DispatchRow {
  id: string;
  user_id: string;
  sender_id: string;
  idempotency_key: string;
  recipient_email: string;
  subject: string;
  body: string;
  status: DispatchStatus;
  scheduled_for: string;
  sent_at: string | null;
  message_id: string | null;
  preview_url: string | null;
  error_reason: string | null;
  hourly_limit_snapshot: number;
  min_delay_ms_snapshot: number;
}

export async function upsertGoogleUser(profile: {
  googleId: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}): Promise<UserRow> {
  const { rows } = await pgPool.query<UserRow>(
    `INSERT INTO users (google_id, email, name, avatar_url)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (google_id)
     DO UPDATE SET name = EXCLUDED.name, avatar_url = EXCLUDED.avatar_url
     RETURNING *`,
    [profile.googleId, profile.email, profile.name, profile.avatarUrl]
  );
  return rows[0];
}

export async function getUserById(userId: string): Promise<UserRow | null> {
  const { rows } = await pgPool.query<UserRow>('SELECT * FROM users WHERE id = $1', [userId]);
  return rows[0] || null;
}

export async function saveSlackConnection(
  userId: string,
  token: string,
  channelId: string,
  teamName: string
): Promise<void> {
  await pgPool.query(
    `UPDATE users
     SET slack_access_token = $2, slack_channel_id = $3, slack_team_name = $4
     WHERE id = $1`,
    [userId, token, channelId, teamName]
  );
}

export async function clearSlackConnection(userId: string): Promise<void> {
  await pgPool.query(
    `UPDATE users
     SET slack_access_token = NULL, slack_channel_id = NULL, slack_team_name = NULL
     WHERE id = $1`,
    [userId]
  );
}

export async function createSender(input: {
  userId: string;
  label: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  hourlyLimit: number;
  minDelayMs: number;
}): Promise<SenderRow> {
  const { rows } = await pgPool.query<SenderRow>(
    `INSERT INTO sender_identities
       (user_id, label, smtp_host, smtp_port, smtp_user, smtp_pass, hourly_limit, min_delay_ms)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      input.userId,
      input.label,
      input.smtpHost,
      input.smtpPort,
      input.smtpUser,
      input.smtpPass,
      input.hourlyLimit,
      input.minDelayMs,
    ]
  );
  return rows[0];
}

export async function listSendersByUser(userId: string): Promise<SenderRow[]> {
  const { rows } = await pgPool.query<SenderRow>(
    'SELECT * FROM sender_identities WHERE user_id = $1 ORDER BY created_at DESC',
    [userId]
  );
  return rows;
}

export async function getSenderById(senderId: string): Promise<SenderRow | null> {
  const { rows } = await pgPool.query<SenderRow>(
    'SELECT * FROM sender_identities WHERE id = $1',
    [senderId]
  );
  return rows[0] || null;
}

export async function insertIdempotentDispatch(input: {
  userId: string;
  senderId: string;
  idempotencyKey: string;
  recipientEmail: string;
  subject: string;
  body: string;
  scheduledFor: Date;
  hourlyLimitSnapshot: number;
  minDelayMsSnapshot: number;
}): Promise<DispatchRow | null> {
  const { rows } = await pgPool.query<DispatchRow>(
    `INSERT INTO dispatch_ledger
       (user_id, sender_id, idempotency_key, recipient_email, subject, body, scheduled_for, hourly_limit_snapshot, min_delay_ms_snapshot)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING *`,
    [
      input.userId,
      input.senderId,
      input.idempotencyKey,
      input.recipientEmail,
      input.subject,
      input.body,
      input.scheduledFor.toISOString(),
      input.hourlyLimitSnapshot,
      input.minDelayMsSnapshot,
    ]
  );
  return rows[0] || null;
}

export async function getDispatchById(id: string): Promise<DispatchRow | null> {
  const { rows } = await pgPool.query<DispatchRow>(
    'SELECT * FROM dispatch_ledger WHERE id = $1',
    [id]
  );
  return rows[0] || null;
}

export async function markDispatchDeferred(id: string, nextTime: Date): Promise<DispatchRow | null> {
  const { rows } = await pgPool.query<DispatchRow>(
    `UPDATE dispatch_ledger
     SET status = 'DEFERRED', scheduled_for = $2
     WHERE id = $1 AND status IN ('SCHEDULED', 'DEFERRED')
     RETURNING *`,
    [id, nextTime.toISOString()]
  );
  return rows[0] || null;
}

export async function markDispatchSent(
  id: string,
  messageId: string,
  previewUrl: string | null
): Promise<DispatchRow | null> {
  const { rows } = await pgPool.query<DispatchRow>(
    `UPDATE dispatch_ledger
     SET status = 'SENT', sent_at = NOW(), message_id = $2, preview_url = $3, error_reason = NULL
     WHERE id = $1
     RETURNING *`,
    [id, messageId, previewUrl]
  );
  return rows[0] || null;
}

export async function markDispatchFailed(id: string, reason: string): Promise<DispatchRow | null> {
  const { rows } = await pgPool.query<DispatchRow>(
    `UPDATE dispatch_ledger
     SET status = 'FAILED', error_reason = $2
     WHERE id = $1
     RETURNING *`,
    [id, reason]
  );
  return rows[0] || null;
}

export async function listDispatchesByTab(
  userId: string,
  tab: 'scheduled' | 'sent'
): Promise<DispatchRow[]> {
  const statuses = tab === 'scheduled' ? ['SCHEDULED', 'DEFERRED'] : ['SENT', 'FAILED'];
  const orderCol = tab === 'scheduled' ? 'scheduled_for ASC' : 'COALESCE(sent_at, scheduled_for) DESC';

  const { rows } = await pgPool.query<DispatchRow>(
    `SELECT * FROM dispatch_ledger
     WHERE user_id = $1 AND status = ANY($2::text[])
     ORDER BY ${orderCol}
     LIMIT 200`,
    [userId, statuses]
  );
  return rows;
}

export async function fetchPendingDispatchesForBoot(): Promise<DispatchRow[]> {
  const { rows } = await pgPool.query<DispatchRow>(
    `SELECT * FROM dispatch_ledger
     WHERE status IN ('SCHEDULED', 'DEFERRED')
     ORDER BY scheduled_for ASC`
  );
  return rows;
}