import { Router } from 'express';
import { requireAuth, requireAdmin } from '../auth.js';

export function createSimulateRouter({ db, matchService }) {
  const router = Router();

  // Admin-only endpoint to trigger a delivery (optionally with an outcome override)
  router.post('/:id/simulate', requireAuth(db), requireAdmin, async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const override = req.body && Object.keys(req.body).length > 0 ? req.body : null;
      const result = await matchService.simulateBall(matchId, override, {
        autoAdvance: true,
      });
      return res.json(result);
    } catch (err) {
      if (err.status) {
        return res.status(err.status).json({ error: err.message });
      }
      next(err);
    }
  });

  return router;
}
