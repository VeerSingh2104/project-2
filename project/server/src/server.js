import { createServer } from 'node:http';
import { env } from './config/env.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';
import { attachRealtime } from './realtime/socket.js';
import { startChangeFeed } from './realtime/changeFeed.js';

async function main() {
  await connectDb(env.mongoUri);
  // One HTTP server for both the REST API and the realtime socket.
  const httpServer = createServer(createApp());
  const io = attachRealtime(httpServer);
  startChangeFeed(io);
  httpServer.listen(env.port, () => {
    console.log(`API and realtime listening on http://localhost:${env.port}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
