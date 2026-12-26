# Krikbuzz Live — Real-Time Cricket Match Centre with AI

A mobile-first live cricket match centre built for sub-second WebSocket fan-out, lossless reconnect replay, over-by-over predictions, AI-moderated fan chat, and strictly grounded AI commentary & match Q&A.

---

## Features & Status

| Req | Feature | Status |
| --- | --- | --- |
| M1 | **Auth & Roles** (`fan` / `admin` enforced server-side, `scrypt` hashing, HMAC-SHA256 JWT, signup privilege-escalation protection) | ✅ Done |
| M2 | **Live Feed & Data Model** (sequenced deliveries, legal-ball overs, wides/no-balls, run rate, full batting/bowling scorecard) | ✅ Done |
| M3 | **Realtime WebSocket Hub** (`/ws?matchId=<id>&since=<seq>`, <1s fan-out, catch-up-and-drain reconnect replay, ping/pong keepalive) | ✅ Done |
| M4 | **Predictions & Leaderboard** (`0-5`, `6-10`, `11+`, locked on ball 1, DB UNIQUE constraint, 10/3/0 scoring, live WS leaderboard) | ✅ Done |
| M5 | **Fan Chat** (realtime WS broadcast, 5 msgs / 10s sliding-window rate limit → `429`, AI + rule-based abuse moderation → `422`) | ✅ Done |
| M6 | **AI Features** (async non-blocking 1-line ball commentary + grounded "Ask the match" with Fact Sheet, refusal guardrails & numeric verifier) | ✅ Done |
| M7 | **Product Quality** (mobile-first dark broadcast UI, bottom tabs on mobile, sticky tools on desktop, skeletons, empty/error states, ARIA & keyboard nav) | ✅ Done |
| G1 | **Redis Pub/Sub Multi-Instance Scaling** (`MemoryBus` default, auto-switches to `RedisBus` when `REDIS_URL` is set + `docker-compose.yml` with 2 instances + Nginx) | ✅ Done |
| G2 | **AI Innings Summary** (3 grounded highlights generated & broadcast when each innings ends) | ✅ Done |
| Bonus | **PWA Offline Scorecard** (`manifest.json`, `sw.js`, cached latest snapshot + offline banner) | ✅ Done |
| Bonus | **Wicket Push Notifications** (header toggle using Service Worker / browser Notification API + in-app toast alerts) | ✅ Done |
| Bonus | **Voice "Ask the match"** (Web Speech API mic input + optional read-aloud toggle) | ✅ Done |

---

## Required API & WebSocket Contract

| Endpoint | Description |
| --- | --- |
| `GET /api/health` | Returns `{ "status": "ok", ... }` |
| `POST /api/auth/signup` | `{ email, password, name }` → `{ token, user }` (always assigns `fan`) |
| `POST /api/auth/login` | `{ email, password }` → `{ token, user }` |
| `GET /api/matches` | Lists matches with live scoreboard snapshots |
| `GET /api/matches/:id/balls?since=<seq>` | Returns `{ balls: [...] }` strictly after `seq` in ascending order |
| `WS /ws?matchId=<id>&since=<seq>` | Replays missed balls in order, then streams live `{ type: "ball", seq, ... }` |
| `POST /api/matches/:id/predictions` | Auth required. `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) |
| `GET /api/matches/:id/leaderboard` | Ranked fan leaderboard |
| `POST /api/matches/:id/chat` | Auth required. `{ text }` (rate limit `429`, moderation `422`) |
| `POST /api/matches/:id/ask` | `{ question }` → `{ answer, grounded, refused, provider, sources }` |
| `POST /api/matches/:id/simulate` | **Admin only** (`401` unauth, `403` fan). Triggers a delivery (optional override) |

Additional helper endpoints: `GET /api/auth/me`, `GET /api/matches/:id`, `GET /api/matches/:id/scoreboard`, `GET /api/matches/:id/summaries`, `GET /api/matches/:id/predictions/me`, `GET /api/matches/:id/chat`.

---

## Test Logins (Seeded Idempotently on Boot)

| Role | Email | Password |
| --- | --- | --- |
| **Fan** | `fan@krikbuzz.live` | `Fan@Krikbuzz2026!` |
| **Admin** | `admin@krikbuzz.live` | `Admin@Krikbuzz2026!` |

> You can also create a fresh `fan` account anytime via the **Sign Up** tab or `POST /api/auth/signup`.

---

## Local Setup

### Prerequisites
- Node.js `>= 22.13.0` (uses built-in `node:sqlite` for zero-config local persistence — tested on Node 24)
- Optional: PostgreSQL (`DATABASE_URL`), Redis (`REDIS_URL`), and an LLM API key (`GEMINI_API_KEY`, `GROQ_API_KEY`, or `OPENROUTER_API_KEY`)

### 1. Install dependencies
```bash
npm run install:all
```

### 2. Configure environment
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Everything works out of the box with zero external API keys (SQLite + MemoryBus + grounded deterministic AI fallback). Add `GEMINI_API_KEY`, `GROQ_API_KEY`, or `OPENROUTER_API_KEY` to enable live LLM generation with automatic numeric grounding verification.

### 3. Build & run (single-origin production mode)
```bash
npm run build
npm start
```
Open `http://localhost:3001`.

### Or run in development mode (hot reload)
```bash
# Terminal 1 (API + WebSocket + Demo Simulator on :3001)
npm run dev:server

# Terminal 2 (Vite dev server on :5173, proxies /api and /ws)
npm run dev:client
```

### 4. Run 2-instance scaled stack with Redis Pub/Sub (G1)
```bash
docker compose up --build
```
Open `http://localhost:8080` — Nginx load-balances across `api-1` and `api-2`, while Redis Pub/Sub fans out every ball and chat message to clients connected to either instance.

---

## Testing & Verification

```bash
# Unit tests (cricket engine, overs, extras, prediction scoring, moderation, AI grounding)
npm test

# Integration contract tests (auth/roles, replay, locking, scoring, 429/422, ask, simulate)
npm run test:contract

# Run all tests
npm run test:all

# 50-client WebSocket fan-out latency test (<1s SLA)
node scripts/load-test.js http://localhost:3001 50
```

---

## AI Usage Log

- **LLM Adapter** (`server/src/services/ai.js`): Supports Google Gemini (`gemini-2.0-flash`), Groq (`llama-3.3-70b-versatile`), and OpenRouter, with strict timeouts and zero-crash fallback to deterministic grounded generators when no key is configured or a request fails.
- **Ball Commentary** (`server/src/services/commentary.js`): Runs asynchronously *after* the live ball is broadcast so the feed is never blocked. Prompts pass only structured ball facts, and `verifyNumericGrounding` rejects any hallucinated numbers.
- **Ask the Match** (`server/src/services/askMatch.js`): Builds an authoritative JSON Match Fact Sheet directly from stored SQL balls. Hard refusal guardrails reject out-of-scope questions (weather, ball speed, career stats, predictions), and numeric verification prevents inventing stats.
- **Chat Moderation** (`server/src/services/moderation.js`): Combines a deterministic safety net (slurs, threats, harassment, spam, multilingual abuse) with an optional LLM moderation pass. Abusive messages are blocked with HTTP `422`.
- **Innings Summary** (`server/src/services/inningsSummary.js`): Generates 3 grounded highlights when each innings completes (G2).
- **Development Assistance**: Used an AI coding assistant to help scaffold, iterate on components/tests, and refine documentation; all code paths, data models, replay logic, and guardrails were reviewed and verified with automated unit/contract tests.
