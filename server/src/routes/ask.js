import { Router } from 'express';
import { optionalAuth } from '../auth.js';
import { askTheMatch } from '../services/askMatch.js';

export function createAskRouter({ db, matchService }) {
  const router = Router();

  router.post('/:id/ask', optionalAuth(db), async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const question = String(req.body?.question || '').trim();
      if (!question) {
        return res.status(400).json({ error: 'question is required' });
      }
      if (question.length > 300) {
        return res.status(400).json({ error: 'question must be 300 characters or fewer' });
      }

      const state = await matchService.getMatchState(matchId);
      if (!state) {
        return res.status(404).json({ error: `Match "${matchId}" not found` });
      }
      const summaries = await matchService.getInningsSummaries(matchId, state.cycle);
      const result = await askTheMatch({ question, state, summaries });

      return res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
