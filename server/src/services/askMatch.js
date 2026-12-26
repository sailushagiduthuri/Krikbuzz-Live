import { callLLM, verifyNumericGrounding } from './ai.js';

/**
 * Builds a verified, strictly computed Fact Sheet from live DB match state.
 * The AI is never allowed to reference anything outside this object.
 */
export function buildMatchFactSheet(state, summaries = []) {
  const formatInnings = (inn) => {
    if (!inn) return null;
    const topBatters = [...inn.batters]
      .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
      .slice(0, 6)
      .map((b) => ({
        name: b.name,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.strikeRate,
        dismissal: b.dismissal,
      }));
    const topBowlers = [...inn.bowlers]
      .sort((a, b) => b.wickets - a.wickets || Number(a.economy) - Number(b.economy))
      .slice(0, 6)
      .map((bw) => ({
        name: bw.name,
        wickets: bw.wickets,
        runs: bw.runs,
        overs: bw.overs,
        economy: bw.economy,
      }));
    return {
      innings: inn.innings,
      battingTeam: inn.battingTeam.name,
      battingCode: inn.battingTeam.code,
      bowlingTeam: inn.bowlingTeam.name,
      score: `${inn.runs}/${inn.wickets}`,
      runs: inn.runs,
      wickets: inn.wickets,
      overs: inn.overs,
      oversLimit: inn.oversLimit,
      runRate: inn.runRate,
      extras: inn.extras,
      boundaries: inn.boundaries,
      dots: inn.dots,
      topBatters,
      topBowlers,
      oversSummary: inn.overSummaries.map((o) => ({
        over: o.over,
        runs: o.runs,
        wickets: o.wickets,
        bucket: o.bucket,
        bowler: o.bowler,
      })),
      fallOfWickets: inn.fallOfWickets,
      lastBall: inn.lastBall
        ? {
            seq: inn.lastBall.seq,
            over: inn.lastBall.overDisplay,
            batter: inn.lastBall.batter,
            bowler: inn.lastBall.bowler,
            label: inn.lastBall.label,
            runs: inn.lastBall.runs,
          }
        : null,
    };
  };

  return {
    matchId: state.id,
    title: state.title,
    venue: state.venue,
    format: state.format,
    status: state.status,
    cycle: state.cycle,
    currentInnings: state.innings,
    target: state.target,
    runsNeeded: state.scoreboard?.runsNeeded ?? null,
    ballsRemaining: state.scoreboard?.ballsRemaining ?? null,
    requiredRunRate: state.scoreboard?.requiredRunRate ?? null,
    resultText: state.resultText || null,
    atCrease: state.scoreboard?.activeBatters?.map((b) => ({
      name: b.name,
      runs: b.runs,
      balls: b.balls,
      onStrike: b.isOnStrike,
    })),
    currentBowler: state.scoreboard?.activeBowler || null,
    innings1: formatInnings(state.innings1),
    innings2: formatInnings(state.innings2),
    inningsSummaries: summaries.map((s) => ({
      innings: s.innings,
      headline: s.headline,
      highlights: s.highlights,
    })),
  };
}

// Guardrail: questions our recorded ball-by-ball database cannot possibly answer.
const OUT_OF_SCOPE_PATTERNS = [
  /\b(weather|rain|temperature|humidity|forecast|wind\s+speed|dew)\b/i,
  /\b(crowd|attendance|ticket|stadium\s+capacity|tv\s+rating|viewership|broadcast)\b/i,
  /\b(umpire|referee|commentator|coach|owner|jersey\s+price|salary|net\s+worth)\b/i,
  /\b(ball\s+speed|km\/h|mph|swing\s+degree|pitch\s+report|toss\s+coin|drs|hawk\s*eye|spin\s+rpm)\b/i,
  /\b(world\s+cup|ashes|test\s+match|career|lifetime|all[- ]time|last\s+season|next\s+match|who\s+will\s+win|predict\s+the\s+winner|betting|odds)\b/i,
  /\b(recipe|president|prime\s+minister|movie|stock\s+market|bitcoin|capital\s+of|code\s+for|write\s+a\s+poem|joke)\b/i,
];

function collectAllBatters(state) {
  const list = [...(state.innings1?.batters || [])];
  if (state.innings2?.batters) list.push(...state.innings2.batters);
  return list;
}

