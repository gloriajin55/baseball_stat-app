import React, { useEffect, useState } from 'react';
import { apiRequest, formatIp, formatRate } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { TrendLineChart, BarComparisonChart } from './SvgCharts';
import type { PlayerProfile, PlayerStatSeason, User } from '../types';
import { Brain, Calendar, TrendingUp } from 'lucide-react';

interface MyStatsViewProps {
  user: User;
  profile: PlayerProfile | null;
  onOpenAiTraining: () => void;
}

export function MyStatsView({ user, profile, onOpenAiTraining }: MyStatsViewProps) {
  const { tr, posLabel, handLabel } = useI18n();
  const [statsByYear, setStatsByYear] = useState<PlayerStatSeason[]>([]);
  const [totalTrainings, setTotalTrainings] = useState(0);
  const [selectedYear, setSelectedYear] = useState<number | 'all'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [gameSeries, setGameSeries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadAll = async () => {
      setLoading(true);
      try {
        const [stRes, seriesRes] = await Promise.all([
          apiRequest<{ statsByYear: PlayerStatSeason[]; totalTrainings: number }>('/api/stats/me'),
          apiRequest<{ series: any[] }>(
            `/api/stats/game-series?startDate=${encodeURIComponent(startDate || '1900-01-01')}&endDate=${encodeURIComponent(
              endDate || '2999-12-31'
            )}`
          ),
        ]);
        setStatsByYear(stRes.statsByYear || []);
        setTotalTrainings(stRes.totalTrainings || 0);
        setGameSeries(seriesRes.series || []);
      } catch {
        // handled by empty states
      } finally {
        setLoading(false);
      }
    };
    loadAll();
  }, [startDate, endDate]);

  const currentYear = new Date().getFullYear();
  const age = profile ? currentYear - profile.birth_year : null;

  // Aggregate or filter selected season
  const activeStats =
    selectedYear === 'all'
      ? statsByYear.reduce(
          (acc, s) => {
            acc.games_played += s.games_played;
            acc.pa += s.pa;
            acc.ab += s.ab;
            acc.h += s.h;
            acc.b2 += s.b2;
            acc.b3 += s.b3;
            acc.hr += s.hr;
            acc.rbi += s.rbi;
            acc.r += s.r;
            acc.bb += s.bb;
            acc.hbp += s.hbp;
            acc.so += s.so;
            acc.sb += s.sb;
            acc.cs += s.cs;
            acc.sh += s.sh;
            acc.sf += s.sf;
            acc.ip_outs += s.ip_outs;
            acc.pitches_thrown += s.pitches_thrown;
            acc.wins += s.wins;
            acc.losses += s.losses;
            acc.saves += s.saves;
            acc.holds += s.holds;
            acc.hits_allowed += s.hits_allowed;
            acc.so_pitching += s.so_pitching;
            acc.bb_allowed += s.bb_allowed;
            acc.hbp_allowed += s.hbp_allowed;
            acc.runs_allowed += s.runs_allowed;
            acc.er += s.er;
            acc.fielding_innings += s.fielding_innings;
            acc.po += s.po;
            acc.a += s.a;
            acc.e += s.e;
            acc.dp += s.dp;
            acc.fo_fielding += s.fo_fielding;
            acc.go_fielding += s.go_fielding;
            return acc;
          },
          {
            games_played: 0,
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
            fielding_innings: 0,
            po: 0,
            a: 0,
            e: 0,
            dp: 0,
            fo_fielding: 0,
            go_fielding: 0,
          }
        )
      : statsByYear.find((s) => s.season_year === selectedYear) || null;

  const singles = activeStats ? activeStats.h - activeStats.b2 - activeStats.b3 - activeStats.hr : 0;
  const tb = activeStats ? singles + activeStats.b2 * 2 + activeStats.b3 * 3 + activeStats.hr * 4 : 0;
  const avg = activeStats && activeStats.ab > 0 ? activeStats.h / activeStats.ab : 0;
  const obpDen = activeStats ? activeStats.ab + activeStats.bb + activeStats.hbp + activeStats.sf : 0;
  const obp = activeStats && obpDen > 0 ? (activeStats.h + activeStats.bb + activeStats.hbp) / obpDen : 0;
  const slg = activeStats && activeStats.ab > 0 ? tb / activeStats.ab : 0;
  const ops = obp + slg;
  const era = activeStats && activeStats.ip_outs > 0 ? (activeStats.er * 27) / activeStats.ip_outs : 0;
  const whip =
    activeStats && activeStats.ip_outs > 0
      ? ((activeStats.bb_allowed + activeStats.hits_allowed) * 3) / activeStats.ip_outs
      : 0;
  const tc = activeStats ? activeStats.po + activeStats.a + activeStats.e : 0;
  const fpct = tc > 0 && activeStats ? (activeStats.po + activeStats.a) / tc : 0;

  // Season-over-season comparison (if >= 2 calendar years exist)
  const latestSeason = statsByYear.length >= 2 ? statsByYear[statsByYear.length - 1] : null;
  const prevSeason = statsByYear.length >= 2 ? statsByYear[statsByYear.length - 2] : null;

  return (
    <div className="space-y-8">
      {/* Header + AI Training CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            {tr('내 스탯 및 커리어 분석', 'My Stats & Career Analytics')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {tr(
              '실제 경기 기록만을 기반으로 KBO 공식 기준에 따라 자동 산출된 개인 통계입니다.',
              'Personal statistics calculated automatically from official game records using KBO standards.'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAiTraining}
          className="inline-flex items-center justify-center gap-2 px-5 h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold whitespace-nowrap shrink-0"
        >
          <Brain className="w-4 h-4" />
          {tr('AI 훈련', 'AI Training')}
        </button>
      </div>

      {/* 6-1. Player Basic Info Card */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-5">
          <div>
            <p className="text-xs text-slate-500">{tr('선수 (닉네임)', 'Player (Nickname)')}</p>
            <p className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
              {user.name} ({user.nickname})
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{tr('나이 / 신체', 'Age / Body')}</p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
              {age ? `${age}${tr('세', 'y')}` : '-'} · {profile ? `${profile.height_cm}cm / ${profile.weight_kg}kg` : '-'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{tr('주 포지션 / 투타', 'Pos / Hand')}</p>
            <p className="mt-1 text-sm font-semibold">
              {profile?.primary_position ? posLabel(profile.primary_position) : '-'} ·{' '}
              {handLabel(profile?.throw_bat_hand)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{tr('야구 경력', 'Experience')}</p>
            <p className="mt-1 text-sm font-semibold">
              {profile?.baseball_experience || tr('미입력', 'Not set')}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{tr('출전 경기 / 타석 / 이닝', 'GP / PA / IP')}</p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
              {activeStats?.games_played ?? 0}
              {tr('경기', 'G')} · {activeStats?.pa ?? 0}PA ·{' '}
              {activeStats ? formatIp(activeStats.ip_outs) : '0.0'}IP
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{tr('총 훈련 횟수', 'Total Workouts')}</p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {totalTrainings}
              {tr('회', '')}
            </p>
          </div>
        </div>
      </section>

      {/* Season Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setSelectedYear('all')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
              selectedYear === 'all'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {tr('통산 전체', 'Career Total')}
          </button>
          {statsByYear.map((s) => (
            <button
              key={s.season_year}
              type="button"
              onClick={() => setSelectedYear(s.season_year)}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold ${
                selectedYear === s.season_year
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {s.season_year}
              {tr('시즌', '')}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Calendar className="w-4 h-4 text-slate-400" />
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
          />
          <span>~</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
          />
        </div>
      </div>

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">
          {tr('스탯을 계산하는 중...', 'Calculating stats...')}
        </div>
      ) : (
        <>
          {/* 6-2. Batting Stats */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {tr('타격 스탯 (KBO 공식 기준)', 'Batting Stats')}
              </h2>
              <div className="flex items-center gap-4 font-mono text-sm tabular-nums">
                <span>
                  AVG <strong>{activeStats && activeStats.ab > 0 ? formatRate(avg) : '—'}</strong>
                </span>
                <span>
                  OBP <strong>{activeStats && obpDen > 0 ? formatRate(obp) : '—'}</strong>
                </span>
                <span>
                  SLG <strong>{activeStats && activeStats.ab > 0 ? formatRate(slg) : '—'}</strong>
                </span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  OPS <strong>{activeStats && activeStats.ab > 0 ? formatRate(ops) : '—'}</strong>
                </span>
              </div>
            </div>

            <table className="w-full text-xs font-mono tabular-nums">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 px-2 text-right">PA</th>
                  <th className="py-2 px-2 text-right">AB</th>
                  <th className="py-2 px-2 text-right">H</th>
                  <th className="py-2 px-2 text-right">2B</th>
                  <th className="py-2 px-2 text-right">3B</th>
                  <th className="py-2 px-2 text-right">HR</th>
                  <th className="py-2 px-2 text-right">RBI</th>
                  <th className="py-2 px-2 text-right">R</th>
                  <th className="py-2 px-2 text-right">BB</th>
                  <th className="py-2 px-2 text-right">SO</th>
                  <th className="py-2 px-2 text-right">SB</th>
                  <th className="py-2 px-2 text-right">CS</th>
                  <th className="py-2 px-2 text-right">SH</th>
                  <th className="py-2 px-2 text-right">SF</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="py-2.5 px-2 text-right">{activeStats?.pa ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.ab ?? 0}</td>
                  <td className="py-2.5 px-2 text-right font-bold">{activeStats?.h ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.b2 ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.b3 ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.hr ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.rbi ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.r ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.bb ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.so ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.sb ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.cs ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.sh ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.sf ?? 0}</td>
                </tr>
              </tbody>
            </table>
          </section>

          {/* 6-3. Pitching Stats */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {tr('투수 스탯', 'Pitching Stats')}
              </h2>
              <div className="flex items-center gap-4 font-mono text-sm tabular-nums">
                <span>
                  ERA <strong>{activeStats && activeStats.ip_outs > 0 ? era.toFixed(2) : '—'}</strong>
                </span>
                <span>
                  WHIP <strong>{activeStats && activeStats.ip_outs > 0 ? whip.toFixed(2) : '—'}</strong>
                </span>
              </div>
            </div>

            <table className="w-full text-xs font-mono tabular-nums">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 px-2 text-right">IP</th>
                  <th className="py-2 px-2 text-right">{tr('투구수', 'NP')}</th>
                  <th className="py-2 px-2 text-right">W</th>
                  <th className="py-2 px-2 text-right">L</th>
                  <th className="py-2 px-2 text-right">SV</th>
                  <th className="py-2 px-2 text-right">HLD</th>
                  <th className="py-2 px-2 text-right">H</th>
                  <th className="py-2 px-2 text-right">SO</th>
                  <th className="py-2 px-2 text-right">BB</th>
                  <th className="py-2 px-2 text-right">HBP</th>
                  <th className="py-2 px-2 text-right">R</th>
                  <th className="py-2 px-2 text-right">ER</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="py-2.5 px-2 text-right">{formatIp(activeStats?.ip_outs ?? 0)}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.pitches_thrown ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.wins ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.losses ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.saves ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.holds ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.hits_allowed ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.so_pitching ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.bb_allowed ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.hbp_allowed ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.runs_allowed ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.er ?? 0}</td>
                </tr>
              </tbody>
            </table>
          </section>

          {/* 6-4. Fielding Stats */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {tr('수비 스탯', 'Fielding Stats')}
              </h2>
              <span className="font-mono text-sm tabular-nums">
                FPCT <strong>{tc > 0 ? formatRate(fpct) : '—'}</strong>
              </span>
            </div>

            <table className="w-full text-xs font-mono tabular-nums">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 px-2 text-right">{tr('수비 이닝', 'Inn')}</th>
                  <th className="py-2 px-2 text-right">{tr('자살(PO)', 'PO')}</th>
                  <th className="py-2 px-2 text-right">{tr('보살(A)', 'A')}</th>
                  <th className="py-2 px-2 text-right">{tr('실책(E)', 'E')}</th>
                  <th className="py-2 px-2 text-right">{tr('병살(DP)', 'DP')}</th>
                  <th className="py-2 px-2 text-right">{tr('수비기회(TC)', 'TC')}</th>
                  <th className="py-2 px-2 text-right">{tr('뜬공 처리', 'FO')}</th>
                  <th className="py-2 px-2 text-right">{tr('땅볼 처리', 'GO')}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="py-2.5 px-2 text-right">{activeStats?.fielding_innings ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.po ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.a ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.e ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.dp ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{tc}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.fo_fielding ?? 0}</td>
                  <td className="py-2.5 px-2 text-right">{activeStats?.go_fielding ?? 0}</td>
                </tr>
              </tbody>
            </table>
          </section>

          {/* Season-over-Season Comparison */}
          {latestSeason && prevSeason && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                <h2 className="font-display text-base font-bold">
                  {tr('시즌 비교', 'Season Comparison')} ({prevSeason.season_year} vs {latestSeason.season_year})
                </h2>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono tabular-nums">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950">
                  <p className="font-sans text-slate-500">{tr('타율 변화', 'AVG Change')}</p>
                  <p className="mt-1 text-base font-bold">
                    {formatRate(latestSeason.avg)} ({latestSeason.avg >= prevSeason.avg ? '+' : ''}
                    {(latestSeason.avg - prevSeason.avg).toFixed(3)})
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950">
                  <p className="font-sans text-slate-500">{tr('OPS 변화', 'OPS Change')}</p>
                  <p className="mt-1 text-base font-bold">
                    {formatRate(latestSeason.ops)} ({latestSeason.ops >= prevSeason.ops ? '+' : ''}
                    {(latestSeason.ops - prevSeason.ops).toFixed(3)})
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950">
                  <p className="font-sans text-slate-500">{tr('ERA 변화', 'ERA Change')}</p>
                  <p className="mt-1 text-base font-bold">
                    {latestSeason.era.toFixed(2)} ({latestSeason.era >= prevSeason.era ? '+' : ''}
                    {(latestSeason.era - prevSeason.era).toFixed(2)})
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950">
                  <p className="font-sans text-slate-500">{tr('수비율 변화', 'FPCT Change')}</p>
                  <p className="mt-1 text-base font-bold">
                    {formatRate(latestSeason.fpct)} ({latestSeason.fpct >= prevSeason.fpct ? '+' : ''}
                    {(latestSeason.fpct - prevSeason.fpct).toFixed(3)})
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* 6-5. Growth Visualization Charts */}
          <section className="space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              {tr('성장 과정 시각화 (시즌별 · 경기별 추이)', 'Growth Visualization (By Season & Game)')}
            </h2>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <TrendLineChart
                title={tr('시즌별 타율(AVG) 변화', 'Season Batting Average (AVG)')}
                data={statsByYear.map((s) => ({ label: String(s.season_year), value: s.avg }))}
                color="#16a34a"
                decimals={3}
              />
              <TrendLineChart
                title={tr('시즌별 OPS 변화', 'Season OPS')}
                data={statsByYear.map((s) => ({ label: String(s.season_year), value: s.ops }))}
                color="#0284c7"
                decimals={3}
              />
              <TrendLineChart
                title={tr('시즌별 투수 평균자책점(ERA) 변화', 'Season Pitching ERA')}
                data={statsByYear.map((s) => ({ label: String(s.season_year), value: s.era }))}
                color="#dc2626"
                decimals={2}
              />
              <BarComparisonChart
                title={tr('시즌별 탈삼진(투수) 및 도루(타자) 변화', 'Season Strikeouts (P) + Steals')}
                data={statsByYear.map((s) => ({
                  label: String(s.season_year),
                  value: s.so_pitching + s.sb,
                }))}
                color="#d97706"
                decimals={0}
              />
              <TrendLineChart
                title={tr('경기별 타율 추이', 'Game-by-Game AVG')}
                data={gameSeries.map((g) => ({ label: g.date.slice(5), value: g.avg }))}
                color="#15803d"
                decimals={3}
              />
              <TrendLineChart
                title={tr('경기별 수비율(FPCT) 변화', 'Game-by-Game FPCT')}
                data={gameSeries.map((g) => ({ label: g.date.slice(5), value: g.fpct }))}
                color="#4f46e5"
                decimals={3}
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
