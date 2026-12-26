// Pure cricket scoring, replay reconstruction, and prediction bucket logic.

export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'];

export function runsToBucket(runs) {
  const n = Number(runs) || 0;
  if (n <= 5) return '0-5';
  if (n <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = runsToBucket(actualRuns);
  const pIdx = PREDICTION_BUCKETS.indexOf(predictedBucket);
  const aIdx = PREDICTION_BUCKETS.indexOf(actualBucket);
  if (pIdx === -1 || aIdx === -1) {
    return { actualBucket, points: 0 };
  }
  const diff = Math.abs(pIdx - aIdx);
  const points = diff === 0 ? 10 : diff === 1 ? 3 : 0;
  return { actualBucket, points };
}

export function formatOvers(legalBalls) {
  const lb = Math.max(0, Number(legalBalls) || 0);
  const completed = Math.floor(lb / 6);
  const remainder = lb % 6;
  return `${completed}.${remainder}`;
}

export function calcRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return '0.00';
  return ((runs * 6) / legalBalls).toFixed(2);
}

export function getTeamsForMatch(match) {
  const teamA =
    typeof match.team_a_json === 'string'
      ? JSON.parse(match.team_a_json)
      : match.teamA;
  const teamB =
    typeof match.team_b_json === 'string'
      ? JSON.parse(match.team_b_json)
      : match.teamB;
  return { teamA, teamB };
}

export function getInningsTeams(match, innings) {
  const { teamA, teamB } = getTeamsForMatch(match);
  const battingFirstIsA = (match.batting_first || match.battingFirst || 'A') === 'A';
  if (innings === 1) {
    return battingFirstIsA
      ? { batting: teamA, bowling: teamB }
      : { batting: teamB, bowling: teamA };
  }
  return battingFirstIsA
    ? { batting: teamB, bowling: teamA }
    : { batting: teamA, bowling: teamB };
}

export function normalizeBallRow(row) {
  const scoreboard =
    typeof row.scoreboard_json === 'string'
      ? JSON.parse(row.scoreboard_json)
      : row.scoreboard || null;
  return {
    id: row.id,
    matchId: row.match_id || row.matchId,
    seq: Number(row.seq),
    cycle: Number(row.cycle),
    innings: Number(row.innings),
    over: Number(row.over_number ?? row.over),
    ballInOver: Number(row.ball_in_over ?? row.ballInOver),
    overDisplay: `${Number(row.over_number ?? row.over) - 1}.${Number(
      row.ball_in_over ?? row.ballInOver
    )}`,
    batter: row.batter,
    nonStriker: row.non_striker ?? row.nonStriker,
    bowler: row.bowler,
    runsOffBat: Number(row.runs_off_bat ?? row.runsOffBat ?? 0),
    extraRuns: Number(row.extra_runs ?? row.extraRuns ?? 0),
    runs: Number(row.total_runs ?? row.runs ?? 0),
    extraType: row.extra_type ?? row.extraType ?? null,
    isLegal: Boolean(row.is_legal ?? row.isLegal),
    isWicket: Boolean(row.is_wicket ?? row.isWicket),
    wicketKind: row.wicket_kind ?? row.wicketKind ?? null,
    dismissedBatter: row.dismissed_batter ?? row.dismissedBatter ?? null,
    fielder: row.fielder ?? row.fielder ?? null,
    label: row.label,
    scoreboard,
    commentary: row.commentary || null,
    commentaryProvider: row.commentary_provider || row.commentaryProvider || null,
    createdAt: row.created_at || row.createdAt,
  };
}

/**
 * Computes full authoritative innings statistics directly from stored ball rows.
 */
