import React, { useEffect, useState } from 'react';
import { apiUrl, getAuthToken } from '../lib/api';
import {
  OWNER_GOOGLE_EMAIL,
  createOrUpdateRankingSheet,
  createOrUpdateUsersSheet,
  extractSpreadsheetId,
  getGoogleSheetsAccessToken,
  getGoogleSheetsUserEmail,
  initGoogleSheetsAuth,
  isFirebaseConfigured,
  signInForGoogleSheets,
  signOutGoogleSheets,
  type UserBasicRowForSheet,
} from '../lib/googleSheets';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';

interface OwnerSheetsViewProps {
  loggedInUserEmail?: string | null;
  onExitOwnerView: () => void;
}

export function OwnerSheetsView({ loggedInUserEmail, onExitOwnerView }: OwnerSheetsViewProps) {
  const [ownerToken, setOwnerToken] = useState<string | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [passcode, setPasscode] = useState('');
  const [passcodeConfirm, setPasscodeConfirm] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [rankings, setRankings] = useState<any[]>([]);
  const [users, setUsers] = useState<UserBasicRowForSheet[]>([]);
  const [sheetInfo, setSheetInfo] = useState<{
    google_sheet_id?: string | null;
    google_sheet_url?: string | null;
    users_google_sheet_id?: string | null;
    users_google_sheet_url?: string | null;
  }>({});

  const [sheetsToken, setSheetsToken] = useState<string | null>(getGoogleSheetsAccessToken());
  const [googleEmail, setGoogleEmail] = useState<string | null>(getGoogleSheetsUserEmail());
  const [confirmRankingsModal, setConfirmRankingsModal] = useState(false);
  const [confirmUsersModal, setConfirmUsersModal] = useState(false);
  const [confirmBothModal, setConfirmBothModal] = useState(false);
  const [syncingRankings, setSyncingRankings] = useState(false);
  const [syncingUsers, setSyncingUsers] = useState(false);
  const [syncingBoth, setSyncingBoth] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Optional existing sheet URL/ID linker (e.g., if Sheet 1 was created earlier)
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [manualRankingInput, setManualRankingInput] = useState('');
  const [manualUsersInput, setManualUsersInput] = useState('');
  const [savingLinks, setSavingLinks] = useState(false);

  useEffect(() => {
    const unsub = initGoogleSheetsAuth(
      (user, token) => {
        setSheetsToken(token);
        setGoogleEmail(user.email || null);
      },
      () => {
        setSheetsToken(null);
        setGoogleEmail(null);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    fetch(apiUrl('/api/owner/status'), { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => setConfigured(Boolean(d.configured)))
      .catch(() => setConfigured(true));
  }, []);

  const ownerFetch = async <T,>(url: string, options: RequestInit = {}, tokenOverride?: string): Promise<T> => {
    const token = tokenOverride || ownerToken;
    const res = await fetch(apiUrl(url), {
      ...options,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'TB-App',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || '요청 처리 중 오류가 발생했습니다.');
    }
    return data as T;
  };

  const loadOwnerData = async (tokenOverride?: string) => {
    setLoadingData(true);
    setError('');
    try {
      const data = await ownerFetch<{
        rankings: any[];
        users: UserBasicRowForSheet[];
        sheetInfo: any;
      }>('/api/owner/sheets-data', {}, tokenOverride);
      setRankings(data.rankings || []);
      setUsers(data.users || []);
      setSheetInfo(data.sheetInfo || {});
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoadingData(false);
    }
  };

  // Auto-authenticate when already signed into TB with the designated owner email
  useEffect(() => {
    if (ownerToken) return;
    const appToken = getAuthToken();
    const isDesignatedOwner =
      String(loggedInUserEmail || '').trim().toLowerCase() === OWNER_GOOGLE_EMAIL;
    if (!isDesignatedOwner) return;

    let cancelled = false;
    setAuthLoading(true);
    fetch(apiUrl('/api/owner/session-from-account'), {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'TB-App',
        ...(appToken ? { Authorization: `Bearer ${appToken}` } : {}),
      },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.ownerToken) {
          setOwnerToken(data.ownerToken);
          loadOwnerData(data.ownerToken);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [loggedInUserEmail, ownerToken]);

  const handleSetupOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (passcode.trim().length < 6) {
      setError('관리자 비밀번호는 최소 6자 이상이어야 합니다.');
      return;
    }
    if (passcode !== passcodeConfirm) {
      setError('비밀번호 확인이 일치하지 않습니다.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await ownerFetch<{ ownerToken: string }>('/api/owner/setup', {
        method: 'POST',
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      setOwnerToken(res.ownerToken);
      setConfigured(true);
      setPasscode('');
      setPasscodeConfirm('');
      await loadOwnerData(res.ownerToken);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleOwnerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setAuthLoading(true);
    try {
      const res = await ownerFetch<{ ownerToken: string }>('/api/owner/login', {
        method: 'POST',
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      setOwnerToken(res.ownerToken);
      setPasscode('');
      await loadOwnerData(res.ownerToken);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setInfoMsg('');
    try {
      const { user, accessToken } = await signInForGoogleSheets();
      setSheetsToken(accessToken);
      setGoogleEmail(user.email || null);
      setInfoMsg(
        `Google 계정(${user.email || OWNER_GOOGLE_EMAIL})이 연결되었습니다. 이제 2개의 Google Sheets를 생성·동기화할 수 있습니다.`
      );
    } catch (err: any) {
      setError(err.message || 'Google 로그인 중 오류가 발생했습니다.');
    }
  };

  const syncRankingsCore = async (token: string) => {
    const res = await createOrUpdateRankingSheet({
      accessToken: token,
      existingSpreadsheetId: sheetInfo.google_sheet_id,
      rankings: rankings.map((r) => ({
        rank: r.rank,
        user_id: r.user_id,
        nickname: r.nickname,
        position: r.position,
        annual_points: r.annual_points,
        monthly_points: r.monthly_points,
      })),
    });

    await ownerFetch('/api/owner/sheet-link', {
      method: 'POST',
      body: JSON.stringify({
        google_sheet_id: res.spreadsheetId,
        google_sheet_url: res.spreadsheetUrl,
      }),
    });

    setSheetInfo((prev) => ({
      ...prev,
      google_sheet_id: res.spreadsheetId,
      google_sheet_url: res.spreadsheetUrl,
    }));
    return res;
  };

  const syncUsersCore = async (token: string) => {
    const res = await createOrUpdateUsersSheet({
      accessToken: token,
      existingSpreadsheetId: sheetInfo.users_google_sheet_id,
      users,
    });

    await ownerFetch('/api/owner/sheet-link', {
      method: 'POST',
      body: JSON.stringify({
        users_google_sheet_id: res.spreadsheetId,
        users_google_sheet_url: res.spreadsheetUrl,
      }),
    });

    setSheetInfo((prev) => ({
      ...prev,
      users_google_sheet_id: res.spreadsheetId,
      users_google_sheet_url: res.spreadsheetUrl,
    }));
    return res;
  };

  const executeRankingsSheetSync = async () => {
    if (!sheetsToken || !ownerToken) return;
    setSyncingRankings(true);
    setError('');
    setInfoMsg('');
    try {
      const res = await syncRankingsCore(sheetsToken);
      setConfirmRankingsModal(false);
      setInfoMsg(`1번 랭킹 시트('${res.sheetTitle}')에 동의한 참가자 ${rankings.length}명이 저장되었습니다.`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSyncingRankings(false);
    }
  };

  const executeUsersSheetSync = async () => {
    if (!sheetsToken || !ownerToken) return;
    setSyncingUsers(true);
    setError('');
    setInfoMsg('');
    try {
      const res = await syncUsersCore(sheetsToken);
      setConfirmUsersModal(false);
      setInfoMsg(`2번 전체 회원가입 명단 시트('${res.sheetTitle}')에 가입 회원 ${users.length}명이 저장되었습니다.`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSyncingUsers(false);
    }
  };

  const executeBothSheetsSync = async () => {
    if (!sheetsToken || !ownerToken) return;
    setSyncingBoth(true);
    setError('');
    setInfoMsg('');
    try {
      await syncRankingsCore(sheetsToken);
      await syncUsersCore(sheetsToken);
      setConfirmBothModal(false);
      setInfoMsg(
        `총 2개의 Google Sheets가 모두 저장되었습니다. (1. 랭킹 참여 명단 ${rankings.length}명 / 2. 전체 회원가입 명단 ${users.length}명)`
      );
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSyncingBoth(false);
    }
  };

  const handleSaveManualLinks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerToken) return;
    setSavingLinks(true);
    setError('');
    setInfoMsg('');
    try {
      const payload: Record<string, string> = {};
      if (manualRankingInput.trim()) {
        const id = extractSpreadsheetId(manualRankingInput);
        payload.google_sheet_id = id;
        payload.google_sheet_url = `https://docs.google.com/spreadsheets/d/${id}`;
      }
      if (manualUsersInput.trim()) {
        const id = extractSpreadsheetId(manualUsersInput);
        payload.users_google_sheet_id = id;
        payload.users_google_sheet_url = `https://docs.google.com/spreadsheets/d/${id}`;
      }
      if (Object.keys(payload).length === 0) {
        setError('연결할 Google Sheets URL 또는 ID를 입력해 주세요.');
        setSavingLinks(false);
        return;
      }
      await ownerFetch('/api/owner/sheet-link', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadOwnerData();
      setShowLinkForm(false);
      setManualRankingInput('');
      setManualUsersInput('');
      setInfoMsg('기존 Google Sheets 주소가 연결되었습니다. 이제 동기화 버튼을 누르면 해당 시트가 갱신됩니다.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingLinks(false);
    }
  };

  const handleLockOwnerSession = async () => {
    setOwnerToken(null);
    await signOutGoogleSheets().catch(() => {});
  };

  const hasRankingSheet = Boolean(sheetInfo.google_sheet_id);
  const hasUsersSheet = Boolean(sheetInfo.users_google_sheet_id);
  const connectedEmailMatchesOwner =
    !googleEmail || googleEmail.trim().toLowerCase() === OWNER_GOOGLE_EMAIL;

  if (!ownerToken) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Lock className="w-5 h-5 text-emerald-400" />
              <h1 className="font-display text-lg font-bold">TB 관리자 Google Sheets 콘솔</h1>
            </div>
            <button
              type="button"
              onClick={onExitOwnerView}
              className="text-xs text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0"
            >
              앱으로 돌아가기
            </button>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            이 페이지는 일반 앱 사용자에게 노출되지 않는 관리자({OWNER_GOOGLE_EMAIL}) 전용 Google Sheets 관리 화면입니다.
          </p>

          {error && (
            <div className="rounded-lg border border-red-800 bg-red-950/60 px-3.5 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          {configured === null ? (
            <p className="text-xs text-slate-400">확인 중...</p>
          ) : !configured ? (
            <form onSubmit={handleSetupOwner} className="space-y-4">
              <div className="rounded-lg border border-emerald-900/60 bg-emerald-950/30 p-3 text-xs text-emerald-200 leading-relaxed">
                초기 관리자 비밀번호를 설정해 주세요. 설정 후에는 본인만 이 화면에서 2개의 Google Sheets를 조회·동기화할 수 있습니다.
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">관리자 비밀번호 (6자 이상)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-700 bg-slate-950 text-sm text-white"
                  placeholder="관리자 비밀번호 입력"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">비밀번호 확인</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={passcodeConfirm}
                  onChange={(e) => setPasscodeConfirm(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-700 bg-slate-950 text-sm text-white"
                  placeholder="비밀번호 재입력"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-60"
              >
                {authLoading ? '설정 중...' : '관리자 비밀번호 등록 및 입장'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleOwnerLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">관리자 비밀번호</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    className="w-full h-11 pl-10 pr-3.5 rounded-lg border border-slate-700 bg-slate-950 text-sm text-white"
                    placeholder="비밀번호 입력"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full h-11 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-60"
              >
                {authLoading ? '확인 중...' : '인증 후 콘솔 열기'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              <span>TB (Training Baseball) 관리자 전용 비공개 콘솔</span>
            </div>
            <h1 className="font-display text-2xl font-bold mt-1">Google Sheets 통합 관리 (총 2개 시트)</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              일반 앱 사용자에게는 Google Sheets 버튼 및 시트 주소가 노출되지 않습니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => loadOwnerData()}
              disabled={loadingData}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              새로고침
            </button>
            <button
              type="button"
              onClick={handleLockOwnerSession}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              콘솔 잠금
            </button>
            <button
              type="button"
              onClick={onExitOwnerView}
              className="inline-flex items-center h-10 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              앱으로 돌아가기
            </button>
          </div>
        </header>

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

        {/* Google Sheets Sync Controls */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold">Google 계정 연결 및 2개 시트 동기화</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                관리자 Google 계정(<span className="font-mono">{OWNER_GOOGLE_EMAIL}</span>)으로 로그인하면
                랭킹 참여 명단 시트와 전체 회원가입 명단 시트 총 2개를 생성·갱신할 수 있습니다.
              </p>
              {sheetsToken && googleEmail && (
                <p className="text-xs mt-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                  연결된 Google 계정: <span className="font-mono">{googleEmail}</span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!sheetsToken ? (
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="inline-flex items-center gap-2.5 h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 shadow-sm whitespace-nowrap shrink-0"
                >
                  <svg className="w-4 h-4" viewBox="0 0 48 48">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  Sign in with Google ({OWNER_GOOGLE_EMAIL})
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmBothModal(true)}
                    className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    2개 시트 일괄 생성/동기화
                  </button>
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    className="inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    Google 계정 전환
                  </button>
                </>
              )}
            </div>
          </div>

          {!isFirebaseConfigured() && (
            <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              현재 배포 환경에 Firebase 설정(<code>VITE_FIREBASE_API_KEY</code>, <code>VITE_FIREBASE_PROJECT_ID</code>, <code>VITE_FIREBASE_APP_ID</code> 또는 <code>firebase-applet-config.json</code>)이 아직 적용되지 않았습니다. 환경변수를 설정하고 다시 빌드하면 Google 로그인 및 2개 시트 동기화가 활성화됩니다.
            </div>
          )}

          {sheetsToken && !connectedEmailMatchesOwner && (
            <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
              <div>
                현재 연결된 Google 계정이 <span className="font-mono font-semibold">{googleEmail}</span>입니다.
                시트를 <span className="font-mono font-semibold">{OWNER_GOOGLE_EMAIL}</span> 계정에 생성하려면 위 &apos;Google 계정 전환&apos; 버튼을 눌러 해당 계정으로 로그인해 주세요.
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold">1. TB 랭킹 참여 명단 시트</span>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                      hasRankingSheet
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    }`}
                  >
                    {hasRankingSheet ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> 연결됨
                      </>
                    ) : (
                      '미생성'
                    )}
                  </span>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">{rankings.length}명</span>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                정보 저장에 동의하고 랭킹에 참여한 선수들의 훈련 포인트 순위를 저장합니다.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {sheetsToken && (
                  <button
                    type="button"
                    onClick={() => setConfirmRankingsModal(true)}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    {hasRankingSheet ? '랭킹 시트 갱신' : '랭킹 시트 생성'}
                  </button>
                )}
                {sheetInfo.google_sheet_url && (
                  <a
                    href={sheetInfo.google_sheet_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    랭킹 시트 열기
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold">2. TB 전체 회원가입 명단 시트</span>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                      hasUsersSheet
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    }`}
                  >
                    {hasUsersSheet ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> 연결됨
                      </>
                    ) : (
                      '미생성'
                    )}
                  </span>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">{users.length}명</span>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                랭킹 참여 여부와 무관하게 회원가입한 모든 사용자의 아이디, 이메일, 이름, 전화번호 및 기본 정보를 별도 시트에 저장합니다.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {sheetsToken && (
                  <button
                    type="button"
                    onClick={() => setConfirmUsersModal(true)}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-slate-200 text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Users className="w-3.5 h-3.5" />
                    {hasUsersSheet ? '전체 회원 명단 시트 갱신' : '전체 회원 명단 시트 생성'}
                  </button>
                )}
                {sheetInfo.users_google_sheet_url && (
                  <a
                    href={sheetInfo.users_google_sheet_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    회원 명단 시트 열기
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowLinkForm((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              <Link2 className="w-3.5 h-3.5" />
              {showLinkForm ? '기존 시트 URL 연결 닫기' : '이미 Drive에 있는 기존 랭킹/회원 시트 URL 직접 연결하기'}
            </button>

            {showLinkForm && (
              <form onSubmit={handleSaveManualLinks} className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    기존 1번(랭킹 참여 명단) Google Sheets URL 또는 ID
                  </label>
                  <input
                    type="text"
                    value={manualRankingInput}
                    onChange={(e) => setManualRankingInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    기존 2번(전체 회원가입 명단) Google Sheets URL 또는 ID (선택)
                  </label>
                  <input
                    type="text"
                    value={manualUsersInput}
                    onChange={(e) => setManualUsersInput(e.target.value)}
                    placeholder="비워두면 새로 생성 가능"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingLinks}
                  className="h-9 px-4 rounded-lg bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  {savingLinks ? '연결 중...' : '시트 주소 저장'}
                </button>
              </form>
            )}
          </div>
        </section>

        {/* Registered Users Preview */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h2 className="font-display text-base font-bold">가입 회원 아이디 및 기본 정보 ({users.length}명)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 px-2.5 text-left">아이디</th>
                  <th className="py-2 px-2.5 text-left">이메일</th>
                  <th className="py-2 px-2.5 text-left">이름</th>
                  <th className="py-2 px-2.5 text-left">닉네임</th>
                  <th className="py-2 px-2.5 text-left">전화번호</th>
                  <th className="py-2 px-2.5 text-left">주 포지션</th>
                  <th className="py-2 px-2.5 text-left">가입일</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400">
                      아직 가입한 회원이 없습니다. 회원가입이 완료되면 여기에 표시되며, 시트 생성 시 빈 헤더 시트도 미리 만들 수 있습니다.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 px-2.5 font-mono">{u.username}</td>
                      <td className="py-2.5 px-2.5">{u.email}</td>
                      <td className="py-2.5 px-2.5">{u.name}</td>
                      <td className="py-2.5 px-2.5">{u.nickname}</td>
                      <td className="py-2.5 px-2.5 font-mono">{u.phone}</td>
                      <td className="py-2.5 px-2.5">{u.primary_position || '미입력'}</td>
                      <td className="py-2.5 px-2.5 font-mono">{u.created_at ? u.created_at.slice(0, 10) : '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Confirm Both Sheets Sync Modal */}
        {confirmBothModal && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h3 className="font-display text-lg font-bold">2개 Google Sheets 일괄 저장 확인</h3>
              <div className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed space-y-2">
                <p>
                  관리자 Google 계정(<span className="font-mono text-xs">{googleEmail || OWNER_GOOGLE_EMAIL}</span>)의 Drive에 아래 2개의 스프레드시트를 생성 또는 최신 데이터로 갱신합니다.
                </p>
                <ul className="list-disc pl-5 text-xs space-y-1">
                  <li>
                    <strong>1. TB 랭킹 참여 명단</strong> ({hasRankingSheet ? '기존 시트 갱신' : '새 시트 생성'} · 참가자 {rankings.length}명)
                  </li>
                  <li>
                    <strong>2. TB 전체 회원가입 명단</strong> ({hasUsersSheet ? '기존 시트 갱신' : '새 시트 생성'} · 전체 회원 {users.length}명)
                  </li>
                </ul>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmBothModal(false)}
                  className="px-4 h-10 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={syncingBoth}
                  onClick={executeBothSheetsSync}
                  className="px-5 h-10 rounded-lg bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
                >
                  {syncingBoth ? '2개 시트 저장 중...' : '확인 및 2개 시트 저장'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Confirm Rankings Sync Modal */}
        {confirmRankingsModal && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h3 className="font-display text-lg font-bold">랭킹 Google Sheets 저장 확인</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {sheetInfo.google_sheet_id
                  ? `연결된 랭킹 시트 데이터를 동의한 참가자 ${rankings.length}명의 최신 순위로 갱신합니다.`
                  : `관리자 Google Drive에 새 랭킹 스프레드시트('TB 랭킹 참여 명단')를 생성해 ${rankings.length}명의 순위를 저장합니다.`}
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmRankingsModal(false)}
                  className="px-4 h-10 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={syncingRankings}
                  onClick={executeRankingsSheetSync}
                  className="px-5 h-10 rounded-lg bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
                >
                  {syncingRankings ? '저장 중...' : '확인 및 저장'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Confirm Users Sync Modal */}
        {confirmUsersModal && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h3 className="font-display text-lg font-bold">전체 회원가입 명단 Google Sheets 저장 확인</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {sheetInfo.users_google_sheet_id
                  ? `전체 회원가입 명단 시트('Users')를 가입 회원 ${users.length}명의 아이디와 기본 정보로 갱신합니다. (기존 랭킹 시트는 유지됩니다.)`
                  : `관리자 Google Drive에 별도의 새 스프레드시트('TB 전체 회원가입 명단')를 생성해 가입 회원 ${users.length}명의 아이디와 기본 정보를 저장합니다.`}
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmUsersModal(false)}
                  className="px-4 h-10 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={syncingUsers}
                  onClick={executeUsersSheetSync}
                  className="px-5 h-10 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60"
                >
                  {syncingUsers ? '저장 중...' : '확인 및 저장'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
