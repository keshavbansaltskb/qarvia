import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { signToken, verifyToken } from './_lib/crypto.js';
import { getSupabaseAdmin } from './_lib/db.js';
import {
  ApiError,
  cleanEmail,
  cleanText,
  clientIp,
  isMissingSchema,
  rateLimit,
  readBody,
  sendError,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';
import { PLAN_MONTHLY_INR, type PlanId } from './_lib/plans.js';
import { createRazorpayOrder, fetchRazorpayPayment, signatureIsValid } from './_lib/razorpay.js';
import { getSession, googleConfigured, passwordVersion } from './_lib/security.js';

/**
 * The one switch for Qarvia's own subscription payments. Off unless the server
 * is told otherwise: set BILLING_ENABLED=true in Vercel when Razorpay is ready.
 */
function billingEnabled(): boolean {
  return process.env.BILLING_ENABLED === 'true';
}

const DIRECT_CONTACT = 'Please message us on WhatsApp or email instead.';

async function saveUpgradeRequest(
  sb: SupabaseClient | null,
  req: ApiRequest,
  body: Record<string, unknown>
) {
  // People never see this field. Bots fill it in.
  if (cleanText(body.website, 200)) return { ok: true };
  const name = cleanText(body.name, 80);
  const email = cleanEmail(body.email);
  const phone = cleanText(body.phone, 24);
  const plan = body.plan === 'enterprise' ? 'enterprise' : 'pro';
  if (!name) throw new ApiError(400, 'Enter your name.');
  if (!email) throw new ApiError(400, 'Enter a valid email address.');
  if (phone && !/^\+?[0-9 ()-]{7,20}$/.test(phone)) {
    throw new ApiError(400, 'Enter a valid phone number.');
  }
  if (!sb) {
    throw new ApiError(503, `We could not save your request. ${DIRECT_CONTACT}`, 'not_configured');
  }
  await rateLimit(
    sb,
    'upgrade-ip',
    clientIp(req),
    5,
    3600,
    `You have sent a few requests already. ${DIRECT_CONTACT}`
  );
  // Linked to a restaurant only when the owner is really signed in.
  const session = await getSession(req, sb);
  const { error } = await sb.from('upgrade_requests').insert({
    id: crypto.randomUUID(),
    restaurant_id: session?.kind === 'owner' ? session.restaurantId : null,
    name,
    email,
    phone,
    restaurant_name: cleanText(body.restaurantName, 80),
    plan,
    message: cleanText(body.message, 1000),
  });
  if (isMissingSchema(error)) {
    throw new ApiError(503, `We could not save your request. ${DIRECT_CONTACT}`, 'needs_migration');
  }
  if (error) throw error;
  return { ok: true };
}

/* Only reachable when billingEnabled() is true. */

function platformKeys() {
  const keyId = (process.env.RAZORPAY_KEY_ID ?? '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
  if (!keyId || !keySecret) throw new ApiError(503, 'Payments are not set up yet.', 'not_configured');
  return { keyId, keySecret };
}

async function ownerRow(sb: SupabaseClient, req: ApiRequest) {
  const session = await getSession(req, sb);
  if (session?.kind !== 'owner') throw new ApiError(401, 'Please log in again.', 'signed_out');
  const { data, error } = await sb
    .from('restaurants')
    .select('id, settings, owner_password_hash')
    .eq('id', session.restaurantId)
    .maybeSingle();
  if (error) throw error;
  if (!data || passwordVersion(data.owner_password_hash) !== session.passwordVersion) {
    throw new ApiError(401, 'Please log in again.', 'signed_out');
  }
  return data;
}

async function createCheckout(sb: SupabaseClient, req: ApiRequest, body: Record<string, unknown>) {
  const row = await ownerRow(sb, req);
  const plan: PlanId | null = body.plan === 'pro' || body.plan === 'enterprise' ? body.plan : null;
  if (!plan) throw new ApiError(400, 'Choose a plan.');
  await rateLimit(sb, 'checkout', row.id, 10, 3600);
  const keys = platformKeys();
  const amountPaise = PLAN_MONTHLY_INR[plan] * 100;
  const orderId = await createRazorpayOrder(keys, amountPaise, 'INR', `plan-${Date.now()}`);
  const checkoutToken = signToken(
    {
      kind: 'plan-checkout',
      restaurantId: row.id,
      plan,
      orderId,
      amountPaise,
      planUntil: new Date(Date.now() + 31 * 86_400_000).toISOString(),
    },
    3600
  );
  return { ok: true, orderId, amount: amountPaise, currency: 'INR', keyId: keys.keyId, checkoutToken };
}

async function confirmCheckout(sb: SupabaseClient, req: ApiRequest, body: Record<string, unknown>) {
  const row = await ownerRow(sb, req);
  const keys = platformKeys();
  const checkout = verifyToken<{
    kind?: string;
    restaurantId: string;
    plan: string;
    orderId: string;
    amountPaise: number;
    planUntil: string;
  }>(String(body.checkoutToken ?? ''));
  const paymentId = cleanText(body.razorpayPaymentId, 80);
  const refused = new ApiError(400, 'This payment could not be verified.');
  if (checkout?.kind !== 'plan-checkout' || checkout.restaurantId !== row.id) throw refused;
  if (
    !signatureIsValid(
      keys.keySecret,
      checkout.orderId,
      paymentId,
      String(body.razorpaySignature ?? '')
    )
  ) {
    throw refused;
  }
  const paid = await fetchRazorpayPayment(keys, paymentId);
  if (
    paid.order_id !== checkout.orderId ||
    paid.amount !== checkout.amountPaise ||
    paid.currency !== 'INR' ||
    paid.status !== 'captured'
  ) {
    throw refused;
  }
  // The end date was fixed at checkout, so sending this twice adds no time.
  const { error } = await sb
    .from('restaurants')
    .update({
      plan: checkout.plan,
      settings: { ...(row.settings ?? {}), planUntil: checkout.planUntil },
    })
    .eq('id', row.id);
  if (error) throw error;
  return { ok: true, plan: checkout.plan, planUntil: checkout.planUntil };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const sb = getSupabaseAdmin();
    if (req.method === 'GET') {
      return res.status(200).json({
        ok: true,
        configured: Boolean(sb),
        billingEnabled: billingEnabled(),
        googleEnabled: googleConfigured(),
      });
    }
    if (req.method !== 'POST') throw new ApiError(405, 'Method not allowed');
    const body = readBody(req);
    if (body.action === 'upgrade_request') {
      return res.status(200).json(await saveUpgradeRequest(sb, req, body));
    }
    if (body.action === 'create_checkout' || body.action === 'confirm_checkout') {
      if (!billingEnabled()) {
        throw new ApiError(403, 'Online plan payments are not open yet. Contact us to upgrade.', 'billing_off');
      }
      if (!sb) throw new ApiError(503, 'Payments are not set up yet.', 'not_configured');
      return res
        .status(200)
        .json(
          body.action === 'create_checkout'
            ? await createCheckout(sb, req, body)
            : await confirmCheckout(sb, req, body)
        );
    }
    throw new ApiError(400, 'Unknown action.');
  } catch (err) {
    return sendError(res, err);
  }
}