export function computeInningsStats(balls, match, innings) {
  const { batting, bowling } = getInningsTeams(match, innings);
  const oversLimit = Number(match.overs_limit || match.oversLimit || 6);
  const maxLegalBalls = oversLimit * 6;
  const maxWickets = Math.max(1, (batting.players?.length || 11) - 1);

  const inningsBalls = balls
    .filter((b) => Number(b.innings) === Number(innings))
    .sort((a, b) => Number(a.seq) - Number(b.seq));

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let wides = 0;
  let noBalls = 0;
  let fours = 0;
  let sixes = 0;
  let dots = 0;

  const battersMap = new Map();
  const ensureBatter = (name) => {
    if (!battersMap.has(name)) {
      battersMap.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissal: 'not out',
      });
    }
    return battersMap.get(name);
  };

  const bowlersMap = new Map();
  const ensureBowler = (name) => {
    if (!bowlersMap.has(name)) {
      bowlersMap.set(name, {
        name,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
        dots: 0,
      });
    }
    return bowlersMap.get(name);
  };

  const overSummaries = new Map();
  const fallOfWickets = [];

  for (const b of inningsBalls) {
    const runsOffBat = Number(b.runs_off_bat ?? b.runsOffBat ?? 0);
    const extraRuns = Number(b.extra_runs ?? b.extraRuns ?? 0);
    const totalRuns = Number(b.total_runs ?? b.runs ?? runsOffBat + extraRuns);
    const extraType = b.extra_type ?? b.extraType ?? null;
    const isLegal = Boolean(b.is_legal ?? b.isLegal);
    const isWicket = Boolean(b.is_wicket ?? b.isWicket);
    const overNum = Number(b.over_number ?? b.over);

    runs += totalRuns;
    if (isLegal) legalBalls += 1;
    if (extraType === 'wide') wides += extraRuns;
    if (extraType === 'no-ball') noBalls += extraRuns;
    if (runsOffBat === 4) fours += 1;
    if (runsOffBat === 6) sixes += 1;
    if (totalRuns === 0 && isLegal) dots += 1;

    const bat = ensureBatter(b.batter);
    ensureBatter(b.non_striker ?? b.nonStriker);
    bat.runs += runsOffBat;
    if (extraType !== 'wide') {
      bat.balls += 1;
    }
    if (runsOffBat === 4) bat.fours += 1;
    if (runsOffBat === 6) bat.sixes += 1;

    const bowl = ensureBowler(b.bowler);
    bowl.runs += totalRuns;
    if (isLegal) bowl.legalBalls += 1;
    if (extraType === 'wide') bowl.wides += 1;
    if (extraType === 'no-ball') bowl.noBalls += 1;
    if (totalRuns === 0 && isLegal) bowl.dots += 1;

    if (!overSummaries.has(overNum)) {
      overSummaries.set(overNum, {
        over: overNum,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        bowler: b.bowler,
        balls: [],
      });
    }
    const os = overSummaries.get(overNum);
    os.runs += totalRuns;
    if (isLegal) os.legalBalls += 1;
    os.balls.push(b.label);

    if (isWicket) {
      wickets += 1;
      os.wickets += 1;
      const wicketKind = b.wicket_kind ?? b.wicketKind ?? 'out';
      const dismissedName = b.dismissed_batter ?? b.dismissedBatter ?? b.batter;
      const fielder = b.fielder || null;
      const dismissed = ensureBatter(dismissedName);
      dismissed.isOut = true;
      dismissed.dismissal =
        wicketKind === 'caught'
          ? `c ${fielder || 'sub'} b ${b.bowler}`
          : wicketKind === 'lbw'
          ? `lbw b ${b.bowler}`
          : wicketKind === 'run out'
          ? `run out (${fielder || 'direct'})`
          : `b ${b.bowler}`;

      if (wicketKind !== 'run out') {
        bowl.wickets += 1;
      }

      fallOfWickets.push({
        wicketNumber: wickets,
        score: runs,
        over: formatOvers(legalBalls),
        batter: dismissedName,
        bowler: b.bowler,
        kind: wicketKind,
      });
    }
  }

  // Determine current striker, non-striker, and bowler
  const lineup = batting.players || [];
  let striker = lineup[0] || 'Batter 1';
  let nonStriker = lineup[1] || 'Batter 2';
  let nextBatterIdx = 2;
  const outSet = new Set();

  for (const b of inningsBalls) {
    const isLegal = Boolean(b.is_legal ?? b.isLegal);
    const runsOffBat = Number(b.runs_off_bat ?? b.runsOffBat ?? 0);
    const isWicket = Boolean(b.is_wicket ?? b.isWicket);
    const dismissedName = b.dismissed_batter ?? b.dismissedBatter ?? b.batter;
    striker = b.batter;
    nonStriker = b.non_striker ?? b.nonStriker;

    if (isWicket) {
      outSet.add(dismissedName);
      // pick next unused player
      let replacement = null;
      while (nextBatterIdx < lineup.length) {
        const candidate = lineup[nextBatterIdx++];
        if (candidate !== striker && candidate !== nonStriker && !outSet.has(candidate)) {
          replacement = candidate;
          break;
        }
      }
      if (replacement) {
        if (dismissedName === striker) {
          striker = replacement;
        } else {
          nonStriker = replacement;
        }
      }
    }

    // Rotate strike on odd runs off bat
    if (runsOffBat % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    // End of over strike rotation
    const overComplete = isLegal && legalBalls > 0;
    const os = overSummaries.get(Number(b.over_number ?? b.over));
    if (isLegal && os && os.legalBalls === 6) {
      // Only rotate if this ball was the 6th legal ball of that over
      const sameOverLegalSoFar = inningsBalls
        .filter((x) => Number(x.over_number ?? x.over) === Number(b.over_number ?? b.over) && Number(x.seq) <= Number(b.seq) && Boolean(x.is_legal ?? x.isLegal))
        .length;
      if (sameOverLegalSoFar === 6 && overComplete) {
        [striker, nonStriker] = [nonStriker, striker];
      }
    }
  }

  // Choose current bowler (rotates each over)
  const completedOvers = Math.floor(legalBalls / 6);
  const bowlersList = bowling.bowlers || ['Bowler 1', 'Bowler 2'];
  const currentBowler = bowlersList[completedOvers % bowlersList.length];

  const isAllOut = wickets >= maxWickets;
  const isOversComplete = legalBalls >= maxLegalBalls;
  const target = innings === 2 ? Number(match.target || 0) : null;
  const isTargetChased = Boolean(target && runs >= target);
  const isComplete = isAllOut || isOversComplete || isTargetChased;

  const ballsRemaining = Math.max(0, maxLegalBalls - legalBalls);
  const runsNeeded = target ? Math.max(0, target - runs) : null;
  const requiredRunRate =
    target && ballsRemaining > 0 && runsNeeded > 0
      ? ((runsNeeded * 6) / ballsRemaining).toFixed(2)
      : target && runsNeeded === 0
      ? '0.00'
      : null;

  const batters = Array.from(battersMap.values()).map((bat) => ({
    ...bat,
    strikeRate: bat.balls > 0 ? ((bat.runs * 100) / bat.balls).toFixed(1) : '0.0',
    isOnStrike: !isComplete && bat.name === striker && !bat.isOut,
    isAtCrease:
      !isComplete && (bat.name === striker || bat.name === nonStriker) && !bat.isOut,
  }));

  const bowlers = Array.from(bowlersMap.values()).map((bowl) => ({
    ...bowl,
    overs: formatOvers(bowl.legalBalls),
    economy:
      bowl.legalBalls > 0 ? ((bowl.runs * 6) / bowl.legalBalls).toFixed(2) : '0.00',
  }));

  const oversArray = Array.from(overSummaries.values())
    .sort((a, b) => a.over - b.over)
    .map((o) => ({
      ...o,
      bucket: runsToBucket(o.runs),
      isComplete: o.legalBalls >= 6 || isAllOut || isTargetChased,
    }));

  const currentOverNumber =
    legalBalls >= maxLegalBalls ? oversLimit : Math.floor(legalBalls / 6) + 1;
  const currentOverSummary = oversArray.find((o) => o.over === currentOverNumber);
  const currentOverBalls = currentOverSummary ? currentOverSummary.balls : [];

  // Over lock semantics: once at least 1 ball (legal or extra) has been bowled in over N, over N is locked.
  const startedOvers = new Set(inningsBalls.map((b) => Number(b.over_number ?? b.over)));
  const maxStartedOver = startedOvers.size > 0 ? Math.max(...startedOvers) : 0;

  return {
    innings: Number(innings),
    battingTeam: { code: batting.code, name: batting.name, color: batting.color },
    bowlingTeam: { code: bowling.code, name: bowling.name, color: bowling.color },
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    oversLimit,
    runRate: calcRunRate(runs, legalBalls),
    target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate,
    extras: { total: wides + noBalls, wides, noBalls },
    boundaries: { fours, sixes },
    dots,
    striker,
    nonStriker,
    currentBowler,
    currentOver: currentOverNumber,
    maxStartedOver,
    currentOverBalls,
    batters,
    bowlers,
    overSummaries: oversArray,
    fallOfWickets,
    isAllOut,
    isOversComplete,
    isTargetChased,
    isComplete,
    lastBall: inningsBalls.length > 0 ? normalizeBallRow(inningsBalls[inningsBalls.length - 1]) : null,
  };
}

