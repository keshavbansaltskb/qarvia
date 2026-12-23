import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest, ApiResponse } from '../api/_lib/http.js';
import { databaseUrl } from '../api/_lib/db.js';
import adminHandler from '../api/admin.js';
import googleHandler from '../api/auth/google.js';
import loginHandler from '../api/auth/owner-login.js';
import sendOtpHandler from '../api/auth/send-otp.js';
import verifyOtpHandler from '../api/auth/verify-otp.js';
import guestHandler from '../api/guest/table.js';
import cardOrderHandler from '../api/payments/razorpay-order.js';
import platformHandler from '../api/platform.js';
import stateHandler from '../api/state.js';
import {
  ANON_KEY,
  createLocalDb,
  DB_URL,
  GOOGLE_TOKEN_URL,
  googleIdToken,
  installLocalNetwork,
  type LocalDb,
} from './local-db.js';

type Handler = (req: ApiRequest, res: ApiResponse) => unknown;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Reply = { status: number; body: any; headers: Record<string, unknown> };

let db: LocalDb;
let ip = 1;
let resendReply: () => Response = () => Response.json({ id: 'mail-1' });
const mails: { from: string; to: string[]; html: string }[] = [];
let googleClaims: Record<string, unknown> = {};
let razorpayPayment: Record<string, unknown> = {};
const razorpayAuth: string[] = [];

async function call(
  handler: Handler,
  options: { method?: string; url?: string; body?: unknown; token?: string; cookie?: string; ip?: string } = {}
): Promise<Reply> {
  const req = Object.assign(Readable.from([]), {
    method: options.method ?? (options.body ? 'POST' : 'GET'),
    url: options.url ?? '/',
    headers: {
      host: 'localhost:5199',
      'x-real-ip': options.ip ?? `10.0.0.${ip}`,
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.cookie ? { cookie: options.cookie } : {}),
    },
    body: options.body,
    socket: {},
  }) as unknown as ApiRequest;
  const reply: Reply = { status: 200, body: undefined, headers: {} };
  const res = {
    statusCode: 200,
    setHeader(name: string, value: unknown) {
      reply.headers[name.toLowerCase()] = value;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(data: unknown) {
      reply.body = JSON.parse(JSON.stringify(data));
      return res;
    },
    end() {},
  };
  await handler(req, res as unknown as ApiResponse);
  reply.status = res.statusCode;
  return reply;
}

const act = (action: string, payload: unknown, token?: string) =>
  call(stateHandler, { body: { action, payload }, token });

const dishes = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `dish-${i}`,
    name: `Dish ${i}`,
    price: 100 + i,
    category: 'Mains',
    available: i !== 1,
  }));

async function signUp(email: string, name = 'Test Cafe') {
  const sent = await call(sendOtpHandler, { body: { email, restaurantName: name } });
  const checked = await call(verifyOtpHandler, {
    body: { otp: sent.body.devOtp, otpToken: sent.body.otpToken },
  });
  const made = await act('create_restaurant', {
    emailVerificationToken: checked.body.verifiedEmailToken,
    name,
    ownerName: 'Owner',
    password: 'a-good-password',
    menu: dishes(3),
    tables: [
      { id: 't-1', label: 'Table 1', seats: 4 },
      { id: 't-2', label: 'Table 2', seats: 2 },
    ],
    // Everything below must be ignored.
    plan: 'enterprise',
    status: 'active',
    ownerEmail: 'someone-else@example.com',
  });
  expect(made.status, JSON.stringify(made.body)).toBe(200);
  const r = made.body.restaurant;
  return {
    token: made.body.ownerToken as string,
    id: r.id as string,
    slug: r.slug as string,
    restaurant: r,
    guest: { restaurantId: r.id, tableId: 't-1', tableToken: r.tables[0].accessToken as string },
  };
}

async function adminToken() {
  const reply = await call(adminHandler, {
    body: { action: 'login', email: 'boss@example.com', password: 'local-admin-pass' },
  });
  return reply.body.adminToken as string;
}

beforeAll(async () => {
  process.env.OTP_SECRET = 'test-secret';
  process.env.SUPER_ADMIN_EMAILS = 'boss@example.com';
  process.env.SUPER_ADMIN_PASSWORD = 'local-admin-pass';
  process.env.GOOGLE_CLIENT_ID = 'client-id';
  process.env.GOOGLE_CLIENT_SECRET = 'client-secret';
  process.env.GOOGLE_TOKEN_URL = GOOGLE_TOKEN_URL;
  db = await createLocalDb();
  installLocalNetwork(db, (url, init) => {
    if (url.href === GOOGLE_TOKEN_URL) return Response.json({ id_token: googleIdToken(googleClaims) });
    if (url.host === 'api.resend.com') {
      mails.push(JSON.parse(String(init?.body)));
      return resendReply();
    }
    if (url.host === 'api.razorpay.com') {
      razorpayAuth.push(String(new Headers(init?.headers).get('authorization')));
      if (url.pathname === '/v1/orders') return Response.json({ id: 'order_test1' });
      return Response.json(razorpayPayment);
    }
    return undefined;
  });
});

