import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError, cleanText } from './http.js';
import {
  isMenuDesignId,
  isPremiumDesign,
  limitsFor,
  type MenuDesignId,
  type PlanLimits,
} from './plans.js';
import { createServerTableToken, type StoredMenuItem, type StoredTable } from './security.js';

type Json = Record<string, unknown>;

export interface RestaurantRow {
  id: string;
  slug: string;
  owner_name: string;
  owner_email: string;
  owner_password_hash: string;
  email_verified: boolean;
  plan: string;
  status: string;
  business_type?: string;
  created_at: string;
  custom_domain?: Json;
  payment_config?: Json;
  name: string;
  cuisine_type: string;
  tagline: string;
  description: string;
  accent_color: string;
  currency: string;
  tax_rate: number | string;
  tables?: StoredTable[];
  menu?: StoredMenuItem[];
  categories?: string[];
  /** Added by the 2026-12-22 migration. Missing on an older database. */
  settings?: Json;
  auth_provider?: string;
  last_login_at?: string | null;
}

export interface OrderRow {
  id: string;
  restaurant_id: string;
  table_id: string;
  table_label: string;
  items: unknown;
  subtotal: number | string;
  tax: number | string;
  status: string;
  paid: boolean;
  payment_id?: string | null;
  kitchen_notes?: string | null;
  created_at: string;
}

export interface CallRow {
  id: string;
  restaurant_id: string;
  table_id: string;
  table_label: string;
  reason: string;
  note?: string | null;
  status: string;
  created_at: string;
}

export interface PaymentRow {
  id: string;
  restaurant_id: string;
  table_id: string;
  table_label: string;
  order_ids: string[] | null;
  subtotal: number | string;
  tax: number | string;
  tip: number | string;
  total: number | string;
  method: string;
  utr?: string | null;
  razorpay_payment_id?: string | null;
  razorpay_order_id?: string | null;
  verification_status?: string | null;
  last4?: string | null;
  paid_at: string;
}

export const round2 = (n: number): number => Number(n.toFixed(2));

export function numeric(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const list = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);

/* ---------------------------------------------------------------- */
/* Reading rows                                                      */
/* ---------------------------------------------------------------- */

/** A plan bought through checkout runs out. One set by the admin does not. */
export function effectivePlan(row: Pick<RestaurantRow, 'plan' | 'settings'>): string {
  const until = str(row.settings?.planUntil);
  return until && Date.parse(until) < Date.now() ? 'starter' : row.plan;
}

/** The design guests really see: a Pro design falls back when Pro is removed. */
export function activeDesign(row: Pick<RestaurantRow, 'plan' | 'settings'>): MenuDesignId {
  const chosen = row.settings?.menuDesign;
  if (!isMenuDesignId(chosen)) return 'classic';
  return isPremiumDesign(chosen) && !limitsFor(effectivePlan(row)).premiumDesigns ? 'classic' : chosen;
}

/**
 * Turning cards on needs Pro (see validatePaymentConfig). A restaurant that
 * already had its own working keys keeps them, so the plan is not checked here.
 */
export function cardPaymentsReady(row: Pick<RestaurantRow, 'payment_config'>): boolean {
  const cfg = row.payment_config ?? {};
  return (
    Boolean(cfg.razorpayEnabled) &&
    Boolean(str(cfg.razorpayKeyId).trim()) &&
    Boolean(str(cfg.razorpayKeySecret).trim())
  );
}

function publicPaymentConfig(row: RestaurantRow): Json {
  const cfg = row.payment_config ?? {};
  const cards = cardPaymentsReady(row);
  return {
    upiEnabled: Boolean(cfg.upiEnabled) && Boolean(str(cfg.upiId)),
    upiId: cfg.upiEnabled ? str(cfg.upiId) : '',
    merchantName: str(cfg.merchantName),
    razorpayEnabled: cards,
    razorpayKeyId: cards ? str(cfg.razorpayKeyId) : '',
    razorpayKeySecret: '',
    hasRazorpaySecret: cards,
    cashEnabled: cfg.cashEnabled !== false,
  };
}

function ownerPaymentConfig(row: RestaurantRow): Json {
  const cfg = row.payment_config ?? {};
  return {
    upiEnabled: Boolean(cfg.upiEnabled),
    upiId: str(cfg.upiId),
    merchantName: str(cfg.merchantName),
    razorpayEnabled: Boolean(cfg.razorpayEnabled),
    razorpayKeyId: str(cfg.razorpayKeyId),
    razorpayKeySecret: '',
    hasRazorpaySecret: Boolean(cfg.razorpayKeySecret),
    cashEnabled: cfg.cashEnabled !== false,
  };
}

export type Audience = 'owner' | 'staff' | 'guest';

