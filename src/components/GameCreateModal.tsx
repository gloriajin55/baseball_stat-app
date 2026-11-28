import React, { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { POSITIONS, type PlayerProfile, type Team, type User } from '../types';
import { Plus, Search, Trash2, UserCheck, X } from 'lucide-react';

interface DraftPlayer {
  tempId: string;
  user_id?: string | null;
  team_side: 'away' | 'home';
  player_name: string;
  jersey_number: string;
  position: string;
  role_type: 'batter' | 'pitcher' | 'two_way';
  batting_order: number | null;
  is_starter: boolean;
}

interface GameCreateModalProps {
  currentUser: User;
  currentProfile: PlayerProfile | null;
  onClose: () => void;
  onCreated: (gameId: string) => void;
}

export function GameCreateModal({
  currentUser,
  currentProfile,
  onClose,
  onCreated,
}: GameCreateModalProps) {
  const { tr, posLabel } = useI18n();
  const today = new Date().toISOString().slice(0, 10);
  const [gameDate, setGameDate] = useState(today);
  const [startTime, setStartTime] = useState('14:00');
  const [location, setLocation] = useState('');
  const [awayTeam, setAwayTeam] = useState('');
  const [homeTeam, setHomeTeam] = useState('');
  const [totalInnings, setTotalInnings] = useState(7);
  const [mercyRule, setMercyRule] = useState(10);
  const [allowExtra, setAllowExtra] = useState(true);
  const [teams, setTeams] = useState<Team[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');

  const [players, setPlayers] = useState<DraftPlayer[]>([]);
  const [activeSide, setActiveSide] = useState<'away' | 'home'>('away');

  // Search registered users
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);

  // Quick player entry form
  const [pName, setPName] = useState('');
  const [pNumber, setPNumber] = useState('10');
  const [pPos, setPPos] = useState<string>('유격수');
  const [pRole, setPRole] = useState<'batter' | 'pitcher' | 'two_way'>('two_way');
  const [pOrder, setPOrder] = useState<string>('1');
  const [pStarter, setPStarter] = useState(true);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiRequest<{ teams: Team[] }>('/api/teams')
      .then((res) => setTeams(res.teams || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      if (searchQ.trim().length > 0) {
        apiRequest<{ users: any[] }>(`/api/users/search?q=${encodeURIComponent(searchQ)}`)
          .then((r) => setSearchResults(r.users || []))
          .catch(() => {});
      } else {
        setSearchResults([]);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [searchQ]);

  const nextOrderForSide = (side: 'away' | 'home') => {
    const orders = players
      .filter((p) => p.team_side === side && p.batting_order !== null)
      .map((p) => p.batting_order as number);
    return orders.length === 0 ? 1 : Math.max(...orders) + 1;
  };

  const addPlayer = (custom?: Partial<DraftPlayer>) => {
    const name = custom?.player_name ?? pName.trim();
    if (!name) return;
    const side = custom?.team_side ?? activeSide;
    const pos = custom?.position ?? pPos;
    const rawRole = custom?.role_type ?? pRole;
    const isPitcher = pos === '투수' || rawRole === 'pitcher';
    const orderVal = isPitcher
      ? null
      : custom?.batting_order !== undefined
      ? custom.batting_order
      : pOrder.trim()
      ? Number(pOrder)
      : null;

    const newP: DraftPlayer = {
      tempId: `${Date.now()}_${Math.random()}`,
      user_id: custom?.user_id || null,
      team_side: side,
      player_name: name,
      jersey_number: custom?.jersey_number ?? (pNumber.trim() || '0'),
      position: pos,
      role_type: isPitcher ? 'pitcher' : rawRole,
      batting_order: orderVal,
      is_starter: custom?.is_starter ?? pStarter,
    };

    setPlayers((prev) => [...prev, newP]);
    if (!custom) {
      setPName('');
      if (!isPitcher && orderVal !== null) {
        setPOrder(String(Math.max(nextOrderForSide(side), orderVal + 1)));
      }
    }
  };

  const addCurrentUser = () => {
    const alreadyAdded = players.some((p) => p.user_id === currentUser.id);
    if (alreadyAdded) return;
    const userPos = currentProfile?.primary_position || '유격수';
    const isPitcher = userPos === '투수';
    addPlayer({
      user_id: currentUser.id,
      team_side: activeSide,
      player_name: currentUser.nickname || currentUser.name,
      jersey_number: '1',
      position: userPos,
      role_type: isPitcher ? 'pitcher' : 'two_way',
      batting_order: isPitcher ? null : nextOrderForSide(activeSide),
      is_starter: true,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const awayCount = players.filter((p) => p.team_side === 'away').length;
    const homeCount = players.filter((p) => p.team_side === 'home').length;
    if (awayCount === 0 || homeCount === 0) {
      setError(
        tr(
          '원정팀과 홈팀 모두 최소 1명 이상의 선수를 등록해 주세요.',
          'Please register at least 1 player for both the Away and Home teams.'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ game: { id: string } }>('/api/games', {
        method: 'POST',
        body: JSON.stringify({
          game_date: gameDate,
          start_time: startTime,
          location,
          home_team_name: homeTeam,
          away_team_name: awayTeam,
          total_innings: Number(totalInnings),
          mercy_rule_runs: Number(mercyRule),
          allow_extra_innings: allowExtra,
          team_id: selectedTeamId || null,
          players,
        }),
      });
      onCreated(res.game.id);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const sidePlayers = players.filter((p) => p.team_side === activeSide);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl my-8 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              {tr('새 경기 생성 및 선수 등록', 'Create New Game & Register Lineup')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr(
                'KBO 공식 규칙 및 사회인 야구 이닝·콜드게임 설정을 지정하세요.',
                'Configure KBO official rules, total innings, and mercy-rule settings.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('닫기', 'Close')}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Game Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tr('경기 날짜', 'Game Date')}
              </label>
              <input
                type="date"
                required
                value={gameDate}
                onChange={(e) => setGameDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tr('시작 시간', 'Start Time')}
              </label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tr('경기 장소', 'Stadium / Field')}
              </label>
              <input
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder={tr('예: 난지 야구장 A구장', 'e.g. Nanji Baseball Field A')}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tr('원정팀 이름 (선공)', 'Away Team (Top)')}
              </label>
              <input
                type="text"
                required
                value={awayTeam}
                onChange={(e) => setAwayTeam(e.target.value)}
                placeholder={tr('예: 블루스톰', 'e.g. Blue Storm')}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tr('홈팀 이름 (후공)', 'Home Team (Bottom)')}
              </label>
              <input
                type="text"
                required
                value={homeTeam}
                onChange={(e) => setHomeTeam(e.target.value)}
                placeholder={tr('예: 레드호크스', 'e.g. Red Hawks')}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tr('연결 팀 (선택)', 'Linked Team (Optional)')}
              </label>
              <select
                value={selectedTeamId}
                onChange={(e) => setSelectedTeamId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="">{tr('개인/자유 경기', 'Individual / Casual Game')}</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tr('정규 이닝 수', 'Regulation Innings')}
              </label>
              <select
                value={totalInnings}
                onChange={(e) => setTotalInnings(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              >
                <option value={5}>{tr('5이닝 (사회인 단축)', '5 Innings (Short)')}</option>
                <option value={6}>{tr('6이닝', '6 Innings')}</option>
                <option value={7}>{tr('7이닝 (사회인 표준)', '7 Innings (Amateur Standard)')}</option>
                <option value={9}>{tr('9이닝 (KBO 공식)', '9 Innings (Official)')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tr('콜드게임 점수차 (5회 이후)', 'Mercy Rule Margin (After 5th)')}
              </label>
              <select
                value={mercyRule}
                onChange={(e) => setMercyRule(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              >
                <option value={0}>{tr('콜드게임 미적용', 'No Mercy Rule')}</option>
                <option value={7}>{tr('7점차 이상 콜드', '7+ Run Mercy')}</option>
                <option value={10}>{tr('10점차 이상 콜드', '10+ Run Mercy')}</option>
                <option value={15}>{tr('15점차 이상 콜드', '15+ Run Mercy')}</option>
              </select>
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2.5 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 w-full cursor-pointer text-sm">
                <input
                  type="checkbox"
                  checked={allowExtra}
                  onChange={(e) => setAllowExtra(e.target.checked)}
                  className="accent-emerald-700 w-4 h-4"
                />
                <span>{tr('동점 시 연장전 진행', 'Allow Extra Innings on Tie')}</span>
              </label>
            </div>
          </div>

          {/* Roster Section */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setActiveSide('away');
                    if (pPos !== '투수') setPOrder(String(nextOrderForSide('away')));
                  }}
                  className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors ${
                    activeSide === 'away'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tr('원정팀', 'Away')} ({awayTeam || tr('원정', 'Away')}) · {players.filter((p) => p.team_side === 'away').length}{tr('명', '')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSide('home');
                    if (pPos !== '투수') setPOrder(String(nextOrderForSide('home')));
                  }}
                  className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors ${
                    activeSide === 'home'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tr('홈팀', 'Home')} ({homeTeam || tr('홈', 'Home')}) · {players.filter((p) => p.team_side === 'home').length}{tr('명', '')}
                </button>
              </div>

              <button
                type="button"
                onClick={addCurrentUser}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-600/40 text-emerald-700 dark:text-emerald-400 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
              >
                <UserCheck className="w-4 h-4" />
                {tr(`내 계정(${currentUser.nickname}) 선발 등록`, `Add My Account (${currentUser.nickname}) as Starter`)}
              </button>
            </div>

            {/* Existing Member Search */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/70 dark:bg-slate-950/50">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder={tr('기존 회원 이름, 닉네임, 아이디로 검색하여 추가', 'Search existing members by name, nickname, or username')}
                  className="flex-1 bg-transparent text-sm focus:outline-none"
                />
              </div>
              {searchResults.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {searchResults.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        const memberPos = u.primary_position || '유틸리티';
                        const isPitcher = memberPos === '투수';
                        addPlayer({
                          user_id: u.id,
                          team_side: activeSide,
                          player_name: u.nickname || u.name,
                          jersey_number: '7',
                          position: memberPos,
                          role_type: isPitcher ? 'pitcher' : 'two_way',
                          batting_order: isPitcher ? null : nextOrderForSide(activeSide),
                          is_starter: true,
                        });
                        setSearchQ('');
                        setSearchResults([]);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:border-emerald-600"
                    >
                      <Plus className="w-3.5 h-3.5 text-emerald-600" />
                      {u.nickname} ({u.primary_position ? posLabel(u.primary_position) : tr('포지션 미정', 'Unassigned')})
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Temp / Manual Player Entry */}
            <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 items-end">
              <div className="col-span-2 sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {tr('임시/선수 이름', 'Player Name')}
                </label>
                <input
                  type="text"
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder={tr('선수 이름', 'Player name')}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {tr('등번호', 'No.')}
                </label>
                <input
                  type="text"
                  value={pNumber}
                  onChange={(e) => setPNumber(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {tr('포지션', 'Position')}
                </label>
                <select
                  value={pPos}
                  onChange={(e) => {
                    const nextPos = e.target.value;
                    setPPos(nextPos);
                    if (nextPos === '투수') {
                      setPRole('pitcher');
                      setPOrder('');
                    } else {
                      setPRole('two_way');
                      if (!pOrder) setPOrder(String(nextOrderForSide(activeSide)));
                    }
                  }}
                  className="w-full h-10 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {POSITIONS.map((pos) => (
                    <option key={pos} value={pos}>
                      {posLabel(pos)}
                    </option>
                  ))}
                  <option value="지명타자">{posLabel('지명타자')}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {tr('타순', 'Order')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  disabled={pPos === '투수'}
                  value={pPos === '투수' ? '' : pOrder}
                  onChange={(e) => setPOrder(e.target.value)}
                  placeholder={pPos === '투수' ? tr('투수 제외', 'Excluded') : '1~9'}
                  className="w-full h-10 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {tr('구분', 'Status')}
                </label>
                <select
                  value={pStarter ? 'starter' : 'bench'}
                  onChange={(e) => setPStarter(e.target.value === 'starter')}
                  className="w-full h-10 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="starter">{tr('선발', 'Starter')}</option>
                  <option value="bench">{tr('교체대기', 'Bench')}</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => addPlayer()}
                className="h-10 px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90"
              >
                {tr('추가', 'Add')}
              </button>
            </div>

            {/* Roster Table */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3 text-left">{tr('타순', 'Order')}</th>
                    <th className="py-2.5 px-3 text-left">{tr('이름', 'Name')}</th>
                    <th className="py-2.5 px-3 text-left">{tr('등번호', 'No.')}</th>
                    <th className="py-2.5 px-3 text-left">{tr('포지션', 'Pos')}</th>
                    <th className="py-2.5 px-3 text-left">{tr('구분', 'Role')}</th>
                    <th className="py-2.5 px-3 text-right">{tr('삭제', 'Remove')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {sidePlayers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-xs text-slate-500">
                        {tr(
                          '등록된 선수가 없습니다. 위에서 회원을 검색하거나 선수를 추가해 주세요.',
                          'No players added yet. Search for members or add a player above.'
                        )}
                      </td>
                    </tr>
                  ) : (
                    sidePlayers.map((p) => (
                      <tr key={p.tempId}>
                        <td className="py-2 px-3 font-mono tabular-nums">{p.batting_order ?? '-'}</td>
                        <td className="py-2 px-3 font-medium">
                          {p.player_name}
                          {p.user_id && (
                            <span className="ml-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                              {tr('회원', 'Member')}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums">#{p.jersey_number}</td>
                        <td className="py-2 px-3">{posLabel(p.position)}</td>
                        <td className="py-2 px-3 text-xs text-slate-500">
                          {p.is_starter ? tr('선발', 'Starter') : tr('후보', 'Bench')} ·{' '}
                          {p.role_type === 'pitcher' ? tr('투수', 'Pitcher') : tr('타자/겸업', 'Batter/Two-way')}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setPlayers((prev) => prev.filter((x) => x.tempId !== p.tempId))}
                            className="p-1.5 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 h-11 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium"
            >
              {tr('취소', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-60"
            >
              {submitting ? tr('경기 생성 중...', 'Creating Game...') : tr('경기 시작하기', 'Start Game')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
