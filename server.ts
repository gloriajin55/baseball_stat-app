import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import { db, initDatabase, newId } from './server/db.ts';
import {
  clearSessionCookie,
  hashPassword,
  requireAuth,
  requireOwner,
  setSessionCookie,
  signOwnerToken,
  signToken,
  verifyPassword,
  verifyTimingSafeString,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  applyBaseRunningEvent,
  applyPlateAppearance,
  buildGameBoxScore,
  getActiveLineup,
  getActivePitcher,
  recalculateGameParticipantsStats,
  recalculateUserStats,
  undoLastEvent,
  type BattingResultType,
} from './server/statsEngine.ts';
import {
  buildGrowthSeries,
  generateGrowthAnalysis,
  generatePersonalizedTrainingProgram,
} from './server/aiCoach.ts';

initDatabase();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

function getAllowedCorsOrigins(): Set<string> {
  const origins = new Set<string>();
  const rawList = [process.env.APP_URL, process.env.ALLOWED_ORIGINS].filter(Boolean).join(',');
  for (const item of rawList.split(',')) {
    const trimmed = item.trim();
    if (!trimmed || trimmed === 'MY_APP_URL') continue;
    try {
      origins.add(new URL(trimmed).origin);
    } catch {
      origins.add(trimmed.replace(/\/$/, ''));
    }
  }
  return origins;
}

const allowedCorsOrigins = getAllowedCorsOrigins();

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  const origin = req.headers.origin;
  if (origin && allowedCorsOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  try {
    db.prepare('SELECT 1').get();
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const aiConfigured = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY' && apiKey !== 'YOUR_GEMINI_API_KEY');
    res.json({
      ok: true,
      service: 'TB (Training Baseball)',
      db: 'connected',
      aiConfigured,
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || 'Database health check failed' });
  }
});

function sanitizeUser(u: any) {
  if (!u) return null;
  const {
    password_hash: _pw,
    google_sheet_id: _gsid,
    google_sheet_url: _gsurl,
    users_google_sheet_id: _ugsid,
    users_google_sheet_url: _ugsurl,
    ...rest
  } = u;
  return {
    ...rest,
    notifications_enabled: Boolean(rest.notifications_enabled),
    privacy_settings: (() => {
      try {
        return JSON.parse(rest.privacy_settings_json || '{}');
      } catch {
        return { physical: false, games: false, stats: false, training: false, aiAnalysis: false };
      }
    })(),
  };
}

function getTeamMemberRecord(teamId: string, userId: string): any | null {
  return db
    .prepare('SELECT * FROM TeamMembers WHERE team_id = ? AND user_id = ?')
    .get(teamId, userId) as any;
}

function canEditGame(game: any, userId: string): boolean {
  if (!game) return false;
  if (game.created_by === userId) return true;
  if (game.team_id) {
    const tm = getTeamMemberRecord(game.team_id, userId);
    if (!tm) return false;
    if (tm.role === 'manager') return true;
    try {
      const perms = JSON.parse(tm.permissions_json || '{}');
      return Boolean(perms.editGames);
    } catch {
      return false;
    }
  }
  return false;
}

function canViewGame(game: any, userId: string): boolean {
  if (!game) return false;
  if (game.created_by === userId) return true;
  if (game.team_id && getTeamMemberRecord(game.team_id, userId)) return true;
  const participant = db
    .prepare('SELECT id FROM GamePlayers WHERE game_id = ? AND user_id = ? LIMIT 1')
    .get(game.id, userId);
  return Boolean(participant);
}

function logAudit(params: {
  teamId?: string | null;
  gameId?: string | null;
  actorUserId: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, any>;
}) {
  db.prepare(
    `INSERT INTO AuditLogs (id, team_id, game_id, actor_user_id, action, target_type, target_id, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId(),
    params.teamId ?? null,
    params.gameId ?? null,
    params.actorUserId,
    params.action,
    params.targetType,
    params.targetId,
    JSON.stringify(params.details ?? {}),
    new Date().toISOString()
  );
}

// ============================================================================
// 1. AUTHENTICATION ROUTES
// ============================================================================
app.post('/api/auth/register', (req, res) => {
  try {
    const { email, username, name, nickname, phone, password, passwordConfirm } = req.body || {};
    if (!email || !name || !password || !passwordConfirm || !phone) {
      res.status(400).json({ error: '필수 입력 항목(이메일, 이름, 비밀번호, 비밀번호 확인, 전화번호)을 모두 입력해 주세요.' });
      return;
    }
    if (String(password).length < 6) {
      res.status(400).json({ error: '비밀번호는 최소 6자 이상이어야 합니다.' });
      return;
    }
    if (password !== passwordConfirm) {
      res.status(400).json({ error: '비밀번호와 비밀번호 확인이 일치하지 않습니다.' });
      return;
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanUsername = username
      ? String(username).trim().toLowerCase().replace(/\s+/g, '')
      : cleanEmail.split('@')[0];
    const cleanPhone = String(phone).trim();

    if (!cleanUsername) {
      res.status(400).json({ error: '유효한 이메일 또는 아이디를 입력해 주세요.' });
      return;
    }

    const existingEmail = db
      .prepare('SELECT id FROM Users WHERE LOWER(TRIM(email)) = ?')
      .get(cleanEmail);
    if (existingEmail) {
      res.status(409).json({ error: '이미 가입된 이메일입니다.' });
      return;
    }

    let finalUsername = cleanUsername;
    const existingUsername = db
      .prepare('SELECT id FROM Users WHERE LOWER(TRIM(username)) = ?')
      .get(finalUsername);
    if (existingUsername) {
      if (username) {
        res.status(409).json({ error: '이미 사용 중인 아이디입니다.' });
        return;
      }
      finalUsername = `${cleanUsername}_${crypto.randomInt(100, 999)}`;
    }

    const now = new Date().toISOString();
    const userId = newId();
    const pwHash = hashPassword(String(password));
    const displayNick = nickname && String(nickname).trim() ? String(nickname).trim() : String(name).trim();

    const insertAccountTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO Users (id, email, username, name, nickname, phone, password_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(userId, cleanEmail, finalUsername, String(name).trim(), displayNick, cleanPhone, pwHash, now, now);

      db.prepare(
        `INSERT INTO Rankings (user_id, is_participating, total_points, annual_points, monthly_points, updated_at)
         VALUES (?, 0, 0, 0, 0, ?)`
      ).run(userId, now);

      db.prepare(
        `INSERT INTO Notifications (id, user_id, title, message, is_read, created_at)
         VALUES (?, ?, ?, ?, 0, ?)`
      ).run(
        newId(),
        userId,
        '환영합니다!',
        'TB (Training Baseball) 회원가입이 완료되었습니다. 기본 신체 정보를 입력하고 첫 경기 기록을 시작해 보세요.',
        now
      );
    });
    insertAccountTx();

    res.status(201).json({
      message: '회원가입이 완료되었습니다. 로그인해 주세요.',
      email: cleanEmail,
      username: finalUsername,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || '회원가입 중 오류가 발생했습니다.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { identifier, password } = req.body || {};
    if (!identifier || !password) {
      res.status(400).json({ error: '이메일(또는 아이디)과 비밀번호를 입력해 주세요.' });
      return;
    }
    const cleanId = String(identifier).trim().toLowerCase();
    const user = db
      .prepare('SELECT * FROM Users WHERE LOWER(TRIM(email)) = ? OR LOWER(TRIM(username)) = ?')
      .get(cleanId, cleanId) as any;

    if (!user || !verifyPassword(String(password), user.password_hash)) {
      res.status(401).json({ error: '이메일/아이디 또는 비밀번호가 올바르지 않습니다.' });
      return;
    }

    const profile = db.prepare('SELECT * FROM PlayerProfiles WHERE user_id = ?').get(user.id) as any;
    const ranking = db.prepare('SELECT * FROM Rankings WHERE user_id = ?').get(user.id) as any;
    const token = signToken(user.id, user.email);
    setSessionCookie(req, res, token);

    res.json({
      token,
      user: sanitizeUser(user),
      profile: profile || null,
      ranking: ranking || { user_id: user.id, is_participating: 0, total_points: 0, annual_points: 0, monthly_points: 0 },
      needsOnboarding: !profile,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || '로그인 처리 중 오류가 발생했습니다.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.post('/api/auth/find-id', (req, res) => {
  try {
    const { name, phone } = req.body || {};
    if (!name || !phone) {
      res.status(400).json({ error: '이름과 전화번호를 모두 입력해 주세요.' });
      return;
    }
    const user = db
      .prepare('SELECT email, username FROM Users WHERE TRIM(name) = ? AND TRIM(phone) = ?')
      .get(String(name).trim(), String(phone).trim()) as any;
    if (!user) {
      res.status(404).json({ error: '일치하는 회원 정보를 찾을 수 없습니다.' });
      return;
    }
    res.json({ email: user.email, username: user.username });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/reset-password', (req, res) => {
  try {
    const { identifier, phone, newPassword, newPasswordConfirm } = req.body || {};
    if (!identifier || !phone || !newPassword || !newPasswordConfirm) {
      res.status(400).json({ error: '모든 항목을 입력해 주세요.' });
      return;
    }
    if (String(newPassword).length < 6) {
      res.status(400).json({ error: '새 비밀번호는 최소 6자 이상이어야 합니다.' });
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      res.status(400).json({ error: '새 비밀번호가 일치하지 않습니다.' });
      return;
    }
    const cleanId = String(identifier).trim().toLowerCase();
    const user = db
      .prepare('SELECT id FROM Users WHERE (LOWER(TRIM(email)) = ? OR LOWER(TRIM(username)) = ?) AND TRIM(phone) = ?')
      .get(cleanId, cleanId, String(phone).trim()) as any;
    if (!user) {
      res.status(404).json({ error: '입력하신 정보와 일치하는 계정을 찾을 수 없습니다.' });
      return;
    }
    db.prepare('UPDATE Users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(String(newPassword)),
      new Date().toISOString(),
      user.id
    );
    res.json({ message: '비밀번호가 성공적으로 변경되었습니다. 새 비밀번호로 로그인해 주세요.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const user = db.prepare('SELECT * FROM Users WHERE id = ?').get(userId) as any;
  if (!user) {
    res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
    return;
  }
  const profile = db.prepare('SELECT * FROM PlayerProfiles WHERE user_id = ?').get(userId) as any;
  const ranking = db.prepare('SELECT * FROM Rankings WHERE user_id = ?').get(userId) as any;
  const recentGames = db
    .prepare(
      `SELECT DISTINCT g.* FROM Games g
       JOIN GamePlayers gp ON gp.game_id = g.id
       WHERE gp.user_id = ? OR g.created_by = ?
       ORDER BY g.game_date DESC, g.created_at DESC
       LIMIT 3`
    )
    .all(userId, userId);

  const refreshedToken = signToken(user.id, user.email);
  res.json({
    token: refreshedToken,
    user: sanitizeUser(user),
    profile: profile || null,
    ranking: ranking || { is_participating: 0, total_points: 0, annual_points: 0, monthly_points: 0 },
    needsOnboarding: !profile,
    recentGames,
  });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const { currentPassword, newPassword, newPasswordConfirm } = req.body || {};
  if (!currentPassword || !newPassword || !newPasswordConfirm) {
    res.status(400).json({ error: '현재 비밀번호와 새 비밀번호를 입력해 주세요.' });
    return;
  }
  if (newPassword !== newPasswordConfirm || String(newPassword).length < 6) {
    res.status(400).json({ error: '새 비밀번호가 일치하지 않거나 6자 미만입니다.' });
    return;
  }
  const user = db.prepare('SELECT * FROM Users WHERE id = ?').get(userId) as any;
  if (!user || !verifyPassword(String(currentPassword), user.password_hash)) {
    res.status(400).json({ error: '현재 비밀번호가 올바르지 않습니다.' });
    return;
  }
  db.prepare('UPDATE Users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    hashPassword(String(newPassword)),
    new Date().toISOString(),
    userId
  );
  res.json({ message: '비밀번호가 변경되었습니다.' });
});

app.delete('/api/auth/account', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const { password } = req.body || {};
  const user = db.prepare('SELECT * FROM Users WHERE id = ?').get(userId) as any;
  if (!user || !verifyPassword(String(password || ''), user.password_hash)) {
    res.status(400).json({ error: '본인 확인을 위해 비밀번호를 정확히 입력해 주세요.' });
    return;
  }
  db.prepare('DELETE FROM Users WHERE id = ?').run(userId);
  clearSessionCookie(req, res);
  res.json({ message: '회원 탈퇴가 완료되었습니다.' });
});

// ============================================================================
// 2. PROFILE & SETTINGS ROUTES
// ============================================================================
app.put('/api/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const {
    height_cm,
    weight_kg,
    birth_year,
    gender,
    injury_history,
    primary_position,
    baseball_experience,
    throw_bat_hand,
    preferred_training_style,
    available_days,
    available_time,
    current_goal,
  } = req.body || {};

  if (!height_cm || !weight_kg || !birth_year || !gender || !primary_position) {
    res.status(400).json({ error: '키, 몸무게, 출생 연도, 성별, 주 포지션은 필수 입력 항목입니다.' });
    return;
  }

  const now = new Date().toISOString();
  const existing = db.prepare('SELECT id FROM PlayerProfiles WHERE user_id = ?').get(userId) as any;

  if (existing) {
    db.prepare(
      `UPDATE PlayerProfiles SET
        height_cm = ?, weight_kg = ?, birth_year = ?, gender = ?, injury_history = ?,
        primary_position = ?, baseball_experience = ?, throw_bat_hand = ?,
        preferred_training_style = ?, available_days = ?, available_time = ?,
        current_goal = ?, updated_at = ?
       WHERE user_id = ?`
    ).run(
      Number(height_cm),
      Number(weight_kg),
      Number(birth_year),
      String(gender),
      String(injury_history || '없음'),
      String(primary_position),
      String(baseball_experience || ''),
      String(throw_bat_hand || '우투우타'),
      String(preferred_training_style || ''),
      String(available_days || ''),
      String(available_time || ''),
      String(current_goal || ''),
      now,
      userId
    );
  } else {
    db.prepare(
      `INSERT INTO PlayerProfiles (
        id, user_id, height_cm, weight_kg, birth_year, gender, injury_history,
        primary_position, baseball_experience, throw_bat_hand, preferred_training_style,
        available_days, available_time, current_goal, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      userId,
      Number(height_cm),
      Number(weight_kg),
      Number(birth_year),
      String(gender),
      String(injury_history || '없음'),
      String(primary_position),
      String(baseball_experience || ''),
      String(throw_bat_hand || '우투우타'),
      String(preferred_training_style || ''),
      String(available_days || ''),
      String(available_time || ''),
      String(current_goal || ''),
      now
    );
  }

  const profile = db.prepare('SELECT * FROM PlayerProfiles WHERE user_id = ?').get(userId);
  res.json({ profile });
});

