// npm run db:migrate: bring the database schema up to date.
// Safe to run any number of times; also run on deploy before the server starts.
import { env } from '../config/env.js';
import { sql, closeDb } from '../db/client.js';
import { migrate } from '../db/migrate.js';

try {
  const applied = await migrate(sql, env.dbSchema);
  console.log(
    applied.length
      ? `Schema "${env.dbSchema}": applied ${applied.join(', ')}`
      : `Schema "${env.dbSchema}": already up to date`
  );
} catch (err) {
  console.error('Migration failed, nothing was changed:', err.message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