/**
 * The only place a restaurant row becomes a response. Everything is listed by
 * name so a new private column cannot leak by accident.
 */
export function mapRestaurant(row: RestaurantRow, audience: Audience, onlyTable?: StoredTable) {
  const owner = audience === 'owner';
  const domain = row.custom_domain ?? {};
  const tables = audience === 'guest' ? (onlyTable ? [onlyTable] : []) : list(row.tables);
  return {
    id: row.id,
    slug: row.slug,
    ownerName: owner ? row.owner_name : '',
    ownerEmail: owner ? row.owner_email : '',
    emailVerified: Boolean(row.email_verified),
    plan: audience === 'guest' ? 'starter' : row.plan,
    status: row.status,
    businessType: row.business_type ?? 'restaurant',
    isDemo: false,
    createdAt: row.created_at,
    lastLoginAt: owner ? row.last_login_at ?? undefined : undefined,
    authProvider: owner ? row.auth_provider ?? 'password' : undefined,
    customDomain: {
      domain: str(domain.domain),
      status: str(domain.status) || 'none',
      verificationToken: owner ? str(domain.verificationToken) : '',
      sslActive: Boolean(domain.sslActive),
      updatedAt: str(domain.updatedAt) || row.created_at,
    },
    paymentConfig: owner ? ownerPaymentConfig(row) : publicPaymentConfig(row),
    name: row.name,
    cuisineType: row.cuisine_type,
    tagline: row.tagline,
    description: row.description,
    accentColor: row.accent_color,
    currency: row.currency,
    taxRate: numeric(row.tax_rate),
    menuDesign: activeDesign(row),
    tables: tables.map((table) => ({
      id: table.id,
      label: table.label,
      seats: table.seats,
      zone: table.zone,
      ...(owner ? { accessToken: table.accessToken } : {}),
    })),
    menu: list(row.menu),
    categories: list(row.categories),
  };
}

export function mapOrder(row: OrderRow) {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    tableId: row.table_id,
    tableLabel: row.table_label,
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: numeric(row.subtotal),
    tax: numeric(row.tax),
    status: row.status,
    paid: Boolean(row.paid),
    paymentId: row.payment_id ?? undefined,
    kitchenNotes: row.kitchen_notes ?? undefined,
    createdAt: row.created_at,
  };
}

export function mapCall(row: CallRow) {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    tableId: row.table_id,
    tableLabel: row.table_label,
    reason: row.reason,
    note: row.note ?? undefined,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function mapPayment(row: PaymentRow) {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    tableId: row.table_id,
    tableLabel: row.table_label,
    orderIds: Array.isArray(row.order_ids) ? row.order_ids : [],
    subtotal: numeric(row.subtotal),
    tax: numeric(row.tax),
    tip: numeric(row.tip),
    total: numeric(row.total),
    method: row.method,
    utr: row.utr ?? undefined,
    razorpayPaymentId: row.razorpay_payment_id ?? undefined,
    razorpayOrderId: row.razorpay_order_id ?? undefined,
    verificationStatus: row.verification_status ?? 'verified',
    last4: row.last4 ?? undefined,
    paidAt: row.paid_at,
  };
}

/**
 * What a table still owes. Orders already covered by a payment the restaurant
 * has yet to confirm are left out, so nobody is asked to pay twice.
 */
export async function openBill(sb: SupabaseClient, restaurantId: string, tableId: string) {
  const [orders, pending] = await Promise.all([
    sb
      .from('table_orders')
      .select('id, subtotal, tax')
      .eq('restaurant_id', restaurantId)
      .eq('table_id', tableId)
      .eq('paid', false),
    sb
      .from('payments')
      .select('order_ids')
      .eq('restaurant_id', restaurantId)
      .eq('table_id', tableId)
      .eq('verification_status', 'pending_verification'),
  ]);
  if (orders.error) throw orders.error;
  if (pending.error) throw pending.error;
  const covered = new Set(
    (pending.data ?? []).flatMap((p) => (Array.isArray(p.order_ids) ? (p.order_ids as string[]) : []))
  );
  const open = (orders.data ?? []).filter((order) => !covered.has(order.id));
  return {
    orderIds: open.map((order) => order.id as string),
    subtotal: round2(open.reduce((sum, order) => sum + numeric(order.subtotal), 0)),
    tax: round2(open.reduce((sum, order) => sum + numeric(order.tax), 0)),
    awaitingConfirmation: covered.size > 0,
    covered,
  };
}

/* ---------------------------------------------------------------- */
/* Validating what an owner sends                                    */
/* ---------------------------------------------------------------- */