beforeEach(() => {
  ip += 1;
  delete process.env.BILLING_ENABLED;
});

describe('one restaurant can never touch another', () => {
  let a: Awaited<ReturnType<typeof signUp>>;
  let b: Awaited<ReturnType<typeof signUp>>;
  let order: { id: string };
  let callId: string;
  let paymentId: string;

  beforeAll(async () => {
    a = await signUp('a@example.com', 'Alpha');
    b = await signUp('b@example.com', 'Beta');
    order = (await act('insert_order', { ...a.guest, items: [{ menuItemId: 'dish-0', quantity: 1 }] })).body.order;
    callId = (await act('insert_call', { ...a.guest, reason: 'Water' })).body.call.id;
    paymentId = (await act('record_payment', { ...a.guest, method: 'cash' })).body.payment.id;
  });

  it('a second owner sees only their own data', async () => {
    const seen = await call(stateHandler, { token: b.token });
    expect(seen.body.restaurants.map((r: { id: string }) => r.id)).toEqual([b.id]);
    expect(JSON.stringify(seen.body)).not.toContain(a.id);
    expect(seen.body.orders).toHaveLength(0);
  });

  it('a second owner cannot change anything of the first', async () => {
    const attempts = await Promise.all([
      act('update_restaurant', { restaurantId: a.id, patch: { name: 'Hacked' } }, b.token),
      act('update_order_status', { orderId: order.id, status: 'served' }, b.token),
      act('update_call_status', { callId, status: 'resolved' }, b.token),
      act('update_payment_verification', { paymentId, verificationStatus: 'verified' }, b.token),
      act('delete_order', { orderId: order.id }, b.token),
      act('settle_table', { restaurantId: a.id, tableId: 't-1', method: 'cash' }, b.token),
    ]);
    expect(attempts.map((r) => r.status)).toEqual([403, 404, 404, 404, 404, 403]);
    const mine = await call(stateHandler, { token: a.token });
    expect(mine.body.restaurants[0].name).toBe('Alpha');
    expect(mine.body.orders[0]).toMatchObject({ status: 'pending', paid: false });
    expect(mine.body.payments[0].verificationStatus).toBe('pending_verification');
  });

  it('a signed-out visitor gets no list and cannot write', async () => {
    const seen = await call(stateHandler);
    expect(seen.body).toEqual({ ok: true, configured: true, restaurants: [] });
    for (const [action, payload] of [
      ['update_restaurant', { restaurantId: a.id, patch: { name: 'x' } }],
      ['update_order_status', { orderId: order.id, status: 'served' }],
      ['delete_order', { orderId: order.id }],
      ['add_staff', { name: 'x', role: 'waiter' }],
      ['settle_table', { tableId: 't-1', method: 'cash' }],
    ] as const) {
      expect((await act(action, payload)).status).toBe(401);
    }
    expect((await call(stateHandler, { token: 'forged.token' })).status).toBe(401);
    expect((await call(adminHandler, { url: '/?view=restaurants' })).status).toBe(401);
    expect((await call(adminHandler, { url: '/?view=restaurants', token: b.token })).status).toBe(401);
  });

  it('one table cannot read or cancel another table', async () => {
    const wrong = await call(guestHandler, { url: `/?slug=${a.slug}&table=t-2&k=${a.guest.tableToken}` });
    expect(wrong.status).toBe(403);
    const other = { ...a.guest, tableId: 't-2', tableToken: a.restaurant.tables[1].accessToken };
    expect((await act('cancel_order', { ...other, orderId: order.id })).status).toBe(403);
    expect((await act('insert_order', { ...b.guest, restaurantId: a.id, items: [] })).status).toBe(403);
  });

  it('a guest page carries no private fields', async () => {
    const page = await call(guestHandler, {
      url: `/?slug=${a.slug}&table=t-1&k=${a.guest.tableToken}`,
    });
    expect(page.status).toBe(200);
    const raw = JSON.stringify(page.body);
    expect(raw).not.toContain('a@example.com');
    expect(raw).not.toContain('scrypt');
    expect(raw).not.toContain(a.restaurant.tables[1].accessToken);
    expect(page.body.restaurant.tables).toHaveLength(1);
    const browse = await call(guestHandler, { url: `/?slug=${a.slug}` });
    expect(browse.body).toMatchObject({ seated: false, orders: [] });
    expect(JSON.stringify(browse.body)).not.toContain('accessToken');
  });

  it('the public database key can read and change nothing', async () => {
    for (const table of ['restaurants', 'table_orders', 'payments', 'waiter_calls', 'staff_members', 'upgrade_requests', 'admin_audit_log', 'rate_limits']) {
      const reply = await db.fetch(
        new Request(`${DB_URL}/rest/v1/${table}?select=*`, { headers: { apikey: ANON_KEY } })
      );
      expect(reply.status, table).toBe(403);
    }
    const rpc = await db.fetch(
      new Request(`${DB_URL}/rest/v1/rpc/qarvia_usage`, {
        method: 'POST',
        headers: { apikey: ANON_KEY },
        body: '{}',
      })
    );
    expect(rpc.status).toBe(403);
  });
});

