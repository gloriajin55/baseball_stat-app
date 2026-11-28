import { db, newId } from './db.ts';

export type BattingResultType =
  | '1B'
  | '2B'
  | '3B'
  | 'HR'
  | 'BB'
  | 'HBP'
  | 'SO'
  | 'SH'
  | 'SF'
  | 'GO'
  | 'FO'
  | 'GIDP'
  | 'ROE'
  | 'FC';

export interface RunnerTransition {
  playerId: string;
  fromBase: '1B' | '2B' | '3B';
  outcome: 'stay' | '2B' | '3B' | 'HOME' | 'OUT';
  isEarned?: boolean;
}

export interface FieldingCreditInput {
  fielderGamePlayerId: string;
  playType: 'PO' | 'A' | 'E' | 'DP' | 'FO' | 'GO';
}

export interface GameSnapshot {
  current_inning: number;
  current_half: 'top' | 'bottom';
  outs: number;
  balls: number;
  strikes: number;
  base_1b_player_id: string | null;
  base_2b_player_id: string | null;
  base_3b_player_id: string | null;
  away_score: number;
  home_score: number;
  away_batter_idx: number;
  home_batter_idx: number;
  status: string;
  winning_team: string | null;
  completed_at: string | null;
  innings: Array<{ inning_number: number; half: string; runs: number; hits: number; errors: number }>;
}

export function captureGameSnapshot(gameId: string): GameSnapshot {
  const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
  const innings = db
    .prepare('SELECT inning_number, half, runs, hits, errors FROM Innings WHERE game_id = ?')
    .all(gameId) as any[];
  return {
    current_inning: game.current_inning,
    current_half: game.current_half,
    outs: game.outs,
    balls: game.balls,
    strikes: game.strikes,
    base_1b_player_id: game.base_1b_player_id,
    base_2b_player_id: game.base_2b_player_id,
    base_3b_player_id: game.base_3b_player_id,
    away_score: game.away_score,
    home_score: game.home_score,
    away_batter_idx: game.away_batter_idx,
    home_batter_idx: game.home_batter_idx,
    status: game.status,
    winning_team: game.winning_team,
    completed_at: game.completed_at,
    innings,
  };
}

export function restoreGameSnapshot(gameId: string, snap: GameSnapshot): void {
  db.prepare(`
    UPDATE Games SET
      current_inning = ?, current_half = ?, outs = ?, balls = ?, strikes = ?,
      base_1b_player_id = ?, base_2b_player_id = ?, base_3b_player_id = ?,
      away_score = ?, home_score = ?, away_batter_idx = ?, home_batter_idx = ?,
      status = ?, winning_team = ?, completed_at = ?
    WHERE id = ?
  `).run(
    snap.current_inning,
    snap.current_half,
    snap.outs,
    snap.balls,
    snap.strikes,
    snap.base_1b_player_id,
    snap.base_2b_player_id,
    snap.base_3b_player_id,
    snap.away_score,
    snap.home_score,
    snap.away_batter_idx,
    snap.home_batter_idx,
    snap.status,
    snap.winning_team,
    snap.completed_at,
    gameId
  );

  db.prepare('DELETE FROM Innings WHERE game_id = ?').run(gameId);
  const insertInning = db.prepare(
    'INSERT INTO Innings (id, game_id, inning_number, half, runs, hits, errors) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const inn of snap.innings) {
    insertInning.run(newId(), gameId, inn.inning_number, inn.half, inn.runs, inn.hits, inn.errors);
  }
}

function ensureInningRow(gameId: string, inningNumber: number, half: 'top' | 'bottom'): void {
  const existing = db
    .prepare('SELECT id FROM Innings WHERE game_id = ? AND inning_number = ? AND half = ?')
    .get(gameId, inningNumber, half);
  if (!existing) {
    db.prepare(
      'INSERT INTO Innings (id, game_id, inning_number, half, runs, hits, errors) VALUES (?, ?, ?, ?, 0, 0, 0)'
    ).run(newId(), gameId, inningNumber, half);
  }
}

export function getActiveLineup(gameId: string, side: 'away' | 'home'): any[] {
  return db
    .prepare(
      `SELECT * FROM GamePlayers
       WHERE game_id = ? AND team_side = ? AND is_active = 1 AND batting_order IS NOT NULL
       ORDER BY batting_order ASC`
    )
    .all(gameId, side) as any[];
}

export function getActivePitcher(gameId: string, side: 'away' | 'home'): any | null {
  const pitcher = db
    .prepare(
      `SELECT * FROM GamePlayers
       WHERE game_id = ? AND team_side = ? AND is_active = 1 AND (position = '투수' OR role_type = 'pitcher' OR role_type = 'two_way')
       ORDER BY CASE WHEN position = '투수' THEN 0 ELSE 1 END, sub_in_inning DESC
       LIMIT 1`
    )
    .get(gameId, side) as any;
  return pitcher || null;
}

