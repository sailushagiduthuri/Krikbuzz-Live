import { Sparkles } from 'lucide-react';

export function InningsSummaryBanner({ summaries }) {
  if (!summaries || summaries.length === 0) return null;
  const latest = summaries[summaries.length - 1];

  return (
    <section
      aria-label={`Innings ${latest.innings} AI summary`}
      className="rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-emerald-950/60 via-slate-900/90 to-teal-950/50 p-4 shadow-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
            Innings {latest.innings} AI Summary
          </span>
        </div>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-300 tabular-nums">
          {latest.battingTeam} · {latest.runs}/{latest.wickets} ({latest.overs} ov)
        </span>
      </div>

      <p className="mt-2 text-sm font-bold text-white">{latest.headline}</p>

      <ul className="mt-2.5 space-y-1.5 text-xs text-slate-200">
        {(latest.highlights || []).map((item, idx) => (
          <li key={idx} className="flex items-start gap-2">
            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-[10px] font-bold text-emerald-300">
              {idx + 1}
            </span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
