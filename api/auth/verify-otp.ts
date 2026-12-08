import type { VercelRequest, VercelResponse } from '@vercel/node';
import { hashOtp, safeEqualHex, signToken, verifyToken } from '../_lib/crypto.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const { email, otp, otpToken } = (req.body ?? {}) as {
    email?: string;
    otp?: string;
    otpToken?: string;
  };

  const cleanEmail = (email ?? '').trim().toLowerCase();
  const cleanOtp = (otp ?? '').trim();

  if (!cleanEmail || !cleanOtp || !otpToken) {
    return res.status(400).json({ ok: false, error: 'Email, OTP code, and verification token are required.' });
  }

  const decoded = verifyToken<{ email: string; otpHash: string }>(otpToken);
  if (!decoded) {
    return res.status(400).json({ ok: false, error: 'OTP expired or invalid. Please request a new code.' });
  }

  if (decoded.email !== cleanEmail) {
    return res.status(400).json({ ok: false, error: 'Email does not match the OTP challenge.' });
  }

  const expectedHash = hashOtp(cleanEmail, cleanOtp);
  if (!safeEqualHex(decoded.otpHash, expectedHash)) {
    return res.status(400).json({ ok: false, error: 'Incorrect OTP code. Please try again.' });
  }

  const verifiedEmailToken = signToken({ email: cleanEmail, verified: true }, 1800);
  return res.status(200).json({ ok: true, verifiedEmailToken });
}
