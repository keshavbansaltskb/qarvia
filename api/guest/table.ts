import { getSupabaseAdmin } from '../_lib/db.js';
import {
  ApiError,
  cleanText,
  clientIp,
  rateLimit,
  requestUrl,
  sendError,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';
import {
  mapCall,
  mapOrder,
  mapPayment,
  mapRestaurant,
  type CallRow,
  type OrderRow,
  type PaymentRow,
  type RestaurantRow,
} from '../_lib/restaurant.js';
import { findTableByToken } from '../_lib/security.js';

/** What a guest sees. "seated" is only true with the key from a table's QR code. */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    if (req.method !== 'GET') throw new ApiError(405, 'Method not allowed');
    const sb = getSupabaseAdmin();
    if (!sb) return res.status(200).json({ ok: false, configured: false });

    const params = requestUrl(req).searchParams;
    const slug = cleanText(params.get('slug'), 80).toLowerCase();
    const domain = cleanText(params.get('domain'), 253).toLowerCase();
    const tableId = cleanText(params.get('table'), 80);
    const tableToken = cleanText(params.get('k'), 200);
    if (!slug && !domain) throw new ApiError(400, 'Restaurant is required.');

    const query = sb.from('restaurants').select('*');
    const { data, error } = await (slug
      ? query.eq('slug', slug)
      : query.contains('custom_domain', { domain, status: 'verified' })
    ).limit(1);
    if (error) throw error;
    const row = (data?.[0] ?? null) as RestaurantRow | null;
    if (!row) throw new ApiError(404, 'Restaurant not found.', 'not_found');
    if (row.status !== 'active') {
      throw new ApiError(403, 'This restaurant is not accepting orders right now.', 'suspended');
    }

    // A shared link without a table opens the menu to read, nothing more.
    if (!tableId && !tableToken) {
      return res.status(200).json({
        ok: true,
        configured: true,
        seated: false,
        restaurant: mapRestaurant(row, 'guest'),
        orders: [],
        waiterCalls: [],
        payments: [],
      });
    }

    const table = findTableByToken(row.tables, tableId, tableToken);
    if (!table) {
      await rateLimit(sb, 'bad-qr', clientIp(req), 60, 600);
      throw new ApiError(
        403,
        'This table QR is invalid or outdated. Scan the QR on your table again.',
        'bad_qr'
      );
    }

    // A table's QR never changes, so older visits stay out of a guest's view.
    const since = new Date(Date.now() - 12 * 60 * 60_000).toISOString();
    const [orders, calls, payments] = await Promise.all([
      sb
        .from('table_orders')
        .select('*')
        .eq('restaurant_id', row.id)
        .eq('table_id', table.id)
        .or(`paid.eq.false,created_at.gte.${since}`)
        .order('created_at', { ascending: false })
        .limit(100),
      sb
        .from('waiter_calls')
        .select('*')
        .eq('restaurant_id', row.id)
        .eq('table_id', table.id)
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(20),
      sb
        .from('payments')
        .select('*')
        .eq('restaurant_id', row.id)
        .eq('table_id', table.id)
        .gte('paid_at', since)
        .order('paid_at', { ascending: false })
        .limit(20),
    ]);
    const failed = orders.error || calls.error || payments.error;
    if (failed) throw failed;

    return res.status(200).json({
      ok: true,
      configured: true,
      seated: true,
      restaurant: mapRestaurant(row, 'guest', table),
      orders: ((orders.data ?? []) as OrderRow[]).map(mapOrder),
      waiterCalls: ((calls.data ?? []) as CallRow[]).map(mapCall),
      payments: ((payments.data ?? []) as PaymentRow[]).map(mapPayment),
    });
  } catch (err) {
    return sendError(res, err);
  }
}