app.put('/api/settings', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const { nickname, name, phone, language, theme, notifications_enabled, privacy_settings } = req.body || {};
  const user = db.prepare('SELECT * FROM Users WHERE id = ?').get(userId) as any;
  if (!user) {
    res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
    return;
  }

  const nextPrivacy = privacy_settings
    ? JSON.stringify({
        physical: Boolean(privacy_settings.physical),
        games: Boolean(privacy_settings.games),
        stats: Boolean(privacy_settings.stats),
        training: Boolean(privacy_settings.training),
        aiAnalysis: Boolean(privacy_settings.aiAnalysis),
      })
    : user.privacy_settings_json;

  db.prepare(
    `UPDATE Users SET
      nickname = ?, name = ?, phone = ?, language = ?, theme = ?,
      notifications_enabled = ?, privacy_settings_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    nickname ? String(nickname).trim() : user.nickname,
    name ? String(name).trim() : user.name,
    phone ? String(phone).trim() : user.phone,
    language !== undefined ? (language === 'en' ? 'en' : 'ko') : user.language,
    theme !== undefined ? (theme === 'dark' ? 'dark' : 'light') : user.theme,
    notifications_enabled === undefined ? user.notifications_enabled : notifications_enabled ? 1 : 0,
    nextPrivacy,
    new Date().toISOString(),
    userId
  );

  const updated = db.prepare('SELECT * FROM Users WHERE id = ?').get(userId);
  res.json({ user: sanitizeUser(updated) });
});

app.get('/api/users/search', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (q.length < 1) {
    res.json({ users: [] });
    return;
  }
  const rows = db
    .prepare(
      `SELECT u.id, u.nickname, u.name, u.username, pp.primary_position
       FROM Users u
       LEFT JOIN PlayerProfiles pp ON pp.user_id = u.id
       WHERE lower(u.name) LIKE ? OR lower(u.nickname) LIKE ? OR lower(u.username) LIKE ? OR lower(u.email) LIKE ?
       LIMIT 20`
    )
    .all(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  res.json({ users: rows });
});

// ============================================================================
// 3. GAMES & LIVE RECORDING ROUTES
// ============================================================================
app.get('/api/games', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const sort = req.query.sort === 'asc' ? 'ASC' : 'DESC';

  const myTeams = db
    .prepare('SELECT team_id FROM TeamMembers WHERE user_id = ?')
    .all(userId) as Array<{ team_id: string }>;
  const teamIds = myTeams.map((t) => t.team_id);

  let games: any[];
  if (teamIds.length > 0) {
    const placeholders = teamIds.map(() => '?').join(',');
    games = db
      .prepare(
        `SELECT DISTINCT g.* FROM Games g
         LEFT JOIN GamePlayers gp ON gp.game_id = g.id
         WHERE g.created_by = ? OR gp.user_id = ? OR g.team_id IN (${placeholders})
         ORDER BY g.game_date ${sort}, g.start_time ${sort}, g.created_at ${sort}`
      )
      .all(userId, userId, ...teamIds) as any[];
  } else {
    games = db
      .prepare(
        `SELECT DISTINCT g.* FROM Games g
         LEFT JOIN GamePlayers gp ON gp.game_id = g.id
         WHERE g.created_by = ? OR gp.user_id = ?
         ORDER BY g.game_date ${sort}, g.start_time ${sort}, g.created_at ${sort}`
      )
      .all(userId, userId) as any[];
  }

  res.json({ games });
});

app.post('/api/games', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.authUser!.userId;
    const {
      game_date,
      start_time,
      location,
      home_team_name,
      away_team_name,
      total_innings,
      mercy_rule_runs,
      allow_extra_innings,
      team_id,
      players,
    } = req.body || {};

    if (!game_date || !start_time || !location || !home_team_name || !away_team_name) {
      res.status(400).json({ error: '경기 날짜, 시간, 장소, 홈팀/원정팀 이름을 모두 입력해 주세요.' });
      return;
    }

    if (!Array.isArray(players) || players.length < 2) {
      res.status(400).json({ error: '양 팀에 최소 1명 이상의 참여 선수를 등록해 주세요.' });
      return;
    }

    const gameId = newId();
    const now = new Date().toISOString();

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO Games (
          id, created_by, team_id, game_date, start_time, location,
          home_team_name, away_team_name, total_innings, mercy_rule_runs, allow_extra_innings,
          status, current_inning, current_half, outs, balls, strikes,
          away_score, home_score, away_batter_idx, home_batter_idx, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', 1, 'top', 0, 0, 0, 0, 0, 0, 0, ?)`
      ).run(
        gameId,
        userId,
        team_id || null,
        String(game_date),
        String(start_time),
        String(location),
        String(home_team_name),
        String(away_team_name),
        Math.max(1, Math.min(15, Number(total_innings) || 9)),
        Math.max(0, Number(mercy_rule_runs) || 0),
        allow_extra_innings === false ? 0 : 1,
        now
      );

      db.prepare(
        `INSERT INTO Innings (id, game_id, inning_number, half, runs, hits, errors) VALUES (?, ?, 1, 'top', 0, 0, 0)`
      ).run(newId(), gameId);

      const insertGp = db.prepare(
        `INSERT INTO GamePlayers (
          id, game_id, user_id, team_side, player_name, jersey_number, position,
          role_type, batting_order, is_starter, is_active, sub_in_inning
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      );

      for (const p of players) {
        const pos = String(p.position || '유틸리티');
        const isPitcher = pos === '투수' || p.role_type === 'pitcher';
        insertGp.run(
          newId(),
          gameId,
          p.user_id || null,
          p.team_side === 'home' ? 'home' : 'away',
          String(p.player_name).trim(),
          String(p.jersey_number || '0'),
          pos,
          isPitcher ? 'pitcher' : p.role_type || 'batter',
          isPitcher ? null : p.batting_order ? Number(p.batting_order) : null,
          p.is_starter === false ? 0 : 1,
          p.is_starter === false ? 0 : 1
        );
      }
    });

    tx();
    recalculateGameParticipantsStats(gameId);
    const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId);
    const box = buildGameBoxScore(gameId);
    res.status(201).json({ game, ...box });
  } catch (err: any) {
    res.status(500).json({ error: err.message || '경기 생성 중 오류가 발생했습니다.' });
  }
});

app.get('/api/games/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const gameId = req.params.id;
  const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
  if (!game) {
    res.status(404).json({ error: '경기를 찾을 수 없습니다.' });
    return;
  }
  if (!canViewGame(game, req.authUser!.userId)) {
    res.status(403).json({ error: '해당 경기 기록을 열람할 권한이 없습니다.' });
    return;
  }

  const box = buildGameBoxScore(gameId);
  const battingSide: 'away' | 'home' = game.current_half === 'top' ? 'away' : 'home';
  const pitchingSide: 'away' | 'home' = battingSide === 'away' ? 'home' : 'away';
  const lineup = getActiveLineup(gameId, battingSide);
  const idx = battingSide === 'away' ? game.away_batter_idx : game.home_batter_idx;
  const currentBatter = lineup.length > 0 ? lineup[idx % lineup.length] : null;
  const currentPitcher = getActivePitcher(gameId, pitchingSide);

  res.json({
    game,
    ...box,
    currentBatter,
    currentPitcher,
    canEdit: canEditGame(game, req.authUser!.userId),
  });
});

app.post('/api/games/:id/players', requireAuth, (req: AuthenticatedRequest, res) => {
  const gameId = req.params.id;
  const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
  if (!game || !canEditGame(game, req.authUser!.userId)) {
    res.status(403).json({ error: '선수를 추가할 권한이 없습니다.' });
    return;
  }
  const { user_id, team_side, player_name, jersey_number, position, role_type, batting_order, is_starter } = req.body || {};
  if (!player_name || !team_side) {
    res.status(400).json({ error: '선수 이름과 팀 구분이 필요합니다.' });
    return;
  }
  const pos = String(position || '유틸리티');
  const isPitcher = pos === '투수' || role_type === 'pitcher';
  const gpId = newId();
  db.prepare(
    `INSERT INTO GamePlayers (
      id, game_id, user_id, team_side, player_name, jersey_number, position,
      role_type, batting_order, is_starter, is_active, sub_in_inning
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    gpId,
    gameId,
    user_id || null,
    team_side === 'home' ? 'home' : 'away',
    String(player_name).trim(),
    String(jersey_number || '0'),
    pos,
    isPitcher ? 'pitcher' : role_type || 'batter',
    isPitcher ? null : batting_order ? Number(batting_order) : null,
    is_starter === false ? 0 : 1,
    is_starter === false ? 0 : 1,
    game.current_inning
  );
  recalculateGameParticipantsStats(gameId);
  res.status(201).json({ playerId: gpId, ...buildGameBoxScore(gameId) });
});

