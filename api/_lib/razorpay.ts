import crypto from 'node:crypto';
import { safeEqualHex } from './crypto.js';
import { ApiError } from './http.js';

export interface RazorpayKeys {
  keyId: string;
  keySecret: string;
}

export interface RazorpayPayment {
  id?: string;
  order_id?: string;
  status?: string;
  amount?: number;
  currency?: string;
}

const API = 'https://api.razorpay.com/v1';

function authHeader(keys: RazorpayKeys): string {
  return `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString('base64')}`;
}

export function currencyCode(symbol: string): string {
  return { '₹': 'INR', $: 'USD', '€': 'EUR', '£': 'GBP' }[symbol] ?? symbol;
}

export async function createRazorpayOrder(
  keys: RazorpayKeys,
  amountPaise: number,
  currency: string,
  receipt: string
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${API}/orders`, {
      method: 'POST',
      headers: { Authorization: authHeader(keys), 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: amountPaise, currency, receipt }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err) {
    console.error('[razorpay]', err);
    throw new ApiError(502, 'The card payment service is not responding. Please try again.');
  }
  const data = (await response.json().catch(() => ({}))) as { id?: string; error?: unknown };
  if (!response.ok || !data.id) {
    console.error('[razorpay] order refused', response.status, data.error);
    throw new ApiError(502, 'Card payment could not start. Please pay by UPI or cash.');
  }
  return data.id;
}

export function signatureIsValid(
  keySecret: string,
  orderId: string,
  paymentId: string,
  signature: string
): boolean {
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return safeEqualHex(expected, signature);
}

export async function fetchRazorpayPayment(
  keys: RazorpayKeys,
  paymentId: string
): Promise<RazorpayPayment> {
  let response: Response;
  try {
    response = await fetch(`${API}/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: authHeader(keys) },
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err) {
    console.error('[razorpay]', err);
    throw new ApiError(502, 'The card payment service is not responding. Please try again.');
  }
  if (!response.ok) throw new ApiError(400, 'This card payment could not be verified.');
  return (await response.json()) as RazorpayPayment;
}
