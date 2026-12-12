import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import nodemailer from 'nodemailer';
import { hashOtp, signToken } from '../_lib/crypto.js';
import { getSupabaseAdmin } from '../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const { email, restaurantName } = (req.body ?? {}) as {
    email?: string;
    restaurantName?: string;
  };

  const cleanEmail = (email ?? '').trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ ok: false, error: 'Please provide a valid email address.' });
  }

  const sb = getSupabaseAdmin();
  if (sb) {
    const { data: existing, error } = await sb
      .from('restaurants')
      .select('id')
      .eq('owner_email', cleanEmail)
      .maybeSingle();
    if (error) {
      return res.status(500).json({ ok: false, error: 'Unable to check this email right now.' });
    }
    if (existing) {
      return res.status(409).json({
        ok: false,
        error: 'An account with this email already exists. Please log in instead.',
      });
    }
  }

  const otp = String(crypto.randomInt(100000, 999999));
  const otpHash = hashOtp(cleanEmail, otp);
  const otpToken = signToken({ email: cleanEmail, otpHash }, 600);

  const subject = `Your Qarvia verification code: ${otp}`;
  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:auto;padding:24px;border:1px solid #f3d8d8;border-radius:16px;">
      <h2 style="margin:0 0 8px;color:#18181b;">Verify your restaurant email</h2>
      <p style="color:#52525b;font-size:14px;">Use this 6-digit OTP to complete registration${restaurantName ? ` for <strong>${restaurantName}</strong>` : ''}:</p>
      <div style="margin:20px 0;padding:16px;background:#fef2f2;border:1px solid #fecaca;border-radius:12px;text-align:center;font-size:28px;font-weight:800;letter-spacing:6px;color:#991b1b;">
        ${otp}
      </div>
      <p style="color:#71717a;font-size:12px;">This code expires in 10 minutes. If you did not request it, you can ignore this email.</p>
    </div>
  `;

  try {
    if (process.env.RESEND_API_KEY) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.MAIL_FROM || 'Qarvia <onboarding@resend.dev>',
          to: [cleanEmail],
          subject,
          html,
        }),
      });
      if (!r.ok) {
        const errText = await r.text();
        return res.status(502).json({ ok: false, error: `Email delivery failed: ${errText}` });
      }
      return res.status(200).json({ ok: true, delivery: 'resend', otpToken });
    }

    if (process.env.SMTP_USER && process.env.SMTP_PASS) {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: Number(process.env.SMTP_PORT || 465),
        secure: Number(process.env.SMTP_PORT || 465) === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });

      await transporter.sendMail({
        from: process.env.MAIL_FROM || process.env.SMTP_USER,
        to: cleanEmail,
        subject,
        html,
      });

      return res.status(200).json({ ok: true, delivery: 'smtp', otpToken });
    }

    // No email provider configured: allow dev preview only outside Vercel production
    if (process.env.VERCEL_ENV === 'production') {
      return res.status(503).json({
        ok: false,
        error: 'Email OTP service not configured. Set RESEND_API_KEY or SMTP_USER/SMTP_PASS in Vercel Environment Variables.',
      });
    }

    return res.status(200).json({
      ok: true,
      delivery: 'dev-preview',
      otpToken,
      devOtp: otp,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to send OTP email.',
    });
  }
}
