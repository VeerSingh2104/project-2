import { createServer } from 'node:http';
import { env } from './config/env.js';
import { sql, closeDb } from './db/client.js';
import { migrate } from './db/migrate.js';
import { createApp } from './app.js';
import { attachRealtime } from './realtime/socket.js';
import { startChangeFeed } from './realtime/changeFeed.js';

async function main() {
  // Bring the schema up to date before serving. Safe with several instances:
  // the runner takes an advisory lock and skips migrations already applied.
  const applied = await migrate(sql, env.dbSchema);
  if (applied.length) console.log(`Applied migrations: ${applied.join(', ')}`);

  // One HTTP server for both the REST API and the realtime socket.
  const httpServer = createServer(createApp());
  const io = attachRealtime(httpServer);
  const feed = startChangeFeed(io);
  httpServer.listen(env.port, () => {
    console.log(`API and realtime listening on http://localhost:${env.port}`);
  });

  // Hosts send SIGTERM on redeploy: finish in-flight requests, then close
  // the database pool so connections are not left open on the pooler.
  let stopping = false;
  const stop = async (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal} received, shutting down`);
    setTimeout(() => process.exit(1), 10_000).unref();
    io.close();
    await new Promise((resolve) => httpServer.close(resolve));
    await feed.close();
    await closeDb();
    process.exit(0);
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
