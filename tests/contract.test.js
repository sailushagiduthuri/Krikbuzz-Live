import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from '../server/node_modules/ws/index.js';
import { createServerApp } from '../server/src/index.js';
import { config } from '../server/src/config.js';

function waitForJsonMessage(ws, predicate, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.removeListener('message', onMsg);
      reject(new Error('Timed out waiting for WS message'));
    }, timeoutMs);
    function onMsg(raw) {
      const data = JSON.parse(String(raw));
      if (predicate(data)) {
        clearTimeout(timer);
        ws.removeListener('message', onMsg);
        resolve(data);
      }
    }
    ws.on('message', onMsg);
  });
}

test('full API & WebSocket contract suite', async (t) => {
  const appObj = await createServerApp({
    db: { sqlitePath: ':memory:' },
    simulatorEnabled: false,
  });

  await new Promise((resolve) => appObj.server.listen(0, '127.0.0.1', resolve));
  const { port } = appObj.server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  t.after(async () => {
    await appObj.close();
  });

  const api = async (path, opts = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        ...(opts.headers || {}),
      },
    });
    const body = await res.json();
    return { status: res.status, body };
  };

  // 1) Health check
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'ok');

  // 2) Auth: signup (forced fan role) & login
  const signup = await api('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({
      email: 'alice@example.com',
      password: 'Password123!',
      name: 'Alice Fan',
      role: 'admin', // attempt privilege escalation — must be ignored!
    }),
  });
  assert.equal(signup.status, 201);
  assert.ok(signup.body.token);
  assert.equal(signup.body.user.role, 'fan');
  const fanToken = signup.body.token;

  const fanLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'alice@example.com', password: 'Password123!' }),
  });
  assert.equal(fanLogin.status, 200);
  assert.ok(fanLogin.body.token);

  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: config.adminEmail,
      password: config.adminPassword,
    }),
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.body.user.role, 'admin');
  const adminToken = adminLogin.body.token;

  // 3) Matches list
  const matches = await api('/api/matches');
  assert.equal(matches.status, 200);
  assert.ok(matches.body.matches.some((m) => m.id === 'demo'));

  // 4) Admin-only simulate enforcement
  const unauthSim = await api('/api/matches/demo/simulate', { method: 'POST', body: '{}' });
  assert.equal(unauthSim.status, 401);

  const fanSim = await api('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: '{}',
  });
  assert.equal(fanSim.status, 403);

  // 5) Prediction placed BEFORE over 1 starts -> allowed; duplicate -> 409
  const pred1 = await api('/api/matches/demo/predictions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
  });
  assert.equal(pred1.status, 201);

  const dupPred = await api('/api/matches/demo/predictions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 1, bucket: '0-5' }),
  });
  assert.equal(dupPred.status, 409);

  // 6) Live WebSocket fan-out & replay
  const wsLive = new WebSocket(`${wsUrl}?matchId=demo`);
  await waitForJsonMessage(wsLive, (m) => m.type === 'connected');

  const liveBallPromise = waitForJsonMessage(wsLive, (m) => m.type === 'ball' && m.seq === 1);
  const sim1 = await api('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ outcome: '4' }),
  });
  assert.equal(sim1.status, 200);
  assert.equal(sim1.body.ball.seq, 1);

  const liveBall = await liveBallPromise;
  assert.equal(liveBall.type, 'ball');
  assert.equal(liveBall.seq, 1);

  // Over 1 is now LOCKED after ball 1
  const lockedPred = await api('/api/matches/demo/predictions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 1, bucket: '0-5' }),
  });
  assert.equal(lockedPred.status, 409);

  // Simulate balls 2..6 (exact runs = 4 + 1 + 1 + 1 + 1 + 0 = 8 -> bucket '6-10' -> 10 pts!)
  const outcomes = ['1', '1', '1', '1', '0'];
  for (const out of outcomes) {
    const r = await api('/api/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ outcome: out }),
    });
    assert.equal(r.status, 200);
  }

  // Wait briefly for async prediction scoring
  await new Promise((r) => setTimeout(r, 100));

  const lb = await api('/api/matches/demo/leaderboard');
  assert.equal(lb.status, 200);
  assert.equal(lb.body.leaderboard.length, 1);
  assert.equal(lb.body.leaderboard[0].points, 10);
  assert.equal(lb.body.leaderboard[0].exactHits, 1);

  // 7) HTTP replay API /balls?since=2 returns balls 3,4,5,6 in order
  const missedHttp = await api('/api/matches/demo/balls?since=2');
  assert.equal(missedHttp.status, 200);
  assert.deepEqual(
    missedHttp.body.balls.map((b) => b.seq),
    [3, 4, 5, 6]
  );

  // 8) WebSocket replay ?matchId=demo&since=2 delivers 3,4,5,6 in order before replay_complete
  const wsReplay = new WebSocket(`${wsUrl}?matchId=demo&since=2`);
  const replayedSeqs = [];
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Replay timeout')), 4000);
    wsReplay.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      if (m.type === 'ball') replayedSeqs.push(m.seq);
      if (m.type === 'replay_complete') {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  assert.deepEqual(replayedSeqs, [3, 4, 5, 6]);
  wsLive.close();
  wsReplay.close();

  // 9) Ask the match: grounded answer + refusal
  const askScore = await api('/api/matches/demo/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'Who is the top scorer?' }),
  });
  assert.equal(askScore.status, 200);
  assert.ok(askScore.body.answer.length > 0);
  assert.equal(askScore.body.refused, false);

  const askWeather = await api('/api/matches/demo/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'What is the weather forecast?' }),
  });
  assert.equal(askWeather.status, 200);
  assert.equal(askWeather.body.refused, true);

  // 10) Chat: AI moderation returns 422 on abuse
  const toxicChat = await api('/api/matches/demo/chat', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ text: 'shut up you fucking idiot' }),
  });
  assert.equal(toxicChat.status, 422);

  // 11) Chat: Rate limit 5 messages per 10 seconds -> 6th returns 429
  for (let i = 1; i <= 5; i++) {
    const ok = await api('/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: `Great shot number ${i}!` }),
    });
    assert.equal(ok.status, 201, `Message ${i} should succeed`);
  }
  const rateLimited = await api('/api/matches/demo/chat', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ text: 'Message 6 should be rate limited' }),
  });
  assert.equal(rateLimited.status, 429);
});
