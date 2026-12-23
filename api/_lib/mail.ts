import nodemailer from 'nodemailer';
import { ApiError } from './http.js';

/** Provider errors can quote the address, so it is masked before logging. */
function maskEmails(text: string): string {
  return text.replace(/([\w.+-])[\w.+-]*@([\w-]+(?:\.[\w-]+)+)/g, '$1***@$2');
}

/** The verified sender. EMAIL_FROM is accepted too: the live server uses it. */
export function mailSender(): string {
  const value = (process.env.MAIL_FROM || process.env.EMAIL_FROM || '').trim().replace(/^"([^"]*)"$/, '$1');
  return value && !value.includes('<') ? `Qarvia <${value}>` : value;
}

const unavailable = () =>
  new ApiError(
    503,
    'Email is not working on our side right now, so no code was sent. Please write to info@keshavbansal.in.',
    'mail_unavailable'
  );

/**
 * Sends one email. Returns only after the provider has accepted it, and false
 * when no email service is set up.
 */
export async function sendMail(to: string, subject: string, html: string): Promise<boolean> {
  const from = mailSender();
  try {
    if (process.env.RESEND_API_KEY) {
      if (!from) {
        // Resend's own test address reaches nobody but the account owner.
        console.error('[mail] MAIL_FROM is not set.');
        throw unavailable();
      }
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from, to: [to], subject, html }),
        signal: AbortSignal.timeout(12_000),
      });
      const reply = (await response.json().catch(() => ({}))) as { id?: string; name?: string; message?: string };
      if (response.ok && reply.id) return true;
      console.error('[mail] Resend', response.status, reply.name ?? '', maskEmails(reply.message ?? ''));
      // A refused key, sender or domain does not fix itself in a minute.
      if ([400, 401, 403, 422].includes(response.status)) throw unavailable();
      throw new Error('Resend did not accept the email');
    }

    if (process.env.SMTP_USER && process.env.SMTP_PASS) {
      const port = Number(process.env.SMTP_PORT || 465);
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      });
      await transporter.sendMail({ from: from || process.env.SMTP_USER, to, subject, html });
      return true;
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    console.error('[mail]', maskEmails(err instanceof Error ? err.message : String(err)));
    throw new ApiError(502, 'We could not send the email. Please try again in a minute.', 'mail_failed');
  }
  return false;
}
