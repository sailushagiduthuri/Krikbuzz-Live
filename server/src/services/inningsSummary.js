import { callLLM, verifyNumericGrounding } from './ai.js';

export function buildDeterministicInningsSummary(innStats, matchTitle) {
  const topBat = [...innStats.batters].sort(
    (a, b) => b.runs - a.runs || a.balls - b.balls
  )[0];
  const topBowl = [...innStats.bowlers].sort(
    (a, b) => b.wickets - a.wickets || Number(a.economy) - Number(b.economy)
  )[0];
  const bigOver = [...innStats.overSummaries].sort((a, b) => b.runs - a.runs)[0];

  const headline = `${innStats.battingTeam.name} posted ${innStats.runs}/${innStats.wickets} in ${innStats.overs} overs (RR ${innStats.runRate})`;

  const highlights = [
    topBat
      ? `Top knock: ${topBat.name} scored ${topBat.runs} off ${topBat.balls} balls (${topBat.fours}x4, ${topBat.sixes}x6, SR ${topBat.strikeRate}).`
      : `Team finished with ${innStats.boundaries.fours} fours and ${innStats.boundaries.sixes} sixes.`,
    topBowl
      ? `Bowling standout: ${topBowl.name} returned ${topBowl.wickets}/${topBowl.runs} in ${topBowl.overs} overs (Econ ${topBowl.economy}).`
      : `Extras conceded in the innings totaled ${innStats.extras.total}.`,
    bigOver
      ? `Momentum over: Over ${bigOver.over} (bowled by ${bigOver.bowler}) produced ${bigOver.runs} runs and ${bigOver.wickets} wicket(s).`
      : `${matchTitle} moves to the next stage after ${innStats.overs} overs.`,
  ];

  return { headline, highlights, provider: 'grounded-fallback' };
}

/**
 * G2: Generates an AI innings summary with exactly 3 grounded highlights when an innings ends.
 */
export async function generateInningsSummary(innStats, matchTitle) {
  const facts = {
    matchTitle,
    innings: innStats.innings,
    battingTeam: innStats.battingTeam.name,
    bowlingTeam: innStats.bowlingTeam.name,
    runs: innStats.runs,
    wickets: innStats.wickets,
    overs: innStats.overs,
    runRate: innStats.runRate,
    extras: innStats.extras,
    boundaries: innStats.boundaries,
    topBatters: [...innStats.batters]
      .sort((a, b) => b.runs - a.runs)
      .slice(0, 3)
      .map((b) => ({
        name: b.name,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.strikeRate,
      })),
    topBowlers: [...innStats.bowlers]
      .sort((a, b) => b.wickets - a.wickets || Number(a.economy) - Number(b.economy))
      .slice(0, 3)
      .map((bw) => ({
        name: bw.name,
        wickets: bw.wickets,
        runs: bw.runs,
        overs: bw.overs,
        economy: bw.economy,
      })),
    overSummaries: innStats.overSummaries.map((o) => ({
      over: o.over,
      runs: o.runs,
      wickets: o.wickets,
      bowler: o.bowler,
    })),
  };
  const factsJson = JSON.stringify(facts);

  const llm = await callLLM({
    systemPrompt:
      'Summarize this cricket innings strictly from the JSON data. Return ONLY raw JSON: ' +
      '{"headline": "short summary line", "highlights": ["point 1", "point 2", "point 3"]}. ' +
      'Exactly 3 crisp highlights. NEVER invent any numbers.',
    userPrompt: factsJson,
    temperature: 0.25,
    maxTokens: 200,
  });

  if (llm?.text) {
    try {
      const m = llm.text.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        if (
          typeof parsed.headline === 'string' &&
          Array.isArray(parsed.highlights) &&
          parsed.highlights.length === 3
        ) {
          const combined = `${parsed.headline} ${parsed.highlights.join(' ')}`;
          const check = verifyNumericGrounding(combined, factsJson);
          if (check.grounded) {
            return {
              headline: parsed.headline.trim(),
              highlights: parsed.highlights.map((h) => String(h).trim()),
              provider: llm.provider,
            };
          }
        }
      }
    } catch {
      // fall through to grounded fallback
    }
  }

  return buildDeterministicInningsSummary(innStats, matchTitle);
}
