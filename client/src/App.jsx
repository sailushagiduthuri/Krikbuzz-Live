import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  MessageSquare,
  Sparkles,
  Target,
  Trophy,
  RefreshCw,
} from 'lucide-react';
import {
  api,
  cacheMatchSnapshot,
  getStoredToken,
  getStoredUser,
  loadCachedMatchSnapshot,
  setAuthSession,
} from './api.js';
import { useWebSocket } from './hooks/useWebSocket.js';
import { useNotifications } from './hooks/useNotifications.js';
import { Header } from './components/Header.jsx';
import { Scoreboard } from './components/Scoreboard.jsx';
import { BallFeed } from './components/BallFeed.jsx';
import { InningsSummaryBanner } from './components/InningsSummaryBanner.jsx';
import { AdminSimulateBar } from './components/AdminSimulateBar.jsx';
import { PredictionsPanel } from './components/PredictionsPanel.jsx';
import { LeaderboardPanel } from './components/LeaderboardPanel.jsx';
import { ChatPanel } from './components/ChatPanel.jsx';
import { AskPanel } from './components/AskPanel.jsx';
import { ScorecardModal } from './components/ScorecardModal.jsx';
import { AuthModal } from './components/AuthModal.jsx';
import { ToastStack } from './components/Toast.jsx';

const SIDE_TABS = [
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'ranks', label: 'Ranks', icon: Trophy },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Sparkles },
];

const MOBILE_TABS = [
  { id: 'live', label: 'Live', icon: Activity },
  ...SIDE_TABS,
];

