import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env if present
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const toInt = (val, fallback) => {
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const config = {
  port: toInt(process.env.PORT, 3001),
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  jwtSecret:
    process.env.JWT_SECRET ||
    (process.env.NODE_ENV === 'production'
      ? (() => {
          console.warn(
            '[config] WARNING: JWT_SECRET is not set in production! Generating an ephemeral secret — tokens will reset on restart.'
          );
          return `ephemeral-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        })()
      : 'krikbuzz-live-dev-secret-change-in-production'),
  jwtExpiresInSec: toInt(process.env.JWT_EXPIRES_IN_SEC, 7 * 24 * 3600),

  // Seeded accounts
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'Admin@Krikbuzz2026!',
  adminName: process.env.ADMIN_NAME || 'Match Admin',
  demoFanEmail: (process.env.DEMO_FAN_EMAIL || 'fan@krikbuzz.live').toLowerCase(),
  demoFanPassword: process.env.DEMO_FAN_PASSWORD || 'Fan@Krikbuzz2026!',
  demoFanName: process.env.DEMO_FAN_NAME || 'Rohan Sharma',

  // Database
  databaseUrl: process.env.DATABASE_URL || '',
  sqlitePath:
    process.env.SQLITE_PATH || path.resolve(__dirname, '../../../data/krikbuzz.db'),

  // Redis (optional — G1 scaling)
  redisUrl: process.env.REDIS_URL || '',

  // Simulator
  simulatorEnabled: process.env.SIMULATOR_ENABLED !== 'false',
  simulatorIntervalMs: toInt(process.env.SIMULATOR_INTERVAL_MS, 2800),
  demoMatchOvers: toInt(process.env.DEMO_MATCH_OVERS, 6),
  inningsBreakMs: toInt(process.env.INNINGS_BREAK_MS, 10000),
  matchLoopBreakMs: toInt(process.env.MATCH_LOOP_BREAK_MS, 12000),

  // AI
  aiProvider: (process.env.AI_PROVIDER || 'auto').toLowerCase(),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
  openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
  openrouterModel:
    process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free',
  aiTimeoutMs: toInt(process.env.AI_TIMEOUT_MS, 6000),

  // Chat rate limit (5 messages per 10 seconds)
  chatRateLimitMax: toInt(process.env.CHAT_RATE_LIMIT_MAX, 5),
  chatRateLimitWindowMs: toInt(process.env.CHAT_RATE_LIMIT_WINDOW_MS, 10000),

  instanceId:
    process.env.INSTANCE_ID ||
    `kb-${process.pid}-${Math.random().toString(36).slice(2, 6)}`,
};
