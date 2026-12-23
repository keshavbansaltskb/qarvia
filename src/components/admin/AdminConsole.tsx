import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ExternalLink, LogOut, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import type { AdminSection, DomainStatus, OrderStatus, PlanTier, RestaurantStatus } from '../../types';
import { PLAN_NAMES } from '../../data/plans';
import { ADMIN_SECTIONS } from '../../utils/admin';
import { api, ApiFailure, errorText } from '../../utils/api';
import { formatMoney, formatRelativeTime } from '../../utils/qr';
import { toast } from '../../utils/toast';
import { BrandLogo } from '../BrandLogo';
import { ConfirmDialog } from '../ConfirmDialog';
import { GoogleMark } from '../GoogleMark';
import { Skeleton } from '../Skeleton';
import { MessageDialog } from './MessageDialog';

const TOKEN_KEY = 'qarvia_admin_v1';

const LABELS: Record<AdminSection, string> = {
  overview: 'Overview',
  restaurants: 'Restaurants',
  users: 'Users',
  orders: 'Orders',
  requests: 'Upgrade requests',
  activity: 'Admin log',
};

interface AdminRestaurant {
  id: string;
  slug: string;
  name: string;
  ownerName: string;
  ownerEmail: string;
  plan: PlanTier;
  status: RestaurantStatus;
  createdAt: string;
  signIn: string;
  lastLoginAt?: string;
  domain?: string;
  domainStatus?: DomainStatus;
  usage: { tables: number; menuItems: number; staff: number; orders: number; orders30d: number; sales30d: number; lastOrderAt?: string };
  limits: { tables: number; menuItems: number; staff: number };
}
interface AdminUser {
  id: string;
  name: string;
  contact: string;
  role: string;
  restaurant: string;
  signIn: string;
  createdAt: string;
  lastSeenAt?: string;
}
interface AdminOrder {
  id: string;
  restaurantName: string;
  tableLabel: string;
  items: { name: string; quantity: number }[];
  subtotal: number;
  tax: number;
  status: OrderStatus;
  paid: boolean;
  createdAt: string;
  currency?: string;
}
interface UpgradeRequest {
  id: string;
  restaurantId?: string;
  restaurantName: string;
  name: string;
  email: string;
  phone: string;
  plan: PlanTier;
  message: string;
  status: 'new' | 'contacted' | 'closed';
  createdAt: string;
}
interface Activity {
  id: string;
  adminEmail: string;
  action: string;
  targetId?: string;
  details: unknown;
  outcome: string;
  createdAt: string;
}
interface AdminData {
  migrated?: boolean;
  adminEmail?: string;
  totals?: Record<
    'restaurants' | 'newRestaurants' | 'orders' | 'orders30d' | 'calls30d' | 'paidPlans' | 'suspended' | 'newRequests',
    number
  >;
  restaurants?: AdminRestaurant[];
  users?: AdminUser[];
  orders?: AdminOrder[];
  requests?: UpgradeRequest[];
  activity?: Activity[];
}

/** A change waiting for a yes in the dialog. */
interface Pending {
  title: string;
  description: string;
  confirmLabel: string;
  danger: boolean;
  body: Record<string, unknown>;
  done: string;
  /** Shows the change at once. It is taken back when the server says no. */
  change: (data: AdminData) => AdminData;
}

const changeRestaurant = (id: string, patch: Partial<AdminRestaurant>) => (data: AdminData) => ({
  ...data,
  restaurants: data.restaurants?.map((r) => (r.id === id ? { ...r, ...patch } : r)),
});

function readToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function AdminConsole({
  section,
  onSection,
}: {
  section: AdminSection;
  onSection: (section: AdminSection) => void;
}) {
  const [token, setToken] = useState(readToken);

  // Closing the tab ends an admin session.
  const change = useCallback((next: string | null) => {
    try {
      if (next) sessionStorage.setItem(TOKEN_KEY, next);
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      // Kept in memory only.
    }
    setToken(next);
  }, []);

  return token ? (
    <Console token={token} section={section} onSection={onSection} onSignOut={() => change(null)} />
  ) : (
    <AdminLogin onSignIn={change} />
  );
}

