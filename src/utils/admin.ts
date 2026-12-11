import type { AdminSection } from '../types';

export const ADMIN_HOSTNAME = 'adminqarvia.keshavbansal.in';
export const ADMIN_LOGIN_URL = `https://${ADMIN_HOSTNAME}`;

export const ADMIN_SECTIONS: AdminSection[] = [
  'overview',
  'restaurants',
  'orders',
  'payments',
  'domains',
  'calls',
  'settings',
];

export function parseAdminSection(value?: string): AdminSection | undefined {
  if (!value) return 'overview';
  const normalized = value.trim().toLowerCase();
  return ADMIN_SECTIONS.find((section) => section === normalized);
}

export function isAdminHostname(
  hostname: string = typeof window !== 'undefined' ? window.location.hostname : ''
): boolean {
  const host = hostname.toLowerCase();
  return host === ADMIN_HOSTNAME || host.startsWith('adminqarvia.');
}

/**
 * Admin link used by the public website footer.
 *
 * - Admin subdomain: opens its own root.
 * - Any keshavbansal.in host: sends visitors to the dedicated admin subdomain.
 * - Localhost / Vercel previews: uses the in-app /admin route so it can be tested
 *   before DNS is configured.
 */
export function getAdminLoginUrl(): string {
  if (typeof window === 'undefined') return ADMIN_LOGIN_URL;
  const host = window.location.hostname.toLowerCase();
  if (isAdminHostname(host)) return window.location.origin;
  if (host === 'keshavbansal.in' || host.endsWith('.keshavbansal.in')) {
    return ADMIN_LOGIN_URL;
  }
  return `${window.location.origin}/admin`;
}
