import { useState } from 'react';
import { Mic, MicOff, Send, ShieldCheck, Sparkles, Volume2 } from 'lucide-react';
import { useVoiceInput } from '../hooks/useVoiceInput.js';

const QUICK_QUESTIONS = [
  'Who is the top scorer?',
  'Who took the most wickets?',
  'What is the current run rate?',
  'How many extras so far?',
  'Which was the biggest over?',
  'What is the weather?',
];

export function AskPanel({ onAsk }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [speakEnabled, setSpeakEnabled] = useState(false);
  const [history, setHistory] = useState([]);

  const submitQuestion = async (q) => {
    const clean = String(q || '').trim();
    if (!clean || loading) return;
    setLoading(true);
    setQuestion('');
    setHistory((prev) => [...prev, { id: `q-${Date.now()}`, role: 'user', text: clean }]);
    try {
      const res = await onAsk(clean);
      setHistory((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'ai',
          text: res.answer,
          refused: Boolean(res.refused),
          provider: res.provider,
        },
      ]);
      if (speakEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(res.answer);
          utter.lang = 'en-IN';
          window.speechSynthesis.speak(utter);
        } catch {}
      }
    } catch (err) {
      setHistory((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'ai',
          text: err.message || 'Unable to query match data right now.',
          refused: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const voice = useVoiceInput({
    onResult: (transcript) => {
      setQuestion(transcript);
      submitQuestion(transcript);
    },
  });

  return (
    <div className="flex h-[420px] flex-col">
      <div className="mb-2 flex items-center justify-between gap-2 text-[10px] text-slate-400">
        <span className="inline-flex items-center gap-1 text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Grounded in stored DB stats only
        </span>
        <button
          type="button"
          onClick={() => setSpeakEnabled((v) => !v)}
          aria-pressed={speakEnabled}
          title="Toggle read-aloud answers"
          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition ${
            speakEnabled ? 'bg-emerald-500/20 text-emerald-200' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Volume2 className="h-3 w-3" aria-hidden="true" />
          {speakEnabled ? 'Audio ON' : 'Audio'}
        </button>
      </div>

      {/* Quick question chips */}
      <div className="mb-2 flex flex-wrap gap-1.5">
        {QUICK_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => submitQuestion(q)}
            className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-medium text-slate-300 transition hover:border-emerald-400/40 hover:bg-emerald-500/10 hover:text-emerald-200 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Q&A transcript */}
      <div
        aria-label="Ask the match conversation"
        aria-live="polite"
        className="kb-scroll flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-white/10 bg-slate-950/50 p-3"
      >
        {history.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <Sparkles className="h-6 w-6 text-emerald-400/80" aria-hidden="true" />
            <p className="mt-2 text-xs font-semibold text-slate-300">
              Ask anything about the live match
            </p>
            <p className="mt-1 max-w-[240px] text-[11px] text-slate-500">
              Uses verified ball-by-ball aggregations. Refuses questions the data cannot answer.
            </p>
          </div>
        ) : (
          history.map((item) => (
            <div
              key={item.id}
              className={`animate-ball-pop flex flex-col ${
                item.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[92%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                  item.role === 'user'
                    ? 'bg-emerald-500/20 text-emerald-50 ring-1 ring-emerald-500/30'
                    : item.refused
                    ? 'border border-amber-500/30 bg-amber-500/10 text-amber-100'
                    : 'border border-white/10 bg-white/[0.06] text-slate-100'
                }`}
              >
                <p>{item.text}</p>
                {item.role === 'ai' && (
                  <p className="mt-1 text-[9px] font-semibold uppercase tracking-wider opacity-60">
                    {item.refused ? 'Guardrail refusal' : 'Verified match stats'}
                  </p>
                )}
              </div>
            </div>
          ))
        )}
        {loading && (
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Sparkles className="h-3.5 w-3.5 animate-pulse text-emerald-400" />
            Checking stored match data...
          </div>
        )}
      </div>

      {voice.voiceError && (
        <p className="mt-1.5 text-[11px] text-amber-300">{voice.voiceError}</p>
      )}

      {/* Input + Voice button */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion(question);
        }}
        className="mt-2 flex items-center gap-2"
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-input"
          type="text"
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={voice.listening ? 'Listening...' : 'Ask about runs, wickets, overs...'}
          className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-900/90 px-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400/60 focus:outline-none"
        />
        {voice.supported && (
          <button
            type="button"
            onClick={voice.listening ? voice.stop : voice.start}
            aria-label={voice.listening ? 'Stop voice input' : 'Ask with voice'}
            title="Voice Ask the match"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
              voice.listening
                ? 'animate-pulse border-rose-400 bg-rose-500/25 text-rose-200'
                : 'border-white/10 bg-white/[0.05] text-slate-200 hover:border-emerald-400/40 hover:text-emerald-200'
            }`}
          >
            {voice.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
        )}
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Ask match question"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
