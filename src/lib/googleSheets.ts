import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User as FirebaseUser,
} from 'firebase/auth';

interface FirebaseConfigShape {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

const localConfigModules = import.meta.glob<{ default?: FirebaseConfigShape }>(
  '../../firebase-applet-config.json',
  { eager: true }
);
const localConfig: FirebaseConfigShape =
  Object.values(localConfigModules)[0]?.default || {};

const firebaseConfig: FirebaseConfigShape = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || localConfig.apiKey || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || localConfig.authDomain || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || localConfig.projectId || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || localConfig.storageBucket || '',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || localConfig.messagingSenderId || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || localConfig.appId || '',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || localConfig.measurementId || '',
};

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

if (isFirebaseConfigured()) {
  app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  auth = getAuth(app);
}

export const OWNER_GOOGLE_EMAIL = (
  import.meta.env.VITE_OWNER_EMAIL || 'gloriajin55navercom@skuniv.ac.kr'
)
  .trim()
  .toLowerCase();

const provider = new GoogleAuthProvider();
provider.addScope('https://www.googleapis.com/auth/spreadsheets');
provider.setCustomParameters({
  login_hint: OWNER_GOOGLE_EMAIL,
  prompt: 'select_account',
});

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedUserEmail: string | null = null;

export function initGoogleSheetsAuth(
  onReady?: (user: FirebaseUser, token: string) => void,
  onCleared?: () => void
) {
  if (!auth) {
    onCleared?.();
    return () => {};
  }
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      cachedUserEmail = user.email || null;
      onReady?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      cachedUserEmail = null;
      onCleared?.();
    }
  });
}

export async function signInForGoogleSheets(): Promise<{
  user: FirebaseUser;
  accessToken: string;
}> {
  if (!auth) {
    throw new Error(
      'Firebase 설정이 필요합니다. 배포 환경변수(VITE_FIREBASE_*) 또는 firebase-applet-config.json을 설정해 주세요.'
    );
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Sheets 액세스 토큰을 가져오지 못했습니다.');
    }
    cachedAccessToken = credential.accessToken;
    cachedUserEmail = result.user.email || null;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleSheetsAccessToken(): string | null {
  return cachedAccessToken;
}

export function getGoogleSheetsUserEmail(): string | null {
  return cachedUserEmail;
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

export async function signOutGoogleSheets(): Promise<void> {
  if (auth) {
    await auth.signOut();
  }
  cachedAccessToken = null;
  cachedUserEmail = null;
}

export interface RankingRowForSheet {
  rank: number;
  user_id: string;
  nickname: string;
  position: string;
  annual_points: number;
  monthly_points: number;
}

export async function createOrUpdateRankingSheet(params: {
  accessToken: string;
  existingSpreadsheetId?: string | null;
  rankings: RankingRowForSheet[];
}): Promise<{ spreadsheetId: string; spreadsheetUrl: string; sheetTitle: string }> {
  const { accessToken, existingSpreadsheetId, rankings } = params;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  let spreadsheetId = existingSpreadsheetId || '';
  let spreadsheetUrl = '';
  let targetSheetTitle = '';

  if (spreadsheetId) {
    // Inspect existing spreadsheet metadata to verify access & actual first sheet name
    const metaRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,sheets.properties.title`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (metaRes.ok) {
      const meta = await metaRes.json();
      spreadsheetUrl = meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;
      targetSheetTitle = meta.sheets?.[0]?.properties?.title || '';
    } else {
      spreadsheetId = '';
    }
  }

  if (!spreadsheetId) {
    const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        properties: {
          title: `TB 랭킹 참여 명단 (${new Date().toISOString().slice(0, 10)})`,
        },
        sheets: [{ properties: { title: 'Rankings' } }],
      }),
    });
    if (!createRes.ok) {
      const errBody = await createRes.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || 'Google Sheets 생성에 실패했습니다.');
    }
    const created = await createRes.json();
    spreadsheetId = created.spreadsheetId;
    spreadsheetUrl = created.spreadsheetUrl;
    targetSheetTitle = created.sheets?.[0]?.properties?.title || 'Rankings';
  }

  // Clear existing range first so removed participants do not linger
  const clearRange = encodeURIComponent(`'${targetSheetTitle}'!A1:F500`);
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${clearRange}:clear`,
    { method: 'POST', headers }
  );

  const values = [
    ['순위', '사용자 ID', '닉네임', '포지션', '연간 포인트', '월간 포인트'],
    ...rankings.map((r) => [
      r.rank,
      r.user_id,
      r.nickname,
      r.position,
      r.annual_points,
      r.monthly_points,
    ]),
  ];

  const updateRange = encodeURIComponent(`'${targetSheetTitle}'!A1:F${values.length}`);
  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${updateRange}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers,
      body: JSON.stringify({ values }),
    }
  );

  if (!updateRes.ok) {
    const errBody = await updateRes.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || 'Google Sheets 데이터 기록에 실패했습니다.');
  }

  return { spreadsheetId, spreadsheetUrl, sheetTitle: targetSheetTitle };
}

