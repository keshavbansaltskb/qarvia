import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabaseAdmin, isDatabaseConfigured } from './_lib/db.js';
import { hashPassword, signToken, verifyToken } from './_lib/crypto.js';
import {
  createServerTableToken,
  findTableByToken,
  getAdminSession,
  getOwnerSession,
  ownerPaymentConfig,
  publicPaymentConfig,
  readBearerToken,
  StoredMenuItem,
  StoredTable,
} from './_lib/security.js';

interface RestaurantRow {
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
  custom_domain?: Record<string, unknown>;
  payment_config?: Record<string, unknown>;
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
}

interface OrderRow {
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

interface CallRow {
  id: string;
  restaurant_id: string;
  table_id: string;
  table_label: string;
  reason: string;
  note?: string | null;
  status: string;
  created_at: string;
}

interface PaymentRow {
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

const ORDER_STATUSES = new Set(['pending', 'preparing', 'ready', 'served']);

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function numeric(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function mapRestaurant(row: RestaurantRow, privateView: boolean, includeTokens: boolean) {
  const cfg = (row.payment_config ?? {}) as Record<string, unknown>;
  const domain = (row.custom_domain ?? {}) as Record<string, unknown>;
  return {
    id: row.id,
    slug: row.slug,
    ownerName: privateView ? row.owner_name : '',
    ownerEmail: privateView ? row.owner_email : '',
    ownerPassword: '',
    emailVerified: Boolean(row.email_verified),
    plan: row.plan,
    status: row.status,
    businessType: row.business_type ?? 'restaurant',
    isDemo: false,
    createdAt: row.created_at,
    customDomain: {
      domain: typeof domain.domain === 'string' ? domain.domain : '',
      status: typeof domain.status === 'string' ? domain.status : 'none',
      verificationToken: privateView
        ? typeof domain.verificationToken === 'string'
          ? domain.verificationToken
          : ''
        : '',
      sslActive: Boolean(domain.sslActive),
      updatedAt:
        typeof domain.updatedAt === 'string' ? domain.updatedAt : row.created_at,
    },
    paymentConfig: privateView
      ? ownerPaymentConfig(cfg)
      : publicPaymentConfig(cfg),
    name: row.name,
    cuisineType: row.cuisine_type,
    tagline: row.tagline,
    description: row.description,
    accentColor: row.accent_color,
    currency: row.currency,
    taxRate: numeric(row.tax_rate),
    tables: (Array.isArray(row.tables) ? row.tables : []).map((table) => {
      const copy: StoredTable = { ...table };
      if (!includeTokens) delete copy.accessToken;
      return copy;
    }),
    menu: Array.isArray(row.menu) ? row.menu : [],
    categories: Array.isArray(row.categories) ? row.categories : [],
  };
}

function mapOrder(row: OrderRow) {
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

function mapCall(row: CallRow) {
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

function mapPayment(row: PaymentRow) {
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!isDatabaseConfigured()) {
    return res.status(200).json({ ok: true, configured: false });
  }

  const sb = getSupabaseAdmin()!;
  const admin = getAdminSession(req);
  const owner = admin ? null : getOwnerSession(req);
  const bearerPresent = Boolean(readBearerToken(req));

  if (bearerPresent && !admin && !owner) {
    return res.status(401).json({ ok: false, error: 'Session expired. Please log in again.' });
  }

  if (req.method === 'GET') {
    let restaurantQuery = sb.from('restaurants').select('*').order('created_at', {
      ascending: true,
    });
    if (owner) {
      restaurantQuery = restaurantQuery.eq('id', owner.restaurantId);
    }

    const restRes = await restaurantQuery;
    if (restRes.error) {
      return res.status(500).json({ ok: false, error: restRes.error.message });
    }

    const rows = (restRes.data ?? []) as RestaurantRow[];
    const restaurantIds = rows.map((row) => row.id);

    let orders: ReturnType<typeof mapOrder>[] = [];
    let waiterCalls: ReturnType<typeof mapCall>[] = [];
    let payments: ReturnType<typeof mapPayment>[] = [];

    if ((admin || owner) && restaurantIds.length > 0) {
      const [ordRes, callRes, payRes] = await Promise.all([
        sb
          .from('table_orders')
          .select('*')
          .in('restaurant_id', restaurantIds)
          .order('created_at', { ascending: false }),
        sb
          .from('waiter_calls')
          .select('*')
          .in('restaurant_id', restaurantIds)
          .order('created_at', { ascending: false }),
        sb
          .from('payments')
          .select('*')
          .in('restaurant_id', restaurantIds)
          .order('paid_at', { ascending: false }),
      ]);
      const firstErr = ordRes.error || callRes.error || payRes.error;
      if (firstErr) {
        return res.status(500).json({ ok: false, error: firstErr.message });
      }
      orders = ((ordRes.data ?? []) as OrderRow[]).map(mapOrder);
      waiterCalls = ((callRes.data ?? []) as CallRow[]).map(mapCall);
      payments = ((payRes.data ?? []) as PaymentRow[]).map(mapPayment);
    }

    const privateView = Boolean(admin || owner);
    const restaurants = rows.map((row) =>
      mapRestaurant(row, privateView, privateView)
    );

    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json({
      ok: true,
      configured: true,
      restaurants,
      orders,
      waiterCalls,
      payments,
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const { action, payload } = (req.body ?? {}) as {
    action?: string;
    payload?: Record<string, unknown>;
  };

  if (!action || !payload || typeof payload !== 'object') {
    return res.status(400).json({ ok: false, error: 'Missing action or payload.' });
  }

  const payloadRestaurantId =
    typeof payload.restaurantId === 'string' ? payload.restaurantId : '';

  const restaurantCache = new Map<string, RestaurantRow | null>();
  const getRestaurant = async (id: string): Promise<RestaurantRow | null> => {
    if (!id) return null;
    if (restaurantCache.has(id)) return restaurantCache.get(id) ?? null;
    const { data, error } = await sb
      .from('restaurants')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    const row = (data as RestaurantRow | null) ?? null;
    restaurantCache.set(id, row);
    return row;
  };

  const canManageRestaurant = (restaurantId: string): boolean =>
    Boolean(admin) || Boolean(owner && owner.restaurantId === restaurantId);

  const requireManager = async (
    restaurantId: string
  ): Promise<{ ok: true } | { ok: false; status: number; error: string }> => {
    if (!canManageRestaurant(restaurantId)) {
      return {
        ok: false,
        status: 403,
        error: 'You are not authorized to manage this restaurant.',
      };
    }
    return { ok: true };
  };

  const guestTable = async (
    source: Record<string, unknown>
  ): Promise<
    | { ok: true; restaurant: RestaurantRow; table: StoredTable }
    | { ok: false; status: number; error: string }
  > => {
    const restaurantId =
      typeof source.restaurantId === 'string' ? source.restaurantId : '';
    const tableId = typeof source.tableId === 'string' ? source.tableId : '';
    const tableToken = typeof source.tableToken === 'string' ? source.tableToken : '';
    const restaurant = await getRestaurant(restaurantId);
    if (!restaurant) {
      return { ok: false, status: 404, error: 'Restaurant not found.' };
    }
    if (restaurant.status !== 'active') {
      return {
        ok: false,
        status: 403,
        error: 'This restaurant is not accepting orders right now.',
      };
    }
    const table = findTableByToken(restaurant.tables, tableId, tableToken);
    if (!table) {
      return {
        ok: false,
        status: 403,
        error: 'This table QR is invalid or outdated. Scan the QR on your table again.',
      };
    }
    return { ok: true, restaurant, table };
  };

  try {
    if (action === 'upsert_restaurant') {
      const r = payload;
      const id = typeof r.id === 'string' ? r.id : '';
      const email = cleanText(r.ownerEmail, 160).toLowerCase();

      if (!id || !email) {
        return res.status(400).json({ ok: false, error: 'Restaurant id and owner email are required.' });
      }

      const { data: existingData, error: existingError } = await sb
        .from('restaurants')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (existingError) throw existingError;
      const existing = (existingData as RestaurantRow | null) ?? null;

      if (existing) {
        const auth = await requireManager(id);
        if (!auth.ok) {
          return res.status(auth.status).json({ ok: false, error: auth.error });
        }
      } else {
        // New restaurant: require a recently verified email proof and a unique
        // owner email. This prevents unauthenticated junk workspaces.
        const proofToken = typeof r.emailVerificationToken === 'string'
          ? r.emailVerificationToken
          : '';
        const proof = verifyToken<{ email?: string; verified?: boolean }>(proofToken);
        if (!proof || proof.verified !== true || proof.email !== email) {
          return res.status(403).json({
            ok: false,
            error: 'Verify your email before creating the restaurant.',
          });
        }
        const { data: emailOwner, error: emailError } = await sb
          .from('restaurants')
          .select('id')
          .eq('owner_email', email)
          .maybeSingle();
        if (emailError) throw emailError;
        if (emailOwner && emailOwner.id !== id) {
          return res.status(409).json({
            ok: false,
            error: 'An account with this email already exists. Please log in.',
          });
        }
      }

      const incomingCfg = (r.paymentConfig ?? {}) as Record<string, unknown>;
      const existingCfg = (existing?.payment_config ?? {}) as Record<string, unknown>;
      const mergedCfg: Record<string, unknown> = {
        ...incomingCfg,
        razorpayKeySecret:
          typeof incomingCfg.razorpayKeySecret === 'string' &&
          incomingCfg.razorpayKeySecret.trim()
            ? incomingCfg.razorpayKeySecret.trim()
            : (existingCfg.razorpayKeySecret as string) || '',
      };
      delete mergedCfg.hasRazorpaySecret;

      const passwordHash =
        typeof r.ownerPassword === 'string' && r.ownerPassword.trim()
          ? hashPassword(r.ownerPassword)
          : existing?.owner_password_hash || hashPassword('managed');

      const existingTables =
        existing && Array.isArray(existing.tables) ? existing.tables : [];
      const incomingTables = Array.isArray(r.tables) ? (r.tables as StoredTable[]) : [];
      const tables = incomingTables
        .filter((table) => table && typeof table.id === 'string')
        .map((table) => {
          const previous = existingTables.find((t) => t.id === table.id);
          const token =
            typeof table.accessToken === 'string' && table.accessToken.length >= 20
              ? table.accessToken
              : typeof previous?.accessToken === 'string' && previous.accessToken.length >= 20
              ? previous.accessToken
              : createServerTableToken();
          return { ...table, accessToken: token };
        });

      const { error } = await sb.from('restaurants').upsert({
        id,
        slug: r.slug,
        owner_name: r.ownerName,
        owner_email: email,
        owner_password_hash: passwordHash,
        email_verified: Boolean(r.emailVerified),
        plan: r.plan,
        status: r.status,
        business_type: (r.businessType as string) || 'restaurant',
        name: r.name,
        cuisine_type: r.cuisineType,
        tagline: r.tagline,
        description: r.description,
        accent_color: r.accentColor,
        currency: r.currency,
        tax_rate: r.taxRate,
        custom_domain: r.customDomain,
        payment_config: mergedCfg,
        tables,
        menu: r.menu,
        categories: r.categories ?? [],
        created_at: r.createdAt,
      });
      if (error) throw error;

      return res.status(200).json({
        ok: true,
        ...(existing
          ? {}
          : {
              ownerToken: signToken(
                { role: 'owner', restaurantId: id, email },
                60 * 60 * 24 * 7
              ),
            }),
      });
    }

    if (action === 'insert_order') {
      const context = await guestTable(payload);
      if (!context.ok) {
        return res.status(context.status).json({ ok: false, error: context.error });
      }

      const rawItems = Array.isArray(payload.items) ? payload.items : [];
      if (rawItems.length === 0 || rawItems.length > 60) {
        return res.status(400).json({ ok: false, error: 'Add at least one dish to the order.' });
      }

      const menu = Array.isArray(context.restaurant.menu) ? context.restaurant.menu : [];
      const items: {
        menuItemId: string;
        name: string;
        price: number;
        quantity: number;
        notes?: string;
      }[] = [];

      for (const raw of rawItems) {
        const line = (raw ?? {}) as Record<string, unknown>;
        const menuItemId = typeof line.menuItemId === 'string' ? line.menuItemId : '';
        const match = menu.find((item) => item.id === menuItemId);
        if (!match) {
          return res.status(400).json({
            ok: false,
            error: 'One of the dishes is no longer on the menu. Refresh and try again.',
          });
        }
        if (match.available === false) {
          return res.status(400).json({
            ok: false,
            error: `${match.name} is currently unavailable.`,
          });
        }
        const quantity = Math.min(
          99,
          Math.max(1, Math.floor(numeric(line.quantity) || 1))
        );
        const notes = cleanText(line.notes, 280);
        items.push({
          menuItemId: match.id,
          name: match.name,
          price: round2(numeric(match.price)),
          quantity,
          ...(notes ? { notes } : {}),
        });
      }

      const subtotal = round2(
        items.reduce((sum, item) => sum + item.price * item.quantity, 0)
      );
      const tax = round2(subtotal * numeric(context.restaurant.tax_rate));
      const nowIso = new Date().toISOString();
      const requestedId = typeof payload.id === 'string' ? payload.id : '';
      const orderId = /^[A-Za-z0-9_-]{6,80}$/.test(requestedId)
        ? requestedId
        : crypto.randomUUID();

      const orderRow = {
        id: orderId,
        restaurant_id: context.restaurant.id,
        table_id: context.table.id,
        table_label: context.table.label,
        items,
        subtotal,
        tax,
        status: 'pending',
        paid: false,
        kitchen_notes: cleanText(payload.kitchenNotes, 500) || null,
        created_at: nowIso,
      };
      const { error } = await sb.from('table_orders').insert(orderRow);
      if (error) throw error;

      return res.status(200).json({
        ok: true,
        order: {
          id: orderId,
          restaurantId: orderRow.restaurant_id,
          tableId: orderRow.table_id,
          tableLabel: orderRow.table_label,
          items,
          subtotal,
          tax,
          status: 'pending',
          paid: false,
          kitchenNotes: orderRow.kitchen_notes ?? undefined,
          createdAt: nowIso,
        },
      });
    }

    if (action === 'insert_call') {
      const context = await guestTable(payload);
      if (!context.ok) {
        return res.status(context.status).json({ ok: false, error: context.error });
      }
      const requestedId = typeof payload.id === 'string' ? payload.id : '';
      const callId = /^[A-Za-z0-9_-]{6,80}$/.test(requestedId)
        ? requestedId
        : crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const reason = cleanText(payload.reason, 80) || 'Need Assistance';
      const note = cleanText(payload.note, 280);
      const { error } = await sb.from('waiter_calls').insert({
        id: callId,
        restaurant_id: context.restaurant.id,
        table_id: context.table.id,
        table_label: context.table.label,
        reason,
        note: note || null,
        status: 'open',
        created_at: nowIso,
      });
      if (error) throw error;

      return res.status(200).json({
        ok: true,
        call: {
          id: callId,
          restaurantId: context.restaurant.id,
          tableId: context.table.id,
          tableLabel: context.table.label,
          reason,
          note: note || undefined,
          status: 'open',
          createdAt: nowIso,
        },
      });
    }

    if (action === 'delete_order') {
      const orderId = typeof payload.orderId === 'string' ? payload.orderId : '';
      if (!orderId) {
        return res.status(400).json({ ok: false, error: 'Order id is required.' });
      }
      const { data: orderData, error: orderError } = await sb
        .from('table_orders')
        .select('*')
        .eq('id', orderId)
        .maybeSingle();
      if (orderError) throw orderError;
      const order = (orderData as OrderRow | null) ?? null;
      if (!order) {
        return res.status(404).json({ ok: false, error: 'Order not found.' });
      }

      if (canManageRestaurant(order.restaurant_id)) {
        const { error } = await sb.from('table_orders').delete().eq('id', orderId);
        if (error) throw error;
        return res.status(200).json({ ok: true });
      }

      const context = await guestTable({
        ...payload,
        restaurantId: order.restaurant_id,
        tableId: order.table_id,
      });
      if (!context.ok) {
        return res.status(context.status).json({ ok: false, error: context.error });
      }
      if (order.paid || order.status === 'served') {
        return res.status(403).json({
          ok: false,
          error: 'This order can no longer be removed. Please call a waiter for help.',
        });
      }
      const { error } = await sb
        .from('table_orders')
        .delete()
        .eq('id', orderId)
        .eq('restaurant_id', context.restaurant.id)
        .eq('table_id', context.table.id);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (action === 'record_payment') {
      const context = await guestTable(payload);
      if (!context.ok) {
        return res.status(context.status).json({ ok: false, error: context.error });
      }

      const method =
        payload.method === 'razorpay' || payload.method === 'cash' ? payload.method : 'upi';
      const { data: unpaidData, error: unpaidError } = await sb
        .from('table_orders')
        .select('id, subtotal, tax')
        .eq('restaurant_id', context.restaurant.id)
        .eq('table_id', context.table.id)
        .eq('paid', false);
      if (unpaidError) throw unpaidError;
      const unpaidOrders = (unpaidData ?? []) as Pick<OrderRow, 'id' | 'subtotal' | 'tax'>[];
      if (unpaidOrders.length === 0) {
        return res.status(400).json({ ok: false, error: 'There is no unpaid bill for this table.' });
      }

      const subtotal = round2(
        unpaidOrders.reduce((sum, order) => sum + numeric(order.subtotal), 0)
      );
      const tax = round2(unpaidOrders.reduce((sum, order) => sum + numeric(order.tax), 0));
      const tip = Math.min(100000, Math.max(0, round2(numeric(payload.tip))));
      const total = round2(subtotal + tax + tip);
      const orderIds = unpaidOrders.map((order) => order.id);
      const paymentId = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      let utr: string | null = null;
      let razorpayPaymentId: string | null = null;
      let razorpayOrderId: string | null = null;
      let verificationStatus = 'verified';

      if (method === 'upi') {
        utr = cleanText(payload.utr, 32).replace(/\s+/g, '');
        if (!/^\d{12}$/.test(utr)) {
          return res.status(400).json({
            ok: false,
            error: 'Enter the 12-digit UTR shown in your UPI app.',
          });
        }
        const { data: duplicateUtr, error: duplicateError } = await sb
          .from('payments')
          .select('id')
          .eq('restaurant_id', context.restaurant.id)
          .eq('utr', utr)
          .maybeSingle();
        if (duplicateError) throw duplicateError;
        if (duplicateUtr) {
          return res.status(409).json({
            ok: false,
            error: 'This UTR has already been submitted. Check your UPI app for the correct reference.',
          });
        }
        verificationStatus = 'pending_verification';
      }

      if (method === 'razorpay') {
        razorpayPaymentId = cleanText(payload.razorpayPaymentId, 80);
        razorpayOrderId = cleanText(payload.razorpayOrderId, 80);
        if (!razorpayPaymentId || !razorpayOrderId) {
          return res.status(400).json({
            ok: false,
            error: 'Razorpay payment reference is missing.',
          });
        }

        const cfg = (context.restaurant.payment_config ?? {}) as Record<string, unknown>;
        const keyId =
          (typeof cfg.razorpayKeyId === 'string' && cfg.razorpayKeyId.trim()) ||
          (process.env.RAZORPAY_KEY_ID ?? '').trim();
        const keySecret =
          (typeof cfg.razorpayKeySecret === 'string' && cfg.razorpayKeySecret.trim()) ||
          (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
        if (!keyId || !keySecret) {
          return res.status(400).json({
            ok: false,
            error: 'Card payments are not configured for this restaurant.',
          });
        }

        const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const verifyRes = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`,
          { headers: { Authorization: `Basic ${auth}` } }
        );
        const provider = (await verifyRes.json().catch(() => ({}))) as {
          order_id?: string;
          status?: string;
          amount?: number;
          currency?: string;
        };
        const expectedCurrency = context.restaurant.currency === '₹'
          ? 'INR'
          : context.restaurant.currency;
        if (
          !verifyRes.ok ||
          provider.order_id !== razorpayOrderId ||
          provider.status !== 'captured' ||
          numeric(provider.amount) !== Math.round(total * 100) ||
          (provider.currency && provider.currency !== expectedCurrency)
        ) {
          return res.status(400).json({
            ok: false,
            error: 'Razorpay payment could not be verified for this bill.',
          });
        }
        verificationStatus = 'verified';
      }

      const { error: paymentError } = await sb.from('payments').insert({
        id: paymentId,
        restaurant_id: context.restaurant.id,
        table_id: context.table.id,
        table_label: context.table.label,
        order_ids: orderIds,
        subtotal,
        tax,
        tip,
        total,
        method,
        utr,
        razorpay_payment_id: razorpayPaymentId,
        razorpay_order_id: razorpayOrderId,
        verification_status: verificationStatus,
        last4: cleanText(payload.last4, 4) || null,
        paid_at: nowIso,
      });
      if (paymentError) throw paymentError;

      // UPI stays pending until the restaurant confirms the UTR, but the
      // payment intent is recorded. Card/cash settle the tab immediately.
      if (verificationStatus !== 'pending_verification') {
        const { error: updateError } = await sb
          .from('table_orders')
          .update({ paid: true, payment_id: paymentId })
          .in('id', orderIds);
        if (updateError) throw updateError;
      }

      return res.status(200).json({
        ok: true,
        payment: {
          id: paymentId,
          restaurantId: context.restaurant.id,
          tableId: context.table.id,
          tableLabel: context.table.label,
          orderIds,
          subtotal,
          tax,
          tip,
          total,
          method,
          utr: utr ?? undefined,
          razorpayPaymentId: razorpayPaymentId ?? undefined,
          razorpayOrderId: razorpayOrderId ?? undefined,
          verificationStatus,
          paidAt: nowIso,
        },
      });
    }

    if (action === 'update_order_status') {
      const orderId = typeof payload.orderId === 'string' ? payload.orderId : '';
      const status = typeof payload.status === 'string' ? payload.status : '';
      if (!orderId || !ORDER_STATUSES.has(status)) {
        return res.status(400).json({ ok: false, error: 'Invalid order status update.' });
      }
      const { data: orderData, error: orderError } = await sb
        .from('table_orders')
        .select('restaurant_id')
        .eq('id', orderId)
        .maybeSingle();
      if (orderError) throw orderError;
      if (!orderData) {
        return res.status(404).json({ ok: false, error: 'Order not found.' });
      }
      const auth = await requireManager(orderData.restaurant_id as string);
      if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error });
      const { error } = await sb
        .from('table_orders')
        .update({ status })
        .eq('id', orderId);
      if (error) throw error;
    } else if (action === 'update_call_status') {
      const callId = typeof payload.callId === 'string' ? payload.callId : '';
      const status = typeof payload.status === 'string' ? payload.status : '';
      if (!callId || !['open', 'acknowledged', 'resolved'].includes(status)) {
        return res.status(400).json({ ok: false, error: 'Invalid waiter call update.' });
      }
      const { data: callData, error: callError } = await sb
        .from('waiter_calls')
        .select('restaurant_id')
        .eq('id', callId)
        .maybeSingle();
      if (callError) throw callError;
      if (!callData) {
        return res.status(404).json({ ok: false, error: 'Waiter call not found.' });
      }
      const auth = await requireManager(callData.restaurant_id as string);
      if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error });
      const { error } = await sb
        .from('waiter_calls')
        .update({ status })
        .eq('id', callId);
      if (error) throw error;
    } else if (action === 'update_payment_verification') {
      const paymentId = typeof payload.paymentId === 'string' ? payload.paymentId : '';
      const status =
        payload.verificationStatus === 'verified' ||
        payload.verificationStatus === 'rejected'
          ? payload.verificationStatus
          : '';
      if (!paymentId || !status) {
        return res.status(400).json({ ok: false, error: 'Invalid payment verification update.' });
      }
      const { data: payData, error: payError } = await sb
        .from('payments')
        .select('restaurant_id, order_ids')
        .eq('id', paymentId)
        .maybeSingle();
      if (payError) throw payError;
      if (!payData) {
        return res.status(404).json({ ok: false, error: 'Payment not found.' });
      }
      const auth = await requireManager(payData.restaurant_id as string);
      if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error });

      const { error } = await sb
        .from('payments')
        .update({ verification_status: status })
        .eq('id', paymentId);
      if (error) throw error;

      const orderIds = Array.isArray(payData.order_ids) ? (payData.order_ids as string[]) : [];
      if (orderIds.length > 0) {
        if (status === 'verified') {
          await sb
            .from('table_orders')
            .update({ paid: true, payment_id: paymentId })
            .in('id', orderIds);
        } else {
          await sb
            .from('table_orders')
            .update({ paid: false, payment_id: null })
            .in('id', orderIds);
        }
      }
    } else {
      return res.status(400).json({ ok: false, error: 'Unknown action.' });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Database write failed.',
    });
  }
}
