import { hashOtp, hashPassword, safeEqualHex, signToken, verifyToken } from '../_lib/crypto.js';
import { getSupabaseAdmin } from '../_lib/db.js';
import {
  ApiError,
  clientIp,
  rateLimit,
  readBody,
  sendError,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';
import { createOwnerToken, passwordVersion } from '../_lib/security.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') throw new ApiError(405, 'Method not allowed');
    const body = readBody(req);
    const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
    const otpToken = typeof body.otpToken === 'string' ? body.otpToken : '';
    if (!/^\d{6}$/.test(otp)) throw new ApiError(400, 'Enter the 6-digit code.');
    const challenge = verifyToken<{ kind?: string; email: string; otpHash: string; pv: string }>(otpToken);
    if (!challenge || !['otp-signup', 'otp-reset'].includes(challenge.kind ?? '')) {
      throw new ApiError(400, 'This code has expired. Ask for a new one.');
    }

    const sb = getSupabaseAdmin();
    if (!sb) {
      throw new ApiError(503, 'Accounts are not available yet. Please try again later.', 'not_configured');
    }
    // A 6-digit code is only safe when guesses are few.
    const wait = 'Too many wrong codes. Ask for a new one.';
    await rateLimit(sb, 'otp-try', otpToken, 6, 900, wait);
    await rateLimit(sb, 'otp-try-ip', clientIp(req), 40, 900, wait);
    if (!safeEqualHex(challenge.otpHash, hashOtp(challenge.email, otp))) {
      throw new ApiError(400, 'That code is not right. Please check it and try again.');
    }

    if (challenge.kind === 'otp-signup') {
      return res.status(200).json({
        ok: true,
        verifiedEmailToken: signToken({ email: challenge.email, verified: true, via: 'otp' }, 1800),
      });
    }

    const password = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (password.length < 8 || password.length > 200) {
      throw new ApiError(400, 'Use a password with at least 8 characters.');
    }
    const { data, error } = await sb
      .from('restaurants')
      .select('id, owner_email, owner_password_hash')
      .eq('owner_email', challenge.email)
      .limit(1);
    if (error) throw error;
    const row = data?.[0];
    if (!row || passwordVersion(row.owner_password_hash) !== challenge.pv) {
      throw new ApiError(400, 'This code has expired. Ask for a new one.');
    }
    const next = { ...row, owner_password_hash: hashPassword(password) };
    // Matching the old password too means that one code can change it only once.
    const { data: saved, error: saveError } = await sb
      .from('restaurants')
      .update({ owner_password_hash: next.owner_password_hash })
      .eq('id', row.id)
      .eq('owner_password_hash', row.owner_password_hash)
      .select('id');
    if (saveError) throw saveError;
    if (!saved?.length) throw new ApiError(400, 'This code has expired. Ask for a new one.');
    return res.status(200).json({ ok: true, ownerToken: createOwnerToken(next) });
  } catch (err) {
    return sendError(res, err);
  }
}
