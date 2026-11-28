import React, { useEffect, useState } from 'react';
import { apiRequest, formatIp } from '../lib/api';
import { useI18n } from '../lib/i18n';
import type { Game, GamePlayer } from '../types';
import { ArrowLeft, ArrowUpDown, Edit3, PlayCircle, Search, Trash2 } from 'lucide-react';

interface PastGamesViewProps {
  onOpenLiveGame: (gameId: string) => void;
}

export function PastGamesView({ onOpenLiveGame }: PastGamesViewProps) {
  const { tr, posLabel } = useI18n();
  const [games, setGames] = useState<Game[]>([]);
  const [sort, setSort] = useState<'desc' | 'asc'>('desc');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    game: Game;
    players: GamePlayer[];
    innings: any[];
    plays: any[];
    canEdit: boolean;
  } | null>(null);

  const [editingPlay, setEditingPlay] = useState<{ id: string; result_type: string; description: string } | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadGames = async (order: 'desc' | 'asc') => {
    setLoading(true);
    try {
      const res = await apiRequest<{ games: Game[] }>(`/api/games?sort=${order}`);
      setGames(res.games || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGames(sort);
  }, [sort]);

  const loadDetail = async (id: string) => {
    setError('');
    try {
      const res = await apiRequest<any>(`/api/games/${id}`);
      setDetail(res);
      setSelectedId(id);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSavePlayEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlay || !selectedId) return;
    try {
      await apiRequest(`/api/games/${selectedId}/plays/${editingPlay.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          result_type: editingPlay.result_type,
          description: editingPlay.description,
        }),
      });
      setEditingPlay(null);
      await loadDetail(selectedId);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteGame = async (id: string) => {
    try {
      await apiRequest(`/api/games/${id}`, { method: 'DELETE' });
      setDeleteConfirmId(null);
      setSelectedId(null);
      setDetail(null);
      await loadGames(sort);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const filtered = games.filter((g) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      g.away_team_name.toLowerCase().includes(q) ||
      g.home_team_name.toLowerCase().includes(q) ||
      g.location.toLowerCase().includes(q) ||
      g.game_date.includes(q)
    );
  });

  if (selectedId && detail) {
    const { game, players, innings, plays, canEdit } = detail;
    const maxInn = Math.max(game.total_innings, ...innings.map((i) => i.inning_number), 1);
    const cols = Array.from({ length: maxInn }, (_, i) => i + 1);
    const getInnRuns = (n: number, half: 'top' | 'bottom') => {
      const row = innings.find((i) => i.inning_number === n && i.half === half);
      return row ? row.runs : 0;
    };
    const subs = players.filter((p) => p.sub_in_inning > 1 || p.replaced_player_id);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setDetail(null);
            }}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <ArrowLeft className="w-4 h-4" />
            {tr('경기 목록으로', 'Back to Games')}
          </button>

          <div className="flex items-center gap-2">
            {game.status !== 'completed' && (
              <button
                type="button"
                onClick={() => onOpenLiveGame(game.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
              >
                <PlayCircle className="w-4 h-4" />
                {tr('실시간 기록 이어하기', 'Resume Live Scoring')}
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => setDeleteConfirmId(game.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <Trash2 className="w-4 h-4" />
                {tr('경기 삭제', 'Delete Game')}
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Basic Info + Inning Box */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 overflow-x-auto">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {game.game_date} · {game.start_time} · {game.location}
              </p>
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {game.away_team_name} {game.away_score} : {game.home_score} {game.home_team_name}
              </h2>
            </div>
            <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              {game.status === 'completed'
                ? `${tr('승리팀', 'Winner')}: ${game.winning_team}`
                : tr('진행 중', 'In Progress')}
            </p>
          </div>

          <table className="w-full text-xs font-mono tabular-nums border-t border-slate-200 dark:border-slate-800">
            <thead>
              <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <th className="py-2 pr-4 text-left font-sans">{tr('팀', 'Team')}</th>
                {cols.map((n) => (
                  <th key={n} className="py-2 px-2 text-center">
                    {n}
                  </th>
                ))}
                <th className="py-2 px-3 text-center font-bold border-l border-slate-200 dark:border-slate-800">R</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              <tr>
                <td className="py-2 pr-4 font-sans font-semibold">{game.away_team_name}</td>
                {cols.map((n) => (
                  <td key={n} className="py-2 px-2 text-center">
                    {getInnRuns(n, 'top')}
                  </td>
                ))}
                <td className="py-2 px-3 text-center font-bold border-l border-slate-200 dark:border-slate-800">
                  {game.away_score}
                </td>
              </tr>
              <tr>
                <td className="py-2 pr-4 font-sans font-semibold">{game.home_team_name}</td>
                {cols.map((n) => (
                  <td key={n} className="py-2 px-2 text-center">
                    {getInnRuns(n, 'bottom')}
                  </td>
                ))}
                <td className="py-2 px-3 text-center font-bold border-l border-slate-200 dark:border-slate-800">
                  {game.home_score}
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* Batting, Pitching, Fielding Tables */}
        {(['away', 'home'] as const).map((side) => {
          const teamName = side === 'away' ? game.away_team_name : game.home_team_name;
          const teamPlayers = players.filter((p) => p.team_side === side);
          return (
            <section
              key={side}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto space-y-4"
            >
              <h3 className="font-display text-base font-bold">
                {teamName} {tr('기록표', 'Box Score')}
              </h3>
              <table className="w-full text-xs font-mono tabular-nums">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 pr-3 text-left font-sans">{tr('선수', 'Player')}</th>
                    <th className="py-2 px-2 text-left font-sans">{tr('포지션', 'Pos')}</th>
                    <th className="py-2 px-2 text-right">{tr('타석', 'PA')}</th>
                    <th className="py-2 px-2 text-right">{tr('타수', 'AB')}</th>
                    <th className="py-2 px-2 text-right">{tr('안타', 'H')}</th>
                    <th className="py-2 px-2 text-right">{tr('홈런', 'HR')}</th>
                    <th className="py-2 px-2 text-right">{tr('타점', 'RBI')}</th>
                    <th className="py-2 px-2 text-right">{tr('득점', 'R')}</th>
                    <th className="py-2 px-2 text-right">{tr('볼넷', 'BB')}</th>
                    <th className="py-2 px-2 text-right">{tr('삼진', 'SO')}</th>
                    <th className="py-2 px-2 text-right">{tr('도루', 'SB')}</th>
                    <th className="py-2 px-2 text-right">{tr('투구이닝', 'IP')}</th>
                    <th className="py-2 px-2 text-right">{tr('실점(자책)', 'R(ER)')}</th>
                    <th className="py-2 pl-2 text-right">{tr('자살/보살/실책', 'PO/A/E')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {teamPlayers.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 pr-3 font-sans font-medium whitespace-nowrap">
                        {p.player_name} (#{p.jersey_number})
                      </td>
                      <td className="py-2 px-2 font-sans text-slate-500">{posLabel(p.position)}</td>
                      <td className="py-2 px-2 text-right">{p.batting?.pa ?? 0}</td>
                      <td className="py-2 px-2 text-right">{p.batting?.ab ?? 0}</td>
                      <td className="py-2 px-2 text-right font-bold">{p.batting?.h ?? 0}</td>
                      <td className="py-2 px-2 text-right">{p.batting?.hr ?? 0}</td>
                      <td className="py-2 px-2 text-right">{p.batting?.rbi ?? 0}</td>
                      <td className="py-2 px-2 text-right">{p.batting?.r ?? 0}</td>
                      <td className="py-2 px-2 text-right">{p.batting?.bb ?? 0}</td>
                      <td className="py-2 px-2 text-right">{p.batting?.so ?? 0}</td>
                      <td className="py-2 px-2 text-right">{p.batting?.sb ?? 0}</td>
                      <td className="py-2 px-2 text-right">{formatIp(p.pitching?.ipOuts ?? 0)}</td>
                      <td className="py-2 px-2 text-right">
                        {p.pitching?.runsAllowed ?? 0}({p.pitching?.er ?? 0})
                      </td>
                      <td className="py-2 pl-2 text-right">
                        {p.fielding?.po ?? 0}/{p.fielding?.a ?? 0}/{p.fielding?.e ?? 0}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          );
        })}

        {/* Substitutions & Key Plays */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h3 className="font-display text-base font-bold mb-3">
              {tr('경기 중 선수 교체 내역', 'Substitutions')}
            </h3>
            {subs.length === 0 ? (
              <p className="text-xs text-slate-500">{tr('교체 내역이 없습니다.', 'No substitutions recorded.')}</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {subs.map((s) => {
                  const prev = players.find((p) => p.id === s.replaced_player_id);
                  return (
                    <li key={s.id} className="py-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="font-mono text-slate-500 mr-2">
                        {tr(`${s.sub_in_inning}회`, `Inn ${s.sub_in_inning}`)}
                      </span>
                      <span>
                        {prev ? `${prev.player_name} → ` : ''}
                        <strong>{s.player_name}</strong> ({posLabel(s.position)})
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h3 className="font-display text-base font-bold mb-3">
              {tr(`주요 경기 상황 (${plays.length}건)`, `Play-by-Play (${plays.length})`)}
            </h3>
            {plays.length === 0 ? (
              <p className="text-xs text-slate-500">
                {tr('기록된 타석 상황이 없습니다.', 'No plate appearances recorded.')}
              </p>
            ) : (
              <ul className="space-y-2 max-h-64 overflow-y-auto text-xs">
                {plays.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800"
                  >
                    <div>
                      <span className="font-mono text-slate-400 mr-2">
                        {tr(
                          `${p.inning_number}회${p.half === 'top' ? '초' : '말'}`,
                          `${p.half === 'top' ? 'Top' : 'Bot'} ${p.inning_number}`
                        )}
                      </span>
                      <span>{p.description || p.result_type}</span>
                      <span className="ml-2 font-mono text-[11px] text-slate-500">[{p.result_type}]</span>
                    </div>
                    {canEdit && !p.result_type.startsWith('BR_') && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingPlay({
                            id: p.id,
                            result_type: p.result_type,
                            description: p.description,
                          })
                        }
                        className="p-1 text-slate-400 hover:text-emerald-600"
                        title={tr('기록 수정', 'Edit play')}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Edit Play Modal */}
        {editingPlay && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <form
              onSubmit={handleSavePlayEdit}
              className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            >
              <h3 className="font-display text-lg font-bold">
                {tr('타석 기록 수정 (스탯 자동 재계산)', 'Edit Play (Auto-Recalculates Stats)')}
              </h3>
              <div>
                <label className="block text-xs font-medium mb-1">{tr('타석 결과 코드', 'Play Code')}</label>
                <select
                  value={editingPlay.result_type}
                  onChange={(e) => setEditingPlay({ ...editingPlay, result_type: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {['1B', '2B', '3B', 'HR', 'BB', 'HBP', 'SO', 'SH', 'SF', 'GO', 'FO', 'GIDP', 'ROE', 'FC'].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{tr('상황 설명', 'Description')}</label>
                <input
                  type="text"
                  value={editingPlay.description}
                  onChange={(e) => setEditingPlay({ ...editingPlay, description: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingPlay(null)}
                  className="px-4 h-9 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                >
                  {tr('취소', 'Cancel')}
                </button>
                <button type="submit" className="px-4 h-9 rounded-lg bg-emerald-700 text-white text-xs font-semibold">
                  {tr('수정 저장', 'Save Changes')}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Delete Game Confirm Modal */}
        {deleteConfirmId && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-red-600">{tr('경기 기록 삭제', 'Delete Game')}</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {tr(
                  '이 경기와 관련된 모든 타석·투구·수비 기록이 삭제되며 참여 선수의 누적 스탯이 자동으로 재계산됩니다. 계속하시겠습니까?',
                  'All plate appearances, pitches, and fielding logs for this game will be deleted and player stats recalculated. Continue?'
                )}
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmId(null)}
                  className="px-4 h-9 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                >
                  {tr('취소', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteGame(deleteConfirmId)}
                  className="px-4 h-9 rounded-lg bg-red-600 text-white text-xs font-semibold"
                >
                  {tr('삭제 확정', 'Confirm Delete')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            {tr('이전 경기 결과', 'Past Games & Results')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {tr(
              '저장된 경기의 이닝별 득점, 개인 기록, 교체 및 수정 이력을 확인하세요.',
              'Review saved inning scores, player box scores, substitutions, and edits.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr('팀명, 구장, 날짜 검색', 'Search team, venue, date')}
              className="h-10 pl-9 pr-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => setSort((s) => (s === 'desc' ? 'asc' : 'desc'))}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            {sort === 'desc' ? tr('최신순', 'Newest') : tr('과거순', 'Oldest')}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">
          {tr('경기 목록을 불러오는 중...', 'Loading games...')}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {tr('기록된 경기가 아직 없습니다.', 'No games recorded yet.')}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {tr("홈 화면에서 '경기 시작'을 눌러 첫 경기를 기록해 보세요.", "Click 'New Game' to start recording your first match.")}
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
          {filtered.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => loadDetail(g.id)}
              className="w-full text-left p-5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
                  <span>{g.game_date}</span>
                  <span aria-hidden="true">·</span>
                  <span>{g.start_time}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans">{g.location}</span>
                </div>
                <p className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  {g.away_team_name} vs {g.home_team_name}
                </p>
              </div>
              <div className="flex items-center gap-5">
                <span className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {g.away_score} : {g.home_score}
                </span>
                <span
                  className={`text-xs font-semibold ${
                    g.status === 'completed'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {g.status === 'completed'
                    ? `${g.winning_team} ${tr('승', 'W')}`
                    : tr(`${g.current_inning}회 진행중`, `Inn ${g.current_inning} Live`)}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
