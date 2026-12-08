import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

/**
 * Applies every migrations/NNNN_name.sql not yet recorded, in name order,
 * inside ONE transaction: either the schema ends up fully at the latest
 * version, or nothing changes. (Postgres DDL is transactional.)
 *
 * The files never name a schema; search_path is pointed at `schemaName` for
 * the transaction, so the same files build "inventory" in dev and production
 * and "inventory_test" for the tests. An advisory lock stops two processes
 * (say, two server instances starting at once) from migrating together.
 *
 * Returns the names of the migrations it applied.
 */
export async function migrate(sql, schemaName) {
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => /^\d{4}_[\w-]+\.sql$/.test(f)).sort();

  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${`migrate:${schemaName}`}))`;
    await tx.unsafe(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`);
    await tx.unsafe(`SET LOCAL search_path TO "${schemaName}"`);
    await tx`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name       text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`;
    await tx.unsafe('ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY');

    const done = new Set((await tx`SELECT name FROM schema_migrations`).map((r) => r.name));
    const applied = [];
    for (const file of files) {
      if (done.has(file)) continue;
      await tx.unsafe(await readFile(path.join(MIGRATIONS_DIR, file), 'utf8'));
      await tx`INSERT INTO schema_migrations (name) VALUES (${file})`;
      applied.push(file);
    }
    return applied;
  });
}
