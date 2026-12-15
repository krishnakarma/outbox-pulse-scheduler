import { Pool } from 'pg';
import { env } from './env.js';

const requiresSsl = !env.databaseUrl.includes('localhost') && !env.databaseUrl.includes('127.0.0.1');

export const pgPool = new Pool({
  connectionString: env.databaseUrl,
  ssl: requiresSsl ? { rejectUnauthorized: false } : false,
  max: 10,
  idleTimeoutMillis: 20000,
  connectionTimeoutMillis: 10000,
});

pgPool.on('error', (err) => {
  console.error('[Postgres] Idle client reset handled:', err.message);
});