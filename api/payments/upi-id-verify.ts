import type { VercelRequest, VercelResponse } from '@vercel/node';

const VPA_PATTERN = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9.\-_]{1,63}$/;

/**
 * Verifies a merchant UPI ID. When platform Razorpay credentials are present we
 * ask Razorpay to validate the VPA against the bank network. Otherwise we still
 * validate the VPA syntax and clearly report that bank verification is pending.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const upiId = String((req.body ?? {}).upiId ?? '').trim().toLowerCase();
  if (!upiId) {
    return res.status(400).json({ ok: false, error: 'Enter a UPI ID to verify.' });
  }

  const formatValid = VPA_PATTERN.test(upiId);
  if (!formatValid) {
    return res.status(200).json({
      ok: true,
      upiId,
      formatValid: false,
      verified: false,
      message: 'That UPI ID format is not valid. Example: yourcafe@okaxis',
    });
  }

  const keyId = (process.env.RAZORPAY_KEY_ID ?? '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
  if (!keyId || !keySecret) {
    return res.status(200).json({
      ok: true,
      upiId,
      formatValid: true,
      verified: false,
      message:
        'UPI ID format is valid. Bank-level verification needs platform Razorpay keys — guests can still pay using the UPI QR.',
    });
  }

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  try {
    const response = await fetch('https://api.razorpay.com/v1/payments/validate/vpa', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ vpa: upiId }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      valid?: boolean;
      result?: string;
      error?: { description?: string };
    };

    if (!response.ok) {
      return res.status(200).json({
        ok: true,
        upiId,
        formatValid: true,
        verified: false,
        message:
          data.error?.description ||
          'The bank network could not verify this UPI ID right now. It is saved and can still receive UPI QR payments.',
      });
    }

    const verified = data.success === true || data.valid === true;
    return res.status(200).json({
      ok: true,
      upiId,
      formatValid: true,
      verified,
      message: verified
        ? 'UPI ID verified with the bank network.'
        : 'The bank network did not confirm this UPI ID. Check it in your UPI app before saving.',
    });
  } catch {
    return res.status(200).json({
      ok: true,
      upiId,
      formatValid: true,
      verified: false,
      message:
        'Could not reach the verification network. The UPI ID format is valid and can still receive QR payments.',
    });
  }
}
