import React, { useEffect, useState } from 'react';
import { apiRequest, formatRate } from '../lib/api';
import { useI18n } from '../lib/i18n';
import {
  POSITIONS,
  THROW_BAT_OPTIONS,
  type PlayerProfile,
  type PrivacySettings,
  type Team,
  type User,
} from '../types';
import { OWNER_GOOGLE_EMAIL } from '../lib/googleSheets';
import { Copy, Eye, FileSpreadsheet, LogOut, Moon, Shield, Sun, Trash2, UserPlus, Users } from 'lucide-react';

interface SettingsTeamsViewProps {
  user: User;
  profile: PlayerProfile | null;
  theme: 'light' | 'dark';
  onToggleTheme: (t: 'light' | 'dark') => void;
  onUserUpdated: (u: User) => void;
  onProfileUpdated: (p: PlayerProfile) => void;
  onLogout: () => void;
  onOpenOwnerConsole?: () => void;
}

export function SettingsTeamsView({
  user,
  profile,
  theme,
  onToggleTheme,
  onUserUpdated,
  onProfileUpdated,
  onLogout,
  onOpenOwnerConsole,
}: SettingsTeamsViewProps) {
  const { tr, posLabel, handLabel } = useI18n();
  const [tab, setTab] = useState<'general' | 'profile' | 'privacy' | 'teams'>('general');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  // General settings
  const [nickname, setNickname] = useState(user.nickname);
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [language, setLanguage] = useState<'ko' | 'en'>(user.language || 'ko');
  const [notifEnabled, setNotifEnabled] = useState(user.notifications_enabled);

  // Password change
  const [currPw, setCurrPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPwConfirm, setNewPwConfirm] = useState('');

  // Account delete
  const [deleteModal, setDeleteModal] = useState(false);
  const [deletePw, setDeletePw] = useState('');

  // Physical profile edit
  const [heightCm, setHeightCm] = useState(String(profile?.height_cm || 175));
  const [weightKg, setWeightKg] = useState(String(profile?.weight_kg || 72));
  const [birthYear, setBirthYear] = useState(String(profile?.birth_year || 1995));
  const [gender, setGender] = useState<'남성' | '여성'>(profile?.gender || '남성');
  const [injury, setInjury] = useState(profile?.injury_history || '없음');
  const [primaryPos, setPrimaryPos] = useState(profile?.primary_position || '유격수');
  const [throwBat, setThrowBat] = useState(profile?.throw_bat_hand || '우투우타');
  const [experience, setExperience] = useState(profile?.baseball_experience || '');
  const [goal, setGoal] = useState(profile?.current_goal || '');

  // Privacy settings (default private = false)
  const [privacy, setPrivacy] = useState<PrivacySettings>(
    user.privacy_settings || {
      physical: false,
      games: false,
      stats: false,
      training: false,
      aiAnalysis: false,
    }
  );

  // Teams
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamName, setTeamName] = useState('');
  const [teamRegion, setTeamRegion] = useState('');
  const [teamDesc, setTeamDesc] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [inspectMemberData, setInspectMemberData] = useState<any>(null);

  useEffect(() => {
    setLanguage(user.language || 'ko');
  }, [user.language]);

  const loadTeams = async () => {
    try {
      const res = await apiRequest<{ teams: Team[] }>('/api/teams');
      setTeams(res.teams || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (tab === 'teams') loadTeams();
  }, [tab]);

  const handleLanguageChange = async (nextLang: 'ko' | 'en') => {
    setLanguage(nextLang);
    setMsg('');
    setError('');
    try {
      const res = await apiRequest<{ user: User }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ language: nextLang }),
      });
      onUserUpdated(res.user);
      setMsg(
        nextLang === 'en'
          ? 'Language switched to English.'
          : '언어가 한국어로 변경되었습니다.'
      );
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setError('');
    try {
      const res = await apiRequest<{ user: User }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          nickname,
          name,
          phone,
          language,
          theme,
          notifications_enabled: notifEnabled,
        }),
      });
      onUserUpdated(res.user);
      setMsg(tr('기본 설정이 저장되었습니다.', 'General settings saved.'));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setError('');
    try {
      await apiRequest<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: currPw,
          newPassword: newPw,
          newPasswordConfirm: newPwConfirm,
        }),
      });
      setCurrPw('');
      setNewPw('');
      setNewPwConfirm('');
      setMsg(tr('비밀번호가 변경되었습니다.', 'Password changed successfully.'));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setError('');
    try {
      const res = await apiRequest<{ profile: PlayerProfile }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          height_cm: Number(heightCm),
          weight_kg: Number(weightKg),
          birth_year: Number(birthYear),
          gender,
          injury_history: injury,
          primary_position: primaryPos,
          throw_bat_hand: throwBat,
          baseball_experience: experience,
          current_goal: goal,
        }),
      });
      onProfileUpdated(res.profile);
      setMsg(tr('신체 및 야구 프로필이 수정되었습니다.', 'Physical & baseball profile updated.'));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSavePrivacy = async () => {
    setMsg('');
    setError('');
    try {
      const res = await apiRequest<{ user: User }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ privacy_settings: privacy }),
      });
      onUserUpdated(res.user);
      setMsg(
        tr(
          '개인정보 및 기록 공개 설정이 업데이트되었습니다. 랭킹 및 팀원 열람에 즉시 반영됩니다.',
          'Privacy settings updated. Reflected immediately in rankings and team views.'
        )
      );
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setError('');
    try {
      const res = await apiRequest<{ teamId: string; inviteCode: string }>('/api/teams', {
        method: 'POST',
        body: JSON.stringify({ name: teamName, region: teamRegion, description: teamDesc }),
      });
      setTeamName('');
      setTeamRegion('');
      setTeamDesc('');
      setMsg(
        tr(
          `팀이 생성되었습니다! 초대 코드: ${res.inviteCode}`,
          `Team created! Invite code: ${res.inviteCode}`
        )
      );
      await loadTeams();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleJoinTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setError('');
    try {
      await apiRequest('/api/teams/join', {
        method: 'POST',
        body: JSON.stringify({ invite_code: joinCode }),
      });
      setJoinCode('');
      setMsg(tr('팀에 가입되었습니다.', 'Joined the team.'));
      await loadTeams();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleUpdateMember = async (
    teamId: string,
    memberId: string,
    role: string,
    permissions: Record<string, boolean>
  ) => {
    try {
      await apiRequest(`/api/teams/${teamId}/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role, permissions }),
      });
      setMsg(tr('팀원 역할 및 권한이 변경되었습니다.', 'Member role & permissions updated.'));
      await loadTeams();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleInspectMember = async (targetUserId: string) => {
    setError('');
    try {
      const res = await apiRequest<any>(`/api/stats/player/${targetUserId}`);
      setInspectMemberData(res);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleLoadAuditLogs = async (teamId: string) => {
    try {
      const res = await apiRequest<{ logs: any[] }>(`/api/teams/${teamId}/audit-logs`);
      setAuditLogs(res.logs || []);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ password: deletePw }),
      });
      onLogout();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            {tr('설정 및 팀 관리', 'Settings & Team Management')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {tr(
              '계정, 화면 테마, 언어, 개인정보 공개 범위 및 소속 팀원 권한을 관리하세요.',
              'Manage your account, display theme, language, privacy visibility, and team roster permissions.'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 px-4 h-10 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4" />
          {tr('로그아웃', 'Log Out')}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 w-fit">
        {[
          ['general', tr('기본 · 계정', 'Account & Preferences')],
          ['profile', tr('신체 · 포지션', 'Physical & Position')],
          ['privacy', tr('정보 공개 설정', 'Privacy Settings')],
          ['teams', tr('팀 · 권한 관리', 'Teams & Roles')],
        ].map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setTab(k as any);
              setMsg('');
              setError('');
            }}
            className={`px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap ${
              tab === k
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {msg && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
          {msg}
        </div>
      )}

      {tab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveGeneral}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold">
              {tr('기본 환경 및 계정 정보', 'Preferences & Account Info')}
            </h2>
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-950">
              <span className="text-sm font-medium">
                {tr('화면 테마 (라이트 / 다크 모드)', 'Display Theme (Light / Dark)')}
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = theme === 'dark' ? 'light' : 'dark';
                  onToggleTheme(next);
                  apiRequest('/api/settings', {
                    method: 'PUT',
                    body: JSON.stringify({ theme: next }),
                  }).catch(() => {});
                }}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                {theme === 'dark' ? tr('다크 모드', 'Dark Mode') : tr('라이트 모드', 'Light Mode')}
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">{tr('닉네임', 'Nickname')}</label>
              <input
                type="text"
                required
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{tr('이름', 'Full Name')}</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{tr('전화번호', 'Phone')}</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">{tr('언어 설정', 'Language')}</label>
                <select
                  value={language}
                  onChange={(e) => handleLanguageChange(e.target.value as 'ko' | 'en')}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="ko">한국어 (Korean)</option>
                  <option value="en">English</option>
                </select>
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 w-full cursor-pointer text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={notifEnabled}
                    onChange={(e) => setNotifEnabled(e.target.checked)}
                    className="accent-emerald-700"
                  />
                  {tr('알림 수신 허용', 'Enable Notifications')}
                </label>
              </div>
            </div>
            <button type="submit" className="px-5 h-10 rounded-lg bg-emerald-700 text-white text-xs font-semibold">
              {tr('기본 설정 저장', 'Save Preferences')}
            </button>
          </form>

          <div className="space-y-6">
            <form
              onSubmit={handleChangePassword}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-bold">{tr('비밀번호 변경', 'Change Password')}</h2>
              <input
                type="password"
                required
                placeholder={tr('현재 비밀번호', 'Current password')}
                value={currPw}
                onChange={(e) => setCurrPw(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder={tr('새 비밀번호 (6자 이상)', 'New password (min 6 chars)')}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder={tr('새 비밀번호 확인', 'Confirm new password')}
                value={newPwConfirm}
                onChange={(e) => setNewPwConfirm(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <button type="submit" className="px-5 h-10 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold">
                {tr('비밀번호 변경', 'Update Password')}
              </button>
            </form>

            <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-white dark:bg-slate-900 p-6 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-red-600">{tr('회원 탈퇴', 'Delete Account')}</h3>
                <p className="text-xs text-slate-500">
                  {tr('계정과 개인 데이터를 영구적으로 삭제합니다.', 'Permanently delete your account and personal records.')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteModal(true)}
                className="inline-flex items-center gap-1.5 px-4 h-9 rounded-lg border border-red-300 text-red-600 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-4 h-4" />
                {tr('탈퇴하기', 'Delete')}
              </button>
            </div>

            {onOpenOwnerConsole &&
              String(user.email || '').trim().toLowerCase() === OWNER_GOOGLE_EMAIL && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 p-6 flex items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display text-base font-bold text-emerald-900 dark:text-emerald-200">
                      {tr('관리자 전용 Google Sheets (2개 시트)', 'Owner Google Sheets Console (2 Sheets)')}
                    </h3>
                    <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
                      {tr(
                        '랭킹 참여 명단 시트와 전체 회원가입 명단 시트를 관리합니다. 일반 사용자에게는 표시되지 않습니다.',
                        'Manage both the Ranking Participants sheet and All Registered Users sheet. Hidden from regular users.'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenOwnerConsole}
                    className="inline-flex items-center gap-1.5 px-4 h-9 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    {tr('시트 관리 열기', 'Open Sheets')}
                  </button>
                </div>
              )}
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 max-w-3xl"
        >
          <h2 className="font-display text-lg font-bold">
            {tr('신체 정보 및 야구 포지션 수정', 'Edit Physical & Baseball Profile')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">{tr('키 (cm)', 'Height (cm)')}</label>
              <input
                type="number"
                required
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{tr('몸무게 (kg)', 'Weight (kg)')}</label>
              <input
                type="number"
                required
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{tr('출생 연도', 'Birth Year')}</label>
              <input
                type="number"
                required
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{tr('성별', 'Gender')}</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as any)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="남성">{tr('남성', 'Male')}</option>
                <option value="여성">{tr('여성', 'Female')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{tr('주 포지션', 'Primary Position')}</label>
              <select
                value={primaryPos}
                onChange={(e) => setPrimaryPos(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    {posLabel(p)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{tr('투타 유형', 'Throw / Bat')}</label>
              <select
                value={throwBat}
                onChange={(e) => setThrowBat(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {THROW_BAT_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {handLabel(o)}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium mb-1">{tr('부상 이력', 'Injury History')}</label>
              <input
                type="text"
                value={injury}
                onChange={(e) => setInjury(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium mb-1">{tr('야구 경력', 'Baseball Experience')}</label>
              <input
                type="text"
                value={experience}
                onChange={(e) => setExperience(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium mb-1">{tr('현재 운동 목표', 'Current Goal')}</label>
              <input
                type="text"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>
          <button type="submit" className="px-6 h-10 rounded-lg bg-emerald-700 text-white text-xs font-semibold">
            {tr('신체/포지션 저장', 'Save Profile')}
          </button>
        </form>
      )}

      {tab === 'privacy' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 max-w-2xl">
          <div>
            <h2 className="font-display text-lg font-bold">
              {tr('개인정보 및 기록 공개 설정', 'Privacy & Public Visibility Settings')}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {tr(
                '모든 항목은 기본적으로 비공개입니다. 공개로 체크한 항목만 랭킹 시스템에 반영되며, 다른 사용자가 랭킹에서 내 이름을 눌렀을 때 열람할 수 있습니다.',
                'All items default to private. Only items checked as public are reflected in the Ranking system and shown when others click your name on the leaderboard.'
              )}
            </p>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {[
              [
                'physical',
                tr(
                  '기본 신체 · 포지션 정보 (대표 포지션, 키, 몸무게, 출생 연도, 목표)',
                  'Physical & Position Info (Primary position, height, weight, birth year, goal)'
                ),
              ],
              ['games', tr('개인 경기 참여 기록', 'Game Participation History')],
              ['stats', tr('개인 누적 타격·투수·수비 스탯', 'Season Batting, Pitching & Fielding Stats')],
              ['training', tr('훈련 수행 이력 및 컨디션 기록', 'Training Logs & Condition History')],
              ['aiAnalysis', tr('AI 맞춤 훈련 및 성장 분석 결과', 'AI Personalized Program & Growth Analysis')],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center justify-between py-3.5 cursor-pointer text-sm gap-4">
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={privacy[key as keyof PrivacySettings]}
                  onChange={(e) =>
                    setPrivacy((prev) => ({ ...prev, [key]: e.target.checked }))
                  }
                  className="w-5 h-5 accent-emerald-700 shrink-0"
                />
              </label>
            ))}
          </div>
          <button
            type="button"
            onClick={handleSavePrivacy}
            className="px-6 h-10 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
          >
            {tr('공개 설정 저장', 'Save Privacy Settings')}
          </button>
        </section>
      )}

      {tab === 'teams' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={handleCreateTeam}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <h3 className="font-display text-base font-bold flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-700" />
                {tr('새 야구팀 생성', 'Create New Team')}
              </h3>
              <input
                type="text"
                required
                placeholder={tr('팀 이름', 'Team name')}
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <input
                type="text"
                placeholder={tr('활동 지역 (예: 서울 마포구)', 'Region (e.g. Seoul)')}
                value={teamRegion}
                onChange={(e) => setTeamRegion(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <input
                type="text"
                placeholder={tr('팀 소개', 'Description')}
                value={teamDesc}
                onChange={(e) => setTeamDesc(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <button type="submit" className="px-5 h-10 rounded-lg bg-emerald-700 text-white text-xs font-semibold">
                {tr('팀 생성하기', 'Create Team')}
              </button>
            </form>

            <form
              onSubmit={handleJoinTeam}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <h3 className="font-display text-base font-bold flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-emerald-700" />
                  {tr('초대 코드로 팀 가입', 'Join Team with Invite Code')}
                </h3>
                <p className="text-xs text-slate-500">
                  {tr(
                    '팀 관리자에게 받은 6자리 초대 코드를 입력하세요.',
                    'Enter the 6-character invite code shared by your team manager.'
                  )}
                </p>
                <input
                  type="text"
                  required
                  placeholder={tr('초대 코드 (예: A1B2C3)', 'Invite code (e.g. A1B2C3)')}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono uppercase"
                />
              </div>
              <button type="submit" className="w-fit px-5 h-10 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold">
                {tr('팀 가입하기', 'Join Team')}
              </button>
            </form>
          </div>

          {/* Team List */}
          {teams.map((team) => {
            const isMgr = team.my_role === 'manager';
            return (
              <section
                key={team.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>{team.region || tr('지역 미설정', 'No region set')}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {tr('내 역할', 'My Role')}: {isMgr ? tr('팀 관리자', 'Manager') : tr('일반 선수', 'Player')}
                      </span>
                    </div>
                    <h3 className="font-display text-lg font-bold mt-0.5">{team.name}</h3>
                    {team.description && <p className="text-xs text-slate-500">{team.description}</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(team.invite_code);
                        setMsg(
                          tr(
                            `초대 코드 ${team.invite_code}가 복사되었습니다.`,
                            `Copied invite code ${team.invite_code}.`
                          )
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {tr('초대코드', 'Invite')}: {team.invite_code}
                    </button>
                    {isMgr && (
                      <button
                        type="button"
                        onClick={() => handleLoadAuditLogs(team.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        {tr('변경 이력 조회', 'Audit Logs')}
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-2 px-2 text-left">{tr('선수', 'Player')}</th>
                        <th className="py-2 px-2 text-left">{tr('포지션', 'Position')}</th>
                        <th className="py-2 px-2 text-left">{tr('역할', 'Role')}</th>
                        <th className="py-2 px-2 text-left">{tr('경기 수정 권한', 'Edit Games')}</th>
                        <th className="py-2 px-2 text-right">{tr('정보 열람', 'Inspect')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {team.members.map((m) => (
                        <tr key={m.id}>
                          <td className="py-2.5 px-2 font-medium">
                            {m.nickname} ({m.name})
                          </td>
                          <td className="py-2.5 px-2 text-slate-500">
                            {m.primary_position ? posLabel(m.primary_position) : '-'}
                          </td>
                          <td className="py-2.5 px-2">
                            {isMgr && m.user_id !== user.id ? (
                              <select
                                value={m.role}
                                onChange={(e) => handleUpdateMember(team.id, m.id, e.target.value, m.permissions)}
                                className="h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                              >
                                <option value="player">{tr('일반 선수', 'Player')}</option>
                                <option value="manager">{tr('팀 관리자', 'Manager')}</option>
                              </select>
                            ) : (
                              <span>{m.role === 'manager' ? tr('팀 관리자', 'Manager') : tr('일반 선수', 'Player')}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-2">
                            {isMgr && m.user_id !== user.id ? (
                              <input
                                type="checkbox"
                                checked={Boolean(m.permissions?.editGames)}
                                onChange={(e) =>
                                  handleUpdateMember(team.id, m.id, m.role, {
                                    ...m.permissions,
                                    editGames: e.target.checked,
                                  })
                                }
                                className="accent-emerald-700"
                              />
                            ) : (
                              <span>
                                {m.permissions?.editGames || m.role === 'manager'
                                  ? tr('허용', 'Allowed')
                                  : tr('제한', 'Restricted')}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => handleInspectMember(m.user_id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              {tr('열람', 'View')}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}

          {auditLogs.length > 0 && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="font-display text-base font-bold">
                {tr('관리자 변경 이력 (Audit Logs)', 'Admin Audit Logs')}
              </h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-mono">
                {auditLogs.map((l) => (
                  <li key={l.id} className="py-2 flex items-center justify-between gap-2">
                    <span>
                      [{l.action}] {l.actor_nickname || tr('시스템', 'System')} · {l.target_type}
                    </span>
                    <span className="text-slate-400">{l.created_at.slice(0, 16).replace('T', ' ')}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* Inspect Member Modal (Respects Privacy Settings) */}
      {inspectMemberData && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h3 className="font-display text-lg font-bold">
              {tr(`${inspectMemberData.user.nickname} 선수 공개 정보`, `${inspectMemberData.user.nickname}'s Public Info`)}
            </h3>
            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950">
                <p className="font-semibold mb-1">{tr('신체 정보', 'Physical Info')}</p>
                {inspectMemberData.profile ? (
                  <p>
                    {inspectMemberData.profile.height_cm}cm / {inspectMemberData.profile.weight_kg}kg ·{' '}
                    {posLabel(inspectMemberData.profile.primary_position)}
                  </p>
                ) : (
                  <p className="text-slate-400">{tr('비공개 설정됨', 'Set to Private')}</p>
                )}
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950">
                <p className="font-semibold mb-1">{tr('개인 스탯', 'Season Stats')}</p>
                {inspectMemberData.stats ? (
                  inspectMemberData.stats.length > 0 ? (
                    <p className="font-mono">
                      {inspectMemberData.stats[0].season_year} · {inspectMemberData.stats[0].games_played}G · AVG{' '}
                      {formatRate(inspectMemberData.stats[0].avg)} · OPS {formatRate(inspectMemberData.stats[0].ops)}
                    </p>
                  ) : (
                    <p>{tr('기록된 경기 없음', 'No games recorded')}</p>
                  )
                ) : (
                  <p className="text-slate-400">{tr('비공개 설정됨', 'Set to Private')}</p>
                )}
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInspectMemberData(null)}
                className="px-4 h-9 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                {tr('닫기', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Account Modal */}
      {deleteModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleDeleteAccount}
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-red-600">{tr('회원 탈퇴 확인', 'Confirm Account Deletion')}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {tr(
                '탈퇴 시 계정이 영구 삭제됩니다. 본인 확인을 위해 비밀번호를 입력해 주세요.',
                'Your account will be permanently deleted. Enter your password to confirm.'
              )}
            </p>
            <input
              type="password"
              required
              placeholder={tr('현재 비밀번호', 'Current password')}
              value={deletePw}
              onChange={(e) => setDeletePw(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteModal(false)}
                className="px-4 h-9 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                {tr('취소', 'Cancel')}
              </button>
              <button type="submit" className="px-4 h-9 rounded-lg bg-red-600 text-white text-xs font-semibold">
                {tr('탈퇴 확정', 'Delete Account')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
