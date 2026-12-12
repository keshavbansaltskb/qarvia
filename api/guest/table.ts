import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabaseAdmin } from '../_lib/db.js';
import {
  findTableByToken,
  publicPaymentConfig,
  StoredTable,
} from '../_lib/security.js';

interface GuestRestaurantRow {
  id: string;
  slug: string;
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
  menu?: unknown[];
  categories?: string[];
}

/**
 * Returns only what a guest at one specific table is allowed to see. The
 * per-table QR token is validated against the database before any tab data is
 * released, and other tables of the same restaurant are never returned.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const sb = getSupabaseAdmin();
  if (!sb) {
    return res.status(200).json({ ok: false, configured: false });
  }

  const url = new URL(req.url ?? '/', `https://${req.headers.host ?? 'localhost'}`);
  const slug = (url.searchParams.get('slug') ?? '').trim();
  const domain = (url.searchParams.get('domain') ?? '').trim().toLowerCase();
  const tableId = (url.searchParams.get('table') ?? '').trim();
  const tableToken = (url.searchParams.get('k') ?? '').trim();

  if (!slug && !domain) {
    return res.status(400).json({ ok: false, error: 'Restaurant is required.' });
  }
  if (!tableId || !tableToken) {
    return res.status(401).json({
      ok: false,
      error: 'Scan the QR code placed on your table to view this tab.',
    });
  }

  let query = sb.from('restaurants').select('*');
  if (slug) {
    query = query.eq('slug', slug);
  } else {
    query = query.contains('custom_domain', { domain });
  }
  const { data, error } = await query.maybeSingle();
  if (error) {
    return res.status(500).json({ ok: false, error: 'Unable to load this table.' });
  }

  const row = (data as GuestRestaurantRow | null) ?? null;
  const domainVerified =
    row &&
    domain &&
    typeof row.custom_domain?.domain === 'string' &&
    row.custom_domain.domain.toLowerCase() === domain &&
    row.custom_domain.status === 'verified';

  if (!row || (domain && !domainVerified)) {
    return res.status(404).json({ ok: false, error: 'Restaurant not found.' });
  }
  if (row.status !== 'active') {
    return res.status(403).json({
      ok: false,
      error: 'This restaurant is not accepting orders right now.',
    });
  }

  const table = findTableByToken(row.tables, tableId, tableToken);
  if (!table) {
    return res.status(403).json({
      ok: false,
      error: 'This table QR is invalid or outdated. Scan the QR on your table again.',
    });
  }

  const [ordersRes, callsRes, paymentsRes] = await Promise.all([
    sb
      .from('table_orders')
      .select('*')
      .eq('restaurant_id', row.id)
      .eq('table_id', table.id)
      .order('created_at', { ascending: false })
      .limit(100),
    sb
      .from('waiter_calls')
      .select('*')
      .eq('restaurant_id', row.id)
      .eq('table_id', table.id)
      .order('created_at', { ascending: false })
      .limit(50),
    sb
      .from('payments')
      .select('*')
      .eq('restaurant_id', row.id)
      .eq('table_id', table.id)
      .order('paid_at', { ascending: false })
      .limit(50),
  ]);

  const firstErr = ordersRes.error || callsRes.error || paymentsRes.error;
  if (firstErr) {
    return res.status(500).json({ ok: false, error: 'Unable to load this table.' });
  }

  const orders = (ordersRes.data ?? []).map((o) => ({
    id: o.id,
    restaurantId: o.restaurant_id,
    tableId: o.table_id,
    tableLabel: o.table_label,
    items: Array.isArray(o.items) ? o.items : [],
    subtotal: Number(o.subtotal),
    tax: Number(o.tax),
    status: o.status,
    paid: Boolean(o.paid),
    paymentId: o.payment_id ?? undefined,
    kitchenNotes: o.kitchen_notes ?? undefined,
    createdAt: o.created_at,
  }));

  const waiterCalls = (callsRes.data ?? []).map((c) => ({
    id: c.id,
    restaurantId: c.restaurant_id,
    tableId: c.table_id,
    tableLabel: c.table_label,
    reason: c.reason,
    note: c.note ?? undefined,
    status: c.status,
    createdAt: c.created_at,
  }));

  const payments = (paymentsRes.data ?? []).map((p) => ({
    id: p.id,
    restaurantId: p.restaurant_id,
    tableId: p.table_id,
    tableLabel: p.table_label,
    orderIds: Array.isArray(p.order_ids) ? p.order_ids : [],
    subtotal: Number(p.subtotal),
    tax: Number(p.tax),
    tip: Number(p.tip),
    total: Number(p.total),
    method: p.method,
    utr: p.utr ?? undefined,
    razorpayPaymentId: p.razorpay_payment_id ?? undefined,
    razorpayOrderId: p.razorpay_order_id ?? undefined,
    verificationStatus: p.verification_status ?? 'verified',
    last4: p.last4 ?? undefined,
    paidAt: p.paid_at,
  }));

  const domainConfig = (row.custom_domain ?? {}) as Record<string, unknown>;

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({
    ok: true,
    configured: true,
    restaurant: {
      id: row.id,
      slug: row.slug,
      ownerName: '',
      ownerEmail: '',
      ownerPassword: '',
      emailVerified: true,
      plan: row.plan,
      status: row.status,
      businessType: row.business_type ?? 'restaurant',
      isDemo: false,
      createdAt: row.created_at,
      customDomain: {
        domain: typeof domainConfig.domain === 'string' ? domainConfig.domain : '',
        status: typeof domainConfig.status === 'string' ? domainConfig.status : 'none',
        verificationToken: '',
        sslActive: Boolean(domainConfig.sslActive),
        updatedAt:
          typeof domainConfig.updatedAt === 'string'
            ? domainConfig.updatedAt
            : row.created_at,
      },
      paymentConfig: publicPaymentConfig(row.payment_config),
      name: row.name,
      cuisineType: row.cuisine_type,
      tagline: row.tagline,
      description: row.description,
      accentColor: row.accent_color,
      currency: row.currency,
      taxRate: Number(row.tax_rate),
      // Only this table is returned. A guest can never switch to another tab
      // by editing the table id in the address bar.
      tables: [
        {
          id: table.id,
          label: table.label,
          seats: table.seats,
          zone: table.zone,
        },
      ],
      menu: Array.isArray(row.menu) ? row.menu : [],
      categories: Array.isArray(row.categories) ? row.categories : [],
    },
    orders,
    waiterCalls,
    payments,
  });
}
