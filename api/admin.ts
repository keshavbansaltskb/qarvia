import type { SupabaseClient } from '@supabase/supabase-js';
import { safeEqualHex } from './_lib/crypto.js';
import { getSupabaseAdmin } from './_lib/db.js';
import {
  ApiError,
  cleanEmail,
  cleanText,
  clientIp,
  isMissingSchema,
  MIGRATION_HINT,
  rateLimit,
  readBody,
  requestUrl,
  sendError,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';
import { isPlanId, limitsFor } from './_lib/plans.js';
import {
  effectivePlan,
  mapOrder,
  numeric,
  type OrderRow,
  type RestaurantRow,
} from './_lib/restaurant.js';
import { adminAllowlist, createAdminToken, getSession, isAdminEmail, sha256 } from './_lib/security.js';

type Json = Record<string, unknown>;

const RESTAURANT_COLUMNS =
  'id, slug, name, owner_name, owner_email, plan, status, created_at, custom_domain';
const REQUEST_STATUSES = ['new', 'contacted', 'closed'];
const DOMAIN_STATUSES = ['pending_dns', 'verified', 'rejected'];

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Only characters that carry no meaning in a database filter are let through. */
function searchTerm(value: string | null): string {
  return cleanText(value, 60).replace(/[^\p{L}\p{N}@._ -]/gu, '');
}

async function count(sb: SupabaseClient, table: string, since?: string): Promise<number> {
  let query = sb.from(table).select('id', { count: 'exact', head: true });
  if (since) query = query.gte('created_at', since);
  const { count: total, error } = await query;
  if (error) throw error;
  return total ?? 0;
}

async function usageById(sb: SupabaseClient) {
  const { data, error } = await sb.rpc('qarvia_usage');
  if (isMissingSchema(error)) return null;
  if (error) throw error;
  return new Map(
    ((data ?? []) as Json[]).map((row) => [
      text(row.restaurant_id),
      {
        tables: numeric(row.tables_count),
        menuItems: numeric(row.menu_count),
        staff: numeric(row.staff_count),
        orders: numeric(row.orders_total),
        orders30d: numeric(row.orders_30d),
        sales30d: numeric(row.sales_30d),
        lastOrderAt: text(row.last_order_at) || undefined,
      },
    ])
  );
}

async function viewRestaurants(sb: SupabaseClient, params: URLSearchParams) {
  const q = searchTerm(params.get('q'));
  const load = async (columns: string) => {
    let query = sb.from('restaurants').select(columns);
    if (q) {
      query = query.or(
        ['name', 'slug', 'owner_email', 'owner_name'].map((c) => `${c}.ilike.*${q}*`).join(',')
      );
    }
    return query.order('created_at', { ascending: false }).limit(500);
  };
  const [full, usage] = await Promise.all([
    load(`${RESTAURANT_COLUMNS}, settings, auth_provider, last_login_at`),
    usageById(sb),
  ]);
  let result = full;
  if (isMissingSchema(result.error)) result = await load(RESTAURANT_COLUMNS);
  if (result.error) throw result.error;
  return {
    ok: true,
    migrated: usage !== null,
    restaurants: ((result.data ?? []) as unknown as RestaurantRow[]).map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      ownerName: row.owner_name,
      ownerEmail: row.owner_email,
      plan: effectivePlan(row),
      status: row.status,
      createdAt: row.created_at,
      signIn: row.auth_provider ?? 'password',
      lastLoginAt: row.last_login_at ?? undefined,
      domain: text(row.custom_domain?.domain),
      domainStatus: text(row.custom_domain?.status) || 'none',
      usage: usage?.get(row.id) ?? null,
      limits: limitsFor(effectivePlan(row)),
    })),
  };
}

