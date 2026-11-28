import React, { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { BarComparisonChart, TrendLineChart } from './SvgCharts';
import type { RankingStatus, TrainingProgram } from '../types';
import {
  AlertTriangle,
  Award,
  Brain,
  CheckCircle2,
  Clock,
  Play,
  TrendingUp,
} from 'lucide-react';

interface AiTrainingViewProps {
  onPointsUpdated: (ranking: RankingStatus) => void;
}

const CATEGORIES = [
  '종합 밸런스',
  '타격 능력 향상',
  '주루 능력 향상',
  '투구 능력 향상',
  '수비 능력 향상',
  '기초 체력 향상',
];

export function AiTrainingView({ onPointsUpdated }: AiTrainingViewProps) {
  const { lang, tr, categoryLabel, intensityLabel } = useI18n();

  const [programs, setPrograms] = useState<TrainingProgram[]>([]);
  const [activeProgram, setActiveProgram] = useState<TrainingProgram | null>(null);
  const [focusCategory, setFocusCategory] = useState('종합 밸런스');
  const [records, setRecords] = useState<any[]>([]);
  const [pointsHistory, setPointsHistory] = useState<any[]>([]);
  const [ranking, setRanking] = useState<RankingStatus | null>(null);
  const [growthSeries, setGrowthSeries] = useState<any>(null);
  const [growthAnalysis, setGrowthAnalysis] = useState<any>(null);

  const [generating, setGenerating] = useState(false);
  const [analyzingGrowth, setAnalyzingGrowth] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Workout execution state
  const [workoutMode, setWorkoutMode] = useState(false);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [durationMin, setDurationMin] = useState('45');
  const [intensity, setIntensity] = useState<'low' | 'medium' | 'high'>('medium');
  const [condition, setCondition] = useState(4);
  const [feedback, setFeedback] = useState('');
  const [submittingWorkout, setSubmittingWorkout] = useState(false);

  const loadData = async () => {
    try {
      const [progRes, recRes] = await Promise.all([
        apiRequest<{ programs: TrainingProgram[] }>('/api/training/programs'),
        apiRequest<{ records: any[]; pointsHistory: any[]; ranking: RankingStatus; growthSeries: any }>(
          `/api/training/records?language=${lang}`
        ),
      ]);
      setPrograms(progRes.programs || []);
      if (!activeProgram && progRes.programs?.length > 0) {
        setActiveProgram(progRes.programs[0]);
      }
      setRecords(recRes.records || []);
      setPointsHistory(recRes.pointsHistory || []);
      setRanking(recRes.ranking || null);
      if (recRes.growthSeries) setGrowthSeries(recRes.growthSeries);
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadData();
  }, [lang]);

  const handleGenerateProgram = async () => {
    setGenerating(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await apiRequest<{ program: TrainingProgram }>('/api/ai/training-program', {
        method: 'POST',
        body: JSON.stringify({ focusCategory, language: lang }),
      });
      setActiveProgram(res.program);
      setPrograms((prev) => [res.program, ...prev]);
      setWorkoutMode(false);
      setCheckedIds([]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleAnalyzeGrowth = async () => {
    setAnalyzingGrowth(true);
    setError('');
    try {
      const res = await apiRequest<{ analysis: any }>('/api/ai/growth-analysis', {
        method: 'POST',
        body: JSON.stringify({ language: lang }),
      });
      setGrowthAnalysis(res.analysis);
      if (res.analysis?.growthSeries) {
        setGrowthSeries(res.analysis.growthSeries);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setAnalyzingGrowth(false);
    }
  };

  const handleCompleteWorkout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProgram) return;
    setSubmittingWorkout(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await apiRequest<{
        pointsAwarded: number;
        pointNote: string;
        ranking: RankingStatus;
      }>('/api/training/complete', {
        method: 'POST',
        body: JSON.stringify({
          program_id: activeProgram.id,
          training_date: new Date().toISOString().slice(0, 10),
          training_type: activeProgram.target_category,
          duration_minutes: Number(durationMin),
          intensity,
          reps_completed: checkedIds.length,
          completed_exercises: checkedIds,
          total_exercises: activeProgram.exercises.length,
          user_feedback: feedback,
          condition_rating: condition,
        }),
      });
      setWorkoutMode(false);
      setFeedback('');
      setCheckedIds([]);
      setSuccessMsg(
        res.pointsAwarded > 0
          ? tr(
              `훈련 완료! ${res.pointsAwarded} 포인트를 획득했습니다. (${res.pointNote})`,
              `Workout completed! You earned ${res.pointsAwarded} points.`
            )
          : tr(
              `훈련 기록이 저장되었습니다. (${res.pointNote})`,
              `Workout log saved.`
            )
      );
      if (res.ranking) onPointsUpdated(res.ranking);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmittingWorkout(false);
    }
  };

  const activeSeries = growthAnalysis?.growthSeries || growthSeries;
  const cumulativeData = activeSeries?.cumulativeGrowthSeries || [
    { label: tr('현재 (0)', 'Current (0)'), value: 0 },
  ];
  const effortData = activeSeries?.sessionEffortSeries || [
    { label: tr('현재 (0)', 'Current (0)'), value: 0 },
  ];

  return (
    <div className="space-y-8">
      {/* Header Banner (Photo removed cleanly) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5">
        <div>
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            {tr('AI 맞춤형 야구 훈련 코칭', 'AI Personalized Baseball Coaching')}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
            {tr('경기 데이터와 신체 이력 기반 맞춤 훈련', 'Custom Training Based on Stats & Physical Profile')}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
            {tr(
              '누적 경기 스탯, 포지션 요구 능력, 부상 이력, 과거 훈련 수행 데이터를 종합하여 개인에게 안전하고 효과적인 훈련 프로그램을 생성합니다.',
              'Generates a safe, tailored baseball training plan combining your game stats, primary position demands, injury history, and training logs.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={focusCategory}
            onChange={(e) => setFocusCategory(e.target.value)}
            className="h-11 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {categoryLabel(c)}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerateProgram}
            className="inline-flex items-center gap-2 px-5 h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Brain className="w-4 h-4" />
            {generating
              ? tr('프로그램 생성 중...', 'Generating Program...')
              : tr('맞춤형 프로그램 생성', 'Generate Program')}
          </button>
          <button
            type="button"
            disabled={analyzingGrowth}
            onClick={handleAnalyzeGrowth}
            className="inline-flex items-center gap-2 px-4 h-11 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <TrendingUp className="w-4 h-4" />
            {analyzingGrowth
              ? tr('분석 중...', 'Analyzing...')
              : tr('AI 성장 분석', 'AI Growth Analysis')}
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* AI Growth Analysis Result */}
      {growthAnalysis && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-bold">{growthAnalysis.headline}</h2>
            <span className="text-xs text-slate-500">{growthAnalysis.dataConfidence}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-1">
            <div>
              <h3 className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-2">
                {tr('실제 기록에서 확인된 변화', 'Observed Changes')}
              </h3>
              <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300 list-disc pl-4">
                {growthAnalysis.observedChanges?.map((c: string, i: number) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-amber-600 dark:text-amber-400 mb-2">
                {tr('코칭 분석 의견 (인과관계 단정 제외)', 'Coaching Insights')}
              </h3>
              <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300 list-disc pl-4">
                {growthAnalysis.estimatedInsights?.map((c: string, i: number) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                {tr('다음 집중 훈련 제안', 'Next Focus Recommendations')}
              </h3>
              <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300 list-disc pl-4">
                {growthAnalysis.nextFocusRecommendations?.map((c: string, i: number) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Baseline-0 Training Growth Charts (Always visible & easy to understand) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              {tr('훈련 성장 변화 그래프 (현재 기준점 0)', 'Training Growth Chart (Baseline 0)')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeSeries?.totalSessions > 0
                ? tr(
                    `기준점 0에서 시작해 현재 ${activeSeries.totalSessions}회 훈련으로 성장 지수 ${activeSeries.currentGrowthScore}을 달성했습니다.`,
                    `Started at baseline 0 and reached ${activeSeries.currentGrowthScore} across ${activeSeries.totalSessions} completed session(s).`
                  )
                : tr(
                    '아직 훈련 데이터가 없어 현재를 0으로 설정했습니다. 첫 훈련을 완료하면 변화가 그래프로 기록됩니다.',
                    'No training logs yet — baseline is set to 0. Complete a session to see your upward progression.'
                  )}
            </p>
          </div>
          <span className="font-mono text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {tr('누적 성장 지수', 'Growth Index')}: {activeSeries?.currentGrowthScore ?? 0}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <TrendLineChart
            title={tr('누적 훈련 성장 추이 (0 기준)', 'Cumulative Growth Progression (from 0)')}
            data={cumulativeData}
            color="#15803d"
            decimals={0}
          />
          <BarComparisonChart
            title={tr('세션별 운동 시간 (분)', 'Session Duration (minutes)')}
            data={effortData}
            color="#0f766e"
            decimals={0}
          />
        </div>
      </section>

      {/* Active Program Display + Live Workout */}
      {activeProgram && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <span className="text-xs font-medium text-slate-500">
                {categoryLabel(activeProgram.target_category)}
              </span>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {activeProgram.title}
              </h2>
            </div>

            {!workoutMode ? (
              <button
                type="button"
                onClick={() => {
                  setWorkoutMode(true);
                  const totalMins = activeProgram.exercises.reduce((acc, ex) => acc + (ex.durationMinutes || 10), 0);
                  setDurationMin(String(Math.min(180, Math.max(15, totalMins))));
                }}
                className="inline-flex items-center gap-2 px-5 h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4" />
                {tr('훈련 시작하기', 'Start Workout')}
              </button>
            ) : (
              <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                {tr(
                  `훈련 진행 중 (${checkedIds.length}/${activeProgram.exercises.length} 완료)`,
                  `Workout in Progress (${checkedIds.length}/${activeProgram.exercises.length} done)`
                )}
              </span>
            )}
          </div>

          {/* Data reliability & injury notice */}
          <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <div className="space-y-1">
              <p className="font-semibold">
                {tr('분석 신뢰도 및 부상 예방 안내', 'Data Reliability & Injury Prevention')}
              </p>
              <p>{activeProgram.reliability_note}</p>
              <p>{activeProgram.analysis_summary?.physicalAndInjuryGuidance}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950">
              <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                {tr('강점 분석', 'Strengths')}
              </p>
              <ul className="space-y-1 text-slate-600 dark:text-slate-400 list-disc pl-4">
                {activeProgram.analysis_summary?.strengths?.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950">
              <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                {tr('보완 포인트', 'Areas to Improve')}
              </p>
              <ul className="space-y-1 text-slate-600 dark:text-slate-400 list-disc pl-4">
                {activeProgram.analysis_summary?.areasToImprove?.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950">
              <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                {tr('권장 훈련 빈도', 'Recommended Frequency')}
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                {activeProgram.analysis_summary?.recommendedWeeklyFrequency}
              </p>
            </div>
          </div>

          {/* Exercises List */}
          <div className="space-y-3">
            {activeProgram.exercises.map((ex, idx) => {
              const checked = checkedIds.includes(ex.id);
              return (
                <div
                  key={ex.id || idx}
                  className={`rounded-xl border p-4 transition-colors ${
                    checked
                      ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      {workoutMode && (
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setCheckedIds((p) => [...p, ex.id]);
                            else setCheckedIds((p) => p.filter((x) => x !== ex.id));
                          }}
                          className="mt-1 w-5 h-5 accent-emerald-700 cursor-pointer"
                        />
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>{ex.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{ex.setsAndReps}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            {ex.durationMinutes}
                            {tr('분', 'm')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {tr('강도', 'Intensity')}: {ex.intensity}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            {tr('휴식', 'Rest')} {ex.restSeconds}
                            {tr('초', 's')}
                          </span>
                        </div>
                        <h4 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 mt-1">
                          {idx + 1}. {ex.name}
                        </h4>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                          <strong>{tr('목표:', 'Goal:')}</strong> {ex.goal}
                        </p>
                        <p className="mt-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          <strong>{tr('방법:', 'Method:')}</strong> {ex.method}
                        </p>
                        <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
                          <strong>{tr('기대 효과:', 'Expected Effect:')}</strong> {ex.expectedEffect}
                        </p>
                        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                          <strong>{tr('주의 사항:', 'Caution:')}</strong> {ex.caution}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {workoutMode && (
            <form
              onSubmit={handleCompleteWorkout}
              className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4"
            >
              <h3 className="font-display text-base font-bold">
                {tr('훈련 완료 및 컨디션 기록', 'Complete Workout & Log Condition')}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    {tr('실제 운동 시간 (분)', 'Duration (min)')}
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={durationMin}
                    onChange={(e) => setDurationMin(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr('체감 강도', 'Intensity')}</label>
                  <select
                    value={intensity}
                    onChange={(e) => setIntensity(e.target.value as any)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    <option value="low">{tr('낮음 (저강도/회복)', 'Low (Recovery)')}</option>
                    <option value="medium">{tr('중간 (적정 훈련)', 'Medium (Moderate)')}</option>
                    <option value="high">{tr('높음 (고강도)', 'High (Intense)')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    {tr('오늘 컨디션 (1~5)', 'Condition (1-5)')}
                  </label>
                  <select
                    value={condition}
                    onChange={(e) => setCondition(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}
                        {tr('점', ' / 5')}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{tr('훈련 피드백 메모', 'Workout Notes')}</label>
                <input
                  type="text"
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder={tr(
                    '예: 스윙 밸런스가 좋았고 어깨 통증 없이 마무리함',
                    'e.g. Good swing balance and finished without shoulder tightness'
                  )}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWorkoutMode(false)}
                  className="px-4 h-10 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  {tr('취소', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submittingWorkout}
                  className="px-6 h-10 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                >
                  {submittingWorkout
                    ? tr('저장 중...', 'Saving...')
                    : tr('훈련 완료 및 포인트 받기', 'Complete & Earn Points')}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Program History Switcher + Training & Points History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-500" />
              {tr('최근 훈련 수행 이력', 'Recent Training Logs')}
            </h3>
            {programs.length > 1 && (
              <select
                value={activeProgram?.id || ''}
                onChange={(e) => {
                  const found = programs.find((p) => p.id === e.target.value);
                  if (found) setActiveProgram(found);
                }}
                className="h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.created_at.slice(0, 10)} · {p.title.slice(0, 22)}
                  </option>
                ))}
              </select>
            )}
          </div>
          {records.length === 0 ? (
            <p className="text-xs text-slate-500">
              {tr('아직 완료한 훈련 기록이 없습니다.', 'No completed workouts logged yet.')}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {records.map((r) => (
                <li key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {categoryLabel(r.training_type)} ({intensityLabel(r.intensity)})
                    </p>
                    <p className="text-slate-500 font-mono">
                      {r.training_date} · {r.duration_minutes}
                      {tr('분', 'm')} · {tr('컨디션', 'Condition')} {r.condition_rating}/5
                    </p>
                  </div>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    +{r.points_awarded} P
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-600" />
              {tr('포인트 획득 내역', 'Points History')}
            </h3>
            {ranking && (
              <span className="font-mono text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {tr('누적', 'Total')} {ranking.total_points}P · {tr('이번달', 'Month')} {ranking.monthly_points}P
              </span>
            )}
          </div>
          {pointsHistory.length === 0 ? (
            <p className="text-xs text-slate-500">
              {tr('포인트 지급 내역이 없습니다.', 'No points awarded yet.')}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {pointsHistory.map((pt) => (
                <li key={pt.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-slate-800 dark:text-slate-200">{pt.reason}</p>
                    <p className="font-mono text-slate-400">{pt.created_at.slice(0, 10)}</p>
                  </div>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    +{pt.points} P
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
