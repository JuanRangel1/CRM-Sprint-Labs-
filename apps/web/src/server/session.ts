import 'server-only';

export const ACCESS_COOKIE = 'crm_at';
export const REFRESH_COOKIE = 'crm_rt';
export const API_URL = process.env.API_URL ?? 'http://localhost:3001';

const secure = process.env.NODE_ENV === 'production';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export function accessCookie(value: string) {
  return {
    name: ACCESS_COOKIE,
    value,
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 60 * 14, // um pouco menos que o TTL de 15m do token
  };
}

export function refreshCookie(value: string) {
  return {
    name: REFRESH_COOKIE,
    value,
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path: '/api',
    maxAge: 60 * 60 * 24 * 30,
  };
}

export function expiredCookie(name: string, path: string) {
  return { name, value: '', httpOnly: true, secure, sameSite: 'lax' as const, path, maxAge: 0 };
}
