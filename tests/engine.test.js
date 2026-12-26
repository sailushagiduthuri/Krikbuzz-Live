import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatOvers,
  calcRunRate,
  runsToBucket,
  scorePrediction,
  computeInningsStats,
  computeMatchSnapshot,
  isPredictionOpen,
} from '../server/src/cricket/engine.js';
import { DEMO_TEAMS } from '../server/src/cricket/teams.js';
import { checkDeterministicModeration } from '../server/src/services/moderation.js';
import { verifyNumericGrounding } from '../server/src/services/ai.js';
import { answerDeterministically } from '../server/src/services/askMatch.js';

function makeMatch(overrides = {}) {
  return {
    id: 'demo',
    title: 'Mumbai Mavericks vs Bengaluru Blazers',
    short_title: 'MUM vs BLR',
    venue: 'Wankhede Stadium, Mumbai',
    format: 'T6',
    overs_limit: 6,
    team_a_json: JSON.stringify(DEMO_TEAMS.A),
    team_b_json: JSON.stringify(DEMO_TEAMS.B),
    batting_first: 'A',
    status: 'live',
    cycle: 1,
    innings: 1,
    last_seq: 0,
    target: null,
    is_demo: 1,
    ...overrides,
  };
}

function makeBall(seq, over, ballInOver, overrides = {}) {
  const runsOffBat = overrides.runs_off_bat ?? 0;
  const extraRuns = overrides.extra_runs ?? 0;
  return {
    id: `b-${seq}`,
    match_id: 'demo',
    seq,
    cycle: 1,
    innings: 1,
    over_number: over,
    ball_in_over: ballInOver,
    batter: 'R. Sharma',
    non_striker: 'I. Kishan',
    bowler: 'M. Siraj',
    runs_off_bat: runsOffBat,
    extra_runs: extraRuns,
    total_runs: runsOffBat + extraRuns,
    extra_type: null,
    is_legal: 1,
    is_wicket: 0,
    wicket_kind: null,
    dismissed_batter: null,
    fielder: null,
    label: String(runsOffBat),
    scoreboard_json: '{}',
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

test('formatOvers and calcRunRate compute exact legal-ball overs and run rate', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(10), '1.4');
  assert.equal(calcRunRate(0, 0), '0.00');
  assert.equal(calcRunRate(12, 6), '12.00');
  assert.equal(calcRunRate(15, 10), '9.00');
});

test('runsToBucket and scorePrediction enforce 10/3/0 scoring rubric', () => {
  assert.equal(runsToBucket(0), '0-5');
  assert.equal(runsToBucket(5), '0-5');
  assert.equal(runsToBucket(6), '6-10');
  assert.equal(runsToBucket(10), '6-10');
  assert.equal(runsToBucket(11), '11+');
  assert.equal(runsToBucket(24), '11+');

  assert.deepEqual(scorePrediction('0-5', 4), { actualBucket: '0-5', points: 10 });
  assert.deepEqual(scorePrediction('0-5', 8), { actualBucket: '6-10', points: 3 });
  assert.deepEqual(scorePrediction('0-5', 14), { actualBucket: '11+', points: 0 });
  assert.deepEqual(scorePrediction('6-10', 12), { actualBucket: '11+', points: 3 });
  assert.deepEqual(scorePrediction('11+', 18), { actualBucket: '11+', points: 10 });
});

test('computeInningsStats handles extras (wides/no-balls) without counting as legal balls', () => {
  const match = makeMatch();
  const balls = [
    makeBall(1, 1, 1, { runs_off_bat: 4, label: '4' }),
    makeBall(2, 1, 1, { extra_runs: 1, extra_type: 'wide', is_legal: 0, label: 'Wd' }),
    makeBall(3, 1, 2, { runs_off_bat: 6, label: '6' }),
    makeBall(4, 1, 2, { runs_off_bat: 1, extra_runs: 1, extra_type: 'no-ball', is_legal: 0, label: 'Nb+1' }),
    makeBall(5, 1, 3, { is_wicket: 1, wicket_kind: 'bowled', dismissed_batter: 'R. Sharma', label: 'W' }),
  ];

  const stats = computeInningsStats(balls, match, 1);
  assert.equal(stats.runs, 13); // 4 + 1 + 6 + 2 + 0
  assert.equal(stats.legalBalls, 3);
  assert.equal(stats.overs, '0.3');
  assert.equal(stats.wickets, 1);
  assert.equal(stats.extras.total, 2);
  assert.equal(stats.extras.wides, 1);
  assert.equal(stats.extras.noBalls, 1);
  assert.equal(stats.runRate, '26.00');
});

test('isPredictionOpen locks an over as soon as ball 1 is bowled', () => {
  const match = makeMatch();
  const emptyState = computeMatchSnapshot(match, []);
  assert.equal(isPredictionOpen(emptyState, 1, 1).ok, true);
  assert.equal(isPredictionOpen(emptyState, 1, 2).ok, true);
  assert.equal(isPredictionOpen(emptyState, 1, 7).ok, false);

  const afterBall1 = computeMatchSnapshot(match, [
    makeBall(1, 1, 1, { runs_off_bat: 1, label: '1' }),
  ]);
  assert.equal(isPredictionOpen(afterBall1, 1, 1).ok, false);
  assert.equal(isPredictionOpen(afterBall1, 1, 1).status, 409);
  assert.equal(isPredictionOpen(afterBall1, 1, 2).ok, true);
});

test('moderation allows normal cricket banter and blocks abusive messages', () => {
  assert.equal(checkDeterministicModeration('What a massive six by Rohit!').allowed, true);
  assert.equal(checkDeterministicModeration('Bumrah bowling fire today').allowed, true);
  assert.equal(checkDeterministicModeration('you are a fucking idiot').allowed, false);
  assert.equal(checkDeterministicModeration('I will kill you').allowed, false);
  assert.equal(checkDeterministicModeration('madarchod umpire').allowed, false);
});

test('verifyNumericGrounding rejects hallucinated stats not in fact sheet', () => {
  const facts = JSON.stringify({ batter: 'R. Sharma', runs: 24, balls: 10, strikeRate: '240.0' });
  assert.equal(verifyNumericGrounding('R. Sharma has 24 runs off 10 balls.', facts).grounded, true);
  const bad = verifyNumericGrounding('R. Sharma smashed 58 runs at 148 km/h.', facts);
  assert.equal(bad.grounded, false);
  assert.ok(bad.ungrounded.includes('58'));
  assert.ok(bad.ungrounded.includes('148'));
});

test('askMatch deterministic engine answers grounded stats and refuses out-of-scope questions', () => {
  const match = makeMatch({ last_seq: 2 });
  const state = computeMatchSnapshot(match, [
    makeBall(1, 1, 1, { batter: 'R. Sharma', runs_off_bat: 6, label: '6' }),
    makeBall(2, 1, 2, { batter: 'I. Kishan', runs_off_bat: 4, label: '4' }),
  ]);

  const top = answerDeterministically('Who is the top scorer?', state);
  assert.equal(top.refused, false);
  assert.match(top.answer, /R\. Sharma/);
  assert.match(top.answer, /6 runs/);

  const weather = answerDeterministically('What is the weather in Mumbai today?', state);
  assert.equal(weather.refused, true);
  assert.match(weather.answer, /can't answer/i);
});
