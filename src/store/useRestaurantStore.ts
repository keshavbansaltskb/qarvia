import { useEffect, useState, useCallback } from 'react';
import type {
  DomainStatus,
  MenuItem,
  OrderLineItem,
  OrderStatus,
  PaymentGatewayConfig,
  PaymentMethod,
  PaymentRecord,
  PaymentVerificationStatus,
  PlanTier,
  Restaurant,
  RestaurantStatus,
  SessionState,
  TableConfig,
  TableOrder,
  WaiterCall,
  WaiterCallStatus,
} from '../types';
import {
  SEED_ORDERS,
  SEED_PAYMENTS,
  SEED_RESTAURANTS,
  SEED_WAITER_CALLS,
} from '../data/seed';

interface PersistedState {
  restaurants: Restaurant[];
  orders: TableOrder[];
  waiterCalls: WaiterCall[];
  payments: PaymentRecord[];
}

const STORAGE_KEY = 'qarvia_saas_v3';
const SESSION_KEY = 'qarvia_session_v3';
const CHANNEL_NAME = 'qarvia_saas_sync_v3';

function getInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (Array.isArray(parsed.restaurants) && parsed.restaurants.length > 0) {
        return {
          restaurants: parsed.restaurants,
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          waiterCalls: Array.isArray(parsed.waiterCalls) ? parsed.waiterCalls : [],
          payments: Array.isArray(parsed.payments) ? parsed.payments : [],
        };
      }
    }
  } catch {
    // Fallback to seed data
  }
  return {
    restaurants: SEED_RESTAURANTS,
    orders: SEED_ORDERS,
    waiterCalls: SEED_WAITER_CALLS,
    payments: SEED_PAYMENTS,
  };
}

function getInitialSession(): SessionState {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SessionState;
      return {
        ownerRestaurantId: parsed.ownerRestaurantId ?? null,
        superAdminToken: parsed.superAdminToken ?? null,
      };
    }
  } catch {
    // ignore
  }
  return {
    ownerRestaurantId: null,
    superAdminToken: null,
  };
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `rest-${Date.now().toString(36)}`
  );
}

async function syncCloudAction(action: string, payload: unknown) {
  try {
    await fetch('/api/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, payload }),
    });
  } catch {
    // Offline or local-only mode: localStorage already updated
  }
}

