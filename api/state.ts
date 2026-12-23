import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { listNotices } from './_lib/notices.js';
import { hashPassword, unusablePasswordHash, verifyToken } from './_lib/crypto.js';
import { getSupabaseAdmin } from './_lib/db.js';
import { readTip, requireGuestTable } from './_lib/guest.js';
import {
  ApiError,
  cleanEmail,
  cleanText,
  clientIp,
  isMissingSchema,
  MIGRATION_HINT,
  rateLimit,
  readBody,
  sendError,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';
import { limitsFor } from './_lib/plans.js';
import { currencyCode, fetchRazorpayPayment, signatureIsValid } from './_lib/razorpay.js';
import {
  buildUpdate,
  effectivePlan,
  mapCall,
  mapOrder,
  mapPayment,
  mapRestaurant,
  numeric,
  openBill,
  round2,
  validateMenu,
  validateTables,
  type CallRow,
  type OrderRow,
  type PaymentRow,
  type RestaurantRow,
} from './_lib/restaurant.js';
import {
  createOwnerToken,
  createStaffToken,
  getSession,
  passwordVersion,
  readBearerToken,
  sha256,
  type Session,
} from './_lib/security.js';

type Json = Record<string, unknown>;

const ORDER_STATUSES = ['pending', 'preparing', 'ready', 'served'];
const CALL_STATUSES = ['open', 'acknowledged', 'resolved'];
const CLIENT_ID = /^[A-Za-z0-9_-]{6,80}$/;
const HISTORY_LIMIT = 1000;

interface Member {
  row: RestaurantRow;
  role: 'owner' | 'kitchen' | 'waiter';
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

function fail(error: { code?: string; message?: string } | null): void {
  if (error) throw error;
}

/** Loads the caller's own restaurant. There is no way to name another one. */
async function loadMember(sb: SupabaseClient, session: Session | null): Promise<Member> {
  if (!session || session.kind === 'admin') {
    throw new ApiError(401, 'Please log in again.', 'signed_out');
  }
  const { data, error } = await sb
    .from('restaurants')
    .select('*')
    .eq('id', session.restaurantId)
    .maybeSingle();
  fail(error);
  const row = data as RestaurantRow | null;
  if (!row) throw new ApiError(401, 'Please log in again.', 'signed_out');
  row.plan = effectivePlan(row);
  if (session.kind === 'owner') {
    const current =
      row.owner_email === session.email &&
      passwordVersion(row.owner_password_hash) === session.passwordVersion;
    if (!current) throw new ApiError(401, 'Please log in again.', 'signed_out');
    return { row, role: 'owner' };
  }
  return { row, role: session.role };
}

async function listStaff(sb: SupabaseClient, restaurantId: string) {
  const { data, error } = await sb
    .from('staff_members')
    .select('id, name, role, created_at, last_seen_at')
    .eq('restaurant_id', restaurantId)
    .order('created_at', { ascending: true });
  if (isMissingSchema(error)) return { ready: false, staff: [] };
  fail(error);
  return {
    ready: true,
    staff: (data ?? []).map((member) => ({
      id: member.id,
      name: member.name,
      role: member.role,
      createdAt: member.created_at,
      lastSeenAt: member.last_seen_at ?? undefined,
    })),
  };
}

async function readState(sb: SupabaseClient, session: Session | null) {
  if (!session || session.kind === 'admin') {
    throw new ApiError(401, 'Please log in again.', 'signed_out');
  }
  const { restaurantId } = session;
  const owner = session.kind === 'owner';
  let ordersQuery = sb.from('table_orders').select('*').eq('restaurant_id', restaurantId);
  let callsQuery = sb.from('waiter_calls').select('*').eq('restaurant_id', restaurantId);
  if (!owner) {
    // Staff see today's work, not the restaurant's full history.
    const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
    ordersQuery = ordersQuery.gte('created_at', since);
    callsQuery = callsQuery.gte('created_at', since);
  }
  // Asked together to save a trip to the database. When the session turns out to
  // be old, loadMember throws and nothing that was read is sent.
  const [{ row, role }, orders, calls, payments, team, notices] = await Promise.all([
    loadMember(sb, session),
    ordersQuery.order('created_at', { ascending: false }).limit(HISTORY_LIMIT),
    callsQuery.order('created_at', { ascending: false }).limit(HISTORY_LIMIT),
    owner
      ? sb
          .from('payments')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .order('paid_at', { ascending: false })
          .limit(HISTORY_LIMIT)
      : Promise.resolve({ data: [], error: null }),
    owner ? listStaff(sb, restaurantId) : Promise.resolve({ ready: true, staff: [] }),
    owner ? listNotices(sb, restaurantId) : Promise.resolve([]),
  ]);
  const seen = noticesSeen(row);
  fail(orders.error || calls.error || payments.error);
  return {
    ok: true,
    configured: true,
    role,
    restaurants: [mapRestaurant(row, owner ? 'owner' : 'staff')],
    orders: ((orders.data ?? []) as OrderRow[]).map(mapOrder),
    waiterCalls: ((calls.data ?? []) as CallRow[]).map(mapCall),
    payments: ((payments.data ?? []) as PaymentRow[]).map(mapPayment),
    staff: team.staff,
    staffReady: team.ready,
    notices: notices.map((notice) => ({ ...notice, read: notice.id <= seen })),
  };
}

const noticesSeen = (row: RestaurantRow) => numeric(row.settings?.noticesSeen);

/** Remembers the newest notice the owner has opened. */
async function readNotices(sb: SupabaseClient, row: RestaurantRow, payload: Json) {
  const upTo = Number(payload.upTo);
  if (!Number.isSafeInteger(upTo) || upTo < 1) throw new ApiError(400, 'There is nothing to mark as read.');
  if (upTo > noticesSeen(row)) {
    const { error } = await sb
      .from('restaurants')
      .update({ settings: { ...(row.settings ?? {}), noticesSeen: upTo } })
      .eq('id', row.id);
    fail(error);
  }
  return { ok: true };
}

/* ---------------------------------------------------------------- */
/* Owner sign-up                                                     */
/* ---------------------------------------------------------------- */

function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return slug.length >= 3 ? slug : `cafe-${crypto.randomBytes(3).toString('hex')}`;
}

async function createRestaurant(sb: SupabaseClient, req: ApiRequest, payload: Json) {
  await rateLimit(sb, 'signup-ip', clientIp(req), 10, 3600);
  const proof = verifyToken<{ email?: string; verified?: boolean; via?: string }>(
    text(payload.emailVerificationToken)
  );
  const email = cleanEmail(proof?.email);
  if (!proof || proof.verified !== true || !email) {
    throw new ApiError(403, 'Verify your email before creating the restaurant.', 'verify_email');
  }
  const google = proof.via === 'google';
  const password = text(payload.password);
  if (!google && (password.length < 8 || password.length > 200)) {
    throw new ApiError(400, 'Use a password with at least 8 characters.');
  }

  const { data: taken, error: takenError } = await sb
    .from('restaurants')
    .select('id')
    .eq('owner_email', email)
    .limit(1);
  fail(takenError);
  if (taken?.length) {
    throw new ApiError(409, 'An account with this email already exists. Please log in.');
  }

  const id = `rest-${crypto.randomUUID()}`;
  const base = {
    id,
    owner_email: email,
    email_verified: true,
    plan: 'starter',
    status: 'active',
    created_at: new Date().toISOString(),
  };
  // The same checks an owner's later edits go through.
  const profile = buildUpdate(
    {
      name: payload.name,
      ownerName: payload.ownerName,
      businessType: payload.businessType || 'restaurant',
      cuisineType: payload.cuisineType || 'Multi-cuisine',
      tagline: payload.tagline ?? '',
      description: payload.description ?? '',
      accentColor: payload.accentColor || '#E8850C',
      currency: payload.currency || '₹',
      taxRate: payload.taxRate ?? 0.05,
      categories: payload.categories ?? [],
    },
    { ...base, plan: 'starter' } as unknown as RestaurantRow
  );
  const limits = limitsFor('starter');
  const row: Json = {
    ...base,
    ...profile,
    owner_password_hash: google ? unusablePasswordHash() : hashPassword(password),
    tables: validateTables(payload.tables ?? [{ id: 't-1', label: 'Table 1', seats: 4 }], [], limits),
    menu: validateMenu(payload.menu ?? [], [], limits),
    auth_provider: google ? 'google' : 'password',
    last_login_at: base.created_at,
  };

  const wanted = slugify(text(profile.name));
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const slug = attempt === 0 ? wanted : `${wanted}-${crypto.randomBytes(2).toString('hex')}`;
    let result = await sb.from('restaurants').insert({ ...row, slug }).select('*').single();
    if (isMissingSchema(result.error)) {
      delete row.auth_provider;
      delete row.last_login_at;
      result = await sb.from('restaurants').insert({ ...row, slug }).select('*').single();
    }
    if (!result.error) {
      const created = result.data as RestaurantRow;
      return {
        ok: true,
        ownerToken: createOwnerToken(created),
        restaurant: mapRestaurant(created, 'owner'),
      };
    }
    if (result.error.code !== '23505') throw result.error;
    if (/owner_email/.test(`${result.error.message} ${result.error.details}`)) {
      throw new ApiError(409, 'An account with this email already exists. Please log in.');
    }
  }
  throw new ApiError(409, 'That restaurant name is taken. Try a slightly different name.');
}

