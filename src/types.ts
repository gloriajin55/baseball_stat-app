export const POSITIONS = [
  '투수',
  '포수',
  '1루수',
  '2루수',
  '3루수',
  '유격수',
  '좌익수',
  '중견수',
  '우익수',
  '유틸리티',
] as const;

export const THROW_BAT_OPTIONS = [
  '우투우타',
  '우투좌타',
  '우투양타',
  '좌투좌타',
  '좌투우타',
  '좌투양타',
] as const;

export interface PrivacySettings {
  physical: boolean;
  games: boolean;
  stats: boolean;
  training: boolean;
  aiAnalysis: boolean;
}

export interface User {
  id: string;
  email: string;
  username: string;
  name: string;
  nickname: string;
  phone: string;
  language: 'ko' | 'en';
  theme: 'light' | 'dark';
  notifications_enabled: boolean;
  privacy_settings: PrivacySettings;
  google_sheet_id?: string | null;
  google_sheet_url?: string | null;
  users_google_sheet_id?: string | null;
  users_google_sheet_url?: string | null;
}

export interface PlayerProfile {
  id: string;
  user_id: string;
  height_cm: number;
  weight_kg: number;
  birth_year: number;
  gender: '남성' | '여성';
  injury_history: string;
  primary_position: string;
  baseball_experience: string;
  throw_bat_hand: string;
  preferred_training_style: string;
  available_days: string;
  available_time: string;
  current_goal: string;
}

export interface RankingStatus {
  user_id: string;
  is_participating: number;
  total_points: number;
  annual_points: number;
  monthly_points: number;
  updated_at?: string;
}

export interface Game {
  id: string;
  created_by: string;
  team_id?: string | null;
  game_date: string;
  start_time: string;
  location: string;
  home_team_name: string;
  away_team_name: string;
  total_innings: number;
  mercy_rule_runs: number;
  allow_extra_innings: number;
  status: 'scheduled' | 'in_progress' | 'completed';
  current_inning: number;
  current_half: 'top' | 'bottom';
  outs: number;
  balls: number;
  strikes: number;
  base_1b_player_id?: string | null;
  base_2b_player_id?: string | null;
  base_3b_player_id?: string | null;
  away_score: number;
  home_score: number;
  away_batter_idx: number;
  home_batter_idx: number;
  winning_team?: string | null;
  created_at: string;
  completed_at?: string | null;
}

export interface GamePlayer {
  id: string;
  game_id: string;
  user_id?: string | null;
  team_side: 'away' | 'home';
  player_name: string;
  jersey_number: string;
  position: string;
  role_type: 'batter' | 'pitcher' | 'two_way';
  batting_order?: number | null;
  is_starter: number;
  is_active: number;
  sub_in_inning: number;
  sub_out_inning?: number | null;
  replaced_player_id?: string | null;
  batting?: {
    pa: number;
    ab: number;
    h: number;
    b2: number;
    b3: number;
    hr: number;
    rbi: number;
    r: number;
    bb: number;
    hbp: number;
    so: number;
    sb: number;
    cs: number;
  };
  pitching?: {
    ipOuts: number;
    pitchesThrown: number;
    strikesThrown: number;
    hitsAllowed: number;
    so: number;
    bb: number;
    runsAllowed: number;
    er: number;
  };
  fielding?: {
    po: number;
    a: number;
    e: number;
    dp: number;
    fo: number;
    go: number;
  };
}

export interface PlayerStatSeason {
  id: string;
  user_id: string;
  season_year: number;
  games_played: number;
  pa: number;
  ab: number;
  h: number;
  b2: number;
  b3: number;
  hr: number;
  rbi: number;
  r: number;
  bb: number;
  hbp: number;
  so: number;
  sb: number;
  cs: number;
  sh: number;
  sf: number;
  roe: number;
  fc: number;
  gidp: number;
  avg: number;
  obp: number;
  slg: number;
  ops: number;
  ip_outs: number;
  pitches_thrown: number;
  wins: number;
  losses: number;
  saves: number;
  holds: number;
  hits_allowed: number;
  so_pitching: number;
  bb_allowed: number;
  hbp_allowed: number;
  runs_allowed: number;
  er: number;
  wp: number;
  era: number;
  whip: number;
  fielding_innings: number;
  po: number;
  a: number;
  e: number;
  dp: number;
  fo_fielding: number;
  go_fielding: number;
  tc: number;
  fpct: number;
}

export interface TrainingExercise {
  id: string;
  name: string;
  category: string;
  goal: string;
  method: string;
  setsAndReps: string;
  durationMinutes: number;
  intensity: string;
  restSeconds: number;
  expectedEffect: string;
  caution: string;
}

export interface TrainingProgram {
  id: string;
  user_id: string;
  title: string;
  target_category: string;
  reliability_note: string;
  analysis_summary: {
    strengths: string[];
    areasToImprove: string[];
    physicalAndInjuryGuidance: string;
    recommendedWeeklyFrequency: string;
  };
  exercises: TrainingExercise[];
  created_at: string;
}

export interface Team {
  id: string;
  name: string;
  description: string;
  region: string;
  invite_code: string;
  created_by: string;
  my_role: 'manager' | 'player';
  my_permissions: Record<string, boolean>;
  members: Array<{
    id: string;
    user_id: string;
    role: 'manager' | 'player';
    permissions: Record<string, boolean>;
    nickname: string;
    name: string;
    email: string;
    primary_position?: string;
    joined_at: string;
  }>;
}

export type AppScreen =
  | 'home'
  | 'live-game'
  | 'past-games'
  | 'my-stats'
  | 'ai-training'
  | 'ranking'
  | 'settings';
