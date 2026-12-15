import dotenv from 'dotenv';

dotenv.config();

function requireEnv(key: string): string {
  const val = process.env[key];
  if (!val || val.trim() === '') {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return val.trim();
}

export const env = {
  port: Number(process.env.PORT || 4000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  jwtSecret: requireEnv('JWT_SECRET'),

  databaseUrl: requireEnv('DATABASE_URL'),
  redisUrl: requireEnv('REDIS_URL'),
  elasticUrl: requireEnv('ELASTIC_URL'),

  googleClientId: requireEnv('GOOGLE_CLIENT_ID'),
  googleClientSecret: requireEnv('GOOGLE_CLIENT_SECRET'),
  googleRedirectUri: requireEnv('GOOGLE_REDIRECT_URI'),

  slackClientId: requireEnv('SLACK_CLIENT_ID'),
  slackClientSecret: requireEnv('SLACK_CLIENT_SECRET'),
  slackRedirectUri: requireEnv('SLACK_REDIRECT_URI'),

  workerConcurrency: Number(process.env.WORKER_CONCURRENCY || 5),
  defaultMaxEmailsPerHour: Number(process.env.DEFAULT_MAX_EMAILS_PER_HOUR || 50),
  defaultMinDelayMs: Number(process.env.DEFAULT_MIN_DELAY_MS || 2000),
};