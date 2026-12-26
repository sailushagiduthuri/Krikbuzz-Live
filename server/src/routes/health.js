import { Router } from 'express';
import { getActiveAiProvider } from '../services/ai.js';

export function createHealthRouter({ db, eventBus, getWsStats }) {
  const router = Router();

  router.get('/health', (_req, res) => {
    const ws = getWsStats ? getWsStats() : { totalClients: 0 };
    res.json({
      status: 'ok',
      instanceId: eventBus.instanceId,
      busMode: eventBus.mode,
      dbDialect: db.dialect,
      aiProvider: getActiveAiProvider(),
      wsClients: ws.totalClients,
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
