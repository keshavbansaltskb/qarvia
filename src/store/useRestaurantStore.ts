import { useEffect, useState, useCallback, useRef } from 'react';
import type {
  BusinessType,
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
import { generateTemplateMenu, getBusinessTypeMeta } from '../data/menuTemplates';
import { buildDemoExperience, DEMO_RESTAURANT_ID } from '../data/demo';
import { getTableLimit } from '../data/plans';
import { createTableAccessToken, ensureTableAccessToken } from '../utils/security';

interface PersistedState {
  restaurants: Restaurant[];
  orders: TableOrder[];
  waiterCalls: WaiterCall[];
  payments: PaymentRecord[];
}

const STORAGE_KEY = 'qarvia_saas_v3';
const SESSION_KEY = 'qarvia_session_v3';
const CHANNEL_NAME = 'qarvia_saas_sync_v3';

/**
 * Module-level auth mirrors so background sync helpers can sign privileged
 * writes without threading tokens through every callback.
 */
let activeOwnerToken: string | null = null;
let activeAdminToken: string | null = null;

function authTokenForRequests(): string | null {
  return activeAdminToken || activeOwnerToken;
}

/** Sample accounts from the earlier demo build are purged on load. */
const LEGACY_DEMO_IDS = new Set([
  'bella-notte',
  'kuro-ramen',
  'saffron-courtyard',
  'solis-cafe',
]);

const EMPTY_STATE: PersistedState = {
  restaurants: [],
  orders: [],
  waiterCalls: [],
  payments: [],
};

function cleanState(input: PersistedState): PersistedState {
  const restaurants = (Array.isArray(input.restaurants) ? input.restaurants : []).filter(
    (r) => r && !LEGACY_DEMO_IDS.has(r.id) && !LEGACY_DEMO_IDS.has(r.slug)
  );
  const ids = new Set(restaurants.map((r) => r.id));
  return {
    restaurants,
    orders: (Array.isArray(input.orders) ? input.orders : []).filter((o) =>
      ids.has(o.restaurantId)
    ),
    waiterCalls: (Array.isArray(input.waiterCalls) ? input.waiterCalls : []).filter((c) =>
      ids.has(c.restaurantId)
    ),
    payments: (Array.isArray(input.payments) ? input.payments : []).filter((p) =>
      ids.has(p.restaurantId)
    ),
  };
}

function getInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      const cleaned = cleanState(parsed);
      if (cleaned.restaurants.length > 0) {
        return cleaned;
      }
    }
  } catch {
    // Start with an empty workspace
  }
  return EMPTY_STATE;
}

function getInitialSession(): SessionState {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SessionState;
      return {
        ownerRestaurantId: parsed.ownerRestaurantId ?? null,
        ownerToken: parsed.ownerToken ?? null,
        superAdminToken: parsed.superAdminToken ?? null,
      };
    }
  } catch {
    // ignore
  }
  return {
    ownerRestaurantId: null,
    ownerToken: null,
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

function mergeCategoryNames(existing: string[] | undefined, added: string[]): string[] {
  const next = [...(existing ?? [])];
  const seen = new Set(next.map((name) => name.toLowerCase()));
  for (const raw of added) {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    next.push(name);
  }
  return next;
}

async function syncCloudAction(
  action: string,
  payload: unknown
): Promise<Record<string, unknown> | null> {
  const p = payload as { restaurantId?: string; isDemo?: boolean } | undefined;
  if (p?.restaurantId === DEMO_RESTAURANT_ID || p?.isDemo) {
    return null;
  }
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = authTokenForRequests();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/state', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, payload }),
    });
    return (await res.json().catch(() => null)) as Record<string, unknown> | null;
  } catch {
    // Offline or local-only mode: localStorage already updated
    return null;
  }
}

