import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabaseAdmin } from '../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const {
    restaurantId,
    amount,
    currency = 'INR',
    receipt,
    keyId: clientKeyId,
    keySecret: clientKeySecret,
  } = (req.body ?? {}) as {
    restaurantId?: string;
    amount?: number;
    currency?: string;
    receipt?: string;
    keyId?: string;
    keySecret?: string;
  };

  if (!amount || amount <= 0) {
    return res.status(400).json({ ok: false, error: 'Valid positive amount is required.' });
  }

  let keyId = (clientKeyId ?? '').trim();
  let keySecret = (clientKeySecret ?? '').trim();

  // Prefer server-stored credentials from Supabase when database is configured
  const sb = getSupabaseAdmin();
  if (sb && restaurantId) {
    const { data } = await sb
      .from('restaurants')
      .select('payment_config')
      .eq('id', restaurantId)
      .maybeSingle();

    const cfg = data?.payment_config as
      | { razorpayKeyId?: string; razorpayKeySecret?: string }
      | undefined;
    if (cfg?.razorpayKeyId && cfg?.razorpayKeySecret) {
      keyId = cfg.razorpayKeyId;
      keySecret = cfg.razorpayKeySecret;
    }
  }

  // Fall back to platform-level credentials so every restaurant can accept
  // cards immediately after signup. Restaurant-level keys always take priority.
  if (!keyId || !keySecret) {
    const platformKeyId = (process.env.RAZORPAY_KEY_ID ?? '').trim();
    const platformKeySecret = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
    if (platformKeyId && platformKeySecret) {
      keyId = platformKeyId;
      keySecret = platformKeySecret;
    }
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
        currency: currency === '₹' ? 'INR' : currency === '$' ? 'USD' : currency,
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
