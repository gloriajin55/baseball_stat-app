import React, { useEffect, useState } from 'react';
import { apiRequest, formatRate } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { TrendLineChart } from './SvgCharts';
import type { RankingStatus, User } from '../types';
import { Lock, Trophy, UserCheck, UserX, X } from 'lucide-react';

interface RankingViewProps {
  currentUser: User;
  onRankingUpdated: (r: RankingStatus) => void;
}

export function RankingView({ currentUser, onRankingUpdated }: RankingViewProps) {
  const { lang, tr, posLabel, handLabel, genderLabel, categoryLabel, intensityLabel } = useI18n();
  const [period, setPeriod] = useState<'total' | 'annual' | 'monthly'>('total');
  const [rankings, setRankings] = useState<any[]>([]);
  const [myStatus, setMyStatus] = useState<RankingStatus | null>(null);
  const [myRankEntry, setMyRankEntry] = useState<any>(null);

  const [showConsentModal, setShowConsentModal] = useState(false);
  const [submittingConsent, setSubmittingConsent] = useState(false);
  const [selectedPlayerDetail, setSelectedPlayerDetail] = useState<any>(null);
  const [loadingPlayer, setLoadingPlayer] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const loadRankings = async (p = period) => {
    setLoading(true);
    try {
      const res = await apiRequest<any>(`/api/rankings?period=${p}`);
      setRankings(res.rankings || []);
      setMyStatus(res.myStatus || null);
      setMyRankEntry(res.myRankEntry || null);
      if (res.myStatus) onRankingUpdated(res.myStatus);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRankings(period);
  }, [period]);

  const handleOpenPlayerDetail = async (targetUserId: string) => {
    setError('');
    setLoadingPlayer(true);
    try {
      const res = await apiRequest<any>(`/api/rankings/player/${targetUserId}?language=${lang}`);
      setSelectedPlayerDetail(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoadingPlayer(false);
    }
  };

  const handleConfirmParticipation = async () => {
    setError('');
    setInfoMsg('');
    setSubmittingConsent(true);
    try {
      const res = await apiRequest<{ ranking: RankingStatus }>('/api/rankings/participate', {
        method: 'POST',
        body: JSON.stringify({ participate: true, consentAccepted: true }),
      });
      setMyStatus(res.ranking);
      onRankingUpdated(res.ranking);
      setShowConsentModal(false);
      setInfoMsg(
        tr(
          '정보 저장에 동의하여 훈련 포인트 랭킹에 등록되었습니다.',
          'Consent accepted. You are now registered on the training points leaderboard.'
        )
      );
      await loadRankings(period);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmittingConsent(false);
    }
  };

  const handleDeclineParticipation = () => {
    setShowConsentModal(false);
    setError('');
    setInfoMsg(
      tr(
        '동의하지 않아 랭킹에 참여되지 않았습니다.',
        'Declined. You were not added to the ranking leaderboard.'
      )
    );
  };

  const handleLeaveRanking = async () => {
    setError('');
    setInfoMsg('');
    try {
      const res = await apiRequest<{ ranking: RankingStatus }>('/api/rankings/participate', {
        method: 'POST',
        body: JSON.stringify({ participate: false }),
      });
      setMyStatus(res.ranking);
      onRankingUpdated(res.ranking);
      setInfoMsg(
        tr(
          '랭킹 참여를 중단했습니다. 개인 경기 및 훈련 기록은 계속 안전하게 저장됩니다.',
          'Left the ranking leaderboard. Your personal game and training logs remain safely saved.'
        )
      );
      await loadRankings(period);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const isParticipating = Boolean(myStatus?.is_participating);

  const summarizePublicInfo = (row: any) => {
    const parts: string[] = [];
    if (row.publicStats) {
      parts.push(
        `AVG ${formatRate(Number(row.publicStats.avg || 0))} · OPS ${formatRate(Number(row.publicStats.ops || 0))}`
      );
    }
    if (row.publicGamesCount !== null && row.publicGamesCount !== undefined) {
      parts.push(tr(`${row.publicGamesCount}경기`, `${row.publicGamesCount} GP`));
    }
    if (row.publicTrainingSummary) {
      parts.push(
        tr(
          `훈련 ${row.publicTrainingSummary.count}회`,
          `${row.publicTrainingSummary.count} workouts`
        )
      );
    }
    if (row.publicAiSummary) {
      parts.push(tr('AI 분석 공개', 'AI Coach'));
    }
    return parts.length > 0 ? parts.join(' · ') : tr('비공개', 'Private');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            {tr('훈련 포인트 실시간 랭킹', 'Training Points Live Ranking')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {tr(
              '훈련 프로그램 완수 포인트 순위입니다. 설정에서 공개로 허용한 항목만 랭킹에 반영되며, 선수 이름을 클릭하면 공개된 정보를 볼 수 있습니다.',
              'Ranked by completed training points. Only items set to public in Settings appear on the leaderboard; click any player name to view their public profile.'
            )}
          </p>
        </div>

        {isParticipating && (
          <button
            type="button"
            onClick={handleLeaveRanking}
            className="inline-flex items-center gap-1.5 px-4 h-10 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <UserX className="w-4 h-4" />
            {tr('랭킹 참여 중단', 'Leave Ranking')}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {infoMsg && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
          {infoMsg}
        </div>
      )}

      {/* Opt-In Gate if not participating */}
      {!loading && !isParticipating && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
          <Trophy className="w-10 h-10 text-amber-500 mx-auto" />
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            {tr('훈련 포인트 랭킹에 참여하시겠습니까?', 'Join the Training Points Ranking?')}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
            {tr(
              '랭킹은 자발적으로 참가를 선택한 선수에 한해 닉네임, 공개 설정된 정보 및 훈련 포인트가 표시됩니다. 참여하지 않아도 개인 경기·훈련 기록은 모두 정상 저장됩니다.',
              'Only players who opt in are listed with their nickname, chosen public fields, and training points. All personal game and training logs remain saved even if you do not join.'
            )}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setShowConsentModal(true)}
              className="inline-flex items-center gap-2 px-6 h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <UserCheck className="w-4 h-4" />
              {tr('랭킹 참여', 'Join Ranking')}
            </button>
          </div>
        </section>
      )}

      {/* My Summary */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center gap-6 sm:gap-10">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{tr('내 현재 순위', 'My Current Rank')}</p>
          <p className="font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {myRankEntry
              ? `${myRankEntry.rank}${tr('위', '')}`
              : isParticipating
              ? tr('산정 중', 'Pending')
              : tr('미참여', 'Not Joined')}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{tr('올해 포인트', 'Annual Points')}</p>
          <p className="font-mono text-xl font-bold tabular-nums">
            {(myStatus?.annual_points ?? 0).toLocaleString()} P
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{tr('이번 달 포인트', 'Monthly Points')}</p>
          <p className="font-mono text-xl font-bold tabular-nums">
            {(myStatus?.monthly_points ?? 0).toLocaleString()} P
          </p>
        </div>
      </section>

      {/* Period Tabs + Leaderboard Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 w-fit">
          {[
            ['total', tr('전체 누적', 'All-Time')],
            ['annual', tr('연간 포인트', 'Annual')],
            ['monthly', tr('월간 포인트', 'Monthly')],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPeriod(key as any)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold ${
                period === key
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <th className="py-2.5 px-3 text-left">{tr('순위', 'Rank')}</th>
                <th className="py-2.5 px-3 text-left">{tr('선수 (클릭하여 열람)', 'Player (Click to View)')}</th>
                <th className="py-2.5 px-3 text-left">{tr('대표 포지션', 'Position')}</th>
                <th className="py-2.5 px-3 text-left">{tr('공개 정보 반영', 'Public Info')}</th>
                <th className="py-2.5 px-3 text-right">{tr('올해 포인트', 'Annual')}</th>
                <th className="py-2.5 px-3 text-right">{tr('이번 달 포인트', 'Monthly')}</th>
                <th className="py-2.5 px-3 text-right">{tr('누적 포인트', 'Total')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rankings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                    {tr('현재 랭킹에 참가한 선수가 없습니다.', 'No players have joined the leaderboard yet.')}
                  </td>
                </tr>
              ) : (
                rankings.map((row) => {
                  const isMe = row.user_id === currentUser.id;
                  return (
                    <tr
                      key={row.user_id}
                      className={isMe ? 'bg-emerald-50/70 dark:bg-emerald-950/30 font-semibold' : ''}
                    >
                      <td className="py-3 px-3 font-mono tabular-nums font-bold">
                        {row.rank}
                        {tr('위', '')}
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => handleOpenPlayerDetail(row.user_id)}
                          className="text-left font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          {row.nickname}
                        </button>
                        {isMe && (
                          <span className="ml-2 text-xs text-emerald-700 dark:text-emerald-400">
                            {tr('(나)', '(You)')}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-400">
                        {row.position ? posLabel(row.position) : tr('비공개', 'Private')}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-500 dark:text-slate-400 font-mono">
                        {summarizePublicInfo(row)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {row.annual_points.toLocaleString()} P
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {row.monthly_points.toLocaleString()} P
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-bold">
                        {row.total_points.toLocaleString()} P
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Ranking Participation Consent Modal */}
      {showConsentModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-xl">
            <div className="space-y-2">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {tr('랭킹 참여 동의', 'Ranking Participation Consent')}
              </h3>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                {tr('정보가 저장됩니다. 동의하십니까?', 'Your information will be saved. Do you agree?')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {tr(
                  '동의를 선택하면 닉네임, 훈련 포인트 및 정보 공개 설정에서 허용한 항목이 랭킹에 등록·저장됩니다. 동의하지 않으면 랭킹에 참여되지 않습니다.',
                  'If you agree, your nickname, training points, and any info set to public in Settings will be saved to the ranking. If you decline, you will not participate.'
                )}
              </p>
            </div>
            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={submittingConsent}
                onClick={handleDeclineParticipation}
                className="px-4 h-10 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {tr('동의 안함', 'Decline')}
              </button>
              <button
                type="button"
                disabled={submittingConsent}
                onClick={handleConfirmParticipation}
                className="px-5 h-10 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {submittingConsent ? tr('처리 중...', 'Processing...') : tr('동의', 'Agree')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Player Public Profile Modal (Clicked from Ranking) */}
      {(loadingPlayer || selectedPlayerDetail) && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-2xl my-8 max-h-[88vh] overflow-y-auto">
            {loadingPlayer ? (
              <div className="py-12 text-center text-sm text-slate-500">
                {tr('선수 공개 정보를 불러오는 중...', 'Loading player public info...')}
              </div>
            ) : (
              selectedPlayerDetail && (
                <>
                  <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                        {tr('랭킹 선수 공개 프로필', 'Ranked Player Public Profile')}
                      </p>
                      <h3 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                        {selectedPlayerDetail.player.nickname}
                      </h3>
                      <p className="text-xs font-mono text-slate-500 mt-1 tabular-nums">
                        {tr('누적', 'Total')} {selectedPlayerDetail.player.total_points.toLocaleString()}P ·{' '}
                        {tr('연간', 'Annual')} {selectedPlayerDetail.player.annual_points.toLocaleString()}P ·{' '}
                        {tr('월간', 'Monthly')} {selectedPlayerDetail.player.monthly_points.toLocaleString()}P
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPlayerDetail(null)}
                      aria-label={tr('닫기', 'Close')}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="space-y-4 text-xs">
                    {/* 1. Physical */}
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 space-y-1.5">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {tr('기본 신체 · 포지션 정보', 'Physical & Position Info')}
                      </p>
                      {selectedPlayerDetail.privacy?.physical ? (
                        selectedPlayerDetail.physical ? (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-slate-700 dark:text-slate-300 pt-1">
                            <div>
                              <span className="text-slate-400">{tr('포지션', 'Position')}:</span>{' '}
                              <strong>{posLabel(selectedPlayerDetail.physical.primary_position)}</strong>
                            </div>
                            <div>
                              <span className="text-slate-400">{tr('신체', 'Body')}:</span>{' '}
                              <span className="font-mono">
                                {selectedPlayerDetail.physical.height_cm}cm / {selectedPlayerDetail.physical.weight_kg}kg
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400">{tr('출생/성별', 'Birth/Gender')}:</span>{' '}
                              {selectedPlayerDetail.physical.birth_year} ·{' '}
                              {genderLabel(selectedPlayerDetail.physical.gender)}
                            </div>
                            <div>
                              <span className="text-slate-400">{tr('투타', 'Hand')}:</span>{' '}
                              {handLabel(selectedPlayerDetail.physical.throw_bat_hand)}
                            </div>
                            <div>
                              <span className="text-slate-400">{tr('경력', 'Exp')}:</span>{' '}
                              {selectedPlayerDetail.physical.baseball_experience || '-'}
                            </div>
                            <div>
                              <span className="text-slate-400">{tr('목표', 'Goal')}:</span>{' '}
                              {selectedPlayerDetail.physical.current_goal || '-'}
                            </div>
                          </div>
                        ) : (
                          <p className="text-slate-500">{tr('등록된 신체 정보 없음', 'No profile info saved')}</p>
                        )
                      ) : (
                        <p className="text-slate-400 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5" />
                          {tr('비공개 설정됨', 'Set to Private')}
                        </p>
                      )}
                    </div>

                    {/* 2. Stats */}
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 space-y-1.5">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {tr('누적 타격 · 투수 · 수비 스탯', 'Season Stats')}
                      </p>
                      {selectedPlayerDetail.privacy?.stats ? (
                        selectedPlayerDetail.stats?.length > 0 ? (
                          <div className="space-y-1.5 pt-1">
                            {selectedPlayerDetail.stats.map((st: any) => (
                              <p key={st.season_year} className="font-mono text-slate-700 dark:text-slate-300">
                                {st.season_year} · {st.games_played}G · AVG {formatRate(st.avg)} · OBP{' '}
                                {formatRate(st.obp)} · OPS {formatRate(st.ops)} · HR {st.hr} · ERA{' '}
                                {Number(st.era || 0).toFixed(2)} · FPCT {formatRate(st.fpct)}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <p className="text-slate-500">{tr('기록된 시즌 스탯 없음', 'No season stats yet')}</p>
                        )
                      ) : (
                        <p className="text-slate-400 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5" />
                          {tr('비공개 설정됨', 'Set to Private')}
                        </p>
                      )}
                    </div>

                    {/* 3. Games */}
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 space-y-1.5">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {tr('최근 경기 참여 기록', 'Recent Games')}
                      </p>
                      {selectedPlayerDetail.privacy?.games ? (
                        selectedPlayerDetail.games?.length > 0 ? (
                          <ul className="space-y-1 pt-1 text-slate-700 dark:text-slate-300 font-mono">
                            {selectedPlayerDetail.games.slice(0, 5).map((g: any) => (
                              <li key={g.id}>
                                {g.game_date} · {g.away_team_name} {g.away_score}:{g.home_score} {g.home_team_name} (
                                {posLabel(g.played_position)})
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-slate-500">{tr('참여한 경기 기록 없음', 'No games recorded')}</p>
                        )
                      ) : (
                        <p className="text-slate-400 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5" />
                          {tr('비공개 설정됨', 'Set to Private')}
                        </p>
                      )}
                    </div>

                    {/* 4. Training */}
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 space-y-1.5">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {tr('훈련 수행 이력', 'Training History')}
                      </p>
                      {selectedPlayerDetail.privacy?.training ? (
                        selectedPlayerDetail.training?.length > 0 ? (
                          <ul className="space-y-1 pt-1 text-slate-700 dark:text-slate-300 font-mono">
                            {selectedPlayerDetail.training.slice(0, 5).map((t: any, idx: number) => (
                              <li key={idx}>
                                {t.training_date} · {categoryLabel(t.training_type)} ({intensityLabel(t.intensity)}) ·{' '}
                                {t.duration_minutes}
                                {tr('분', 'm')} · +{t.points_awarded}P
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-slate-500">{tr('완료된 훈련 이력 없음', 'No training records yet')}</p>
                        )
                      ) : (
                        <p className="text-slate-400 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5" />
                          {tr('비공개 설정됨', 'Set to Private')}
                        </p>
                      )}
                    </div>

                    {/* 5. AI Analysis */}
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 space-y-2">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {tr('AI 맞춤 훈련 및 성장 분석', 'AI Training & Growth Analysis')}
                      </p>
                      {selectedPlayerDetail.privacy?.aiAnalysis ? (
                        selectedPlayerDetail.aiAnalysis ? (
                          <div className="space-y-3 pt-1">
                            {selectedPlayerDetail.aiAnalysis.latestProgram ? (
                              <div className="text-slate-700 dark:text-slate-300">
                                <p className="font-semibold">
                                  {selectedPlayerDetail.aiAnalysis.latestProgram.title}
                                </p>
                                <p className="text-slate-500 mt-0.5">
                                  {selectedPlayerDetail.aiAnalysis.latestProgram.reliability_note}
                                </p>
                              </div>
                            ) : (
                              <p className="text-slate-500">
                                {tr('생성된 AI 훈련 프로그램이 없습니다.', 'No AI program generated yet.')}
                              </p>
                            )}
                            {selectedPlayerDetail.aiAnalysis.growthSeries?.cumulativeGrowthSeries && (
                              <TrendLineChart
                                title={tr('훈련 성장 추이 (기준점 0)', 'Training Growth Trend (Baseline 0)')}
                                data={selectedPlayerDetail.aiAnalysis.growthSeries.cumulativeGrowthSeries}
                                color="#15803d"
                                decimals={0}
                              />
                            )}
                          </div>
                        ) : null
                      ) : (
                        <p className="text-slate-400 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5" />
                          {tr('비공개 설정됨', 'Set to Private')}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setSelectedPlayerDetail(null)}
                      className="px-4 h-9 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                    >
                      {tr('닫기', 'Close')}
                    </button>
                  </div>
                </>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
