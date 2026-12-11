import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabaseAdmin } from '../_lib/db.js';
import { safeEqualHex } from '../_lib/crypto.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const {
    restaurantId,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    keySecret: clientKeySecret,
  } = (req.body ?? {}) as {
    restaurantId?: string;
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
    keySecret?: string;
  };

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return res.status(400).json({ ok: false, error: 'Missing Razorpay payment signature fields.' });
  }

  let keySecret = (clientKeySecret ?? '').trim();
  const sb = getSupabaseAdmin();
  if (sb && restaurantId) {
    const { data } = await sb
      .from('restaurants')
      .select('payment_config')
      .eq('id', restaurantId)
      .maybeSingle();
    const cfg = data?.payment_config as { razorpayKeySecret?: string } | undefined;
    if (cfg?.razorpayKeySecret) {
      keySecret = cfg.razorpayKeySecret;
    }
  }

  if (!keySecret) {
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
