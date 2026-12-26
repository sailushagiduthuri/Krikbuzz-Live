import { useState } from 'react';
import { Activity, Sparkles } from 'lucide-react';

function badgeClass(ball) {
  if (ball.isWicket) return 'bg-rose-500 text-white shadow-rose-900/50';
  if (ball.runsOffBat === 6) return 'bg-emerald-500 text-slate-950 shadow-emerald-900/50';
  if (ball.runsOffBat === 4) return 'bg-sky-500 text-slate-950 shadow-sky-900/50';
  if (ball.extraType) return 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/40';
  if (ball.runs === 0) return 'bg-slate-800 text-slate-400 ring-1 ring-slate-700';
  return 'bg-slate-700 text-white';
}

export function BallFeed({ balls, loading }) {
  const [filter, setFilter] = useState('all'); // all | boundaries | wickets

  const sortedDesc = [...balls].sort((a, b) => b.seq - a.seq);
  const filtered = sortedDesc.filter((b) => {
    if (filter === 'boundaries') return b.runsOffBat === 4 || b.runsOffBat === 6;
    if (filter === 'wickets') return b.isWicket;
    return true;
  });

  return (
    <section
      aria-label="Ball-by-ball commentary feed"
      className="flex flex-col rounded-2xl border border-white/10 bg-slate-900/60"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-bold text-white">Ball-by-Ball Commentary</h2>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-300 tabular-nums">
            {balls.length}
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-white/[0.04] p-0.5" role="group" aria-label="Filter deliveries">
          {[
            { id: 'all', label: 'All' },
            { id: 'boundaries', label: '4s & 6s' },
            { id: 'wickets', label: 'Wickets' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                filter === f.id
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="kb-scroll max-h-[540px] divide-y divide-white/[0.06] overflow-y-auto">
        {loading ? (
          <div className="space-y-3 p-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex animate-pulse gap-3">
                <div className="h-10 w-10 shrink-0 rounded-xl bg-white/10" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-1/3 rounded bg-white/10" />
                  <div className="h-3 w-5/6 rounded bg-white/5" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-sm font-medium text-slate-300">
              {balls.length === 0
                ? 'Waiting for the next delivery...'
                : 'No deliveries match this filter yet.'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {balls.length === 0
                ? 'Live balls appear here within a second.'
                : 'Switch back to All to see the full stream.'}
            </p>
          </div>
        ) : (
          filtered.map((ball, idx) => (
            <article
              key={ball.id || ball.seq}
              className={`flex gap-3 px-4 py-3.5 transition hover:bg-white/[0.025] ${
                idx === 0 ? 'animate-ball-pop bg-emerald-500/[0.03]' : ''
              }`}
            >
              <div className="flex shrink-0 flex-col items-center gap-1">
                <span
                  className={`flex h-9 min-w-9 items-center justify-center rounded-xl px-1.5 text-sm font-black shadow-md tabular-nums ${badgeClass(
                    ball
                  )}`}
                >
                  {ball.label}
                </span>
                <span className="text-[10px] font-semibold text-slate-400 tabular-nums">
                  {ball.overDisplay}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <p className="text-xs font-bold text-slate-200">
                    {ball.bowler}{' '}
                    <span className="font-normal text-slate-500">to</span>{' '}
                    {ball.batter}
                  </p>
                  <div className="flex items-center gap-1.5 text-[10px] text-slate-500 tabular-nums">
                    <span>Inn {ball.innings}</span>
                    <span>·</span>
                    <span>#{ball.seq}</span>
                    {ball.replayed && (
                      <span className="rounded bg-amber-500/20 px-1 py-0.5 font-semibold text-amber-300">
                        replayed
                      </span>
                    )}
                  </div>
                </div>

                {ball.commentary ? (
                  <p className="mt-1 text-[13px] leading-relaxed text-slate-300">
                    {ball.commentary}
                  </p>
                ) : (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs italic text-slate-500">
                    <Sparkles className="h-3 w-3 animate-pulse text-emerald-400" aria-hidden="true" />
                    Generating AI commentary...
                  </p>
                )}

                {ball.scoreboard && (
                  <p className="mt-1 text-[11px] font-medium text-slate-500 tabular-nums">
                    {ball.scoreboard.battingTeam} {ball.scoreboard.runs}/{ball.scoreboard.wickets}
                    {' '}({ball.scoreboard.overs} ov)
                  </p>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
