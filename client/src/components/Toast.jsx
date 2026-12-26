import { AlertTriangle, CheckCircle2, Info, X, Zap } from 'lucide-react';

export function ToastStack({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  const styles = {
    wicket: {
      wrap: 'border-rose-400/60 bg-rose-950/95 text-rose-100 shadow-rose-950/70',
      icon: Zap,
      iconCls: 'text-rose-400',
    },
    success: {
      wrap: 'border-emerald-400/50 bg-emerald-950/95 text-emerald-100 shadow-emerald-950/70',
      icon: CheckCircle2,
      iconCls: 'text-emerald-400',
    },
    error: {
      wrap: 'border-amber-400/50 bg-slate-900/95 text-amber-100 shadow-black/60',
      icon: AlertTriangle,
      iconCls: 'text-amber-400',
    },
    info: {
      wrap: 'border-sky-400/40 bg-slate-900/95 text-sky-100 shadow-black/60',
      icon: Info,
      iconCls: 'text-sky-400',
    },
  };

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-20 left-1/2 z-50 flex w-[calc(100%-24px)] max-w-sm -translate-x-1/2 flex-col gap-2 md:bottom-5 md:left-auto md:right-5 md:translate-x-0"
    >
      {toasts.map((t) => {
        const s = styles[t.kind] || styles.info;
        const Icon = s.icon;
        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto animate-ball-pop flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 shadow-2xl backdrop-blur-md ${s.wrap}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${s.iconCls}`} aria-hidden="true" />
            <div className="min-w-0 flex-1 text-xs">
              {t.title && <p className="font-bold">{t.title}</p>}
              <p className={t.title ? 'mt-0.5 opacity-90' : 'font-medium'}>{t.message}</p>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="rounded-lg p-0.5 opacity-70 transition hover:bg-white/10 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