app.post('/api/games/:id/substitute', requireAuth, (req: AuthenticatedRequest, res) => {
  const gameId = req.params.id;
  const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
  if (!game || !canEditGame(game, req.authUser!.userId)) {
    res.status(403).json({ error: '선수 교체 권한이 없습니다.' });
    return;
  }

  const { outgoingPlayerId, incomingPlayer } = req.body || {};
  const outgoing = db
    .prepare('SELECT * FROM GamePlayers WHERE id = ? AND game_id = ?')
    .get(outgoingPlayerId, gameId) as any;

  if (!outgoing || !incomingPlayer?.player_name) {
    res.status(400).json({ error: '교체할 선수 정보가 올바르지 않습니다.' });
    return;
  }

  const tx = db.transaction(() => {
    db.prepare('UPDATE GamePlayers SET is_active = 0, sub_out_inning = ? WHERE id = ?').run(
      game.current_inning,
      outgoing.id
    );

    const newGpId = newId();
    db.prepare(
      `INSERT INTO GamePlayers (
        id, game_id, user_id, team_side, player_name, jersey_number, position,
        role_type, batting_order, is_starter, is_active, sub_in_inning, replaced_player_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`
    ).run(
      newGpId,
      gameId,
      incomingPlayer.user_id || null,
      outgoing.team_side,
      String(incomingPlayer.player_name).trim(),
      String(incomingPlayer.jersey_number || '0'),
      String(incomingPlayer.position || outgoing.position),
      (incomingPlayer.position || outgoing.position) === '투수' ? 'pitcher' : (incomingPlayer.role_type || outgoing.role_type),
      (incomingPlayer.position || outgoing.position) === '투수' ? null : outgoing.batting_order,
      game.current_inning,
      outgoing.id
    );

    // If outgoing player was on base, transfer base occupancy to pinch runner
    if (game.base_1b_player_id === outgoing.id) {
      db.prepare('UPDATE Games SET base_1b_player_id = ? WHERE id = ?').run(newGpId, gameId);
    }
    if (game.base_2b_player_id === outgoing.id) {
      db.prepare('UPDATE Games SET base_2b_player_id = ? WHERE id = ?').run(newGpId, gameId);
    }
    if (game.base_3b_player_id === outgoing.id) {
      db.prepare('UPDATE Games SET base_3b_player_id = ? WHERE id = ?').run(newGpId, gameId);
    }

    logAudit({
      teamId: game.team_id,
      gameId,
      actorUserId: req.authUser!.userId,
      action: 'PLAYER_SUBSTITUTION',
      targetType: 'GamePlayers',
      targetId: newGpId,
      details: { out: outgoing.player_name, in: incomingPlayer.player_name, inning: game.current_inning },
    });
  });

  tx();
  recalculateGameParticipantsStats(gameId);
  res.json({ game: db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId), ...buildGameBoxScore(gameId) });
});

