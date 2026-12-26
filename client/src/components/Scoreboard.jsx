import { ClipboardList, Flame, MapPin, Trophy, Zap } from 'lucide-react';

function chipStyle(label) {
  const l = String(label || '');
  if (l === 'W') return 'bg-rose-500 text-white border-rose-400';
  if (l === '6') return 'bg-emerald-500 text-slate-950 border-emerald-300 font-black';
  if (l === '4') return 'bg-sky-500 text-slate-950 border-sky-300 font-black';
  if (l.startsWith('Wd') || l.startsWith('Nb'))
    return 'bg-amber-500/25 text-amber-200 border-amber-400/50';
  if (l === '0') return 'bg-slate-800/90 text-slate-400 border-slate-700';
  return 'bg-slate-700/80 text-white border-slate-600';
}

export function Scoreboard({ match, lastBall, isOfflineCache, onOpenScorecard }) {
  if (!match) {
    return (
      <section
        aria-label="Loading scoreboard"
        className="animate-pulse rounded-2xl border border-white/10 bg-slate-900/60 p-5"
      >
        <div className="h-4 w-48 rounded bg-white/10" />
        <div className="mt-4 h-12 w-56 rounded bg-white/10" />
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="h-14 rounded-xl bg-white/5" />
          <div className="h-14 rounded-xl bg-white/5" />
        </div>
      </section>
    );
  }

  const sb = match.scoreboard || {};
  const isWicketBurst = lastBall?.isWicket;
  const isSixBurst = lastBall?.runsOffBat === 6;
  const isFourBurst = lastBall?.runsOffBat === 4;

  const statusText =
    match.status === 'completed'
      ? sb.resultText || 'Match Completed'
      : match.status === 'innings_break'
      ? `Innings Break · Target ${sb.target}`
      : sb.innings === 2 && sb.runsNeeded !== null
      ? `${sb.battingTeam} need ${sb.runsNeeded} off ${sb.ballsRemaining} ball(s)`
      : `Innings ${sb.innings} · Live · Cycle #${sb.cycle}`;

  return (
    <section
      aria-label="Live scoreboard"
      aria-live="polite"
      className={`relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-slate-900/95 via-[#0c1626] to-[#0a1a1f] shadow-2xl transition ${
        isWicketBurst ? 'animate-wicket-flash border-rose-500/40' : ''
      }`}
    >
      {/* Top glow accent */}
      <div
        className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-emerald-500/10 blur-3xl"
        aria-hidden="true"
      />

      {isOfflineCache && (
        <div className="border-b border-amber-500/30 bg-amber-500/15 px-4 py-1.5 text-center text-xs font-semibold text-amber-200">
          Offline mode — showing last cached scorecard snapshot
        </div>
      )}

      <div className="p-4 sm:p-5">
        {/* Match header row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                {match.format}
              </span>
              <h1 className="truncate text-sm font-bold text-white sm:text-base">
                {match.title}
              </h1>
            </div>
            <p className="mt-1 flex items-center gap-1 text-xs text-slate-400">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{match.venue}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenScorecard}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-slate-100 transition hover:border-emerald-400/50 hover:bg-emerald-500/15 hover:text-emerald-200"
          >
            <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
            Scorecard
          </button>
        </div>

        {/* Main Score Row */}
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-widest text-slate-400">
                {sb.battingTeamName || sb.battingTeam}
              </span>
              <span className="text-xs text-slate-500">vs {sb.bowlingTeam}</span>
            </div>

            <div className="mt-1 flex items-baseline gap-3">
              <span className="tabular-nums text-4xl font-black tracking-tight text-white sm:text-5xl">
                {sb.runs ?? 0}/{sb.wickets ?? 0}
              </span>
              <span className="tabular-nums text-lg font-semibold text-slate-300">
                ({sb.overs ?? '0.0'}/{sb.oversLimit ?? match.oversLimit} ov)
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2.5 py-0.5 font-semibold text-slate-200 tabular-nums">
                CRR <span className="text-emerald-300">{sb.runRate ?? '0.00'}</span>
              </span>
              {sb.requiredRunRate && sb.innings === 2 && match.status === 'live' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-200 tabular-nums">
                  RRR <span>{sb.requiredRunRate}</span>
                </span>
              )}
              {sb.target && (
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 font-semibold text-sky-200 tabular-nums">
                  Target {sb.target}
                </span>
              )}
            </div>
          </div>

          {/* Last ball animated burst badge */}
          {lastBall && (
            <div
              key={lastBall.seq}
              className={`animate-burst flex min-w-[76px] flex-col items-center justify-center rounded-2xl border px-3.5 py-2.5 text-center ${
                isWicketBurst
                  ? 'border-rose-400/60 bg-rose-500/20 text-rose-100'
                  : isSixBurst
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                  : isFourBurst
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                  : 'border-white/10 bg-white/[0.05] text-slate-200'
              }`}
            >
              <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                Ball #{lastBall.seq}
              </span>
              <span className="tabular-nums text-2xl font-black leading-tight">
                {lastBall.label}
              </span>
              <span className="text-[10px] font-semibold uppercase">
                {isWicketBurst ? (
                  <span className="inline-flex items-center gap-0.5">
                    <Zap className="h-2.5 w-2.5" /> OUT!
                  </span>
                ) : isSixBurst ? (
                  <span className="inline-flex items-center gap-0.5">
                    <Flame className="h-2.5 w-2.5" /> SIX!
                  </span>
                ) : isFourBurst ? (
                  'FOUR!'
                ) : (
                  `ov ${lastBall.overDisplay}`
                )}
              </span>
            </div>
          )}
        </div>

        {/* Status ribbon */}
        <div
          className={`mt-3.5 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
            match.status === 'completed'
              ? 'border-amber-400/40 bg-amber-500/15 text-amber-100'
              : match.status === 'innings_break'
              ? 'border-sky-400/40 bg-sky-500/15 text-sky-100'
              : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          {match.status === 'completed' && <Trophy className="h-4 w-4 shrink-0 text-amber-300" />}
          <span>{statusText}</span>
        </div>

        {/* Previous innings chip */}
        {sb.innings === 2 && sb.innings1Score && (
          <p className="mt-2.5 text-xs text-slate-400 tabular-nums">
            1st Innings: <span className="font-semibold text-slate-200">{sb.innings1Score.team}</span>{' '}
            {sb.innings1Score.runs}/{sb.innings1Score.wickets} ({sb.innings1Score.overs} ov)
          </p>
        )}

        {/* Active Batters & Bowler */}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span>Batters</span>
              <span>R (B) · SR</span>
            </div>
            <div className="space-y-1.5">
              {(sb.activeBatters && sb.activeBatters.length > 0
                ? sb.activeBatters
                : [
                    { name: sb.striker || '—', runs: 0, balls: 0, strikeRate: '0.0', isOnStrike: true },
                    { name: sb.nonStriker || '—', runs: 0, balls: 0, strikeRate: '0.0', isOnStrike: false },
                  ]
              ).map((b) => (
                <div key={b.name} className="flex items-center justify-between text-xs">
                  <span className="truncate font-semibold text-slate-100">
                    {b.name}
                    {b.isOnStrike && (
                      <span className="ml-1 text-emerald-400" aria-label="on strike">
                        *
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums text-slate-300">
                    <strong className="text-white">{b.runs}</strong> ({b.balls}) · {b.strikeRate}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span>Bowler</span>
              <span>O · R · W · Econ</span>
            </div>
            {sb.activeBowler ? (
              <div className="flex items-center justify-between text-xs">
                <span className="truncate font-semibold text-slate-100">
                  {sb.activeBowler.name}
                </span>
                <span className="tabular-nums text-slate-300">
                  {sb.activeBowler.overs} · {sb.activeBowler.runs} ·{' '}
                  <strong className="text-rose-300">{sb.activeBowler.wickets}</strong> ·{' '}
                  {sb.activeBowler.economy}
                </span>
              </div>
            ) : (
              <p className="text-xs text-slate-400">—</p>
            )}

            {/* Current Over Balls Strip */}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Ov {sb.currentOver || 1}:
              </span>
              {(sb.currentOverBalls || []).length === 0 ? (
                <span className="text-[11px] text-slate-500">Waiting for first ball...</span>
              ) : (
                sb.currentOverBalls.map((lbl, idx) => (
                  <span
                    key={`${sb.currentOver}-${idx}`}
                    className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 text-[11px] font-bold tabular-nums ${chipStyle(
                      lbl
                    )}`}
                  >
                    {lbl}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
