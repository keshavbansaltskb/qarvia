/**
 * A complete Qarvia on this computer, with nothing to sign up for.
 *
 * QARVIA_LOCAL_DB=1 npm run dev starts it. The database lives in memory and is
 * empty again after a restart. "Google" is a page that asks which test address
 * to come back with. Nothing here is part of the deployed site.
 */
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createLocalDb, GOOGLE_TOKEN_URL, googleIdToken, installLocalNetwork } from './local-db.js';

export const LOCAL_ADMIN_EMAIL = 'boss@example.com';

export async function startLocalServices() {
  const clientId = 'local-client';
  const codes = new Map<string, { email: string; nonce: string }>();
  Object.assign(process.env, {
    OTP_SECRET: crypto.randomBytes(32).toString('hex'),
    SUPER_ADMIN_EMAILS: LOCAL_ADMIN_EMAIL,
    SUPER_ADMIN_PASSWORD: process.env.QARVIA_LOCAL_ADMIN_PASSWORD || crypto.randomBytes(12).toString('hex'),
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: 'local',
    GOOGLE_TOKEN_URL,
    // Never send real mail from a test run.
    RESEND_API_KEY: '',
    SMTP_USER: '',
    SMTP_PASS: '',
  });
  installLocalNetwork(await createLocalDb(), (url, init) => {
    if (url.href !== GOOGLE_TOKEN_URL) return undefined;
    const person = codes.get(new URLSearchParams(String(init?.body)).get('code') ?? '');
    if (!person) return new Response('{}', { status: 400 });
    const [name] = person.email.split('@');
    return Response.json({
      id_token: googleIdToken({
        aud: clientId,
        iss: 'https://accounts.google.com',
        exp: Date.now() / 1000 + 600,
        email: person.email,
        email_verified: true,
        name,
        nonce: person.nonce,
        sub: person.email,
      }),
    });
  });

  return {
    /** The stand-in for Google's own sign-in page. */
    googlePage(req: IncomingMessage, res: ServerResponse) {
      const url = new URL(req.url ?? '', 'http://localhost');
      const email = url.searchParams.get('as');
      if (email) {
        const code = crypto.randomUUID();
        codes.set(code, { email, nonce: url.searchParams.get('nonce') ?? '' });
        const back = new URL(url.searchParams.get('redirect_uri') ?? '/', 'http://localhost');
        back.searchParams.set('code', code);
        back.searchParams.set('state', url.searchParams.get('state') ?? '');
        res.statusCode = 302;
        res.setHeader('Location', back.toString());
        res.end();
        return;
      }
      const links = ['asha@example.com', 'ravi@example.com', LOCAL_ADMIN_EMAIL].map((address) => {
        const next = new URLSearchParams(url.searchParams);
        next.set('as', address);
        return `<p><a href="/local-google?${next.toString().replace(/&/g, '&amp;')}">${address}</a></p>`;
      });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><title>Local Google stand-in</title><h1>Choose a test account</h1>${links.join('')}`);
    },
  };
}
