import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { signToken, verifyToken } from '../_lib/crypto.js';

function timingSafeMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const expectedEmail = process.env.SUPER_ADMIN_EMAIL;
  const expectedPassword = process.env.SUPER_ADMIN_PASSWORD;

  if (req.method === 'GET') {
    const authHeader = req.headers.authorization ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const payload = verifyToken<{ role: string; email: string }>(token);
    if (!payload || payload.role !== 'super-admin') {
      return res.status(401).json({ ok: false, authenticated: false });
    }
    return res.status(200).json({ ok: true, authenticated: true, email: payload.email });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  if (!expectedEmail || !expectedPassword) {
    return res.status(503).json({
      ok: false,
      error:
        'Super Admin credentials are not configured. Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD in your environment variables.',
    });
  }

  const { email, password } = (req.body ?? {}) as { email?: string; password?: string };
  if (!email || !password) {
    return res.status(400).json({ ok: false, error: 'Admin email and password are required.' });
  }

  const emailOk = timingSafeMatch(email.trim().toLowerCase(), expectedEmail.trim().toLowerCase());
  const passOk = timingSafeMatch(password, expectedPassword);

  if (!emailOk || !passOk) {
    return res.status(401).json({ ok: false, error: 'Invalid Super Admin email or password.' });
  }

  const adminToken = signToken({ role: 'super-admin', email: expectedEmail }, 60 * 60 * 8);
  return res.status(200).json({ ok: true, adminToken, email: expectedEmail });
}