describe('prices and orders', () => {
  let r: Awaited<ReturnType<typeof signUp>>;
  beforeAll(async () => {
    r = await signUp('price@example.com', 'Price Place');
  });

  it('ignores every amount sent by the browser', async () => {
    const reply = await act('insert_order', {
      ...r.guest,
      id: 'client-order-1',
      items: [{ menuItemId: 'dish-0', quantity: 2, price: 1, name: 'Free food' }],
      subtotal: 1,
      tax: 0,
      paid: true,
      status: 'served',
    });
    expect(reply.body.order).toMatchObject({ subtotal: 200, tax: 10, paid: false, status: 'pending' });
    expect(reply.body.order.items[0]).toMatchObject({ name: 'Dish 0', price: 100 });
  });

  it('a retried order is saved once', async () => {
    const again = await act('insert_order', {
      ...r.guest,
      id: 'client-order-1',
      items: [{ menuItemId: 'dish-0', quantity: 2 }],
    });
    expect(again.status).toBe(200);
    const state = await call(stateHandler, { token: r.token });
    expect(state.body.orders).toHaveLength(1);
  });

  it('rejects bad quantities, sold-out and unknown dishes', async () => {
    for (const line of [
      { menuItemId: 'dish-0', quantity: -5 },
      { menuItemId: 'dish-0', quantity: 1.5 },
      { menuItemId: 'dish-0', quantity: 1000 },
      { menuItemId: 'dish-1', quantity: 1 },
      { menuItemId: 'nope', quantity: 1 },
    ]) {
      expect((await act('insert_order', { ...r.guest, items: [line] })).status).toBe(400);
    }
  });

  it('a guest cannot mark a bill as paid; the owner confirms it', async () => {
    const pay = await act('record_payment', { ...r.guest, method: 'cash', total: 1 });
    expect(pay.body.payment).toMatchObject({ total: 210, verificationStatus: 'pending_verification' });
    let state = await call(stateHandler, { token: r.token });
    expect(state.body.orders[0].paid).toBe(false);
    expect((await act('record_payment', { ...r.guest, method: 'cash' })).status).toBe(400);
    await act('update_payment_verification', { paymentId: pay.body.payment.id, verificationStatus: 'verified' }, r.token);
    state = await call(stateHandler, { token: r.token });
    expect(state.body.orders[0].paid).toBe(true);
  });

  it('takes UPI only with a real, unused UTR', async () => {
    await act('update_restaurant', { patch: { paymentConfig: { upiEnabled: true, upiId: 'cafe@okaxis', cashEnabled: true } } }, r.token);
    await act('insert_order', { ...r.guest, items: [{ menuItemId: 'dish-0', quantity: 1 }] });
    expect((await act('record_payment', { ...r.guest, method: 'upi', utr: '123' })).status).toBe(400);
    const first = await act('record_payment', { ...r.guest, method: 'upi', utr: '123456789012' });
    expect(first.status).toBe(200);
    await act('insert_order', { ...r.guest, items: [{ menuItemId: 'dish-0', quantity: 1 }] });
    expect((await act('record_payment', { ...r.guest, method: 'upi', utr: '123456789012' })).status).toBe(409);
  });

  it('a guest can cancel only before the kitchen starts', async () => {
    const guest = { ...r.guest, tableId: 't-2', tableToken: r.restaurant.tables[1].accessToken };
    const one = (await act('insert_order', { ...guest, items: [{ menuItemId: 'dish-0', quantity: 1 }] })).body.order.id;
    expect((await act('cancel_order', { ...guest, orderId: one })).status).toBe(200);
    const two = (await act('insert_order', { ...guest, items: [{ menuItemId: 'dish-0', quantity: 1 }] })).body.order.id;
    await act('update_order_status', { orderId: two, status: 'preparing' }, r.token);
    expect((await act('cancel_order', { ...guest, orderId: two })).status).toBe(403);
    const settle = await act('settle_table', { tableId: 't-2', method: 'cash' }, r.token);
    expect(settle.body.payment).toMatchObject({ total: 105, verificationStatus: 'verified' });
  });
});

