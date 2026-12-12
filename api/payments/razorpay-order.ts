import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabaseAdmin } from '../_lib/db.js';
import { findTableByToken, StoredTable } from '../_lib/security.js';

interface RestaurantRow {
  id: string;
  status: string;
  currency: string;
  tables?: StoredTable[];
  payment_config?: {
    razorpayKeyId?: string;
    razorpayKeySecret?: string;
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const {
    restaurantId,
    tableId,
    tableToken,
    tip: rawTip,
    amount: clientAmount,
    receipt,
  } = (req.body ?? {}) as {
    restaurantId?: string;
    tableId?: string;
    tableToken?: string;
    tip?: number;
    amount?: number;
    receipt?: string;
  };

  const sb = getSupabaseAdmin();
  let amount = 0;
  let currency = 'INR';
  let keyId = '';
  let keySecret = '';

  if (sb) {
    // Cloud bills are always calculated from the database, never from the
    // browser. This stops a guest from paying ₹1 for a ₹900 table tab and
    // scopes card payments to one token-verified table.
    if (!restaurantId || !tableId || !tableToken) {
      return res.status(401).json({
        ok: false,
        error: 'Scan the QR code placed on your table to pay this bill.',
      });
    }

    const { data, error } = await sb
      .from('restaurants')
      .select('id, status, currency, tables, payment_config')
      .eq('id', restaurantId)
      .maybeSingle();
    if (error) {
      return res.status(500).json({ ok: false, error: 'Unable to load this restaurant.' });
    }
    const restaurant = (data as RestaurantRow | null) ?? null;
    if (!restaurant) {
      return res.status(404).json({ ok: false, error: 'Restaurant not found.' });
    }
    if (restaurant.status !== 'active') {
      return res.status(403).json({ ok: false, error: 'This restaurant is not accepting payments.' });
    }

    const table = findTableByToken(restaurant.tables, tableId, tableToken);
    if (!table) {
      return res.status(403).json({
        ok: false,
        error: 'This table QR is invalid or outdated. Scan the QR on your table again.',
      });
    }

    const { data: unpaidRows, error: unpaidError } = await sb
      .from('table_orders')
      .select('subtotal, tax')
      .eq('restaurant_id', restaurant.id)
      .eq('table_id', table.id)
      .eq('paid', false);
    if (unpaidError) {
      return res.status(500).json({ ok: false, error: 'Unable to calculate this bill.' });
    }
    const subtotal = (unpaidRows ?? []).reduce((sum, order) => sum + Number(order.subtotal), 0);
    const tax = (unpaidRows ?? []).reduce((sum, order) => sum + Number(order.tax), 0);
    const tip = Math.min(100000, Math.max(0, Number(rawTip) || 0));
    amount = Number((subtotal + tax + tip).toFixed(2));
    currency =
      restaurant.currency === '₹'
        ? 'INR'
        : restaurant.currency === '$'
        ? 'USD'
        : restaurant.currency || 'INR';

    const cfg = restaurant.payment_config ?? {};
    keyId = (cfg.razorpayKeyId ?? '').trim();
    keySecret = (cfg.razorpayKeySecret ?? '').trim();
  } else {
    // Local preview without a database: no orders can be persisted anyway, so
    // fall back to the declared amount and platform keys only.
    amount = Math.min(100000, Math.max(0, Number(clientAmount) || 0));
    currency = 'INR';
  }

  if (!amount || amount <= 0) {
    return res.status(400).json({ ok: false, error: 'A valid positive amount is required.' });
  }

  // Platform-level fallback lets every restaurant accept cards immediately.
  // Restaurant-level keys always take priority.
  if (!keyId || !keySecret) {
    keyId = (process.env.RAZORPAY_KEY_ID ?? '').trim();
    keySecret = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
  }

  if (!keyId || !keySecret) {
    return res.status(400).json({
      ok: false,
      error:
        'Razorpay is not configured yet. Add your keys in Payment Gateways or ask the platform admin to set platform Razorpay keys.',
    });
  }

  const amountPaise = Math.round(amount * 100);
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

  try {
    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency,
        receipt: receipt || `tt-${Date.now()}`,
      }),
    });

    const data = (await response.json()) as {
      id?: string;
      amount?: number;
      currency?: string;
      error?: { description?: string };
    };

    if (!response.ok || !data.id) {
      return res.status(response.status || 400).json({
        ok: false,
        error: data.error?.description || 'Razorpay order creation failed.',
      });
    }

    return res.status(200).json({
      ok: true,
      orderId: data.id,
      amount: data.amount,
      currency: data.currency,
      keyId,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach Razorpay API.',
    });
  }
}
