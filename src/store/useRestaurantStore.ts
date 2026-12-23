import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildDemoExperience, DEMO_RESTAURANT_ID } from '../data/demo';
import { generateTemplateMenu, getBusinessTypeMeta } from '../data/menuTemplates';
import { FREE } from '../data/plans';
import type {
  BusinessType,
  MenuItem,
  OrderLineItem,
  OrderStatus,
  PaymentGatewayConfig,
  PaymentMethod,
  PaymentRecord,
  Restaurant,
  Notice,
  StaffMember,
  StaffRole,
  TableConfig,
  TableOrder,
  WaiterCall,
  WaiterCallStatus,
} from '../types';
import { act, api, ApiFailure, errorText } from '../utils/api';
import { openOrders, round2 } from '../utils/bill';
import { createTableAccessToken } from '../utils/security';
import { toast } from '../utils/toast';

/** Everything one restaurant's team can see. */
export interface Workspace {
  restaurant: Restaurant;
  orders: TableOrder[];
  waiterCalls: WaiterCall[];
  payments: PaymentRecord[];
  staff: StaffMember[];
  staffReady: boolean;
  notices: Notice[];
}

interface LocalState {
  restaurants: Restaurant[];
  orders: TableOrder[];
  waiterCalls: WaiterCall[];
  payments: PaymentRecord[];
}

export type RestaurantPatch = Partial<
  Pick<
    Restaurant,
    | 'name'
    | 'ownerName'
    | 'businessType'
    | 'cuisineType'
    | 'tagline'
    | 'description'
    | 'slug'
    | 'accentColor'
    | 'currency'
    | 'taxRate'
    | 'tables'
    | 'menu'
    | 'categories'
    | 'paymentConfig'
    | 'menuDesign'
    | 'customDomain'
  >
>;

type LoadStatus = 'signed_out' | 'loading' | 'ready' | 'error';

/**
 * Demo workspaces, and restaurants made before Qarvia saved to a server, live
 * only in this browser. They keep working from the same storage key.
 */
const LOCAL_KEY = 'qarvia_saas_v3';
const TOKEN_KEY = 'qarvia_owner_v4';
const OLD_SESSION_KEY = 'qarvia_session_v3';
const POLL_MS = 5000;
/** A tab in the background still rings, it only asks less often. */
const HIDDEN_POLL_MS = 20_000;
/** Tables a new restaurant starts with. The owner adds the rest. */
const STARTER_TABLES = 5;

const NO_NOTICES: Notice[] = [];
const EMPTY_LOCAL: LocalState = { restaurants: [], orders: [], waiterCalls: [], payments: [] };

function readLocal(): LocalState {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return EMPTY_LOCAL;
    const parsed = JSON.parse(raw) as Partial<LocalState>;
    const list = <T,>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);
    return {
      // Older versions stored the owner's password here in plain text.
      restaurants: list(parsed.restaurants).map((entry) => {
        const restaurant = { ...entry } as Restaurant & { ownerPassword?: string };
        delete restaurant.ownerPassword;
        return restaurant;
      }),
      orders: list(parsed.orders),
      waiterCalls: list(parsed.waiterCalls),
      payments: list(parsed.payments),
    };
  } catch {
    return EMPTY_LOCAL;
  }
}

function readToken(): string | null {
  try {
    const current = localStorage.getItem(TOKEN_KEY);
    if (current) return current;
    const old = JSON.parse(localStorage.getItem(OLD_SESSION_KEY) ?? 'null') as {
      ownerToken?: string;
    } | null;
    return old?.ownerToken ?? null;
  } catch {
    return null;
  }
}

function writeToken(token: string | null) {
  try {
    localStorage.removeItem(OLD_SESSION_KEY);
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Private browsing: the session simply ends with the tab.
  }
}

