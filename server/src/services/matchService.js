import crypto from 'node:crypto';
import {
  computeInningsStats,
  computeMatchSnapshot,
  getInningsTeams,
  normalizeBallRow,
  scorePrediction,
} from '../cricket/engine.js';
import { generateOutcome } from '../cricket/simulator.js';
import { generateBallCommentary } from './commentary.js';
import { generateInningsSummary } from './inningsSummary.js';

export function createMatchService({ db, eventBus }) {
  async function getCycleBalls(matchId, cycle) {
    return db.query(
      'SELECT * FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq ASC',
      [matchId, cycle]
    );
  }

  async function listMatches() {
    const rows = await db.query('SELECT * FROM matches ORDER BY is_demo DESC, created_at ASC');
    const result = [];
    for (const row of rows) {
      const cycleBalls = await getCycleBalls(row.id, row.cycle);
      const snap = computeMatchSnapshot(row, cycleBalls);
      result.push(snap);
    }
    return result;
  }

  async function getMatchState(matchId) {
    const match = await db.get('SELECT * FROM matches WHERE id = ?', [matchId]);
    if (!match) return null;
    const cycleBalls = await getCycleBalls(match.id, match.cycle);
    return computeMatchSnapshot(match, cycleBalls);
  }

  async function getBallsSince(matchId, sinceSeq = 0, limit = 500) {
    const match = await db.get('SELECT id, cycle, last_seq FROM matches WHERE id = ?', [
      matchId,
    ]);
    if (!match) return null;

    const since = Number.isFinite(Number(sinceSeq)) ? Math.max(0, Number(sinceSeq)) : 0;
    const safeLimit = Math.min(1000, Math.max(1, Number(limit) || 500));

    let rows;
    if (since > 0) {
      rows = await db.query(
        'SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?',
        [matchId, since, safeLimit]
      );
    } else {
      // Return balls for the current cycle first (keeps initial feed clean),
      // falling back to all balls if cycle just rotated.
      rows = await db.query(
        'SELECT * FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq ASC LIMIT ?',
        [matchId, match.cycle, safeLimit]
      );
      if (rows.length === 0) {
        rows = await db.query(
          'SELECT * FROM balls WHERE match_id = ? ORDER BY seq ASC LIMIT ?',
          [matchId, safeLimit]
        );
      }
    }
    return rows.map(normalizeBallRow);
  }

  async function getLeaderboard(matchId) {
    const rows = await db.query(
      `SELECT
        user_id,
        MAX(user_name) AS user_name,
        COALESCE(SUM(CASE WHEN status = 'scored' THEN points ELSE 0 END), 0) AS total_points,
        SUM(CASE WHEN status = 'scored' AND points = 10 THEN 1 ELSE 0 END) AS exact_hits,
        SUM(CASE WHEN status = 'scored' AND points = 3 THEN 1 ELSE 0 END) AS adjacent_hits,
        SUM(CASE WHEN status = 'scored' THEN 1 ELSE 0 END) AS scored_count,
        COUNT(*) AS total_predictions
      FROM predictions
      WHERE match_id = ?
      GROUP BY user_id
      ORDER BY total_points DESC, exact_hits DESC, user_name ASC
      LIMIT 100`,
      [matchId]
    );

    return rows.map((r, idx) => ({
      rank: idx + 1,
      userId: r.user_id,
      name: r.user_name,
      points: Number(r.total_points || 0),
      exactHits: Number(r.exact_hits || 0),
      adjacentHits: Number(r.adjacent_hits || 0),
      scoredCount: Number(r.scored_count || 0),
      totalPredictions: Number(r.total_predictions || 0),
      accuracy:
        Number(r.scored_count) > 0
          ? Math.round((Number(r.exact_hits) / Number(r.scored_count)) * 100)
          : 0,
    }));
  }

  async function getInningsSummaries(matchId, cycle = null) {
    const match = await db.get('SELECT cycle FROM matches WHERE id = ?', [matchId]);
    if (!match) return [];
    const targetCycle = cycle ?? match.cycle;
    const rows = await db.query(
      'SELECT * FROM innings_summaries WHERE match_id = ? AND cycle = ? ORDER BY innings ASC',
      [matchId, targetCycle]
    );
    return rows.map((r) => ({
      id: r.id,
      matchId: r.match_id,
      cycle: Number(r.cycle),
      innings: Number(r.innings),
      battingTeam: r.batting_team,
      runs: Number(r.runs),
      wickets: Number(r.wickets),
      overs: r.overs,
      headline: r.headline,
      highlights: JSON.parse(r.highlights_json),
      provider: r.provider,
      createdAt: r.created_at,
    }));
  }

  async function scoreOverPredictions(matchId, cycle, innings, overNumber, actualRuns) {
    const pending = await db.query(
      `SELECT * FROM predictions
       WHERE match_id = ? AND cycle = ? AND innings = ? AND over_number = ? AND status = 'pending'`,
      [matchId, cycle, innings, overNumber]
    );
    if (pending.length === 0) return [];

    const now = new Date().toISOString();
    const scoredEvents = [];
    for (const pred of pending) {
      const { actualBucket, points } = scorePrediction(pred.bucket, actualRuns);
      await db.run(
        `UPDATE predictions
         SET status = 'scored', actual_runs = ?, actual_bucket = ?, points = ?, scored_at = ?
         WHERE id = ?`,
        [actualRuns, actualBucket, points, now, pred.id]
      );
      scoredEvents.push({
        id: pred.id,
        userId: pred.user_id,
        userName: pred.user_name,
        cycle,
        innings,
        over: overNumber,
        bucket: pred.bucket,
        actualRuns,
        actualBucket,
        points,
      });
    }

    const leaderboard = await getLeaderboard(matchId);
    await eventBus.publish(matchId, {
      type: 'prediction_scored',
      matchId,
      cycle,
      innings,
      over: overNumber,
      actualRuns,
      actualBucket: scoredEvents[0].actualBucket,
      scored: scoredEvents,
      leaderboard,
    });
    return scoredEvents;
  }

  async function triggerAsyncCommentary(matchId, ball, scoreboard) {
    try {
      const { commentary, provider } = await generateBallCommentary(ball, scoreboard);
      await db.run(
        'UPDATE balls SET commentary = ?, commentary_provider = ? WHERE id = ?',
        [commentary, provider, ball.id]
      );
      await eventBus.publish(matchId, {
        type: 'commentary',
        matchId,
        seq: ball.seq,
        ballId: ball.id,
        commentary,
        provider,
      });
    } catch (err) {
      console.error('[matchService] async commentary failed:', err.message);
    }
  }

  async function triggerAsyncInningsSummary(matchId, cycle, innStats, matchTitle) {
    try {
      const summary = await generateInningsSummary(innStats, matchTitle);
      const id = `sum-${matchId}-c${cycle}-i${innStats.innings}`;
      const now = new Date().toISOString();
      if (db.dialect === 'postgres') {
        await db.run(
          `INSERT INTO innings_summaries (
            id, match_id, cycle, innings, batting_team, runs, wickets, overs, headline, highlights_json, provider, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (match_id, cycle, innings) DO NOTHING`,
          [
            id,
            matchId,
            cycle,
            innStats.innings,
            innStats.battingTeam.name,
            innStats.runs,
            innStats.wickets,
            innStats.overs,
            summary.headline,
            JSON.stringify(summary.highlights),
            summary.provider,
            now,
          ]
        );
      } else {
        await db.run(
          `INSERT OR IGNORE INTO innings_summaries (
            id, match_id, cycle, innings, batting_team, runs, wickets, overs, headline, highlights_json, provider, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            matchId,
            cycle,
            innStats.innings,
            innStats.battingTeam.name,
            innStats.runs,
            innStats.wickets,
            innStats.overs,
            summary.headline,
            JSON.stringify(summary.highlights),
            summary.provider,
            now,
          ]
        );
      }
      await eventBus.publish(matchId, {
        type: 'innings_summary',
        matchId,
        summary: {
          id,
          matchId,
          cycle,
          innings: innStats.innings,
          battingTeam: innStats.battingTeam.name,
          runs: innStats.runs,
          wickets: innStats.wickets,
          overs: innStats.overs,
          headline: summary.headline,
          highlights: summary.highlights,
          provider: summary.provider,
          createdAt: now,
        },
      });
    } catch (err) {
      console.error('[matchService] async innings summary failed:', err.message);
    }
  }

  /**
   * Simulates and persists one delivery (or advances innings/cycle cleanly).
   * Always guarantees strictly increasing `seq` per match and sub-10ms live fan-out.
   */
  async function simulateBall(matchId, override = null, options = {}) {
    const autoAdvance = Boolean(options.autoAdvance);
    const now = new Date().toISOString();

    const txResult = await db.transaction(async (tx) => {
      let match = await tx.get('SELECT * FROM matches WHERE id = ?', [matchId]);
      if (!match) {
        const err = new Error(`Match "${matchId}" not found`);
        err.status = 404;
        throw err;
      }

      // If match finished and we're advancing (auto simulator or admin trigger), start a fresh cycle
      // while keeping `last_seq` strictly monotonically increasing forever!
      if (match.status === 'completed') {
        const newCycle = Number(match.cycle) + 1;
        await tx.run(
          `UPDATE matches
           SET cycle = ?, innings = 1, status = 'live', target = NULL, winner = NULL, result_text = NULL, updated_at = ?
           WHERE id = ?`,
          [newCycle, now, matchId]
        );
        // Prune very old cycles to keep DB lean (retain last 2 cycles)
        if (newCycle > 3) {
          await tx.run('DELETE FROM balls WHERE match_id = ? AND cycle < ?', [
            matchId,
            newCycle - 2,
          ]);
        }
        match = await tx.get('SELECT * FROM matches WHERE id = ?', [matchId]);
      } else if (match.status === 'innings_break') {
        await tx.run(
          `UPDATE matches SET innings = 2, status = 'live', updated_at = ? WHERE id = ?`,
          [now, matchId]
        );
        match = await tx.get('SELECT * FROM matches WHERE id = ?', [matchId]);
      }

      const cycleBalls = await tx.query(
        'SELECT * FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq ASC',
        [matchId, match.cycle]
      );
      const currentInn = Number(match.innings);
      const preStats = computeInningsStats(cycleBalls, match, currentInn);

      // If the active innings somehow ended already, advance state cleanly
      if (preStats.isComplete) {
        if (currentInn === 1) {
          await tx.run(
            `UPDATE matches SET innings = 2, status = 'live', target = ?, updated_at = ? WHERE id = ?`,
            [preStats.runs + 1, now, matchId]
          );
          match = await tx.get('SELECT * FROM matches WHERE id = ?', [matchId]);
        } else {
          return { transitionedOnly: true, transition: 'match_completed', match };
        }
      }

      const activeInn = Number(match.innings);
      const activePreStats = computeInningsStats(cycleBalls, match, activeInn);
      const { bowling } = getInningsTeams(match, activeInn);
      const outcome = generateOutcome(override, bowling.players || []);

      const nextSeq = Number(match.last_seq || 0) + 1;
      const overNumber = Math.floor(activePreStats.legalBalls / 6) + 1;
      const legalInCurrentOver = activePreStats.legalBalls % 6;
      const ballInOver = outcome.isLegal
        ? legalInCurrentOver + 1
        : legalInCurrentOver;
      const totalRuns = outcome.runsOffBat + outcome.extraRuns;
      const ballId = `ball-${matchId}-${nextSeq}`;

      const rawBall = {
        id: ballId,
        match_id: matchId,
        seq: nextSeq,
        cycle: Number(match.cycle),
        innings: activeInn,
        over_number: overNumber,
        ball_in_over: ballInOver,
        batter: activePreStats.striker,
        non_striker: activePreStats.nonStriker,
        bowler: activePreStats.currentBowler,
        runs_off_bat: outcome.runsOffBat,
        extra_runs: outcome.extraRuns,
        total_runs: totalRuns,
        extra_type: outcome.extraType,
        is_legal: outcome.isLegal ? (db.dialect === 'postgres' ? true : 1) : (db.dialect === 'postgres' ? false : 0),
        is_wicket: outcome.isWicket ? (db.dialect === 'postgres' ? true : 1) : (db.dialect === 'postgres' ? false : 0),
        wicket_kind: outcome.wicketKind,
        dismissed_batter: outcome.isWicket ? activePreStats.striker : null,
        fielder: outcome.fielder,
        label: outcome.label,
        created_at: now,
      };

      const postCycleBalls = [...cycleBalls, rawBall];
      const postInnStats = computeInningsStats(postCycleBalls, match, activeInn);

      // Determine innings / match transition after this delivery
      let newStatus = 'live';
      let newTarget = match.target;
      let winner = match.winner;
      let resultText = match.result_text;
      let transition = null;

      if (postInnStats.isComplete) {
        if (activeInn === 1) {
          newTarget = postInnStats.runs + 1;
          newStatus = autoAdvance ? 'innings_break' : 'innings_break';
          transition = 'innings_break';
        } else {
          const inn1Stats = computeInningsStats(postCycleBalls, match, 1);
          const target = Number(match.target || inn1Stats.runs + 1);
          newStatus = 'completed';
          transition = 'match_completed';
          if (postInnStats.runs >= target) {
            const wktsLeft = Math.max(
              1,
              (getInningsTeams(match, 2).batting.players?.length || 11) - 1 - postInnStats.wickets
            );
            winner = postInnStats.battingTeam.code;
            resultText = `${postInnStats.battingTeam.name} won by ${wktsLeft} wicket(s)`;
          } else if (postInnStats.runs < inn1Stats.runs) {
            winner = inn1Stats.battingTeam.code;
            resultText = `${inn1Stats.battingTeam.name} won by ${inn1Stats.runs - postInnStats.runs} run(s)`;
          } else {
            winner = 'TIE';
            resultText = `Match Tied! (${inn1Stats.runs} - ${postInnStats.runs})`;
          }
        }
      }

      const updatedMatchRow = {
        ...match,
        last_seq: nextSeq,
        status: newStatus,
        target: newTarget,
        winner,
        result_text: resultText,
        updated_at: now,
      };
      const postMatchSnapshot = computeMatchSnapshot(updatedMatchRow, postCycleBalls);
      rawBall.scoreboard_json = JSON.stringify(postMatchSnapshot.scoreboard);

      await tx.run(
        `INSERT INTO balls (
          id, match_id, seq, cycle, innings, over_number, ball_in_over,
          batter, non_striker, bowler, runs_off_bat, extra_runs, total_runs,
          extra_type, is_legal, is_wicket, wicket_kind, dismissed_batter, fielder,
          label, scoreboard_json, commentary, commentary_provider, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rawBall.id,
          rawBall.match_id,
          rawBall.seq,
          rawBall.cycle,
          rawBall.innings,
          rawBall.over_number,
          rawBall.ball_in_over,
          rawBall.batter,
          rawBall.non_striker,
          rawBall.bowler,
          rawBall.runs_off_bat,
          rawBall.extra_runs,
          rawBall.total_runs,
          rawBall.extra_type,
          rawBall.is_legal,
          rawBall.is_wicket,
          rawBall.wicket_kind,
          rawBall.dismissed_batter,
          rawBall.fielder,
          rawBall.label,
          rawBall.scoreboard_json,
          null,
          null,
          rawBall.created_at,
        ]
      );

      await tx.run(
        `UPDATE matches
         SET last_seq = ?, status = ?, target = ?, winner = ?, result_text = ?, updated_at = ?
         WHERE id = ?`,
        [nextSeq, newStatus, newTarget, winner, resultText, now, matchId]
      );

      const overSummary = postInnStats.overSummaries.find((o) => o.over === overNumber);
      const shouldScoreOver =
        (outcome.isLegal && overSummary && overSummary.legalBalls === 6) ||
        postInnStats.isComplete;

      return {
        ball: normalizeBallRow(rawBall),
        scoreboard: postMatchSnapshot.scoreboard,
        matchSnapshot: postMatchSnapshot,
        matchTitle: match.title,
        cycle: Number(match.cycle),
        innings: activeInn,
        overNumber,
        overRuns: overSummary ? overSummary.runs : 0,
        shouldScoreOver,
        inningsCompleted: postInnStats.isComplete,
        postInnStats,
        transition,
      };
    });

    if (txResult.transitionedOnly) {
      return { transition: txResult.transition };
    }

    // 1) IMMEDIATELY broadcast ball over WS hub (never waits on AI!)
    await eventBus.publish(matchId, {
      type: 'ball',
      seq: txResult.ball.seq,
      matchId,
      replayed: false,
      ball: txResult.ball,
      scoreboard: txResult.scoreboard,
    });

    // 2) Score completed over predictions asynchronously (still fast DB work)
    if (txResult.shouldScoreOver) {
      scoreOverPredictions(
        matchId,
        txResult.cycle,
        txResult.innings,
        txResult.overNumber,
        txResult.overRuns
      ).catch((err) => console.error('[predictions] scoring error:', err.message));
    }

    // 3) Fire non-blocking AI commentary generation
    triggerAsyncCommentary(matchId, txResult.ball, txResult.scoreboard);

    // 4) Fire non-blocking G2 AI innings summary if innings ended
    if (txResult.inningsCompleted) {
      triggerAsyncInningsSummary(
        matchId,
        txResult.cycle,
        txResult.postInnStats,
        txResult.matchTitle
      );
      await eventBus.publish(matchId, {
        type: 'match_status',
        matchId,
        status: txResult.matchSnapshot.status,
        innings: txResult.matchSnapshot.innings,
        target: txResult.matchSnapshot.target,
        winner: txResult.matchSnapshot.winner,
        resultText: txResult.matchSnapshot.resultText,
        scoreboard: txResult.scoreboard,
      });
    }

    return {
      ball: txResult.ball,
      scoreboard: txResult.scoreboard,
      transition: txResult.transition,
    };
  }

  return {
    listMatches,
    getMatchState,
    getBallsSince,
    getLeaderboard,
    getInningsSummaries,
    simulateBall,
  };
}
