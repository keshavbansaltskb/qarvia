import crypto from 'node:crypto';
import type { VercelRequest } from '@vercel/node';
import { verifyToken } from './crypto.js';

export interface OwnerSession {
  restaurantId: string;
  email: string;
}

export interface AdminSession {
  email: string;
}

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

export function readBearerToken(req: VercelRequest): string {
  const raw = req.headers.authorization ?? '';
  return raw.startsWith('Bearer ') ? raw.slice(7).trim() : '';
}

export function getAdminSession(req: VercelRequest): AdminSession | null {
  const token = readBearerToken(req);
  if (!token) return null;
  const payload = verifyToken<{ role?: string; email?: string }>(token);
  if (!payload || payload.role !== 'super-admin') return null;
  return { email: payload.email ?? '' };
}

export function getOwnerSession(req: VercelRequest): OwnerSession | null {
  const token = readBearerToken(req);
  if (!token) return null;
  const payload = verifyToken<{ role?: string; restaurantId?: string; email?: string }>(
    token
  );
  if (!payload || payload.role !== 'owner' || !payload.restaurantId) return null;
  return { restaurantId: payload.restaurantId, email: payload.email ?? '' };
}

export function tokenMatches(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length < 16 || b.length < 16 || a.length !== b.length) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createServerTableToken(): string {
  return crypto.randomBytes(18).toString('base64url');
}

export function ensureServerTableTokens(tables: unknown): StoredTable[] {
  if (!Array.isArray(tables)) return [];
  return tables
    .filter((t): t is StoredTable => Boolean(t) && typeof t === 'object' && typeof t.id === 'string')
    .map((table) => ({
      ...table,
      accessToken:
        typeof table.accessToken === 'string' && table.accessToken.length >= 20
          ? table.accessToken
          : createServerTableToken(),
    }));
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
  if (!table || !table.accessToken) return null;
  return tokenMatches(table.accessToken, token) ? table : null;
}

export function publicPaymentConfig(cfg: unknown): Record<string, unknown> {
  const source = (cfg ?? {}) as Record<string, unknown>;
  return {
    upiEnabled: Boolean(source.upiEnabled),
    upiId: typeof source.upiId === 'string' ? source.upiId : '',
    merchantName: typeof source.merchantName === 'string' ? source.merchantName : '',
    razorpayEnabled: Boolean(source.razorpayEnabled),
    razorpayKeyId: typeof source.razorpayKeyId === 'string' ? source.razorpayKeyId : '',
    hasRazorpaySecret: Boolean(source.razorpayKeySecret),
    cashEnabled: source.cashEnabled !== false,
    upiVerified: Boolean(source.upiVerified),
  };
}

export function ownerPaymentConfig(cfg: unknown): Record<string, unknown> {
  const source = (cfg ?? {}) as Record<string, unknown>;
  return {
    ...source,
    razorpayKeySecret: '',
    hasRazorpaySecret: Boolean(source.razorpayKeySecret),
  };
}