export function useRestaurantStore() {
  const [state, setState] = useState<PersistedState>(() => getInitialState());
  const [session, setSession] = useState<SessionState>(() => getInitialSession());
  const [cloudDatabaseConnected, setCloudDatabaseConnected] = useState(false);
  const [cloudStatusKnown, setCloudStatusKnown] = useState(false);
  const legacyTokenAttempted = useRef(false);

  activeOwnerToken = session.ownerToken;
  activeAdminToken = session.superAdminToken;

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
        const headers: Record<string, string> = {};
        const token = authTokenForRequests();
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch('/api/state', { headers });
        if (!active) return;
        if (res.status === 401) {
          // The stored session expired or was revoked. Drop it and let the
          // legacy auto-login effect mint a fresh token from cached credentials.
          setCloudStatusKnown(true);
          setCloudDatabaseConnected(true);
          activeOwnerToken = null;
          activeAdminToken = null;
          updateSession((prev) => ({
            ...prev,
            ownerToken: null,
            superAdminToken: null,
          }));
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;
        setCloudStatusKnown(true);
        if (!data?.configured) return;
        setCloudDatabaseConnected(true);
        if (Array.isArray(data.restaurants)) {
          // Anonymous hydration must never overwrite an owner's private
          // workspace (tokens, payment secrets, credentials) with the
          // sanitized public view while their token is being refreshed.
          if (!token && session.ownerRestaurantId) return;
          const hydrated = cleanState({
            restaurants: data.restaurants,
            orders: data.orders ?? [],
            waiterCalls: data.waiterCalls ?? [],
            payments: data.payments ?? [],
          });
          // Never wipe a workspace that was just created locally while its
          // first cloud write is still in flight. Demo workspaces are local-only
          // and must survive cloud hydration.
          setState((prev) => {
            if (prev.restaurants.length === 0) {
              persistAndBroadcast(hydrated);
              return hydrated;
            }
            const hasLocalOnly = prev.restaurants.some(
              (r) => !r.isDemo && !hydrated.restaurants.some((h) => h.id === r.id)
            );
            if (hydrated.restaurants.length === 0 && hasLocalOnly) return prev;

            const hydratedIds = new Set(hydrated.restaurants.map((r) => r.id));
            // Keep demo workspaces (local-only by design) and any workspace
            // whose first cloud write is still in flight.
            const localOnlyRestaurants = prev.restaurants.filter(
              (r) => r.isDemo || r.id === DEMO_RESTAURANT_ID || !hydratedIds.has(r.id)
            );
            const localOnlyIds = new Set(localOnlyRestaurants.map((r) => r.id));
            const merged: PersistedState = {
              restaurants: [...hydrated.restaurants, ...localOnlyRestaurants],
              orders: [
                ...hydrated.orders,
                ...prev.orders.filter((o) => localOnlyIds.has(o.restaurantId)),
              ],
              waiterCalls: [
                ...hydrated.waiterCalls,
                ...prev.waiterCalls.filter((c) => localOnlyIds.has(c.restaurantId)),
              ],
              payments: [
                ...hydrated.payments,
                ...prev.payments.filter((p) => localOnlyIds.has(p.restaurantId)),
              ],
            };
            persistAndBroadcast(merged);
            return merged;
          });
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
  }, [
    persistAndBroadcast,
    session.ownerToken,
    session.superAdminToken,
    session.ownerRestaurantId,
    updateSession,
  ]);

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
    async (input: {
      ownerName: string;
      ownerEmail: string;
      ownerPassword: string;
      emailVerified: boolean;
      name: string;
      businessType: BusinessType;
      plan: PlanTier;
      tableCount?: number;
      tagline?: string;
      description?: string;
      accentColor?: string;
      currency?: string;
      taxRate?: number;
      emailVerificationToken?: string;
    }): Promise<
      { ok: true; restaurant: Restaurant } | { ok: false; error: string }
    > => {
      const emailLower = input.ownerEmail.trim().toLowerCase();
      if (state.restaurants.some((r) => r.ownerEmail.toLowerCase() === emailLower)) {
        return { ok: false, error: 'An account with this email already exists. Please log in.' };
      }

      const meta = getBusinessTypeMeta(input.businessType);
      const businessType = input.businessType ?? 'restaurant';
      const rawSlug = slugify(input.name);
      const uniqueSlug = state.restaurants.some((r) => r.slug === rawSlug)
        ? `${rawSlug}-${Math.random().toString(36).slice(2, 5)}`
        : rawSlug;

      const id = uniqueSlug;
      const nowIso = new Date().toISOString();
      const limit = getTableLimit(input.plan);
      const requestedTables = input.tableCount ?? (input.plan === 'starter' ? 5 : 8);
      const tableCount = Math.max(1, Math.min(limit ?? 30, requestedTables));
      const tables: TableConfig[] = Array.from({ length: tableCount }, (_, i) => ({
        id: `t${i + 1}`,
        label: `Table ${i + 1}`,
        seats: i % 2 === 0 ? 2 : 4,
        zone: i < 4 ? 'Main Dining' : 'Patio',
        accessToken: createTableAccessToken(),
      }));

      const newRestaurant: Restaurant = {
        id,
        slug: uniqueSlug,
        ownerName: input.ownerName.trim(),
        ownerEmail: emailLower,
        ownerPassword: input.ownerPassword,
        emailVerified: input.emailVerified,
        plan: input.plan,
        status: 'active',
        businessType,
        isDemo: false,
        createdAt: nowIso,
        customDomain: {
          domain: '',
          status: 'none',
          verificationToken: `qv-verify-${Math.random().toString(36).slice(2, 8)}`,
          sslActive: false,
          updatedAt: nowIso,
        },
        paymentConfig: {
          upiEnabled: false,
          upiId: '',
          merchantName: input.name.trim(),
          paytmMid: '',
          razorpayEnabled: false,
          razorpayKeyId: '',
          razorpayKeySecret: '',
          cashEnabled: true,
        },
        name: input.name.trim(),
        cuisineType: meta.cuisineType,
        tagline: input.tagline?.trim() || meta.tagline,
        description:
          input.description?.trim() ||
          `${input.name.trim()} is now live on Qarvia. Scan any table QR to browse the menu, order, call a waiter and pay — no app required.`,
        accentColor: input.accentColor || meta.accentColor,
        currency: input.currency || '₹',
        taxRate: Number.isFinite(input.taxRate) ? Number(input.taxRate) : 0.05,
        tables,
        menu: generateTemplateMenu(businessType),
      };
      newRestaurant.categories = Array.from(
        new Set(newRestaurant.menu.map((item) => item.category))
      );

      updateState((prev) => ({
        ...prev,
        restaurants: [...prev.restaurants, newRestaurant],
      }));
      updateSession((prev) => ({ ...prev, ownerRestaurantId: newRestaurant.id }));
      const response = await syncCloudAction('upsert_restaurant', {
        ...newRestaurant,
        emailVerificationToken: input.emailVerificationToken,
      });
      if (response && response.ok === false) {
        updateState((prev) => ({
          ...prev,
          restaurants: prev.restaurants.filter((r) => r.id !== newRestaurant.id),
        }));
        updateSession((prev) =>
          prev.ownerRestaurantId === newRestaurant.id
            ? { ...prev, ownerRestaurantId: null, ownerToken: null }
            : prev
        );
        return {
          ok: false,
          error:
            typeof response.error === 'string'
              ? response.error
              : 'Could not create your restaurant. Please try again.',
        };
      }
      const ownerToken =
        typeof response?.ownerToken === 'string' ? response.ownerToken : null;
      if (ownerToken) {
        activeOwnerToken = ownerToken;
        updateSession((prev) => ({ ...prev, ownerToken }));
      }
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
          ownerToken?: string;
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
          activeOwnerToken = data.ownerToken ?? null;
          updateSession((prev) => ({
            ...prev,
            ownerRestaurantId: match.id,
            ownerToken: data.ownerToken ?? null,
          }));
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
      updateSession((prev) => ({
        ...prev,
        ownerRestaurantId: match.id,
        ownerToken: null,
      }));
      return { ok: true, restaurant: match };
    },
    [state.restaurants, updateSession]
  );

  const loginOwnerQuick = useCallback(
    (restaurantId: string) => {
      activeOwnerToken = null;
      updateSession((prev) => ({
        ...prev,
        ownerRestaurantId: restaurantId,
        ownerToken: null,
      }));
    },
    [updateSession]
  );

  const logoutOwner = useCallback(() => {
    activeOwnerToken = null;
    updateSession((prev) => ({
      ...prev,
      ownerRestaurantId: null,
      ownerToken: null,
    }));
  }, [updateSession]);

  const setSuperAdminToken = useCallback(
    (token: string | null) => {
      updateSession((prev) => ({ ...prev, superAdminToken: token }));
    },
    [updateSession]
  );

  const syncRestaurantRow = useCallback((updated: Restaurant) => {
    if (updated.isDemo) return;
    void syncCloudAction('upsert_restaurant', updated);
  }, []);

  // Sessions created before owner API tokens existed only stored a restaurant
  // id. Try one password login with the locally cached credentials so the
  // dashboard can resume with scoped, authenticated reads.
  useEffect(() => {
    if (!cloudDatabaseConnected || session.ownerToken || session.superAdminToken) return;
    const restaurantId = session.ownerRestaurantId;
    if (!restaurantId || legacyTokenAttempted.current) return;
    const local = state.restaurants.find((r) => r.id === restaurantId);
    if (!local?.ownerEmail || !local.ownerPassword) return;
    legacyTokenAttempted.current = true;
    void loginOwner(local.ownerEmail, local.ownerPassword);
  }, [
    cloudDatabaseConnected,
    session.ownerToken,
    session.ownerRestaurantId,
    session.superAdminToken,
    state.restaurants,
    loginOwner,
  ]);

  // Backfill QR access tokens for tables created before table-level security
  // existed. Tokens are persisted to the cloud immediately for this owner.
  useEffect(() => {
    const restaurantId = session.ownerRestaurantId;
    if (!restaurantId) return;
    const current = state.restaurants.find((r) => r.id === restaurantId);
    if (!current || current.tables.length === 0) return;
    if (!current.tables.some((t) => !t.accessToken)) return;
    const next: Restaurant = {
      ...current,
      tables: current.tables.map(ensureTableAccessToken),
    };
    updateState((prev) => ({
      ...prev,
      restaurants: prev.restaurants.map((r) => (r.id === restaurantId ? next : r)),
    }));
    syncRestaurantRow(next);
  }, [
    session.ownerRestaurantId,
    session.ownerToken,
    state.restaurants,
    updateState,
    syncRestaurantRow,
  ]);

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
          const planLimit = patch.plan ? getTableLimit(patch.plan) : null;
          const nextTables =
            planLimit !== null && r.tables.length > planLimit
              ? r.tables.slice(0, planLimit)
              : r.tables;
          const next = { ...r, ...patch, slug: nextSlug, tables: nextTables };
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
          const next = {
            ...r,
            menu: [...r.menu, created],
            categories: mergeCategoryNames(r.categories, [created.category]),
          };
          syncRestaurantRow(next);
          return next;
        }),
      }));
      return created;
    },
    [updateState, syncRestaurantRow]
  );

  const importMenuItems = useCallback(
    (restaurantId: string, items: Omit<MenuItem, 'id'>[]) => {
      if (items.length === 0) return [];
      const stamp = Date.now().toString(36);
      const created: MenuItem[] = items.map((item, index) => ({
        ...item,
        id: `imp-${stamp}-${index}-${Math.random().toString(36).slice(2, 5)}`,
      }));
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const next = {
            ...r,
            menu: [...r.menu, ...created],
            categories: mergeCategoryNames(
              r.categories,
              created.map((item) => item.category)
            ),
          };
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

  const addCategory = useCallback(
    (restaurantId: string, rawName: string) => {
      const name = rawName.trim().replace(/\s+/g, ' ');
      if (!name) return;
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const existing = r.categories ?? [];
          if (existing.some((c) => c.toLowerCase() === name.toLowerCase())) return r;
          const next = { ...r, categories: [...existing, name] };
          syncRestaurantRow(next);
          return next;
        }),
      }));
    },
    [updateState, syncRestaurantRow]
  );

  const renameCategory = useCallback(
    (restaurantId: string, oldName: string, rawNewName: string) => {
      const newName = rawNewName.trim().replace(/\s+/g, ' ');
      if (!newName || newName.toLowerCase() === oldName.toLowerCase()) return;
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const categories = mergeCategoryNames(
            (r.categories ?? []).map((c) => (c === oldName ? newName : c)),
            [newName]
          );
          const next = {
            ...r,
            categories: Array.from(
              new Map(categories.map((c) => [c.toLowerCase(), c])).values()
            ),
            menu: r.menu.map((m) =>
              m.category === oldName ? { ...m, category: newName } : m
            ),
          };
          syncRestaurantRow(next);
          return next;
        }),
      }));
    },
    [updateState, syncRestaurantRow]
  );

  const deleteCategory = useCallback(
    (restaurantId: string, name: string) => {
      updateState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => {
          if (r.id !== restaurantId) return r;
          const next = {
            ...r,
            categories: (r.categories ?? []).filter(
              (c) => c.toLowerCase() !== name.toLowerCase()
            ),
          };
          syncRestaurantRow(next);
          return next;
        }),
      }));
    },
    [updateState, syncRestaurantRow]
  );

  const addTable = useCallback(
    (restaurantId: string, table: Omit<TableConfig, 'id'>): TableConfig | null => {
      const current = state.restaurants.find((r) => r.id === restaurantId);
      const limit = current ? getTableLimit(current.plan) : null;
      if (current && limit !== null && current.tables.length >= limit) {
        return null;
      }
      const id = `t-${Math.random().toString(36).slice(2, 6)}`;
      const created: TableConfig = {
        ...table,
        id,
        accessToken: createTableAccessToken(),
      };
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
    [state.restaurants, updateState, syncRestaurantRow]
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
      kitchenNotes?: string,
      tableToken?: string
    ): TableOrder | null => {
      if (items.length === 0) return null;
      const orderId = uid('ord');
      const createdAt = new Date().toISOString();
      const createdOrderRef: { current: TableOrder | null } = { current: null };
      updateState((prev) => {
        const restaurant = prev.restaurants.find((r) => r.id === restaurantId);
        if (!restaurant) return prev;
        const table = restaurant.tables.find((t) => t.id === tableId);
        const subtotal = Number(
          items.reduce((acc, item) => acc + item.price * item.quantity, 0).toFixed(2)
        );
        const tax = Number((subtotal * restaurant.taxRate).toFixed(2));
        const createdOrder: TableOrder = {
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
        createdOrderRef.current = createdOrder;
        return {
          ...prev,
          orders: [createdOrder, ...prev.orders],
        };
      });
      const createdOrder = createdOrderRef.current;
      if (createdOrder) {
        void syncCloudAction('insert_order', { ...createdOrder, tableToken });
      }
      return createdOrder;
    },
    [updateState]
  );

  const cancelOrder = useCallback(
    (orderId: string, tableToken?: string) => {
      const order = state.orders.find((o) => o.id === orderId);
      if (!order || order.paid) return;
      updateState((prev) => ({
        ...prev,
        orders: prev.orders.filter((o) => o.id !== orderId),
      }));
      if (order.restaurantId !== DEMO_RESTAURANT_ID) {
        void syncCloudAction('delete_order', {
          orderId,
          restaurantId: order.restaurantId,
          tableId: order.tableId,
          tableToken,
        });
      }
    },
    [state.orders, updateState]
  );

  const advanceOrderStatus = useCallback(
    (orderId: string, status: OrderStatus) => {
      const isDemoOrder =
        state.orders.find((o) => o.id === orderId)?.restaurantId === DEMO_RESTAURANT_ID;
      updateState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => (o.id === orderId ? { ...o, status } : o)),
      }));
      if (!isDemoOrder) {
        void syncCloudAction('update_order_status', { orderId, status });
      }
    },
    [state.orders, updateState]
  );

  const callWaiter = useCallback(
    (
      restaurantId: string,
      tableId: string,
      reason: string,
      note?: string,
      tableToken?: string
    ): WaiterCall => {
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
      if (restaurantId !== DEMO_RESTAURANT_ID) {
        void syncCloudAction('insert_call', { ...created, tableToken });
      }
      return created;
    },
    [updateState]
  );

  const updateWaiterCallStatus = useCallback(
    (callId: string, status: WaiterCallStatus) => {
      const isDemoCall =
        state.waiterCalls.find((c) => c.id === callId)?.restaurantId === DEMO_RESTAURANT_ID;
      updateState((prev) => ({
        ...prev,
        waiterCalls: prev.waiterCalls.map((c) =>
          c.id === callId ? { ...c, status } : c
        ),
      }));
      if (!isDemoCall) {
        void syncCloudAction('update_call_status', { callId, status });
      }
    },
    [state.waiterCalls, updateState]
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
      },
      tableToken?: string
    ): PaymentRecord | null => {
      const paymentId = uid('pay');
      const paidAt = new Date().toISOString();
      const receiptRef: { current: PaymentRecord | null } = { current: null };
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

        const receipt: PaymentRecord = {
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
        receiptRef.current = receipt;

        return {
          ...prev,
          orders: prev.orders.map((o) =>
            orderIds.includes(o.id) ? { ...o, paid: true, paymentId } : o
          ),
          payments: [receipt, ...prev.payments],
        };
      });
      const receipt = receiptRef.current;
      if (receipt) {
        void syncCloudAction('record_payment', { ...receipt, tableToken });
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
      if (
        state.payments.find((p) => p.id === paymentId)?.restaurantId !== DEMO_RESTAURANT_ID
      ) {
        void syncCloudAction('update_payment_verification', {
          paymentId,
          verificationStatus: status,
          orderIds: targetOrderIds,
        });
      }
    },
    [state.payments, updateState]
  );

  const startDemo = useCallback((): Restaurant => {
    const demo = buildDemoExperience();
    setState((prev) => {
      const next: PersistedState = {
        restaurants: [
          ...prev.restaurants.filter((r) => !r.isDemo && r.id !== DEMO_RESTAURANT_ID),
          demo.restaurant,
        ],
        orders: [
          ...demo.orders,
          ...prev.orders.filter(
            (o) => o.restaurantId !== DEMO_RESTAURANT_ID && !prev.restaurants.some((r) => r.isDemo && r.id === o.restaurantId)
          ),
        ],
        waiterCalls: [
          ...demo.waiterCalls,
          ...prev.waiterCalls.filter(
            (c) => c.restaurantId !== DEMO_RESTAURANT_ID && !prev.restaurants.some((r) => r.isDemo && r.id === c.restaurantId)
          ),
        ],
        payments: [
          ...demo.payments,
          ...prev.payments.filter(
            (p) => p.restaurantId !== DEMO_RESTAURANT_ID && !prev.restaurants.some((r) => r.isDemo && r.id === p.restaurantId)
          ),
        ],
      };
      persistAndBroadcast(next);
      return next;
    });
    return demo.restaurant;
  }, [persistAndBroadcast]);

  const removeDemo = useCallback(() => {
    setState((prev) => {
      const next: PersistedState = {
        restaurants: prev.restaurants.filter((r) => !r.isDemo && r.id !== DEMO_RESTAURANT_ID),
        orders: prev.orders.filter((o) => o.restaurantId !== DEMO_RESTAURANT_ID),
        waiterCalls: prev.waiterCalls.filter((c) => c.restaurantId !== DEMO_RESTAURANT_ID),
        payments: prev.payments.filter((p) => p.restaurantId !== DEMO_RESTAURANT_ID),
      };
      persistAndBroadcast(next);
      return next;
    });
  }, [persistAndBroadcast]);

  return {
    ...state,
    session,
    cloudDatabaseConnected,
    cloudStatusKnown,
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
    importMenuItems,
    updateMenuItem,
    deleteMenuItem,
    addCategory,
    renameCategory,
    deleteCategory,
    addTable,
    deleteTable,
    placeOrder,
    cancelOrder,
    advanceOrderStatus,
    callWaiter,
    updateWaiterCallStatus,
    completeTablePayment,
    verifyPaymentRecord,
    startDemo,
    removeDemo,
  };
}
