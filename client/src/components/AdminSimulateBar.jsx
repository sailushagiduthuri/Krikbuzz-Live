import { ShieldCheck, Play } from 'lucide-react';
import { useState } from 'react';

const ACTIONS = [
  { label: '0', payload: { outcome: '0' }, cls: 'bg-slate-700 hover:bg-slate-600 text-white' },
  { label: '1', payload: { outcome: '1' }, cls: 'bg-slate-700 hover:bg-slate-600 text-white' },
  { label: '2', payload: { outcome: '2' }, cls: 'bg-slate-700 hover:bg-slate-600 text-white' },
  { label: '4', payload: { outcome: '4' }, cls: 'bg-sky-600 hover:bg-sky-500 text-white' },
  { label: '6', payload: { outcome: '6' }, cls: 'bg-emerald-600 hover:bg-emerald-500 text-white' },
  { label: 'W', payload: { outcome: 'wicket' }, cls: 'bg-rose-600 hover:bg-rose-500 text-white' },
  { label: 'Wd', payload: { outcome: 'wide' }, cls: 'bg-amber-600 hover:bg-amber-500 text-white' },
  { label: 'Nb', payload: { outcome: 'no-ball' }, cls: 'bg-amber-700 hover:bg-amber-600 text-white' },
];

export function AdminSimulateBar({ onSimulate }) {
  const [busy, setBusy] = useState(false);

  const handle = async (payload) => {
    setBusy(true);
    try {
      await onSimulate(payload);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Admin ball simulator controls"
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] px-3.5 py-2.5"
    >
      <div className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
        <ShieldCheck className="h-4 w-4 text-amber-400" aria-hidden="true" />
        <span>Admin Simulator</span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {ACTIONS.map((a) => (
          <button
            key={a.label}
            type="button"
            disabled={busy}
            onClick={() => handle(a.payload)}
            className={`h-8 min-w-8 rounded-lg px-2 text-xs font-bold transition disabled:opacity-50 ${a.cls}`}
          >
            {a.label}
          </button>
        ))}
        <button
          type="button"
          disabled={busy}
          onClick={() => handle({})}
          className="flex h-8 items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/20 px-2.5 text-xs font-bold text-amber-100 transition hover:bg-amber-500/30 disabled:opacity-50"
        >
          <Play className="h-3 w-3" aria-hidden="true" />
          Auto
        </button>
      </div>
    </section>
  );
}