describe('plans', () => {
  let r: Awaited<ReturnType<typeof signUp>>;
  beforeAll(async () => {
    r = await signUp('free@example.com', 'Free Place');
  });
  const tables = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `t-${i + 1}`, label: `T${i + 1}`, seats: 2 }));

  it('starts free and cannot give itself Pro', async () => {
    expect(r.restaurant).toMatchObject({ plan: 'starter', ownerEmail: 'free@example.com' });
    const patch = { plan: 'pro', status: 'active', ownerEmail: 'x@example.com', name: 'Still Free' };
    expect((await act('update_restaurant', { patch }, r.token)).body.restaurant).toMatchObject({
      plan: 'starter',
      ownerEmail: 'free@example.com',
      name: 'Still Free',
    });
    expect((await act('update_restaurant', { patch: { plan: 'pro' } }, r.token)).status).toBe(400);
    expect((await act('upsert_restaurant', { id: r.id, plan: 'pro' }, r.token)).status).toBe(400);
  });

  it('enforces tables, dishes and staff on the server', async () => {
    expect((await act('update_restaurant', { patch: { tables: tables(10) } }, r.token)).status).toBe(200);
    expect((await act('update_restaurant', { patch: { tables: tables(11) } }, r.token)).body.code).toBe('plan_limit');
    expect((await act('update_restaurant', { patch: { menu: dishes(60) } }, r.token)).status).toBe(200);
    expect((await act('update_restaurant', { patch: { menu: dishes(61) } }, r.token)).body.code).toBe('plan_limit');
    for (const name of ['One', 'Two', 'Three', 'Four', 'Five']) {
      expect((await act('add_staff', { name, role: 'kitchen' }, r.token)).status).toBe(200);
    }
    expect((await act('add_staff', { name: 'Six', role: 'waiter' }, r.token)).body.code).toBe('plan_limit');
  });

  it('keeps paid features locked', async () => {
    for (const patch of [
      { menuDesign: 'botanica' },
      { customDomain: { domain: 'menu.example.com' } },
      { paymentConfig: { razorpayEnabled: true, razorpayKeyId: 'rzp_test_abc', razorpayKeySecret: 's' } },
    ]) {
      expect((await act('update_restaurant', { patch }, r.token)).body.code).toBe('plan_limit');
    }
    expect((await act('update_restaurant', { patch: { menuDesign: 'night-market' } }, r.token)).status).toBe(200);
  });

  it('never takes away what a restaurant already has', async () => {
    const admin = await adminToken();
    await call(adminHandler, { token: admin, body: { action: 'set_plan', restaurantId: r.id, plan: 'pro' } });
    expect((await act('update_restaurant', { patch: { tables: tables(13), menuDesign: 'botanica' } }, r.token)).status).toBe(200);
    await call(adminHandler, { token: admin, body: { action: 'set_plan', restaurantId: r.id, plan: 'starter' } });
    const seen = (await call(stateHandler, { token: r.token })).body.restaurants[0];
    expect(seen.tables).toHaveLength(13);
    expect(seen.menuDesign).toBe('classic');
    expect((await act('update_restaurant', { patch: { tables: tables(12) } }, r.token)).status).toBe(200);
    expect((await act('update_restaurant', { patch: { tables: tables(13) } }, r.token)).status).toBe(403);
  });

  it('refuses to start a checkout while billing is off', async () => {
    const before = razorpayAuth.length;
    for (const action of ['create_checkout', 'confirm_checkout']) {
      const reply = await call(platformHandler, { token: r.token, body: { action, plan: 'pro' } });
      expect(reply.status).toBe(403);
      expect(reply.body.code).toBe('billing_off');
    }
    process.env.BILLING_ENABLED = 'yes';
    expect((await call(platformHandler, { token: r.token, body: { action: 'create_checkout', plan: 'pro' } })).status).toBe(403);
    expect(razorpayAuth.length).toBe(before);
    expect((await call(platformHandler)).body.billingEnabled).toBe(false);
  });

  it('with billing on, only a verified payment gives Pro', async () => {
    process.env.BILLING_ENABLED = 'true';
    process.env.RAZORPAY_KEY_ID = 'rzp_test_platform';
    process.env.RAZORPAY_KEY_SECRET = 'platform-secret';
    const open = await call(platformHandler, { token: r.token, body: { action: 'create_checkout', plan: 'pro', amount: 1 } });
    expect(open.body.amount).toBe(49900);
    razorpayPayment = { order_id: 'order_test1', amount: 49900, currency: 'INR', status: 'captured' };
    const confirm = (signature: string) =>
      call(platformHandler, {
        token: r.token,
        body: {
          action: 'confirm_checkout',
          checkoutToken: open.body.checkoutToken,
          razorpayPaymentId: 'pay_1',
          razorpaySignature: signature,
        },
      });
    expect((await confirm('00')).status).toBe(400);
    const good = crypto.createHmac('sha256', 'platform-secret').update('order_test1|pay_1').digest('hex');
    expect((await confirm(good)).body.plan).toBe('pro');
    await db.pg.query(`update restaurants set settings = settings || '{"planUntil":"2020-01-01T00:00:00Z"}' where id = $1`, [r.id]);
    expect((await call(stateHandler, { token: r.token })).body.restaurants[0].plan).toBe('starter');
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
  });
});

