import crypto from 'node:crypto';
import { hashOtp, signToken } from '../_lib/crypto.js';
import { getSupabaseAdmin } from '../_lib/db.js';
import {
  ApiError,
  cleanEmail,
  cleanText,
  clientIp,
  escapeHtml,
  rateLimit,
  readBody,
  sendError,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';
import { sendMail } from '../_lib/mail.js';
import { passwordVersion } from '../_lib/security.js';

function emailHtml(otp: string, title: string, line: string): string {
  return `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:auto;padding:28px;border:1px solid #e5e0d8;border-radius:16px;background:#ffffff;">
      <h2 style="margin:0 0 8px;color:#1f282e;">${title}</h2>
      <p style="color:#55606a;font-size:14px;margin:0;">${line}</p>
      <div style="margin:20px 0;padding:16px;background:#fff6e8;border:1px solid #ffd89b;border-radius:12px;text-align:center;font-size:28px;font-weight:800;letter-spacing:6px;color:#1f282e;">${otp}</div>
      <p style="color:#7a848c;font-size:12px;margin:0;">This code works for 10 minutes. If you did not ask for it, you can ignore this email.</p>
    </div>`;
}

/** One code sender for two jobs: proving an email at sign-up, and resetting a password. */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') throw new ApiError(405, 'Method not allowed');
    const body = readBody(req);
    const email = cleanEmail(body.email);
    if (!email) throw new ApiError(400, 'Enter a valid email address.');
    const reset = body.mode === 'reset';

    const sb = getSupabaseAdmin();
    if (!sb) {
      throw new ApiError(503, 'Accounts are not available yet. Please try again later.', 'not_configured');
    }
    const wait = 'Too many codes were requested. Please wait a few minutes and try again.';
    // The reply says whether an account exists, so one visitor may ask only a few times.
    await Promise.all([
      rateLimit(sb, 'otp-ip', clientIp(req), 15, 3600, wait),
      rateLimit(sb, 'otp-email', email, 4, 600, wait),
    ]);

    const { data, error } = await sb
      .from('restaurants')
      .select('*')
      .eq('owner_email', email)
      .limit(1);
    if (error) throw error;
    const account = data?.[0];
    if (account && !reset) {
      throw new ApiError(409, 'An account with this email already exists. Please log in instead.', 'account_exists');
    }
    if (reset && !account) {
      throw new ApiError(404, 'There is no Qarvia account with this email. Check the spelling, or create a free account.', 'no_account');
    }
    if (reset && account?.auth_provider === 'google') {
      throw new ApiError(409, 'This account uses Google, so it has no password. Please continue with Google.', 'google_account');
    }

    const otp = String(crypto.randomInt(100_000, 1_000_000));
    const otpToken = signToken(
      {
        kind: reset ? 'otp-reset' : 'otp-signup',
        email,
        otpHash: hashOtp(email, otp),
        // Makes a reset code useless once the password has changed.
        pv: account
          ? passwordVersion(account.owner_password_hash)
          : crypto.randomBytes(8).toString('hex'),
      },
      600
    );

    const name = escapeHtml(cleanText(body.restaurantName, 80));
    const sent = await sendMail(
      email,
      `Your Qarvia code: ${otp}`,
      reset
        ? emailHtml(otp, 'Reset your password', 'Use this code to choose a new Qarvia password.')
        : emailHtml(
            otp,
            'Verify your email',
            `Use this code to finish setting up${name ? ` <strong>${name}</strong>` : ' your restaurant'}.`
          )
    );
    if (sent) return res.status(200).json({ ok: true, otpToken });
    if (process.env.VERCEL) {
      throw new ApiError(
        503,
        'Email codes are not available right now. Please continue with Google.',
        'mail_not_configured'
      );
    }
    // Local development only: there is no mailbox to read the code from.
    return res.status(200).json({ ok: true, otpToken, devOtp: otp });
  } catch (err) {
    return sendError(res, err);
  }
}
