import { Router } from 'express';

export function createMatchesRouter({ matchService }) {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const matches = await matchService.listMatches();
      res.json({ matches });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const match = await matchService.getMatchState(req.params.id);
      if (!match) {
        return res.status(404).json({ error: `Match "${req.params.id}" not found` });
      }
      const summaries = await matchService.getInningsSummaries(req.params.id, match.cycle);
      res.json({ match, summaries });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/balls', async (req, res, next) => {
    try {
      const sinceRaw = req.query.since;
      const since =
        sinceRaw !== undefined && sinceRaw !== '' ? Number.parseInt(String(sinceRaw), 10) : 0;
      if (sinceRaw !== undefined && sinceRaw !== '' && (!Number.isFinite(since) || since < 0)) {
        return res.status(400).json({ error: 'since must be a non-negative integer' });
      }

      const limitRaw = req.query.limit;
      const limit = limitRaw ? Number.parseInt(String(limitRaw), 10) : 500;

      const balls = await matchService.getBallsSince(req.params.id, since, limit);
      if (balls === null) {
        return res.status(404).json({ error: `Match "${req.params.id}" not found` });
      }

      const latestSeq = balls.length > 0 ? balls[balls.length - 1].seq : since;
      res.json({ balls, since, latestSeq });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/scoreboard', async (req, res, next) => {
    try {
      const match = await matchService.getMatchState(req.params.id);
      if (!match) {
        return res.status(404).json({ error: `Match "${req.params.id}" not found` });
      }
      res.json({ scoreboard: match.scoreboard, matchId: match.id, lastSeq: match.lastSeq });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/summaries', async (req, res, next) => {
    try {
      const match = await matchService.getMatchState(req.params.id);
      if (!match) {
        return res.status(404).json({ error: `Match "${req.params.id}" not found` });
      }
      const summaries = await matchService.getInningsSummaries(req.params.id, match.cycle);
      res.json({ summaries });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