/* ---------------------------------------------------------------- */
/* Guest actions (need the key from a table's QR code)               */
/* ---------------------------------------------------------------- */

async function insertOrder(sb: SupabaseClient, req: ApiRequest, payload: Json) {
  const { restaurant, table } = await requireGuestTable(sb, payload);
  const busy = 'You have placed many orders in a short time. Please wait a few minutes or call a waiter.';
  await Promise.all([
    rateLimit(sb, 'order-table', `${restaurant.id}:${table.id}`, 15, 300, busy),
    // Generous, because a whole restaurant can share one Wi-Fi address.
    rateLimit(sb, 'order-ip', clientIp(req), 120, 300, busy),
  ]);

  const lines = Array.isArray(payload.items) ? payload.items : [];
  if (lines.length === 0) throw new ApiError(400, 'Add at least one dish to the order.');
  if (lines.length > 60) throw new ApiError(400, 'That is too many dishes for one order.');
  const menu = Array.isArray(restaurant.menu) ? restaurant.menu : [];
  const items = lines.map((raw) => {
    const line = (raw ?? {}) as Json;
    const dish = menu.find((item) => item.id === line.menuItemId);
    if (!dish) {
      throw new ApiError(
        400,
        'One of the dishes is no longer on the menu. Refresh and try again.',
        'menu_changed'
      );
    }
    if (dish.available === false) {
      throw new ApiError(400, `${dish.name} is currently unavailable.`, 'menu_changed');
    }
    const quantity = Number(line.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      throw new ApiError(400, 'Choose a quantity between 1 and 99.');
    }
    const notes = cleanText(line.notes, 280);
    return {
      menuItemId: dish.id,
      name: dish.name,
      price: round2(numeric(dish.price)),
      quantity,
      ...(notes ? { notes } : {}),
    };
  });

  const subtotal = round2(items.reduce((sum, item) => sum + item.price * item.quantity, 0));
  const row: OrderRow = {
    id: CLIENT_ID.test(text(payload.id)) ? text(payload.id) : crypto.randomUUID(),
    restaurant_id: restaurant.id,
    table_id: table.id,
    table_label: table.label,
    items,
    subtotal,
    tax: round2(subtotal * numeric(restaurant.tax_rate)),
    status: 'pending',
    paid: false,
    kitchen_notes: cleanText(payload.kitchenNotes, 500) || null,
    created_at: new Date().toISOString(),
  };
  const { error } = await sb.from('table_orders').insert(row);
  if (error?.code === '23505') {
    // The guest's phone retried after a slow reply: show the first order.
    const { data } = await sb
      .from('table_orders')
      .select('*')
      .eq('id', row.id)
      .eq('restaurant_id', restaurant.id)
      .eq('table_id', table.id)
      .maybeSingle();
    if (data) return { ok: true, order: mapOrder(data as OrderRow) };
    throw new ApiError(409, 'Please place the order again.');
  }
  fail(error);
  return { ok: true, order: mapOrder(row) };
}