/**
 * Computes full match state (both innings + compact live scoreboard snapshot).
 */
export function computeMatchSnapshot(match, cycleBalls) {
  const inn1 = computeInningsStats(cycleBalls, match, 1);
  const inn2 =
    Number(match.innings) === 2 || cycleBalls.some((b) => Number(b.innings) === 2)
      ? computeInningsStats(cycleBalls, match, 2)
      : null;

  const activeInnings = Number(match.innings) === 2 && inn2 ? inn2 : inn1;
  const target =
    match.target != null
      ? Number(match.target)
      : inn1.isComplete
      ? inn1.runs + 1
      : null;

  const { teamA, teamB } = getTeamsForMatch(match);

  // Compact scoreboard attached to every ball & WS snapshot
  const compactScoreboard = {
    cycle: Number(match.cycle),
    innings: activeInnings.innings,
    status: match.status,
    battingTeam: activeInnings.battingTeam.code,
    battingTeamName: activeInnings.battingTeam.name,
    bowlingTeam: activeInnings.bowlingTeam.code,
    bowlingTeamName: activeInnings.bowlingTeam.name,
    runs: activeInnings.runs,
    wickets: activeInnings.wickets,
    legalBalls: activeInnings.legalBalls,
    overs: activeInnings.overs,
    oversLimit: activeInnings.oversLimit,
    runRate: activeInnings.runRate,
    target,
    runsNeeded:
      activeInnings.innings === 2 && target != null
        ? Math.max(0, target - activeInnings.runs)
        : null,
    ballsRemaining:
      activeInnings.innings === 2 ? activeInnings.ballsRemaining : null,
    requiredRunRate: activeInnings.requiredRunRate,
    currentOver: activeInnings.currentOver,
    maxStartedOver: activeInnings.maxStartedOver,
    currentOverBalls: activeInnings.currentOverBalls,
    striker: activeInnings.striker,
    nonStriker: activeInnings.nonStriker,
    bowler: activeInnings.currentBowler,
    resultText: match.result_text || null,
    winner: match.winner || null,
    innings1Score: {
      team: inn1.battingTeam.code,
      teamName: inn1.battingTeam.name,
      runs: inn1.runs,
      wickets: inn1.wickets,
      overs: inn1.overs,
      runRate: inn1.runRate,
    },
    innings2Score: inn2
      ? {
          team: inn2.battingTeam.code,
          teamName: inn2.battingTeam.name,
          runs: inn2.runs,
          wickets: inn2.wickets,
          overs: inn2.overs,
          runRate: inn2.runRate,
        }
      : null,
    activeBatters: activeInnings.batters
      .filter((b) => b.isAtCrease)
      .sort((a, b) => (b.isOnStrike ? 1 : 0) - (a.isOnStrike ? 1 : 0)),
    activeBowler:
      activeInnings.bowlers.find((b) => b.name === activeInnings.currentBowler) || {
        name: activeInnings.currentBowler,
        overs: '0.0',
        runs: 0,
        wickets: 0,
        economy: '0.00',
      },
  };

  return {
    id: match.id,
    title: match.title,
    shortTitle: match.short_title,
    venue: match.venue,
    format: match.format,
    oversLimit: Number(match.overs_limit),
    isDemo: Boolean(match.is_demo),
    status: match.status,
    cycle: Number(match.cycle),
    innings: Number(match.innings),
    lastSeq: Number(match.last_seq),
    target,
    winner: match.winner || null,
    resultText: match.result_text || null,
    teamA: { code: teamA.code, name: teamA.name, color: teamA.color, accent: teamA.accent },
    teamB: { code: teamB.code, name: teamB.name, color: teamB.color, accent: teamB.accent },
    scoreboard: compactScoreboard,
    innings1: inn1,
    innings2: inn2,
    nextPredictableOver:
      activeInnings.isComplete
        ? null
        : activeInnings.maxStartedOver + 1 <= activeInnings.oversLimit
        ? {
            innings: activeInnings.innings,
            over: activeInnings.maxStartedOver + 1,
          }
        : activeInnings.innings === 1
        ? { innings: 2, over: 1 }
        : null,
  };
}

