import React, { useEffect, useState } from 'react';
import { apiRequest, formatIp } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { POSITIONS, type Game, type GamePlayer } from '../types';
import {
  ArrowLeft,
  Check,
  Flag,
  RefreshCw,
  RotateCcw,
  UserPlus,
  Users,
} from 'lucide-react';

interface LiveGameViewProps {
  gameId: string;
  onBack: () => void;
}

interface PendingPAState {
  resultType: string;
  label: string;
  transitions: Array<{
    playerId: string;
    playerName: string;
    fromBase: '1B' | '2B' | '3B';
    outcome: 'stay' | '2B' | '3B' | 'HOME' | 'OUT';
  }>;
  fielderId: string;
  fieldPlayType: 'PO' | 'A' | 'E' | 'DP' | 'FO' | 'GO';
  assistFielderId: string;
  isEarned: boolean;
  description: string;
}

export function LiveGameView({ gameId, onBack }: LiveGameViewProps) {
  const { tr, posLabel } = useI18n();
  const [game, setGame] = useState<Game | null>(null);
  const [players, setPlayers] = useState<GamePlayer[]>([]);
  const [innings, setInnings] = useState<any[]>([]);
  const [plays, setPlays] = useState<any[]>([]);
  const [currentBatter, setCurrentBatter] = useState<GamePlayer | null>(null);
  const [currentPitcher, setCurrentPitcher] = useState<GamePlayer | null>(null);
  const [canEdit, setCanEdit] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Modals
  const [pendingPA, setPendingPA] = useState<PendingPAState | null>(null);
  const [baseActionModal, setBaseActionModal] = useState<{
    base: '1B' | '2B' | '3B';
    runner: GamePlayer;
  } | null>(null);
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [subOutgoingId, setSubOutgoingId] = useState('');
  const [subInName, setSubInName] = useState('');
  const [subInNumber, setSubInNumber] = useState('99');
  const [subInPos, setSubInPos] = useState('투수');

  const fetchGame = async () => {
    try {
      const res = await apiRequest<any>(`/api/games/${gameId}`);
      setGame(res.game);
      setPlayers(res.players || []);
      setInnings(res.innings || []);
      setPlays(res.plays || []);
      setCurrentBatter(res.currentBatter || null);
      setCurrentPitcher(res.currentPitcher || null);
      setCanEdit(Boolean(res.canEdit));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGame();
  }, [gameId]);

  if (loading) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        {tr('경기 데이터를 불러오는 중...', 'Loading game data...')}
      </div>
    );
  }

  if (!game) {
    return (
      <div className="rounded-xl border border-red-200 p-6 text-center text-sm text-red-600">
        {error || tr('경기를 찾을 수 없습니다.', 'Game not found.')}
      </div>
    );
  }

  const playerMap = new Map(players.map((p) => [p.id, p]));
  const r1 = game.base_1b_player_id ? playerMap.get(game.base_1b_player_id) || null : null;
  const r2 = game.base_2b_player_id ? playerMap.get(game.base_2b_player_id) || null : null;
  const r3 = game.base_3b_player_id ? playerMap.get(game.base_3b_player_id) || null : null;

  const battingSide: 'away' | 'home' = game.current_half === 'top' ? 'away' : 'home';
  const pitchingSide: 'away' | 'home' = battingSide === 'away' ? 'home' : 'away';
  const activeFielders = players.filter((p) => p.team_side === pitchingSide && p.is_active === 1);
  const activeBatters = players
    .filter((p) => p.team_side === battingSide && p.is_active === 1 && p.batting_order !== null)
    .sort((a, b) => (a.batting_order || 99) - (b.batting_order || 99));

  const handlePitch = async (callType: 'ball' | 'strike_called' | 'strike_swinging' | 'foul') => {
    if (!canEdit || busy || game.status === 'completed') return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/games/${gameId}/pitch`, {
        method: 'POST',
        body: JSON.stringify({
          callType,
          batterGamePlayerId: currentBatter?.id,
          pitcherGamePlayerId: currentPitcher?.id,
        }),
      });
      await fetchGame();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const openBattingPrompt = (resultType: string, label: string) => {
    if (!canEdit || !currentBatter || game.status === 'completed') return;

    // Build default smart runner transitions & force confirmation whenever runners are on base or play involves fielding
    const transitions: PendingPAState['transitions'] = [];
    const defaultAdvance = (from: '1B' | '2B' | '3B'): 'stay' | '2B' | '3B' | 'HOME' | 'OUT' => {
      if (resultType === 'HR') return 'HOME';
      if (resultType === '3B') return 'HOME';
      if (resultType === '2B') return from === '1B' ? '3B' : 'HOME';
      if (resultType === '1B') return from === '1B' ? '2B' : from === '2B' ? '3B' : 'HOME';
      if (resultType === 'BB' || resultType === 'HBP') {
        if (from === '1B') return '2B';
        if (from === '2B') return r1 ? '3B' : 'stay';
        if (from === '3B') return r1 && r2 ? 'HOME' : 'stay';
      }
      if (resultType === 'SF' && from === '3B') return 'HOME';
      if (resultType === 'SH') {
        if (from === '1B') return '2B';
        if (from === '2B') return '3B';
        return 'stay';
      }
      if (resultType === 'ROE' || resultType === 'FC') {
        if (from === '1B') return '2B';
        if (from === '2B') return '3B';
        if (from === '3B') return 'HOME';
      }
      if (resultType === 'GIDP' && from === '1B') return 'OUT';
      return 'stay';
    };

    if (r3) transitions.push({ playerId: r3.id, playerName: r3.player_name, fromBase: '3B', outcome: defaultAdvance('3B') });
    if (r2) transitions.push({ playerId: r2.id, playerName: r2.player_name, fromBase: '2B', outcome: defaultAdvance('2B') });
    if (r1) transitions.push({ playerId: r1.id, playerName: r1.player_name, fromBase: '1B', outcome: defaultAdvance('1B') });

    const needsFielding = ['GO', 'FO', 'GIDP', 'ROE', 'FC', 'SH', 'SF'].includes(resultType);
    const hasRunners = transitions.length > 0;

    // Direct execution only for unambiguous SO / HR with empty bases / solo hits with empty bases
    if (!hasRunners && !needsFielding && ['1B', '2B', '3B', 'HR', 'BB', 'HBP', 'SO'].includes(resultType)) {
      submitPlateAppearance({
        resultType,
        label,
        transitions: [],
        fielderId: '',
        fieldPlayType: 'PO',
        assistFielderId: '',
        isEarned: true,
        description: `${currentBatter.player_name}: ${label}`,
      });
      return;
    }

    const defaultPlayType: PendingPAState['fieldPlayType'] =
      resultType === 'ROE'
        ? 'E'
        : resultType === 'GIDP'
        ? 'DP'
        : resultType === 'FO' || resultType === 'SF'
        ? 'FO'
        : resultType === 'GO'
        ? 'GO'
        : 'PO';

    setPendingPA({
      resultType,
      label,
      transitions,
      fielderId: activeFielders[0]?.id || '',
      fieldPlayType: defaultPlayType,
      assistFielderId: '',
      isEarned: resultType !== 'ROE',
      description: `${currentBatter.player_name}: ${label}`,
    });
  };

  const submitPlateAppearance = async (payload: PendingPAState) => {
    if (!currentBatter) return;
    setBusy(true);
    setError('');
    try {
      const fieldingCredits: Array<{ fielderGamePlayerId: string; playType: string }> = [];
      if (payload.fielderId && ['GO', 'FO', 'GIDP', 'ROE', 'FC', 'SH', 'SF'].includes(payload.resultType)) {
        fieldingCredits.push({
          fielderGamePlayerId: payload.fielderId,
          playType: payload.fieldPlayType,
        });
        if (payload.assistFielderId && payload.assistFielderId !== payload.fielderId) {
          fieldingCredits.push({
            fielderGamePlayerId: payload.assistFielderId,
            playType: 'A',
          });
        }
      }

      await apiRequest(`/api/games/${gameId}/plate-appearance`, {
        method: 'POST',
        body: JSON.stringify({
          batterGamePlayerId: currentBatter.id,
          pitcherGamePlayerId: currentPitcher?.id || null,
          resultType: payload.resultType,
          runnerTransitions: payload.transitions.map((t) => ({
            playerId: t.playerId,
            fromBase: t.fromBase,
            outcome: t.outcome,
            isEarned: payload.isEarned,
          })),
          fieldingCredits,
          isEarned: payload.isEarned,
          description: payload.description,
        }),
      });
      setPendingPA(null);
      await fetchGame();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBaseRunning = async (
    eventType: 'SB' | 'CS' | 'PO' | 'OBR' | 'WP_ADV' | 'PB_ADV' | 'EXTRA_ADV',
    toBase: '2B' | '3B' | 'HOME' | 'OUT'
  ) => {
    if (!baseActionModal || busy) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/games/${gameId}/baserunning`, {
        method: 'POST',
        body: JSON.stringify({
          runnerGamePlayerId: baseActionModal.runner.id,
          fromBase: baseActionModal.base,
          toBase,
          eventType,
          fielderGamePlayerId: activeFielders[0]?.id || null,
        }),
      });
      setBaseActionModal(null);
      await fetchGame();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    if (!canEdit || busy) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/games/${gameId}/undo`, { method: 'POST' });
      await fetchGame();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteGame = async () => {
    if (!canEdit || busy) return;
    setBusy(true);
    try {
      await apiRequest(`/api/games/${gameId}/complete`, { method: 'POST' });
      await fetchGame();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubstitute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subOutgoingId || !subInName.trim()) return;
    setBusy(true);
    try {
      await apiRequest(`/api/games/${gameId}/substitute`, {
        method: 'POST',
        body: JSON.stringify({
          outgoingPlayerId: subOutgoingId,
          incomingPlayer: {
            player_name: subInName.trim(),
            jersey_number: subInNumber.trim() || '0',
            position: subInPos,
            role_type: subInPos === '투수' ? 'pitcher' : 'batter',
          },
        }),
      });
      setSubModalOpen(false);
      setSubInName('');
      await fetchGame();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const maxInnDisplay = Math.max(
    game.total_innings,
    ...innings.map((i) => i.inning_number),
    game.current_inning
  );
  const inningCols = Array.from({ length: maxInnDisplay }, (_, i) => i + 1);
  const getInningRuns = (num: number, half: 'top' | 'bottom') => {
    const row = innings.find((i) => i.inning_number === num && i.half === half);
    return row ? row.runs : num < game.current_inning || (num === game.current_inning && half === 'top' && game.current_half === 'bottom') || game.status === 'completed' ? 0 : '-';
  };
  const sumStats = (side: 'away' | 'home', key: 'hits' | 'errors') => {
    const half = side === 'away' ? 'top' : 'bottom';
    return innings.filter((i) => i.half === half).reduce((acc, i) => acc + (i[key] || 0), 0);
  };

  const awayBox = players.filter((p) => p.team_side === 'away');
  const homeBox = players.filter((p) => p.team_side === 'home');

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
        >
          <ArrowLeft className="w-4 h-4" />
          {tr('목록으로', 'Back to List')}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && game.status !== 'completed' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setSubOutgoingId(players.find((p) => p.is_active === 1)?.id || '');
                  setSubModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Users className="w-4 h-4" />
                {tr('선수 교체', 'Substitute')}
              </button>
              <button
                type="button"
                onClick={handleUndo}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-4 h-4" />
                {tr('직전 기록 취소', 'Undo Last Play')}
              </button>
              <button
                type="button"
                onClick={handleCompleteGame}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
              >
                <Flag className="w-4 h-4" />
                {tr('경기 종료', 'End Game')}
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Scoreboard */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{game.game_date}</span>
              <span aria-hidden="true">·</span>
              <span>{game.start_time}</span>
              <span aria-hidden="true">·</span>
              <span>{game.location}</span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
              {game.away_team_name} {game.away_score} : {game.home_score} {game.home_team_name}
            </h2>
          </div>

          <div className="text-right">
            {game.status === 'completed' ? (
              <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                {tr(`경기 종료 · 승리: ${game.winning_team}`, `Final · Winner: ${game.winning_team}`)}
              </span>
            ) : (
              <span className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {tr(
                  `${game.current_inning}회${game.current_half === 'top' ? '초' : '말'} 진행 중`,
                  `${game.current_half === 'top' ? 'Top' : 'Bot'} ${game.current_inning} · Live`
                )}
              </span>
            )}
          </div>
        </div>

        <table className="w-full text-xs sm:text-sm font-mono tabular-nums border-t border-slate-200 dark:border-slate-800">
          <thead>
            <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <th className="py-2 pr-4 text-left font-sans">{tr('팀', 'Team')}</th>
              {inningCols.map((n) => (
                <th key={n} className="py-2 px-2 text-center">
                  {n}
                </th>
              ))}
              <th className="py-2 px-3 text-center font-bold text-slate-900 dark:text-slate-100 border-l border-slate-200 dark:border-slate-800">
                R
              </th>
              <th className="py-2 px-3 text-center">H</th>
              <th className="py-2 px-3 text-center">E</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            <tr>
              <td className="py-2.5 pr-4 font-sans font-semibold text-slate-900 dark:text-slate-100">
                {game.away_team_name}
              </td>
              {inningCols.map((n) => (
                <td key={n} className="py-2.5 px-2 text-center">
                  {getInningRuns(n, 'top')}
                </td>
              ))}
              <td className="py-2.5 px-3 text-center font-bold text-slate-900 dark:text-slate-100 border-l border-slate-200 dark:border-slate-800">
                {game.away_score}
              </td>
              <td className="py-2.5 px-3 text-center">{sumStats('away', 'hits')}</td>
              <td className="py-2.5 px-3 text-center">{sumStats('away', 'errors')}</td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-sans font-semibold text-slate-900 dark:text-slate-100">
                {game.home_team_name}
              </td>
              {inningCols.map((n) => (
                <td key={n} className="py-2.5 px-2 text-center">
                  {getInningRuns(n, 'bottom')}
                </td>
              ))}
              <td className="py-2.5 px-3 text-center font-bold text-slate-900 dark:text-slate-100 border-l border-slate-200 dark:border-slate-800">
                {game.home_score}
              </td>
              <td className="py-2.5 px-3 text-center">{sumStats('home', 'hits')}</td>
              <td className="py-2.5 px-3 text-center">{sumStats('home', 'errors')}</td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* Main Live Recording Workspace */}
      {game.status !== 'completed' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Interactive Baseball Diamond + BSO + Matchup */}
          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
            {/* B/S/O + Batter/Pitcher */}
            <div className="grid grid-cols-3 gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{tr('현재 투수', 'Pitcher')}</p>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {currentPitcher ? `#${currentPitcher.jersey_number} ${currentPitcher.player_name}` : tr('미지정', 'Unassigned')}
                </p>
                <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {tr(`투구 ${currentPitcher?.pitching?.pitchesThrown ?? 0}구`, `${currentPitcher?.pitching?.pitchesThrown ?? 0} Pitches`)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{tr('현재 타자', 'Batter')}</p>
                <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400 truncate">
                  {currentBatter
                    ? `${currentBatter.batting_order ?? ''}${tr('번', '.')} #${currentBatter.jersey_number} ${currentBatter.player_name}`
                    : tr('미지정', 'Unassigned')}
                </p>
                <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {tr('오늘', 'Today')} {currentBatter?.batting?.h ?? 0}/{currentBatter?.batting?.ab ?? 0}
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-emerald-600 font-bold">B</span>
                  <div className="flex gap-1">
                    {[0, 1, 2, 3].map((i) => (
                      <span
                        key={i}
                        className={`w-2.5 h-2.5 rounded-full ${
                          i < game.balls ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-amber-600 font-bold">S</span>
                  <div className="flex gap-1">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className={`w-2.5 h-2.5 rounded-full ${
                          i < game.strikes ? 'bg-amber-500' : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-red-600 font-bold">O</span>
                  <div className="flex gap-1">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className={`w-2.5 h-2.5 rounded-full ${
                          i < game.outs ? 'bg-red-600' : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* SVG Baseball Diamond */}
            <div className="relative flex flex-col items-center">
              <svg viewBox="0 0 360 320" className="w-full max-w-[360px]">
                {/* Outfield turf */}
                <path
                  d="M 180 285 L 28 135 A 215 215 0 0 1 332 135 Z"
                  fill="#15803d"
                  fillOpacity="0.92"
                />
                {/* Infield clay arc */}
                <path
                  d="M 180 278 L 76 174 A 145 145 0 0 1 284 174 Z"
                  fill="#b45309"
                  fillOpacity="0.82"
                />
                {/* Infield grass diamond */}
                <polygon
                  points="180,98 258,176 180,254 102,176"
                  fill="#16a34a"
                />
                {/* Baselines */}
                <polygon
                  points="180,92 264,176 180,260 96,176"
                  fill="none"
                  stroke="#f8fafc"
                  strokeWidth="2.5"
                />
                {/* Pitcher mound */}
                <circle cx="180" cy="178" r="14" fill="#d97706" stroke="#fef3c7" strokeWidth="1.5" />
                <rect x="174" y="176" width="12" height="3" fill="#ffffff" />

                {/* Home Plate */}
                <polygon points="180,270 189,261 189,254 171,254 171,261" fill="#ffffff" stroke="#0f172a" strokeWidth="1.2" />

                {/* 2nd Base */}
                <g
                  onClick={() => r2 && canEdit && setBaseActionModal({ base: '2B', runner: r2 })}
                  className={r2 && canEdit ? 'cursor-pointer' : ''}
                >
                  <rect
                    x="170"
                    y="82"
                    width="20"
                    height="20"
                    transform="rotate(45 180 92)"
                    fill={r2 ? '#facc15' : '#ffffff'}
                    stroke={r2 ? '#854d0e' : '#334155'}
                    strokeWidth="2"
                  />
                  {r2 && (
                    <text x="180" y="68" textAnchor="middle" className="fill-white text-[11px] font-bold">
                      {tr('2루', '2B')}: {r2.player_name}
                    </text>
                  )}
                </g>

                {/* 1st Base */}
                <g
                  onClick={() => r1 && canEdit && setBaseActionModal({ base: '1B', runner: r1 })}
                  className={r1 && canEdit ? 'cursor-pointer' : ''}
                >
                  <rect
                    x="254"
                    y="166"
                    width="20"
                    height="20"
                    transform="rotate(45 264 176)"
                    fill={r1 ? '#facc15' : '#ffffff'}
                    stroke={r1 ? '#854d0e' : '#334155'}
                    strokeWidth="2"
                  />
                  {r1 && (
                    <text x="275" y="152" textAnchor="middle" className="fill-white text-[11px] font-bold">
                      {tr('1루', '1B')}: {r1.player_name}
                    </text>
                  )}
                </g>

                {/* 3rd Base */}
                <g
                  onClick={() => r3 && canEdit && setBaseActionModal({ base: '3B', runner: r3 })}
                  className={r3 && canEdit ? 'cursor-pointer' : ''}
                >
                  <rect
                    x="86"
                    y="166"
                    width="20"
                    height="20"
                    transform="rotate(45 96 176)"
                    fill={r3 ? '#facc15' : '#ffffff'}
                    stroke={r3 ? '#854d0e' : '#334155'}
                    strokeWidth="2"
                  />
                  {r3 && (
                    <text x="85" y="152" textAnchor="middle" className="fill-white text-[11px] font-bold">
                      {tr('3루', '3B')}: {r3.player_name}
                    </text>
                  )}
                </g>

                {/* Mound / Batter labels */}
                <text x="180" y="206" textAnchor="middle" className="fill-white text-[10px] font-semibold">
                  P: {currentPitcher ? currentPitcher.player_name : '-'}
                </text>
                <text x="180" y="294" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 text-[11px] font-bold">
                  {tr('타석', 'At Bat')}: {currentBatter ? currentBatter.player_name : '-'}
                </text>
              </svg>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {tr(
                  '주자가 있는 노란색 베이스를 누르면 도루·견제사·폭투 진루 등 주루 기록을 입력할 수 있습니다.',
                  'Click a highlighted yellow base with a runner to log steals, pickoffs, wild pitches, or advances.'
                )}
              </p>
            </div>

            {/* Active Batting Order Strip */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                {battingSide === 'away' ? game.away_team_name : game.home_team_name} {tr('타순', 'Batting Order')}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {activeBatters.map((b) => {
                  const isCurrent = currentBatter?.id === b.id;
                  return (
                    <span
                      key={b.id}
                      className={`px-2.5 py-1 rounded text-xs font-mono ${
                        isCurrent
                          ? 'bg-emerald-700 text-white font-bold'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {b.batting_order}. {b.player_name}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Live Input Pads */}
          <div className="lg:col-span-6 space-y-5">
            {/* Pitch Input */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                {tr('투구 기록 (볼카운트 자동 판정)', 'Pitch Input (Auto Ball/Strike Count)')}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  disabled={!canEdit || busy}
                  onClick={() => handlePitch('ball')}
                  className="min-h-[44px] rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100 disabled:opacity-50"
                >
                  {tr('볼 (Ball)', 'Ball')}
                </button>
                <button
                  type="button"
                  disabled={!canEdit || busy}
                  onClick={() => handlePitch('strike_called')}
                  className="min-h-[44px] rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-bold hover:bg-amber-100 disabled:opacity-50"
                >
                  {tr('스트라이크(루킹)', 'Strike (Called)')}
                </button>
                <button
                  type="button"
                  disabled={!canEdit || busy}
                  onClick={() => handlePitch('strike_swinging')}
                  className="min-h-[44px] rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-bold hover:bg-amber-100 disabled:opacity-50"
                >
                  {tr('스트라이크(헛스윙)', 'Strike (Swinging)')}
                </button>
                <button
                  type="button"
                  disabled={!canEdit || busy}
                  onClick={() => handlePitch('foul')}
                  className="min-h-[44px] rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 disabled:opacity-50"
                >
                  {tr('파울 (Foul)', 'Foul')}
                </button>
              </div>
            </div>

            {/* Batting Result Pad */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tr('타석 결과 입력', 'Plate Appearance Result')}
              </h3>

              <div className="space-y-2">
                <p className="text-[11px] font-medium text-slate-500">{tr('안타 및 출루', 'Hits & Walks')}</p>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {[
                    ['1B', tr('1루타', 'Single (1B)')],
                    ['2B', tr('2루타', 'Double (2B)')],
                    ['3B', tr('3루타', 'Triple (3B)')],
                    ['HR', tr('홈런', 'Home Run')],
                    ['BB', tr('볼넷', 'Walk (BB)')],
                    ['HBP', tr('사구', 'Hit By Pitch')],
                  ].map(([code, label]) => (
                    <button
                      key={code}
                      type="button"
                      disabled={!canEdit || busy}
                      onClick={() => openBattingPrompt(code, label)}
                      className="min-h-[44px] rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-medium text-slate-500">{tr('아웃 및 특수 상황', 'Outs & Special Plays')}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    ['SO', tr('삼진', 'Strikeout')],
                    ['GO', tr('땅볼 아웃', 'Groundout')],
                    ['FO', tr('뜬공 아웃', 'Flyout')],
                    ['GIDP', tr('병살타', 'Double Play')],
                    ['SH', tr('희생번트', 'Sac Bunt')],
                    ['SF', tr('희생플라이', 'Sac Fly')],
                    ['ROE', tr('실책 출루', 'Reached on Error')],
                    ['FC', tr('야수 선택', "Fielder's Choice")],
                  ].map(([code, label]) => (
                    <button
                      key={code}
                      type="button"
                      disabled={!canEdit || busy}
                      onClick={() => openBattingPrompt(code, label)}
                      className="min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-xs font-semibold disabled:opacity-50"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Play-by-Play Log */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                {tr(`실시간 문자 중계 (${plays.length}건)`, `Play-by-Play Log (${plays.length})`)}
              </h3>
              {plays.length === 0 ? (
                <p className="text-xs text-slate-500">{tr('아직 기록된 플레이가 없습니다.', 'No plays recorded yet.')}</p>
              ) : (
                <ul className="space-y-2 max-h-52 overflow-y-auto text-xs">
                  {[...plays].reverse().map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                    >
                      <div>
                        <span className="font-mono text-slate-400 mr-2">
                          {tr(
                            `${p.inning_number}회${p.half === 'top' ? '초' : '말'}`,
                            `${p.half === 'top' ? 'Top' : 'Bot'} ${p.inning_number}`
                          )}
                        </span>
                        <span className="text-slate-800 dark:text-slate-200">{p.description || p.result_type}</span>
                      </div>
                      {p.runs_scored > 0 && (
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          +{p.runs_scored} {tr('점', 'R')}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Box Score Tables (Always visible, and primary summary when completed) */}
      <section className="space-y-6">
        {[
          { title: `${game.away_team_name} (${tr('원정', 'Away')})`, list: awayBox },
          { title: `${game.home_team_name} (${tr('홈', 'Home')})`, list: homeBox },
        ].map((teamBlock) => (
          <div
            key={teamBlock.title}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto"
          >
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
              {teamBlock.title} {tr('선수별 타격 · 수비 기록', 'Batting & Fielding Box Score')}
            </h3>
            <table className="w-full text-xs font-mono tabular-nums">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 pr-3 text-left font-sans">{tr('선수', 'Player')}</th>
                  <th className="py-2 px-2 text-left font-sans">{tr('포지션', 'Pos')}</th>
                  <th className="py-2 px-2 text-right">{tr('타석', 'PA')}</th>
                  <th className="py-2 px-2 text-right">{tr('타수', 'AB')}</th>
                  <th className="py-2 px-2 text-right">{tr('안타', 'H')}</th>
                  <th className="py-2 px-2 text-right">{tr('타점', 'RBI')}</th>
                  <th className="py-2 px-2 text-right">{tr('득점', 'R')}</th>
                  <th className="py-2 px-2 text-right">{tr('볼넷', 'BB')}</th>
                  <th className="py-2 px-2 text-right">{tr('삼진', 'SO')}</th>
                  <th className="py-2 px-2 text-right">{tr('도루', 'SB')}</th>
                  <th className="py-2 px-2 text-right">{tr('자살', 'PO')}</th>
                  <th className="py-2 px-2 text-right">{tr('보살', 'A')}</th>
                  <th className="py-2 pl-2 text-right">{tr('실책', 'E')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {teamBlock.list.map((gp) => (
                  <tr key={gp.id}>
                    <td className="py-2 pr-3 font-sans font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {gp.batting_order ? `${gp.batting_order}. ` : ''}
                      {gp.player_name} (#{gp.jersey_number})
                      {gp.sub_in_inning > 1 && (
                        <span className="ml-1 text-[10px] text-slate-400">
                          ({tr(`${gp.sub_in_inning}회 교체`, `Sub Inn. ${gp.sub_in_inning}`)})
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 font-sans text-slate-500">{posLabel(gp.position)}</td>
                    <td className="py-2 px-2 text-right">{gp.batting?.pa ?? 0}</td>
                    <td className="py-2 px-2 text-right">{gp.batting?.ab ?? 0}</td>
                    <td className="py-2 px-2 text-right font-bold">{gp.batting?.h ?? 0}</td>
                    <td className="py-2 px-2 text-right">{gp.batting?.rbi ?? 0}</td>
                    <td className="py-2 px-2 text-right">{gp.batting?.r ?? 0}</td>
                    <td className="py-2 px-2 text-right">{gp.batting?.bb ?? 0}</td>
                    <td className="py-2 px-2 text-right">{gp.batting?.so ?? 0}</td>
                    <td className="py-2 px-2 text-right">{gp.batting?.sb ?? 0}</td>
                    <td className="py-2 px-2 text-right">{gp.fielding?.po ?? 0}</td>
                    <td className="py-2 px-2 text-right">{gp.fielding?.a ?? 0}</td>
                    <td className="py-2 pl-2 text-right">{gp.fielding?.e ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Pitchers subsection */}
            {teamBlock.list.some((gp) => (gp.pitching?.pitchesThrown ?? 0) > 0 || gp.position === '투수') && (
              <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  {tr('투수 기록', 'Pitching Box Score')}
                </h4>
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-1.5 pr-3 text-left font-sans">{tr('투수', 'Pitcher')}</th>
                      <th className="py-1.5 px-2 text-right">{tr('이닝', 'IP')}</th>
                      <th className="py-1.5 px-2 text-right">{tr('투구수', 'PC')}</th>
                      <th className="py-1.5 px-2 text-right">{tr('피안타', 'H')}</th>
                      <th className="py-1.5 px-2 text-right">{tr('탈삼진', 'SO')}</th>
                      <th className="py-1.5 px-2 text-right">{tr('볼넷', 'BB')}</th>
                      <th className="py-1.5 px-2 text-right">{tr('실점', 'R')}</th>
                      <th className="py-1.5 pl-2 text-right">{tr('자책', 'ER')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {teamBlock.list
                      .filter((gp) => (gp.pitching?.pitchesThrown ?? 0) > 0 || gp.position === '투수')
                      .map((gp) => (
                        <tr key={gp.id}>
                          <td className="py-1.5 pr-3 font-sans font-medium">{gp.player_name}</td>
                          <td className="py-1.5 px-2 text-right">{formatIp(gp.pitching?.ipOuts ?? 0)}</td>
                          <td className="py-1.5 px-2 text-right">{gp.pitching?.pitchesThrown ?? 0}</td>
                          <td className="py-1.5 px-2 text-right">{gp.pitching?.hitsAllowed ?? 0}</td>
                          <td className="py-1.5 px-2 text-right">{gp.pitching?.so ?? 0}</td>
                          <td className="py-1.5 px-2 text-right">{gp.pitching?.bb ?? 0}</td>
                          <td className="py-1.5 px-2 text-right">{gp.pitching?.runsAllowed ?? 0}</td>
                          <td className="py-1.5 pl-2 text-right">{gp.pitching?.er ?? 0}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </section>

      {/* Runner Advancement & Fielding Confirmation Modal */}
      {pendingPA && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-2xl">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {tr('상황 상세 확인', 'Confirm Play Details')}: {pendingPA.label}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {tr(
                  '야구 규칙에 따라 주자 진루 및 수비 처리 선수를 확인해 주세요.',
                  'Verify runner advancement and defensive credits according to baseball rules.'
                )}
              </p>
            </div>

            {pendingPA.transitions.length > 0 && (
              <div className="space-y-3">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {tr('주자 진루/득점/아웃 선택', 'Runner Advance / Score / Out')}
                </p>
                {pendingPA.transitions.map((item, idx) => (
                  <div key={item.playerId} className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-xs font-medium">
                      {item.fromBase} {tr('주자', 'Runner')} · <strong>{item.playerName}</strong>
                    </span>
                    <select
                      value={item.outcome}
                      onChange={(e) => {
                        const val = e.target.value as any;
                        setPendingPA((prev) =>
                          prev
                            ? {
                                ...prev,
                                transitions: prev.transitions.map((tItem, i) =>
                                  i === idx ? { ...tItem, outcome: val } : tItem
                                ),
                              }
                            : null
                        );
                      }}
                      className="h-9 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
                    >
                      <option value="stay">{item.fromBase} {tr('유지', 'Stay')}</option>
                      {item.fromBase === '1B' && <option value="2B">{tr('2루 진루', 'Advance to 2B')}</option>}
                      {(item.fromBase === '1B' || item.fromBase === '2B') && (
                        <option value="3B">{tr('3루 진루', 'Advance to 3B')}</option>
                      )}
                      <option value="HOME">{tr('홈인 (득점)', 'Score (Home)')}</option>
                      <option value="OUT">{tr('주자 아웃', 'Runner Out')}</option>
                    </select>
                  </div>
                ))}
              </div>
            )}

            {['GO', 'FO', 'GIDP', 'ROE', 'FC', 'SH', 'SF'].includes(pendingPA.resultType) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {tr('주 수비 관여 선수', 'Primary Fielder')} ({pendingPA.fieldPlayType === 'E' ? tr('실책', 'Error') : tr('처리', 'Out')})
                  </label>
                  <select
                    value={pendingPA.fielderId}
                    onChange={(e) => setPendingPA({ ...pendingPA, fielderId: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="">{tr('선택 안함', 'None')}</option>
                    {activeFielders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {posLabel(f.position)} · {f.player_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {tr('보살(송구) 선수 (선택)', 'Assist Fielder (Optional)')}
                  </label>
                  <select
                    value={pendingPA.assistFielderId}
                    onChange={(e) => setPendingPA({ ...pendingPA, assistFielderId: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="">{tr('없음', 'None')}</option>
                    {activeFielders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {posLabel(f.position)} · {f.player_name}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="sm:col-span-2 flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pendingPA.isEarned}
                    onChange={(e) => setPendingPA({ ...pendingPA, isEarned: e.target.checked })}
                    className="accent-emerald-700"
                  />
                  <span>
                    {tr(
                      '투수 자책점(ER)으로 기록 (비자책 실책 상황이면 해제)',
                      'Record as Earned Run (ER) for pitcher (uncheck if unearned due to error)'
                    )}
                  </span>
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingPA(null)}
                className="px-4 h-10 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                {tr('취소', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => submitPlateAppearance(pendingPA)}
                className="inline-flex items-center gap-1.5 px-5 h-10 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                <Check className="w-4 h-4" />
                {tr('기록 확정', 'Confirm Play')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Base Running Event Modal */}
      {baseActionModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl">
            <h3 className="font-display text-lg font-bold">
              {baseActionModal.base} {tr('주자', 'Runner')} ({baseActionModal.runner.player_name}) {tr('주루 기록', 'Baserunning')}
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              {baseActionModal.base === '1B' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleBaseRunning('SB', '2B')}
                    className="h-11 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                  >
                    {tr('2루 도루 성공', 'Stolen Base (2B)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBaseRunning('WP_ADV', '2B')}
                    className="h-11 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    {tr('폭투로 2루 진루', 'Wild Pitch to 2B')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBaseRunning('PB_ADV', '2B')}
                    className="h-11 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    {tr('포일로 2루 진루', 'Passed Ball to 2B')}
                  </button>
                </>
              )}
              {baseActionModal.base === '2B' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleBaseRunning('SB', '3B')}
                    className="h-11 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                  >
                    {tr('3루 도루 성공', 'Stolen Base (3B)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBaseRunning('WP_ADV', '3B')}
                    className="h-11 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    {tr('폭투로 3루 진루', 'Wild Pitch to 3B')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBaseRunning('EXTRA_ADV', 'HOME')}
                    className="h-11 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                  >
                    {tr('추가 진루 득점', 'Extra Advance Score')}
                  </button>
                </>
              )}
              {baseActionModal.base === '3B' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleBaseRunning('SB', 'HOME')}
                    className="h-11 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                  >
                    {tr('홈스틸 득점', 'Steal Home')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBaseRunning('WP_ADV', 'HOME')}
                    className="h-11 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                  >
                    {tr('폭투로 홈 득점', 'Wild Pitch Score')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBaseRunning('PB_ADV', 'HOME')}
                    className="h-11 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    {tr('포일로 홈 득점', 'Passed Ball Score')}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => handleBaseRunning('CS', 'OUT')}
                className="h-11 rounded-lg bg-red-600 text-white text-xs font-semibold"
              >
                {tr('도루 실패 (아웃)', 'Caught Stealing (Out)')}
              </button>
              <button
                type="button"
                onClick={() => handleBaseRunning('PO', 'OUT')}
                className="h-11 rounded-lg bg-red-600 text-white text-xs font-semibold"
              >
                {tr('견제사 (아웃)', 'Picked Off (Out)')}
              </button>
              <button
                type="button"
                onClick={() => handleBaseRunning('OBR', 'OUT')}
                className="h-11 rounded-lg bg-red-600 text-white text-xs font-semibold"
              >
                {tr('주루사 (아웃)', 'Baserunning Out')}
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setBaseActionModal(null)}
                className="px-4 h-9 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                {tr('닫기', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Substitution Modal */}
      {subModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubstitute}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center gap-2">
              <RefreshCw className="w-5 h-5 text-emerald-700" />
              <h3 className="font-display text-lg font-bold">
                {tr('선수 교체 (대타 · 대주자 · 투수 교체)', 'Substitution (PH · PR · Pitching Change)')}
              </h3>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {tr('교체 아웃 선수', 'Outgoing Player')}
              </label>
              <select
                value={subOutgoingId}
                onChange={(e) => setSubOutgoingId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {players
                  .filter((p) => p.is_active === 1)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.team_side === 'away' ? game.away_team_name : game.home_team_name}] {posLabel(p.position)} ·{' '}
                      {p.player_name} (#{p.jersey_number})
                    </option>
                  ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {tr('교체 투입 선수 이름', 'Incoming Player Name')}
                </label>
                <input
                  type="text"
                  required
                  value={subInName}
                  onChange={(e) => setSubInName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {tr('등번호', 'No.')}
                </label>
                <input
                  type="text"
                  value={subInNumber}
                  onChange={(e) => setSubInNumber(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {tr('투입 포지션', 'Incoming Position')}
              </label>
              <select
                value={subInPos}
                onChange={(e) => setSubInPos(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {POSITIONS.map((pos) => (
                  <option key={pos} value={pos}>
                    {posLabel(pos)}
                  </option>
                ))}
                <option value="지명타자">{posLabel('지명타자')}</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSubModalOpen(false)}
                className="px-4 h-10 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                {tr('취소', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-5 h-10 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
              >
                <UserPlus className="w-4 h-4" />
                {tr('교체 확정', 'Confirm Substitution')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