describe('diners paying a restaurant by card', () => {
  it('uses the restaurant keys, a server price, and each payment once', async () => {
    const r = await signUp('cards@example.com', 'Card Place');
    await act('insert_order', { ...r.guest, items: [{ menuItemId: 'dish-0', quantity: 1 }] });
    process.env.RAZORPAY_KEY_ID = 'rzp_test_platform';
    process.env.RAZORPAY_KEY_SECRET = 'platform-secret';
    expect((await call(cardOrderHandler, { body: r.guest })).status).toBe(400);
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;

    await call(adminHandler, { token: await adminToken(), body: { action: 'set_plan', restaurantId: r.id, plan: 'pro' } });
    await act('update_restaurant', { patch: { paymentConfig: { razorpayEnabled: true, razorpayKeyId: 'rzp_test_own', razorpayKeySecret: 'own-secret' } } }, r.token);
    expect(JSON.stringify((await call(stateHandler, { token: r.token })).body)).not.toContain('own-secret');

    const open = await call(cardOrderHandler, { body: { ...r.guest, tip: 5, amount: 1 } });
    expect(open.body).toMatchObject({ amount: 11000, keyId: 'rzp_test_own' });
    expect(Buffer.from(razorpayAuth.at(-1)!.slice(6), 'base64').toString()).toBe('rzp_test_own:own-secret');

    const pay = {
      ...r.guest,
      method: 'razorpay',
      billToken: open.body.billToken,
      razorpayPaymentId: 'pay_9',
      razorpaySignature: crypto.createHmac('sha256', 'own-secret').update('order_test1|pay_9').digest('hex'),
    };
    razorpayPayment = { order_id: 'order_test1', amount: 100, currency: 'INR', status: 'captured' };
    expect((await act('record_payment', pay)).status).toBe(400);
    razorpayPayment = { order_id: 'order_test1', amount: 11000, currency: 'INR', status: 'captured' };
    expect((await act('record_payment', { ...pay, razorpaySignature: 'bad' })).status).toBe(400);
    expect((await act('record_payment', pay)).body.payment).toMatchObject({ total: 110, verificationStatus: 'verified' });
    expect((await act('record_payment', pay)).status).toBe(409);
  });
});

describe('sign-in', () => {
  it('logs in, refuses a wrong password, and slows guessing down', async () => {
    await signUp('login@example.com', 'Login Place');
    const good = { email: 'login@example.com', password: 'a-good-password' };
    expect((await call(loginHandler, { body: good })).status).toBe(200);
    const wrong = { ...good, password: 'nope-nope' };
    const statuses = [];
    for (let i = 0; i < 12; i += 1) statuses.push((await call(loginHandler, { body: wrong })).status);
    expect(statuses[0]).toBe(401);
    expect(statuses.at(-1)).toBe(429);
  });

  it('allows only a few guesses at an email code', async () => {
    const sent = await call(sendOtpHandler, { body: { email: 'guess@example.com' } });
    const wrong = sent.body.devOtp === '111111' ? '222222' : '111111';
    const tries = [];
    for (let i = 0; i < 7; i += 1) {
      tries.push((await call(verifyOtpHandler, { body: { otp: wrong, otpToken: sent.body.otpToken } })).status);
    }
    expect(tries.at(-1)).toBe(429);
    expect((await call(verifyOtpHandler, { body: { otp: sent.body.devOtp, otpToken: sent.body.otpToken } })).status).toBe(429);
  });

  it('resets a password once and signs out old sessions', async () => {
    const r = await signUp('reset@example.com', 'Reset Place');
    const unknown = await call(sendOtpHandler, { body: { email: 'nobody@example.com', mode: 'reset' } });
    expect([unknown.status, unknown.body.code, unknown.body.otpToken]).toEqual([404, 'no_account', undefined]);
    const sent = await call(sendOtpHandler, { body: { email: 'reset@example.com', mode: 'reset' } });
    const body = { otp: sent.body.devOtp, otpToken: sent.body.otpToken, newPassword: 'another-password' };
    expect((await call(verifyOtpHandler, { body: { ...body, newPassword: 'short' } })).status).toBe(400);
    const done = await call(verifyOtpHandler, { body });
    expect((await call(stateHandler, { token: done.body.ownerToken })).status).toBe(200);
    expect((await call(stateHandler, { token: r.token })).status).toBe(401);
    expect((await call(verifyOtpHandler, { body })).status).toBe(400);
  });

  it('says a code was sent only when the email service accepted it', async () => {
    await signUp('mail@example.com', 'Mail Place');
    const ask = () => call(sendOtpHandler, { body: { email: 'mail@example.com', mode: 'reset' } });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.RESEND_API_KEY = 'test-key';
    try {
      expect((await ask()).body.code).toBe('mail_unavailable');
      expect(mails).toHaveLength(0);
      process.env.EMAIL_FROM = 'noreply@example.com';
      resendReply = () => Response.json({ name: 'validation_error', message: 'Not allowed: mail@example.com' }, { status: 403 });
      const refused = await ask();
      expect([refused.status, refused.body.otpToken]).toEqual([503, undefined]);
      const code = /\d{6}/.exec(mails[0].html)![0];
      expect(JSON.stringify(log.mock.calls)).not.toContain('mail@example.com');
      expect(JSON.stringify(log.mock.calls)).not.toContain(code);
      resendReply = () => Response.json({ id: 'mail-1' });
      const sent = await ask();
      expect([sent.status, Boolean(sent.body.otpToken), sent.body.devOtp]).toEqual([200, true, undefined]);
      expect(mails.at(-1)).toMatchObject({ from: 'Qarvia <noreply@example.com>', to: ['mail@example.com'] });
    } finally {
      log.mockRestore();
      delete process.env.RESEND_API_KEY;
      delete process.env.EMAIL_FROM;
    }
  });

  it('will not create a restaurant without a proven email', async () => {
    expect((await act('create_restaurant', { name: 'X', password: 'a-good-password' })).status).toBe(403);
    const sent = await call(sendOtpHandler, { body: { email: 'proof@example.com' } });
    expect((await act('create_restaurant', { name: 'X', password: 'a-good-password', emailVerificationToken: sent.body.otpToken })).status).toBe(403);
  });
});

