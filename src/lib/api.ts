const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

let memoryAuthToken: string | null = null;

// Clean up any legacy token previously stored in browser storage
try {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem('diamond_iq_auth_token');
  }
} catch {
  // Ignore restricted storage environments
}

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalized}`;
}

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'TB-App',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (memoryAuthToken) {
    headers['Authorization'] = `Bearer ${memoryAuthToken}`;
  }

  const res = await fetch(apiUrl(path), {
    ...options,
    credentials: 'include',
    headers,
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || '서버 응답을 해석할 수 없습니다.' };
  }

  if (!res.ok) {
    throw new Error(data.error || `요청 실패 (${res.status})`);
  }

  return data as T;
}

export function formatIp(ipOuts: number): string {
  const whole = Math.floor(ipOuts / 3);
  const rem = ipOuts % 3;
  return `${whole}.${rem}`;
}

export function formatRate(val: number): string {
  const s = val.toFixed(3);
  return s.startsWith('0.') ? s.slice(1) : s;
}
