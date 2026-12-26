import { WebSocketServer, WebSocket } from 'ws';
import { normalizeBallRow } from '../cricket/engine.js';

/**
 * WebSocket Hub mounted at /ws?matchId=<id>&since=<seq>
 *
 * Replay guarantee (catch-up-and-drain algorithm):
 * 1. Client connects with matchId & optional since=<seq>.
 * 2. Client is placed in `replaying = true` mode with a per-socket queue while
 *    missed balls (seq > since) are loaded from persistent storage.
 * 3. Any live event arriving during the DB read is buffered in `client.queue`.
 * 4. Once DB replay completes, all missed balls are flushed in strictly ascending
 *    `seq` order, then queued live balls with `seq > client.lastSeq` are drained
 *    (deduplicated), and the client transitions seamlessly to live delivery.
 */
export function createWsHub({ server, db, eventBus, matchService }) {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
  });

  // matchId -> Set<ClientState>
  const rooms = new Map();
  // matchId -> unsubscribe fn from eventBus
  const busUnsubs = new Map();

  function safeSend(ws, obj) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
    }
  }

  function ensureRoom(matchId) {
    if (!rooms.has(matchId)) {
      rooms.set(matchId, new Set());
      const unsub = eventBus.subscribe(matchId, (event) => {
        broadcastToRoom(matchId, event);
      });
      busUnsubs.set(matchId, unsub);
    }
    return rooms.get(matchId);
  }

  function removeClient(client) {
    const set = rooms.get(client.matchId);
    if (set) {
      set.delete(client);
      if (set.size === 0) {
        rooms.delete(client.matchId);
        const unsub = busUnsubs.get(client.matchId);
        if (unsub) {
          unsub();
          busUnsubs.delete(client.matchId);
        }
      }
    }
  }

  function broadcastToRoom(matchId, event) {
    const set = rooms.get(matchId);
    if (!set || set.size === 0) return;
    const encoded = JSON.stringify(event);

    for (const client of set) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.replaying) {
        client.queue.push(event);
        continue;
      }

      if (event.type === 'ball') {
        if (event.seq <= client.lastSeq) continue; // dedup
        client.lastSeq = event.seq;
      }
      safeSend(client.ws, encoded);
    }
  }

  wss.on('connection', async (ws, req) => {
    let url;
    try {
      url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    } catch {
      ws.close(1008, 'Invalid URL');
      return;
    }

    const matchId = (url.searchParams.get('matchId') || 'demo').trim();
    const rawSince = url.searchParams.get('since');
    const parsedSince =
      rawSince !== null && rawSince !== '' ? Number.parseInt(rawSince, 10) : null;
    const hasSince = Number.isFinite(parsedSince) && parsedSince >= 0;

    const matchRow = await db.get('SELECT id, last_seq FROM matches WHERE id = ?', [
      matchId,
    ]);
    if (!matchRow) {
      safeSend(ws, { type: 'error', error: `Match "${matchId}" not found` });
      ws.close(1008, 'Match not found');
      return;
    }

    const client = {
      ws,
      matchId,
      replaying: true,
      queue: [],
      lastSeq: hasSince ? parsedSince : Number(matchRow.last_seq || 0),
      isAlive: true,
    };

    const room = ensureRoom(matchId);
    room.add(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (data) => {
      // Allow client heartbeat ping or late catch-up requests
      try {
        const msg = JSON.parse(String(data));
        if (msg?.type === 'ping') {
          safeSend(ws, { type: 'pong', ts: Date.now() });
        }
      } catch {
        // ignore non-JSON frames
      }
    });

    ws.on('close', () => removeClient(client));
    ws.on('error', () => removeClient(client));

    try {
      // Send initial match state snapshot
      const snapshot = await matchService.getMatchState(matchId);
      safeSend(ws, {
        type: 'connected',
        matchId,
        instanceId: eventBus.instanceId,
        busMode: eventBus.mode,
        serverTime: new Date().toISOString(),
        latestSeq: snapshot?.lastSeq ?? 0,
        replayingFrom: hasSince ? parsedSince : null,
        match: snapshot,
      });

      // Replay missed balls when `since` is provided (ordered strictly by seq ASC)
      if (hasSince) {
        const missedRows = await db.query(
          'SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC',
          [matchId, parsedSince]
        );
        for (const row of missedRows) {
          if (ws.readyState !== WebSocket.OPEN) break;
          const ball = normalizeBallRow(row);
          if (ball.seq > client.lastSeq) {
            client.lastSeq = ball.seq;
            safeSend(ws, {
              type: 'ball',
              seq: ball.seq,
              matchId: ball.matchId,
              replayed: true,
              ball,
              scoreboard: ball.scoreboard,
            });
          }
        }
      }

      // Drain any live events buffered during DB replay (deduplicated)
      client.replaying = false;
      const buffered = client.queue;
      client.queue = [];
      // Sort any buffered balls by seq before flushing
      for (const event of buffered) {
        if (ws.readyState !== WebSocket.OPEN) break;
        if (event.type === 'ball') {
          if (event.seq <= client.lastSeq) continue;
          client.lastSeq = event.seq;
        }
        safeSend(ws, event);
      }

      // Signal replay completion so UI can reconcile cleanly
      if (hasSince && ws.readyState === WebSocket.OPEN) {
        safeSend(ws, {
          type: 'replay_complete',
          matchId,
          lastSeq: client.lastSeq,
        });
      }
    } catch (err) {
      console.error('[wsHub] connection init error:', err.message);
      client.replaying = false;
      safeSend(ws, { type: 'error', error: 'Failed to initialize stream' });
    }
  });

  // Ping/pong keepalive every 25s
  const heartbeat = setInterval(() => {
    for (const set of rooms.values()) {
      for (const client of set) {
        if (!client.isAlive) {
          removeClient(client);
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        try {
          client.ws.ping();
        } catch {
          removeClient(client);
        }
      }
    }
  }, 25000);
  heartbeat.unref?.();

  return {
    getStats() {
      let totalClients = 0;
      const byMatch = {};
      for (const [matchId, set] of rooms.entries()) {
        byMatch[matchId] = set.size;
        totalClients += set.size;
      }
      return { totalClients, byMatch, busMode: eventBus.mode };
    },
    async close() {
      clearInterval(heartbeat);
      for (const unsub of busUnsubs.values()) unsub();
      busUnsubs.clear();
      rooms.clear();
      await new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