async function viewOverview(sb: SupabaseClient) {
  const month = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [restaurants, newRestaurants, orders, orders30d, calls30d, plans, requests, suspended] =
    await Promise.all([
      count(sb, 'restaurants'),
      count(sb, 'restaurants', month),
      count(sb, 'table_orders'),
      count(sb, 'table_orders', month),
      count(sb, 'waiter_calls', month),
      sb.from('restaurants').select('plan, status').neq('plan', 'starter').limit(1000),
      sb.from('upgrade_requests').select('id', { count: 'exact', head: true }).eq('status', 'new'),
      sb.from('restaurants').select('id', { count: 'exact', head: true }).eq('status', 'suspended'),
    ]);
  if (plans.error) throw plans.error;
  if (suspended.error) throw suspended.error;
  return {
    ok: true,
    migrated: !requests.error,
    totals: {
      restaurants,
      newRestaurants,
      orders,
      orders30d,
      calls30d,
      paidPlans: plans.data?.length ?? 0,
      suspended: suspended.count ?? 0,
      newRequests: requests.count ?? 0,
    },
  };
}

async function viewUsers(sb: SupabaseClient, params: URLSearchParams) {
  const q = searchTerm(params.get('q'));
  let staffQuery = sb
    .from('staff_members')
    .select('id, restaurant_id, name, role, created_at, last_seen_at');
  if (q) staffQuery = staffQuery.ilike('name', `%${q}%`);
  const [owners, staff, names] = await Promise.all([
    viewRestaurants(sb, params),
    staffQuery.order('created_at', { ascending: false }).limit(500),
    restaurantNames(sb),
  ]);
  if (staff.error && !isMissingSchema(staff.error)) throw staff.error;
  return {
    ok: true,
    migrated: !staff.error,
    users: [
      ...owners.restaurants.map((r) => ({
        id: r.id,
        name: r.ownerName,
        contact: r.ownerEmail,
        role: 'owner',
        restaurant: r.name,
        signIn: r.signIn,
        createdAt: r.createdAt,
        lastSeenAt: r.lastLoginAt,
      })),
      ...(staff.data ?? []).map((member) => ({
        id: member.id,
        name: member.name,
        contact: '',
        role: member.role,
        restaurant: names.get(member.restaurant_id) ?? '',
        signIn: 'staff link',
        createdAt: member.created_at,
        lastSeenAt: member.last_seen_at ?? undefined,
      })),
    ],
  };
}

async function restaurantNames(sb: SupabaseClient): Promise<Map<string, string>> {
  const { data, error } = await sb.from('restaurants').select('id, name').limit(1000);
  if (error) throw error;
  return new Map((data ?? []).map((row) => [row.id as string, row.name as string]));
}

async function viewOrders(sb: SupabaseClient) {
  const [orders, names] = await Promise.all([
    sb.from('table_orders').select('*').order('created_at', { ascending: false }).limit(200),
    restaurantNames(sb),
  ]);
  if (orders.error) throw orders.error;
  return {
    ok: true,
    orders: ((orders.data ?? []) as OrderRow[]).map((row) => ({
      ...mapOrder(row),
      restaurantName: names.get(row.restaurant_id) ?? '',
    })),
  };
}

async function viewRequests(sb: SupabaseClient) {
  const { data, error } = await sb
    .from('upgrade_requests')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(300);
  if (isMissingSchema(error)) return { ok: true, migrated: false, requests: [] };
  if (error) throw error;
  return {
    ok: true,
    migrated: true,
    requests: (data ?? []).map((row) => ({
      id: row.id,
      restaurantId: row.restaurant_id ?? undefined,
      restaurantName: row.restaurant_name,
      name: row.name,
      email: row.email,
      phone: row.phone,
      plan: row.plan,
      message: row.message,
      status: row.status,
      createdAt: row.created_at,
    })),
  };
}

async function viewActivity(sb: SupabaseClient) {
  const { data, error } = await sb
    .from('admin_audit_log')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(300);
  if (isMissingSchema(error)) return { ok: true, migrated: false, activity: [] };
  if (error) throw error;
  return {
    ok: true,
    migrated: true,
    activity: (data ?? []).map((row) => ({
      id: row.id,
      adminEmail: row.admin_email,
      action: row.action,
      targetId: row.target_id,
      details: row.details,
      outcome: row.outcome,
      createdAt: row.created_at,
    })),
  };
}

