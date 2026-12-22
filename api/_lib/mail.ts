import nodemailer from 'nodemailer';
import { ApiError } from './http.js';

/** Sends one email. Returns false when no email service is set up. */
export async function sendMail(to: string, subject: string, html: string): Promise<boolean> {
  try {
    if (process.env.RESEND_API_KEY) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.MAIL_FROM || 'Qarvia <onboarding@resend.dev>',
          to: [to],
          subject,
          html,
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) throw new Error(`Resend ${response.status}: ${await response.text()}`);
      return true;
    }

    if (process.env.SMTP_USER && process.env.SMTP_PASS) {
      const port = Number(process.env.SMTP_PORT || 465);
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      });
      await transporter.sendMail({
        from: process.env.MAIL_FROM || process.env.SMTP_USER,
        to,
        subject,
        html,
      });
      return true;
    }
  } catch (err) {
    console.error('[mail]', err);
    throw new ApiError(502, 'We could not send the email. Please try again in a minute.');
  }
  return false;
}
