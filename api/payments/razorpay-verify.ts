import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabaseAdmin } from '../_lib/db.js';
import { safeEqualHex } from '../_lib/crypto.js';
import { findTableByToken, StoredTable } from '../_lib/security.js';

interface VerifyRestaurantRow {
  id: string;
  status: string;
  payment_config?: {
    razorpayKeySecret?: string;
  };
  tables?: StoredTable[];
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const {
    restaurantId,
    tableId,
    tableToken,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  } = (req.body ?? {}) as {
    restaurantId?: string;
    tableId?: string;
    tableToken?: string;
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
  };

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return res.status(400).json({ ok: false, error: 'Missing Razorpay payment signature fields.' });
  }

  const sb = getSupabaseAdmin();
  let keySecret = '';

  if (sb) {
    // In cloud mode the payment must belong to a real, active restaurant table
    // whose QR token the guest presented. Never accept key material from the
    // client, and never let a guest verify payments for another table.
    if (!restaurantId || !tableId || !tableToken) {
      return res.status(401).json({
        ok: false,
        error: 'Scan the QR code placed on your table to verify this payment.',
      });
    }

    const { data, error } = await sb
      .from('restaurants')
      .select('id, status, payment_config, tables')
      .eq('id', restaurantId)
      .maybeSingle();
    if (error) {
      return res.status(500).json({ ok: false, error: 'Unable to verify this payment.' });
    }

    const restaurant = (data as VerifyRestaurantRow | null) ?? null;
    if (!restaurant || restaurant.status !== 'active') {
      return res.status(404).json({ ok: false, error: 'Restaurant not found or inactive.' });
    }
    if (!findTableByToken(restaurant.tables, tableId, tableToken)) {
      return res.status(403).json({
        ok: false,
        error: 'This table QR is invalid or outdated. Scan the QR on your table again.',
      });
    }

    keySecret = restaurant.payment_config?.razorpayKeySecret?.trim() ?? '';
    if (!keySecret) {
      keySecret = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
    }
  } else {
    // Local-only deployments have no persisted table to check against; only
    // platform credentials may be used.
    keySecret = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
  }

  if (!keySecret) {
    return res.status(400).json({ ok: false, error: 'Razorpay Key Secret unavailable.' });
  }

  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  if (!safeEqualHex(expected, razorpay_signature)) {
    return res.status(400).json({ ok: false, error: 'Invalid Razorpay signature. Payment not verified.' });
  }

  return res.status(200).json({
    ok: true,
    verified: true,
    razorpay_order_id,
    razorpay_payment_id,
  });
}