/**
 * The log line is written before the change, so nothing can be changed without
 * a trace. If the log cannot be written, the change does not happen.
 */
async function logged(
  sb: SupabaseClient,
  adminEmail: string,
  action: string,
  targetId: string,
  details: Json,
  change: () => Promise<void>
) {
  const { data, error } = await sb
    .from('admin_audit_log')
    .insert({ admin_email: adminEmail, action, target_id: targetId, details })
    .select('id')
    .single();
  if (isMissingSchema(error)) throw new ApiError(503, MIGRATION_HINT, 'needs_migration');
  if (error) throw error;
  let outcome = 'failed';
  try {
    await change();
    outcome = 'done';
  } finally {
    const saved = await sb.from('admin_audit_log').update({ outcome }).eq('id', data.id);
    if (saved.error) console.error('[audit]', saved.error);
  }
  return { ok: true };
}

async function runAction(sb: SupabaseClient, adminEmail: string, body: Json) {
  if (body.action === 'update_request_status') {
    const id = text(body.requestId);
    const status = text(body.status);
    if (!REQUEST_STATUSES.includes(status)) throw new ApiError(400, 'Choose a valid status.');
    const { data: found, error: findError } = await sb
      .from('upgrade_requests')
      .select('restaurant_id, restaurant_name')
      .eq('id', id)
      .maybeSingle();
    if (isMissingSchema(findError)) throw new ApiError(503, MIGRATION_HINT, 'needs_migration');
    if (findError) throw findError;
    if (!found) throw new ApiError(404, 'Request not found.');
    // Logged under the restaurant, so its owner is told.
    const target = text(found.restaurant_id) || id;
    return logged(sb, adminEmail, 'update_request_status', target, { restaurant: found.restaurant_name, status }, async () => {
      const { data, error } = await sb
        .from('upgrade_requests')
        .update({ status })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new ApiError(404, 'Request not found.');
    });
  }

  const { data, error } = await sb
    .from('restaurants')
    .select('*')
    .eq('id', text(body.restaurantId))
    .maybeSingle();
  if (error) throw error;
  const row = data as RestaurantRow | null;
  if (!row) throw new ApiError(404, 'Restaurant not found.');

  if (body.action === 'send_message') {
    const message = cleanText(body.message, 500);
    if (!message) throw new ApiError(400, 'Write a message first.');
    // The log line is the message: the owner reads it from there.
    return logged(sb, adminEmail, 'send_message', row.id, { restaurant: row.name, message }, async () => {});
  }

  let update: Json;
  let details: Json;
  if (body.action === 'set_plan') {
    if (!isPlanId(body.plan)) throw new ApiError(400, 'Choose a valid plan.');
    // A plan given by hand has no end date.
    const settings = { ...(row.settings ?? {}) };
    delete settings.planUntil;
    update = { plan: body.plan, settings };
    if (!limitsFor(body.plan).razorpay && limitsFor(row.plan).razorpay) {
      update.payment_config = { ...(row.payment_config ?? {}), razorpayEnabled: false };
    }
    details = { restaurant: row.name, from: row.plan, to: body.plan };
  } else if (body.action === 'set_status') {
    if (body.status !== 'active' && body.status !== 'suspended') {
      throw new ApiError(400, 'Choose a valid status.');
    }
    update = { status: body.status };
    details = { restaurant: row.name, from: row.status, to: body.status };
  } else if (body.action === 'set_domain_status') {
    const status = text(body.status);
    const domain = text(row.custom_domain?.domain);
    if (!DOMAIN_STATUSES.includes(status)) throw new ApiError(400, 'Choose a valid status.');
    if (!domain) throw new ApiError(400, 'This restaurant has not asked for a domain.');
    if (status === 'verified') {
      const { data: clash, error: clashError } = await sb
        .from('restaurants')
        .select('id')
        .contains('custom_domain', { domain, status: 'verified' })
        .neq('id', row.id)
        .limit(1);
      if (clashError) throw clashError;
      if (clash?.length) throw new ApiError(409, 'Another restaurant already uses this domain.');
    }
    update = {
      custom_domain: {
        ...row.custom_domain,
        status,
        sslActive: status === 'verified',
        updatedAt: new Date().toISOString(),
      },
    };
    details = { restaurant: row.name, domain, from: row.custom_domain?.status, to: status };
  } else {
    throw new ApiError(400, 'Unknown action.');
  }

  return logged(sb, adminEmail, text(body.action), row.id, details, async () => {
    const saved = await sb.from('restaurants').update(update).eq('id', row.id);
    if (saved.error) throw saved.error;
  });
}

