import nodemailer, { Transporter } from 'nodemailer';
import { SenderRow } from '../db/queries.js';

const transporterCache = new Map<string, Transporter>();

export function getTransporterForSender(sender: SenderRow): Transporter {
  const cacheKey = `${sender.id}:${sender.smtp_user}:${sender.smtp_pass}`;
  const existing = transporterCache.get(cacheKey);
  if (existing) {
    return existing;
  }

  const transporter = nodemailer.createTransport({
    host: sender.smtp_host,
    port: sender.smtp_port,
    secure: sender.smtp_port === 465,
    auth: {
      user: sender.smtp_user,
      pass: sender.smtp_pass,
    },
  });

  transporterCache.set(cacheKey, transporter);
  return transporter;
}

export async function provisionEtherealCredentials(): Promise<{
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
}> {
  const account = await nodemailer.createTestAccount();
  return {
    smtpHost: account.smtp.host,
    smtpPort: account.smtp.port,
    smtpUser: account.user,
    smtpPass: account.pass,
  };
}