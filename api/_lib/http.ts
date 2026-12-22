import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface ApiRequest extends IncomingMessage {
  body?: unknown;
}

export interface ApiResponse extends ServerResponse {
  status(code: number): ApiResponse;
  json(data: unknown): ApiResponse | void;
}

/** An error whose message is safe to show to the caller. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string
  ) {
    super(message);
  }
}

export function sendError(res: ApiResponse, err: unknown): void {
  res.setHeader('Cache-Control', 'no-store');
  if (err instanceof ApiError) {
    res.status(err.status).json({ ok: false, error: err.message, code: err.code });
    return;
  }
  // Database and provider messages can name tables, columns or keys, so they go
  // to the server log only.
  console.error('[api]', err);
  res.status(500).json({ ok: false, error: 'Something went wrong. Please try again.' });
}

export function readBody(req: ApiRequest): Record<string, unknown> {
  let body: unknown;
  try {
    // Vercel parses the body here and throws when it is not valid JSON.
    body = req.body;
  } catch {
    throw new ApiError(400, 'The request is not in the right format.');
  }
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
}

export function requestUrl(req: ApiRequest): URL {
  return new URL(req.url ?? '/', 'http://internal');
}

/** Vercel sets x-real-ip itself, so a caller cannot choose its own value there. */
export function clientIp(req: ApiRequest): string {
  const real = req.headers['x-real-ip'];
  if (typeof real === 'string' && real) return real;
  const forwarded = req.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
  return first || req.socket?.remoteAddress || 'unknown';
}

export function requestOrigin(req: ApiRequest): string {
  const forwardedHost = req.headers['x-forwarded-host'];
  const host =
    (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) ||
    req.headers.host ||
    'localhost';
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  return `${local ? 'http' : 'https'}://${host}`;
}

export function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
}

export function cleanEmail(value: unknown): string {
  const email = cleanText(value, 160).toLowerCase();
  return /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(email) ? email : '';
}

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
  );
}

/* ---------------------------------------------------------------- */
/* Rate limiting                                                     */
/* ---------------------------------------------------------------- */

const memory = new Map<string, { count: number; resetAt: number }>();

function memoryLimit(key: string, limit: number, windowSeconds: number): boolean {
  const now = Date.now();
  if (memory.size > 5000) {
    for (const [k, v] of memory) if (v.resetAt < now) memory.delete(k);
  }
  const entry = memory.get(key);
  if (!entry || entry.resetAt < now) {
    memory.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}

/**
 * Counts this request and throws 429 when the limit is passed. The counter
 * lives in Postgres so every serverless instance shares it. Until the database
 * migration has run it falls back to a weaker per-instance counter.
 */
export async function rateLimit(
  sb: SupabaseClient | null,
  scope: string,
  subject: string,
  limit: number,
  windowSeconds: number,
  message = 'Too many attempts. Please wait a few minutes and try again.'
): Promise<void> {
  // Hashed so raw IP addresses and emails are not stored in the counter table.
  const key = `${scope}:${crypto.createHash('sha256').update(subject).digest('hex').slice(0, 32)}`;
  let allowed: boolean | null = null;
  if (sb) {
    const { data, error } = await sb.rpc('qarvia_rate_limit', {
      p_key: key,
      p_limit: limit,
      p_window: windowSeconds,
    });
    if (!error && typeof data === 'boolean') allowed = data;
  }
  if (allowed === null) allowed = memoryLimit(key, limit, windowSeconds);
  if (!allowed) throw new ApiError(429, message, 'rate_limited');
}

/** True when an error only means "the migration has not been run yet". */
export function isMissingSchema(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    ['42P01', '42703', '42883', 'PGRST202', 'PGRST204', 'PGRST205'].includes(error.code ?? '') ||
    /schema cache|does not exist/i.test(error.message ?? '')
  );
}

export const MIGRATION_HINT =
  'This feature needs the latest database update. The platform team has to run it first.';