app.post('/api/games/:id/pitch', requireAuth, (req: AuthenticatedRequest, res) => {
  const gameId = req.params.id;
  const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
  if (!game || !canEditGame(game, req.authUser!.userId)) {
    res.status(403).json({ error: '기록 입력 권한이 없습니다.' });
    return;
  }
  if (game.status === 'completed') {
    res.status(400).json({ error: '이미 종료된 경기입니다.' });
    return;
  }

  const { callType, batterGamePlayerId, pitcherGamePlayerId } = req.body || {};
  const isStrike = callType !== 'ball' ? 1 : 0;

  db.prepare(
    `INSERT INTO Pitches (id, game_id, plate_appearance_id, pitcher_game_player_id, batter_game_player_id, inning_number, half, call_type, is_strike, created_at)
     VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId(),
    gameId,
    pitcherGamePlayerId || null,
    batterGamePlayerId || null,
    game.current_inning,
    game.current_half,
    String(callType),
    isStrike,
    new Date().toISOString()
  );

  let nextBalls = game.balls;
  let nextStrikes = game.strikes;
  let autoResult: 'BB' | 'SO' | null = null;

  if (callType === 'ball') {
    nextBalls += 1;
    if (nextBalls >= 4) autoResult = 'BB';
  } else if (callType === 'strike_called' || callType === 'strike_swinging') {
    nextStrikes += 1;
    if (nextStrikes >= 3) autoResult = 'SO';
  } else if (callType === 'foul') {
    if (nextStrikes < 2) nextStrikes += 1;
  }

  if (autoResult && batterGamePlayerId) {
    // Auto-force runners on BB if needed
    const runnerTransitions: any[] = [];
    if (autoResult === 'BB') {
      if (game.base_1b_player_id) {
        if (game.base_2b_player_id) {
          if (game.base_3b_player_id) {
            runnerTransitions.push({ playerId: game.base_3b_player_id, fromBase: '3B', outcome: 'HOME' });
          }
          runnerTransitions.push({ playerId: game.base_2b_player_id, fromBase: '2B', outcome: '3B' });
        } else if (game.base_3b_player_id) {
          runnerTransitions.push({ playerId: game.base_3b_player_id, fromBase: '3B', outcome: 'stay' });
        }
        runnerTransitions.push({ playerId: game.base_1b_player_id, fromBase: '1B', outcome: '2B' });
      } else {
        if (game.base_2b_player_id) runnerTransitions.push({ playerId: game.base_2b_player_id, fromBase: '2B', outcome: 'stay' });
        if (game.base_3b_player_id) runnerTransitions.push({ playerId: game.base_3b_player_id, fromBase: '3B', outcome: 'stay' });
      }
    } else {
      if (game.base_1b_player_id) runnerTransitions.push({ playerId: game.base_1b_player_id, fromBase: '1B', outcome: 'stay' });
      if (game.base_2b_player_id) runnerTransitions.push({ playerId: game.base_2b_player_id, fromBase: '2B', outcome: 'stay' });
      if (game.base_3b_player_id) runnerTransitions.push({ playerId: game.base_3b_player_id, fromBase: '3B', outcome: 'stay' });
    }

    const result = applyPlateAppearance({
      gameId,
      batterGamePlayerId,
      pitcherGamePlayerId: pitcherGamePlayerId || null,
      resultType: autoResult,
      runnerTransitions,
      fieldingCredits: [],
      description: autoResult === 'BB' ? '볼넷 (4구)' : '삼진 아웃',
    });

    res.json({ autoTriggered: autoResult, game: result.game, ...buildGameBoxScore(gameId) });
    return;
  }

  db.prepare('UPDATE Games SET balls = ?, strikes = ? WHERE id = ?').run(nextBalls, nextStrikes, gameId);
  recalculateGameParticipantsStats(gameId);
  res.json({
    autoTriggered: null,
    game: db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId),
    ...buildGameBoxScore(gameId),
  });
});

app.post('/api/games/:id/plate-appearance', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const gameId = req.params.id;
    const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
    if (!game || !canEditGame(game, req.authUser!.userId)) {
      res.status(403).json({ error: '기록 입력 권한이 없습니다.' });
      return;
    }

    const {
      batterGamePlayerId,
      pitcherGamePlayerId,
      resultType,
      runnerTransitions = [],
      fieldingCredits = [],
      isEarned = true,
      description = '',
    } = req.body || {};

    if (!batterGamePlayerId || !resultType) {
      res.status(400).json({ error: '타자 및 타석 결과 정보가 필요합니다.' });
      return;
    }

    const result = applyPlateAppearance({
      gameId,
      batterGamePlayerId,
      pitcherGamePlayerId: pitcherGamePlayerId || null,
      resultType: resultType as BattingResultType,
      runnerTransitions,
      fieldingCredits,
      isEarned,
      description,
    });

    res.json({ paId: result.paId, game: result.game, ...buildGameBoxScore(gameId) });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/games/:id/baserunning', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const gameId = req.params.id;
    const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
    if (!game || !canEditGame(game, req.authUser!.userId)) {
      res.status(403).json({ error: '기록 입력 권한이 없습니다.' });
      return;
    }

    const { runnerGamePlayerId, fromBase, toBase, eventType, fielderGamePlayerId } = req.body || {};
    if (!runnerGamePlayerId || !fromBase || !toBase || !eventType) {
      res.status(400).json({ error: '주자 및 주루 이벤트 정보가 필요합니다.' });
      return;
    }

    const result = applyBaseRunningEvent({
      gameId,
      runnerGamePlayerId,
      fromBase,
      toBase,
      eventType,
      fielderGamePlayerId: fielderGamePlayerId || null,
    });

    res.json({ game: result.game, ...buildGameBoxScore(gameId) });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/games/:id/undo', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const gameId = req.params.id;
    const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
    if (!game || !canEditGame(game, req.authUser!.userId)) {
      res.status(403).json({ error: '기록 취소 권한이 없습니다.' });
      return;
    }

    const updated = undoLastEvent(gameId);
    logAudit({
      teamId: game.team_id,
      gameId,
      actorUserId: req.authUser!.userId,
      action: 'UNDO_PLAY',
      targetType: 'Games',
      targetId: gameId,
    });
    res.json({ game: updated, ...buildGameBoxScore(gameId) });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/games/:id/plays/:paId', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const { id: gameId, paId } = req.params;
    const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
    if (!game || !canEditGame(game, req.authUser!.userId)) {
      res.status(403).json({ error: '경기 기록을 수정할 권한이 없습니다.' });
      return;
    }

    const { result_type, description, rbi } = req.body || {};
    const pa = db.prepare('SELECT * FROM PlateAppearances WHERE id = ? AND game_id = ?').get(paId, gameId) as any;
    if (!pa) {
      res.status(404).json({ error: '타석 기록을 찾을 수 없습니다.' });
      return;
    }

    db.prepare(
      'UPDATE PlateAppearances SET result_type = COALESCE(?, result_type), description = COALESCE(?, description), rbi = COALESCE(?, rbi) WHERE id = ?'
    ).run(result_type || null, description ?? null, rbi !== undefined ? Number(rbi) : null, paId);

    logAudit({
      teamId: game.team_id,
      gameId,
      actorUserId: req.authUser!.userId,
      action: 'EDIT_PLAY',
      targetType: 'PlateAppearances',
      targetId: paId,
      details: { previous: pa.result_type, next: result_type || pa.result_type },
    });

    recalculateGameParticipantsStats(gameId);
    res.json({ game: db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId), ...buildGameBoxScore(gameId) });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/games/:id/complete', requireAuth, (req: AuthenticatedRequest, res) => {
  const gameId = req.params.id;
  const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
  if (!game || !canEditGame(game, req.authUser!.userId)) {
    res.status(403).json({ error: '경기 종료 권한이 없습니다.' });
    return;
  }
  const winner =
    game.home_score > game.away_score
      ? game.home_team_name
      : game.away_score > game.home_score
      ? game.away_team_name
      : '무승부';

  db.prepare(
    `UPDATE Games SET status = 'completed', winning_team = ?, completed_at = ? WHERE id = ?`
  ).run(winner, new Date().toISOString(), gameId);

  recalculateGameParticipantsStats(gameId);
  res.json({ game: db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId), ...buildGameBoxScore(gameId) });
});

app.delete('/api/games/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const gameId = req.params.id;
  const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(gameId) as any;
  if (!game || !canEditGame(game, req.authUser!.userId)) {
    res.status(403).json({ error: '경기를 삭제할 권한이 없습니다.' });
    return;
  }
  const players = db
    .prepare('SELECT DISTINCT user_id FROM GamePlayers WHERE game_id = ? AND user_id IS NOT NULL')
    .all(gameId) as Array<{ user_id: string }>;

  logAudit({
    teamId: game.team_id,
    gameId: null,
    actorUserId: req.authUser!.userId,
    action: 'DELETE_GAME',
    targetType: 'Games',
    targetId: gameId,
    details: { away: game.away_team_name, home: game.home_team_name, date: game.game_date },
  });

  db.prepare('DELETE FROM Games WHERE id = ?').run(gameId);
  for (const p of players) recalculateUserStats(p.user_id);
  res.json({ message: '경기가 삭제되고 관련 스탯이 재계산되었습니다.' });
});

// ============================================================================
// 4. STATS & CAREER VISUALIZATION ROUTES
// ============================================================================
app.get('/api/stats/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  recalculateUserStats(userId);
  const statsByYear = db
    .prepare('SELECT * FROM PlayerStats WHERE user_id = ? ORDER BY season_year ASC')
    .all(userId) as any[];
  const trainingCountRow = db
    .prepare('SELECT COUNT(*) as cnt FROM TrainingRecords WHERE user_id = ?')
    .get(userId) as { cnt: number };

  res.json({
    statsByYear,
    totalTrainings: trainingCountRow?.cnt || 0,
  });
});

app.get('/api/stats/game-series', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const startDate = req.query.startDate ? String(req.query.startDate) : '1900-01-01';
  const endDate = req.query.endDate ? String(req.query.endDate) : '2999-12-31';

  const games = db
    .prepare(
      `SELECT DISTINCT g.id, g.game_date, g.away_team_name, g.home_team_name
       FROM Games g
       JOIN GamePlayers gp ON gp.game_id = g.id
       WHERE gp.user_id = ? AND g.game_date >= ? AND g.game_date <= ?
       ORDER BY g.game_date ASC, g.start_time ASC`
    )
    .all(userId, startDate, endDate) as any[];

  const series = games.map((g) => {
    const gpIds = new Set(
      (db.prepare('SELECT id FROM GamePlayers WHERE game_id = ? AND user_id = ?').all(g.id, userId) as any[]).map(
        (r) => r.id
      )
    );
    const pas = db
      .prepare('SELECT * FROM PlateAppearances WHERE game_id = ? AND is_undone = 0')
      .all(g.id) as any[];
    const brs = db.prepare('SELECT * FROM BaseRunning WHERE game_id = ?').all(g.id) as any[];
    const fieldings = db.prepare('SELECT * FROM Fielding WHERE game_id = ?').all(g.id) as any[];

    let ab = 0, h = 0, bb = 0, hbp = 0, sf = 0, b2 = 0, b3 = 0, hr = 0;
    let ipOuts = 0, er = 0, soP = 0, sb = 0, po = 0, a = 0, e = 0;

    for (const pa of pas) {
      if (pa.result_type.startsWith('BR_')) continue;
      if (gpIds.has(pa.batter_game_player_id)) {
        const rt = pa.result_type;
        if (rt === '1B') { ab++; h++; }
        else if (rt === '2B') { ab++; h++; b2++; }
        else if (rt === '3B') { ab++; h++; b3++; }
        else if (rt === 'HR') { ab++; h++; hr++; }
        else if (rt === 'BB') bb++;
        else if (rt === 'HBP') hbp++;
        else if (rt === 'SF') sf++;
        else if (['SO', 'GO', 'FO', 'GIDP', 'ROE', 'FC'].includes(rt)) ab++;
      }
      if (pa.pitcher_game_player_id && gpIds.has(pa.pitcher_game_player_id)) {
        ipOuts += pa.outs_recorded || 0;
        if (pa.is_earned) er += pa.runs_scored || 0;
        if (pa.result_type === 'SO') soP++;
      }
    }
    for (const b of brs) {
      if (gpIds.has(b.runner_game_player_id) && b.event_type === 'SB') sb++;
    }
    for (const f of fieldings) {
      if (gpIds.has(f.fielder_game_player_id)) {
        if (f.play_type === 'PO' || f.play_type === 'FO') po++;
        if (f.play_type === 'A') a++;
        if (f.play_type === 'E') e++;
      }
    }

    const avg = ab > 0 ? Number((h / ab).toFixed(3)) : 0;
    const obp = ab + bb + hbp + sf > 0 ? Number(((h + bb + hbp) / (ab + bb + hbp + sf)).toFixed(3)) : 0;
    const tb = (h - b2 - b3 - hr) + 2 * b2 + 3 * b3 + 4 * hr;
    const slg = ab > 0 ? Number((tb / ab).toFixed(3)) : 0;
    const era = ipOuts > 0 ? Number(((er * 27) / ipOuts).toFixed(2)) : 0;
    const fpct = po + a + e > 0 ? Number(((po + a) / (po + a + e)).toFixed(3)) : 1;

    return {
      gameId: g.id,
      date: g.game_date,
      label: `${g.game_date.slice(5)} (${g.away_team_name} vs ${g.home_team_name})`,
      avg,
      obp,
      slg,
      era,
      soP,
      sb,
      fpct,
      hits: h,
      ab,
    };
  });

  res.json({ series });
});

app.get('/api/stats/player/:userId', requireAuth, (req: AuthenticatedRequest, res) => {
  const viewerId = req.authUser!.userId;
  const targetUserId = req.params.userId;

  const targetUser = db.prepare('SELECT * FROM Users WHERE id = ?').get(targetUserId) as any;
  if (!targetUser) {
    res.status(404).json({ error: '선수를 찾을 수 없습니다.' });
    return;
  }

  // Must be self or share a team
  if (viewerId !== targetUserId) {
    const sharedTeam = db
      .prepare(
        `SELECT t1.team_id FROM TeamMembers t1
         JOIN TeamMembers t2 ON t1.team_id = t2.team_id
         WHERE t1.user_id = ? AND t2.user_id = ? LIMIT 1`
      )
      .get(viewerId, targetUserId);
    if (!sharedTeam) {
      res.status(403).json({ error: '같은 팀 소속 팀원의 정보만 열람할 수 있습니다.' });
      return;
    }
  }

  const privacy = JSON.parse(targetUser.privacy_settings_json || '{}');
  const isSelf = viewerId === targetUserId;

  const profile = isSelf || privacy.physical ? db.prepare('SELECT * FROM PlayerProfiles WHERE user_id = ?').get(targetUserId) : null;
  const stats = isSelf || privacy.stats ? db.prepare('SELECT * FROM PlayerStats WHERE user_id = ? ORDER BY season_year DESC').all(targetUserId) : null;
  const trainings =
    isSelf || privacy.training
      ? db.prepare('SELECT * FROM TrainingRecords WHERE user_id = ? ORDER BY training_date DESC LIMIT 10').all(targetUserId)
      : null;

  res.json({
    user: { id: targetUser.id, nickname: targetUser.nickname, name: targetUser.name },
    privacy,
    profile,
    stats,
    trainings,
  });
});

// ============================================================================
// 5. AI TRAINING, TRAINING RECORDS & POINTS ROUTES
// ============================================================================
app.post('/api/ai/training-program', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.authUser!.userId;
    const { focusCategory } = req.body || {};

    const user = db.prepare('SELECT * FROM Users WHERE id = ?').get(userId) as any;
    if (!user) {
      res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
      return;
    }
    const profile = db.prepare('SELECT * FROM PlayerProfiles WHERE user_id = ?').get(userId) as any;
    recalculateUserStats(userId);
    const statsRows = db
      .prepare('SELECT * FROM PlayerStats WHERE user_id = ? ORDER BY season_year DESC LIMIT 1')
      .all(userId) as any[];
    const recentTrainings = db
      .prepare('SELECT * FROM TrainingRecords WHERE user_id = ? ORDER BY created_at DESC LIMIT 5')
      .all(userId) as any[];

    const activeLang = req.body?.language === 'en' || user.language === 'en' ? 'en' : 'ko';
    const generated = await generatePersonalizedTrainingProgram({
      playerName: user.nickname || user.name,
      profile,
      statsSummary: statsRows[0] || null,
      recentTrainings,
      focusCategory,
      language: activeLang,
    });

    const programId = newId();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO TrainingPrograms (id, user_id, title, target_category, reliability_note, analysis_summary_json, exercises_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      programId,
      userId,
      generated.title,
      generated.targetCategory,
      generated.reliabilityNote,
      JSON.stringify(generated.analysisSummary),
      JSON.stringify(generated.exercises),
      now
    );

    res.status(201).json({
      program: {
        id: programId,
        user_id: userId,
        title: generated.title,
        target_category: generated.targetCategory,
        reliability_note: generated.reliabilityNote,
        analysis_summary: generated.analysisSummary,
        exercises: generated.exercises,
        created_at: now,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'AI 훈련 프로그램 생성에 실패했습니다.' });
  }
});

app.get('/api/training/programs', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const rows = db
    .prepare('SELECT * FROM TrainingPrograms WHERE user_id = ? ORDER BY created_at DESC LIMIT 10')
    .all(userId) as any[];
  res.json({
    programs: rows.map((r) => ({
      ...r,
      analysis_summary: JSON.parse(r.analysis_summary_json || '{}'),
      exercises: JSON.parse(r.exercises_json || '[]'),
    })),
  });
});

app.post('/api/training/complete', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.authUser!.userId;
    const {
      program_id,
      training_date,
      training_type,
      duration_minutes,
      intensity,
      reps_completed,
      completed_exercises,
      total_exercises,
      user_feedback,
      condition_rating,
    } = req.body || {};

    if (!training_type || !duration_minutes || !intensity) {
      res.status(400).json({ error: '훈련 종류, 시간, 강도를 입력해 주세요.' });
      return;
    }

    const dur = Math.max(5, Math.min(240, Number(duration_minutes)));
    const now = new Date();
    const todayStr = training_date || now.toISOString().slice(0, 10);
    const yearMonth = todayStr.slice(0, 7);
    const year = Number(todayStr.slice(0, 4)) || now.getFullYear();

    // Anti-abuse check: block identical program/type repetition within 3 hours and cap daily rewarded sessions at 2
    const threeHoursAgo = new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString();
    const recentSame = db
      .prepare(
        `SELECT id FROM TrainingRecords
         WHERE user_id = ? AND training_type = ? AND created_at > ? AND points_awarded > 0`
      )
      .get(userId, String(training_type), threeHoursAgo);

    const todayRewardedCount = db
      .prepare(
        `SELECT COUNT(*) as cnt FROM TrainingRecords
         WHERE user_id = ? AND training_date = ? AND points_awarded > 0`
      )
      .get(userId, todayStr) as { cnt: number };

    // Balanced points formula: base by duration + completion ratio + streak consistency + gentle intensity multiplier (avoids over-rewarding extreme intensity)
    const completedCount = Array.isArray(completed_exercises) ? completed_exercises.length : 1;
    const totalCount = Math.max(1, Number(total_exercises) || completedCount || 1);
    const completionRatio = Math.min(1, completedCount / totalCount);

    const intensityBase = intensity === 'high' ? 35 : intensity === 'medium' ? 30 : 25;
    const durationBonus = Math.min(30, Math.round(dur * 0.5));

    // Consistency bonus: check distinct training days in last 7 days
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const streakDays = db
      .prepare(
        `SELECT COUNT(DISTINCT training_date) as cnt FROM TrainingRecords WHERE user_id = ? AND training_date >= ?`
      )
      .get(userId, sevenDaysAgo) as { cnt: number };
    const consistencyBonus = Math.min(20, (streakDays?.cnt || 0) * 4);

    let pointsAwarded = Math.round((intensityBase + durationBonus + consistencyBonus) * Math.max(0.4, completionRatio));
    let pointNote = `훈련 완료 (${training_type}, 달성률 ${Math.round(completionRatio * 100)}%)`;

    if (recentSame) {
      pointsAwarded = 0;
      pointNote = '동일 훈련 3시간 이내 반복 수행으로 포인트가 중복 지급되지 않았습니다.';
    } else if ((todayRewardedCount?.cnt || 0) >= 2) {
      pointsAwarded = 0;
      pointNote = '일일 포인트 지급 한도(하루 최대 2회)에 도달하여 기록만 저장되었습니다.';
    }

    const recordId = newId();
    const nowIso = now.toISOString();

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO TrainingRecords (
          id, user_id, program_id, training_date, training_type, duration_minutes,
          intensity, reps_completed, completed_exercises_json, is_completed,
          user_feedback, condition_rating, points_awarded, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        recordId,
        userId,
        program_id || null,
        todayStr,
        String(training_type),
        dur,
        String(intensity),
        Number(reps_completed) || completedCount,
        JSON.stringify(completed_exercises || []),
        completionRatio >= 0.8 ? 1 : 0,
        String(user_feedback || ''),
        Math.max(1, Math.min(5, Number(condition_rating) || 3)),
        pointsAwarded,
        nowIso
      );

      if (pointsAwarded > 0) {
        db.prepare(
          `INSERT INTO Points (id, user_id, training_record_id, points, reason, year_month, year, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(newId(), userId, recordId, pointsAwarded, pointNote, yearMonth, year, nowIso);
      }

      // Recompute user's total/annual/monthly points in Rankings
      const currentYM = nowIso.slice(0, 7);
      const currentYr = now.getFullYear();
      const totals = db
        .prepare(
          `SELECT
            COALESCE(SUM(points), 0) as total_pts,
            COALESCE(SUM(CASE WHEN year = ? THEN points ELSE 0 END), 0) as annual_pts,
            COALESCE(SUM(CASE WHEN year_month = ? THEN points ELSE 0 END), 0) as monthly_pts
           FROM Points WHERE user_id = ?`
        )
        .get(currentYr, currentYM, userId) as any;

      db.prepare(
        `UPDATE Rankings SET total_points = ?, annual_points = ?, monthly_points = ?, updated_at = ? WHERE user_id = ?`
      ).run(totals.total_pts, totals.annual_pts, totals.monthly_pts, nowIso, userId);
    });

    tx();
    res.status(201).json({
      recordId,
      pointsAwarded,
      pointNote,
      ranking: db.prepare('SELECT * FROM Rankings WHERE user_id = ?').get(userId),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/training/records', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const user = db.prepare('SELECT language FROM Users WHERE id = ?').get(userId) as any;
  const lang = req.query.language === 'en' || user?.language === 'en' ? 'en' : 'ko';
  const records = db
    .prepare('SELECT * FROM TrainingRecords WHERE user_id = ? ORDER BY training_date DESC, created_at DESC LIMIT 30')
    .all(userId);
  const statsByYear = db
    .prepare('SELECT * FROM PlayerStats WHERE user_id = ? ORDER BY season_year ASC')
    .all(userId);
  const pointsHistory = db
    .prepare('SELECT * FROM Points WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(userId);
  const ranking = db.prepare('SELECT * FROM Rankings WHERE user_id = ?').get(userId);
  const growthSeries = buildGrowthSeries(records, statsByYear, lang);
  res.json({ records, pointsHistory, ranking, growthSeries });
});

app.post('/api/ai/growth-analysis', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.authUser!.userId;
    const user = db.prepare('SELECT * FROM Users WHERE id = ?').get(userId) as any;
    if (!user) {
      res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
      return;
    }
    recalculateUserStats(userId);
    const statsByYear = db.prepare('SELECT * FROM PlayerStats WHERE user_id = ? ORDER BY season_year ASC').all(userId);
    const trainingRecords = db
      .prepare('SELECT * FROM TrainingRecords WHERE user_id = ? ORDER BY training_date DESC LIMIT 20')
      .all(userId);

    const activeLang = req.body?.language === 'en' || user.language === 'en' ? 'en' : 'ko';
    const analysis = await generateGrowthAnalysis({
      playerName: user.nickname || user.name,
      statsByYear,
      trainingRecords,
      language: activeLang,
    });

    res.json({ analysis });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'AI 성장 분석 생성에 실패했습니다.' });
  }
});

