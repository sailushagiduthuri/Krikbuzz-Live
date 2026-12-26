import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export function ScorecardModal({ match, summaries, onClose }) {
  const [tab, setTab] = useState(match?.innings === 2 && match?.innings2 ? 2 : 1);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!match) return null;
  const inn = tab === 2 && match.innings2 ? match.innings2 : match.innings1;
  const summary = summaries?.find((s) => s.innings === inn?.innings);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Full match scorecard"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="kb-scroll max-h-[88dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/15 bg-[#0b1322] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#0b1322]/95 px-5 py-3.5 backdrop-blur">
          <div>
            <h2 className="text-base font-extrabold text-white">{match.title}</h2>
            <p className="text-xs text-slate-400">Full Scorecard · Cycle #{match.cycle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scorecard"
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-slate-200 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Innings tabs */}
        <div className="flex gap-2 border-b border-white/10 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab(1)}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              tab === 1
                ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40'
                : 'bg-white/[0.04] text-slate-400 hover:text-slate-200'
            }`}
          >
            {match.innings1?.battingTeam?.code} {match.innings1?.runs}/{match.innings1?.wickets}
          </button>
          {match.innings2 && (
            <button
              type="button"
              onClick={() => setTab(2)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                tab === 2
                  ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40'
                  : 'bg-white/[0.04] text-slate-400 hover:text-slate-200'
              }`}
            >
              {match.innings2?.battingTeam?.code} {match.innings2?.runs}/{match.innings2?.wickets}
            </button>
          )}
        </div>

        {inn && (
          <div className="space-y-5 p-5">
            {summary && (
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  AI Innings Summary
                </p>
                <p className="mt-1 text-xs font-semibold text-white">{summary.headline}</p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-slate-300">
                  {summary.highlights.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Batting */}
            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                Batting — {inn.battingTeam.name} ({inn.runs}/{inn.wickets}, {inn.overs} ov)
              </h3>
              <div className="overflow-x-auto rounded-xl border border-white/10">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/[0.04] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Batter</th>
                      <th className="px-2 py-2 text-right">R</th>
                      <th className="px-2 py-2 text-right">B</th>
                      <th className="px-2 py-2 text-right">4s</th>
                      <th className="px-2 py-2 text-right">6s</th>
                      <th className="px-3 py-2 text-right">SR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] tabular-nums">
                    {inn.batters.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-4 text-center text-slate-500">
                          No batting entries yet.
                        </td>
                      </tr>
                    ) : (
                      inn.batters.map((b) => (
                        <tr key={b.name}>
                          <td className="px-3 py-2">
                            <p className="font-semibold text-slate-100">
                              {b.name}
                              {b.isOnStrike ? '*' : ''}
                            </p>
                            <p className="text-[10px] text-slate-400">{b.dismissal}</p>
                          </td>
                          <td className="px-2 py-2 text-right font-bold text-white">{b.runs}</td>
                          <td className="px-2 py-2 text-right text-slate-300">{b.balls}</td>
                          <td className="px-2 py-2 text-right text-slate-300">{b.fours}</td>
                          <td className="px-2 py-2 text-right text-slate-300">{b.sixes}</td>
                          <td className="px-3 py-2 text-right text-slate-300">{b.strikeRate}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-slate-400 tabular-nums">
                Extras: <strong className="text-slate-200">{inn.extras.total}</strong> (wd{' '}
                {inn.extras.wides}, nb {inn.extras.noBalls}) · Run Rate:{' '}
                <strong className="text-emerald-300">{inn.runRate}</strong>
              </p>
            </div>

            {/* Bowling */}
            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                Bowling — {inn.bowlingTeam.name}
              </h3>
              <div className="overflow-x-auto rounded-xl border border-white/10">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/[0.04] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Bowler</th>
                      <th className="px-2 py-2 text-right">O</th>
                      <th className="px-2 py-2 text-right">R</th>
                      <th className="px-2 py-2 text-right">W</th>
                      <th className="px-3 py-2 text-right">Econ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] tabular-nums">
                    {inn.bowlers.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                          No bowling figures yet.
                        </td>
                      </tr>
                    ) : (
                      inn.bowlers.map((bw) => (
                        <tr key={bw.name}>
                          <td className="px-3 py-2 font-semibold text-slate-100">{bw.name}</td>
                          <td className="px-2 py-2 text-right text-slate-300">{bw.overs}</td>
                          <td className="px-2 py-2 text-right text-slate-300">{bw.runs}</td>
                          <td className="px-2 py-2 text-right font-bold text-rose-300">
                            {bw.wickets}
                          </td>
                          <td className="px-3 py-2 text-right text-slate-300">{bw.economy}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Over-by-over summary */}
            {inn.overSummaries.length > 0 && (
              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                  Over Breakdown
                </h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {inn.overSummaries.map((o) => (
                    <div
                      key={o.over}
                      className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs tabular-nums"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">Over {o.over}</span>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          {o.bucket}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-300">
                        {o.runs} runs · {o.wickets} wkt(s)
                      </p>
                      <p className="truncate text-[10px] text-slate-500">{o.bowler}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