async function insertCall(sb: SupabaseClient, req: ApiRequest, payload: Json) {
  const { restaurant, table } = await requireGuestTable(sb, payload);
  const busy = 'Your waiter already has your call. Please give them a moment.';
  await Promise.all([
    rateLimit(sb, 'call-table', `${restaurant.id}:${table.id}`, 6, 300, busy),
    rateLimit(sb, 'call-ip', clientIp(req), 60, 300, busy),
  ]);
  const row: CallRow = {
    id: crypto.randomUUID(),
    restaurant_id: restaurant.id,
    table_id: table.id,
    table_label: table.label,
    reason: cleanText(payload.reason, 80) || 'Need assistance',
    note: cleanText(payload.note, 280) || null,
    status: 'open',
    created_at: new Date().toISOString(),
  };
  fail((await sb.from('waiter_calls').insert(row)).error);
  return { ok: true, call: mapCall(row) };
}

async function cancelOrder(sb: SupabaseClient, payload: Json) {
  const { restaurant, table } = await requireGuestTable(sb, payload);
  const orderId = text(payload.orderId);
  const bill = await openBill(sb, restaurant.id, table.id);
  if (bill.covered.has(orderId)) {
    throw new ApiError(403, 'This order is part of a payment. Please call a waiter for help.');
  }
  // The status check is part of the delete, so an order the kitchen accepts at
  // the same moment is not lost.
  const { data, error } = await sb
    .from('table_orders')
    .delete()
    .eq('id', orderId)
    .eq('restaurant_id', restaurant.id)
    .eq('table_id', table.id)
    .eq('status', 'pending')
    .eq('paid', false)
    .select('id');
  fail(error);
  if (!data?.length) {
    throw new ApiError(
      403,
      'The kitchen has already started this order. Please call a waiter for help.'
    );
  }
  return { ok: true };
}