// ============================================================================
// 6. RANKINGS & PRIVACY-SCOPED PLAYER VIEW ROUTES
// ============================================================================
function parsePrivacyFlags(rawJson: string | null | undefined) {
  try {
    const parsed = JSON.parse(rawJson || '{}');
    return {
      physical: Boolean(parsed.physical),
      games: Boolean(parsed.games),
      stats: Boolean(parsed.stats),
      training: Boolean(parsed.training),
      aiAnalysis: Boolean(parsed.aiAnalysis),
    };
  } catch {
    return { physical: false, games: false, stats: false, training: false, aiAnalysis: false };
  }
}

app.get('/api/rankings', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const period = req.query.period === 'monthly' ? 'monthly' : req.query.period === 'annual' ? 'annual' : 'total';
  const orderCol = period === 'monthly' ? 'r.monthly_points' : period === 'annual' ? 'r.annual_points' : 'r.total_points';

  const rows = db
    .prepare(
      `SELECT r.user_id, r.is_participating, r.total_points, r.annual_points, r.monthly_points,
              u.nickname, u.privacy_settings_json,
              COALESCE(pp.primary_position, '미지정') as raw_position
       FROM Rankings r
       JOIN Users u ON u.id = r.user_id
       LEFT JOIN PlayerProfiles pp ON pp.user_id = u.id
       WHERE r.is_participating = 1
       ORDER BY ${orderCol} DESC, r.total_points DESC, u.nickname ASC`
    )
    .all() as any[];

  const latestStatsStmt = db.prepare(
    `SELECT season_year, games_played, pa, avg, ops, era, ip_outs
     FROM PlayerStats WHERE user_id = ? ORDER BY season_year DESC LIMIT 1`
  );
  const gamesCountStmt = db.prepare(
    `SELECT COUNT(DISTINCT g.id) as cnt
     FROM GamePlayers gp
     JOIN Games g ON g.id = gp.game_id
     WHERE gp.user_id = ? AND g.status = 'completed'`
  );
  const trainingCountStmt = db.prepare(
    `SELECT COUNT(*) as cnt, COALESCE(SUM(duration_minutes), 0) as total_minutes
     FROM TrainingRecords WHERE user_id = ?`
  );
  const latestProgramStmt = db.prepare(
    `SELECT title, target_category, created_at FROM TrainingPrograms WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`
  );

  // Assign shared/tied ranks (동점자 공동 순위) and strictly filter reflected info by privacy settings
  let currentRank = 0;
  let lastScore: number | null = null;
  const ranked = rows.map((row, idx) => {
    const score = period === 'monthly' ? row.monthly_points : period === 'annual' ? row.annual_points : row.total_points;
    if (lastScore === null || score !== lastScore) {
      currentRank = idx + 1;
      lastScore = score;
    }

    const privacy = parsePrivacyFlags(row.privacy_settings_json);
    const statRow = privacy.stats ? (latestStatsStmt.get(row.user_id) as any) : null;
    const gameCntRow = privacy.games ? (gamesCountStmt.get(row.user_id) as { cnt: number }) : null;
    const trainCntRow = privacy.training ? (trainingCountStmt.get(row.user_id) as { cnt: number; total_minutes: number }) : null;
    const aiProg = privacy.aiAnalysis ? (latestProgramStmt.get(row.user_id) as any) : null;

    return {
      rank: currentRank,
      user_id: row.user_id,
      is_participating: row.is_participating,
      total_points: row.total_points,
      annual_points: row.annual_points,
      monthly_points: row.monthly_points,
      nickname: row.nickname,
      position: privacy.physical ? row.raw_position : null,
      publicScope: privacy,
      publicStats: statRow
        ? {
            season_year: statRow.season_year,
            games_played: statRow.games_played,
            avg: statRow.avg,
            ops: statRow.ops,
            era: statRow.era,
            ip_outs: statRow.ip_outs,
          }
        : null,
      publicGamesCount: gameCntRow ? gameCntRow.cnt : null,
      publicTrainingSummary: trainCntRow
        ? { count: trainCntRow.cnt, total_minutes: trainCntRow.total_minutes }
        : null,
      publicAiSummary: aiProg
        ? { title: aiProg.title, target_category: aiProg.target_category }
        : null,
    };
  });

  const myStatus = db.prepare('SELECT * FROM Rankings WHERE user_id = ?').get(userId);
  const meRow = ranked.find((r) => r.user_id === userId) || null;

  res.json({
    period,
    rankings: ranked,
    myStatus,
    myRankEntry: meRow,
  });
});

