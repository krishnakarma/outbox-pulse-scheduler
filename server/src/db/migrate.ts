import fs from 'node:fs';
import path from 'node:path';
import { pgPool } from '../config/postgres.js';

export async function runMigrations(): Promise<void> {
  const schemaPath = path.join(process.cwd(), 'src', 'db', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');
  await pgPool.query(sql);
  console.log('[Postgres] Schema verified and ready');
}