export function useRestaurantStore() {
  const [state, setState] = useState<PersistedState>(() => getInitialState());
  const [session, setSession] = useState<SessionState>(() => getInitialSession());
  const [cloudDatabaseConnected, setCloudDatabaseConnected] = useState(false);

  const persistAndBroadcast = useCallback((next: PersistedState) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel(CHANNEL_NAME);
        ch.postMessage({ type: 'sync', payload: next });
        ch.close();
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const updateSession = useCallback((updater: (prev: SessionState) => SessionState) => {
    setSession((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const updateState = useCallback(
    (updater: (prev: PersistedState) => PersistedState) => {
      setState((prev) => {
        const next = updater(prev);
        persistAndBroadcast(next);
        return next;
      });
    },
    [persistAndBroadcast]
  );

  // Hydrate & live-poll from Supabase Postgres API when configured on Vercel
  useEffect(() => {
    let active = true;
    let pollTimer: number | null = null;

    const fetchCloudState = async () => {
      try {
        const res = await fetch('/api/state');
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active || !data?.configured) return;
        setCloudDatabaseConnected(true);
        if (Array.isArray(data.restaurants) && data.restaurants.length > 0) {
          const hydrated: PersistedState = {
            restaurants: data.restaurants,
            orders: data.orders ?? [],
            waiterCalls: data.waiterCalls ?? [],
            payments: data.payments ?? [],
          };
          setState(hydrated);
          persistAndBroadcast(hydrated);
        }
      } catch {
        // Ignore transient network errors
      }
    };

    void fetchCloudState();
    pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchCloudState();
      }
    }, 5000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchCloudState();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      if (pollTimer) window.clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [persistAndBroadcast]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          setState(JSON.parse(e.newValue) as PersistedState);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', handleStorage);

    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (event) => {
        if (event.data?.type === 'sync' && event.data?.payload) {
          setState(event.data.payload as PersistedState);
        }
      };
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      ch?.close();
    };
  }, []);

  const registerRestaurant = useCallback(
    (input: {
      ownerName: string;
      ownerEmail: string;
      ownerPassword: string;
      emailVerified: boolean;
      name: string;
      cuisineType: string;
      slug?: string;
      tagline: string;
      description: string;
      accentColor: string;
      currency: string;
      taxRate: number;
      tableCount: number;
      plan: PlanTier;
      customDomain?: string;
      upiId?: string;
    }): { ok: true; restaurant: Restaurant } | { ok: false; error: string } => {
      const emailLower = input.ownerEmail.trim().toLowerCase();
      if (state.restaurants.some((r) => r.ownerEmail.toLowerCase() === emailLower)) {
        return { ok: false, error: 'An account with this email already exists. Please log in.' };
      }

      const rawSlug = slugify(input.slug || input.name);
      const uniqueSlug = state.restaurants.some((r) => r.slug === rawSlug)
        ? `${rawSlug}-${Math.random().toString(36).slice(2, 5)}`
        : rawSlug;

      const cleanDomain = (input.customDomain ?? '')
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/\/.*$/, '');

      const id = uniqueSlug;
      const nowIso = new Date().toISOString();
      const tables: TableConfig[] = Array.from(
        { length: Math.max(1, Math.min(30, input.tableCount)) },
        (_, i) => ({
          id: `t${i + 1}`,
          label: `Table ${i + 1}`,
          seats: i % 2 === 0 ? 2 : 4,
          zone: i < 4 ? 'Main Dining' : 'Patio',
        })
      );

      const newRestaurant: Restaurant = {
        id,
        slug: uniqueSlug,
        ownerName: input.ownerName.trim(),
        ownerEmail: emailLower,
        ownerPassword: input.ownerPassword,
        emailVerified: input.emailVerified,
        plan: input.plan,
        status: 'active',
        createdAt: nowIso,
        customDomain: {
          domain: cleanDomain,
          status: cleanDomain ? 'pending_dns' : 'none',
          verificationToken: `tt-verify-${Math.random().toString(36).slice(2, 8)}`,
          sslActive: false,
          updatedAt: nowIso,
        },
        paymentConfig: {
          upiEnabled: Boolean(input.upiId?.trim()),
          upiId: (input.upiId ?? '').trim(),
          merchantName: input.name.trim(),
          paytmMid: '',
          razorpayEnabled: false,
          razorpayKeyId: '',
          razorpayKeySecret: '',
          cashEnabled: true,
        },
        name: input.name.trim(),
        cuisineType: input.cuisineType.trim(),
        tagline: input.tagline.trim() || `${input.cuisineType.trim()} • Fresh daily menu`,
        description:
          input.description.trim() ||
          `Welcome to ${input.name.trim()}. Scan any table QR to browse our menu, order, call a waiter, and pay.`,
        accentColor: input.accentColor || '#DC2626',
        currency: input.currency || '₹',
        taxRate: Number.isFinite(input.taxRate) ? input.taxRate : 0.05,
        tables,
        menu: [],
      };

      updateState((prev) => ({
        ...prev,
        restaurants: [...prev.restaurants, newRestaurant],
      }));
      updateSession((prev) => ({ ...prev, ownerRestaurantId: newRestaurant.id }));
      void syncCloudAction('upsert_restaurant', newRestaurant);
      return { ok: true, restaurant: newRestaurant };
    },
    [state.restaurants, updateState, updateSession]
  );

  const loginOwner = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ ok: true; restaurant: Restaurant } | { ok: false; error: string }> => {
      const emailLower = email.trim().toLowerCase();
      try {
        const resp = await fetch('/api/auth/owner-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: emailLower, password }),
        });
        const data = (await resp.json()) as {
          ok?: boolean;
          mode?: 'cloud' | 'local';
          restaurantId?: string;
          error?: string;
        };

        if (resp.status === 401 || (!resp.ok && data.mode === 'cloud')) {
          return { ok: false, error: data.error || 'Invalid email or password.' };
        }

        if (data.ok && data.mode === 'cloud' && data.restaurantId) {
          const match = state.restaurants.find((r) => r.id === data.restaurantId);
          if (!match) {
            return { ok: false, error: 'Restaurant record not synced yet. Refresh and retry.' };
          }
          updateSession((prev) => ({ ...prev, ownerRestaurantId: match.id }));
          return { ok: true, restaurant: match };
        }
      } catch {
        // Fall back to local verification if API unreachable
      }

      const match = state.restaurants.find(
        (r) => r.ownerEmail.toLowerCase() === emailLower && r.ownerPassword === password
      );
      if (!match) {
        return { ok: false, error: 'Invalid email or password.' };
      }
      updateSession((prev) => ({ ...prev, ownerRestaurantId: match.id }));
      return { ok: true, restaurant: match };
    },
    [state.restaurants, updateSession]
  );

  const loginOwnerQuick = useCallback(
    (restaurantId: string) => {
      updateSession((prev) => ({ ...prev, ownerRestaurantId: restaurantId }));
    },
    [updateSession]
  );

  const logoutOwner = useCallback(() => {
    updateSession((prev) => ({ ...prev, ownerRestaurantId: null }));
  }, [updateSession]);

  const setSuperAdminToken = useCallback(
    (token: string | null) => {
      updateSession((prev) => ({ ...prev, superAdminToken: token }));
    },
    [updateSession]
  );

  const syncRestaurantRow = useCallback((updated: Restaurant) => {
    void syncCloudAction('upsert_restaurant', updated);
  }, []);

  const updateRestaurantSettings = useCallback(
    (
      restaurantId: string,
      patch: Partial<
        Pick<
          Restaurant,
          'name' | 'cuisineType' | 'tagline' | 'description' | 'slug' | 'currency' | 'taxRate' | 'accentColor' | 'plan'
        >
      >
    ) => {
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const nextSlug = patch.slug ? slugify(patch.slug) : r.slug;
          const next = { ...r, ...patch, slug: nextSlug };
          syncRestaurantRow(next);
          return next;
        }),
      }));
    },
    [updateState, syncRestaurantRow]
  );

  const updatePaymentConfig = useCallback(
    (restaurantId: string, config: PaymentGatewayConfig) => {
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const next = { ...r, paymentConfig: config };
          syncRestaurantRow(next);
          return next;
        }),
      }));
    },
    [updateState, syncRestaurantRow]
  );

  const setCustomDomain = useCallback(
    (restaurantId: string, domainInput: string) => {
      const clean = domainInput
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/\/.*$/, '');
      const nowIso = new Date().toISOString();
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const next: Restaurant = {
            ...r,
            customDomain: {
              ...r.customDomain,
              domain: clean,
              status: clean ? 'pending_dns' : 'none',
              sslActive: false,
              updatedAt: nowIso,
            },
          };
          syncRestaurantRow(next);
          return next;
        }),
      }));
    },
    [updateState, syncRestaurantRow]
  );

  const updateDomainStatus = useCallback(
    (restaurantId: string, status: DomainStatus) => {
      const nowIso = new Date().toISOString();
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const next: Restaurant = {
            ...r,
            customDomain: {
              ...r.customDomain,
              status,
              sslActive: status === 'verified',
              updatedAt: nowIso,
            },
          };
          syncRestaurantRow(next);
          return next;
        }),
      }));
    },
    [updateState, syncRestaurantRow]
  );

  const setRestaurantStatus = useCallback(
    (restaurantId: string, status: RestaurantStatus) => {
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const next = { ...r, status };
          syncRestaurantRow(next);
          return next;
        }),
      }));
    },
    [updateState, syncRestaurantRow]
  );

  const addMenuItem = useCallback(
    (restaurantId: string, item: Omit<MenuItem, 'id'>) => {
      const created: MenuItem = { ...item, id: uid('dish') };
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const next = { ...r, menu: [...r.menu, created] };
          syncRestaurantRow(next);
          return next;
        }),
      }));
      return created;
    },
    [updateState, syncRestaurantRow]
  );

  const updateMenuItem = useCallback(
    (restaurantId: string, itemId: string, patch: Partial<MenuItem>) => {
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const next = {
            ...r,
            menu: r.menu.map((m) => (m.id === itemId ? { ...m, ...patch } : m)),
          };
          syncRestaurantRow(next);
          return next;
        }),
      }));
    },
    [updateState, syncRestaurantRow]
  );

  const deleteMenuItem = useCallback(
    (restaurantId: string, itemId: string) => {
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const next = { ...r, menu: r.menu.filter((m) => m.id !== itemId) };
          syncRestaurantRow(next);
          return next;
        }),
      }));
    },
    [updateState, syncRestaurantRow]
  );

  const addTable = useCallback(
    (restaurantId: string, table: Omit<TableConfig, 'id'>) => {
      const id = `t-${Math.random().toString(36).slice(2, 6)}`;
      const created: TableConfig = { ...table, id };
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const next = { ...r, tables: [...r.tables, created] };
          syncRestaurantRow(next);
          return next;
        }),
      }));
      return created;
    },
    [updateState, syncRestaurantRow]
  );

  const deleteTable = useCallback(
    (restaurantId: string, tableId: string) => {
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const next = { ...r, tables: r.tables.filter((t) => t.id !== tableId) };
          syncRestaurantRow(next);
          return next;
        }),
      }));
    },
    [updateState, syncRestaurantRow]
  );

  const placeOrder = useCallback(
    (
      restaurantId: string,
      tableId: string,
      items: OrderLineItem[],
      kitchenNotes?: string
    ): TableOrder | null => {
      if (items.length === 0) return null;
      const orderId = uid('ord');
      const createdAt = new Date().toISOString();
      let createdOrder: TableOrder | null = null;
      updateState((prev) => {
        const restaurant = prev.restaurants.find((r) => r.id === restaurantId);
        if (!restaurant) return prev;
        const table = restaurant.tables.find((t) => t.id === tableId);
        const subtotal = Number(
          items.reduce((acc, item) => acc + item.price * item.quantity, 0).toFixed(2)
        );
        const tax = Number((subtotal * restaurant.taxRate).toFixed(2));
        createdOrder = {
          id: orderId,
          restaurantId,
          tableId,
          tableLabel: table?.label ?? tableId,
          items,
          subtotal,
          tax,
          status: 'pending',
          paid: false,
          createdAt,
          kitchenNotes: kitchenNotes?.trim() || undefined,
        };
        return {
          ...prev,
          orders: [createdOrder, ...prev.orders],
        };
      });
      if (createdOrder) {
        void syncCloudAction('insert_order', createdOrder);
      }
      return createdOrder;
    },
    [updateState]
  );

  const advanceOrderStatus = useCallback(
    (orderId: string, status: OrderStatus) => {
      updateState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => (o.id === orderId ? { ...o, status } : o)),
      }));
      void syncCloudAction('update_order_status', { orderId, status });
    },
    [updateState]
  );

  const callWaiter = useCallback(
    (restaurantId: string, tableId: string, reason: string, note?: string): WaiterCall => {
      const callId = uid('call');
      const createdAt = new Date().toISOString();
      let created: WaiterCall = {
        id: callId,
        restaurantId,
        tableId,
        tableLabel: tableId,
        reason,
        note: note?.trim() || undefined,
        status: 'open',
        createdAt,
      };
      updateState((prev) => {
        const restaurant = prev.restaurants.find((r) => r.id === restaurantId);
        const table = restaurant?.tables.find((t) => t.id === tableId);
        created = { ...created, tableLabel: table?.label ?? tableId };
        return {
          ...prev,
          waiterCalls: [created, ...prev.waiterCalls],
        };
      });
      void syncCloudAction('insert_call', created);
      return created;
    },
    [updateState]
  );

  const updateWaiterCallStatus = useCallback(
    (callId: string, status: WaiterCallStatus) => {
      updateState((prev) => ({
        ...prev,
        waiterCalls: prev.waiterCalls.map((c) =>
          c.id === callId ? { ...c, status } : c
        ),
      }));
      void syncCloudAction('update_call_status', { callId, status });
    },
    [updateState]
  );

  const completeTablePayment = useCallback(
    (
      restaurantId: string,
      tableId: string,
      tip: number,
      method: PaymentMethod,
      extras?: {
        utr?: string;
        razorpayPaymentId?: string;
        razorpayOrderId?: string;
        verificationStatus?: PaymentVerificationStatus;
        last4?: string;
      }
    ): PaymentRecord | null => {
      const paymentId = uid('pay');
      const paidAt = new Date().toISOString();
      let receipt: PaymentRecord | null = null;
      updateState((prev) => {
        const unpaidOrders = prev.orders.filter(
          (o) => o.restaurantId === restaurantId && o.tableId === tableId && !o.paid
        );
        if (unpaidOrders.length === 0) return prev;
        const restaurant = prev.restaurants.find((r) => r.id === restaurantId);
        const table = restaurant?.tables.find((t) => t.id === tableId);
        const subtotal = Number(
          unpaidOrders.reduce((s, o) => s + o.subtotal, 0).toFixed(2)
        );
        const tax = Number(unpaidOrders.reduce((s, o) => s + o.tax, 0).toFixed(2));
        const cleanTip = Number(Math.max(0, tip).toFixed(2));
        const total = Number((subtotal + tax + cleanTip).toFixed(2));
        const orderIds = unpaidOrders.map((o) => o.id);
        const verificationStatus = extras?.verificationStatus ?? 'verified';

        receipt = {
          id: paymentId,
          restaurantId,
          tableId,
          tableLabel: table?.label ?? tableId,
          orderIds,
          subtotal,
          tax,
          tip: cleanTip,
          total,
          method,
          utr: extras?.utr,
          razorpayPaymentId: extras?.razorpayPaymentId,
          razorpayOrderId: extras?.razorpayOrderId,
          verificationStatus,
          last4: extras?.last4,
          paidAt,
        };

        return {
          ...prev,
          orders: prev.orders.map((o) =>
            orderIds.includes(o.id) ? { ...o, paid: true, paymentId } : o
          ),
          payments: [receipt, ...prev.payments],
        };
      });
      if (receipt) {
        void syncCloudAction('record_payment', receipt);
      }
      return receipt;
    },
    [updateState]
  );

  const verifyPaymentRecord = useCallback(
    (paymentId: string, status: 'verified' | 'rejected') => {
      let targetOrderIds: string[] = [];
      updateState((prev) => {
        const target = prev.payments.find((p) => p.id === paymentId);
        targetOrderIds = target?.orderIds ?? [];
        return {
          ...prev,
          payments: prev.payments.map((p) =>
            p.id === paymentId ? { ...p, verificationStatus: status } : p
          ),
          orders:
            status === 'rejected'
              ? prev.orders.map((o) =>
                  targetOrderIds.includes(o.id)
                    ? { ...o, paid: false, paymentId: undefined }
                    : o
                )
              : prev.orders,
        };
      });
      void syncCloudAction('update_payment_verification', {
        paymentId,
        verificationStatus: status,
        orderIds: targetOrderIds,
      });
    },
    [updateState]
  );

  const resetDemoData = useCallback(() => {
    const fresh: PersistedState = {
      restaurants: SEED_RESTAURANTS,
      orders: SEED_ORDERS,
      waiterCalls: SEED_WAITER_CALLS,
      payments: SEED_PAYMENTS,
    };
    setState(fresh);
    persistAndBroadcast(fresh);
    void syncCloudAction('seed_demo', fresh);
  }, [persistAndBroadcast]);

  return {
    ...state,
    session,
    cloudDatabaseConnected,
    registerRestaurant,
    loginOwner,
    loginOwnerQuick,
    logoutOwner,
    setSuperAdminToken,
    updateRestaurantSettings,
    updatePaymentConfig,
    setCustomDomain,
    updateDomainStatus,
    setRestaurantStatus,
    addMenuItem,
    updateMenuItem,
    deleteMenuItem,
    addTable,
    deleteTable,
    placeOrder,
    advanceOrderStatus,
    callWaiter,
    updateWaiterCallStatus,
    completeTablePayment,
    verifyPaymentRecord,
    resetDemoData,
  };
}