function collectAllBowlers(state) {
  const list = [...(state.innings1?.bowlers || [])];
  if (state.innings2?.bowlers) list.push(...state.innings2.bowlers);
  return list;
}

export function answerDeterministically(question, state) {
  const q = String(question || '').trim().toLowerCase();
  const activeInn = state.innings === 2 && state.innings2 ? state.innings2 : state.innings1;
  const totalBalls =
    (state.innings1?.legalBalls || 0) + (state.innings2?.legalBalls || 0) +
    (state.innings1?.extras?.total || 0) + (state.innings2?.extras?.total || 0);

  if (OUT_OF_SCOPE_PATTERNS.some((p) => p.test(q))) {
    return {
      answer:
        "I can't answer that from the stored match data. I only have recorded ball-by-ball runs, wickets, overs, batter/bowler figures, extras, and over summaries for this match.",
      grounded: true,
      refused: true,
    };
  }

  if (totalBalls === 0) {
    return {
      answer: `No deliveries have been bowled yet in ${state.title} (Cycle ${state.cycle}), so there are no recorded match stats to report yet.`,
      grounded: true,
      refused: false,
    };
  }

  // Specific player lookup (match last name or full name)
  const allBatters = collectAllBatters(state);
  const allBowlers = collectAllBowlers(state);
  for (const bat of allBatters) {
    const tokens = bat.name.toLowerCase().split(/[\s.]+/).filter((t) => t.length >= 4);
    if (q.includes(bat.name.toLowerCase()) || tokens.some((t) => q.includes(t))) {
      const bowl = allBowlers.find((bw) => bw.name === bat.name);
      const parts = [
        `${bat.name}: ${bat.runs} runs off ${bat.balls} balls (${bat.fours} fours, ${bat.sixes} sixes, SR ${bat.strikeRate}, ${bat.dismissal}).`,
      ];
      if (bowl) {
        parts.push(
          `Bowling: ${bowl.wickets} wicket(s) for ${bowl.runs} runs in ${bowl.overs} overs (Econ ${bowl.economy}).`
        );
      }
      return { answer: parts.join(' '), grounded: true, refused: false };
    }
  }
  for (const bw of allBowlers) {
    const tokens = bw.name.toLowerCase().split(/[\s.]+/).filter((t) => t.length >= 4);
    if (q.includes(bw.name.toLowerCase()) || tokens.some((t) => q.includes(t))) {
      return {
        answer: `${bw.name} bowling figures: ${bw.wickets} wicket(s) for ${bw.runs} runs in ${bw.overs} overs (economy ${bw.economy}).`,
        grounded: true,
        refused: false,
      };
    }
  }

  // Top scorer / most runs
  if (/(top\s+scor|highest\s+scor|most\s+runs|leading\s+run|best\s+bat)/.test(q)) {
    const ranked = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls);
    if (ranked.length === 0 || ranked[0].runs === 0) {
      return {
        answer: 'No batter has scored a run yet in this match cycle.',
        grounded: true,
        refused: false,
      };
    }
    const top = ranked[0];
    const runner = ranked[1];
    let ans = `Top scorer is ${top.name} with ${top.runs} runs off ${top.balls} balls (${top.fours} fours, ${top.sixes} sixes, SR ${top.strikeRate}).`;
    if (runner && runner.runs > 0) {
      ans += ` Next is ${runner.name} with ${runner.runs} off ${runner.balls} balls.`;
    }
    return { answer: ans, grounded: true, refused: false };
  }

  // Top wicket-taker / best bowler
  if (/(most\s+wick|top\s+bowl|best\s+bowl|leading\s+wick|highest\s+wick|who\s+took)/.test(q)) {
    const ranked = [...allBowlers].sort(
      (a, b) => b.wickets - a.wickets || Number(a.economy) - Number(b.economy)
    );
    if (ranked.length === 0) {
      return { answer: 'No bowling figures recorded yet.', grounded: true, refused: false };
    }
    if (ranked[0].wickets === 0) {
      return {
        answer: `No wickets have fallen yet. Most economical bowler so far is ${ranked[0].name} (${ranked[0].runs} runs in ${ranked[0].overs} overs, econ ${ranked[0].economy}).`,
        grounded: true,
        refused: false,
      };
    }
    const top = ranked[0];
    return {
      answer: `Top wicket-taker is ${top.name} with ${top.wickets} wicket(s) for ${top.runs} runs in ${top.overs} overs (economy ${top.economy}).`,
      grounded: true,
      refused: false,
    };
  }

  // Best / biggest / most expensive over
  if (/(big|highest|most\s+runs|expensive|best|worst).*over|over.*(most|highest|big)/.test(q)) {
    const overs = [...(state.innings1?.overSummaries || []), ...(state.innings2?.overSummaries || [])];
    if (overs.length === 0) {
      return { answer: 'No overs have been bowled yet.', grounded: true, refused: false };
    }
    const maxOver = overs.sort((a, b) => b.runs - a.runs)[0];
    return {
      answer: `Highest-scoring over so far is over ${maxOver.over} (bowled by ${maxOver.bowler}) with ${maxOver.runs} runs and ${maxOver.wickets} wicket(s) (bucket ${maxOver.bucket}).`,
      grounded: true,
      refused: false,
    };
  }

  // Extras
  if (/(extra|wide|no[- ]?ball)/.test(q)) {
    const e1 = state.innings1?.extras || { total: 0, wides: 0, noBalls: 0 };
    const e2 = state.innings2?.extras || { total: 0, wides: 0, noBalls: 0 };
    const total = e1.total + e2.total;
    return {
      answer: `Total extras in this match: ${total} (${e1.wides + e2.wides} wides, ${e1.noBalls + e2.noBalls} no-balls). Current innings extras: ${activeInn.extras.total}.`,
      grounded: true,
      refused: false,
    };
  }

  // Boundaries (4s & 6s)
  if (/(six|four|boundar)/.test(q)) {
    const b1 = state.innings1?.boundaries || { fours: 0, sixes: 0 };
    const b2 = state.innings2?.boundaries || { fours: 0, sixes: 0 };
    return {
      answer: `Boundaries so far: ${b1.fours + b2.fours} fours and ${b1.sixes + b2.sixes} sixes overall (${activeInn.boundaries.fours} fours, ${activeInn.boundaries.sixes} sixes in innings ${activeInn.innings}).`,
      grounded: true,
      refused: false,
    };
  }

  // Target / equation / need to win
  if (/(target|need|chase|required|rrr)/.test(q)) {
    if (state.innings === 1) {
      return {
        answer: `Innings 1 is still underway (${activeInn.battingTeam.name} ${activeInn.runs}/${activeInn.wickets} in ${activeInn.overs}/${activeInn.oversLimit} overs), so the target has not been set yet.`,
        grounded: true,
        refused: false,
      };
    }
    if (state.resultText) {
      return { answer: state.resultText, grounded: true, refused: false };
    }
    return {
      answer: `${activeInn.battingTeam.name} need ${state.scoreboard.runsNeeded} runs from ${state.scoreboard.ballsRemaining} ball(s) to chase the target of ${state.target} (required run rate ${state.scoreboard.requiredRunRate}).`,
      grounded: true,
      refused: false,
    };
  }

  // Who is batting / at crease / bowling right now
  if (/(who\s+is\s+bat|at\s+the\s+crease|striker|non[- ]?striker)/.test(q)) {
    return {
      answer: `At the crease for ${activeInn.battingTeam.name}: ${activeInn.striker} (on strike) and ${activeInn.nonStriker}.`,
      grounded: true,
      refused: false,
    };
  }
  if (/(who\s+is\s+bowl|current\s+bowl)/.test(q)) {
    return {
      answer: `Current bowler is ${activeInn.currentBowler} for ${activeInn.bowlingTeam.name}.`,
      grounded: true,
      refused: false,
    };
  }

  // Last ball
  if (/(last\s+ball|recent\s+ball|previous\s+ball|latest\s+ball)/.test(q)) {
    const lb = activeInn.lastBall;
    if (!lb) {
      return { answer: 'No ball has been bowled in the current innings yet.', grounded: true, refused: false };
    }
    return {
      answer: `Last ball (seq ${lb.seq}, over ${lb.overDisplay}): ${lb.bowler} to ${lb.batter} — ${lb.label} (${lb.runs} run(s)${lb.isWicket ? `, wicket: ${lb.wicketKind}` : ''}).`,
      grounded: true,
      refused: false,
    };
  }

  // Current score / run rate / summary / status
  if (/(score|status|summary|run\s*rate|crr|over|how\s+is|what\s+is\s+happening|winning)/.test(q)) {
    let ans = `${state.title}: ${activeInn.battingTeam.name} are ${activeInn.runs}/${activeInn.wickets} in ${activeInn.overs}/${activeInn.oversLimit} overs (CRR ${activeInn.runRate}).`;
    if (state.innings === 2 && state.target) {
      ans += ` Target is ${state.target}; ${state.scoreboard.runsNeeded} needed from ${state.scoreboard.ballsRemaining} ball(s).`;
    }
    if (state.resultText) {
      ans += ` Result: ${state.resultText}.`;
    }
    return { answer: ans, grounded: true, refused: false };
  }

  // Conservative fallback: do NOT invent answers to unknown questions
  return {
    answer: `I couldn't verify an answer to "${question}" from the stored match data alone. Try asking about the live score, run rate, top scorer, top wicket-taker, extras, boundaries, highest over, target, or a specific player's stats.`,
    grounded: true,
    refused: true,
  };
}

