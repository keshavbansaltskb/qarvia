import { unusablePasswordHash, verifyPassword } from '../_lib/crypto.js';
import { getSupabaseAdmin } from '../_lib/db.js';
import {
  ApiError,
  cleanEmail,
  clientIp,
  rateLimit,
  readBody,
  sendError,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';
import { createOwnerToken } from '../_lib/security.js';

let decoyHash = '';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') throw new ApiError(405, 'Method not allowed');
    const body = readBody(req);
    const email = cleanEmail(body.email);
    const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
    if (!email || !password) throw new ApiError(400, 'Enter your email and password.');

    const sb = getSupabaseAdmin();
    if (!sb) {
      throw new ApiError(503, 'Accounts are not available yet. Please try again later.', 'not_configured');
    }
    const ip = clientIp(req);
    await Promise.all([
      rateLimit(sb, 'login-ip', ip, 40, 900),
      rateLimit(sb, 'login-email', `${email}|${ip}`, 10, 900),
      rateLimit(sb, 'login-account', email, 60, 900),
    ]);

    const { data, error } = await sb
      .from('restaurants')
      .select('id, slug, owner_email, owner_password_hash')
      .eq('owner_email', email)
      .limit(1);
    if (error) throw error;
    const row = data?.[0];
    // Unknown emails cost the same time, so the reply does not reveal who has
    // an account.
    decoyHash ||= unusablePasswordHash();
    const valid = verifyPassword(password, row?.owner_password_hash ?? decoyHash);
    if (!row || !valid) throw new ApiError(401, 'Wrong email or password.');

    // Not essential for logging in, and the column needs the latest migration.
    await sb
      .from('restaurants')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', row.id);
    return res.status(200).json({ ok: true, restaurantId: row.id, ownerToken: createOwnerToken(row) });
  } catch (err) {
    return sendError(res, err);
  }
}
