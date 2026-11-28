import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

function resolveWritableDataDir(): string {
  const customDbPath = process.env.DATABASE_PATH?.trim();
  if (customDbPath) {
    const dir = path.dirname(path.resolve(customDbPath));
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  const preferred = process.env.DATA_DIR?.trim()
    ? path.resolve(process.env.DATA_DIR.trim())
    : path.resolve(process.cwd(), 'data');

  try {
    if (!fs.existsSync(preferred)) {
      fs.mkdirSync(preferred, { recursive: true });
    }
    fs.accessSync(preferred, fs.constants.W_OK | fs.constants.R_OK);
    const candidateDb = path.join(preferred, 'diamond_iq.sqlite');
    if (fs.existsSync(candidateDb)) {
      fs.accessSync(candidateDb, fs.constants.W_OK | fs.constants.R_OK);
    }
    return preferred;
  } catch {
    const fallback = '/tmp/diamond_iq_data';
    if (!fs.existsSync(fallback)) {
      fs.mkdirSync(fallback, { recursive: true });
    }
    return fallback;
  }
}

export const resolvedDataDir = resolveWritableDataDir();
const dbPath = process.env.DATABASE_PATH?.trim()
  ? path.resolve(process.env.DATABASE_PATH.trim())
  : path.join(resolvedDataDir, 'diamond_iq.sqlite');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');
db.pragma('foreign_keys = ON');

export function newId(): string {
  return crypto.randomUUID();
}

export function initDatabase(): void {
  db.exec(`
    -- 1. Users
    CREATE TABLE IF NOT EXISTS Users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      username TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      nickname TEXT NOT NULL,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'ko',
      theme TEXT NOT NULL DEFAULT 'light',
      notifications_enabled INTEGER NOT NULL DEFAULT 1,
      privacy_settings_json TEXT NOT NULL DEFAULT '{"physical":false,"games":false,"stats":false,"training":false,"aiAnalysis":false}',
      google_sheet_id TEXT,
      google_sheet_url TEXT,
      users_google_sheet_id TEXT,
      users_google_sheet_url TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- 2. PlayerProfiles
    CREATE TABLE IF NOT EXISTS PlayerProfiles (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      height_cm REAL NOT NULL,
      weight_kg REAL NOT NULL,
      birth_year INTEGER NOT NULL,
      gender TEXT NOT NULL,
      injury_history TEXT NOT NULL DEFAULT '없음',
      primary_position TEXT NOT NULL,
      baseball_experience TEXT DEFAULT '',
      throw_bat_hand TEXT DEFAULT '우투우타',
      preferred_training_style TEXT DEFAULT '',
      available_days TEXT DEFAULT '',
      available_time TEXT DEFAULT '',
      current_goal TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    );

    -- 3. Teams
    CREATE TABLE IF NOT EXISTS Teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      region TEXT DEFAULT '',
      invite_code TEXT UNIQUE NOT NULL,
      created_by TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );

    -- 4. TeamMembers
    CREATE TABLE IF NOT EXISTS TeamMembers (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL REFERENCES Teams(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'player',
      permissions_json TEXT NOT NULL DEFAULT '{"editGames":false,"manageSchedule":false,"manageRoster":false,"manageMembers":false,"viewMemberStats":true}',
      joined_at TEXT NOT NULL,
      UNIQUE(team_id, user_id)
    );

    -- 5. Games
    CREATE TABLE IF NOT EXISTS Games (
      id TEXT PRIMARY KEY,
      created_by TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      team_id TEXT REFERENCES Teams(id) ON DELETE SET NULL,
      game_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      location TEXT NOT NULL,
      home_team_name TEXT NOT NULL,
      away_team_name TEXT NOT NULL,
      total_innings INTEGER NOT NULL DEFAULT 9,
      mercy_rule_runs INTEGER NOT NULL DEFAULT 0,
      allow_extra_innings INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'in_progress',
      current_inning INTEGER NOT NULL DEFAULT 1,
      current_half TEXT NOT NULL DEFAULT 'top',
      outs INTEGER NOT NULL DEFAULT 0,
      balls INTEGER NOT NULL DEFAULT 0,
      strikes INTEGER NOT NULL DEFAULT 0,
      base_1b_player_id TEXT,
      base_2b_player_id TEXT,
      base_3b_player_id TEXT,
      away_score INTEGER NOT NULL DEFAULT 0,
      home_score INTEGER NOT NULL DEFAULT 0,
      away_batter_idx INTEGER NOT NULL DEFAULT 0,
      home_batter_idx INTEGER NOT NULL DEFAULT 0,
      winning_team TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    -- 6. GamePlayers
    CREATE TABLE IF NOT EXISTS GamePlayers (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES Games(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES Users(id) ON DELETE SET NULL,
      team_side TEXT NOT NULL,
      player_name TEXT NOT NULL,
      jersey_number TEXT NOT NULL,
      position TEXT NOT NULL,
      role_type TEXT NOT NULL DEFAULT 'batter',
      batting_order INTEGER,
      is_starter INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      sub_in_inning INTEGER NOT NULL DEFAULT 1,
      sub_out_inning INTEGER,
      replaced_player_id TEXT
    );

    -- 7. Innings
    CREATE TABLE IF NOT EXISTS Innings (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES Games(id) ON DELETE CASCADE,
      inning_number INTEGER NOT NULL,
      half TEXT NOT NULL,
      runs INTEGER NOT NULL DEFAULT 0,
      hits INTEGER NOT NULL DEFAULT 0,
      errors INTEGER NOT NULL DEFAULT 0,
      UNIQUE(game_id, inning_number, half)
    );

    -- 8. PlateAppearances
    CREATE TABLE IF NOT EXISTS PlateAppearances (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES Games(id) ON DELETE CASCADE,
      inning_number INTEGER NOT NULL,
      half TEXT NOT NULL,
      batter_game_player_id TEXT NOT NULL REFERENCES GamePlayers(id) ON DELETE CASCADE,
      pitcher_game_player_id TEXT REFERENCES GamePlayers(id) ON DELETE SET NULL,
      result_type TEXT NOT NULL,
      rbi INTEGER NOT NULL DEFAULT 0,
      runs_scored INTEGER NOT NULL DEFAULT 0,
      outs_recorded INTEGER NOT NULL DEFAULT 0,
      is_earned INTEGER NOT NULL DEFAULT 1,
      description TEXT NOT NULL DEFAULT '',
      snapshot_json TEXT NOT NULL,
      is_undone INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    -- 9. Pitches
    CREATE TABLE IF NOT EXISTS Pitches (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES Games(id) ON DELETE CASCADE,
      plate_appearance_id TEXT REFERENCES PlateAppearances(id) ON DELETE SET NULL,
      pitcher_game_player_id TEXT REFERENCES GamePlayers(id) ON DELETE SET NULL,
      batter_game_player_id TEXT REFERENCES GamePlayers(id) ON DELETE SET NULL,
      inning_number INTEGER NOT NULL,
      half TEXT NOT NULL,
      call_type TEXT NOT NULL,
      is_strike INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    -- 10. BaseRunning
    CREATE TABLE IF NOT EXISTS BaseRunning (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES Games(id) ON DELETE CASCADE,
      plate_appearance_id TEXT REFERENCES PlateAppearances(id) ON DELETE CASCADE,
      runner_game_player_id TEXT NOT NULL REFERENCES GamePlayers(id) ON DELETE CASCADE,
      pitcher_game_player_id TEXT REFERENCES GamePlayers(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL,
      from_base TEXT NOT NULL,
      to_base TEXT NOT NULL,
      is_earned INTEGER NOT NULL DEFAULT 1,
      inning_number INTEGER NOT NULL,
      half TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 11. Fielding
    CREATE TABLE IF NOT EXISTS Fielding (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES Games(id) ON DELETE CASCADE,
      plate_appearance_id TEXT REFERENCES PlateAppearances(id) ON DELETE CASCADE,
      fielder_game_player_id TEXT NOT NULL REFERENCES GamePlayers(id) ON DELETE CASCADE,
      play_type TEXT NOT NULL,
      inning_number INTEGER NOT NULL,
      half TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 12. PlayerStats
    CREATE TABLE IF NOT EXISTS PlayerStats (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      season_year INTEGER NOT NULL,
      games_played INTEGER NOT NULL DEFAULT 0,
      pa INTEGER NOT NULL DEFAULT 0,
      ab INTEGER NOT NULL DEFAULT 0,
      h INTEGER NOT NULL DEFAULT 0,
      b2 INTEGER NOT NULL DEFAULT 0,
      b3 INTEGER NOT NULL DEFAULT 0,
      hr INTEGER NOT NULL DEFAULT 0,
      rbi INTEGER NOT NULL DEFAULT 0,
      r INTEGER NOT NULL DEFAULT 0,
      bb INTEGER NOT NULL DEFAULT 0,
      hbp INTEGER NOT NULL DEFAULT 0,
      so INTEGER NOT NULL DEFAULT 0,
      sb INTEGER NOT NULL DEFAULT 0,
      cs INTEGER NOT NULL DEFAULT 0,
      sh INTEGER NOT NULL DEFAULT 0,
      sf INTEGER NOT NULL DEFAULT 0,
      roe INTEGER NOT NULL DEFAULT 0,
      fc INTEGER NOT NULL DEFAULT 0,
      gidp INTEGER NOT NULL DEFAULT 0,
      avg REAL NOT NULL DEFAULT 0,
      obp REAL NOT NULL DEFAULT 0,
      slg REAL NOT NULL DEFAULT 0,
      ops REAL NOT NULL DEFAULT 0,
      ip_outs INTEGER NOT NULL DEFAULT 0,
      pitches_thrown INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      losses INTEGER NOT NULL DEFAULT 0,
      saves INTEGER NOT NULL DEFAULT 0,
      holds INTEGER NOT NULL DEFAULT 0,
      hits_allowed INTEGER NOT NULL DEFAULT 0,
      so_pitching INTEGER NOT NULL DEFAULT 0,
      bb_allowed INTEGER NOT NULL DEFAULT 0,
      hbp_allowed INTEGER NOT NULL DEFAULT 0,
      runs_allowed INTEGER NOT NULL DEFAULT 0,
      er INTEGER NOT NULL DEFAULT 0,
      wp INTEGER NOT NULL DEFAULT 0,
      era REAL NOT NULL DEFAULT 0,
      whip REAL NOT NULL DEFAULT 0,
      fielding_innings REAL NOT NULL DEFAULT 0,
      po INTEGER NOT NULL DEFAULT 0,
      a INTEGER NOT NULL DEFAULT 0,
      e INTEGER NOT NULL DEFAULT 0,
      dp INTEGER NOT NULL DEFAULT 0,
      fo_fielding INTEGER NOT NULL DEFAULT 0,
      go_fielding INTEGER NOT NULL DEFAULT 0,
      tc INTEGER NOT NULL DEFAULT 0,
      fpct REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, season_year)
    );

    -- 13. TrainingPrograms
    CREATE TABLE IF NOT EXISTS TrainingPrograms (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      target_category TEXT NOT NULL,
      reliability_note TEXT NOT NULL,
      analysis_summary_json TEXT NOT NULL,
      exercises_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 14. TrainingRecords
    CREATE TABLE IF NOT EXISTS TrainingRecords (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      program_id TEXT REFERENCES TrainingPrograms(id) ON DELETE SET NULL,
      training_date TEXT NOT NULL,
      training_type TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      intensity TEXT NOT NULL,
      reps_completed INTEGER NOT NULL DEFAULT 0,
      completed_exercises_json TEXT NOT NULL DEFAULT '[]',
      is_completed INTEGER NOT NULL DEFAULT 1,
      user_feedback TEXT DEFAULT '',
      condition_rating INTEGER NOT NULL DEFAULT 3,
      points_awarded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    -- 15. Points
    CREATE TABLE IF NOT EXISTS Points (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      training_record_id TEXT REFERENCES TrainingRecords(id) ON DELETE SET NULL,
      points INTEGER NOT NULL,
      reason TEXT NOT NULL,
      year_month TEXT NOT NULL,
      year INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 16. Rankings
    CREATE TABLE IF NOT EXISTS Rankings (
      user_id TEXT PRIMARY KEY REFERENCES Users(id) ON DELETE CASCADE,
      is_participating INTEGER NOT NULL DEFAULT 0,
      total_points INTEGER NOT NULL DEFAULT 0,
      annual_points INTEGER NOT NULL DEFAULT 0,
      monthly_points INTEGER NOT NULL DEFAULT 0,
      consent_accepted_at TEXT,
      updated_at TEXT NOT NULL
    );

    -- 19. SystemSettings (Owner-only metadata & fallback credential)
    CREATE TABLE IF NOT EXISTS SystemSettings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- 17. Notifications
    CREATE TABLE IF NOT EXISTS Notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    -- 18. AuditLogs
    CREATE TABLE IF NOT EXISTS AuditLogs (
      id TEXT PRIMARY KEY,
      team_id TEXT REFERENCES Teams(id) ON DELETE SET NULL,
      game_id TEXT REFERENCES Games(id) ON DELETE SET NULL,
      actor_user_id TEXT REFERENCES Users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_gameplayers_game ON GamePlayers(game_id);
    CREATE INDEX IF NOT EXISTS idx_pa_game ON PlateAppearances(game_id);
    CREATE INDEX IF NOT EXISTS idx_pitches_game ON Pitches(game_id);
    CREATE INDEX IF NOT EXISTS idx_baserunning_game ON BaseRunning(game_id);
    CREATE INDEX IF NOT EXISTS idx_fielding_game ON Fielding(game_id);
    CREATE INDEX IF NOT EXISTS idx_points_user ON Points(user_id, year_month);
    CREATE INDEX IF NOT EXISTS idx_teammembers_team ON TeamMembers(team_id);
  `);

  // Safe migrations for existing SQLite databases
  const userColumns = db.prepare(`PRAGMA table_info(Users)`).all() as Array<{ name: string }>;
  const userColNames = new Set(userColumns.map((c) => c.name));
  if (!userColNames.has('users_google_sheet_id')) {
    db.exec(`ALTER TABLE Users ADD COLUMN users_google_sheet_id TEXT;`);
  }
  if (!userColNames.has('users_google_sheet_url')) {
    db.exec(`ALTER TABLE Users ADD COLUMN users_google_sheet_url TEXT;`);
  }

  const rankingColumns = db.prepare(`PRAGMA table_info(Rankings)`).all() as Array<{ name: string }>;
  const rankingColNames = new Set(rankingColumns.map((c) => c.name));
  if (!rankingColNames.has('consent_accepted_at')) {
    db.exec(`ALTER TABLE Rankings ADD COLUMN consent_accepted_at TEXT;`);
  }
}
