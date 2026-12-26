const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';
const CACHE_PREFIX = 'krikbuzz_cache_';

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAuthSession(token, user) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch {
    // ignore storage errors
  }
}

export function cacheMatchSnapshot(matchId, data) {
  try {
    localStorage.setItem(
      `${CACHE_PREFIX}${matchId}`,
      JSON.stringify({ ...data, cachedAt: new Date().toISOString() })
    );
  } catch {
    // ignore quota errors
  }
}

export function loadCachedMatchSnapshot(matchId) {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${matchId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  health: () => request('/api/health'),
  signup: (payload) =>
    request('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => request('/api/auth/me'),

  listMatches: () => request('/api/matches'),
  getMatch: (id) => request(`/api/matches/${encodeURIComponent(id)}`),
  getBalls: (id, since = 0) =>
    request(`/api/matches/${encodeURIComponent(id)}/balls?since=${since}`),
  getLeaderboard: (id) =>
    request(`/api/matches/${encodeURIComponent(id)}/leaderboard`),
  getMyPredictions: (id) =>
    request(`/api/matches/${encodeURIComponent(id)}/predictions/me`),
  placePrediction: (id, payload) =>
    request(`/api/matches/${encodeURIComponent(id)}/predictions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getChat: (id, limit = 50) =>
    request(`/api/matches/${encodeURIComponent(id)}/chat?limit=${limit}`),
  sendChat: (id, text) =>
    request(`/api/matches/${encodeURIComponent(id)}/chat`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  askMatch: (id, question) =>
    request(`/api/matches/${encodeURIComponent(id)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  simulate: (id, override = {}) =>
    request(`/api/matches/${encodeURIComponent(id)}/simulate`, {
      method: 'POST',
      body: JSON.stringify(override),
    }),
};

export function buildWsUrl(matchId, sinceSeq) {
  const configured = import.meta.env.VITE_WS_URL;
  let base;
  if (configured) {
    base = configured.replace(/\/$/, '');
  } else {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    base = `${proto}//${window.location.host}/ws`;
  }
  const params = new URLSearchParams({ matchId });
  if (Number.isFinite(sinceSeq) && sinceSeq >= 0) {
    params.set('since', String(sinceSeq));
  }
  return `${base}?${params.toString()}`;
}