async function savePayment(sb: SupabaseClient, row: PaymentRow) {
  const { error } = await sb.from('payments').insert(row);
  if (error?.code === '23505') {
    throw new ApiError(409, 'This payment has already been recorded.', 'duplicate_payment');
  }
  fail(error);
  if (row.verification_status === 'verified') {
    await settleOrders(sb, row.restaurant_id, row.id, row.order_ids ?? []);
  }
  return { ok: true, payment: mapPayment(row) };
}

async function settleOrders(
  sb: SupabaseClient,
  restaurantId: string,
  paymentId: string,
  orderIds: string[]
) {
  if (!orderIds.length) return;
  const { error } = await sb
    .from('table_orders')
    .update({ paid: true, payment_id: paymentId })
    .eq('restaurant_id', restaurantId)
    .in('id', orderIds);
  fail(error);
}

async function recordPayment(sb: SupabaseClient, req: ApiRequest, payload: Json) {
  const { restaurant, table } = await requireGuestTable(sb, payload);
  await Promise.all([
    rateLimit(sb, 'pay-table', `${restaurant.id}:${table.id}`, 12, 600),
    rateLimit(sb, 'pay-ip', clientIp(req), 80, 600),
  ]);
  const base = {
    id: crypto.randomUUID(),
    restaurant_id: restaurant.id,
    table_id: table.id,
    table_label: table.label,
    paid_at: new Date().toISOString(),
  };

  if (payload.method === 'razorpay') {
    const cfg = restaurant.payment_config ?? {};
    const keys = { keyId: text(cfg.razorpayKeyId).trim(), keySecret: text(cfg.razorpayKeySecret).trim() };
    if (!keys.keyId || !keys.keySecret) {
      throw new ApiError(400, 'Card payments are not set up for this restaurant.');
    }
    // The bill was priced and signed by razorpay-order when checkout opened, so
    // an order placed meanwhile cannot change what this payment covers.
    const bill = verifyToken<{
      kind?: string;
      restaurantId?: string;
      tableId?: string;
      razorpayOrderId?: string;
      orderIds?: string[];
      subtotal?: number;
      tax?: number;
      tip?: number;
      amountPaise?: number;
    }>(text(payload.billToken));
    const paymentId = cleanText(payload.razorpayPaymentId, 80);
    if (
      !bill ||
      bill.kind !== 'bill' ||
      bill.restaurantId !== restaurant.id ||
      bill.tableId !== table.id ||
      !signatureIsValid(
        keys.keySecret,
        bill.razorpayOrderId ?? '',
        paymentId,
        text(payload.razorpaySignature)
      )
    ) {
      throw new ApiError(400, 'This card payment could not be verified.');
    }
    const paid = await fetchRazorpayPayment(keys, paymentId);
    if (
      paid.order_id !== bill.razorpayOrderId ||
      paid.amount !== bill.amountPaise ||
      paid.currency !== currencyCode(restaurant.currency) ||
      !['captured', 'authorized'].includes(paid.status ?? '')
    ) {
      throw new ApiError(400, 'This card payment could not be verified.');
    }
    const { data: used, error: usedError } = await sb
      .from('payments')
      .select('id')
      .eq('razorpay_payment_id', paymentId)
      .limit(1);
    fail(usedError);
    if (used?.length) {
      throw new ApiError(409, 'This payment has already been recorded.', 'duplicate_payment');
    }
    return savePayment(sb, {
      ...base,
      order_ids: bill.orderIds ?? [],
      subtotal: numeric(bill.subtotal),
      tax: numeric(bill.tax),
      tip: numeric(bill.tip),
      total: round2(numeric(bill.amountPaise) / 100),
      method: 'razorpay',
      utr: null,
      razorpay_payment_id: paymentId,
      razorpay_order_id: bill.razorpayOrderId,
      verification_status: paid.status === 'captured' ? 'verified' : 'pending_verification',
    });
  }

  if (payload.method !== 'upi' && payload.method !== 'cash') {
    throw new ApiError(400, 'Choose how you want to pay.');
  }
  const cfg = restaurant.payment_config ?? {};
  if (payload.method === 'upi' && (!cfg.upiEnabled || !cfg.upiId)) {
    throw new ApiError(400, 'This restaurant does not take UPI here. Please pay another way.');
  }
  if (payload.method === 'cash' && cfg.cashEnabled === false) {
    throw new ApiError(400, 'This restaurant does not take cash here. Please pay another way.');
  }

  const bill = await openBill(sb, restaurant.id, table.id);
  if (!bill.orderIds.length) {
    throw new ApiError(
      400,
      bill.awaitingConfirmation
        ? 'Your payment is already waiting for the restaurant to confirm it.'
        : 'There is no unpaid bill for this table.'
    );
  }
  const tip = payload.method === 'cash' ? 0 : readTip(payload.tip);

  let utr: string | null = null;
  if (payload.method === 'upi') {
    utr = cleanText(payload.utr, 40).replace(/\s+/g, '');
    if (!/^\d{12}$/.test(utr)) {
      throw new ApiError(400, 'Enter the 12-digit UTR shown in your UPI app.');
    }
    const { data: used, error: usedError } = await sb
      .from('payments')
      .select('id')
      .eq('restaurant_id', restaurant.id)
      .eq('utr', utr)
      .neq('verification_status', 'rejected')
      .limit(1);
    fail(usedError);
    if (used?.length) {
      throw new ApiError(409, 'This UTR was already used. Check your UPI app for the right number.');
    }
  }

  // Only the restaurant can say that money really arrived, so UPI and cash both
  // wait for a person to confirm them.
  const result = await savePayment(sb, {
    ...base,
    order_ids: bill.orderIds,
    subtotal: bill.subtotal,
    tax: bill.tax,
    tip,
    total: round2(bill.subtotal + bill.tax + tip),
    method: payload.method,
    utr,
    razorpay_payment_id: null,
    razorpay_order_id: null,
    verification_status: 'pending_verification',
  });
  if (payload.method === 'cash') {
    const { error } = await sb.from('waiter_calls').insert({
      id: crypto.randomUUID(),
      restaurant_id: restaurant.id,
      table_id: table.id,
      table_label: table.label,
      reason: 'Collect cash payment',
      note: `${restaurant.currency}${result.payment.total}`,
      status: 'open',
      created_at: base.paid_at,
    });
    // The payment itself is saved and shows on the payments page either way.
    if (error) console.error('[cash call]', error);
  }
  return result;
}

