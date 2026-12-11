import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * Public capability check used by the guest checkout. Never returns key
 * material — only whether platform-level Razorpay is available.
 */
export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const razorpayEnabled = Boolean(
    (process.env.RAZORPAY_KEY_ID ?? '').trim() &&
      (process.env.RAZORPAY_KEY_SECRET ?? '').trim()
  );
  const upiValidationEnabled = razorpayEnabled;

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    ok: true,
    razorpayEnabled,
    upiValidationEnabled,
  });
}
