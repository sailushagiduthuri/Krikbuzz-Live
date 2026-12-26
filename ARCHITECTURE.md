# Krikbuzz Live — Architecture & Design Decisions

## 1. System Architecture

```mermaid
flowchart TB
  subgraph Clients["Web & Mobile Clients (React + Vite + PWA)"]
    C1["Fan Phone (WS + Offline SW)"]
    C2["Admin Browser (Simulate Bar)"]
    C50["50+ Concurrent Fans"]
  end

  LB["Nginx / Cloud Ingress (HTTP + WS Upgrade)"]

  subgraph Cluster["Stateless Node.js API & WS Hub (G1 Scalable)"]
    API1["api-1 (Express + wsHub + Demo Simulator)"]
    API2["api-2 (Express + wsHub)"]
  end

  REDIS["Redis Pub/Sub & Sliding-Window Rate Limiter"]
  DB["Persistent SQL DB (SQLite dev / PostgreSQL prod)"]
  LLM["LLM Provider (Gemini / Groq / OpenRouter) + Grounded Fallback"]

  C1 & C2 & C50 <-->|REST /api/* & WS /ws?matchId&since| LB
  LB <--> API1
  LB <--> API2
  API1 <-->|publish / psubscribe| REDIS
  API2 <-->|publish / psubscribe| REDIS
  API1 --> DB
  API2 --> DB
  API1 -.->|async commentary, Q&A, mod, G2 summary| LLM
  API2 -.->|async Q&A, moderation| LLM
```

---

## 2. Data Model

All entities live in a single relational schema shared identically by SQLite (`node:sqlite`, zero-config default) and PostgreSQL (`pg`, enabled via `DATABASE_URL`):

- **`users`**: `id`, `email (UNIQUE)`, `password_hash (scrypt:salt:hash)`, `name`, `role ('fan'|'admin')`, `created_at`
- **`matches`**: `id`, `title`, `short_title`, `venue`, `format`, `overs_limit`, `team_a_json`, `team_b_json`, `batting_first`, `status ('live'|'innings_break'|'completed')`, `cycle`, `innings`, `last_seq`, `target`, `winner`, `result_text`, `is_demo`
- **`balls`**: `id`, `match_id (FK)`, `seq`, `cycle`, `innings`, `over_number`, `ball_in_over`, `batter`, `non_striker`, `bowler`, `runs_off_bat`, `extra_runs`, `total_runs`, `extra_type`, `is_legal`, `is_wicket`, `wicket_kind`, `dismissed_batter`, `fielder`, `label`, `scoreboard_json`, `commentary`, `commentary_provider`, `created_at`
  - **Constraint**: `UNIQUE (match_id, seq)`
  - **Indexes**: `(match_id, seq)` for instant replay queries, `(match_id, cycle, innings, seq)` for scorecard reconstruction.
- **`predictions`**: `id`, `match_id`, `user_id`, `user_name`, `cycle`, `innings`, `over_number`, `bucket ('0-5'|'6-10'|'11+')`, `status ('pending'|'scored')`, `actual_runs`, `actual_bucket`, `points`, `created_at`, `scored_at`
  - **Constraint**: `UNIQUE (match_id, user_id, cycle, innings, over_number)` prevents double predictions even under concurrent requests.
- **`chat_messages`**: `id`, `match_id`, `user_id`, `user_name`, `user_role`, `text`, `created_at`
- **`innings_summaries`** (G2): `id`, `match_id`, `cycle`, `innings`, `batting_team`, `runs`, `wickets`, `overs`, `headline`, `highlights_json`, `provider`, `created_at`

### Monotonic `seq` Across Forever-Looping Demo Matches
When the `demo` match completes both innings, it pauses briefly so fans can read the result and innings summaries, then increments `cycle` (`1 → 2 → 3...`) and resets innings/scoreboard **without resetting `last_seq`**.
- `seq` strictly increases forever (`1, 2, 3, ..., 75, 76, ...`), so a client watching continuously or reconnecting with `since=72` never hits sequence collisions or empty replays.
- Old cycles beyond the last 2 are pruned so storage stays bounded.

---

## 3. Walkthrough Deep-Dives

### A. How a Reconnecting Fan Never Misses (or Duplicates) a Ball
We implement a **catch-up-and-drain** protocol in `server/src/services/wsHub.js`:
1. The React client tracks `lastSeqRef` for every received ball and reconnects with exponential backoff to `/ws?matchId=<id>&since=<lastSeq>`.
2. On connection, the server puts that socket into `replaying = true` mode with a per-socket FIFO `queue`.
3. Any live ball published during the DB replay read is pushed into `client.queue` instead of being sent out of order.
4. The server queries `SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC` and sends every missed ball in ascending order, advancing `client.lastSeq`.
5. Once DB replay completes, the server flips `replaying = false` and drains `client.queue`, skipping any event where `event.seq <= client.lastSeq` (deduplication).
6. Finally, the server sends `replay_complete` so the client refreshes the full scorecard snapshot.

