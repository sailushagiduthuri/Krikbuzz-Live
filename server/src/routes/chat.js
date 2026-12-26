import crypto from 'node:crypto';
import { Router } from 'express';
import { requireAuth } from '../auth.js';
import { checkDeterministicModeration, checkLlmModeration } from '../services/moderation.js';

export function createChatRouter({ db, eventBus, rateLimiter }) {
  const router = Router();

  router.get('/:id/chat', async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const match = await db.get('SELECT id FROM matches WHERE id = ?', [matchId]);
      if (!match) {
        return res.status(404).json({ error: `Match "${matchId}" not found` });
      }
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || 50), 10) || 50));
      const rows = await db.query(
        'SELECT * FROM chat_messages WHERE match_id = ? ORDER BY created_at DESC LIMIT ?',
        [matchId, limit]
      );
      const messages = rows.reverse().map((r) => ({
        id: r.id,
        matchId: r.match_id,
        userId: r.user_id,
        userName: r.user_name,
        userRole: r.user_role,
        text: r.text,
        createdAt: r.created_at,
      }));
      res.json({ messages });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/chat', requireAuth(db), async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const match = await db.get('SELECT id FROM matches WHERE id = ?', [matchId]);
      if (!match) {
        return res.status(404).json({ error: `Match "${matchId}" not found` });
      }

      const text = String(req.body?.text || '').trim();
      if (!text) {
        return res.status(400).json({ error: 'Chat message text is required' });
      }

      // 1) Fast deterministic safety filter (zero cost, doesn't burn LLM or clean-chat quota)
      const ruleMod = checkDeterministicModeration(text);
      if (!ruleMod.allowed) {
        return res.status(422).json({
          error: ruleMod.reason || 'Message blocked by moderation',
          category: ruleMod.category,
          provider: ruleMod.provider,
        });
      }

      // 2) Sliding-window rate limit: 5 messages per 10 seconds per user
      const rl = await rateLimiter.check(`chat:${matchId}:${req.user.id}`);
      if (!rl.allowed) {
        res.set('Retry-After', String(rl.retryAfterSec));
        return res.status(429).json({
          error: `Rate limit exceeded: max ${rl.limit} messages per ${Math.round(
            rl.windowMs / 1000
          )} seconds. Try again in ${rl.retryAfterSec}s.`,
          retryAfterSec: rl.retryAfterSec,
        });
      }

      // 3) Second-pass AI moderation for nuanced toxicity/abuse (HTTP 422)
      const aiMod = await checkLlmModeration(text);
      if (!aiMod.allowed) {
        return res.status(422).json({
          error: aiMod.reason || 'Message blocked by AI moderation',
          category: aiMod.category,
          provider: aiMod.provider,
        });
      }

      const id = `msg-${crypto.randomUUID()}`;
      const now = new Date().toISOString();

      await db.run(
        `INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, matchId, req.user.id, req.user.name, req.user.role, text, now]
      );

      const message = {
        id,
        matchId,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        text,
        createdAt: now,
      };

      await eventBus.publish(matchId, {
        type: 'chat',
        matchId,
        message,
      });

      return res.status(201).json({
        message,
        rateLimit: { remaining: rl.remaining, limit: rl.limit },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