/* ---------------------------------------------------------------- */
/* Restaurant team actions                                           */
/* ---------------------------------------------------------------- */

async function updateRestaurant(sb: SupabaseClient, row: RestaurantRow, payload: Json) {
  const patch = payload.patch;
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new ApiError(400, 'There is nothing to save.');
  }
  const update = buildUpdate(patch as Json, row);
  if (Array.isArray(update.tables)) {
    const kept = new Set((update.tables as { id: string }[]).map((table) => table.id));
    const removed = (row.tables ?? []).filter((table) => !kept.has(table.id));
    if (removed.length) {
      const { data, error } = await sb
        .from('table_orders')
        .select('table_label')
        .eq('restaurant_id', row.id)
        .eq('paid', false)
        .in('table_id', removed.map((table) => table.id))
        .limit(1);
      fail(error);
      if (data?.length) {
        throw new ApiError(409, `${data[0].table_label} still has an unpaid bill. Settle it first.`);
      }
    }
  }
  const { data, error } = await sb
    .from('restaurants')
    .update(update)
    .eq('id', row.id)
    .select('*')
    .single();
  if (error?.code === '23505') {
    throw new ApiError(409, 'That link is already taken. Choose another one.');
  }
  if (isMissingSchema(error)) throw new ApiError(503, MIGRATION_HINT, 'needs_migration');
  fail(error);
  return { ok: true, restaurant: mapRestaurant(data as RestaurantRow, 'owner') };
}

