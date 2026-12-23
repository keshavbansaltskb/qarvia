import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const SLOW_MS = 100;

/** Slow queries go to the log, without the address: it can hold emails. */
const timedFetch: typeof fetch = async (input, init) => {
  const started = Date.now();
  const response = await fetch(input, init);
  const ms = Date.now() - started;
  if (ms > SLOW_MS) {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
    // The gateway's own time shows whether the query or the distance was slow.
    const inside = response.headers.get('x-envoy-upstream-service-time') ?? '?';
    const edge = response.headers.get('cf-ray')?.split('-')[1] ?? '';
    console.warn('[db slow]', ms, 'ms, inside', inside, path, process.env.VERCEL_REGION ?? '', edge);
  }
  return response;
};

let cachedClient: SupabaseClient | null = null;

/**
 * Supabase shows its address with /rest/v1/ on some pages. The client adds that
 * part itself, so only the first part of a pasted address is used.
 */
export function databaseUrl(value: string): string {
  const trimmed = value.trim();
  try {
    return new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`).origin;
  } catch {
    return trimmed;
  }
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isDatabaseConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(
      databaseUrl(process.env.SUPABASE_URL!),
      process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
      { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: timedFetch } }
    );
  }
  return cachedClient;
}