async function login(sb: SupabaseClient | null, req: ApiRequest, body: Json) {
  await rateLimit(sb, 'admin-ip', clientIp(req), 8, 900);
  const expected = process.env.SUPER_ADMIN_PASSWORD ?? '';
  const email = cleanEmail(body.email);
  if (expected.length < 8 || !adminAllowlist().length) {
    throw new ApiError(503, 'Admin password sign-in is not set up. Use Google instead.', 'not_configured');
  }
  // Hashed first so the comparison takes the same time for any length.
  const passwordOk = safeEqualHex(sha256(text(body.password)), sha256(expected));
  if (!passwordOk || !isAdminEmail(email)) throw new ApiError(401, 'Wrong email or password.');
  return { ok: true, adminToken: createAdminToken(email), email };
}

/** Only the admin sees this: what is wrong with the setup, and how to fix it. */
async function explain(err: unknown): Promise<unknown> {
  const sb = getSupabaseAdmin();
  if (!sb) return err;
  // A count has no body to read, so ask once more in a way that says why.
  const { error } = await sb.from('restaurants').select('id').limit(1);
  if (!error) return err;
  console.error('[admin setup]', error);
  if (isMissingSchema(error)) {
    return new ApiError(503, 'The database has no tables yet. Run supabase/schema.sql in the Supabase SQL editor.', 'setup');
  }
  if (error.code === '42501' || /api key|jwt/i.test(error.message)) {
    return new ApiError(503, 'Supabase refused the key. Set SUPABASE_SERVICE_ROLE_KEY in Vercel to the secret (service role) key, then redeploy.', 'setup');
  }
  return new ApiError(503, 'The database could not be reached. Check SUPABASE_URL in Vercel, and that the Supabase project is not paused.', 'setup');
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  let isAdmin = false;
  try {
    const sb = getSupabaseAdmin();
    const body = readBody(req);
    if (req.method === 'POST' && body.action === 'login') {
      return res.status(200).json(await login(sb, req, body));
    }
    const session = await getSession(req, sb);
    if (session?.kind !== 'admin') {
      throw new ApiError(401, 'Please sign in as an admin.', 'signed_out');
    }
    isAdmin = true;
    if (!sb) {
      throw new ApiError(
        503,
        'The database is not connected. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel.',
        'not_configured'
      );
    }
    if (req.method === 'POST') {
      return res.status(200).json(await runAction(sb, session.email, body));
    }
    if (req.method !== 'GET') throw new ApiError(405, 'Method not allowed');

    const params = requestUrl(req).searchParams;
    switch (params.get('view')) {
      case 'overview':
        return res.status(200).json({ ...(await viewOverview(sb)), adminEmail: session.email });
      case 'restaurants':
        return res.status(200).json(await viewRestaurants(sb, params));
      case 'users':
        return res.status(200).json(await viewUsers(sb, params));
      case 'orders':
        return res.status(200).json(await viewOrders(sb));
      case 'requests':
        return res.status(200).json(await viewRequests(sb));
      case 'activity':
        return res.status(200).json(await viewActivity(sb));
      default:
        throw new ApiError(400, 'Unknown view.');
    }
  } catch (err) {
    return sendError(res, err instanceof ApiError || !isAdmin ? err : await explain(err));
  }
}