async function setStatus(
  sb: SupabaseClient,
  table: 'table_orders' | 'waiter_calls',
  restaurantId: string,
  id: string,
  status: string,
  allowed: string[]
) {
  if (!id || !allowed.includes(status)) throw new ApiError(400, 'Choose a valid status.');
  const { data, error } = await sb
    .from(table)
    .update({ status })
    .eq('id', id)
    .eq('restaurant_id', restaurantId)
    .select('id');
  fail(error);
  if (!data?.length) throw new ApiError(404, 'This was already removed.');
  return { ok: true };
}

async function reviewPayment(sb: SupabaseClient, row: RestaurantRow, payload: Json) {
  const status = payload.verificationStatus;
  if (status !== 'verified' && status !== 'rejected') {
    throw new ApiError(400, 'Choose confirm or reject.');
  }
  const { data, error } = await sb
    .from('payments')
    .update({ verification_status: status })
    .eq('id', text(payload.paymentId))
    .eq('restaurant_id', row.id)
    .select('id, order_ids');
  fail(error);
  const payment = data?.[0];
  if (!payment) throw new ApiError(404, 'Payment not found.');
  if (status === 'verified') {
    await settleOrders(sb, row.id, payment.id, (payment.order_ids as string[] | null) ?? []);
  } else {
    // Only reopens orders this very payment had settled.
    const { error: reopenError } = await sb
      .from('table_orders')
      .update({ paid: false, payment_id: null })
      .eq('restaurant_id', row.id)
      .eq('payment_id', payment.id);
    fail(reopenError);
  }
  return { ok: true };
}

/** The guest paid at the counter and left without touching their phone. */
async function settleTable(sb: SupabaseClient, row: RestaurantRow, payload: Json) {
  const table = (row.tables ?? []).find((t) => t.id === payload.tableId);
  if (!table) throw new ApiError(404, 'Table not found.');
  if (payload.method !== 'cash' && payload.method !== 'upi') {
    throw new ApiError(400, 'Choose cash or UPI.');
  }
  const bill = await openBill(sb, row.id, table.id);
  if (!bill.orderIds.length) {
    throw new ApiError(
      400,
      bill.awaitingConfirmation
        ? 'A payment for this table is waiting for you on the Payments page.'
        : 'This table has nothing to pay.'
    );
  }
  return savePayment(sb, {
    id: crypto.randomUUID(),
    restaurant_id: row.id,
    table_id: table.id,
    table_label: table.label,
    order_ids: bill.orderIds,
    subtotal: bill.subtotal,
    tax: bill.tax,
    tip: 0,
    total: round2(bill.subtotal + bill.tax),
    method: payload.method,
    utr: null,
    razorpay_payment_id: null,
    razorpay_order_id: null,
    verification_status: 'verified',
    paid_at: new Date().toISOString(),
  });
}

async function addStaff(sb: SupabaseClient, row: RestaurantRow, payload: Json) {
  const name = cleanText(payload.name, 60);
  if (!name) throw new ApiError(400, 'Enter a name.');
  if (payload.role !== 'kitchen' && payload.role !== 'waiter') {
    throw new ApiError(400, 'Choose kitchen or waiter.');
  }
  const team = await listStaff(sb, row.id);
  if (!team.ready) throw new ApiError(503, MIGRATION_HINT, 'needs_migration');
  const limit = limitsFor(row.plan).staff;
  if (team.staff.length >= limit) {
    throw new ApiError(
      403,
      `Your plan includes ${limit} staff members. Contact us to upgrade and add more.`,
      'plan_limit'
    );
  }
  const token = createStaffToken();
  const member = { id: crypto.randomUUID(), name, role: payload.role };
  const { error } = await sb
    .from('staff_members')
    .insert({ ...member, restaurant_id: row.id, token_hash: sha256(token) });
  fail(error);
  // Shown once. Only a hash is stored, so it cannot be read back later.
  return { ok: true, member: { ...member, createdAt: new Date().toISOString() }, staffToken: token };
}

