import type { AppRoute, DashboardPage } from './types';
import { DASHBOARD_PAGES } from './types';
import { isAdminHostname, parseAdminSection } from './utils/admin';

export const PUBLIC_SITE = 'https://qarvia.keshavbansal.in';

/** Any other host is a restaurant's own domain, and shows only its menu. */
export const onRestaurantDomain = !/(^|\.)keshavbansal\.in$|(^|\.)vercel\.app$|(^|\.)localhost$|^[\d.]+$|^\[/.test(
  window.location.hostname.toLowerCase()
);

export function parseLocationRoute(): AppRoute {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash.replace(/^#/, '');
  const tableToken = new URLSearchParams(window.location.search).get('k') ?? undefined;
  const parts = (pathname !== '/' ? pathname : hash)
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });

  // The admin subdomain opens the admin console, with sections as deep links.
  if (isAdminHostname()) {
    const section = parseAdminSection(parts[0]);
    if (section) return { view: 'super-admin', section };
  }

  switch (parts[0]) {
    case 'signup':
      return { view: 'auth', mode: 'signup' };
    case 'login':
      return { view: 'auth', mode: 'login' };
    case 'privacy':
    case 'terms':
      return { view: 'legal', doc: parts[0] };
    case 'staff':
      return { view: 'staff' };
    case 'admin':
    case 'super-admin':
      return { view: 'super-admin', section: parseAdminSection(parts[1]) ?? 'overview' };
    case 'dashboard': {
      const page = parts[2] as DashboardPage | undefined;
      return {
        view: 'dashboard',
        slug: parts[1],
        page: page && DASHBOARD_PAGES.includes(page) ? page : undefined,
      };
    }
    case 'r':
    case 'menu':
      if (parts[1]) return { view: 'storefront', slug: parts[1], tableId: parts[2], tableToken };
      break;
    case 'domain':
      if (parts[1]) return { view: 'storefront', customDomain: parts[1], tableId: parts[2], tableToken };
      break;
    case 'table':
      if (parts[1]) {
        return { view: 'storefront', customDomain: window.location.hostname, tableId: parts[1], tableToken };
      }
      break;
  }
  return onRestaurantDomain
    ? { view: 'storefront', customDomain: window.location.hostname }
    : { view: 'home' };
}
