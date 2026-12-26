import { config } from '../config.js';

export function getActiveAiProvider() {
  const mode = config.aiProvider;
  if (mode === 'fallback' || mode === 'none') return 'fallback';
  if (mode === 'gemini') return config.geminiApiKey ? 'gemini' : 'fallback';
  if (mode === 'groq') return config.groqApiKey ? 'groq' : 'fallback';
  if (mode === 'openrouter') return config.openrouterApiKey ? 'openrouter' : 'fallback';

  // auto priority
  if (config.geminiApiKey) return 'gemini';
  if (config.groqApiKey) return 'groq';
  if (config.openrouterApiKey) return 'openrouter';
  return 'fallback';
}

/**
 * Calls the configured LLM provider with a strict timeout.
 * Returns { text, provider } or null if unavailable / failed.
 */
export async function callLLM({ systemPrompt, userPrompt, temperature = 0.2, maxTokens = 220 }) {
  const provider = getActiveAiProvider();
  if (provider === 'fallback') return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.aiTimeoutMs);

  try {
    if (provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        config.geminiModel
      )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
          },
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      return text ? { text, provider: 'gemini' } : null;
    }

    // OpenAI-compatible providers (Groq / OpenRouter)
    const isGroq = provider === 'groq';
    const url = isGroq
      ? 'https://api.groq.com/openai/v1/chat/completions'
      : 'https://openrouter.ai/api/v1/chat/completions';
    const apiKey = isGroq ? config.groqApiKey : config.openrouterApiKey;
    const model = isGroq ? config.groqModel : config.openrouterModel;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content?.trim();
    return text ? { text, provider } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Extracts numeric tokens from text (integers & decimals like 8.50, 12, 4).
 */
export function extractNumbers(text) {
  if (!text) return [];
  const matches = String(text).match(/\b\d+(?:\.\d+)?\b/g);
  return matches ? matches : [];
}

/**
 * Ensures every numeric token in `candidateText` appears in `sourceDataText`
 * (or small safe structural set like 0, 1, 2, 3, 4, 6 when explicitly allowed).
 */
export function verifyNumericGrounding(candidateText, sourceDataText, extraAllowed = []) {
  const sourceNums = new Set(extractNumbers(sourceDataText));
  for (const n of sourceNums) {
    // Also allow numeric normalization (e.g., 12.00 vs 12)
    const num = Number(n);
    if (Number.isFinite(num)) sourceNums.add(String(num));
  }
  for (const a of extraAllowed) {
    sourceNums.add(String(a));
  }

  const candidateNums = extractNumbers(candidateText);
  const ungrounded = [];
  for (const token of candidateNums) {
    const normalized = String(Number(token));
    if (!sourceNums.has(token) && !sourceNums.has(normalized)) {
      ungrounded.push(token);
    }
  }
  return {
    grounded: ungrounded.length === 0,
    ungrounded,
  };
}
