import {
  Bell,
  BellOff,
  LogIn,
  LogOut,
  Radio,
  ShieldCheck,
  User,
  WifiOff,
  RefreshCw,
} from 'lucide-react';

export function Header({
  matches,
  selectedMatchId,
  onSelectMatch,
  wsStatus,
  user,
  onOpenAuth,
  onLogout,
  notifications,
  onToggleNotifications,
  replayedCount,
}) {
  const statusConfig = {
    live: {
      label: 'LIVE',
      classes: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      dot: 'bg-emerald-400 animate-pulse',
    },
    connecting: {
      label: 'SYNCING',
      classes: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      dot: 'bg-amber-400 animate-pulse',
    },
    reconnecting: {
      label: 'RECONNECTING',
      classes: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      dot: 'bg-amber-400 animate-spin',
    },
    offline: {
      label: 'OFFLINE',
      classes: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
      dot: 'bg-rose-400',
    },
  };
  const st = statusConfig[wsStatus] || statusConfig.connecting;

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#070d17]/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        {/* Brand */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-950/50">
            <Radio className="h-5 w-5 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-base font-extrabold tracking-tight text-white">
                Krikbuzz <span className="text-emerald-400">Live</span>
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-400 sm:block">
              Real-time AI Match Centre
            </p>
          </div>
        </div>

        {/* Match selector (desktop) */}
        {matches.length > 1 && (
          <nav
            aria-label="Select match"
            className="hidden items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1 md:flex"
          >
            {matches.map((m) => {
              const active = m.id === selectedMatchId;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMatch(m.id)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40'
                      : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      m.status === 'live' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                    }`}
                    aria-hidden="true"
                  />
                  {m.shortTitle}
                  {m.isDemo && (
                    <span className="rounded bg-white/10 px-1 py-0.5 text-[10px] font-medium text-slate-300">
                      DEMO
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Right controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <div
            role="status"
            aria-live="polite"
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold tracking-wide ${st.classes}`}
            title={
              replayedCount > 0
                ? `Connected — ${replayedCount} missed ball(s) caught up`
                : `Stream status: ${st.label}`
            }
          >
            {wsStatus === 'offline' ? (
              <WifiOff className="h-3 w-3" aria-hidden="true" />
            ) : wsStatus === 'reconnecting' ? (
              <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : (
              <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} aria-hidden="true" />
            )}
            <span>{st.label}</span>
          </div>

          {notifications.supported && (
            <button
              type="button"
              onClick={onToggleNotifications}
              aria-label={
                notifications.enabled
                  ? 'Disable wicket push notifications'
                  : 'Enable wicket push notifications'
              }
              title={
                notifications.enabled
                  ? 'Wicket alerts ON'
                  : 'Enable wicket browser alerts'
              }
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                notifications.enabled
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {notifications.enabled ? (
                <Bell className="h-4 w-4" aria-hidden="true" />
              ) : (
                <BellOff className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs sm:flex">
                {user.role === 'admin' ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                ) : (
                  <User className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                )}
                <span className="max-w-[100px] truncate font-medium text-slate-200">
                  {user.name}
                </span>
                {user.role === 'admin' && (
                  <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[10px] font-bold text-amber-300">
                    ADMIN
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                title="Log out"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-950/40 transition hover:bg-emerald-400"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </div>

      {/* Match switcher (mobile) */}
      {matches.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto border-t border-white/5 px-3 py-1.5 md:hidden">
          {matches.map((m) => {
            const active = m.id === selectedMatchId;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMatch(m.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40'
                    : 'bg-white/[0.04] text-slate-400'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    m.status === 'live' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                  }`}
                />
                {m.shortTitle}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
