import { Medal, Trophy } from 'lucide-react';

export function LeaderboardPanel({ leaderboard, currentUserId, loading }) {
  if (loading) {
    return (
      <div className="space-y-2">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-12 animate-pulse rounded-xl bg-white/5" />
        ))}
      </div>
    );
  }

  if (!leaderboard || leaderboard.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/10 px-4 py-12 text-center">
        <Trophy className="h-7 w-7 text-slate-500" aria-hidden="true" />
        <p className="mt-2 text-xs font-semibold text-slate-300">No scores on the board yet</p>
        <p className="mt-1 text-[11px] text-slate-500">
          Place an over prediction in the Predict tab to claim #1!
        </p>
      </div>
    );
  }

  return (
    <div className="kb-scroll max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
      {leaderboard.map((row) => {
        const isMe = currentUserId && row.userId === currentUserId;
        const medalCls =
          row.rank === 1
            ? 'text-amber-300 bg-amber-500/20'
            : row.rank === 2
            ? 'text-slate-200 bg-slate-500/20'
            : row.rank === 3
            ? 'text-orange-300 bg-orange-500/20'
            : 'text-slate-400 bg-white/5';
        return (
          <div
            key={row.userId}
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs transition ${
              isMe
                ? 'border-emerald-400/50 bg-emerald-500/10'
                : 'border-white/10 bg-white/[0.025]'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-black tabular-nums ${medalCls}`}
              >
                {row.rank <= 3 ? <Medal className="h-3.5 w-3.5" aria-hidden="true" /> : row.rank}
              </span>
              <div className="min-w-0">
                <p className="truncate font-bold text-slate-100">
                  {row.name}
                  {isMe && (
                    <span className="ml-1.5 rounded bg-emerald-500/25 px-1 py-0.5 text-[9px] font-bold text-emerald-200">
                      YOU
                    </span>
                  )}
                </p>
                <p className="text-[10px] text-slate-400 tabular-nums">
                  {row.exactHits} exact · {row.adjacentHits} close · {row.totalPredictions} picks
                </p>
              </div>
            </div>

            <div className="text-right tabular-nums">
              <p className="text-sm font-black text-emerald-300">{row.points}</p>
              <p className="text-[9px] uppercase tracking-wider text-slate-500">pts</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
