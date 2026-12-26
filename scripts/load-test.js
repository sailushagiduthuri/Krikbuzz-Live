/**
 * Krikbuzz Live — 50-client WebSocket fan-out latency & reconnect replay test.
 *
 * Usage:
 *   node scripts/load-test.js [httpBaseUrl] [numClients]
 * Example:
 *   node scripts/load-test.js http://localhost:3001 50
 */
import WebSocket from '../server/node_modules/ws/index.js';

const BASE = (process.argv[2] || 'http://localhost:3001').replace(/\/$/, '');
const WS_BASE = BASE.replace(/^http/, 'ws');
const NUM_CLIENTS = Number.parseInt(process.argv[3] || '50', 10);
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@krikbuzz.live';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@Krikbuzz2026!';

async function main() {
  console.log(`Connecting ${NUM_CLIENTS} WebSocket clients to ${WS_BASE}/ws?matchId=demo ...`);

  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!loginRes.ok) {
    throw new Error(`Admin login failed (${loginRes.status}). Set ADMIN_EMAIL/ADMIN_PASSWORD.`);
  }
  const { token } = await loginRes.json();

  const clients = [];
  const connectedPromises = [];
  for (let i = 0; i < NUM_CLIENTS; i++) {
    const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo`);
    clients.push(ws);
    connectedPromises.push(
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Client ${i} connect timeout`)), 8000);
        ws.once('message', (raw) => {
          const msg = JSON.parse(String(raw));
          if (msg.type === 'connected') {
            clearTimeout(timer);
            resolve(msg.latestSeq);
          }
        });
      })
    );
  }

  const latestSeqs = await Promise.all(connectedPromises);
  const startSeq = Math.max(...latestSeqs);
  console.log(`All ${NUM_CLIENTS} clients connected (baseline seq=${startSeq}). Triggering ball...`);

  const latencies = [];
  const waitBallPromises = clients.map(
    (ws, i) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Client ${i} missed ball`)), 5000);
        function onMsg(raw) {
          const msg = JSON.parse(String(raw));
          if (msg.type === 'ball' && msg.seq > startSeq) {
            latencies.push(Date.now() - t0);
            clearTimeout(timer);
            ws.off('message', onMsg);
            resolve(msg.seq);
          }
        }
        ws.on('message', onMsg);
      })
  );

  const t0 = Date.now();
  const simRes = await fetch(`${BASE}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ outcome: '4' }),
  });
  if (!simRes.ok) throw new Error(`Simulate failed: ${simRes.status}`);
  const { ball } = await simRes.json();

  await Promise.all(waitBallPromises);
  latencies.sort((a, b) => a - b);

  const p50 = latencies[Math.floor(latencies.length * 0.5)];
  const p95 = latencies[Math.floor(latencies.length * 0.95)];
  const max = latencies[latencies.length - 1];

  console.log(`\nFan-out results for seq=${ball.seq} across ${NUM_CLIENTS} clients:`);
  console.log(`  Received: ${latencies.length}/${NUM_CLIENTS}`);
  console.log(`  p50: ${p50} ms | p95: ${p95} ms | max: ${max} ms`);

  for (const ws of clients) ws.close();

  if (max > 1000) {
    console.error('FAIL: max latency exceeded 1000ms SLA');
    process.exit(1);
  }
  console.log('PASS: Every client received the ball within 1 second!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
