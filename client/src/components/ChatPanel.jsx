import { useEffect, useRef, useState } from 'react';
import { Send, ShieldAlert } from 'lucide-react';

export function ChatPanel({ messages, user, onSendMessage, onRequireAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const clean = text.trim();
    if (!clean || sending || cooldown > 0) return;
    setSending(true);
    setError('');
    try {
      await onSendMessage(clean);
      setText('');
    } catch (err) {
      if (err.status === 429) {
        const sec = err.data?.retryAfterSec || 3;
        setCooldown(sec);
        setError(`Slow down! Limit is 5 msgs / 10s. Wait ${sec}s.`);
      } else if (err.status === 422) {
        setError(err.message || 'Blocked by AI moderation: keep chat respectful.');
      } else {
        setError(err.message || 'Failed to send message');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-[420px] flex-col">
      <div className="mb-2 flex items-center justify-between text-[10px] text-slate-400">
        <span>AI-moderated live fan chat</span>
        <span className="tabular-nums">Limit: 5 msgs / 10s</span>
      </div>

      {/* Messages */}
      <div
        aria-label="Fan chat messages"
        className="kb-scroll flex-1 space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-slate-950/50 p-3"
      >
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center text-xs text-slate-500">
            Be the first fan to drop a reaction!
          </div>
        ) : (
          messages.map((m) => {
            const mine = user && m.userId === user.id;
            return (
              <div
                key={m.id}
                className={`animate-ball-pop flex flex-col ${mine ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span className={mine ? 'font-semibold text-emerald-300' : 'font-semibold text-slate-300'}>
                    {m.userName}
                  </span>
                  {m.userRole === 'admin' && (
                    <span className="rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300">
                      ADMIN
                    </span>
                  )}
                  <span className="tabular-nums opacity-70">
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p
                  className={`max-w-[88%] break-words rounded-2xl px-3 py-1.5 text-xs leading-relaxed ${
                    mine
                      ? 'bg-emerald-500/20 text-emerald-50 ring-1 ring-emerald-500/30'
                      : 'bg-white/[0.06] text-slate-100'
                  }`}
                >
                  {m.text}
                </p>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Error / Moderation feedback */}
      {error && (
        <div
          role="alert"
          className="mt-2 flex items-start gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-medium text-rose-200"
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Composer */}
      <form onSubmit={handleSubmit} className="mt-2 flex items-center gap-2">
        <label htmlFor="chat-input" className="sr-only">
          Send a chat message
        </label>
        <input
          id="chat-input"
          type="text"
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            user
              ? cooldown > 0
                ? `Cooldown (${cooldown}s)...`
                : 'React to the match...'
              : 'Sign in to join fan chat'
          }
          disabled={cooldown > 0}
          className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-900/90 px-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400/60 focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={sending || cooldown > 0 || (user && !text.trim())}
          aria-label="Send chat message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