async function resetStaffLink(sb: SupabaseClient, row: RestaurantRow, payload: Json) {
  const token = createStaffToken();
  const { data, error } = await sb
    .from('staff_members')
    .update({ token_hash: sha256(token), last_seen_at: null })
    .eq('id', text(payload.staffId))
    .eq('restaurant_id', row.id)
    .select('id');
  fail(error);
  if (!data?.length) throw new ApiError(404, 'Staff member not found.');
  return { ok: true, staffToken: token };
}

async function deleteOwn(
  sb: SupabaseClient,
  table: 'staff_members' | 'table_orders',
  restaurantId: string,
  id: string
) {
  const { data, error } = await sb
    .from(table)
    .delete()
    .eq('id', id)
    .eq('restaurant_id', restaurantId)
    .select('id');
  fail(error);
  if (!data?.length) throw new ApiError(404, 'This was already removed.');
  return { ok: true };
}

async function runTeamAction(sb: SupabaseClient, session: Session | null, action: string, payload: Json) {
  const { row, role } = await loadMember(sb, session);
  // Old browsers still send an id. It is never trusted, only checked.
  if (payload.restaurantId !== undefined && payload.restaurantId !== row.id) {
    throw new ApiError(403, 'You cannot manage this restaurant.');
  }
  // Allowed while paused: that is when the news matters most.
  if (action === 'read_notices' && role === 'owner') return readNotices(sb, row, payload);
  if (row.status !== 'active') {
    throw new ApiError(403, 'This restaurant is paused. Contact Qarvia support.', 'suspended');
  }

  if (action === 'update_order_status') {
    return setStatus(sb, 'table_orders', row.id, text(payload.orderId), text(payload.status), ORDER_STATUSES);
  }
  if (action === 'update_call_status') {
    return setStatus(sb, 'waiter_calls', row.id, text(payload.callId), text(payload.status), CALL_STATUSES);
  }
  if (role !== 'owner') throw new ApiError(403, 'Only the restaurant owner can do this.');

  switch (action) {
    case 'update_restaurant':
      return updateRestaurant(sb, row, payload);
    case 'update_payment_verification':
      return reviewPayment(sb, row, payload);
    case 'settle_table':
      return settleTable(sb, row, payload);
    case 'delete_order':
      return deleteOwn(sb, 'table_orders', row.id, text(payload.orderId));
    case 'add_staff':
      return addStaff(sb, row, payload);
    case 'reset_staff_link':
      return resetStaffLink(sb, row, payload);
    case 'remove_staff':
      return deleteOwn(sb, 'staff_members', row.id, text(payload.staffId));
    default:
      throw new ApiError(400, 'Unknown action.');
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const sb = getSupabaseAdmin();
    if (req.method === 'GET') {
      if (!sb) return res.status(200).json({ ok: true, configured: false });
      // A visitor without a session gets no list of restaurants at all.
      if (!readBearerToken(req)) {
        return res.status(200).json({ ok: true, configured: true, restaurants: [] });
      }
      return res.status(200).json(await readState(sb, await getSession(req, sb)));
    }
    if (req.method !== 'POST') throw new ApiError(405, 'Method not allowed');
    if (!sb) {
      throw new ApiError(503, 'Qarvia is not connected to its database yet.', 'not_configured');
    }

    const body = readBody(req);
    const action = text(body.action);
    const payload =
      body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
        ? (body.payload as Json)
        : null;
    if (!action || !payload) throw new ApiError(400, 'Missing action or payload.');

    switch (action) {
      case 'create_restaurant':
        return res.status(200).json(await createRestaurant(sb, req, payload));
      case 'insert_order':
        return res.status(200).json(await insertOrder(sb, req, payload));
      case 'insert_call':
        return res.status(200).json(await insertCall(sb, req, payload));
      case 'cancel_order':
        return res.status(200).json(await cancelOrder(sb, payload));
      case 'record_payment':
        return res.status(200).json(await recordPayment(sb, req, payload));
      default: {
        const session = await getSession(req, sb);
        return res.status(200).json(await runTeamAction(sb, session, action, payload));
      }
    }
  } catch (err) {
    return sendError(res, err);
  }
}