function checkGameTerminationAndAdvanceHalf(gameId: string): void {
  const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
  if (!game || game.status === 'completed') return;

  // KBO Walk-off rule: in bottom of final inning or extra innings, if home leads, game ends immediately
  if (
    game.current_half === 'bottom' &&
    game.current_inning >= game.total_innings &&
    game.home_score > game.away_score
  ) {
    db.prepare(
      `UPDATE Games SET status = 'completed', winning_team = ?, completed_at = ? WHERE id = ?`
    ).run(game.home_team_name, new Date().toISOString(), gameId);
    return;
  }

  if (game.outs < 3) return;

  // 3 outs reached -> half inning ends
  const halfJustEnded = game.current_half;
  const inningJustEnded = game.current_inning;

  // Check if bottom doesn't need to be played (home already leads after top of regulation/extra inning)
  if (
    halfJustEnded === 'top' &&
    inningJustEnded >= game.total_innings &&
    game.home_score > game.away_score
  ) {
    db.prepare(
      `UPDATE Games SET status = 'completed', outs = 0, balls = 0, strikes = 0,
       base_1b_player_id = NULL, base_2b_player_id = NULL, base_3b_player_id = NULL,
       winning_team = ?, completed_at = ? WHERE id = ?`
    ).run(game.home_team_name, new Date().toISOString(), gameId);
    return;
  }

  // Check mercy rule at end of full inning (or top of inning if home leads by mercy margin)
  if (game.mercy_rule_runs > 0 && inningJustEnded >= 5) {
    const diff = Math.abs(game.home_score - game.away_score);
    const fullInningDone = halfJustEnded === 'bottom';
    const topEndedHomeAhead = halfJustEnded === 'top' && game.home_score - game.away_score >= game.mercy_rule_runs;
    if ((fullInningDone && diff >= game.mercy_rule_runs) || topEndedHomeAhead) {
      const winner = game.home_score > game.away_score ? game.home_team_name : game.away_team_name;
      db.prepare(
        `UPDATE Games SET status = 'completed', outs = 0, balls = 0, strikes = 0,
         base_1b_player_id = NULL, base_2b_player_id = NULL, base_3b_player_id = NULL,
         winning_team = ?, completed_at = ? WHERE id = ?`
      ).run(winner, new Date().toISOString(), gameId);
      return;
    }
  }

  // Check end of regulation / extra inning after bottom half
  if (halfJustEnded === 'bottom' && inningJustEnded >= game.total_innings) {
    if (game.home_score !== game.away_score) {
      const winner = game.home_score > game.away_score ? game.home_team_name : game.away_team_name;
      db.prepare(
        `UPDATE Games SET status = 'completed', outs = 0, balls = 0, strikes = 0,
         base_1b_player_id = NULL, base_2b_player_id = NULL, base_3b_player_id = NULL,
         winning_team = ?, completed_at = ? WHERE id = ?`
      ).run(winner, new Date().toISOString(), gameId);
      return;
    }
    if (!game.allow_extra_innings) {
      db.prepare(
        `UPDATE Games SET status = 'completed', outs = 0, balls = 0, strikes = 0,
         base_1b_player_id = NULL, base_2b_player_id = NULL, base_3b_player_id = NULL,
         winning_team = '무승부', completed_at = ? WHERE id = ?`
      ).run(new Date().toISOString(), gameId);
      return;
    }
  }

  // Advance to next half inning
  const nextHalf: 'top' | 'bottom' = halfJustEnded === 'top' ? 'bottom' : 'top';
  const nextInning = halfJustEnded === 'top' ? inningJustEnded : inningJustEnded + 1;
  ensureInningRow(gameId, nextInning, nextHalf);

  db.prepare(
    `UPDATE Games SET
      current_inning = ?, current_half = ?, outs = 0, balls = 0, strikes = 0,
      base_1b_player_id = NULL, base_2b_player_id = NULL, base_3b_player_id = NULL
     WHERE id = ?`
  ).run(nextInning, nextHalf, gameId);
}

