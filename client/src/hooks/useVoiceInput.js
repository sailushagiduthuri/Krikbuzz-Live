import { useCallback, useRef, useState } from 'react';

/**
 * Bonus feature: Voice "Ask the match" via Web Speech API.
 */
export function useVoiceInput({ onResult }) {
  const SpeechRecognition =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  const supported = Boolean(SpeechRecognition);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const recognitionRef = useRef(null);

  const stop = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {}
    setListening(false);
  }, []);

  const start = useCallback(() => {
    if (!SpeechRecognition) {
      setVoiceError('Voice input is not supported in this browser.');
      return;
    }
    setVoiceError('');
    try {
      const rec = new SpeechRecognition();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      recognitionRef.current = rec;

      rec.onstart = () => setListening(true);
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) onResult?.(transcript);
      };
      rec.onerror = (event) => {
        setVoiceError(
          event.error === 'not-allowed'
            ? 'Microphone permission denied.'
            : 'Could not hear clearly. Try again.'
        );
        setListening(false);
      };
      rec.onend = () => setListening(false);
      rec.start();
    } catch {
      setVoiceError('Failed to start voice recognition.');
      setListening(false);
    }
  }, [SpeechRecognition, onResult]);

  return { supported, listening, voiceError, start, stop };
}
