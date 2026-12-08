import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { env } from '../config/env.js';
import * as schema from './schema.js';

if (!env.databaseUrl) {
  throw new Error('Missing required environment variable: DATABASE_URL');
}

const local = /@(localhost|127\.0\.0\.1)[:/]/.test(env.databaseUrl);

// One pool for the whole process. Supabase's session pooler gives each of
// these a real server session, which is what transactions, row locks and
// LISTEN/NOTIFY (realtime) need.
export const sql = postgres(env.databaseUrl, {
  max: env.dbPoolMax,
  idle_timeout: 30,
  connect_timeout: 30,
  // Encrypted in transit to Supabase; a local server may not have TLS.
  ssl: local ? false : 'require',
  // "already exists, skipping" notices from idempotent DDL are not news.
  onnotice: () => {},
  connection: { application_name: 'inventory-api' },
});

export const db = drizzle(sql, { schema });

export async function closeDb() {
  await sql.end({ timeout: 5 });
}
