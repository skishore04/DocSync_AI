import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { closeRedisClient } from './config/redis.js';
import { closeDocSyncQueue } from './queues/docSyncQueue.js';
import { startDocSyncWorker, stopDocSyncWorker } from './workers/docSyncWorker.js';

async function startServer() {
  await connectDatabase();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[Server] DocSync AI API listening on http://localhost:${env.port}`);
  });

  if (env.runWorkerInProcess) {
    startDocSyncWorker();
  }

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[Server] Received ${signal}. Closing gracefully...`);

    server.close(async () => {
      try {
        await stopDocSyncWorker();
        await closeDocSyncQueue();
        await closeRedisClient();
        await disconnectDatabase();
        process.exit(0);
      } catch (err) {
        console.error('[Server] Error during shutdown:', err);
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('[Server] Failed to start:', err);
  process.exit(1);
});
