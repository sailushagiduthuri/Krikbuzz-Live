import { callLLM } from './ai.js';

// Deterministic safety net catches slurs, threats, severe abuse, and toxic harassment
// even when no external LLM key is configured or the LLM times out.
const ABUSIVE_PATTERNS = [
  { category: 'threat', regex: /\b(kill\s+you|kill\s+yourself|kys|murder\s+you|shoot\s+you|stab\s+you|i\s+will\s+hurt\s+you|die\s+you|bomb\s+the)\b/i },
  { category: 'slur', regex: /\b(nigger|nigga|faggot|fag|chink|spic|kike|retard|retarded|tranny)\b/i },
  { category: 'profanity_abuse', regex: /\b(fuck\s+you|fuck\s+off|fucking\s+idiot|motherfucker|mfker|bitch|cunt|whore|slut|bastard|asshole|dickhead|piece\s+of\s+shit|stfu|dumbass|moron|loser\s+die|go\s+to\s+hell|scum|trash\s+human)\b/i },
  { category: 'harassment', regex: /\b(you\s+are\s+(?:so\s+)?(?:stupid|ugly|worthless|pathetic|brainless|garbage)|shut\s+up\s+idiot|hate\s+all\s+\w+s)\b/i },
  { category: 'indian_abuse', regex: /\b(madarchod|behenchod|bhenchod|bhosdike|chutiya|harami|randi|gandu|lauda|lodu|kutta|kamina)\b/i },
  { category: 'spam', regex: /(.)\1{11,}|https?:\/\/\S*(casino|bet365|free-money|crypto-airdrop)\S*/i },
];

export function checkDeterministicModeration(text) {
  const cleaned = String(text || '').trim();
  if (!cleaned) {
    return { allowed: false, category: 'empty', reason: 'Message cannot be empty', provider: 'rules' };
  }
  if (cleaned.length > 500) {
    return { allowed: false, category: 'length', reason: 'Message exceeds 500 characters', provider: 'rules' };
  }
  for (const rule of ABUSIVE_PATTERNS) {
    if (rule.regex.test(cleaned)) {
      return {
        allowed: false,
        category: rule.category,
        reason: `Blocked by moderation (${rule.category.replace('_', ' ')}): please keep fan chat respectful.`,
        provider: 'rules',
      };
    }
  }
  return { allowed: true, category: 'clean', reason: null, provider: 'rules' };
}

export async function checkLlmModeration(text) {
  const llm = await callLLM({
    systemPrompt:
      'You are a strict chat moderator for a family-friendly live cricket fan chat. ' +
      'Allow enthusiastic cricket banter (like "what a six!", "bumrah is fire", "oh no dropped!"). ' +
      'Block hate speech, slurs, harassment, threats, sexual abuse, personal attacks, or severe toxicity. ' +
      'Respond ONLY with raw JSON: {"allowed": true|false, "reason": "short reason"}.',
    userPrompt: `Moderate this fan chat message: ${JSON.stringify(text)}`,
    temperature: 0,
    maxTokens: 60,
  });

  if (llm?.text) {
    try {
      const jsonMatch = llm.text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (typeof parsed.allowed === 'boolean') {
          return {
            allowed: parsed.allowed,
            category: parsed.allowed ? 'clean' : 'ai_moderation',
            reason: parsed.allowed
              ? null
              : parsed.reason || 'Blocked by AI moderation: please keep chat respectful.',
            provider: llm.provider,
          };
        }
      }
    } catch {
      // Malformed LLM output — rule check already passed
    }
  }

  return { allowed: true, category: 'clean', reason: null, provider: 'rules' };
}

export async function moderateChatMessage(text) {
  const ruleCheck = checkDeterministicModeration(text);
  if (!ruleCheck.allowed) {
    return ruleCheck;
  }
  return checkLlmModeration(text);
}