describe('Google sign-in', () => {
  const cookieOf = (reply: Reply, name: string) =>
    (reply.headers['set-cookie'] as string[]).find((c) => c.startsWith(`${name}=`))!.split(';')[0];

  async function google(intent: string, claims: Record<string, unknown>, tamper: { state?: string } = {}) {
    const started = await call(googleHandler, { url: `/api/auth/google?start=${intent}` });
    const url = new URL(String(started.headers.location));
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:5199/api/auth/google');
    googleClaims = {
      aud: 'client-id',
      iss: 'https://accounts.google.com',
      exp: Date.now() / 1000 + 600,
      nonce: url.searchParams.get('nonce'),
      email_verified: true,
      name: 'Asha',
      ...claims,
    };
    const back = await call(googleHandler, {
      url: `/api/auth/google?code=abc&state=${tamper.state ?? url.searchParams.get('state')}`,
      cookie: cookieOf(started, 'qv_google_flow'),
    });
    if (!String(back.headers.location).endsWith('google=done')) return { location: back.headers.location };
    return call(googleHandler, { method: 'POST', cookie: cookieOf(back, 'qv_google_result') });
  }

  it('signs a new owner up, then logs the same person in', async () => {
    const first = (await google('owner', { email: 'asha@example.com' })) as Reply;
    expect(first.body.signup).toMatchObject({ email: 'asha@example.com', name: 'Asha' });
    const made = await act('create_restaurant', {
      emailVerificationToken: first.body.signup.verifiedEmailToken,
      name: 'Asha Cafe',
      ownerName: 'Asha',
      menu: [],
    });
    expect(made.body.restaurant).toMatchObject({ ownerEmail: 'asha@example.com', authProvider: 'google' });
    const second = (await google('owner', { email: 'asha@example.com' })) as Reply;
    expect((await call(stateHandler, { token: second.body.ownerToken })).body.restaurants[0].name).toBe('Asha Cafe');
    expect((await call(loginHandler, { body: { email: 'asha@example.com', password: 'managed' } })).status).toBe(401);
    const reset = await call(sendOtpHandler, { body: { email: 'asha@example.com', mode: 'reset' } });
    expect([reset.status, reset.body.code]).toEqual([409, 'google_account']);
  });

  it('rejects forged or unverified identities', async () => {
    const email = 'asha@example.com';
    for (const claims of [{ aud: 'other' }, { nonce: 'x' }, { email_verified: false }, { iss: 'evil' }, { exp: 1 }]) {
      expect(await google('owner', { email, ...claims })).toEqual({ location: '/login?google=failed' });
    }
    expect(await google('owner', { email }, { state: 'wrong' })).toEqual({ location: '/login?google=failed' });
  });

  it('gives admin access only to the allowlist', async () => {
    expect(((await google('admin', { email: 'asha@example.com' })) as Reply).status).toBe(403);
    const boss = (await google('admin', { email: 'boss@example.com' })) as Reply;
    expect((await call(adminHandler, { url: '/?view=overview', token: boss.body.adminToken })).status).toBe(200);
  });
});