export function applyPlateAppearance(params: {
  gameId: string;
  batterGamePlayerId: string;
  pitcherGamePlayerId: string | null;
  resultType: BattingResultType;
  runnerTransitions: RunnerTransition[];
  fieldingCredits: FieldingCreditInput[];
  isEarned?: boolean;
  description?: string;
}): { paId: string; game: any } {
  const {
    gameId,
    batterGamePlayerId,
    pitcherGamePlayerId,
    resultType,
    runnerTransitions,
    fieldingCredits,
    isEarned = true,
    description = '',
  } = params;

  const tx = db.transaction(() => {
    const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
    if (!game) throw new Error('경기를 찾을 수 없습니다.');
    if (game.status === 'completed') throw new Error('이미 종료된 경기입니다.');

    ensureInningRow(gameId, game.current_inning, game.current_half);
    const snapshot = captureGameSnapshot(gameId);

    let new1B: string | null = game.base_1b_player_id;
    let new2B: string | null = game.base_2b_player_id;
    let new3B: string | null = game.base_3b_player_id;
    let runsScored = 0;
    let outsRecorded = 0;
    let rbiCount = 0;

    // Clear starting bases so we place runners based on transitions
    const occupiedMap = new Map<'1B' | '2B' | '3B', string>();
    if (game.base_1b_player_id) occupiedMap.set('1B', game.base_1b_player_id);
    if (game.base_2b_player_id) occupiedMap.set('2B', game.base_2b_player_id);
    if (game.base_3b_player_id) occupiedMap.set('3B', game.base_3b_player_id);

    new1B = null;
    new2B = null;
    new3B = null;

    const now = new Date().toISOString();
    const paId = newId();

    const baseRunningInserts: Array<{
      runnerId: string;
      eventType: string;
      fromBase: string;
      toBase: string;
      isEarned: number;
    }> = [];

    for (const tr of runnerTransitions) {
      if (!tr.playerId) continue;
      if (tr.outcome === 'stay') {
        if (tr.fromBase === '1B') new1B = tr.playerId;
        if (tr.fromBase === '2B') new2B = tr.playerId;
        if (tr.fromBase === '3B') new3B = tr.playerId;
      } else if (tr.outcome === '2B') {
        new2B = tr.playerId;
        baseRunningInserts.push({
          runnerId: tr.playerId,
          eventType: 'EXTRA_ADV',
          fromBase: tr.fromBase,
          toBase: '2B',
          isEarned: tr.isEarned === false ? 0 : 1,
        });
      } else if (tr.outcome === '3B') {
        new3B = tr.playerId;
        baseRunningInserts.push({
          runnerId: tr.playerId,
          eventType: 'EXTRA_ADV',
          fromBase: tr.fromBase,
          toBase: '3B',
          isEarned: tr.isEarned === false ? 0 : 1,
        });
      } else if (tr.outcome === 'HOME') {
        runsScored += 1;
        // KBO RBI rules: no RBI on GIDP or ROE (unless special)
        if (resultType !== 'GIDP' && resultType !== 'ROE') {
          rbiCount += 1;
        }
        baseRunningInserts.push({
          runnerId: tr.playerId,
          eventType: 'RUN',
          fromBase: tr.fromBase,
          toBase: 'HOME',
          isEarned: tr.isEarned === false || resultType === 'ROE' ? 0 : 1,
        });
      } else if (tr.outcome === 'OUT') {
        outsRecorded += 1;
        baseRunningInserts.push({
          runnerId: tr.playerId,
          eventType: 'OBR',
          fromBase: tr.fromBase,
          toBase: 'OUT',
          isEarned: 0,
        });
      }
    }

    // Place batter
    let isHit = 0;
    if (resultType === '1B' || resultType === 'BB' || resultType === 'HBP' || resultType === 'ROE' || resultType === 'FC') {
      new1B = batterGamePlayerId;
      if (resultType === '1B') isHit = 1;
    } else if (resultType === '2B') {
      new2B = batterGamePlayerId;
      isHit = 1;
    } else if (resultType === '3B') {
      new3B = batterGamePlayerId;
      isHit = 1;
    } else if (resultType === 'HR') {
      runsScored += 1;
      rbiCount += 1;
      isHit = 1;
      baseRunningInserts.push({
        runnerId: batterGamePlayerId,
        eventType: 'RUN',
        fromBase: 'HOME',
        toBase: 'HOME',
        isEarned: isEarned ? 1 : 0,
      });
    } else if (
      resultType === 'SO' ||
      resultType === 'SH' ||
      resultType === 'SF' ||
      resultType === 'GO' ||
      resultType === 'FO'
    ) {
      outsRecorded += 1;
    } else if (resultType === 'GIDP') {
      outsRecorded += 1; // Batter out + runner out from runnerTransitions (or if user marked batter+runner)
      if (outsRecorded < 2) {
        outsRecorded = 2;
      }
    }

    const totalOuts = Math.min(3, game.outs + outsRecorded);
    const actualOutsAdded = totalOuts - game.outs;

    // Insert PlateAppearance
    db.prepare(
      `INSERT INTO PlateAppearances
       (id, game_id, inning_number, half, batter_game_player_id, pitcher_game_player_id,
        result_type, rbi, runs_scored, outs_recorded, is_earned, description, snapshot_json, is_undone, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      paId,
      gameId,
      game.current_inning,
      game.current_half,
      batterGamePlayerId,
      pitcherGamePlayerId,
      resultType,
      rbiCount,
      runsScored,
      actualOutsAdded,
      isEarned && resultType !== 'ROE' ? 1 : 0,
      description,
      JSON.stringify(snapshot),
      now
    );

    // Link pending pitches in this PA
    db.prepare(
      `UPDATE Pitches SET plate_appearance_id = ?
       WHERE game_id = ? AND plate_appearance_id IS NULL AND inning_number = ? AND half = ?`
    ).run(paId, gameId, game.current_inning, game.current_half);

    // Insert BaseRunning events
    const insertBR = db.prepare(
      `INSERT INTO BaseRunning
       (id, game_id, plate_appearance_id, runner_game_player_id, pitcher_game_player_id,
        event_type, from_base, to_base, is_earned, inning_number, half, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const br of baseRunningInserts) {
      insertBR.run(
        newId(),
        gameId,
        paId,
        br.runnerId,
        pitcherGamePlayerId,
        br.eventType,
        br.fromBase,
        br.toBase,
        br.isEarned,
        game.current_inning,
        game.current_half,
        now
      );
    }

    // Insert Fielding credits
    let errorsThisPlay = 0;
    const insertField = db.prepare(
      `INSERT INTO Fielding
       (id, game_id, plate_appearance_id, fielder_game_player_id, play_type, inning_number, half, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const fc of fieldingCredits) {
      if (!fc.fielderGamePlayerId) continue;
      insertField.run(
        newId(),
        gameId,
        paId,
        fc.fielderGamePlayerId,
        fc.playType,
        game.current_inning,
        game.current_half,
        now
      );
      if (fc.playType === 'E') errorsThisPlay += 1;
    }

    // Update Innings row
    db.prepare(
      `UPDATE Innings SET runs = runs + ?, hits = hits + ?, errors = errors + ?
       WHERE game_id = ? AND inning_number = ? AND half = ?`
    ).run(runsScored, isHit, errorsThisPlay, gameId, game.current_inning, game.current_half);

    // Advance batter index
    const battingSide: 'away' | 'home' = game.current_half === 'top' ? 'away' : 'home';
    const lineup = getActiveLineup(gameId, battingSide);
    const lineupLen = Math.max(1, lineup.length);
    const nextAwayIdx =
      battingSide === 'away' ? (game.away_batter_idx + 1) % lineupLen : game.away_batter_idx;
    const nextHomeIdx =
      battingSide === 'home' ? (game.home_batter_idx + 1) % lineupLen : game.home_batter_idx;

    const newAwayScore = game.away_score + (battingSide === 'away' ? runsScored : 0);
    const newHomeScore = game.home_score + (battingSide === 'home' ? runsScored : 0);

    db.prepare(
      `UPDATE Games SET
        outs = ?, balls = 0, strikes = 0,
        base_1b_player_id = ?, base_2b_player_id = ?, base_3b_player_id = ?,
        away_score = ?, home_score = ?,
        away_batter_idx = ?, home_batter_idx = ?
       WHERE id = ?`
    ).run(
      totalOuts,
      new1B,
      new2B,
      new3B,
      newAwayScore,
      newHomeScore,
      nextAwayIdx,
      nextHomeIdx,
      gameId
    );

    checkGameTerminationAndAdvanceHalf(gameId);

    const updatedGame = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId);
    return { paId, game: updatedGame };
  });

  const result = tx();
  recalculateGameParticipantsStats(gameId);
  return result;
}

export function applyBaseRunningEvent(params: {
  gameId: string;
  runnerGamePlayerId: string;
  fromBase: '1B' | '2B' | '3B';
  toBase: '2B' | '3B' | 'HOME' | 'OUT';
  eventType: 'SB' | 'CS' | 'PO' | 'OBR' | 'WP_ADV' | 'PB_ADV' | 'EXTRA_ADV';
  fielderGamePlayerId?: string | null;
}): { game: any } {
  const { gameId, runnerGamePlayerId, fromBase, toBase, eventType, fielderGamePlayerId } = params;

  const tx = db.transaction(() => {
    const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
    if (!game) throw new Error('경기를 찾을 수 없습니다.');
    if (game.status === 'completed') throw new Error('이미 종료된 경기입니다.');

    ensureInningRow(gameId, game.current_inning, game.current_half);
    const snapshot = captureGameSnapshot(gameId);
    const pitchingSide: 'away' | 'home' = game.current_half === 'top' ? 'home' : 'away';
    const pitcher = getActivePitcher(gameId, pitchingSide);
    const now = new Date().toISOString();

    let new1B = game.base_1b_player_id;
    let new2B = game.base_2b_player_id;
    let new3B = game.base_3b_player_id;

    if (fromBase === '1B' && new1B === runnerGamePlayerId) new1B = null;
    if (fromBase === '2B' && new2B === runnerGamePlayerId) new2B = null;
    if (fromBase === '3B' && new3B === runnerGamePlayerId) new3B = null;

    let runsScored = 0;
    let outsAdded = 0;

    if (toBase === '2B') new2B = runnerGamePlayerId;
    else if (toBase === '3B') new3B = runnerGamePlayerId;
    else if (toBase === 'HOME') runsScored = 1;
    else if (toBase === 'OUT') outsAdded = 1;

    const paId = newId();
    // Record as a non-PA administrative event in PlateAppearances so undo works seamlessly
    db.prepare(
      `INSERT INTO PlateAppearances
       (id, game_id, inning_number, half, batter_game_player_id, pitcher_game_player_id,
        result_type, rbi, runs_scored, outs_recorded, is_earned, description, snapshot_json, is_undone, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      paId,
      gameId,
      game.current_inning,
      game.current_half,
      runnerGamePlayerId,
      pitcher ? pitcher.id : null,
      `BR_${eventType}`,
      runsScored,
      outsAdded,
      eventType === 'PB_ADV' ? 0 : 1,
      `주루 이벤트: ${eventType} (${fromBase} -> ${toBase})`,
      JSON.stringify(snapshot),
      now
    );

    db.prepare(
      `INSERT INTO BaseRunning
       (id, game_id, plate_appearance_id, runner_game_player_id, pitcher_game_player_id,
        event_type, from_base, to_base, is_earned, inning_number, half, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      gameId,
      paId,
      runnerGamePlayerId,
      pitcher ? pitcher.id : null,
      eventType,
      fromBase,
      toBase,
      eventType === 'PB_ADV' ? 0 : 1,
      game.current_inning,
      game.current_half,
      now
    );

    if (runsScored > 0) {
      db.prepare(
        `INSERT INTO BaseRunning
         (id, game_id, plate_appearance_id, runner_game_player_id, pitcher_game_player_id,
          event_type, from_base, to_base, is_earned, inning_number, half, created_at)
         VALUES (?, ?, ?, ?, ?, 'RUN', ?, 'HOME', ?, ?, ?, ?)`
      ).run(
        newId(),
        gameId,
        paId,
        runnerGamePlayerId,
        pitcher ? pitcher.id : null,
        fromBase,
        eventType === 'PB_ADV' ? 0 : 1,
        game.current_inning,
        game.current_half,
        now
      );
      db.prepare(
        `UPDATE Innings SET runs = runs + 1 WHERE game_id = ? AND inning_number = ? AND half = ?`
      ).run(gameId, game.current_inning, game.current_half);
    }

    if (outsAdded > 0 && fielderGamePlayerId) {
      db.prepare(
        `INSERT INTO Fielding
         (id, game_id, plate_appearance_id, fielder_game_player_id, play_type, inning_number, half, created_at)
         VALUES (?, ?, ?, ?, 'PO', ?, ?, ?)`
      ).run(
        newId(),
        gameId,
        paId,
        fielderGamePlayerId,
        game.current_inning,
        game.current_half,
        now
      );
    }

    const battingSide: 'away' | 'home' = game.current_half === 'top' ? 'away' : 'home';
    const newAwayScore = game.away_score + (battingSide === 'away' ? runsScored : 0);
    const newHomeScore = game.home_score + (battingSide === 'home' ? runsScored : 0);
    const totalOuts = Math.min(3, game.outs + outsAdded);

    db.prepare(
      `UPDATE Games SET
        outs = ?, base_1b_player_id = ?, base_2b_player_id = ?, base_3b_player_id = ?,
        away_score = ?, home_score = ?
       WHERE id = ?`
    ).run(totalOuts, new1B, new2B, new3B, newAwayScore, newHomeScore, gameId);

    checkGameTerminationAndAdvanceHalf(gameId);
    return { game: db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) };
  });

  const res = tx();
  recalculateGameParticipantsStats(gameId);
  return res;
}

export function undoLastEvent(gameId: string): any {
  const tx = db.transaction(() => {
    const lastPa = db
      .prepare(
        `SELECT * FROM PlateAppearances WHERE game_id = ? AND is_undone = 0 ORDER BY rowid DESC LIMIT 1`
      )
      .get(gameId) as any;
    if (!lastPa) throw new Error('취소할 이전 기록이 없습니다.');

    const snap = JSON.parse(lastPa.snapshot_json) as GameSnapshot;
    restoreGameSnapshot(gameId, snap);

    db.prepare('DELETE FROM BaseRunning WHERE plate_appearance_id = ?').run(lastPa.id);
    db.prepare('DELETE FROM Fielding WHERE plate_appearance_id = ?').run(lastPa.id);
    db.prepare('UPDATE Pitches SET plate_appearance_id = NULL WHERE plate_appearance_id = ?').run(lastPa.id);
    db.prepare('UPDATE PlateAppearances SET is_undone = 1 WHERE id = ?').run(lastPa.id);

    return db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId);
  });

  const updated = tx();
  recalculateGameParticipantsStats(gameId);
  return updated;
}

export function recalculateGameParticipantsStats(gameId: string): void {
  const players = db
    .prepare('SELECT DISTINCT user_id FROM GamePlayers WHERE game_id = ? AND user_id IS NOT NULL')
    .all(gameId) as Array<{ user_id: string }>;
  for (const p of players) {
    recalculateUserStats(p.user_id);
  }
}

export function recalculateUserStats(userId: string): void {
  // Fetch all games where this user participated
  const gameRows = db
    .prepare(
      `SELECT DISTINCT g.id, g.game_date, g.status, g.away_team_name, g.home_team_name, g.winning_team
       FROM Games g
       JOIN GamePlayers gp ON gp.game_id = g.id
       WHERE gp.user_id = ?`
    )
    .all(userId) as any[];

  // Clear existing PlayerStats for user and recompute by calendar year
  db.prepare('DELETE FROM PlayerStats WHERE user_id = ?').run(userId);

  const byYear = new Map<number, any>();
  const ensureYear = (yr: number) => {
    if (!byYear.has(yr)) {
      byYear.set(yr, {
        games: new Set<string>(),
        pa: 0,
        ab: 0,
        h: 0,
        b2: 0,
        b3: 0,
        hr: 0,
        rbi: 0,
        r: 0,
        bb: 0,
        hbp: 0,
        so: 0,
        sb: 0,
        cs: 0,
        sh: 0,
        sf: 0,
        roe: 0,
        fc: 0,
        gidp: 0,
        ip_outs: 0,
        pitches_thrown: 0,
        wins: 0,
        losses: 0,
        saves: 0,
        holds: 0,
        hits_allowed: 0,
        so_pitching: 0,
        bb_allowed: 0,
        hbp_allowed: 0,
        runs_allowed: 0,
        er: 0,
        wp: 0,
        fielding_innings: 0,
        po: 0,
        a: 0,
        e: 0,
        dp: 0,
        fo_fielding: 0,
        go_fielding: 0,
      });
    }
    return byYear.get(yr);
  };

  for (const g of gameRows) {
    const yr = Number(String(g.game_date).slice(0, 4)) || new Date().getFullYear();
    const acc = ensureYear(yr);
    acc.games.add(g.id);

    const myGpRows = db
      .prepare('SELECT * FROM GamePlayers WHERE game_id = ? AND user_id = ?')
      .all(g.id, userId) as any[];
    const myGpIds = new Set(myGpRows.map((r) => r.id));

    // Batting PAs
    const pas = db
      .prepare('SELECT * FROM PlateAppearances WHERE game_id = ? AND is_undone = 0')
      .all(g.id) as any[];

    for (const pa of pas) {
      if (pa.result_type.startsWith('BR_')) {
        // BaseRunning-only record
        if (myGpIds.has(pa.pitcher_game_player_id)) {
          acc.runs_allowed += pa.runs_scored || 0;
          if (pa.is_earned) acc.er += pa.runs_scored || 0;
          acc.ip_outs += pa.outs_recorded || 0;
        }
        continue;
      }

      if (myGpIds.has(pa.batter_game_player_id)) {
        acc.pa += 1;
        acc.rbi += pa.rbi || 0;
        const rt = pa.result_type as BattingResultType;
        if (rt === '1B') { acc.ab += 1; acc.h += 1; }
        else if (rt === '2B') { acc.ab += 1; acc.h += 1; acc.b2 += 1; }
        else if (rt === '3B') { acc.ab += 1; acc.h += 1; acc.b3 += 1; }
        else if (rt === 'HR') { acc.ab += 1; acc.h += 1; acc.hr += 1; }
        else if (rt === 'BB') { acc.bb += 1; }
        else if (rt === 'HBP') { acc.hbp += 1; }
        else if (rt === 'SO') { acc.ab += 1; acc.so += 1; }
        else if (rt === 'SH') { acc.sh += 1; }
        else if (rt === 'SF') { acc.sf += 1; }
        else if (rt === 'GO' || rt === 'FO') { acc.ab += 1; }
        else if (rt === 'GIDP') { acc.ab += 1; acc.gidp += 1; }
        else if (rt === 'ROE') { acc.ab += 1; acc.roe += 1; }
        else if (rt === 'FC') { acc.ab += 1; acc.fc += 1; }
      }

      if (pa.pitcher_game_player_id && myGpIds.has(pa.pitcher_game_player_id)) {
        acc.ip_outs += pa.outs_recorded || 0;
        acc.runs_allowed += pa.runs_scored || 0;
        if (pa.is_earned) acc.er += pa.runs_scored || 0;
        const rt = pa.result_type as BattingResultType;
        if (rt === '1B' || rt === '2B' || rt === '3B' || rt === 'HR') acc.hits_allowed += 1;
        if (rt === 'SO') acc.so_pitching += 1;
        if (rt === 'BB') acc.bb_allowed += 1;
        if (rt === 'HBP') acc.hbp_allowed += 1;
      }
    }

    // Pitches thrown
    const pitches = db
      .prepare('SELECT pitcher_game_player_id FROM Pitches WHERE game_id = ?')
      .all(g.id) as any[];
    for (const pitch of pitches) {
      if (pitch.pitcher_game_player_id && myGpIds.has(pitch.pitcher_game_player_id)) {
        acc.pitches_thrown += 1;
      }
    }

    // BaseRunning
    const brs = db
      .prepare('SELECT * FROM BaseRunning WHERE game_id = ?')
      .all(g.id) as any[];
    for (const br of brs) {
      if (myGpIds.has(br.runner_game_player_id)) {
        if (br.event_type === 'RUN') acc.r += 1;
        if (br.event_type === 'SB') acc.sb += 1;
        if (br.event_type === 'CS') acc.cs += 1;
      }
      if (br.pitcher_game_player_id && myGpIds.has(br.pitcher_game_player_id) && br.event_type === 'WP_ADV') {
        acc.wp += 1;
      }
    }

    // Fielding
    const fieldings = db
      .prepare('SELECT * FROM Fielding WHERE game_id = ?')
      .all(g.id) as any[];
    for (const f of fieldings) {
      if (myGpIds.has(f.fielder_game_player_id)) {
        if (f.play_type === 'PO') acc.po += 1;
        if (f.play_type === 'A') acc.a += 1;
        if (f.play_type === 'E') acc.e += 1;
        if (f.play_type === 'DP') acc.dp += 1;
        if (f.play_type === 'FO') { acc.fo_fielding += 1; acc.po += 1; }
        if (f.play_type === 'GO') { acc.go_fielding += 1; }
      }
    }

    // Pitcher W/L inference on completed games when starter pitched
    if (g.status === 'completed' && g.winning_team && g.winning_team !== '무승부') {
      for (const gp of myGpRows) {
        if (gp.position === '투수' || gp.role_type === 'pitcher') {
          const teamName = gp.team_side === 'home' ? g.home_team_name : g.away_team_name;
          if (gp.is_starter) {
            if (teamName === g.winning_team) acc.wins += 1;
            else acc.losses += 1;
          }
        }
      }
    }

    // Fielding innings estimate from sub_in_inning / sub_out_inning for defensive players
    for (const gp of myGpRows) {
      if (gp.position !== '지명타자') {
        const endInn = gp.sub_out_inning ?? (g.status === 'completed' ? 9 : 1);
        const startInn = gp.sub_in_inning || 1;
        acc.fielding_innings += Math.max(0, endInn - startInn + (gp.sub_out_inning ? 0 : 1));
      }
    }
  }

  const now = new Date().toISOString();
  const insertStat = db.prepare(`
    INSERT INTO PlayerStats (
      id, user_id, season_year, games_played,
      pa, ab, h, b2, b3, hr, rbi, r, bb, hbp, so, sb, cs, sh, sf, roe, fc, gidp,
      avg, obp, slg, ops,
      ip_outs, pitches_thrown, wins, losses, saves, holds,
      hits_allowed, so_pitching, bb_allowed, hbp_allowed, runs_allowed, er, wp, era, whip,
      fielding_innings, po, a, e, dp, fo_fielding, go_fielding, tc, fpct, updated_at
    ) VALUES (
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    )
  `);

  for (const [yr, acc] of byYear.entries()) {
    const singles = acc.h - acc.b2 - acc.b3 - acc.hr;
    const tb = singles + acc.b2 * 2 + acc.b3 * 3 + acc.hr * 4;
    const avg = acc.ab > 0 ? Number((acc.h / acc.ab).toFixed(3)) : 0;
    const obpDen = acc.ab + acc.bb + acc.hbp + acc.sf;
    const obp = obpDen > 0 ? Number(((acc.h + acc.bb + acc.hbp) / obpDen).toFixed(3)) : 0;
    const slg = acc.ab > 0 ? Number((tb / acc.ab).toFixed(3)) : 0;
    const ops = Number((obp + slg).toFixed(3));

    const era = acc.ip_outs > 0 ? Number(((acc.er * 27) / acc.ip_outs).toFixed(2)) : 0;
    const whip = acc.ip_outs > 0 ? Number((((acc.bb_allowed + acc.hits_allowed) * 3) / acc.ip_outs).toFixed(2)) : 0;

    const tc = acc.po + acc.a + acc.e;
    const fpct = tc > 0 ? Number(((acc.po + acc.a) / tc).toFixed(3)) : 0;

    insertStat.run(
      newId(),
      userId,
      yr,
      acc.games.size,
      acc.pa,
      acc.ab,
      acc.h,
      acc.b2,
      acc.b3,
      acc.hr,
      acc.rbi,
      acc.r,
      acc.bb,
      acc.hbp,
      acc.so,
      acc.sb,
      acc.cs,
      acc.sh,
      acc.sf,
      acc.roe,
      acc.fc,
      acc.gidp,
      avg,
      obp,
      slg,
      ops,
      acc.ip_outs,
      acc.pitches_thrown,
      acc.wins,
      acc.losses,
      acc.saves,
      acc.holds,
      acc.hits_allowed,
      acc.so_pitching,
      acc.bb_allowed,
      acc.hbp_allowed,
      acc.runs_allowed,
      acc.er,
      acc.wp,
      era,
      whip,
      acc.fielding_innings,
      acc.po,
      acc.a,
      acc.e,
      acc.dp,
      acc.fo_fielding,
      acc.go_fielding,
      tc,
      fpct,
      now
    );
  }
}

export function buildGameBoxScore(gameId: string) {
  const players = db
    .prepare('SELECT * FROM GamePlayers WHERE game_id = ? ORDER BY team_side ASC, COALESCE(batting_order, 99) ASC, rowid ASC')
    .all(gameId) as any[];
  const pas = db
    .prepare('SELECT * FROM PlateAppearances WHERE game_id = ? AND is_undone = 0 ORDER BY rowid ASC')
    .all(gameId) as any[];
  const pitches = db.prepare('SELECT * FROM Pitches WHERE game_id = ?').all(gameId) as any[];
  const brs = db.prepare('SELECT * FROM BaseRunning WHERE game_id = ?').all(gameId) as any[];
  const fieldings = db.prepare('SELECT * FROM Fielding WHERE game_id = ?').all(gameId) as any[];
  const innings = db
    .prepare('SELECT * FROM Innings WHERE game_id = ? ORDER BY inning_number ASC, CASE WHEN half = \'top\' THEN 0 ELSE 1 END ASC')
    .all(gameId) as any[];

  const playerBox = players.map((gp) => {
    let pa = 0, ab = 0, h = 0, b2 = 0, b3 = 0, hr = 0, rbi = 0, r = 0, bb = 0, hbp = 0, so = 0, sb = 0, cs = 0;
    let ipOuts = 0, pitchesThrown = 0, strikesThrown = 0, hitsAllowed = 0, soP = 0, bbP = 0, runsAllowed = 0, er = 0;
    let po = 0, a = 0, e = 0, dp = 0, fo = 0, go = 0;

    for (const p of pas) {
      if (p.result_type.startsWith('BR_')) {
        if (p.pitcher_game_player_id === gp.id) {
          runsAllowed += p.runs_scored || 0;
          if (p.is_earned) er += p.runs_scored || 0;
          ipOuts += p.outs_recorded || 0;
        }
        continue;
      }
      if (p.batter_game_player_id === gp.id) {
        pa += 1;
        rbi += p.rbi || 0;
        const rt = p.result_type;
        if (rt === '1B') { ab += 1; h += 1; }
        else if (rt === '2B') { ab += 1; h += 1; b2 += 1; }
        else if (rt === '3B') { ab += 1; h += 1; b3 += 1; }
        else if (rt === 'HR') { ab += 1; h += 1; hr += 1; }
        else if (rt === 'BB') bb += 1;
        else if (rt === 'HBP') hbp += 1;
        else if (rt === 'SO') { ab += 1; so += 1; }
        else if (['GO', 'FO', 'GIDP', 'ROE', 'FC'].includes(rt)) ab += 1;
      }
      if (p.pitcher_game_player_id === gp.id) {
        ipOuts += p.outs_recorded || 0;
        runsAllowed += p.runs_scored || 0;
        if (p.is_earned) er += p.runs_scored || 0;
        if (['1B', '2B', '3B', 'HR'].includes(p.result_type)) hitsAllowed += 1;
        if (p.result_type === 'SO') soP += 1;
        if (p.result_type === 'BB') bbP += 1;
      }
    }

    for (const pt of pitches) {
      if (pt.pitcher_game_player_id === gp.id) {
        pitchesThrown += 1;
        if (pt.is_strike) strikesThrown += 1;
      }
    }

    for (const b of brs) {
      if (b.runner_game_player_id === gp.id) {
        if (b.event_type === 'RUN') r += 1;
        if (b.event_type === 'SB') sb += 1;
        if (b.event_type === 'CS') cs += 1;
      }
    }

    for (const f of fieldings) {
      if (f.fielder_game_player_id === gp.id) {
        if (f.play_type === 'PO') po += 1;
        if (f.play_type === 'A') a += 1;
        if (f.play_type === 'E') e += 1;
        if (f.play_type === 'DP') dp += 1;
        if (f.play_type === 'FO') { fo += 1; po += 1; }
        if (f.play_type === 'GO') go += 1;
      }
    }

    return {
      ...gp,
      batting: { pa, ab, h, b2, b3, hr, rbi, r, bb, hbp, so, sb, cs },
      pitching: { ipOuts, pitchesThrown, strikesThrown, hitsAllowed, so: soP, bb: bbP, runsAllowed, er },
      fielding: { po, a, e, dp, fo, go },
    };
  });

  return { players: playerBox, innings, plays: pas };
}