/**
 * Checks whether predictions for (innings, over) are still open (unlocked).
 */
export function isPredictionOpen(matchState, innings, over) {
  const inn = Number(innings);
  const ov = Number(over);
  const oversLimit = Number(matchState.oversLimit || 6);

  if (inn !== 1 && inn !== 2) {
    return { ok: false, status: 400, error: 'innings must be 1 or 2' };
  }
  if (!Number.isInteger(ov) || ov < 1 || ov > oversLimit) {
    return {
      ok: false,
      status: 400,
      error: `over must be an integer between 1 and ${oversLimit}`,
    };
  }
  if (matchState.status === 'completed') {
    return {
      ok: false,
      status: 409,
      error: 'Match is completed; waiting for the next match cycle',
    };
  }
  if (inn < matchState.innings) {
    return {
      ok: false,
      status: 409,
      error: `Innings ${inn} is already completed; predictions are locked`,
    };
  }
  if (inn === matchState.innings) {
    const activeInn =
      inn === 2 && matchState.innings2 ? matchState.innings2 : matchState.innings1;
    if (activeInn && ov <= activeInn.maxStartedOver) {
      return {
        ok: false,
        status: 409,
        error: `Over ${ov} of innings ${inn} has already started; predictions are locked`,
      };
    }
    if (activeInn && activeInn.isComplete) {
      return {
        ok: false,
        status: 409,
        error: `Innings ${inn} is already complete; predictions are locked`,
      };
    }
  }
  return { ok: true };
}
