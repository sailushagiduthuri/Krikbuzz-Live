import { callLLM, verifyNumericGrounding } from './ai.js';

function pick(arr, seed) {
  return arr[Math.abs(seed) % arr.length];
}

export function buildDeterministicCommentary(ball, scoreboard) {
  const s = ball.seq || 0;
  const { batter, bowler, runsOffBat, extraType, isWicket, wicketKind, fielder } = ball;
  const team = scoreboard?.battingTeam || 'BAT';
  const score = scoreboard ? `${scoreboard.runs}/${scoreboard.wickets}` : '';
  const ov = ball.overDisplay || `${ball.over - 1}.${ball.ballInOver}`;

  if (isWicket) {
    const how =
      wicketKind === 'caught'
        ? `caught by ${fielder || 'the fielder'}`
        : wicketKind === 'lbw'
        ? 'trapped LBW'
        : wicketKind === 'run out'
        ? `run out (${fielder || 'direct hit'})`
        : 'clean bowled';
    return pick(
      [
        `WICKET! ${bowler} strikes — ${batter} is ${how}! ${team} slip to ${score} at ${ov}.`,
        `OUT! Big breakthrough for ${bowler} as ${batter} departs (${how}). Score: ${score}.`,
        `GONE! ${batter} falls ${how} off ${bowler}, huge roar as ${team} move to ${score}.`,
      ],
      s
    );
  }

  if (extraType === 'wide') {
    return pick(
      [
        `Wide ball from ${bowler}, drifting outside the guideline — free run takes ${team} to ${score}.`,
        `Strays down the corridor, called wide by the umpire. ${team} now ${score} (${ov}).`,
      ],
      s
    );
  }

  if (extraType === 'no-ball') {
    const added = runsOffBat > 0 ? ` and ${batter} puts it away for ${runsOffBat}` : '';
    return `No-ball from ${bowler}${added}! Extra run conceded, ${team} move to ${score}.`;
  }

  if (runsOffBat === 6) {
    return pick(
      [
        `SIX! ${batter} launches ${bowler} deep into the stands! ${team} surge to ${score} (${ov}).`,
        `MASSIVE! Clean swing from ${batter} off ${bowler} for 6 — ${team} reach ${score}!`,
        `BOOM! ${batter} sends ${bowler} sailing over the rope for 6. Now ${score}!`,
      ],
      s
    );
  }

  if (runsOffBat === 4) {
    return pick(
      [
        `FOUR! ${batter} pierces the gap off ${bowler} — racing away to the boundary. ${team} ${score}.`,
        `CRACKING SHOT! ${batter} times ${bowler} cleanly for 4, taking ${team} to ${score} (${ov}).`,
        `FOUR! Crisp strokeplay from ${batter} against ${bowler}. Score moves to ${score}.`,
      ],
      s
    );
  }

  if (runsOffBat === 3) {
    return `Great running! ${batter} pushes ${bowler} into the deep and completes 3 runs. ${team} ${score}.`;
  }
  if (runsOffBat === 2) {
    return `${batter} works ${bowler} into space and sprints back for 2. ${team} now ${score} (${ov}).`;
  }
  if (runsOffBat === 1) {
    return pick(
      [
        `${batter} rotates strike off ${bowler} with a smart single. ${team} ${score} (${ov}).`,
        `Tapped away for 1 by ${batter} off ${bowler} — keeps the scoreboard ticking at ${score}.`,
      ],
      s
    );
  }

  return pick(
    [
      `Dot ball! Tight line from ${bowler}, ${batter} can only defend. ${team} stay at ${score} (${ov}).`,
      `No run. ${bowler} beats the bat of ${batter} — good pressure at ${score} (${ov}).`,
    ],
    s
  );
}

/**
 * Generates ONE crisp line of AI commentary strictly from ball data.
 * Never blocks the live ball feed and rejects any ungrounded numbers from the LLM.
 */
export async function generateBallCommentary(ball, scoreboard) {
  const facts = {
    overBall: ball.overDisplay,
    bowler: ball.bowler,
    batter: ball.batter,
    runsOffBat: ball.runsOffBat,
    extraType: ball.extraType,
    extraRuns: ball.extraRuns,
    totalRunsThisBall: ball.runs,
    isWicket: ball.isWicket,
    wicketKind: ball.wicketKind,
    fielder: ball.fielder,
    battingTeam: scoreboard?.battingTeam,
    score: scoreboard ? `${scoreboard.runs}/${scoreboard.wickets}` : null,
    overs: scoreboard?.overs,
    runRate: scoreboard?.runRate,
  };
  const factsJson = JSON.stringify(facts);

  const llm = await callLLM({
    systemPrompt:
      'You are an energetic cricket commentator. Write EXACTLY ONE short sentence (max 22 words) describing this ball. ' +
      'Use ONLY the numbers and names present in the JSON data. NEVER invent shot speeds, distances, stadium facts, or player records.',
    userPrompt: `Ball data: ${factsJson}`,
    temperature: 0.4,
    maxTokens: 55,
  });

  if (llm?.text) {
    const oneLine = llm.text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
    const check = verifyNumericGrounding(oneLine, factsJson, ['0', '1', '2', '3', '4', '6']);
    if (check.grounded && oneLine.length > 8 && oneLine.length <= 200) {
      return { commentary: oneLine, provider: llm.provider };
    }
  }

  return {
    commentary: buildDeterministicCommentary(ball, scoreboard),
    provider: 'grounded-fallback',
  };
}