const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
const DIETARY = new Set(['veg', 'vegan', 'gf', 'spicy', 'chef-special']);
export const VPA_PATTERN = /^[a-zA-Z0-9.\-_]{2,100}@[a-zA-Z][a-zA-Z0-9.\-_]{1,63}$/;
const DOMAIN_PATTERN = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

export const BUSINESS_TYPE_IDS = ['cafe', 'restaurant', 'bar', 'cloud-kitchen', 'food-truck', 'other'];

function required(value: unknown, max: number, label: string): string {
  const text = cleanText(value, max);
  if (!text) throw new ApiError(400, `${label} is required.`);
  return text;
}

function boundedInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function planLimitError(what: string, limit: number): ApiError {
  return new ApiError(
    403,
    `Your plan includes ${limit} ${what}. Contact us to upgrade and add more.`,
    'plan_limit'
  );
}

/** Going over the limit is blocked. Being over it already is not punished. */
function checkCount(what: string, next: number, current: number, limit: number): void {
  if (next > limit && next > current) throw planLimitError(what, limit);
}

export function validateTables(value: unknown, current: StoredTable[], limits: PlanLimits) {
  if (!Array.isArray(value)) throw new ApiError(400, 'Tables are not in the right format.');
  if (value.length === 0) throw new ApiError(400, 'Keep at least one table.');
  checkCount('tables', value.length, current.length, limits.tables);
  const seen = new Set<string>();
  return value.map((raw): StoredTable => {
    const table = (raw ?? {}) as Json;
    const id = str(table.id);
    if (!ID_PATTERN.test(id) || seen.has(id)) throw new ApiError(400, 'A table has an invalid id.');
    seen.add(id);
    const previous = current.find((t) => t.id === id);
    return {
      id,
      label: required(table.label, 60, 'Table name'),
      seats: boundedInt(table.seats, 1, 100, 4),
      zone: cleanText(table.zone, 60) || 'Main Hall',
      // The key inside the QR code is always made here, never by the browser.
      accessToken: previous?.accessToken || createServerTableToken(),
    };
  });
}

export function validateMenu(value: unknown, current: StoredMenuItem[], limits: PlanLimits) {
  if (!Array.isArray(value)) throw new ApiError(400, 'The menu is not in the right format.');
  checkCount('menu items', value.length, current.length, limits.menuItems);
  const seen = new Set<string>();
  return value.map((raw): StoredMenuItem => {
    const item = (raw ?? {}) as Json;
    const id = str(item.id);
    if (!ID_PATTERN.test(id) || seen.has(id)) throw new ApiError(400, 'A dish has an invalid id.');
    seen.add(id);
    const name = required(item.name, 120, 'Dish name');
    const price = Number(item.price);
    if (!Number.isFinite(price) || price <= 0 || price > 1_000_000) {
      throw new ApiError(400, `Enter a valid price for ${name}.`);
    }
    const calories = Number(item.calories);
    return {
      id,
      name,
      description: cleanText(item.description, 500),
      price: round2(price),
      category: cleanText(item.category, 60) || 'Mains',
      dietary: Array.isArray(item.dietary)
        ? [...new Set(item.dietary.filter((tag): tag is string => DIETARY.has(tag as string)))]
        : [],
      prepMinutes: boundedInt(item.prepMinutes, 1, 600, 10),
      available: item.available !== false,
      ...(Number.isFinite(calories) && calories > 0 && calories <= 20_000
        ? { calories: Math.round(calories) }
        : {}),
    };
  });
}

function validateCategories(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 100) {
    throw new ApiError(400, 'A menu can have up to 100 categories.');
  }
  const names = new Map<string, string>();
  for (const raw of value) {
    const name = cleanText(raw, 60);
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()];
}

function validatePaymentConfig(value: unknown, current: Json, limits: PlanLimits): Json {
  const cfg = (value ?? {}) as Json;
  const upiId = cleanText(cfg.upiId, 170);
  if (upiId && !VPA_PATTERN.test(upiId)) {
    throw new ApiError(400, 'That UPI ID is not valid. Example: yourcafe@okaxis');
  }
  if (cfg.upiEnabled && !upiId) throw new ApiError(400, 'Add your UPI ID to turn on UPI.');
  const keyId = cleanText(cfg.razorpayKeyId, 80);
  if (keyId && !/^rzp_(test|live)_[A-Za-z0-9]+$/.test(keyId)) {
    throw new ApiError(400, 'That Razorpay Key ID is not valid. It starts with rzp_live_ or rzp_test_.');
  }
  const newSecret = cleanText(cfg.razorpayKeySecret, 120);
  const turningCardsOn =
    (Boolean(cfg.razorpayEnabled) && !current.razorpayEnabled) ||
    Boolean(newSecret) ||
    (Boolean(keyId) && keyId !== str(current.razorpayKeyId));
  if (turningCardsOn && !limits.razorpay) {
    throw new ApiError(403, 'Card payments are a Pro feature. Contact us to upgrade.', 'plan_limit');
  }
  return {
    ...current,
    upiEnabled: Boolean(cfg.upiEnabled),
    upiId,
    merchantName: cleanText(cfg.merchantName, 80),
    razorpayEnabled: Boolean(cfg.razorpayEnabled),
    razorpayKeyId: keyId,
    razorpayKeySecret: newSecret || str(current.razorpayKeySecret),
    cashEnabled: cfg.cashEnabled !== false,
  };
}

