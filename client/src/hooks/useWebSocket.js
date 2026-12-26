import { useEffect, useRef, useState } from 'react';
import { buildWsUrl } from '../api.js';

/**
 * Reconnecting WebSocket hook that tracks `lastSeq` and requests exact replay
 * via `/ws?matchId=<id>&since=<lastSeq>` whenever the network reconnects.
 */
export function useWebSocket(matchId, onEvent) {
  const [status, setStatus] = useState('connecting'); // connecting | live | reconnecting | offline
  const [replayedCount, setReplayedCount] = useState(0);
  const [meta, setMeta] = useState(null);

  const lastSeqRef = useRef(0);
  const onEventRef = useRef(onEvent);
  const reconnectTimerRef = useRef(null);
  const attemptsRef = useRef(0);
  const manualCloseRef = useRef(false);
  const seenBallSeqRef = useRef(new Set());

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  // Reset per-match sequence tracking when switching matches
  useEffect(() => {
    lastSeqRef.current = 0;
    seenBallSeqRef.current = new Set();
    attemptsRef.current = 0;
    setReplayedCount(0);
  }, [matchId]);

  useEffect(() => {
    if (!matchId) return;
    manualCloseRef.current = false;
    let ws = null;
    let pingTimer = null;

    function connect() {
      if (manualCloseRef.current) return;
      const isReconnect = attemptsRef.current > 0;
      setStatus(isReconnect ? 'reconnecting' : 'connecting');

      const sinceParam = lastSeqRef.current > 0 ? lastSeqRef.current : undefined;
      const url = buildWsUrl(matchId, sinceParam);

      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        attemptsRef.current = 0;
        setStatus('live');
        pingTimer = setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20000);
      };

      ws.onmessage = (event) => {
        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        if (data.type === 'connected') {
          setMeta({
            instanceId: data.instanceId,
            busMode: data.busMode,
            latestSeq: data.latestSeq,
          });
          if (data.latestSeq && lastSeqRef.current === 0) {
            lastSeqRef.current = data.latestSeq;
          }
        }

        if (data.type === 'ball') {
          if (seenBallSeqRef.current.has(data.seq)) {
            return; // client-side belt-and-suspenders dedup
          }
          seenBallSeqRef.current.add(data.seq);
          if (data.seq > lastSeqRef.current) {
            lastSeqRef.current = data.seq;
          }
          if (data.replayed) {
            setReplayedCount((c) => c + 1);
          }
        }

        onEventRef.current?.(data);
      };

      ws.onclose = () => {
        if (pingTimer) clearInterval(pingTimer);
        if (manualCloseRef.current) return;
        setStatus(navigator.onLine ? 'reconnecting' : 'offline');
        scheduleReconnect();
      };

      ws.onerror = () => {
        // close event will handle reconnect
      };
    }

    function scheduleReconnect() {
      if (manualCloseRef.current) return;
      attemptsRef.current += 1;
      const delay = Math.min(8000, 600 * Math.pow(1.6, Math.min(attemptsRef.current, 6)));
      reconnectTimerRef.current = setTimeout(connect, delay);
    }

    const handleOnline = () => {
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        connect();
      }
    };
    const handleOffline = () => {
      setStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      manualCloseRef.current = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (pingTimer) clearInterval(pingTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (ws && ws.readyState <= WebSocket.OPEN) {
        ws.close();
      }
    };
  }, [matchId]);

  const seedLastSeq = (seq) => {
    if (Number.isFinite(seq) && seq > lastSeqRef.current) {
      lastSeqRef.current = seq;
    }
  };

  return { status, replayedCount, meta, seedLastSeq };
}
