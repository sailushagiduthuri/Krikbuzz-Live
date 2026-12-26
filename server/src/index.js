import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { createDatabase } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { createEventBus } from './services/eventBus.js';
import { createRateLimiter } from './services/rateLimiter.js';
import { createMatchService } from './services/matchService.js';
import { createWsHub } from './services/wsHub.js';
import { startDemoSimulator } from './cricket/simulator.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { createChatRouter } from './routes/chat.js';
import { createAskRouter } from './routes/ask.js';
import { createSimulateRouter } from './routes/simulate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, '../../client/dist');

export async function createServerApp(options = {}) {
  const db = await createDatabase(options.db || {});
  await seedDatabase(db);

  const eventBus = await createEventBus(options.eventBus || {});
  const rateLimiter = createRateLimiter(options.rateLimiter || {});
  const matchService = createMatchService({ db, eventBus });

  const app = express();
  app.set('trust proxy', 1);
  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '100kb' }));

  const server = http.createServer(app);
  const wsHub = createWsHub({ server, db, eventBus, matchService });

  // API routes (exact contract paths)
  app.use('/api', createHealthRouter({ db, eventBus, getWsStats: () => wsHub.getStats() }));
  app.use('/api/auth', createAuthRouter({ db }));
  app.use('/api/matches', createMatchesRouter({ matchService }));
  app.use('/api/matches', createPredictionsRouter({ db, matchService, eventBus }));
  app.use('/api/matches', createChatRouter({ db, eventBus, rateLimiter }));
  app.use('/api/matches', createAskRouter({ db, matchService }));
  app.use('/api/matches', createSimulateRouter({ db, matchService }));

  // 404 for unknown API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Serve built React frontend (single-origin production deployment)
  if (fs.existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST, { index: false }));
    app.get(/^(?!\/api|\/ws).*/, (_req, res) => {
      res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        name: 'Krikbuzz Live API',
        status: 'ok',
        message: 'Frontend build not found. Run `npm run build` or start Vite dev server.',
      });
    });
  }

  // Global error handler
  app.use((err, _req, res, _next) => {
    console.error('[server] unhandled error:', err);
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body' });
    }
    res.status(err.status || 500).json({
      error: config.nodeEnv === 'production' ? 'Internal server error' : err.message,
    });
  });

  const simEnabled = options.simulatorEnabled ?? config.simulatorEnabled;
  let simulator = null;
  if (simEnabled) {
    simulator = startDemoSimulator({
      matchService,
      intervalMs: options.simulatorIntervalMs ?? config.simulatorIntervalMs,
      inningsBreakMs: options.inningsBreakMs ?? config.inningsBreakMs,
      matchLoopBreakMs: options.matchLoopBreakMs ?? config.matchLoopBreakMs,
    });
  }

  async function close() {
    simulator?.stop();
    await wsHub.close();
    await rateLimiter.close();
    await eventBus.close();
    await db.close();
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return { app, server, db, eventBus, matchService, wsHub, close };
}

// Start when run directly as CLI entrypoint
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  createServerApp()
    .then(({ server, db, eventBus, close }) => {
      server.listen(config.port, '0.0.0.0', () => {
        console.log(
          `[krikbuzz-live] Server listening on http://localhost:${config.port} ` +
            `(instance=${eventBus.instanceId}, db=${db.dialect}, bus=${eventBus.mode}, sim=${config.simulatorEnabled})`
        );
      });

      const shutdown = async (sig) => {
        console.log(`[krikbuzz-live] Received ${sig}, shutting down cleanly...`);
        await close();
        process.exit(0);
      };
      process.on('SIGINT', () => shutdown('SIGINT'));
      process.on('SIGTERM', () => shutdown('SIGTERM'));
    })
    .catch((err) => {
      console.error('[krikbuzz-live] Fatal startup error:', err);
      process.exit(1);
    });
}