const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function mergeCategories(existing: string[] | undefined, added: string[]): string[] {
  const names = new Map((existing ?? []).map((name) => [name.toLowerCase(), name]));
  for (const raw of added) {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()];
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export interface SignupInput {
  emailVerificationToken: string;
  email: string;
  ownerName: string;
  password?: string;
  name: string;
  businessType: BusinessType;
}

export function useRestaurantStore() {
  const [local, setLocal] = useState<LocalState>(readLocal);
  const [token, setToken] = useState<string | null>(readToken);
  const [cloud, setCloud] = useState<Workspace | null>(null);
  const [status, setStatus] = useState<LoadStatus>(() => (readToken() ? 'loading' : 'signed_out'));

  const localRef = useRef(local);
  const cloudRef = useRef(cloud);
  const tokenRef = useRef(token);
  /** Counts writes, so a slow poll cannot overwrite something newer. */
  const writes = useRef({ pending: 0, version: 0 });
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const updateLocal = useCallback((build: (prev: LocalState) => LocalState) => {
    const next = build(localRef.current);
    localRef.current = next;
    setLocal(next);
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    } catch {
      // Storage full or blocked: the demo still works until the tab closes.
    }
  }, []);

  const updateCloud = useCallback((build: (prev: Workspace) => Workspace) => {
    if (!cloudRef.current) return;
    cloudRef.current = build(cloudRef.current);
    setCloud(cloudRef.current);
  }, []);

  const changeToken = useCallback((next: string | null) => {
    tokenRef.current = next;
    writeToken(next);
    setToken(next);
  }, []);

  const signOut = useCallback(() => {
    changeToken(null);
    cloudRef.current = null;
    setCloud(null);
    setStatus('signed_out');
  }, [changeToken]);

  const refresh = useCallback(async () => {
    const usedToken = tokenRef.current;
    if (!usedToken) return;
    const { version } = writes.current;
    try {
      const data = await api<{
        configured: boolean;
        role?: string;
        restaurants?: Restaurant[];
        orders?: TableOrder[];
        waiterCalls?: WaiterCall[];
        payments?: PaymentRecord[];
        staff?: StaffMember[];
        staffReady?: boolean;
        notices?: Notice[];
      }>('/api/state', { token: usedToken });
      if (tokenRef.current !== usedToken) return;
      const restaurant = data.restaurants?.[0];
      if (!data.configured || !restaurant) {
        setStatus((prev) => (prev === 'ready' ? prev : 'error'));
        return;
      }
      if (writes.current.pending > 0 || writes.current.version !== version) return;
      cloudRef.current = {
        restaurant,
        orders: data.orders ?? [],
        waiterCalls: data.waiterCalls ?? [],
        payments: data.payments ?? [],
        staff: data.staff ?? [],
        staffReady: data.staffReady !== false,
        notices: data.notices ?? NO_NOTICES,
      };
      setCloud(cloudRef.current);
      setStatus('ready');
    } catch (err) {
      if (tokenRef.current !== usedToken) return;
      if (err instanceof ApiFailure && err.status === 401) {
        signOut();
        toast.info('Your session has ended. Please log in again.');
        return;
      }
      setStatus((prev) => (prev === 'ready' ? prev : 'error'));
    }
  }, [signOut]);

  useEffect(() => {
    if (!token) return;
    void refresh();
    let last = Date.now();
    const load = () => {
      last = Date.now();
      void refresh();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' || Date.now() - last >= HIDDEN_POLL_MS) load();
    }, POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token, refresh]);

  // Another tab signed in or out, or changed the demo.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === LOCAL_KEY) {
        localRef.current = readLocal();
        setLocal(localRef.current);
      }
      if (event.key === TOKEN_KEY && event.newValue !== tokenRef.current) {
        cloudRef.current = null;
        setCloud(null);
        tokenRef.current = event.newValue;
        setToken(event.newValue);
        setStatus(event.newValue ? 'loading' : 'signed_out');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /* ---------------------------------------------------------------- */
  /* Writing                                                           */
  /* ---------------------------------------------------------------- */

  /**
   * Sends one change to the server, in order. The screen may already show it;
   * if the server says no, "undo" takes it back at once, the reason is shown and
   * the real data is loaded.
   */
  const send = useCallback(
    <T,>(
      action: string,
      payload: unknown,
      onDone?: (data: T) => void,
      undo?: (prev: Workspace) => Workspace
    ): Promise<T | null> => {
      writes.current.pending += 1;
      const run = queue.current.then(async () => {
        try {
          const data = await act<T>(action, payload, tokenRef.current);
          writes.current.pending -= 1;
          writes.current.version += 1;
          onDone?.(data);
          return data;
        } catch (err) {
          writes.current.pending -= 1;
          writes.current.version += 1;
          if (err instanceof ApiFailure && err.status === 401) {
            signOut();
            toast.info('Your session has ended. Please log in again.');
          } else {
            if (undo) updateCloud(undo);
            toast.error(errorText(err));
            void refresh();
          }
          return null;
        }
      });
      queue.current = run;
      return run;
    },
    [refresh, signOut, updateCloud]
  );

  const isLocal = useCallback(
    (restaurantId: string) =>
      restaurantId !== cloudRef.current?.restaurant.id &&
      localRef.current.restaurants.some((r) => r.id === restaurantId),
    []
  );

  /** The single path for every change to a restaurant's own details. */
  const patchRestaurant = useCallback(
    async (
      restaurantId: string,
      build: (current: Restaurant) => RestaurantPatch | null,
      success?: string
    ): Promise<boolean> => {
      if (isLocal(restaurantId)) {
        const current = localRef.current.restaurants.find((r) => r.id === restaurantId);
        const patch = current ? build(current) : null;
        if (!patch) return false;
        updateLocal((prev) => ({
          ...prev,
          restaurants: prev.restaurants.map((r) =>
            r.id === restaurantId
              ? {
                  ...r,
                  ...patch,
                  tables: (patch.tables ?? r.tables).map((table) =>
                    table.accessToken ? table : { ...table, accessToken: createTableAccessToken() }
                  ),
                }
              : r
          ),
        }));
        if (success) toast.success(success);
        return true;
      }
      const current = cloudRef.current?.restaurant;
      if (!current || current.id !== restaurantId) return false;
      const patch = build(current);
      if (!patch) return false;
      const before = Object.fromEntries(
        Object.keys(patch).map((key) => [key, current[key as keyof Restaurant]])
      ) as Partial<Restaurant>;
      updateCloud((prev) => ({ ...prev, restaurant: { ...prev.restaurant, ...patch } }));
      const data = await send<{ restaurant: Restaurant }>(
        'update_restaurant',
        { restaurantId, patch },
        (saved) => {
          // With more changes waiting, the last reply carries the final state.
          if (writes.current.pending === 0) {
            updateCloud((prev) => ({ ...prev, restaurant: saved.restaurant }));
          }
        },
        (prev) => ({ ...prev, restaurant: { ...prev.restaurant, ...before } })
      );
      if (data && success) toast.success(success);
      return Boolean(data);
    },
    [isLocal, send, updateCloud, updateLocal]
  );

  const actions = useMemo(() => {
    const updateSettings = (id: string, patch: RestaurantPatch, success = 'Saved.') =>
      patchRestaurant(id, () => patch, success);

    return {
      updateSettings,

      updatePaymentConfig: (id: string, paymentConfig: PaymentGatewayConfig) =>
        updateSettings(id, { paymentConfig }, 'Payment settings saved.'),

      setCustomDomain: (id: string, input: string) => {
        const domain = input
          .trim()
          .toLowerCase()
          .replace(/^https?:\/\//, '')
          .replace(/\/.*$/, '');
        return patchRestaurant(
          id,
          (r) => ({
            customDomain: { ...r.customDomain, domain, status: domain ? 'pending_dns' : 'none' },
          }),
          domain ? 'Domain saved. Add the DNS records below.' : 'Custom domain removed.'
        );
      },

      addMenuItem: (id: string, item: Omit<MenuItem, 'id'>) =>
        patchRestaurant(
          id,
          (r) => ({
            menu: [...r.menu, { ...item, id: uid('dish') }],
            categories: mergeCategories(r.categories, [item.category]),
          }),
          `${item.name} is on the menu.`
        ),

      importMenuItems: (id: string, items: Omit<MenuItem, 'id'>[]) =>
        patchRestaurant(
          id,
          (r) => ({
            menu: [...r.menu, ...items.map((item) => ({ ...item, id: uid('dish') }))],
            categories: mergeCategories(
              r.categories,
              items.map((item) => item.category)
            ),
          }),
          `${items.length} ${items.length === 1 ? 'dish' : 'dishes'} added to the menu.`
        ),

      updateMenuItem: (id: string, itemId: string, patch: Partial<MenuItem>, success = 'Dish updated.') =>
        patchRestaurant(
          id,
          (r) => ({
            menu: r.menu.map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
            ...(patch.category ? { categories: mergeCategories(r.categories, [patch.category]) } : {}),
          }),
          success
        ),

      deleteMenuItem: (id: string, itemId: string) =>
        patchRestaurant(id, (r) => ({ menu: r.menu.filter((m) => m.id !== itemId) }), 'Dish deleted.'),

      addCategory: (id: string, name: string) =>
        patchRestaurant(
          id,
          (r) => ({ categories: mergeCategories(r.categories, [name]) }),
          `Category “${name}” added.`
        ),

      renameCategory: (id: string, oldName: string, newName: string) =>
        patchRestaurant(
          id,
          (r) => ({
            categories: mergeCategories(
              (r.categories ?? []).map((c) => (same(c, oldName) ? newName : c)),
              [newName]
            ),
            menu: r.menu.map((m) => (same(m.category, oldName) ? { ...m, category: newName } : m)),
          }),
          `Renamed to “${newName}”.`
        ),

      deleteCategory: (id: string, name: string) =>
        patchRestaurant(
          id,
          (r) => ({ categories: (r.categories ?? []).filter((c) => !same(c, name)) }),
          `Category “${name}” removed.`
        ),

      addTable: (id: string, table: Omit<TableConfig, 'id'>) =>
        patchRestaurant(
          id,
          (r) => ({ tables: [...r.tables, { ...table, id: uid('t') }] }),
          `${table.label} is ready. Print its QR code.`
        ),

      deleteTable: (id: string, tableId: string) =>
        patchRestaurant(
          id,
          (r) => ({ tables: r.tables.filter((t) => t.id !== tableId) }),
          'Table removed. Its printed QR code no longer works.'
        ),

      setOrderStatus: async (orderId: string, orderStatus: OrderStatus): Promise<void> => {
        const change = (orders: TableOrder[]) =>
          orders.map((o) => (o.id === orderId ? { ...o, status: orderStatus } : o));
        if (localRef.current.orders.some((o) => o.id === orderId)) {
          updateLocal((prev) => ({ ...prev, orders: change(prev.orders) }));
          return;
        }
        const old = cloudRef.current?.orders.find((o) => o.id === orderId)?.status;
        updateCloud((prev) => ({ ...prev, orders: change(prev.orders) }));
        await send('update_order_status', { orderId, status: orderStatus }, undefined, (prev) => ({
          ...prev,
          orders: prev.orders.map((o) => (o.id === orderId && old ? { ...o, status: old } : o)),
        }));
      },

      setCallStatus: async (callId: string, callStatus: WaiterCallStatus): Promise<void> => {
        const change = (calls: WaiterCall[]) =>
          calls.map((c) => (c.id === callId ? { ...c, status: callStatus } : c));
        if (localRef.current.waiterCalls.some((c) => c.id === callId)) {
          updateLocal((prev) => ({ ...prev, waiterCalls: change(prev.waiterCalls) }));
          return;
        }
        const old = cloudRef.current?.waiterCalls.find((c) => c.id === callId)?.status;
        updateCloud((prev) => ({ ...prev, waiterCalls: change(prev.waiterCalls) }));
        await send('update_call_status', { callId, status: callStatus }, undefined, (prev) => ({
          ...prev,
          waiterCalls: prev.waiterCalls.map((c) => (c.id === callId && old ? { ...c, status: old } : c)),
        }));
      },

      deleteOrder: async (orderId: string): Promise<void> => {
        const change = (orders: TableOrder[]) => orders.filter((o) => o.id !== orderId);
        if (localRef.current.orders.some((o) => o.id === orderId)) {
          updateLocal((prev) => ({ ...prev, orders: change(prev.orders) }));
          toast.success('Order removed.');
          return;
        }
        const old = cloudRef.current?.orders ?? [];
        updateCloud((prev) => ({ ...prev, orders: change(prev.orders) }));
        const undo = (prev: Workspace) => ({
          ...prev,
          orders: [...old.filter((o) => o.id === orderId), ...change(prev.orders)],
        });
        if (await send('delete_order', { orderId }, undefined, undo)) toast.success('Order removed.');
      },

      reviewPayment: async (paymentId: string, verdict: 'verified' | 'rejected'): Promise<void> => {
        const apply = <T extends Pick<LocalState, 'orders' | 'payments'>>(prev: T): T => {
          const covered = new Set(prev.payments.find((p) => p.id === paymentId)?.orderIds ?? []);
          return {
            ...prev,
            payments: prev.payments.map((p) =>
              p.id === paymentId ? { ...p, verificationStatus: verdict } : p
            ),
            orders: prev.orders.map((o) => {
              if (verdict === 'verified') return covered.has(o.id) ? { ...o, paid: true, paymentId } : o;
              return o.paymentId === paymentId ? { ...o, paid: false, paymentId: undefined } : o;
            }),
          };
        };
        const done = verdict === 'verified' ? 'Payment confirmed.' : 'Payment rejected. The bill is open again.';
        if (localRef.current.payments.some((p) => p.id === paymentId)) {
          updateLocal(apply);
          toast.success(done);
          return;
        }
        const old = cloudRef.current;
        updateCloud(apply);
        const undo = (prev: Workspace) => ({
          ...prev,
          payments: prev.payments.map((p) => old?.payments.find((o) => o.id === p.id && p.id === paymentId) ?? p),
          orders: prev.orders.map((o) => {
            const was = old?.orders.find((x) => x.id === o.id);
            return was ? { ...o, paid: was.paid, paymentId: was.paymentId } : o;
          }),
        });
        if (await send('update_payment_verification', { paymentId, verificationStatus: verdict }, undefined, undo)) {
          toast.success(done);
        }
      },

      settleTable: async (id: string, tableId: string, method: 'cash' | 'upi'): Promise<void> => {
        if (isLocal(id)) {
          const payment = localBill(localRef.current, id, tableId, method, 0, undefined, 'verified');
          if (!payment) return;
          updateLocal((prev) => ({
            ...prev,
            payments: [payment, ...prev.payments],
            orders: prev.orders.map((o) =>
              payment.orderIds.includes(o.id) ? { ...o, paid: true, paymentId: payment.id } : o
            ),
          }));
          toast.success('Bill settled.');
          return;
        }
        const covered = cloudRef.current
          ? localBill(cloudRef.current, id, tableId, method, 0, undefined, 'verified')?.orderIds ?? []
          : [];
        const mark = (paid: boolean, paymentId?: string, ids = covered) => (prev: Workspace) => ({
          ...prev,
          orders: prev.orders.map((o) => (ids.includes(o.id) ? { ...o, paid, paymentId } : o)),
        });
        updateCloud(mark(true));
        const data = await send<{ payment: PaymentRecord }>(
          'settle_table',
          { tableId, method },
          ({ payment }) => {
            updateCloud(mark(true, payment.id, payment.orderIds));
            updateCloud((prev) => ({ ...prev, payments: [payment, ...prev.payments] }));
          },
          mark(false)
        );
        if (data) toast.success('Bill settled.');
      },

      addStaff: async (name: string, role: StaffRole) => {
        const data = await send<{ member: StaffMember; staffToken: string }>('add_staff', { name, role });
        if (!data) return null;
        updateCloud((prev) => ({ ...prev, staff: [...prev.staff, data.member] }));
        return data.staffToken;
      },

      readNotices: async (): Promise<void> => {
        const upTo = Math.max(0, ...(cloudRef.current?.notices ?? []).map((n) => n.id));
        if (!upTo) return;
        updateCloud((prev) => ({ ...prev, notices: prev.notices.map((n) => ({ ...n, read: true })) }));
        await send('read_notices', { upTo });
      },

      resetStaffLink: async (staffId: string) =>
        (await send<{ staffToken: string }>('reset_staff_link', { staffId }))?.staffToken ?? null,

      removeStaff: async (staffId: string) => {
        const old = cloudRef.current?.staff ?? [];
        updateCloud((prev) => ({ ...prev, staff: prev.staff.filter((s) => s.id !== staffId) }));
        if (await send('remove_staff', { staffId }, undefined, (prev) => ({ ...prev, staff: old }))) {
          toast.success('Staff member removed. Their link no longer works.');
        }
      },
    };
  }, [isLocal, patchRestaurant, send, updateCloud, updateLocal]);

  /* ---------------------------------------------------------------- */
  /* The guest side of a workspace that lives only in this browser     */
  /* ---------------------------------------------------------------- */

  const localGuest = useMemo(
    () => ({
      placeOrder: async (
        restaurantId: string,
        tableId: string,
        items: OrderLineItem[],
        kitchenNotes: string
      ): Promise<TableOrder> => {
        const restaurant = localRef.current.restaurants.find((r) => r.id === restaurantId);
        const subtotal = round2(items.reduce((sum, i) => sum + i.price * i.quantity, 0));
        const order: TableOrder = {
          id: uid('ord'),
          restaurantId,
          tableId,
          tableLabel: restaurant?.tables.find((t) => t.id === tableId)?.label ?? tableId,
          items,
          subtotal,
          tax: round2(subtotal * (restaurant?.taxRate ?? 0)),
          status: 'pending',
          paid: false,
          createdAt: new Date().toISOString(),
          kitchenNotes: kitchenNotes.trim() || undefined,
        };
        updateLocal((prev) => ({ ...prev, orders: [order, ...prev.orders] }));
        return order;
      },
      callWaiter: async (restaurantId: string, tableId: string, reason: string, note: string) => {
        const restaurant = localRef.current.restaurants.find((r) => r.id === restaurantId);
        const call: WaiterCall = {
          id: uid('call'),
          restaurantId,
          tableId,
          tableLabel: restaurant?.tables.find((t) => t.id === tableId)?.label ?? tableId,
          reason,
          note: note.trim() || undefined,
          status: 'open',
          createdAt: new Date().toISOString(),
        };
        updateLocal((prev) => ({ ...prev, waiterCalls: [call, ...prev.waiterCalls] }));
      },
      cancelOrder: async (orderId: string) => {
        updateLocal((prev) => ({ ...prev, orders: prev.orders.filter((o) => o.id !== orderId) }));
      },
      pay: async (
        restaurantId: string,
        tableId: string,
        method: PaymentMethod,
        tip: number,
        utr?: string
      ): Promise<PaymentRecord> => {
        const payment = localBill(
          localRef.current,
          restaurantId,
          tableId,
          method,
          method === 'cash' ? 0 : tip,
          utr,
          'pending_verification'
        );
        if (!payment) throw new ApiFailure('There is no unpaid bill for this table.');
        updateLocal((prev) => ({ ...prev, payments: [payment, ...prev.payments] }));
        return payment;
      },
    }),
    [updateLocal]
  );

  /* ---------------------------------------------------------------- */
  /* Signing in                                                        */
  /* ---------------------------------------------------------------- */

  const signIn = useCallback(
    (ownerToken: string, restaurant?: Restaurant) => {
      cloudRef.current = restaurant
        ? { restaurant, orders: [], waiterCalls: [], payments: [], staff: [], staffReady: true, notices: NO_NOTICES }
        : null;
      setCloud(cloudRef.current);
      setStatus(restaurant ? 'ready' : 'loading');
      changeToken(ownerToken);
    },
    [changeToken]
  );

  const register = useCallback(
    async (input: SignupInput): Promise<Restaurant> => {
      const meta = getBusinessTypeMeta(input.businessType);
      // Bring across a restaurant this browser made before accounts were saved
      // on the server, so nobody has to type their menu again.
      const old = localRef.current.restaurants.find(
        (r) => !r.isDemo && same(r.ownerEmail ?? '', input.email)
      );
      const menu = (old?.menu.length ? old.menu : generateTemplateMenu(input.businessType)).slice(
        0,
        FREE.menuItems
      );
      const tables = (
        old?.tables.length
          ? old.tables
          : Array.from({ length: STARTER_TABLES }, (_, i) => ({
              id: `t${i + 1}`,
              label: `Table ${i + 1}`,
              seats: i % 2 === 0 ? 2 : 4,
              zone: i < 4 ? 'Main Dining' : 'Patio',
            }))
      ).slice(0, FREE.tables);
      const data = await act<{ ownerToken: string; restaurant: Restaurant }>('create_restaurant', {
        emailVerificationToken: input.emailVerificationToken,
        name: input.name.trim(),
        ownerName: input.ownerName.trim(),
        password: input.password,
        businessType: input.businessType,
        cuisineType: old?.cuisineType || meta.cuisineType,
        tagline: old?.tagline || meta.tagline,
        description: old?.description ?? '',
        accentColor: old?.accentColor || meta.accentColor,
        currency: old?.currency || '₹',
        taxRate: old?.taxRate ?? 0.05,
        categories: mergeCategories(
          old?.categories,
          menu.map((item) => item.category)
        ),
        menu,
        tables,
      });
      signIn(data.ownerToken, data.restaurant);
      return data.restaurant;
    },
    [signIn]
  );

  const startDemo = useCallback((): Restaurant => {
    const demo = buildDemoExperience();
    const keep = (item: { restaurantId: string }) => item.restaurantId !== DEMO_RESTAURANT_ID;
    updateLocal((prev) => ({
      restaurants: [...prev.restaurants.filter((r) => !r.isDemo), demo.restaurant],
      orders: [...demo.orders, ...prev.orders.filter(keep)],
      waiterCalls: [...demo.waiterCalls, ...prev.waiterCalls.filter(keep)],
      payments: [...demo.payments, ...prev.payments.filter(keep)],
    }));
    return demo.restaurant;
  }, [updateLocal]);

  const removeDemo = useCallback(() => {
    const keep = (item: { restaurantId: string }) => item.restaurantId !== DEMO_RESTAURANT_ID;
    updateLocal((prev) => ({
      restaurants: prev.restaurants.filter((r) => !r.isDemo),
      orders: prev.orders.filter(keep),
      waiterCalls: prev.waiterCalls.filter(keep),
      payments: prev.payments.filter(keep),
    }));
  }, [updateLocal]);

  const localWorkspace = useCallback(
    (slug: string): Workspace | null => {
      const restaurant = local.restaurants.find((r) => r.slug === slug || r.id === slug);
      if (!restaurant) return null;
      const mine = (item: { restaurantId: string }) => item.restaurantId === restaurant.id;
      return {
        restaurant,
        orders: local.orders.filter(mine),
        waiterCalls: local.waiterCalls.filter(mine),
        payments: local.payments.filter(mine),
        staff: [],
        staffReady: true,
        notices: NO_NOTICES,
      };
    },
    [local]
  );

  return {
    status,
    cloud,
    /** Restaurants from before accounts were saved on the server. */
    browserOnlyRestaurants: local.restaurants.filter((r) => !r.isDemo),
    localWorkspace,
    localGuest,
    actions,
    refresh,
    register,
    signIn,
    signOut,
    startDemo,
    removeDemo,
  };
}

export type WorkspaceActions = ReturnType<typeof useRestaurantStore>['actions'];
export type LocalGuest = ReturnType<typeof useRestaurantStore>['localGuest'];

function localBill(
  state: Pick<LocalState, 'orders' | 'payments'>,
  restaurantId: string,
  tableId: string,
  method: PaymentMethod,
  tip: number,
  utr: string | undefined,
  verificationStatus: PaymentRecord['verificationStatus']
): PaymentRecord | null {
  const mine = (item: { restaurantId: string; tableId: string }) =>
    item.restaurantId === restaurantId && item.tableId === tableId;
  const orders = openOrders(state.orders.filter(mine), state.payments.filter(mine));
  if (orders.length === 0) return null;
  const subtotal = round2(orders.reduce((sum, o) => sum + o.subtotal, 0));
  const tax = round2(orders.reduce((sum, o) => sum + o.tax, 0));
  return {
    id: uid('pay'),
    restaurantId,
    tableId,
    tableLabel: orders[0].tableLabel,
    orderIds: orders.map((o) => o.id),
    subtotal,
    tax,
    tip: round2(Math.max(0, tip)),
    total: round2(subtotal + tax + Math.max(0, tip)),
    method,
    utr,
    verificationStatus,
    paidAt: new Date().toISOString(),
  };
}
