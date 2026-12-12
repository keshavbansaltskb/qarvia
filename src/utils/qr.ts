import QRCode from 'qrcode';
import type { Restaurant } from '../types';

export function buildPublicStorefrontUrl(
  baseUrl: string,
  restaurant: Pick<Restaurant, 'slug' | 'customDomain'>,
  tableId?: string,
  preferCustomDomain = false,
  accessToken?: string
): string {
  const secureQuery = accessToken ? `?k=${encodeURIComponent(accessToken)}` : '';
  if (
    preferCustomDomain &&
    restaurant.customDomain.status === 'verified' &&
    restaurant.customDomain.domain
  ) {
    const cleanDomain = restaurant.customDomain.domain
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '');
    return tableId
      ? `https://${cleanDomain}/table/${encodeURIComponent(tableId)}${secureQuery}`
      : `https://${cleanDomain}`;
  }

  const cleanBase = baseUrl.replace(/#.*$/, '').replace(/\/+$/, '');
  const slug = encodeURIComponent(restaurant.slug);
  if (tableId) {
    return `${cleanBase}/r/${slug}/${encodeURIComponent(tableId)}${secureQuery}`;
  }
  return `${cleanBase}/r/${slug}`;
}

export function buildUpiPaymentUri(params: {
  upiId: string;
  merchantName: string;
  amount: number;
  txnRef: string;
  note: string;
}): string {
  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.merchantName.trim() || 'Restaurant',
    tr: params.txnRef,
    tn: params.note,
    am: params.amount.toFixed(2),
    cu: 'INR',
  });
  return `upi://pay?${query.toString()}`;
}

export async function generateQrDataUrl(url: string, darkColor = '#18181B'): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 480,
    margin: 2,
    color: {
      dark: darkColor,
      light: '#FFFFFF',
    },
    errorCorrectionLevel: 'M',
  });
}

export function formatMoney(amount: number, currency = '₹'): string {
  return `${currency}${amount.toFixed(2)}`;
}

export function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