describe('super admin', () => {
  let r: Awaited<ReturnType<typeof signUp>>;
  let token: string;
  beforeAll(async () => {
    r = await signUp('managed@example.com', 'Managed Place');
    token = await adminToken();
  });

  it('re-checks the allowlist on every request', async () => {
    expect((await call(adminHandler, { url: '/?view=overview', token })).status).toBe(200);
    process.env.SUPER_ADMIN_EMAILS = 'new-boss@example.com';
    expect((await call(adminHandler, { url: '/?view=overview', token })).status).toBe(401);
    process.env.SUPER_ADMIN_EMAILS = 'boss@example.com';
    const wrong = { action: 'login', email: 'asha@example.com', password: 'local-admin-pass' };
    expect((await call(adminHandler, { body: wrong })).status).toBe(401);
  });

  it('limits admin password guesses', async () => {
    const statuses = [];
    for (let i = 0; i < 9; i += 1) {
      statuses.push((await call(adminHandler, { body: { action: 'login', email: 'boss@example.com', password: `x${i}` } })).status);
    }
    expect(statuses.at(-1)).toBe(429);
  });

  it('searches, changes plans, suspends, and logs each step', async () => {
    const found = await call(adminHandler, { url: '/?view=restaurants&q=managed', token });
    expect(found.body.restaurants).toHaveLength(1);
    expect(found.body.restaurants[0]).toMatchObject({ id: r.id, plan: 'starter', usage: { tables: 2, menuItems: 3 } });
    expect(JSON.stringify(found.body)).not.toMatch(/scrypt|accessToken|razorpayKeySecret/);

    await call(adminHandler, { token, body: { action: 'set_plan', restaurantId: r.id, plan: 'pro' } });
    expect((await call(stateHandler, { token: r.token })).body.restaurants[0].plan).toBe('pro');
    await call(adminHandler, { token, body: { action: 'set_status', restaurantId: r.id, status: 'suspended' } });
    expect((await act('update_restaurant', { patch: { name: 'x' } }, r.token)).body.code).toBe('suspended');
    expect((await act('insert_order', { ...r.guest, items: [{ menuItemId: 'dish-0', quantity: 1 }] })).body.code).toBe('suspended');
    expect((await call(guestHandler, { url: `/?slug=${r.slug}` })).status).toBe(403);
    await call(adminHandler, { token, body: { action: 'set_status', restaurantId: r.id, status: 'active' } });

    const log = (await call(adminHandler, { url: '/?view=activity', token })).body.activity;
    expect(log.slice(0, 3).map((l: { action: string; outcome: string }) => `${l.action}:${l.outcome}`)).toEqual([
      'set_status:done',
      'set_status:done',
      'set_plan:done',
    ]);
    expect(log[0]).toMatchObject({ adminEmail: 'boss@example.com', targetId: r.id });
  });

  it('shows upgrade requests, orders and users', async () => {
    const bad = await call(platformHandler, { body: { action: 'upgrade_request', name: 'A', email: 'nope' } });
    expect(bad.status).toBe(400);
    const sent = await call(platformHandler, {
      token: r.token,
      body: { action: 'upgrade_request', name: 'Ravi', email: 'ravi@example.com', phone: '+91 90000 00000', plan: 'pro', message: '<b>hi</b>' },
    });
    expect(sent.body.ok).toBe(true);
    const list = (await call(adminHandler, { url: '/?view=requests', token })).body.requests;
    expect(list[0]).toMatchObject({ name: 'Ravi', restaurantId: r.id, status: 'new' });
    await call(adminHandler, { token, body: { action: 'update_request_status', requestId: list[0].id, status: 'contacted' } });
    expect((await call(adminHandler, { url: '/?view=requests', token })).body.requests[0].status).toBe('contacted');
    expect((await call(adminHandler, { url: '/?view=orders', token })).body.orders.length).toBeGreaterThan(0);
    const users = (await call(adminHandler, { url: '/?view=users&q=managed', token })).body.users;
    expect(users[0]).toMatchObject({ contact: 'managed@example.com', role: 'owner' });
  });
});

describe('staff', () => {
  it('sees orders without money pages, and only for its own restaurant', async () => {
    const r = await signUp('team@example.com', 'Team Place');
    const other = await signUp('team2@example.com', 'Other Place');
    const foreign = (await act('insert_order', { ...other.guest, items: [{ menuItemId: 'dish-0', quantity: 1 }] })).body.order.id;
    const mine = (await act('insert_order', { ...r.guest, items: [{ menuItemId: 'dish-0', quantity: 1 }] })).body.order.id;
    const added = await act('add_staff', { name: 'Chef', role: 'kitchen' }, r.token);
    const token = added.body.staffToken;
    const seen = (await call(stateHandler, { token })).body;
    expect(seen).toMatchObject({ role: 'kitchen', payments: [], staff: [] });
    expect(seen.restaurants[0]).toMatchObject({ id: r.id, ownerEmail: '' });
    expect(JSON.stringify(seen)).not.toContain('accessToken');
    expect((await act('update_order_status', { orderId: mine, status: 'ready' }, token)).status).toBe(200);
    expect((await act('update_order_status', { orderId: foreign, status: 'ready' }, token)).status).toBe(404);
    for (const action of ['update_restaurant', 'settle_table', 'add_staff', 'delete_order', 'update_payment_verification']) {
      expect((await act(action, { patch: { name: 'x' } }, token)).status).toBe(403);
    }
    expect((await act('remove_staff', { staffId: added.body.member.id }, other.token)).status).toBe(404);
    const fresh = (await act('reset_staff_link', { staffId: added.body.member.id }, r.token)).body.staffToken;
    expect((await call(stateHandler, { token })).status).toBe(401);
    expect((await call(stateHandler, { token: fresh })).status).toBe(200);
    await act('remove_staff', { staffId: added.body.member.id }, r.token);
    expect((await call(stateHandler, { token: fresh })).status).toBe(401);
  });
});

