import { signToken } from '../_lib/crypto.js';
import { getSupabaseAdmin } from '../_lib/db.js';
import { readTip, requireGuestTable } from '../_lib/guest.js';
import {
  ApiError,
  clientIp,
  rateLimit,
  readBody,
  sendError,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';
import { createRazorpayOrder, currencyCode } from '../_lib/razorpay.js';
import { cardPaymentsReady, openBill } from '../_lib/restaurant.js';

/**
 * A guest paying the restaurant by card, into the restaurant's own Razorpay
 * account. The amount always comes from the database. Qarvia's own keys are
 * never used here, so a diner's money cannot land with the platform.
 */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') throw new ApiError(405, 'Method not allowed');
    const sb = getSupabaseAdmin();
    if (!sb) throw new ApiError(503, 'Card payments are not available right now.', 'not_configured');
    const body = readBody(req);
    const { restaurant, table } = await requireGuestTable(sb, body);
    await rateLimit(sb, 'card-table', `${restaurant.id}:${table.id}`, 12, 600);
    await rateLimit(sb, 'card-ip', clientIp(req), 60, 600);
    if (!cardPaymentsReady(restaurant)) {
      throw new ApiError(400, 'This restaurant does not take cards here. Please pay another way.');
    }

    const bill = await openBill(sb, restaurant.id, table.id);
    const tip = readTip(body.tip);
    const amountPaise = Math.round((bill.subtotal + bill.tax + tip) * 100);
    if (!bill.orderIds.length || amountPaise < 100) {
      throw new ApiError(400, 'There is no unpaid bill for this table.');
    }

    const cfg = restaurant.payment_config ?? {};
    const keys = {
      keyId: String(cfg.razorpayKeyId).trim(),
      keySecret: String(cfg.razorpayKeySecret).trim(),
    };
    const currency = currencyCode(restaurant.currency);
    const razorpayOrderId = await createRazorpayOrder(keys, amountPaise, currency, `qv-${Date.now()}`);
    return res.status(200).json({
      ok: true,
      orderId: razorpayOrderId,
      amount: amountPaise,
      currency,
      keyId: keys.keyId,
      billToken: signToken(
        {
          kind: 'bill',
          restaurantId: restaurant.id,
          tableId: table.id,
          razorpayOrderId,
          orderIds: bill.orderIds,
          subtotal: bill.subtotal,
          tax: bill.tax,
          tip,
          amountPaise,
        },
        3600
      ),
    });
  } catch (err) {
    return sendError(res, err);
  }
}