function Console({
  token,
  section,
  onSection,
  onSignOut,
}: {
  token: string;
  section: AdminSection;
  onSection: (section: AdminSection) => void;
  onSignOut: () => void;
}) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  /** Every section seen so far, so going back to one shows it at once while it refreshes. */
  const [loaded, setLoaded] = useState<Record<string, AdminData>>({});
  const [error, setError] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  /** Ids being saved: their buttons wait, the rest of the page does not. */
  const [saving, setSaving] = useState<string[]>([]);
  const [writing, setWriting] = useState<{ id: string; name: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const latest = useRef(0);
  const key = `${section}:${search}`;

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    latest.current += 1;
    const request = latest.current;
    setError('');
    try {
      const data = await api<AdminData>(`/api/admin?${new URLSearchParams({ view: section, q: search })}`, { token });
      if (request === latest.current) setLoaded((prev) => ({ ...prev, [`${section}:${search}`]: data }));
    } catch (err) {
      if (request !== latest.current) return;
      if (err instanceof ApiFailure && (err.status === 401 || err.status === 403)) {
        toast.info('Please sign in to the admin again.');
        onSignOut();
      } else setError(errorText(err));
    }
  }, [section, search, token, onSignOut]);

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
    void load();
  }, [load]);

  const save = async ({ body, done, change }: Pick<Pending, 'body' | 'done' | 'change'>) => {
    const id = String(body.requestId ?? body.restaurantId);
    if (saving.includes(id)) return;
    setSaving((prev) => [...prev, id]);
    // A list that was asked for before this change must not overwrite it.
    latest.current += 1;
    const before = loaded[key];
    if (before) setLoaded((prev) => ({ ...prev, [key]: change(prev[key] ?? before) }));
    try {
      await api('/api/admin', { token, body });
      toast.success(done);
    } catch (err) {
      if (before) setLoaded((prev) => ({ ...prev, [key]: before }));
      toast.error(errorText(err));
    } finally {
      setSaving((prev) => prev.filter((other) => other !== id));
      void loadRef.current();
    }
  };

  const data = loaded[key] ?? null;

  return (
    <div className="min-h-screen">
      <header className="bg-ink text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex h-16 items-center gap-3">
            <BrandLogo className="h-9 w-9" />
            <span className="flex-1 text-lg font-bold">Qarvia admin</span>
            <button type="button" onClick={() => setLeaving(true)} className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold hover:bg-white/10">
              <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
            </button>
          </div>
          <nav aria-label="Admin" className="m-scroll -mx-1">
            {ADMIN_SECTIONS.map((id) => (
              <button
                key={id}
                type="button"
                aria-current={section === id ? 'page' : undefined}
                onClick={() => {
                  setQuery('');
                  setSearch('');
                  onSection(id);
                }}
                className={`min-h-12 shrink-0 border-b-4 px-3 font-semibold ${
                  section === id ? 'border-ember text-white' : 'border-transparent text-white/75 hover:text-white'
                }`}
              >
                {LABELS[id]}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="flex-1 text-4xl font-extrabold tracking-tight">{LABELS[section]}</h1>
          {section !== 'overview' && (
            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mist" aria-hidden="true" />
              <input
                type="search"
                aria-label={`Search ${LABELS[section].toLowerCase()}`}
                placeholder="Search"
                className="m-field"
                style={{ paddingLeft: 40 }}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          )}
          <button type="button" className="m-ghost" onClick={() => void load()} aria-label="Refresh">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {data?.migrated === false && (
          <p role="alert" className="m-note font-semibold">
            The database update has not been run yet. Run supabase/schema.sql in the Supabase SQL editor to switch on
            staff, upgrade requests and the admin log.
          </p>
        )}
        {error && (
          <p role="alert" className="m-note font-semibold">
            {error}
          </p>
        )}
        {!data && !error && (
          <div className="space-y-3" role="status" aria-label="Loading">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-20" />
            ))}
          </div>
        )}

        {data?.totals && <Overview totals={data.totals} onSection={onSection} />}
        {data?.restaurants && (
          <List items={data.restaurants} empty="No restaurants found.">
            {(r) => <RestaurantRow key={r.id} r={r} busy={saving.includes(r.id)} onAsk={setPending} onWrite={() => setWriting(r)} />}
          </List>
        )}
        {data?.users && (
          <List items={data.users} empty="No users found.">
            {(user) => (
              <li key={user.id} className="grid gap-1 px-5 py-4 sm:grid-cols-[1.4fr_1fr_1fr] sm:items-center sm:gap-4">
                <div className="min-w-0">
                  <div className="font-bold">{user.name}</div>
                  <div className="truncate text-sm text-slate">{user.contact}</div>
                </div>
                <div>
                  <span className="capitalize">{user.role}</span>
                  <div className="text-sm text-slate">{user.restaurant}</div>
                </div>
                <div className="text-sm text-slate">
                  <div>Signs in with {user.signIn}</div>
                  <div>{user.lastSeenAt ? `Seen ${formatRelativeTime(user.lastSeenAt).toLowerCase()}` : `Joined ${date(user.createdAt)}`}</div>
                </div>
              </li>
            )}
          </List>
        )}
        {data?.orders && (
          <List items={data.orders} empty="No orders found.">
            {(order) => (
              <li key={order.id} className="flex items-center gap-4 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="font-bold">
                    {order.restaurantName}, {order.tableLabel}
                  </div>
                  <div className="truncate text-sm text-slate">
                    {order.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold tabular-nums">{formatMoney(order.subtotal + order.tax, order.currency)}</div>
                  <div className="text-sm text-slate">
                    <span className="capitalize">{order.status}</span>, {order.paid ? 'paid' : 'not paid'}
                  </div>
                  <div className="text-sm text-slate">{formatRelativeTime(order.createdAt)}</div>
                </div>
              </li>
            )}
          </List>
        )}
        {data?.requests && (
          <List items={data.requests} empty="No upgrade requests yet.">
            {(request) => (
              <li key={request.id} className="flex flex-col gap-4 px-5 py-5 md:flex-row md:items-start">
                <div className="min-w-0 flex-1">
                  <div className="text-lg font-bold">
                    {request.name}
                    {request.restaurantName && `, ${request.restaurantName}`}
                  </div>
                  <div className="text-slate">
                    Wants {PLAN_NAMES[request.plan] ?? request.plan}, {formatRelativeTime(request.createdAt).toLowerCase()}
                  </div>
                  {request.message && <p className="mt-2 whitespace-pre-wrap break-words">{request.message}</p>}
                  <div className="mt-2 flex flex-wrap gap-x-5">
                    <a className="flex min-h-10 items-center font-semibold text-rust underline underline-offset-4" href={`mailto:${request.email}`}>
                      {request.email}
                    </a>
                    {request.phone && (
                      <a className="flex min-h-10 items-center font-semibold text-rust underline underline-offset-4" href={`tel:${request.phone.replace(/[^\d+]/g, '')}`}>
                        {request.phone}
                      </a>
                    )}
                    {request.restaurantId && (
                      <button
                        type="button"
                        className="min-h-10 font-semibold text-rust underline underline-offset-4"
                        onClick={() => setWriting({ id: request.restaurantId!, name: request.restaurantName || request.name })}
                      >
                        Reply in Qarvia
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex gap-2" role="group" aria-label={`Status for ${request.name}`}>
                  {(['new', 'contacted', 'closed'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      className="m-chip capitalize"
                      aria-pressed={request.status === status}
                      disabled={saving.includes(request.id) || request.status === status}
                      onClick={() =>
                        void save({
                          body: { action: 'update_request_status', requestId: request.id, status },
                          done: `Marked as ${status}.`,
                          change: (all) => ({
                            ...all,
                            requests: all.requests?.map((r) => (r.id === request.id ? { ...r, status } : r)),
                          }),
                        })
                      }
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </li>
            )}
          </List>
        )}
        {data?.activity && (
          <List items={data.activity} empty="No admin actions yet.">
            {(entry) => (
              <li key={entry.id} className="grid gap-1 px-5 py-4 sm:grid-cols-[1.6fr_1fr_auto] sm:gap-4">
                <div className="min-w-0">
                  <div className="font-bold capitalize">{entry.action.replace(/_/g, ' ')}</div>
                  <div className="break-words font-mono text-sm text-slate">{describe(entry.details)}</div>
                </div>
                <div className="break-all text-sm text-slate">{entry.adminEmail}</div>
                <div className="text-sm text-slate sm:text-right">
                  <div className={entry.outcome === 'done' ? '' : 'font-bold text-red-800'}>
                    {entry.outcome}
                  </div>
                  {new Date(entry.createdAt).toLocaleString()}
                </div>
              </li>
            )}
          </List>
        )}
      </main>

      {writing && (
        <MessageDialog
          to={writing.name}
          onClose={() => setWriting(null)}
          onSend={async (message) => {
            try {
              await api('/api/admin', { token, body: { action: 'send_message', restaurantId: writing.id, message } });
              toast.success(`Sent to ${writing.name}.`);
              return true;
            } catch (err) {
              toast.error(errorText(err));
              return false;
            }
          }}
        />
      )}
      <ConfirmDialog
        open={leaving}
        title="Sign out of the admin?"
        description="You will need to sign in again to open it."
        confirmLabel="Sign out"
        onCancel={() => setLeaving(false)}
        onConfirm={onSignOut}
      />
      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.title ?? ''}
        description={pending?.description ?? ''}
        confirmLabel={pending?.confirmLabel}
        tone={pending?.danger ? 'danger' : 'default'}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          const ask = pending;
          setPending(null);
          if (ask) void save(ask);
        }}
      />
    </div>
  );
}

const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

function describe(details: unknown): string {
  if (!details || typeof details !== 'object') return String(details ?? '');
  return Object.entries(details)
    .map(([name, value]) => `${name}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
    .join(', ');
}

function List<T>({ items, empty, children }: { items: T[]; empty: string; children: (item: T) => ReactNode }) {
  if (items.length === 0) {
    return <p className="rounded-2xl border border-dashed border-line px-5 py-14 text-center text-slate">{empty}</p>;
  }
  return <ul className="divide-y divide-line rounded-2xl border border-line bg-white">{items.map(children)}</ul>;
}

function Overview({
  totals,
  onSection,
}: {
  totals: NonNullable<AdminData['totals']>;
  onSection: (section: AdminSection) => void;
}) {
  const cells: { label: string; value: number; section: AdminSection }[] = [
    { label: 'New upgrade requests', value: totals.newRequests, section: 'requests' },
    { label: 'Restaurants', value: totals.restaurants, section: 'restaurants' },
    { label: 'Joined in 30 days', value: totals.newRestaurants, section: 'restaurants' },
    { label: 'On a paid plan', value: totals.paidPlans, section: 'restaurants' },
    { label: 'Suspended', value: totals.suspended, section: 'restaurants' },
    { label: 'Orders in all', value: totals.orders, section: 'orders' },
    { label: 'Orders in 30 days', value: totals.orders30d, section: 'orders' },
    { label: 'Waiter calls in 30 days', value: totals.calls30d, section: 'orders' },
  ];
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-line bg-line lg:grid-cols-4">
      {cells.map((cell, i) => (
        <button
          key={cell.label}
          type="button"
          onClick={() => onSection(cell.section)}
          className={`flex flex-col justify-between gap-5 p-5 text-left ${
            i === 0 && cell.value > 0 ? 'bg-ember' : 'bg-white hover:bg-glow'
          }`}
        >
          <span>{cell.label}</span>
          <span className="text-4xl font-extrabold tabular-nums">{cell.value}</span>
        </button>
      ))}
    </div>
  );
}

function RestaurantRow({
  r,
  busy,
  onAsk,
  onWrite,
}: {
  r: AdminRestaurant;
  busy: boolean;
  onAsk: (pending: Pending) => void;
  onWrite: () => void;
}) {
  const suspended = r.status === 'suspended';
  const askPlan = (plan: PlanTier) => {
    const down = plan === 'starter';
    onAsk({
      title: down ? `Remove Pro from ${r.name}?` : `Give ${PLAN_NAMES[plan]} to ${r.name}?`,
      description: down
        ? 'Nothing is deleted. They keep what they have, but cannot add more than the free limits.'
        : 'It starts at once. No payment is taken.',
      confirmLabel: down ? 'Move to Starter' : `Give ${PLAN_NAMES[plan]}`,
      danger: down,
      body: { action: 'set_plan', restaurantId: r.id, plan },
      done: `${r.name} is on ${PLAN_NAMES[plan]}.`,
      change: changeRestaurant(r.id, { plan }),
    });
  };
  const askDomain = (status: DomainStatus) =>
    onAsk({
      title: status === 'verified' ? `Switch on ${r.domain}?` : `Reject ${r.domain}?`,
      description:
        status === 'verified'
          ? 'Only do this after checking the DNS records and adding the domain in Vercel.'
          : 'The owner will see that we could not confirm it.',
      confirmLabel: status === 'verified' ? 'Switch on' : 'Reject',
      danger: status !== 'verified',
      body: { action: 'set_domain_status', restaurantId: r.id, status },
      done: 'Domain updated.',
      change: changeRestaurant(r.id, { domainStatus: status }),
    });

  return (
    <li className="space-y-4 px-5 py-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-x-3 text-xl font-bold">
            {r.name}
            {suspended && <span className="rounded-md bg-red-800 px-2 py-0.5 text-xs font-bold text-white">Suspended</span>}
          </h2>
          <p className="break-all text-slate">
            {r.ownerName}, {r.ownerEmail}
          </p>
          <p className="text-sm text-slate">
            Joined {date(r.createdAt)}, signs in with {r.signIn}
            {r.lastLoginAt ? `, last on ${date(r.lastLoginAt)}` : ''}
          </p>
        </div>
        <a className="m-ghost" href={`/r/${encodeURIComponent(r.slug)}`} target="_blank" rel="noreferrer">
          <ExternalLink className="h-4 w-4" aria-hidden="true" /> Menu
        </a>
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-2 tabular-nums">
        {[
          ['Tables', `${r.usage.tables} of ${r.limits.tables}`],
          ['Dishes', `${r.usage.menuItems} of ${r.limits.menuItems}`],
          ['Staff', `${r.usage.staff} of ${r.limits.staff}`],
          ['Orders, 30 days', String(r.usage.orders30d)],
          ['Sales, 30 days', formatMoney(r.usage.sales30d)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-slate">{label}</dt>
            <dd className="font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      {r.domain && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-paper px-4 py-2">
          <span className="flex-1 break-all">
            {r.domain}, <strong>{r.domainStatus?.replace('_', ' ')}</strong>
          </span>
          {r.domainStatus !== 'verified' && (
            <button type="button" className="m-chip" disabled={busy} onClick={() => askDomain('verified')}>
              Switch on
            </button>
          )}
          {r.domainStatus !== 'rejected' && (
            <button type="button" className="m-chip" disabled={busy} onClick={() => askDomain('rejected')}>
              Reject
            </button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-2" role="group" aria-label={`Plan for ${r.name}`}>
          {(['starter', 'pro', 'enterprise'] as const).map((plan) => (
            <button
              key={plan}
              type="button"
              className="m-chip"
              aria-pressed={r.plan === plan}
              disabled={busy || r.plan === plan}
              onClick={() => askPlan(plan)}
            >
              {PLAN_NAMES[plan]}
            </button>
          ))}
        </div>
        <button type="button" className="m-chip ml-auto" onClick={onWrite}>
          Send message
        </button>
        <button
          type="button"
          disabled={busy}
          className="min-h-11 px-2 font-bold text-red-800 underline underline-offset-4"
          onClick={() =>
            onAsk({
              title: suspended ? `Open ${r.name} again?` : `Suspend ${r.name}?`,
              description: suspended
                ? 'Guests can order again and the owner can make changes.'
                : 'Guests cannot open the menu or order, and the owner cannot make changes. Nothing is deleted.',
              confirmLabel: suspended ? 'Open again' : 'Suspend',
              danger: !suspended,
              body: { action: 'set_status', restaurantId: r.id, status: suspended ? 'active' : 'suspended' },
              done: suspended ? `${r.name} is open again.` : `${r.name} is suspended.`,
              change: changeRestaurant(r.id, { status: suspended ? 'active' : 'suspended' }),
            })
          }
        >
          {suspended ? 'Open again' : 'Suspend'}
        </button>
      </div>
    </li>
  );
}

function AdminLogin({ onSignIn }: { onSignIn: (token: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [google, setGoogle] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const handled = useRef(false);

  const signIn = useCallback(
    async (path: string, body: Record<string, unknown>) => {
      setBusy(true);
      setError('');
      try {
        const data = await api<{ adminToken?: string }>(path, { body });
        if (!data.adminToken) throw new ApiFailure('This account does not have admin access.');
        onSignIn(data.adminToken);
      } catch (err) {
        setError(errorText(err));
        setBusy(false);
      }
    },
    [onSignIn]
  );

  useEffect(() => {
    api<{ googleEnabled: boolean }>('/api/platform')
      .then((data) => setGoogle(data.googleEnabled))
      .catch(() => setGoogle(false));
    const result = new URLSearchParams(window.location.search).get('google');
    if (!result || handled.current) return;
    handled.current = true;
    window.history.replaceState({}, '', window.location.pathname);
    if (result === 'done') void signIn('/api/auth/google', {});
    else setError(result === 'cancelled' ? 'Google sign-in was cancelled.' : 'Google sign-in did not work. Try again.');
  }, [signIn]);

  return (
    <div className="grid min-h-screen place-items-center bg-ink px-4 py-10">
      <div className="w-full max-w-md space-y-6 rounded-3xl bg-paper p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <BrandLogo className="h-12 w-12" />
          <h1 className="text-3xl font-extrabold tracking-tight">Qarvia admin</h1>
        </div>
        {error && (
          <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3.5 font-semibold text-red-900">
            {error}
          </p>
        )}
        {google && (
          <button
            type="button"
            className="m-ghost w-full"
            disabled={busy}
            onClick={() => window.location.assign('/api/auth/google?start=admin')}
          >
            <GoogleMark /> Continue with Google
          </button>
        )}
        <form
          className="space-y-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (!busy) void signIn('/api/admin', { action: 'login', email, password });
          }}
        >
          <div>
            <label className="m-label" htmlFor="admin-email">Email</label>
            <input id="admin-email" className="m-field" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className="m-label" htmlFor="admin-password">Password</label>
            <input id="admin-password" className="m-field" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button type="submit" className="m-btn w-full" disabled={busy}>
            <ShieldCheck className="h-4 w-4" aria-hidden="true" /> {busy ? 'Checking…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