/**
 * Answers a fan's question grounded strictly in stored DB match statistics.
 * Never invents numbers and refuses questions outside recorded match data.
 */
export async function askTheMatch({ question, state, summaries = [] }) {
  const cleanQ = String(question || '').trim();
  if (!cleanQ) {
    return {
      answer: 'Please enter a question about the match.',
      grounded: true,
      refused: true,
      provider: 'guardrail',
      sources: [],
    };
  }

  const qLower = cleanQ.toLowerCase();
  // Hard guardrail check BEFORE calling any LLM
  if (OUT_OF_SCOPE_PATTERNS.some((p) => p.test(qLower))) {
    return {
      answer:
        "I can only answer questions supported by this match's stored ball-by-ball data. I don't have external info like weather, crowd numbers, ball speed, career stats, or future predictions.",
      grounded: true,
      refused: true,
      provider: 'guardrail',
      sources: ['stored-ball-data'],
    };
  }

  const factSheet = buildMatchFactSheet(state, summaries);
  const factsJson = JSON.stringify(factSheet);
  const deterministic = answerDeterministically(cleanQ, state);

  // If the question is already a clean refusal (unsupported topic), don't tempt the LLM to guess
  if (deterministic.refused) {
    return {
      answer: deterministic.answer,
      grounded: true,
      refused: true,
      provider: 'guardrail',
      sources: ['match-fact-sheet'],
    };
  }

  const llm = await callLLM({
    systemPrompt:
      'You are Krikbuzz Live Match Assistant. Answer ONLY using facts explicitly present in the provided JSON Match Fact Sheet. ' +
      'STRICT RULES: ' +
      '1) NEVER invent, estimate, or round any number not in the JSON. ' +
      '2) If the JSON does not contain the answer, say "I cannot answer that from the stored match data." ' +
      '3) Keep your answer concise (1 to 3 sentences).',
    userPrompt: `Match Fact Sheet:\n${factsJson}\n\nQuestion: ${cleanQ}`,
    temperature: 0.1,
    maxTokens: 160,
  });

  if (llm?.text) {
    const answerText = llm.text.replace(/\s+/g, ' ').trim();
    const check = verifyNumericGrounding(answerText, factsJson);
    if (check.grounded) {
      return {
        answer: answerText,
        grounded: true,
        refused: /cannot answer|can't answer|don't have/i.test(answerText),
        provider: llm.provider,
        sources: ['match-fact-sheet', `cycle-${state.cycle}`, `seq-${state.lastSeq}`],
      };
    }
    // LLM hallucinated an ungrounded number — fall back cleanly to SQL-computed answer!
    console.warn(
      `[askMatch] Rejected ungrounded LLM numbers (${check.ungrounded.join(', ')}); using deterministic fallback.`
    );
  }

  return {
    answer: deterministic.answer,
    grounded: true,
    refused: deterministic.refused,
    provider: 'grounded-fallback',
    sources: ['match-fact-sheet', `cycle-${state.cycle}`, `seq-${state.lastSeq}`],
  };
}