Result: **zero missed balls, zero duplicates, strictly ordered delivery** even when a new ball lands mid-reconnect.

### B. How We Stop the AI from Inventing Stats
Three layers of defense in `server/src/services/askMatch.js`, `commentary.js`, and `ai.js`:
1. **Pre-LLM Refusal Guardrail**: Questions outside stored match data (weather, ball speed, crowd size, TV viewership, umpires, career stats, future predictions) are immediately refused before calling the LLM.
2. **Authoritative Fact Sheet**: The LLM never sees free-form context or guesses — it receives ONLY a structured JSON Fact Sheet computed directly from SQL ball rows (runs, wickets, overs, strike rates, economy, extras, fall of wickets, over summaries).
3. **Post-LLM Numeric Grounding Verifier**: `verifyNumericGrounding()` extracts every integer/decimal token from the LLM's output and verifies that it exists in the serialized Fact Sheet JSON. If even a single ungrounded number appears, the LLM response is discarded and replaced with a deterministic SQL-computed answer template.

And for live commentary (M6a), generation runs **asynchronously after the ball event is already published**, so slow LLM latency never delays the <1s live scoreboard!

### C. What Breaks First at 100,000 Concurrent Fans?
Bottlenecks ordered from first to fail, with how we'd fix each:
1. **Single Node.js Process Event Loop & Memory (~10k–25k WS sockets)**: TLS termination, JSON serialization repeated 100,000 times, and per-socket buffers saturate one CPU core.
   - *Fix*: Serialize the ball payload **once** per match broadcast (already done in `wsHub.js`!), run a fleet of stateless WS gateways horizontally behind Redis Pub/Sub (or NATS/Kafka), and shard rooms by `matchId`.
2. **Database Read Storm on Reconnect ("Thundering Herd")**: If a cell tower drops and 20,000 fans reconnect at once with `?since=<seq>`, querying the primary SQL DB directly kills connection pools.
   - *Fix*: Keep the last 500 balls per match in a **Redis ring buffer / Sorted Set** (`ZRANGEBYSCORE match:balls:<id> (since +inf`) so 99.9% of reconnect replays hit RAM in <1ms and never touch Postgres.
3. **SQLite Write Lock / Single Postgres Connection Pool**: SQLite allows only one writer at a time.
   - *Fix*: Switch to managed PostgreSQL (`DATABASE_URL` already supported!) with read replicas and connection pooling (PgBouncer) for reads, plus async batching for chat persistence.
4. **LLM Rate Limits & Cost for Commentary / Moderation**: Moderating thousands of chat msgs/sec through an external LLM API hits rate limits instantly.
   - *Fix*: Keep the fast deterministic pre-filter on the hot path, cache identical recent messages, and batch/async-sample borderline messages; commentary is generated **once per ball** regardless of viewer count (fan-out scales O(1) LLM calls per ball!).
5. **Client-Side Broadcast Storms (Chat & Leaderboard)**: Broadcasting every single leaderboard recomputation on every chat/prediction to 100k fans multiplies egress.
   - *Fix*: Throttle leaderboard broadcasts (e.g., max once every 2–3 seconds or on over completion), paginate/sample high-velocity chat rooms, and serve static assets/cached scoreboards via CDN edge.

---

## 4. Key Trade-offs

| Decision | Trade-off Chosen | Why |
| --- | --- | --- |
| **Built-in SQLite default + Postgres adapter** | Dual-dialect SQL layer | Zero-config instant local run & tests with no external services, yet production-ready on Neon/Supabase/RDS Postgres via `DATABASE_URL`. |
| **Single-origin server** | Express serves `client/dist`, `/api`, and `/ws` | Zero CORS issues, single deploy URL for both UI and automated contract tests; optional `VITE_API_URL`/`VITE_WS_URL` still allow split hosting. |
| **Async commentary over WebSocket** | Ball appears first, commentary arrives ~50–500ms later | Guarantees sub-second score delivery even if the LLM provider takes 3 seconds or is down. |
| **Deterministic fallback + guardrails** | Slightly less playful phrasing when no LLM key is set | Guarantees 100% uptime, zero hallucinated numbers, and working HTTP 422 moderation in every environment. |
| **T6 demo format (`6` overs/innings)** | Shorter than a 20-over match | Evaluators and fans can experience full overs completing, prediction scoring, innings breaks, and G2 AI innings summaries within ~90 seconds. Configurable via `DEMO_MATCH_OVERS`. |
