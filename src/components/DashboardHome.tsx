import React from 'react';
import {
  Activity,
  Award,
  BarChart3,
  History,
  Play,
  Settings,
  Trophy,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import type { AppScreen, Game, PlayerProfile, RankingStatus, User } from '../types';

interface DashboardHomeProps {
  user: User;
  profile: PlayerProfile | null;
  ranking: RankingStatus;
  recentGames: Game[];
  onNavigate: (screen: AppScreen) => void;
  onOpenNewGame: () => void;
  onOpenGame: (gameId: string) => void;
}

export function DashboardHome({
  user,
  profile,
  ranking,
  recentGames,
  onNavigate,
  onOpenNewGame,
  onOpenGame,
}: DashboardHomeProps) {
  const { tr, posLabel, handLabel } = useI18n();
  const activeGame = recentGames.find((g) => g.status === 'in_progress');
  const lastCompleted = recentGames.find((g) => g.status === 'completed');

  const menuCards = [
    {
      id: 'start-game',
      title: tr('경기 시작', 'New Game'),
      desc: tr(
        '새 경기 생성, 라인업 등록 및 실시간 야구장 다이아몬드 기록',
        'Create a new game, set your lineup, and score live on the diamond'
      ),
      icon: Play,
      accent: true,
      action: onOpenNewGame,
    },
    {
      id: 'past-games',
      title: tr('이전 경기 결과', 'Past Games'),
      desc: tr(
        '진행한 경기의 이닝별 점수표, 박스스코어 및 상세 기록 조회',
        'Review inning-by-inning linescores, box scores, and play logs'
      ),
      icon: History,
      accent: false,
      action: () => onNavigate('past-games'),
    },
    {
      id: 'my-stats',
      title: tr('내 스탯', 'My Stats'),
      desc: tr(
        '타격·투수·수비 누적 지표, 시즌 성장 그래프 및 AI 맞춤 훈련',
        'Career batting, pitching & fielding stats, charts, and AI training'
      ),
      icon: BarChart3,
      accent: false,
      action: () => onNavigate('my-stats'),
    },
    {
      id: 'ranking',
      title: tr('랭킹', 'Ranking'),
      desc: tr(
        '훈련 포인트 실시간 순위 및 시즌별 포인트 확인',
        'Live training points leaderboard and public player profiles'
      ),
      icon: Trophy,
      accent: false,
      action: () => onNavigate('ranking'),
    },
    {
      id: 'settings',
      title: tr('설정', 'Settings'),
      desc: tr(
        '개인정보, 다크/라이트 모드, 팀 생성·초대 및 권한 관리',
        'Account preferences, privacy scope, language, and team permissions'
      ),
      icon: Settings,
      accent: false,
      action: () => onNavigate('settings'),
    },
  ];

  return (
    <div className="space-y-8">
      {/* Player Summary Banner */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>{profile?.primary_position ? posLabel(profile.primary_position) : tr('포지션 미설정', 'Position Unset')}</span>
              <span aria-hidden="true">·</span>
              <span>{handLabel(profile?.throw_bat_hand || '우투우타')}</span>
              {profile?.baseball_experience && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{profile.baseball_experience}</span>
                </>
              )}
            </div>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
              {tr(`${user.nickname} 선수, 오늘도 플레이볼`, `Play Ball, ${user.nickname}`)}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              {profile?.current_goal
                ? `${tr('현재 목표', 'Current Goal')}: ${profile.current_goal}`
                : tr(
                    '실시간 경기 기록을 쌓고 AI 맞춤형 훈련으로 경기력을 끌어올리세요.',
                    'Log live games and sharpen your performance with personalized AI coaching.'
                  )}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-6 pt-4 lg:pt-0 border-t lg:border-t-0 border-slate-200 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{tr('대표 포지션', 'Primary Position')}</p>
              <p className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {profile?.primary_position ? posLabel(profile.primary_position) : tr('미지정', 'Unassigned')}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{tr('보유 훈련 포인트', 'Training Points')}</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {ranking.total_points.toLocaleString()} P
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">{tr('최근 경기', 'Recent Game')}</p>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {lastCompleted
                  ? `${lastCompleted.away_team_name} ${lastCompleted.away_score}:${lastCompleted.home_score} ${lastCompleted.home_team_name}`
                  : activeGame
                  ? tr(`진행 중 (${activeGame.current_inning}회)`, `In Progress (Inn ${activeGame.current_inning})`)
                  : tr('기록된 경기 없음', 'No games yet')}
              </p>
            </div>
          </div>
        </div>

        {activeGame && (
          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3 text-sm">
              <Activity className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {tr('진행 중인 경기', 'Active Game')}: {activeGame.away_team_name} vs {activeGame.home_team_name}
                </span>
                <span className="ml-2 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {tr(
                    `${activeGame.current_inning}회${activeGame.current_half === 'top' ? '초' : '말'}`,
                    `${activeGame.current_half === 'top' ? 'Top' : 'Bot'} ${activeGame.current_inning}`
                  )}{' '}
                  · {activeGame.away_score}:{activeGame.home_score}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenGame(activeGame.id)}
              className="px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold whitespace-nowrap shrink-0"
            >
              {tr('경기 기록 이어하기', 'Resume Scoring')}
            </button>
          </div>
        )}
      </section>

      {/* 5 Main Menu Grid */}
      <section>
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 mb-4">
          {tr('주요 메뉴', 'Main Menu')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {menuCards.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.action}
                className={`group text-left rounded-xl border p-6 transition-all min-h-[140px] flex flex-col justify-between ${
                  item.accent
                    ? 'border-emerald-700 bg-emerald-700 hover:bg-emerald-800 text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400 dark:hover:border-slate-600 text-slate-900 dark:text-slate-100'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div
                    className={`w-11 h-11 rounded-lg flex items-center justify-center ${
                      item.accent
                        ? 'bg-white/15 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      item.accent ? 'text-emerald-100' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                    }`}
                  >
                    {tr('열기 →', 'Open →')}
                  </span>
                </div>
                <div className="mt-5">
                  <h3 className="font-display text-lg font-bold">{item.title}</h3>
                  <p
                    className={`mt-1 text-xs leading-relaxed ${
                      item.accent ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.desc}
                  </p>
                </div>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => onNavigate('ai-training')}
            className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400 dark:hover:border-slate-600 p-6 transition-all min-h-[140px] flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <div className="w-11 h-11 rounded-lg flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-amber-600 dark:text-amber-400">
                <Award className="w-5 h-5" />
              </div>
              <span className="text-xs font-medium text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300">
                {tr('열기 →', 'Open →')}
              </span>
            </div>
            <div className="mt-5">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {tr('AI 맞춤형 훈련', 'AI Personalized Training')}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {tr(
                  '경기 데이터와 신체·부상 이력을 분석한 맞춤 훈련 코칭 및 포인트 획득',
                  'Custom baseball drills, growth graphs, and training point rewards'
                )}
              </p>
            </div>
          </button>
        </div>
      </section>
    </div>
  );
}