export default function App() {
  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState('demo');
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isOfflineCache, setIsOfflineCache] = useState(false);

  const [user, setUser] = useState(() => getStoredUser());
  const [authOpen, setAuthOpen] = useState(false);
  const [scorecardOpen, setScorecardOpen] = useState(false);

  const [sideTab, setSideTab] = useState('predict');
  const [mobileTab, setMobileTab] = useState('live');
  const [toasts, setToasts] = useState([]);

  const notifications = useNotifications();

  const pushToast = useCallback((toast) => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, ...toast }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, toast.kind === 'wicket' ? 5000 : 3500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((x) => x.id !== id));
  }, []);

  // Validate stored auth token once on boot
  useEffect(() => {
    if (!getStoredToken()) return;
    api
      .me()
      .then((res) => {
        setUser(res.user);
        setAuthSession(getStoredToken(), res.user);
      })
      .catch((err) => {
        if (err.status === 401) {
          setAuthSession('', null);
          setUser(null);
        }
      });
  }, []);

  const loadMatchBundle = useCallback(async (matchId) => {
    setLoading(true);
    setError('');
    try {
      const [listRes, detailRes, ballsRes, lbRes, chatRes] = await Promise.all([
        api.listMatches(),
        api.getMatch(matchId),
        api.getBalls(matchId, 0),
        api.getLeaderboard(matchId),
        api.getChat(matchId, 50),
      ]);
      setMatches(listRes.matches || []);
      setMatch(detailRes.match);
      setSummaries(detailRes.summaries || []);
      setBalls(ballsRes.balls || []);
      setLeaderboard(lbRes.leaderboard || []);
      setChatMessages(chatRes.messages || []);
      setIsOfflineCache(false);

      cacheMatchSnapshot(matchId, {
        match: detailRes.match,
        summaries: detailRes.summaries || [],
        balls: (ballsRes.balls || []).slice(-30),
      });

      if (getStoredToken()) {
        api
          .getMyPredictions(matchId)
          .then((r) => setMyPredictions(r.predictions || []))
          .catch(() => {});
      } else {
        setMyPredictions([]);
      }

      return detailRes.match?.lastSeq || 0;
    } catch (err) {
      const cached = loadCachedMatchSnapshot(matchId);
      if (cached?.match) {
        setMatch(cached.match);
        setSummaries(cached.summaries || []);
        setBalls(cached.balls || []);
        setIsOfflineCache(true);
      } else {
        setError(err.message || 'Could not load match data');
      }
      return 0;
    } finally {
      setLoading(false);
    }
  }, []);

  // Refresh user predictions after login/logout
  useEffect(() => {
    if (!selectedMatchId) return;
    if (user && getStoredToken()) {
      api
        .getMyPredictions(selectedMatchId)
        .then((r) => setMyPredictions(r.predictions || []))
        .catch(() => {});
    } else {
      setMyPredictions([]);
    }
  }, [user, selectedMatchId]);

  const handleWsEvent = useCallback(
    (evt) => {
      if (!evt || !evt.type) return;

      if (evt.type === 'connected' && evt.match) {
        setMatch(evt.match);
        setIsOfflineCache(false);
        return;
      }

      if (evt.type === 'ball' && evt.ball) {
        const incoming = { ...evt.ball, replayed: Boolean(evt.replayed) };
        setBalls((prev) => {
          if (prev.some((b) => b.seq === incoming.seq)) return prev;
          // If a new match cycle just began, start fresh ball list for the live feed
          const lastCycle = prev.length > 0 ? prev[prev.length - 1].cycle : incoming.cycle;
          const base = incoming.cycle > lastCycle ? [] : prev;
          return [...base, incoming].slice(-120);
        });

        setMatch((prev) => {
          if (!prev) return prev;
          const next = {
            ...prev,
            lastSeq: Math.max(prev.lastSeq || 0, incoming.seq),
            cycle: incoming.cycle,
            innings: incoming.innings,
            scoreboard: evt.scoreboard || prev.scoreboard,
            nextPredictableOver:
              evt.scoreboard && evt.scoreboard.status !== 'completed'
                ? evt.scoreboard.maxStartedOver + 1 <= evt.scoreboard.oversLimit
                  ? {
                      innings: evt.scoreboard.innings,
                      over: evt.scoreboard.maxStartedOver + 1,
                    }
                  : evt.scoreboard.innings === 1
                  ? { innings: 2, over: 1 }
                  : null
                : null,
          };
          cacheMatchSnapshot(prev.id, { match: next, summaries, balls: [] });
          return next;
        });

        // Clear stale summaries when a brand-new cycle begins
        setSummaries((prev) =>
          prev.length > 0 && prev[0].cycle < incoming.cycle ? [] : prev
        );

        // Live wicket alert + Bonus push notification!
        if (incoming.isWicket && !evt.replayed) {
          const title = `WICKET! ${incoming.batter} OUT`;
          const body = `${incoming.bowler} strikes (${incoming.wicketKind}) · ${
            evt.scoreboard?.battingTeam || ''
          } ${evt.scoreboard?.runs ?? 0}/${evt.scoreboard?.wickets ?? 0}`;
          pushToast({ kind: 'wicket', title, message: body });
          notifications.notifyWicket(title, body);
        }
        return;
      }

      if (evt.type === 'commentary') {
        setBalls((prev) =>
          prev.map((b) =>
            b.seq === evt.seq
              ? { ...b, commentary: evt.commentary, commentaryProvider: evt.provider }
              : b
          )
        );
        return;
      }

      if (evt.type === 'match_status') {
        setMatch((prev) =>
          prev
            ? {
                ...prev,
                status: evt.status,
                innings: evt.innings,
                target: evt.target,
                winner: evt.winner,
                resultText: evt.resultText,
                scoreboard: evt.scoreboard || prev.scoreboard,
              }
            : prev
        );
        return;
      }

      if (evt.type === 'innings_summary' && evt.summary) {
        setSummaries((prev) => {
          if (prev.some((s) => s.id === evt.summary.id)) return prev;
          return [...prev, evt.summary];
        });
        pushToast({
          kind: 'info',
          title: `Innings ${evt.summary.innings} Summary Ready`,
          message: evt.summary.headline,
        });
        return;
      }

      if (evt.type === 'chat' && evt.message) {
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === evt.message.id)) return prev;
          return [...prev.slice(-99), evt.message];
        });
        return;
      }

      if (evt.type === 'leaderboard' && Array.isArray(evt.leaderboard)) {
        setLeaderboard(evt.leaderboard);
        return;
      }

      if (evt.type === 'prediction_scored') {
        if (Array.isArray(evt.leaderboard)) setLeaderboard(evt.leaderboard);
        if (user && Array.isArray(evt.scored)) {
          const mine = evt.scored.find((s) => s.userId === user.id);
          if (mine) {
            pushToast({
              kind: mine.points > 0 ? 'success' : 'info',
              title: `Over ${evt.over} Scored: ${evt.actualRuns} runs (${evt.actualBucket})`,
              message: `You picked ${mine.bucket} and earned +${mine.points} pts!`,
            });
          }
          api
            .getMyPredictions(selectedMatchId)
            .then((r) => setMyPredictions(r.predictions || []))
            .catch(() => {});
        }
        return;
      }

      if (evt.type === 'replay_complete') {
        // Refresh full match snapshot after reconnect catch-up to sync scorecard details
        api
          .getMatch(selectedMatchId)
          .then((d) => {
            setMatch(d.match);
            setSummaries(d.summaries || []);
          })
          .catch(() => {});
      }
    },
    [notifications, pushToast, selectedMatchId, summaries, user]
  );

  const ws = useWebSocket(selectedMatchId, handleWsEvent);

  useEffect(() => {
    loadMatchBundle(selectedMatchId).then((seq) => ws.seedLastSeq(seq));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMatchId, loadMatchBundle]);

  const handleOpenScorecard = async () => {
    try {
      const detail = await api.getMatch(selectedMatchId);
      setMatch(detail.match);
      setSummaries(detail.summaries || []);
    } catch {
      // show cached snapshot if offline
    }
    setScorecardOpen(true);
  };

  const handleAuthSuccess = (token, authedUser) => {
    setAuthSession(token, authedUser);
    setUser(authedUser);
    setAuthOpen(false);
    pushToast({
      kind: 'success',
      message: `Signed in as ${authedUser.name} (${authedUser.role})`,
    });
  };

  const handleLogout = () => {
    setAuthSession('', null);
    setUser(null);
    setMyPredictions([]);
    pushToast({ kind: 'info', message: 'Signed out' });
  };

  const handleToggleNotifications = async () => {
    const res = await notifications.toggle();
    if (!res.ok) {
      pushToast({ kind: 'error', message: res.reason });
    } else {
      pushToast({
        kind: 'success',
        message: res.enabled
          ? 'Wicket push alerts enabled!'
          : 'Wicket push alerts turned off',
      });
    }
  };

  const handlePlacePrediction = async (payload) => {
    const res = await api.placePrediction(selectedMatchId, payload);
    setMyPredictions((prev) => [res.prediction, ...prev]);
    api
      .getLeaderboard(selectedMatchId)
      .then((r) => setLeaderboard(r.leaderboard || []))
      .catch(() => {});
  };

  const handleSendChat = async (text) => {
    await api.sendChat(selectedMatchId, text);
  };

  const handleAsk = async (question) => {
    return api.askMatch(selectedMatchId, question);
  };

  const handleSimulate = async (override) => {
    try {
      await api.simulate(selectedMatchId, override);
    } catch (err) {
      pushToast({ kind: 'error', message: err.message || 'Simulate failed' });
    }
  };

  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null;

  const renderSidePanelContent = (tabId) => {
    switch (tabId) {
      case 'predict':
        return (
          <PredictionsPanel
            match={match}
            user={user}
            myPredictions={myPredictions}
            onPlacePrediction={handlePlacePrediction}
            onRequireAuth={() => setAuthOpen(true)}
          />
        );
      case 'ranks':
        return (
          <LeaderboardPanel
            leaderboard={leaderboard}
            currentUserId={user?.id}
            loading={loading}
          />
        );
      case 'chat':
        return (
          <ChatPanel
            messages={chatMessages}
            user={user}
            onSendMessage={handleSendChat}
            onRequireAuth={() => setAuthOpen(true)}
          />
        );
      case 'ask':
        return <AskPanel onAsk={handleAsk} />;
      default:
        return null;
    }
  };

  return (
    <div className="flex min-h-dvh flex-col pb-16 md:pb-8">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-emerald-500 focus:px-3 focus:py-2 focus:text-xs focus:font-bold focus:text-slate-950"
      >
        Skip to live scoreboard
      </a>

      <Header
        matches={matches}
        selectedMatchId={selectedMatchId}
        onSelectMatch={setSelectedMatchId}
        wsStatus={ws.status}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        notifications={notifications}
        onToggleNotifications={handleToggleNotifications}
        replayedCount={ws.replayedCount}
      />

      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 sm:px-5"
      >
        {error && !match && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-sm text-rose-100"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => loadMatchBundle(selectedMatchId)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/30 px-3 py-1.5 text-xs font-bold hover:bg-rose-500/40"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          {/* Left column: Scoreboard + Admin Sim + AI Summary + Ball Feed */}
          <div className="space-y-4 lg:col-span-7 xl:col-span-8">
            <Scoreboard
              match={match}
              lastBall={lastBall}
              isOfflineCache={isOfflineCache}
              onOpenScorecard={handleOpenScorecard}
            />

            {user?.role === 'admin' && (
              <AdminSimulateBar onSimulate={handleSimulate} />
            )}

            <InningsSummaryBanner summaries={summaries} />

            {/* Desktop always shows ball feed; mobile shows based on bottom tab */}
            <div className={mobileTab === 'live' ? 'block' : 'hidden lg:block'}>
              <BallFeed balls={balls} loading={loading && balls.length === 0} />
            </div>

            {/* Mobile active interactive tab */}
            {mobileTab !== 'live' && (
              <section className="rounded-2xl border border-white/10 bg-slate-900/60 p-4 lg:hidden">
                {renderSidePanelContent(mobileTab)}
              </section>
            )}
          </div>

          {/* Right column (desktop): Tabbed Predict / Ranks / Chat / Ask AI */}
          <aside
            aria-label="Interactive match tools"
            className="hidden lg:sticky lg:top-[76px] lg:col-span-5 lg:block xl:col-span-4"
          >
            <div className="rounded-2xl border border-white/10 bg-slate-900/60 shadow-xl">
              <div
                role="tablist"
                aria-label="Match interaction panels"
                className="grid grid-cols-4 border-b border-white/10 p-1.5"
              >
                {SIDE_TABS.map((t) => {
                  const Icon = t.icon;
                  const active = sideTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSideTab(t.id)}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-bold transition ${
                        active
                          ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/35'
                          : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <div role="tabpanel" className="p-4">
                {renderSidePanelContent(sideTab)}
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Primary mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-white/10 bg-[#070d17]/95 backdrop-blur-xl lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {MOBILE_TABS.map((t) => {
            const Icon = t.icon;
            const active = mobileTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setMobileTab(t.id)}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-bold transition ${
                  active ? 'text-emerald-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {scorecardOpen && (
        <ScorecardModal
          match={match}
          summaries={summaries}
          onClose={() => setScorecardOpen(false)}
        />
      )}

      {authOpen && (
        <AuthModal
          onSuccess={handleAuthSuccess}
          onClose={() => setAuthOpen(false)}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