export interface UserBasicRowForSheet {
  id: string;
  username: string;
  email: string;
  name: string;
  nickname: string;
  phone: string;
  primary_position?: string | null;
  throw_bat_hand?: string | null;
  birth_year?: number | null;
  gender?: string | null;
  height_cm?: number | null;
  weight_kg?: number | null;
  injury_history?: string | null;
  created_at: string;
}

export async function createOrUpdateUsersSheet(params: {
  accessToken: string;
  existingSpreadsheetId?: string | null;
  users: UserBasicRowForSheet[];
}): Promise<{ spreadsheetId: string; spreadsheetUrl: string; sheetTitle: string }> {
  const { accessToken, existingSpreadsheetId, users } = params;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  let spreadsheetId = existingSpreadsheetId || '';
  let spreadsheetUrl = '';
  let targetSheetTitle = '';

  if (spreadsheetId) {
    const metaRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,sheets.properties.title`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (metaRes.ok) {
      const meta = await metaRes.json();
      spreadsheetUrl = meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;
      targetSheetTitle = meta.sheets?.[0]?.properties?.title || '';
    } else {
      spreadsheetId = '';
    }
  }

  if (!spreadsheetId) {
    const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        properties: {
          title: `TB 전체 회원가입 명단 (${new Date().toISOString().slice(0, 10)})`,
        },
        sheets: [{ properties: { title: 'Users' } }],
      }),
    });
    if (!createRes.ok) {
      const errBody = await createRes.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || '회원 정보 Google Sheets 생성에 실패했습니다.');
    }
    const created = await createRes.json();
    spreadsheetId = created.spreadsheetId;
    spreadsheetUrl = created.spreadsheetUrl;
    targetSheetTitle = created.sheets?.[0]?.properties?.title || 'Users';
  }

  const clearRange = encodeURIComponent(`'${targetSheetTitle}'!A1:O1000`);
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${clearRange}:clear`,
    { method: 'POST', headers }
  );

  const values = [
    [
      '번호',
      '사용자 고유 ID',
      '아이디',
      '이메일',
      '이름',
      '닉네임',
      '전화번호',
      '주 포지션',
      '투타 유형',
      '출생 연도',
      '성별',
      '키(cm)',
      '몸무게(kg)',
      '부상 이력',
      '가입일',
    ],
    ...users.map((u, idx) => [
      idx + 1,
      u.id,
      u.username,
      u.email,
      u.name,
      u.nickname,
      u.phone,
      u.primary_position || '미입력',
      u.throw_bat_hand || '-',
      u.birth_year ?? '-',
      u.gender || '-',
      u.height_cm ?? '-',
      u.weight_kg ?? '-',
      u.injury_history || '-',
      u.created_at ? u.created_at.slice(0, 10) : '-',
    ]),
  ];

  const updateRange = encodeURIComponent(`'${targetSheetTitle}'!A1:O${values.length}`);
  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${updateRange}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers,
      body: JSON.stringify({ values }),
    }
  );

  if (!updateRes.ok) {
    const errBody = await updateRes.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || '회원 정보 Google Sheets 데이터 기록에 실패했습니다.');
  }

  return { spreadsheetId, spreadsheetUrl, sheetTitle: targetSheetTitle };
}

