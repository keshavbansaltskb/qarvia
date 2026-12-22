import crypto from 'node:crypto';
import { safeEqualHex, signToken, verifyToken } from '../_lib/crypto.js';
import { getSupabaseAdmin } from '../_lib/db.js';
import {
  ApiError,
  cleanEmail,
  cleanText,
  clientIp,
  rateLimit,
  requestOrigin,
  requestUrl,
  sendError,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';
import { createAdminToken, createOwnerToken, googleConfigured, isAdminEmail } from '../_lib/security.js';

type Intent = 'owner' | 'admin';

const PATH = '/api/auth/google';
const FLOW_COOKIE = 'qv_google_flow';
const RESULT_COOKIE = 'qv_google_result';

/** Tests point these at a stand-in. A deployed server always talks to Google. */
function endpoint(name: 'GOOGLE_AUTH_URL' | 'GOOGLE_TOKEN_URL', google: string): string {
  return (!process.env.VERCEL && process.env[name]) || google;
}

function readCookie(req: ApiRequest, name: string): string {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return '';
}

function cookie(req: ApiRequest, name: string, value: string, seconds: number): string {
  const secure = requestOrigin(req).startsWith('https') ? '; Secure' : '';
  return `${name}=${value}; Path=${PATH}; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`;
}

function redirect(res: ApiResponse, location: string, cookies: string[]): void {
  res.statusCode = 302;
  res.setHeader('Set-Cookie', cookies);
  res.setHeader('Location', location);
  res.end();
}

function start(req: ApiRequest, res: ApiResponse, intent: Intent): void {
  const state = crypto.randomBytes(24).toString('base64url');
  const nonce = crypto.randomBytes(24).toString('base64url');
  const verifier = crypto.randomBytes(48).toString('base64url');
  const url = new URL(endpoint('GOOGLE_AUTH_URL', 'https://accounts.google.com/o/oauth2/v2/auth'));
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: requestOrigin(req) + PATH,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  const flow = signToken({ kind: 'google-flow', state, nonce, verifier, intent }, 600);
  redirect(res, url.toString(), [cookie(req, FLOW_COOKIE, flow, 600)]);
}

async function exchangeCode(req: ApiRequest, code: string, verifier: string, nonce: string) {
  const response = await fetch(endpoint('GOOGLE_TOKEN_URL', 'https://oauth2.googleapis.com/token'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: requestOrigin(req) + PATH,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(12_000),
  });
  const tokens = (await response.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!response.ok || !tokens.id_token) {
    throw new Error(`Google token exchange failed: ${response.status} ${tokens.error ?? ''}`);
  }
  // This token came straight from Google over TLS in reply to our own secret,
  // so OpenID Connect lets us rely on its claims without a separate key check.
  const claims = JSON.parse(
    Buffer.from(tokens.id_token.split('.')[1] ?? '', 'base64url').toString('utf8')
  ) as Record<string, unknown>;
  const email = cleanEmail(claims.email);
  if (
    claims.aud !== process.env.GOOGLE_CLIENT_ID ||
    !['https://accounts.google.com', 'accounts.google.com'].includes(String(claims.iss)) ||
    !(Number(claims.exp) > Date.now() / 1000) ||
    claims.nonce !== nonce ||
    claims.email_verified !== true ||
    !email
  ) {
    throw new Error('Google identity claims were not valid.');
  }
  return { email, name: cleanText(claims.name, 80) };
}

async function callback(req: ApiRequest, res: ApiResponse, params: URLSearchParams): Promise<void> {
  const flow = verifyToken<{
    kind?: string;
    state: string;
    nonce: string;
    verifier: string;
    intent: Intent;
  }>(readCookie(req, FLOW_COOKIE));
  const clearFlow = cookie(req, FLOW_COOKIE, '', 0);
  const page = flow?.intent === 'admin' ? '/admin' : '/login';
  const code = params.get('code') ?? '';
  if (
    flow?.kind !== 'google-flow' ||
    !safeEqualHex(flow.state, params.get('state') ?? '') ||
    !code
  ) {
    const reason = params.get('error') === 'access_denied' ? 'cancelled' : 'failed';
    return redirect(res, `${page}?google=${reason}`, [clearFlow]);
  }
  try {
    const person = await exchangeCode(req, code, flow.verifier, flow.nonce);
    const result = signToken({ kind: 'google-result', intent: flow.intent, ...person }, 120);
    return redirect(res, `${page}?google=done`, [
      clearFlow,
      cookie(req, RESULT_COOKIE, result, 120),
    ]);
  } catch (err) {
    console.error('[google]', err);
    return redirect(res, `${page}?google=failed`, [clearFlow]);
  }
}

/** The page picks up its session here, so no token ever sits in a web address. */
async function collect(req: ApiRequest, res: ApiResponse) {
  const result = verifyToken<{ kind?: string; intent: Intent; email: string; name: string }>(
    readCookie(req, RESULT_COOKIE)
  );
  res.setHeader('Set-Cookie', cookie(req, RESULT_COOKIE, '', 0));
  if (result?.kind !== 'google-result') {
    throw new ApiError(400, 'Google sign-in expired. Please try again.');
  }
  if (result.intent === 'admin') {
    if (!isAdminEmail(result.email)) {
      throw new ApiError(403, 'This Google account does not have admin access.');
    }
    return { ok: true, adminToken: createAdminToken(result.email), email: result.email };
  }

  const sb = getSupabaseAdmin();
  if (!sb) {
    throw new ApiError(503, 'Accounts are not available yet. Please try again later.', 'not_configured');
  }
  const { data, error } = await sb
    .from('restaurants')
    .select('id, owner_email, owner_password_hash')
    .eq('owner_email', result.email)
    .limit(1);
  if (error) throw error;
  const row = data?.[0];
  if (row) {
    await sb
      .from('restaurants')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', row.id);
    return { ok: true, ownerToken: createOwnerToken(row) };
  }
  // New here: Google has already proved the email, so no code is needed.
  return {
    ok: true,
    signup: {
      email: result.email,
      name: result.name,
      verifiedEmailToken: signToken({ email: result.email, verified: true, via: 'google' }, 1800),
    },
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!googleConfigured()) {
      throw new ApiError(503, 'Google sign-in is not set up yet.', 'not_configured');
    }
    await rateLimit(getSupabaseAdmin(), 'google-ip', clientIp(req), 60, 900);
    if (req.method === 'POST') return res.status(200).json(await collect(req, res));
    if (req.method !== 'GET') throw new ApiError(405, 'Method not allowed');
    const params = requestUrl(req).searchParams;
    const intent = params.get('start');
    if (intent === 'owner' || intent === 'admin') return start(req, res, intent);
    return await callback(req, res, params);
  } catch (err) {
    return sendError(res, err);
  }
}