function validateDomain(value: unknown, current: Json, limits: PlanLimits): Json {
  const domain = cleanText((value as Json | null)?.domain, 253).toLowerCase();
  if (domain === str(current.domain).toLowerCase()) return current;
  const updatedAt = new Date().toISOString();
  if (!domain) {
    return { domain: '', status: 'none', verificationToken: '', sslActive: false, updatedAt };
  }
  if (!limits.customDomain) {
    throw new ApiError(
      403,
      'Custom domains are part of Custom Domain Pro. Contact us to upgrade.',
      'plan_limit'
    );
  }
  if (!DOMAIN_PATTERN.test(domain) || /(^|\.)(keshavbansal\.in|vercel\.app)$/.test(domain)) {
    throw new ApiError(400, 'Enter a domain you own, for example menu.yourrestaurant.in');
  }
  return {
    domain,
    status: 'pending_dns',
    verificationToken: `qv-verify-${crypto.randomBytes(8).toString('hex')}`,
    sslActive: false,
    updatedAt,
  };
}

export function validateSlug(value: unknown): string {
  const slug = cleanText(value, 60).toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/.test(slug)) {
    throw new ApiError(400, 'The link can use 3 to 60 small letters, numbers and hyphens.');
  }
  return slug;
}

/**
 * Turns an owner's change into database columns. Plan, status, email, password
 * and verification are not accepted here at all, whatever the browser sends.
 */
export function buildUpdate(patch: Json, row: RestaurantRow): Json {
  const limits = limitsFor(row.plan);
  const update: Json = {};
  if ('name' in patch) update.name = required(patch.name, 80, 'Restaurant name');
  if ('ownerName' in patch) update.owner_name = required(patch.ownerName, 80, 'Your name');
  if ('businessType' in patch) {
    if (!BUSINESS_TYPE_IDS.includes(str(patch.businessType))) {
      throw new ApiError(400, 'Choose a business type.');
    }
    update.business_type = patch.businessType;
  }
  if ('cuisineType' in patch) update.cuisine_type = required(patch.cuisineType, 80, 'Cuisine');
  if ('tagline' in patch) update.tagline = cleanText(patch.tagline, 160);
  if ('description' in patch) update.description = cleanText(patch.description, 600);
  if ('slug' in patch) update.slug = validateSlug(patch.slug);
  if ('accentColor' in patch) {
    if (!/^#[0-9a-fA-F]{6}$/.test(str(patch.accentColor))) {
      throw new ApiError(400, 'Choose a valid colour.');
    }
    update.accent_color = patch.accentColor;
  }
  if ('currency' in patch) {
    if (!/^[^\s<>"'&\\]{1,4}$/.test(str(patch.currency))) {
      throw new ApiError(400, 'Choose a valid currency.');
    }
    update.currency = patch.currency;
  }
  if ('taxRate' in patch) {
    const rate = Number(patch.taxRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 0.5) {
      throw new ApiError(400, 'Tax must be between 0% and 50%.');
    }
    update.tax_rate = Number(rate.toFixed(4));
  }
  if ('tables' in patch) update.tables = validateTables(patch.tables, list(row.tables), limits);
  if ('menu' in patch) update.menu = validateMenu(patch.menu, list(row.menu), limits);
  if ('categories' in patch) update.categories = validateCategories(patch.categories);
  if ('paymentConfig' in patch) {
    update.payment_config = validatePaymentConfig(
      patch.paymentConfig,
      row.payment_config ?? {},
      limits
    );
  }
  if ('customDomain' in patch) {
    update.custom_domain = validateDomain(patch.customDomain, row.custom_domain ?? {}, limits);
  }
  if ('menuDesign' in patch) {
    if (!isMenuDesignId(patch.menuDesign)) throw new ApiError(400, 'Choose a menu design.');
    if (isPremiumDesign(patch.menuDesign) && !limits.premiumDesigns) {
      throw new ApiError(403, 'This is a Pro design. Contact us to upgrade.', 'plan_limit');
    }
    update.settings = { ...(row.settings ?? {}), menuDesign: patch.menuDesign };
  }
  if (Object.keys(update).length === 0) throw new ApiError(400, 'There is nothing to save.');
  return update;
}