describe('limits on guests and bad input', () => {
  it('slows down order and waiter-call floods', async () => {
    const r = await signUp('flood@example.com', 'Flood Place');
    const orders = [];
    for (let i = 0; i < 16; i += 1) {
      orders.push((await act('insert_order', { ...r.guest, items: [{ menuItemId: 'dish-0', quantity: 1 }] })).status);
    }
    expect(orders.filter((s) => s === 200)).toHaveLength(15);
    expect(orders.at(-1)).toBe(429);
    const calls = [];
    for (let i = 0; i < 7; i += 1) calls.push((await act('insert_call', { ...r.guest, reason: 'Water' })).status);
    expect(calls.at(-1)).toBe(429);
  });

  it('refuses broken settings', async () => {
    const r = await signUp('input@example.com', 'Input Place');
    for (const patch of [
      { name: '' },
      { taxRate: 9 },
      { accentColor: 'red;}' },
      { currency: '<b>' },
      { slug: '../x' },
      { tables: [] },
      { tables: [{ id: '<x>', label: 'T' }] },
      { menu: [{ id: 'a', name: 'A', price: -1 }] },
      { menu: 'x' },
      { paymentConfig: { upiEnabled: true, upiId: 'not-a-upi' } },
      {},
    ]) {
      expect((await act('update_restaurant', { patch }, r.token)).status, JSON.stringify(patch)).toBe(400);
    }
    const clash = await act('update_restaurant', { patch: { slug: 'flood-place' } }, r.token);
    expect(clash.status).toBe(409);
  });

  it('keeps an open bill from losing its table', async () => {
    const r = await signUp('open@example.com', 'Open Place');
    await act('insert_order', { ...r.guest, items: [{ menuItemId: 'dish-0', quantity: 1 }] });
    const patch = { tables: [{ id: 't-2', label: 'Table 2', seats: 2 }] };
    expect((await act('update_restaurant', { patch }, r.token)).status).toBe(409);
  });
});

describe('database setup', () => {
  it('accepts the address however Supabase shows it', () => {
    for (const value of ['https://abc.supabase.co', ' https://abc.supabase.co/rest/v1/ ', 'abc.supabase.co/']) {
      expect(databaseUrl(value)).toBe('https://abc.supabase.co');
    }
  });

  it('tells only the admin that the tables are missing', async () => {
    const login = await call(adminHandler, {
      method: 'POST',
      body: { action: 'login', email: 'boss@example.com', password: 'local-admin-pass' },
    });
    await db.pg.exec('alter table public.restaurants rename to restaurants_away');
    try {
      const admin = await call(adminHandler, { url: '/api/admin?view=overview', token: login.body.adminToken });
      expect([admin.status, admin.body.code]).toEqual([503, 'setup']);
      expect(admin.body.error).toContain('schema.sql');
      const guest = await call(guestHandler, { url: '/api/guest/table?slug=anything' });
      expect(guest.body.error).not.toContain('schema');
    } finally {
      await db.pg.exec('alter table public.restaurants_away rename to restaurants');
    }
  });
});

describe('notices from the platform team', () => {
  it('tells only the restaurant concerned, without naming the admin', async () => {
    const [mine, other] = [await signUp('news@example.com', 'News Cafe'), await signUp('quiet@example.com', 'Quiet Cafe')];
    const admin = await adminToken();
    const change = (body: Record<string, unknown>) => call(adminHandler, { token: admin, body: { restaurantId: mine.id, ...body } });
    const state = async (token: string) => (await call(stateHandler, { token })).body;
    expect((await state(mine.token)).notices).toEqual([]);

    await call(platformHandler, {
      token: mine.token,
      body: { action: 'upgrade_request', name: 'Owner', email: 'news@example.com', plan: 'pro' },
    });
    const { rows } = await db.pg.query<{ id: string }>('select id from upgrade_requests where restaurant_id = $1', [mine.id]);
    expect(rows).toHaveLength(1);
    await change({ action: 'update_request_status', requestId: rows[0].id, status: 'contacted' });
    await change({ action: 'set_plan', plan: 'pro' });
    await change({ action: 'set_plan', plan: 'pro' });
    expect((await change({ action: 'send_message', message: '  ' })).status).toBe(400);
    await change({ action: 'send_message', message: 'Call us on Monday.' });
    await change({ action: 'set_status', status: 'suspended' });

    const seen = await state(mine.token);
    expect(seen.notices.map((n: { title: string }) => n.title)).toEqual([
      'Your restaurant is paused',
      'Message from Qarvia',
      'Your plan is now Pro Growth',
      'We are working on your upgrade request',
    ]);
    expect(seen.notices[1]).toMatchObject({ text: 'Call us on Monday.', read: false });
    expect(JSON.stringify(seen)).not.toContain('boss@example.com');
    expect((await state(other.token)).notices).toEqual([]);

    // Reading works while paused, and only for the owner's own restaurant.
    const upTo = seen.notices[0].id;
    expect((await act('read_notices', { upTo, restaurantId: mine.id }, other.token)).status).toBe(403);
    expect((await act('read_notices', { upTo: 'x' }, mine.token)).status).toBe(400);
    expect((await act('read_notices', { upTo }, mine.token)).status).toBe(200);
    expect((await state(mine.token)).notices.every((n: { read: boolean }) => n.read)).toBe(true);

    await change({ action: 'set_status', status: 'active' });
    const staff = await act('add_staff', { name: 'Ravi', role: 'kitchen' }, mine.token);
    expect((await state(staff.body.staffToken)).notices).toEqual([]);
    expect((await act('read_notices', { upTo }, staff.body.staffToken)).status).toBe(403);
    expect((await change({ action: 'send_message', message: 'x', restaurantId: 'nope' })).status).toBe(404);
    expect((await call(adminHandler, { token: mine.token, body: { action: 'send_message', restaurantId: other.id, message: 'x' } })).status).toBe(401);
  });
});
