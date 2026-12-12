import type { PaymentRecord, Restaurant, TableOrder, WaiterCall } from '../types';
import { generateTemplateMenu, getBusinessTypeMeta } from './menuTemplates';
import { createTableAccessToken } from '../utils/security';

export const DEMO_RESTAURANT_ID = 'qarvia-demo';
export const DEMO_RESTAURANT_SLUG = 'qarvia-demo';

export interface DemoExperience {
  restaurant: Restaurant;
  orders: TableOrder[];
  waiterCalls: WaiterCall[];
  payments: PaymentRecord[];
}

function minsAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60 * 1000).toISOString();
}

/**
 * Builds a fresh, randomized demo workspace every time. The demo is local-only
 * and never appears in the platform admin console or marketing site.
 */
export function buildDemoExperience(): DemoExperience {
  const meta = getBusinessTypeMeta('restaurant');
  const menu = generateTemplateMenu('restaurant', 10);
  const nowIso = new Date().toISOString();
  const tables = [
    { id: 'd-t1', label: 'Table 1', seats: 2, zone: 'Window' },
    { id: 'd-t2', label: 'Table 2', seats: 4, zone: 'Main Hall' },
    { id: 'd-t3', label: 'Table 3', seats: 4, zone: 'Main Hall' },
    { id: 'd-t4', label: 'Garden 1', seats: 6, zone: 'Garden' },
    { id: 'd-t5', label: 'Chef Counter', seats: 2, zone: 'Open Kitchen' },
    { id: 'd-t6', label: 'Bar Seat 1', seats: 1, zone: 'Bar' },
  ].map((table) => ({ ...table, accessToken: createTableAccessToken() }));

  const restaurant: Restaurant = {
    id: DEMO_RESTAURANT_ID,
    slug: DEMO_RESTAURANT_SLUG,
    ownerName: 'Qarvia Demo',
    ownerEmail: 'demo@qarvia.app',
    ownerPassword: '',
    emailVerified: true,
    plan: 'pro',
    status: 'active',
    businessType: 'restaurant',
    isDemo: true,
    createdAt: nowIso,
    customDomain: {
      domain: '',
      status: 'none',
      verificationToken: 'demo-verify',
      sslActive: false,
      updatedAt: nowIso,
    },
    paymentConfig: {
      upiEnabled: true,
      upiId: 'demo.bistro@okaxis',
      merchantName: 'Demo Bistro by Qarvia',
      paytmMid: '',
      razorpayEnabled: false,
      razorpayKeyId: '',
      razorpayKeySecret: '',
      upiVerified: true,
      upiVerifiedAt: nowIso,
      cashEnabled: true,
    },
    name: 'Demo Bistro by Qarvia',
    cuisineType: meta.cuisineType,
    tagline: 'A live sandbox — order, call a waiter and pay through the guest flow',
    description:
      'This is a private demo workspace generated for you. Every dish, table, order and payment here is randomized. Nothing is sent to the cloud.',
    accentColor: '#DC2626',
    currency: '₹',
    taxRate: 0.05,
    tables,
    menu,
    categories: Array.from(new Set(menu.map((item) => item.category))),
  };

  const first = menu[0];
  const second = menu[1] ?? menu[0];
  const third = menu[2] ?? menu[0];
  const stamp = Date.now().toString(36);

  const pendingItems = [
    { menuItemId: first.id, name: first.name, price: first.price, quantity: 1 },
    { menuItemId: second.id, name: second.name, price: second.price, quantity: 2 },
  ];
  const paidItems = [
    { menuItemId: third.id, name: third.name, price: third.price, quantity: 2 },
    { menuItemId: first.id, name: first.name, price: first.price, quantity: 1 },
  ];
  const pendingSubtotal = pendingItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const paidSubtotal = paidItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const pendingOrder: TableOrder = {
    id: `demo-ord-live-${stamp}`,
    restaurantId: restaurant.id,
    tableId: 'd-t2',
    tableLabel: 'Table 2',
    items: pendingItems,
    subtotal: pendingSubtotal,
    tax: Number((pendingSubtotal * restaurant.taxRate).toFixed(2)),
    status: 'preparing',
    paid: false,
    createdAt: minsAgo(7),
    kitchenNotes: 'Demo order — try advancing it from the kitchen display.',
  };

  const paidOrder: TableOrder = {
    id: `demo-ord-paid-${stamp}`,
    restaurantId: restaurant.id,
    tableId: 'd-t4',
    tableLabel: 'Garden 1',
    items: paidItems,
    subtotal: paidSubtotal,
    tax: Number((paidSubtotal * restaurant.taxRate).toFixed(2)),
    status: 'served',
    paid: true,
    paymentId: `demo-pay-${stamp}`,
    createdAt: minsAgo(48),
  };

  const payment: PaymentRecord = {
    id: `demo-pay-${stamp}`,
    restaurantId: restaurant.id,
    tableId: 'd-t4',
    tableLabel: 'Garden 1',
    orderIds: [paidOrder.id],
    subtotal: paidOrder.subtotal,
    tax: paidOrder.tax,
    tip: 120,
    total: Number((paidOrder.subtotal + paidOrder.tax + 120).toFixed(2)),
    method: 'upi',
    utr: '424242424242',
    verificationStatus: 'verified',
    paidAt: minsAgo(45),
  };

  const waiterCall: WaiterCall = {
    id: `demo-call-${stamp}`,
    restaurantId: restaurant.id,
    tableId: 'd-t2',
    tableLabel: 'Table 2',
    reason: 'Refill Water',
    note: 'Demo guest asked for sparkling water',
    status: 'open',
    createdAt: minsAgo(2),
  };

  return {
    restaurant,
    orders: [pendingOrder, paidOrder],
    waiterCalls: [waiterCall],
    payments: [payment],
  };
}
