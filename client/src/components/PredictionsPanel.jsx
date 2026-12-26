import { useState } from 'react';
import { CheckCircle2, Lock, Target } from 'lucide-react';

const BUCKETS = [
  { id: '0-5', label: '0–5 runs', hint: 'Tight over / wicket' },
  { id: '6-10', label: '6–10 runs', hint: 'Balanced over' },
  { id: '11+', label: '11+ runs', hint: 'Big hitting over' },
];

export function PredictionsPanel({
  match,
  user,
  myPredictions,
  onPlacePrediction,
  onRequireAuth,
}) {
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const nextTarget = match?.nextPredictableOver || null;
  const existingPick =
    nextTarget &&
    myPredictions.find(
      (p) =>
        p.cycle === match.cycle &&
        p.innings === nextTarget.innings &&
        p.over === nextTarget.over
    );

  const handlePick = async (bucket) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!nextTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await onPlacePrediction({
        innings: nextTarget.innings,
        over: nextTarget.over,
        bucket,
      });
      setFeedback({
        kind: 'success',
        text: `Locked "${bucket}" for Innings ${nextTarget.innings}, Over ${nextTarget.over}!`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err.message || 'Could not submit prediction',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const recentPicks = myPredictions.slice(0, 8);

  return (
    <div className="flex h-full flex-col gap-4">
      {/* Scoring rubric */}
      <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] text-slate-300">
        <span className="font-bold text-emerald-300">Scoring:</span> Exact bucket ={' '}
        <strong className="text-white">10 pts</strong> · Adjacent bucket ={' '}
        <strong className="text-white">3 pts</strong> · Locks on ball 1 of the over.
      </div>

      {/* Active prediction card */}
      {!nextTarget ? (
        <div className="rounded-xl border border-white/10 bg-slate-900/60 p-4 text-center">
          <Lock className="mx-auto h-5 w-5 text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-xs font-semibold text-slate-200">
            No upcoming over open right now
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            The next match cycle starts automatically after the break.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Target className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <h3 className="text-xs font-bold text-white">
                Predict Innings {nextTarget.innings} · Over {nextTarget.over}
              </h3>
            </div>
            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
              {existingPick ? 'SUBMITTED' : 'OPEN'}
            </span>
          </div>

          <p className="mt-1 text-[11px] text-slate-300">
            How many total runs (including extras) will be scored in over {nextTarget.over}?
          </p>

          <div className="mt-3 grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => {
              const selected = existingPick?.bucket === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  disabled={Boolean(existingPick) || submitting}
                  onClick={() => handlePick(b.id)}
                  className={`flex flex-col items-center rounded-xl border px-2 py-2.5 text-center transition disabled:cursor-not-allowed ${
                    selected
                      ? 'border-emerald-400 bg-emerald-500/25 text-white ring-1 ring-emerald-400/50'
                      : existingPick
                      ? 'border-white/5 bg-white/[0.02] text-slate-500 opacity-60'
                      : 'border-white/15 bg-slate-900/70 text-slate-100 hover:border-emerald-400/60 hover:bg-emerald-500/15'
                  }`}
                >
                  <span className="text-xs font-black tabular-nums">{b.label}</span>
                  <span className="mt-0.5 text-[10px] opacity-75">{b.hint}</span>
                  {selected && (
                    <CheckCircle2 className="mt-1 h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          {!user && (
            <p className="mt-2.5 text-center text-[11px] text-slate-400">
              <button
                type="button"
                onClick={onRequireAuth}
                className="font-semibold text-emerald-300 underline-offset-2 hover:underline"
              >
                Sign in
              </button>{' '}
              to lock in your prediction and climb the leaderboard.
            </p>
          )}

          {feedback && (
            <p
              role="status"
              className={`mt-2.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                feedback.kind === 'success'
                  ? 'bg-emerald-500/15 text-emerald-200'
                  : 'bg-rose-500/15 text-rose-200'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </div>
      )}

      {/* User prediction history */}
      <div className="min-h-0 flex-1">
        <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Your Picks
        </h4>
        {!user ? (
          <p className="rounded-xl border border-dashed border-white/10 px-3 py-6 text-center text-xs text-slate-500">
            Sign in to track your predictions and points.
          </p>
        ) : recentPicks.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/10 px-3 py-6 text-center text-xs text-slate-500">
            No predictions placed yet. Pick a bucket above!
          </p>
        ) : (
          <div className="kb-scroll max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {recentPicks.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-200 tabular-nums">
                    C{p.cycle} · Inn {p.innings}, Ov {p.over}
                  </p>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Pick: <strong className="text-slate-200">{p.bucket}</strong>
                    {p.status === 'scored' && (
                      <>
                        {' '}
                        · Actual: <strong className="text-white">{p.actualRuns}</strong> ({p.actualBucket})
                      </>
                    )}
                  </p>
                </div>
                {p.status === 'scored' ? (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-black tabular-nums ${
                      p.points === 10
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : p.points === 3
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    +{p.points}
                  </span>
                ) : (
                  <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                    PENDING
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
