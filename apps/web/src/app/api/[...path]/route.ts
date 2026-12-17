import { NextRequest, NextResponse } from 'next/server';
import {
  ACCESS_COOKIE,
  accessCookie,
  API_URL,
  expiredCookie,
  REFRESH_COOKIE,
  refreshCookie,
  TokenPair,
} from '@/server/session';

/**
 * BFF: o navegador só fala com /api/* (mesma origem). Os tokens vivem em
 * cookies httpOnly e nunca chegam ao JavaScript da página. Este handler
 * anexa o access token, renova via refresh token (com rotação) quando
 * necessário e repassa a resposta da API NestJS.
 */

const PUBLIC_PASSTHROUGH = new Set(['auth/forgot-password', 'auth/reset-password']);
// link público de confirmação de consulta (paciente, sem login): <clinicId>.<segredo>
const PUBLIC_APPOINTMENT = /^public\/appointments\/[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}(\/(confirm|cancel))?$/;
const SESSION_CREATING = new Set(['auth/login', 'auth/register']);

type Ctx = { params: Promise<{ path: string[] }> };

function sameOrigin(req: NextRequest): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host === req.headers.get('host');
  } catch {
    return false;
  }
}

/** Só repassamos JSON ou multipart (upload de anexos); o resto vira JSON. O boundary do multipart vem no próprio header. */
function requestContentType(req: NextRequest): string {
  const ct = req.headers.get('content-type') ?? '';
  return /^(application\/json|multipart\/form-data;\s*boundary=)/i.test(ct) ? ct : 'application/json';
}

async function callApi(path: string, req: NextRequest, body: ArrayBuffer | undefined, accessToken?: string) {
  const url = `${API_URL}/${path}${req.nextUrl.search}`;
  const headers: Record<string, string> = {
    'content-type': requestContentType(req),
    'user-agent': req.headers.get('user-agent') ?? '',
    'x-forwarded-for': req.headers.get('x-forwarded-for') ?? '',
  };
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  return fetch(url, { method: req.method, headers, body, cache: 'no-store' });
}

// Cabeçalhos da API que precisam chegar ao navegador (download de anexos: tipo, nome e proteções).
const RELAYED_HEADERS = ['content-disposition', 'x-content-type-options', 'cache-control'];

async function relay(res: Response, extra?: (r: NextResponse) => void) {
  // bytes, não texto: anexos são binários (PDF, imagens) e seriam corrompidos por res.text()
  const buf = await res.arrayBuffer();
  const headers: Record<string, string> = { 'content-type': res.headers.get('content-type') ?? 'application/json' };
  for (const h of RELAYED_HEADERS) {
    const v = res.headers.get(h);
    if (v) headers[h] = v;
  }
  const out = new NextResponse(buf.byteLength ? buf : null, { status: res.status, headers });
  extra?.(out);
  return out;
}

function applyTokens(res: NextResponse, tokens: TokenPair) {
  res.cookies.set(accessCookie(tokens.accessToken));
  res.cookies.set(refreshCookie(tokens.refreshToken));
}

function clearSession(res: NextResponse) {
  res.cookies.set(expiredCookie(ACCESS_COOKIE, '/'));
  res.cookies.set(expiredCookie(REFRESH_COOKIE, '/api'));
}

async function tryRefresh(req: NextRequest): Promise<TokenPair | null> {
  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return null;
  const res = await fetch(`${API_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': req.headers.get('user-agent') ?? '' },
    body: JSON.stringify({ refreshToken }),
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const data = (await res.json()) as TokenPair;
  return { accessToken: data.accessToken, refreshToken: data.refreshToken };
}

async function handle(req: NextRequest, ctx: Ctx) {
  const { path: segments } = await ctx.params;
  const path = segments.join('/');

  if (!sameOrigin(req)) {
    return NextResponse.json({ message: 'Origem não permitida' }, { status: 403 });
  }

  const raw = ['GET', 'HEAD'].includes(req.method) ? undefined : await req.arrayBuffer();
  const body = raw && raw.byteLength ? raw : undefined;

  // --- rotas públicas sem sessão
  if (PUBLIC_PASSTHROUGH.has(path) || PUBLIC_APPOINTMENT.test(path)) {
    return relay(await callApi(path, req, body));
  }

  // --- login / cadastro: guarda tokens em cookies e devolve só o usuário
  if (SESSION_CREATING.has(path)) {
    const res = await callApi(path, req, body);
    if (!res.ok) return relay(res);
    const data = await res.json();
    const out = NextResponse.json({ user: data.user, clinic: data.clinic ?? null }, { status: res.status });
    applyTokens(out, data as TokenPair);
    return out;
  }

  // --- logout: revoga no servidor e limpa cookies
  if (path === 'auth/logout') {
    const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
    if (refreshToken) {
      await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
        cache: 'no-store',
      }).catch(() => undefined);
    }
    const out = new NextResponse(null, { status: 204 });
    clearSession(out);
    return out;
  }

  // --- rotas autenticadas
  if (path === 'auth/refresh') {
    return NextResponse.json({ message: 'Não permitido' }, { status: 404 });
  }

  let access = req.cookies.get(ACCESS_COOKIE)?.value;
  let renewed: TokenPair | null = null;

  if (!access) {
    renewed = await tryRefresh(req);
    if (!renewed) {
      const out = NextResponse.json({ message: 'Sessão expirada' }, { status: 401 });
      clearSession(out);
      return out;
    }
    access = renewed.accessToken;
  }

  let res = await callApi(path, req, body, access);

  if (res.status === 401 && !renewed) {
    renewed = await tryRefresh(req);
    if (!renewed) {
      const out = NextResponse.json({ message: 'Sessão expirada' }, { status: 401 });
      clearSession(out);
      return out;
    }
    res = await callApi(path, req, body, renewed.accessToken);
  }

  return relay(res, (out) => {
    if (renewed) applyTokens(out, renewed);
  });
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