app.get('/api/rankings/player/:userId', requireAuth, (req: AuthenticatedRequest, res) => {
  const viewerId = req.authUser!.userId;
  const targetUserId = req.params.userId;

  const targetRow = db
    .prepare(
      `SELECT u.id, u.nickname, u.privacy_settings_json,
              r.is_participating, r.total_points, r.annual_points, r.monthly_points
       FROM Users u
       LEFT JOIN Rankings r ON r.user_id = u.id
       WHERE u.id = ?`
    )
    .get(targetUserId) as any;

  if (!targetRow) {
    res.status(404).json({ error: '선수를 찾을 수 없습니다.' });
    return;
  }

  if (!targetRow.is_participating && viewerId !== targetUserId) {
    res.status(403).json({ error: '랭킹에 참여 중인 선수가 아닙니다.' });
    return;
  }

  const privacy = parsePrivacyFlags(targetRow.privacy_settings_json);

  const physical = privacy.physical
    ? (db
        .prepare(
          `SELECT height_cm, weight_kg, birth_year, gender, primary_position,
                  baseball_experience, throw_bat_hand, current_goal
           FROM PlayerProfiles WHERE user_id = ?`
        )
        .get(targetUserId) as any) || null
    : null;

  const games = privacy.games
    ? (db
        .prepare(
          `SELECT DISTINCT g.id, g.game_date, g.location, g.home_team_name, g.away_team_name,
                  g.home_score, g.away_score, g.status, gp.position as played_position, gp.team_side
           FROM GamePlayers gp
           JOIN Games g ON g.id = gp.game_id
           WHERE gp.user_id = ?
           ORDER BY g.game_date DESC, g.created_at DESC
           LIMIT 10`
        )
        .all(targetUserId) as any[])
    : null;

  const stats = privacy.stats
    ? (db
        .prepare(
          `SELECT season_year, games_played, pa, ab, h, b2, b3, hr, rbi, r, bb, so, sb,
                  avg, obp, slg, ops, ip_outs, wins, losses, saves, so_pitching, era, whip, fpct
           FROM PlayerStats WHERE user_id = ? ORDER BY season_year DESC`
        )
        .all(targetUserId) as any[])
    : null;

  const training = privacy.training
    ? (db
        .prepare(
          `SELECT training_date, training_type, duration_minutes, intensity,
                  condition_rating, points_awarded
           FROM TrainingRecords WHERE user_id = ? ORDER BY training_date DESC, created_at DESC LIMIT 10`
        )
        .all(targetUserId) as any[])
    : null;

  let aiAnalysis: any = null;
  if (privacy.aiAnalysis) {
    const latestProgram = db
      .prepare(
        `SELECT title, target_category, reliability_note, analysis_summary_json, created_at
         FROM TrainingPrograms WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`
      )
      .get(targetUserId) as any;
    const rawTrainings = db
      .prepare('SELECT training_date, training_type, duration_minutes, condition_rating, points_awarded, created_at FROM TrainingRecords WHERE user_id = ? ORDER BY training_date DESC LIMIT 20')
      .all(targetUserId) as any[];
    const rawStats = db
      .prepare('SELECT season_year, games_played, pa, avg, ops, era FROM PlayerStats WHERE user_id = ? ORDER BY season_year ASC')
      .all(targetUserId) as any[];

    const viewerUser = db.prepare('SELECT language FROM Users WHERE id = ?').get(viewerId) as any;
    const lang = req.query.language === 'en' || viewerUser?.language === 'en' ? 'en' : 'ko';

    aiAnalysis = {
      latestProgram: latestProgram
        ? {
            title: latestProgram.title,
            target_category: latestProgram.target_category,
            reliability_note: latestProgram.reliability_note,
            analysis_summary: JSON.parse(latestProgram.analysis_summary_json || '{}'),
            created_at: latestProgram.created_at,
          }
        : null,
      growthSeries: buildGrowthSeries(rawTrainings, rawStats, lang),
    };
  }

  res.json({
    player: {
      id: targetRow.id,
      nickname: targetRow.nickname,
      total_points: targetRow.total_points || 0,
      annual_points: targetRow.annual_points || 0,
      monthly_points: targetRow.monthly_points || 0,
    },
    privacy,
    physical,
    games,
    stats,
    training,
    aiAnalysis,
  });
});

