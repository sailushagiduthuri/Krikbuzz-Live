import crypto from 'node:crypto';
import { Router } from 'express';
import {
  hashPassword,
  verifyPassword,
  signToken,
  sanitizeUser,
  requireAuth,
} from '../auth.js';
import { isUniqueConstraintError } from '../db/index.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createAuthRouter({ db }) {
  const router = Router();

  router.post('/signup', async (req, res, next) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const name = String(req.body?.name || '').trim();

      if (!email || !EMAIL_RE.test(email)) {
        return res.status(400).json({ error: 'Please provide a valid email address' });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters' });
      }
      if (name.length < 2 || name.length > 60) {
        return res.status(400).json({ error: 'Name must be between 2 and 60 characters' });
      }

      const existing = await db.get('SELECT id FROM users WHERE email = ?', [email]);
      if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists' });
      }

      // Security: signup always creates `fan` role — never trust client-supplied role.
      const id = `usr-${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      const passwordHash = hashPassword(password);

      await db.run(
        'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [id, email, passwordHash, name, 'fan', now]
      );

      const user = sanitizeUser({ id, email, name, role: 'fan', created_at: now });
      const token = signToken({ sub: user.id, email: user.email, role: user.role });

      return res.status(201).json({ token, user });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return res.status(409).json({ error: 'An account with this email already exists' });
      }
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      const userRow = await db.get('SELECT * FROM users WHERE email = ?', [email]);
      if (!userRow || !verifyPassword(password, userRow.password_hash)) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const user = sanitizeUser(userRow);
      const token = signToken({ sub: user.id, email: user.email, role: user.role });

      return res.json({ token, user });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth(db), (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
