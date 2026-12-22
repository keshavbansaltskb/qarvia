import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { signToken, verifyToken } from './crypto.js';
import type { ApiRequest } from './http.js';

export interface StoredTable {
  id: string;
  label: string;
  seats: number;
  zone: string;
  accessToken?: string;
}

export interface StoredMenuItem {
  id: string;
  name: string;
  description?: string;
  price: number;
  category?: string;
  dietary?: string[];
  prepMinutes?: number;
  available?: boolean;
  calories?: number;
}

export type StaffRole = 'kitchen' | 'waiter';

export type Session =
  | { kind: 'admin'; email: string }
  | { kind: 'owner'; restaurantId: string; email: string; passwordVersion: string }
  | { kind: 'staff'; staffId: string; restaurantId: string; name: string; role: StaffRole };

const STAFF_PREFIX = 'qst_';

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function readBearerToken(req: ApiRequest): string {
  const raw = req.headers.authorization ?? '';
  return raw.startsWith('Bearer ') ? raw.slice(7).trim() : '';
}

/** The only people who can open the super admin. Set in Vercel, comma separated. */
export function adminAllowlist(): string[] {
  return [process.env.SUPER_ADMIN_EMAILS, process.env.SUPER_ADMIN_EMAIL]
    .join(',')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  return adminAllowlist().includes(email.trim().toLowerCase());
}

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function createAdminToken(email: string): string {
  return signToken({ role: 'super-admin', email: email.toLowerCase() }, 60 * 60 * 8);
}

/** Changes when the password changes, so a reset signs out every older session. */
export function passwordVersion(hash: string): string {
  return sha256(hash).slice(0, 16);
}

export function createOwnerToken(row: {
  id: string;
  owner_email: string;
  owner_password_hash: string;
}): string {
  return signToken(
    {
      role: 'owner',
      restaurantId: row.id,
      email: row.owner_email,
      pv: passwordVersion(row.owner_password_hash),
    },
    60 * 60 * 24 * 7
  );
}

export function createStaffToken(): string {
  return STAFF_PREFIX + crypto.randomBytes(24).toString('base64url');
}

/**
 * Admin access is re-checked against the allowlist on every request, so taking
 * an email off the list ends that session at once.
 */
export async function getSession(
  req: ApiRequest,
  sb: SupabaseClient | null
): Promise<Session | null> {
  const token = readBearerToken(req);
  if (!token) return null;

  if (token.startsWith(STAFF_PREFIX)) {
    if (!sb) return null;
    const { data, error } = await sb
      .from('staff_members')
      .select('id, restaurant_id, name, role, last_seen_at')
      .eq('token_hash', sha256(token))
      .maybeSingle();
    if (error || !data) return null;
    if (!data.last_seen_at || Date.now() - Date.parse(data.last_seen_at) > 5 * 60_000) {
      await sb
        .from('staff_members')
        .update({ last_seen_at: new Date().toISOString() })
        .eq('id', data.id);
    }
    return {
      kind: 'staff',
      staffId: data.id,
      restaurantId: data.restaurant_id,
      name: data.name,
      role: data.role,
    };
  }

  const payload = verifyToken<{
    role?: string;
    email?: string;
    restaurantId?: string;
    pv?: string;
  }>(token);
  if (!payload?.email) return null;
  if (payload.role === 'super-admin') {
    return isAdminEmail(payload.email) ? { kind: 'admin', email: payload.email } : null;
  }
  if (payload.role === 'owner' && payload.restaurantId) {
    return {
      kind: 'owner',
      restaurantId: payload.restaurantId,
      email: payload.email,
      passwordVersion: payload.pv ?? '',
    };
  }
  return null;
}

export function tokenMatches(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length < 16 || b.length < 16) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function createServerTableToken(): string {
  return crypto.randomBytes(18).toString('base64url');
}

export function findTableByToken(
  tables: unknown,
  tableId: unknown,
  token: unknown
): StoredTable | null {
  if (typeof tableId !== 'string' || typeof token !== 'string') return null;
  if (!Array.isArray(tables)) return null;
  const table = tables.find(
    (t): t is StoredTable => Boolean(t) && typeof t === 'object' && t.id === tableId
  );
  return table && tokenMatches(table.accessToken, token) ? table : null;
}
