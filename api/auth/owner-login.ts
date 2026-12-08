import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabaseAdmin, isDatabaseConfigured } from '../_lib/db.js';
import { signToken, verifyPassword } from '../_lib/crypto.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const { email, password } = (req.body ?? {}) as {
    email?: string;
    password?: string;
  };

  const cleanEmail = (email ?? '').trim().toLowerCase();
  if (!cleanEmail || !password) {
    return res.status(400).json({ ok: false, error: 'Email and password are required.' });
  }

  if (!isDatabaseConfigured()) {
    return res.status(200).json({ ok: true, mode: 'local' });
  }

  const sb = getSupabaseAdmin()!;
  const { data, error } = await sb
    .from('restaurants')
    .select('id, slug, owner_email, owner_password_hash, status')
    .eq('owner_email', cleanEmail)
    .maybeSingle();

  if (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }

  if (!data || !verifyPassword(password, data.owner_password_hash)) {
    return res.status(401).json({ ok: false, error: 'Invalid email or password.' });
  }

  const ownerToken = signToken(
    { role: 'owner', restaurantId: data.id, email: data.owner_email },
    60 * 60 * 24 * 7
  );

  return res.status(200).json({
    ok: true,
    mode: 'cloud',
    restaurantId: data.id,
    slug: data.slug,
    ownerToken,
  });
}
