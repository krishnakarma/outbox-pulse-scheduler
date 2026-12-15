export type DispatchStatus = 'SCHEDULED' | 'PROCESSING' | 'SENT' | 'FAILED';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  slackConnected: boolean;
  slackTeamName: string | null;
}

export interface SenderIdentity {
  id: string;
  label: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  hourlyLimit: number;
  minDelayMs: number;
}

export interface DispatchRecord {
  id: string;
  user_id: string;
  sender_id: string;
  recipient_email: string;
  subject: string;
  body: string;
  status: DispatchStatus;
  scheduled_for: string;
  sent_at: string | null;
  preview_url: string | null;
  error_message: string | null;
  created_at?: string;
}

export interface ScheduleBatchPayload {
  senderId: string;
  recipients: string[];
  subject: string;
  body: string;
  startTime?: string;
  delayBetweenSeconds?: number;
  hourlyLimit?: number;
}

export interface ScheduleBatchResponse {
  scheduledCount: number;
  duplicatesSkipped: number;
  dispatches: DispatchRecord[];
}