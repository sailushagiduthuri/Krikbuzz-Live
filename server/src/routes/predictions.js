import crypto from 'node:crypto';
import { Router } from 'express';
import { requireAuth } from '../auth.js';
import { PREDICTION_BUCKETS, isPredictionOpen } from '../cricket/engine.js';
import { isUniqueConstraintError } from '../db/index.js';

export function createPredictionsRouter({ db, matchService, eventBus }) {
  const router = Router();

  router.post('/:id/predictions', requireAuth(db), async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const innings = Number(req.body?.innings);
      const over = Number(req.body?.over);
      const bucket = String(req.body?.bucket || '').trim();

      if (!PREDICTION_BUCKETS.includes(bucket)) {
        return res.status(400).json({
          error: `Invalid bucket "${bucket}". Allowed values: ${PREDICTION_BUCKETS.join(', ')}`,
        });
      }

      const state = await matchService.getMatchState(matchId);
      if (!state) {
        return res.status(404).json({ error: `Match "${matchId}" not found` });
      }

      const openCheck = isPredictionOpen(state, innings, over);
      if (!openCheck.ok) {
        return res.status(openCheck.status).json({ error: openCheck.error });
      }

      const existing = await db.get(
        `SELECT id FROM predictions
         WHERE match_id = ? AND user_id = ? AND cycle = ? AND innings = ? AND over_number = ?`,
        [matchId, req.user.id, state.cycle, innings, over]
      );
      if (existing) {
        return res.status(409).json({
          error: `You already placed a prediction for innings ${innings}, over ${over}`,
        });
      }

      const id = `pred-${crypto.randomUUID()}`;
      const now = new Date().toISOString();

      await db.run(
        `INSERT INTO predictions (
          id, match_id, user_id, user_name, cycle, innings, over_number, bucket, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [id, matchId, req.user.id, req.user.name, state.cycle, innings, over, bucket, now]
      );

      const prediction = {
        id,
        matchId,
        userId: req.user.id,
        userName: req.user.name,
        cycle: state.cycle,
        innings,
        over,
        bucket,
        status: 'pending',
        actualRuns: null,
        actualBucket: null,
        points: null,
        createdAt: now,
      };

      // Update leaderboard row presence so newly active predictors appear
      const leaderboard = await matchService.getLeaderboard(matchId);
      await eventBus.publish(matchId, {
        type: 'leaderboard',
        matchId,
        leaderboard,
      });

      return res.status(201).json({ prediction });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return res.status(409).json({
          error: 'Duplicate prediction: only one prediction per fan per over is allowed',
        });
      }
      next(err);
    }
  });

  router.get('/:id/predictions/me', requireAuth(db), async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const rows = await db.query(
        `SELECT * FROM predictions
         WHERE match_id = ? AND user_id = ?
         ORDER BY created_at DESC LIMIT 50`,
        [matchId, req.user.id]
      );
      const predictions = rows.map((r) => ({
        id: r.id,
        matchId: r.match_id,
        cycle: Number(r.cycle),
        innings: Number(r.innings),
        over: Number(r.over_number),
        bucket: r.bucket,
        status: r.status,
        actualRuns: r.actual_runs !== null ? Number(r.actual_runs) : null,
        actualBucket: r.actual_bucket,
        points: r.points !== null ? Number(r.points) : null,
        createdAt: r.created_at,
        scoredAt: r.scored_at,
      }));
      res.json({ predictions });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/leaderboard', async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const match = await db.get('SELECT id FROM matches WHERE id = ?', [matchId]);
      if (!match) {
        return res.status(404).json({ error: `Match "${matchId}" not found` });
      }
      const leaderboard = await matchService.getLeaderboard(matchId);
      res.json({ leaderboard });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
