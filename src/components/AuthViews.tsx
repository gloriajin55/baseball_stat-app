import React, { useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { POSITIONS, THROW_BAT_OPTIONS, type PlayerProfile, type RankingStatus, type User } from '../types';
import stadiumHeroImg from '../assets/images/baseball_stadium_dusk_1795283983185.jpg';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Search, ShieldCheck, UserPlus } from 'lucide-react';

interface AuthSuccessPayload {
  token: string;
  user: User;
  profile: PlayerProfile | null;
  ranking: RankingStatus;
  needsOnboarding: boolean;
}

interface AuthViewsProps {
  onAuthenticated: (payload: AuthSuccessPayload) => void;
}

type AuthMode = 'login' | 'register' | 'find-id' | 'reset-pw';

export function AuthViews({ onAuthenticated }: AuthViewsProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [imgError, setImgError] = useState(false);

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Register state
  const [regEmail, setRegEmail] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regName, setRegName] = useState('');
  const [regNickname, setRegNickname] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPw, setRegPw] = useState('');
  const [regPwConfirm, setRegPwConfirm] = useState('');

  // Find ID state
  const [findName, setFindName] = useState('');
  const [findPhone, setFindPhone] = useState('');
  const [foundAccount, setFoundAccount] = useState<{ email: string; username: string } | null>(null);

  // Reset Password state
  const [resetId, setResetId] = useState('');
  const [resetPhone, setResetPhone] = useState('');
  const [resetPw, setResetPw] = useState('');
  const [resetPwConfirm, setResetPwConfirm] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const data = await apiRequest<AuthSuccessPayload>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      setAuthToken(data.token);
      onAuthenticated(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (regPw !== regPwConfirm) {
      setError('비밀번호와 비밀번호 확인이 일치하지 않습니다.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; email?: string; username: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email: regEmail.trim(),
          username: regUsername.trim() || undefined,
          name: regName.trim(),
          nickname: regNickname.trim() || undefined,
          phone: regPhone.trim(),
          password: regPw,
          passwordConfirm: regPwConfirm,
        }),
      });
      const registeredEmail = res.email || regEmail.trim().toLowerCase();
      setInfo(`${res.message} (이메일: ${registeredEmail} / 아이디: ${res.username})`);
      setIdentifier(registeredEmail);
      setPassword('');
      setRegPw('');
      setRegPwConfirm('');
      setMode('login');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleFindId = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFoundAccount(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ email: string; username: string }>('/api/auth/find-id', {
        method: 'POST',
        body: JSON.stringify({ name: findName, phone: findPhone }),
      });
      setFoundAccount(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPw = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          identifier: resetId,
          phone: resetPhone,
          newPassword: resetPw,
          newPasswordConfirm: resetPwConfirm,
        }),
      });
      setInfo(res.message);
      setMode('login');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50 dark:bg-slate-950">
      {/* Left Stadium Hero Panel */}
      <div className="relative lg:col-span-7 min-h-[240px] lg:min-h-screen overflow-hidden bg-slate-900 flex flex-col justify-between p-6 lg:p-12">
        {!imgError ? (
          <img
            src={stadiumHeroImg}
            alt="야간 조명이 켜진 야구장 다이아몬드 전경"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-75"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/60" />

        <div className="relative z-10 flex items-center gap-3">
          <svg viewBox="0 0 32 32" className="w-8 h-8 text-emerald-400 shrink-0" fill="none" stroke="currentColor" strokeWidth="2">
            <polygon points="16,3 29,16 16,29 3,16" />
            <circle cx="16" cy="16" r="3.5" fill="currentColor" />
          </svg>
          <div className="flex flex-col">
            <span className="font-display text-xl font-bold tracking-tight text-white leading-none">TB</span>
            <span className="text-[11px] font-medium text-emerald-300/90 tracking-wide mt-0.5">
              Training Baseball
            </span>
          </div>
        </div>

        <div className="relative z-10 max-w-xl mt-8 lg:mt-0">
          <p className="text-xs font-medium text-emerald-300 tracking-wide mb-2">
            사회인 야구 공식 기록 · 커리어 분석 · AI 코칭
          </p>
          <h1 className="font-display text-3xl lg:text-5xl font-bold text-white leading-tight [text-wrap:balance]">
            타석의 모든 순간을 정교한 스탯과 맞춤형 훈련으로
          </h1>
          <p className="mt-4 text-sm lg:text-base text-slate-200 leading-relaxed max-w-lg">
            KBO 공식 야구 규칙을 반영한 실시간 경기 기록, 개인별 시즌 성장 그래프, 신체·부상 이력 기반 AI 훈련 프로그램, 훈련 포인트 랭킹을 한곳에서 관리하세요.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-4 text-xs text-slate-300">
            <span>실시간 다이아몬드 기록</span>
            <span aria-hidden="true">·</span>
            <span>KBO 공식 스탯 자동 산출</span>
            <span aria-hidden="true">·</span>
            <span>Gemini AI 맞춤 훈련 코칭</span>
          </div>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-white dark:bg-slate-950">
        <div className="w-full max-w-md space-y-6">
          {mode !== 'login' && (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setInfo('');
              }}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <ArrowLeft className="w-4 h-4" />
              로그인으로 돌아가기
            </button>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {info && (
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{info}</span>
            </div>
          )}

          {mode === 'login' && (
            <form key="login-form" onSubmit={handleLogin} className="space-y-5">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">선수 로그인</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  계정 이메일 또는 아이디로 접속하세요.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="login-identifier" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    이메일 또는 아이디
                  </label>
                  <input
                    id="login-identifier"
                    name="username"
                    type="text"
                    autoComplete="username"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="player@baseball.kr 또는 아이디"
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    비밀번호
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      name="password"
                      type={showPw ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="비밀번호 입력"
                      className="w-full h-11 pl-3.5 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw(!showPw)}
                      aria-label="비밀번호 표시 전환"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm transition-colors disabled:opacity-60"
              >
                {loading ? '로그인 중...' : '로그인'}
              </button>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setFoundAccount(null);
                      setMode('find-id');
                    }}
                    className="hover:text-slate-900 dark:hover:text-slate-100 underline-offset-2 hover:underline"
                  >
                    아이디 찾기
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setMode('reset-pw');
                    }}
                    className="hover:text-slate-900 dark:hover:text-slate-100 underline-offset-2 hover:underline"
                  >
                    비밀번호 찾기
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setInfo('');
                    setMode('register');
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  회원가입
                </button>
              </div>
            </form>
          )}

          {mode === 'register' && (
            <form key="register-form" onSubmit={handleRegister} className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">회원가입</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  필수 정보를 입력하여 선수 계정을 등록하세요.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    이메일 (필수)
                  </label>
                  <input
                    id="reg-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    이름 (필수)
                  </label>
                  <input
                    id="reg-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="홍길동"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="reg-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    전화번호 (필수)
                  </label>
                  <input
                    id="reg-phone"
                    name="tel"
                    type="tel"
                    autoComplete="tel"
                    required
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="010-1234-5678"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="reg-username" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    아이디 (선택)
                  </label>
                  <input
                    id="reg-username"
                    name="regUsername"
                    type="text"
                    autoComplete="off"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="미입력 시 자동 생성"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="reg-nickname" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    닉네임 (선택)
                  </label>
                  <input
                    id="reg-nickname"
                    name="nickname"
                    type="text"
                    autoComplete="nickname"
                    value={regNickname}
                    onChange={(e) => setRegNickname(e.target.value)}
                    placeholder="팀 내 표시 이름"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="reg-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    비밀번호 (필수, 6자 이상)
                  </label>
                  <input
                    id="reg-password"
                    name="new-password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={regPw}
                    onChange={(e) => setRegPw(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="reg-password-confirm" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    비밀번호 확인 (필수)
                  </label>
                  <input
                    id="reg-password-confirm"
                    name="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={regPwConfirm}
                    onChange={(e) => setRegPwConfirm(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm transition-colors disabled:opacity-60"
              >
                {loading ? '가입 처리 중...' : '회원가입 완료'}
              </button>
            </form>
          )}

          {mode === 'find-id' && (
            <form onSubmit={handleFindId} className="space-y-4">
              <div className="flex items-center gap-2">
                <Search className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">아이디 찾기</h2>
              </div>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                가입 시 등록한 이름과 전화번호를 입력하세요.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">이름</label>
                <input
                  type="text"
                  required
                  value={findName}
                  onChange={(e) => setFindName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">전화번호</label>
                <input
                  type="tel"
                  required
                  value={findPhone}
                  onChange={(e) => setFindPhone(e.target.value)}
                  placeholder="010-1234-5678"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm"
              >
                {loading ? '조회 중...' : '아이디 조회'}
              </button>

              {foundAccount && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-4 text-sm">
                  <p className="font-semibold text-emerald-900 dark:text-emerald-200">가입된 계정 정보</p>
                  <p className="mt-1 text-slate-700 dark:text-slate-300 font-mono">
                    아이디: {foundAccount.username} · 이메일: {foundAccount.email}
                  </p>
                </div>
              )}
            </form>
          )}

          {mode === 'reset-pw' && (
            <form onSubmit={handleResetPw} className="space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">비밀번호 재설정</h2>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  이메일 또는 아이디
                </label>
                <input
                  type="text"
                  required
                  value={resetId}
                  onChange={(e) => setResetId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  가입 시 전화번호
                </label>
                <input
                  type="tel"
                  required
                  value={resetPhone}
                  onChange={(e) => setResetPhone(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  새 비밀번호 (6자 이상)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetPw}
                  onChange={(e) => setResetPw(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  새 비밀번호 확인
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetPwConfirm}
                  onChange={(e) => setResetPwConfirm(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm"
              >
                {loading ? '변경 중...' : '비밀번호 변경'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

interface OnboardingProfileProps {
  user: User;
  onComplete: (profile: PlayerProfile) => void;
}

export function OnboardingProfileView({ user, onComplete }: OnboardingProfileProps) {
  const { tr, posLabel, handLabel, genderLabel } = useI18n();
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 65 }, (_, i) => currentYear - 12 - i);

  const [heightCm, setHeightCm] = useState('176');
  const [weightKg, setWeightKg] = useState('74');
  const [birthYear, setBirthYear] = useState('1995');
  const [gender, setGender] = useState<'남성' | '여성'>('남성');
  const [injuryHistory, setInjuryHistory] = useState('없음');
  const [primaryPosition, setPrimaryPosition] = useState<string>('유격수');

  // Optional fields
  const [experience, setExperience] = useState('');
  const [throwBat, setThrowBat] = useState<string>('우투우타');
  const [prefStyle, setPrefStyle] = useState('');
  const [availDays, setAvailDays] = useState('');
  const [availTime, setAvailTime] = useState('');
  const [goal, setGoal] = useState('');

  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await apiRequest<{ profile: PlayerProfile }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          height_cm: Number(heightCm),
          weight_kg: Number(weightKg),
          birth_year: Number(birthYear),
          gender,
          injury_history: injuryHistory,
          primary_position: primaryPosition,
          baseball_experience: experience,
          throw_bat_hand: throwBat,
          preferred_training_style: prefStyle,
          available_days: availDays,
          available_time: availTime,
          current_goal: goal,
        }),
      });
      onComplete(res.profile);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-10 px-4">
      <div className="max-w-3xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10">
        <div className="flex items-center gap-3 pb-6 border-b border-slate-200 dark:border-slate-800">
          <ShieldCheck className="w-7 h-7 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
              {tr(`${user.nickname} 선수의 기본 신체 및 포지션 등록`, `Register Physical Info & Position — ${user.nickname}`)}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {tr(
                '최초 로그인 시 필수 신체 정보와 주 포지션을 등록하면 AI 맞춤형 훈련과 포지션별 스탯 분석이 활성화됩니다.',
                'Complete your physical profile and primary position to unlock AI training plans and positional analytics.'
              )}
            </p>
          </div>
        </div>

        {error && (
          <div className="mt-5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-8">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
              {tr('01. 필수 신체 및 포지션 정보', '01. Required Physical & Position Info')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('키 (cm)', 'Height (cm)')}
                </label>
                <input
                  type="number"
                  required
                  min={100}
                  max={240}
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('몸무게 (kg)', 'Weight (kg)')}
                </label>
                <input
                  type="number"
                  required
                  min={30}
                  max={200}
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('출생 연도', 'Birth Year')}
                </label>
                <select
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                >
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {tr(`${y}년생`, `${y}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('성별', 'Gender')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['남성', '여성'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGender(g)}
                      className={`h-10 rounded-lg text-sm font-medium border transition-colors ${
                        gender === g
                          ? 'bg-emerald-700 border-emerald-700 text-white'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {genderLabel(g)}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('주 포지션', 'Primary Position')}
                </label>
                <select
                  value={primaryPosition}
                  onChange={(e) => setPrimaryPosition(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {POSITIONS.map((pos) => (
                    <option key={pos} value={pos}>
                      {posLabel(pos)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('부상 이력', 'Injury History')}
                </label>
                <input
                  type="text"
                  required
                  value={injuryHistory}
                  onChange={(e) => setInjuryHistory(e.target.value)}
                  placeholder={tr('예: 없음, 우측 어깨 회전근개', 'e.g. None, right shoulder rotator cuff')}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
              {tr('02. 추가 경기 및 훈련 프로필 (선택)', '02. Additional Profile & Training Preferences (Optional)')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('투타 유형', 'Throw / Bat')}
                </label>
                <select
                  value={throwBat}
                  onChange={(e) => setThrowBat(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {THROW_BAT_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {handLabel(opt)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('야구 경력', 'Baseball Experience')}
                </label>
                <input
                  type="text"
                  value={experience}
                  onChange={(e) => setExperience(e.target.value)}
                  placeholder={tr('예: 사회인 야구 3년차', 'e.g. 3 years amateur league')}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('선호하는 훈련 방식', 'Preferred Training Style')}
                </label>
                <input
                  type="text"
                  value={prefStyle}
                  onChange={(e) => setPrefStyle(e.target.value)}
                  placeholder={tr('예: 실전 타격 위주, 코어 보강', 'e.g. Live batting practice, core conditioning')}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('운동 가능 요일 / 시간', 'Available Days / Duration')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={availDays}
                    onChange={(e) => setAvailDays(e.target.value)}
                    placeholder={tr('예: 화, 목, 토', 'e.g. Tue, Thu, Sat')}
                    className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                  <input
                    type="text"
                    value={availTime}
                    onChange={(e) => setAvailTime(e.target.value)}
                    placeholder={tr('예: 회당 60분', 'e.g. 60 min/session')}
                    className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr('현재 운동 목표', 'Current Goal')}
                </label>
                <input
                  type="text"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder={tr('예: 타율 3할 달성, 송구 정확도 향상 및 어깨 부상 예방', 'e.g. Hit .300, improve throwing accuracy & shoulder health')}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-6 h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm transition-colors disabled:opacity-60"
            >
              {saving ? tr('저장 중...', 'Saving...') : tr('정보 저장하고 시작하기', 'Save & Get Started')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