app.post('/api/rankings/participate', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const { participate, consentAccepted } = req.body || {};
  const now = new Date().toISOString();

  if (participate) {
    if (consentAccepted !== true) {
      res.status(400).json({ error: '정보 저장에 동의해야 랭킹에 참여할 수 있습니다.' });
      return;
    }
    db.prepare(
      'UPDATE Rankings SET is_participating = 1, consent_accepted_at = ?, updated_at = ? WHERE user_id = ?'
    ).run(now, now, userId);
  } else {
    db.prepare('UPDATE Rankings SET is_participating = 0, updated_at = ? WHERE user_id = ?').run(now, userId);
  }

  res.json({ ranking: db.prepare('SELECT * FROM Rankings WHERE user_id = ?').get(userId) });
});

function getSystemSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM SystemSettings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

function setSystemSetting(key: string, value: string): void {
  db.prepare(
    `INSERT INTO SystemSettings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, value, new Date().toISOString());
}

function isOwnerPasscodeConfigured(): { configured: boolean; viaEnv: boolean } {
  const envCode = process.env.OWNER_PASSCODE?.trim();
  if (envCode) return { configured: true, viaEnv: true };
  const storedHash = getSystemSetting('owner_passcode_hash');
  return { configured: Boolean(storedHash), viaEnv: false };
}

const OWNER_EMAIL = (process.env.OWNER_EMAIL || 'gloriajin55navercom@skuniv.ac.kr').trim().toLowerCase();

app.get('/api/owner/status', (_req, res) => {
  const status = isOwnerPasscodeConfigured();
  res.json({ configured: status.configured });
});

app.post('/api/owner/session-from-account', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = db.prepare('SELECT id, email FROM Users WHERE id = ?').get(req.authUser!.userId) as any;
  if (!user || String(user.email || '').trim().toLowerCase() !== OWNER_EMAIL) {
    res.status(403).json({ error: '지정된 관리자 계정만 접근할 수 있습니다.' });
    return;
  }
  res.json({ ownerToken: signOwnerToken() });
});

app.post('/api/owner/setup', (req, res) => {
  const envCode = process.env.OWNER_PASSCODE?.trim();
  if (envCode) {
    res.status(403).json({ error: '환경 변수로 관리자 비밀번호가 이미 설정되어 있습니다.' });
    return;
  }
  const { passcode } = req.body || {};
  if (!passcode || String(passcode).trim().length < 6) {
    res.status(400).json({ error: '관리자 비밀번호는 최소 6자 이상이어야 합니다.' });
    return;
  }
  const hashed = hashPassword(String(passcode).trim());
  const result = db
    .prepare(
      `INSERT OR IGNORE INTO SystemSettings (key, value, updated_at)
       VALUES ('owner_passcode_hash', ?, ?)`
    )
    .run(hashed, new Date().toISOString());
  if (result.changes === 0) {
    res.status(403).json({ error: '관리자 비밀번호가 이미 등록되어 있습니다.' });
    return;
  }
  res.status(201).json({ ownerToken: signOwnerToken() });
});

app.post('/api/owner/login', (req, res) => {
  const { passcode } = req.body || {};
  if (!passcode) {
    res.status(400).json({ error: '관리자 비밀번호를 입력해 주세요.' });
    return;
  }
  const cleanCode = String(passcode).trim();
  const envCode = process.env.OWNER_PASSCODE?.trim();
  if (envCode) {
    if (!verifyTimingSafeString(cleanCode, envCode)) {
      res.status(401).json({ error: '관리자 비밀번호가 올바르지 않습니다.' });
      return;
    }
    res.json({ ownerToken: signOwnerToken() });
    return;
  }
  const storedHash = getSystemSetting('owner_passcode_hash');
  if (!storedHash) {
    res.status(400).json({ error: '먼저 관리자 비밀번호를 초기 설정해 주세요.' });
    return;
  }
  if (!verifyPassword(cleanCode, storedHash)) {
    res.status(401).json({ error: '관리자 비밀번호가 올바르지 않습니다.' });
    return;
  }
  res.json({ ownerToken: signOwnerToken() });
});

app.get('/api/owner/sheets-data', requireOwner, (_req, res) => {
  const rankingRows = db
    .prepare(
      `SELECT r.user_id, r.is_participating, r.total_points, r.annual_points, r.monthly_points, r.consent_accepted_at,
              u.nickname, u.name, COALESCE(pp.primary_position, '미지정') as position
       FROM Rankings r
       JOIN Users u ON u.id = r.user_id
       LEFT JOIN PlayerProfiles pp ON pp.user_id = u.id
       WHERE r.is_participating = 1
       ORDER BY r.total_points DESC, u.nickname ASC`
    )
    .all() as any[];

  let currentRank = 0;
  let lastScore: number | null = null;
  const rankings = rankingRows.map((row, idx) => {
    if (lastScore === null || row.total_points !== lastScore) {
      currentRank = idx + 1;
      lastScore = row.total_points;
    }
    return { rank: currentRank, ...row };
  });

  const users = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.name, u.nickname, u.phone, u.created_at,
              pp.primary_position, pp.throw_bat_hand, pp.birth_year, pp.gender,
              pp.height_cm, pp.weight_kg, pp.injury_history
       FROM Users u
       LEFT JOIN PlayerProfiles pp ON pp.user_id = u.id
       ORDER BY u.created_at ASC, u.name ASC`
    )
    .all();

  const legacyLinks = db
    .prepare(
      `SELECT google_sheet_id, google_sheet_url, users_google_sheet_id, users_google_sheet_url
       FROM Users
       WHERE google_sheet_id IS NOT NULL OR users_google_sheet_id IS NOT NULL
       LIMIT 1`
    )
    .get() as any;

  const sheetInfo = {
    google_sheet_id: getSystemSetting('ranking_sheet_id') ?? legacyLinks?.google_sheet_id ?? null,
    google_sheet_url: getSystemSetting('ranking_sheet_url') ?? legacyLinks?.google_sheet_url ?? null,
    users_google_sheet_id: getSystemSetting('users_sheet_id') ?? legacyLinks?.users_google_sheet_id ?? null,
    users_google_sheet_url: getSystemSetting('users_sheet_url') ?? legacyLinks?.users_google_sheet_url ?? null,
  };

  res.json({ rankings, users, sheetInfo });
});

app.post('/api/owner/sheet-link', requireOwner, (req, res) => {
  const {
    google_sheet_id,
    google_sheet_url,
    users_google_sheet_id,
    users_google_sheet_url,
  } = req.body || {};

  if (google_sheet_id !== undefined) {
    setSystemSetting('ranking_sheet_id', String(google_sheet_id || ''));
    setSystemSetting('ranking_sheet_url', String(google_sheet_url || ''));
  }
  if (users_google_sheet_id !== undefined) {
    setSystemSetting('users_sheet_id', String(users_google_sheet_id || ''));
    setSystemSetting('users_sheet_url', String(users_google_sheet_url || ''));
  }

  res.json({ ok: true });
});

