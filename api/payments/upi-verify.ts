import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * Free UPI payment verification inspired by mynkdev-21/upi-gateway:
 * - If restaurant configured Paytm for Business MID (`paytmMid`), queries Paytm's
 *   transaction status endpoint and verifies TXN_SUCCESS + ORDERID + exact TXNAMOUNT.
 * - Otherwise validates the 12-digit UTR format so the restaurant merchant can confirm
 *   it in their dashboard (ManualVerifier pattern).
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const { txnRef, amount, utr, paytmMid } = (req.body ?? {}) as {
    txnRef?: string;
    amount?: number;
    utr?: string;
    paytmMid?: string;
  };

  if (!txnRef || !amount || amount <= 0) {
    return res.status(400).json({ ok: false, error: 'Transaction reference and amount are required.' });
  }

  // Optional automated Paytm for Business status check (mirrors PaytmBusinessVerifier.php)
  if (paytmMid && paytmMid.trim()) {
    try {
      const payload = encodeURIComponent(JSON.stringify({ MID: paytmMid.trim(), ORDERID: txnRef }));
      const url = `https://securegw.paytm.in/merchant-status/getTxnStatus?JsonData=${payload}`;
      const r = await fetch(url, { headers: { Accept: 'application/json' } });
      const data = (await r.json()) as {
        STATUS?: string;
        ORDERID?: string;
        TXNAMOUNT?: string;
        TXNID?: string;
      };

      const expectedPaise = Math.round(amount * 100);
      const gotPaise = data.TXNAMOUNT ? Math.round(Number(data.TXNAMOUNT) * 100) : 0;

      if (
        data.STATUS === 'TXN_SUCCESS' &&
        data.ORDERID === txnRef &&
        gotPaise === expectedPaise
      ) {
        return res.status(200).json({
          ok: true,
          verificationStatus: 'verified',
          provider: 'paytm_business',
          utr: data.TXNID || utr,
        });
      }
    } catch {
      // Fall through to UTR manual verification if Paytm endpoint unreachable
    }
  }

  const cleanUtr = (utr ?? '').replace(/\s+/g, '');
  if (!/^\d{12}$/.test(cleanUtr)) {
    return res.status(400).json({
      ok: false,
      error: 'UTR must be the 12-digit transaction reference number shown in your UPI app.',
    });
  }

  return res.status(200).json({
    ok: true,
    verificationStatus: 'pending_verification',
    provider: 'upi_manual_utr',
    utr: cleanUtr,
  });
}