app.post('/api/rankings/sheet-link', requireOwner, (req, res) => {
  const { google_sheet_id, google_sheet_url } = req.body || {};
  setSystemSetting('ranking_sheet_id', String(google_sheet_id || ''));
  setSystemSetting('ranking_sheet_url', String(google_sheet_url || ''));
  res.json({ ok: true });
});

app.get('/api/users/sheet-export', requireOwner, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.name, u.nickname, u.phone, u.created_at,
              pp.primary_position, pp.throw_bat_hand, pp.birth_year, pp.gender,
              pp.height_cm, pp.weight_kg, pp.injury_history
       FROM Users u
       LEFT JOIN PlayerProfiles pp ON pp.user_id = u.id
       ORDER BY u.created_at ASC, u.name ASC`
    )
    .all();
  res.json({ users: rows });
});

app.post('/api/users/sheet-link', requireOwner, (req, res) => {
  const { users_google_sheet_id, users_google_sheet_url } = req.body || {};
  setSystemSetting('users_sheet_id', String(users_google_sheet_id || ''));
  setSystemSetting('users_sheet_url', String(users_google_sheet_url || ''));
  res.json({ ok: true });
});

// ============================================================================
// 7. TEAMS, RBAC PERMISSIONS, NOTIFICATIONS & AUDIT LOGS
// ============================================================================
app.get('/api/teams', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const teams = db
    .prepare(
      `SELECT t.*, tm.role as my_role, tm.permissions_json as my_permissions_json
       FROM Teams t
       JOIN TeamMembers tm ON tm.team_id = t.id
       WHERE tm.user_id = ?
       ORDER BY t.created_at DESC`
    )
    .all(userId) as any[];

  const enriched = teams.map((t) => {
    const members = db
      .prepare(
        `SELECT tm.*, u.nickname, u.name, u.email, pp.primary_position
         FROM TeamMembers tm
         JOIN Users u ON u.id = tm.user_id
         LEFT JOIN PlayerProfiles pp ON pp.user_id = u.id
         WHERE tm.team_id = ?
         ORDER BY CASE WHEN tm.role = 'manager' THEN 0 ELSE 1 END, u.name ASC`
      )
      .all(t.id) as any[];
    return {
      ...t,
      my_permissions: JSON.parse(t.my_permissions_json || '{}'),
      members: members.map((m) => ({
        ...m,
        permissions: JSON.parse(m.permissions_json || '{}'),
      })),
    };
  });

  res.json({ teams: enriched });
});

app.post('/api/teams', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const { name, description, region } = req.body || {};
  if (!name || !String(name).trim()) {
    res.status(400).json({ error: '팀 이름을 입력해 주세요.' });
    return;
  }

  const teamId = newId();
  const inviteCode = crypto.randomBytes(3).toString('hex').toUpperCase();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO Teams (id, name, description, region, invite_code, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(teamId, String(name).trim(), String(description || ''), String(region || ''), inviteCode, userId, now);

  const managerPerms = JSON.stringify({
    editGames: true,
    manageSchedule: true,
    manageRoster: true,
    manageMembers: true,
    viewMemberStats: true,
  });

  db.prepare(
    `INSERT INTO TeamMembers (id, team_id, user_id, role, permissions_json, joined_at)
     VALUES (?, ?, ?, 'manager', ?, ?)`
  ).run(newId(), teamId, userId, managerPerms, now);

  logAudit({
    teamId,
    actorUserId: userId,
    action: 'CREATE_TEAM',
    targetType: 'Teams',
    targetId: teamId,
    details: { name: String(name).trim() },
  });

  res.status(201).json({ teamId, inviteCode });
});

app.post('/api/teams/join', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.userId;
  const { invite_code } = req.body || {};
  if (!invite_code) {
    res.status(400).json({ error: '초대 코드를 입력해 주세요.' });
    return;
  }
  const team = db
    .prepare('SELECT * FROM Teams WHERE upper(invite_code) = ?')
    .get(String(invite_code).trim().toUpperCase()) as any;
  if (!team) {
    res.status(404).json({ error: '유효하지 않은 팀 초대 코드입니다.' });
    return;
  }

  const existing = getTeamMemberRecord(team.id, userId);
  if (existing) {
    res.status(409).json({ error: '이미 가입된 팀입니다.' });
    return;
  }

  const playerPerms = JSON.stringify({
    editGames: false,
    manageSchedule: false,
    manageRoster: false,
    manageMembers: false,
    viewMemberStats: true,
  });

  db.prepare(
    `INSERT INTO TeamMembers (id, team_id, user_id, role, permissions_json, joined_at)
     VALUES (?, ?, ?, 'player', ?, ?)`
  ).run(newId(), team.id, userId, playerPerms, new Date().toISOString());

  res.json({ team });
});

app.patch('/api/teams/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const teamId = req.params.id;
  const userId = req.authUser!.userId;
  const member = getTeamMemberRecord(teamId, userId);
  if (!member || member.role !== 'manager') {
    res.status(403).json({ error: '팀 관리자만 팀 정보를 수정할 수 있습니다.' });
    return;
  }
  const { name, description, region } = req.body || {};
  db.prepare('UPDATE Teams SET name = COALESCE(?, name), description = COALESCE(?, description), region = COALESCE(?, region) WHERE id = ?').run(
    name ? String(name).trim() : null,
    description ?? null,
    region ?? null,
    teamId
  );
  res.json({ ok: true });
});

app.patch('/api/teams/:id/members/:memberId', requireAuth, (req: AuthenticatedRequest, res) => {
  const { id: teamId, memberId } = req.params;
  const userId = req.authUser!.userId;
  const actor = getTeamMemberRecord(teamId, userId);
  const actorPerms = actor ? JSON.parse(actor.permissions_json || '{}') : {};
  if (!actor || (actor.role !== 'manager' && !actorPerms.manageMembers)) {
    res.status(403).json({ error: '팀원 권한을 수정할 수 없습니다.' });
    return;
  }

  const target = db.prepare('SELECT * FROM TeamMembers WHERE id = ? AND team_id = ?').get(memberId, teamId) as any;
  if (!target) {
    res.status(404).json({ error: '팀원을 찾을 수 없습니다.' });
    return;
  }

  const { role, permissions } = req.body || {};
  const nextRole = role === 'manager' || role === 'player' ? role : target.role;
  const nextPerms = permissions ? JSON.stringify(permissions) : target.permissions_json;

  db.prepare('UPDATE TeamMembers SET role = ?, permissions_json = ? WHERE id = ?').run(nextRole, nextPerms, memberId);
  logAudit({
    teamId,
    actorUserId: userId,
    action: 'UPDATE_MEMBER_ROLE',
    targetType: 'TeamMembers',
    targetId: memberId,
    details: { role: nextRole, permissions },
  });
  res.json({ ok: true });
});

app.delete('/api/teams/:id/members/:memberId', requireAuth, (req: AuthenticatedRequest, res) => {
  const { id: teamId, memberId } = req.params;
  const userId = req.authUser!.userId;
  const actor = getTeamMemberRecord(teamId, userId);
  if (!actor || actor.role !== 'manager') {
    res.status(403).json({ error: '팀 관리자만 팀원을 내보낼 수 있습니다.' });
    return;
  }
  const target = db.prepare('SELECT * FROM TeamMembers WHERE id = ? AND team_id = ?').get(memberId, teamId) as any;
  if (!target || target.user_id === userId) {
    res.status(400).json({ error: '본인은 내보낼 수 없습니다.' });
    return;
  }
  db.prepare('DELETE FROM TeamMembers WHERE id = ?').run(memberId);
  logAudit({
    teamId,
    actorUserId: userId,
    action: 'REMOVE_MEMBER',
    targetType: 'TeamMembers',
    targetId: memberId,
  });
  res.json({ ok: true });
});

app.get('/api/teams/:id/audit-logs', requireAuth, (req: AuthenticatedRequest, res) => {
  const teamId = req.params.id;
  const actor = getTeamMemberRecord(teamId, req.authUser!.userId);
  if (!actor || actor.role !== 'manager') {
    res.status(403).json({ error: '팀 관리자만 변경 이력을 열람할 수 있습니다.' });
    return;
  }
  const logs = db
    .prepare(
      `SELECT al.*, u.nickname as actor_nickname
       FROM AuditLogs al
       LEFT JOIN Users u ON u.id = al.actor_user_id
       WHERE al.team_id = ?
       ORDER BY al.created_at DESC LIMIT 50`
    )
    .all(teamId);
  res.json({ logs });
});

app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM Notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(req.authUser!.userId);
  res.json({ notifications: rows });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE Notifications SET is_read = 1 WHERE user_id = ?').run(req.authUser!.userId);
  res.json({ ok: true });
});

// Ensure unmatched /api/* endpoints return JSON 404 rather than HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API 경로를 찾을 수 없습니다.' });
});

// ============================================================================
// SERVER STARTUP (VITE DEV MIDDLEWARE OR PRODUCTION STATIC DIST)
// ============================================================================
async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');
  const shouldUseViteDev =
    !isProd &&
    process.env.npm_lifecycle_event !== 'start' &&
    fs.existsSync(path.resolve(process.cwd(), 'index.html'));

  if (shouldUseViteDev) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexFile)) {
        res.status(503).send('Application build not found. Run "npm run build" first.');
        return;
      }
      res.sendFile(indexFile);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TB (Training Baseball) server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
