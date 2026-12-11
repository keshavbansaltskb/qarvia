import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  BellRing,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Copy,
  CreditCard,
  Database,
  ExternalLink,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  PauseCircle,
  PlayCircle,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Store,
  TrendingUp,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type {
  AdminSection,
  DomainStatus,
  PaymentRecord,
  Restaurant,
  RestaurantStatus,
  TableOrder,
  WaiterCall,
  WaiterCallStatus,
} from '../../types';
import { PLAN_PRICING } from '../../data/seed';
import { formatMoney, formatRelativeTime } from '../../utils/qr';
import { ADMIN_HOSTNAME } from '../../utils/admin';
import { BrandLogo } from '../BrandLogo';

interface AdminDashboardProps {
  adminEmail: string;
  activeSection: AdminSection;
  onSectionChange: (section: AdminSection) => void;
  onSignOut: () => void;
  cloudDatabaseConnected: boolean;
  restaurants: Restaurant[];
  orders: TableOrder[];
  waiterCalls: WaiterCall[];
  payments: PaymentRecord[];
  onUpdateDomainStatus: (restaurantId: string, status: DomainStatus) => void;
  onSetRestaurantStatus: (restaurantId: string, status: RestaurantStatus) => void;
  onInspectRestaurant: (restaurant: Restaurant) => void;
  onOpenStorefront: (slug: string) => void;
  onPreviewCustomDomain: (domain: string) => void;
  onResetDemo: () => void;
  onVerifyPaymentRecord: (paymentId: string, status: 'verified' | 'rejected') => void;
  onUpdateWaiterCallStatus: (callId: string, status: WaiterCallStatus) => void;
}

interface NavItem {
  section: AdminSection;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

interface PlatformStats {
  activeRestaurants: number;
  suspendedRestaurants: number;
  grossSales: number;
  verifiedSales: number;
  pendingSales: number;
  tips: number;
  totalOrders: number;
  openOrders: number;
  mrr: number;
  pendingDomains: number;
  verifiedDomains: number;
  openCalls: number;
  pendingPayments: number;
  unpaidTotal: number;
}

interface RestaurantStat {
  restaurant: Restaurant;
  collectedSales: number;
  ordersCount: number;
  unpaidTabs: number;
  openCalls: number;
}

interface RevenueDay {
  key: string;
  label: string;
  total: number;
}

const SECTION_META: Record<AdminSection, { title: string; subtitle: string }> = {
  overview: {
    title: 'Overview',
    subtitle: 'Platform performance, revenue and live operations',
  },
  restaurants: {
    title: 'Restaurants',
    subtitle: 'Manage every restaurant, subscription and storefront',
  },
  orders: {
    title: 'Orders',
    subtitle: 'Every table order across all restaurants',
  },
  payments: {
    title: 'Payments',
    subtitle: 'Settlement ledger, verification and reconciliation',
  },
  domains: {
    title: 'Domains',
    subtitle: 'Custom domain registry, DNS and SSL verification',
  },
  calls: {
    title: 'Waiter Calls',
    subtitle: 'Live service requests from restaurant tables',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Admin access, integrations and platform controls',
  },
};

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function buildRevenueSeries(payments: PaymentRecord[]): RevenueDay[] {
  const days: RevenueDay[] = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    return {
      key: dateKey(date),
      label: date.toLocaleDateString('en-IN', { weekday: 'short' }),
      total: 0,
    };
  });

  for (const payment of payments) {
    if (payment.verificationStatus === 'rejected') continue;
    const day = days.find((entry) => entry.key === dateKey(new Date(payment.paidAt)));
    if (day) day.total += payment.total;
  }

  return days;
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

function orderStatusClass(status: TableOrder['status']): string {
  if (status === 'pending') return 'bg-amber-50 text-amber-800 border-amber-200';
  if (status === 'preparing') return 'bg-blue-50 text-blue-800 border-blue-200';
  if (status === 'ready') return 'bg-violet-50 text-violet-800 border-violet-200';
  return 'bg-emerald-50 text-emerald-800 border-emerald-200';
}

function paymentStatusClass(status: PaymentRecord['verificationStatus']): string {
  if (status === 'verified') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (status === 'pending_verification') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-red-50 text-red-800 border-red-200';
}

function domainStatusClass(status: DomainStatus): string {
  if (status === 'verified') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (status === 'pending_dns') return 'bg-amber-50 text-amber-800 border-amber-200';
  if (status === 'rejected') return 'bg-red-50 text-red-800 border-red-200';
  return 'bg-zinc-100 text-zinc-600 border-zinc-200';
}

function callStatusClass(status: WaiterCallStatus): string {
  if (status === 'open') return 'bg-red-50 text-red-800 border-red-200';
  if (status === 'acknowledged') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-emerald-50 text-emerald-800 border-emerald-200';
}

export function AdminDashboard({
  adminEmail,
  activeSection,
  onSectionChange,
  onSignOut,
  cloudDatabaseConnected,
  restaurants,
  orders,
  waiterCalls,
  payments,
  onUpdateDomainStatus,
  onSetRestaurantStatus,
  onInspectRestaurant,
  onOpenStorefront,
  onPreviewCustomDomain,
  onResetDemo,
  onVerifyPaymentRecord,
  onUpdateWaiterCallStatus,
}: AdminDashboardProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [copiedAdminUrl, setCopiedAdminUrl] = useState(false);

  useEffect(() => {
    document.title = `${SECTION_META[activeSection].title} · Qarvia Admin`;
  }, [activeSection]);

  const openCalls = useMemo(
    () => waiterCalls.filter((call) => call.status !== 'resolved'),
    [waiterCalls]
  );
  const pendingPayments = useMemo(
    () => payments.filter((payment) => payment.verificationStatus === 'pending_verification'),
    [payments]
  );
  const pendingDomains = useMemo(
    () => restaurants.filter((restaurant) => restaurant.customDomain.status === 'pending_dns'),
    [restaurants]
  );
  const openOrders = useMemo(
    () => orders.filter((order) => order.status !== 'served'),
    [orders]
  );

  const stats = useMemo<PlatformStats>(() => {
    const accepted = payments.filter((payment) => payment.verificationStatus !== 'rejected');
    const verified = payments.filter((payment) => payment.verificationStatus === 'verified');
    const pending = payments.filter(
      (payment) => payment.verificationStatus === 'pending_verification'
    );
    const active = restaurants.filter((restaurant) => restaurant.status === 'active');

    return {
      activeRestaurants: active.length,
      suspendedRestaurants: restaurants.length - active.length,
      grossSales: accepted.reduce((sum, payment) => sum + payment.total, 0),
      verifiedSales: verified.reduce((sum, payment) => sum + payment.total, 0),
      pendingSales: pending.reduce((sum, payment) => sum + payment.total, 0),
      tips: accepted.reduce((sum, payment) => sum + payment.tip, 0),
      totalOrders: orders.length,
      openOrders: orders.filter((order) => order.status !== 'served').length,
      mrr: active.reduce((sum, restaurant) => sum + PLAN_PRICING[restaurant.plan].monthly, 0),
      pendingDomains: pendingDomains.length,
      verifiedDomains: restaurants.filter(
        (restaurant) => restaurant.customDomain.status === 'verified'
      ).length,
      openCalls: openCalls.length,
      pendingPayments: pending.length,
      unpaidTotal: orders
        .filter((order) => !order.paid)
        .reduce((sum, order) => sum + order.subtotal + order.tax, 0),
    };
  }, [payments, restaurants, orders, openCalls, pendingDomains]);

  const restaurantStats = useMemo<RestaurantStat[]>(() => {
    return restaurants.map((restaurant) => {
      const restPayments = payments.filter(
        (payment) =>
          payment.restaurantId === restaurant.id &&
          payment.verificationStatus !== 'rejected'
      );
      const restOrders = orders.filter((order) => order.restaurantId === restaurant.id);
      return {
        restaurant,
        collectedSales: restPayments.reduce((sum, payment) => sum + payment.total, 0),
        ordersCount: restOrders.length,
        unpaidTabs: restOrders
          .filter((order) => !order.paid)
          .reduce((sum, order) => sum + order.subtotal + order.tax, 0),
        openCalls: waiterCalls.filter(
          (call) => call.restaurantId === restaurant.id && call.status !== 'resolved'
        ).length,
      };
    });
  }, [restaurants, payments, orders, waiterCalls]);

  const revenueSeries = useMemo(() => buildRevenueSeries(payments), [payments]);

  const navGroups: { label: string; items: NavItem[] }[] = [
    {
      label: 'Platform',
      items: [
        { section: 'overview', label: 'Overview', icon: LayoutDashboard },
        { section: 'restaurants', label: 'Restaurants', icon: Store, badge: restaurants.length },
        { section: 'orders', label: 'Orders', icon: ClipboardList, badge: openOrders.length },
        {
          section: 'payments',
          label: 'Payments',
          icon: CreditCard,
          badge: pendingPayments.length,
        },
      ],
    },
    {
      label: 'Operations',
      items: [
        { section: 'domains', label: 'Domains', icon: Globe, badge: pendingDomains.length },
        { section: 'calls', label: 'Waiter Calls', icon: BellRing, badge: openCalls.length },
      ],
    },
    {
      label: 'System',
      items: [{ section: 'settings', label: 'Settings', icon: Settings }],
    },
  ];

  const meta = SECTION_META[activeSection];

  const goTo = (section: AdminSection) => {
    onSectionChange(section);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const copyAdminUrl = async () => {
    try {
      await navigator.clipboard.writeText(`https://${ADMIN_HOSTNAME}`);
      setCopiedAdminUrl(true);
      window.setTimeout(() => setCopiedAdminUrl(false), 2000);
    } catch {
      setCopiedAdminUrl(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-[#18181B]">
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-[#111318] text-white transition-transform duration-200 lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-20 shrink-0 items-center gap-3 border-b border-white/10 px-6">
          <BrandLogo className="h-10 w-10 drop-shadow" alt="Qarvia logo" />
          <div>
            <div className="text-lg font-extrabold leading-none tracking-tight">Qarvia</div>
            <div className="mt-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-500">
              Admin Console
            </div>
          </div>
        </div>

        <nav aria-label="Admin navigation" className="flex-1 space-y-6 overflow-y-auto p-4">
          {navGroups.map((group) => (
            <div key={group.label}>
              <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-600">
                {group.label}
              </div>
              <div className="space-y-1">
                {group.items.map(({ section, label, icon: Icon, badge }) => {
                  const isActive = activeSection === section;
                  return (
                    <button
                      key={section}
                      type="button"
                      onClick={() => goTo(section)}
                      className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                        isActive
                          ? 'bg-[#DC2626] text-white shadow-lg shadow-red-950/30'
                          : 'text-zinc-400 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="flex-1 text-left">{label}</span>
                      {typeof badge === 'number' && badge > 0 && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                            isActive ? 'bg-white/20 text-white' : 'bg-white/10 text-zinc-300'
                          }`}
                        >
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-white/10 p-4">
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/5 p-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#DC2626] text-sm font-bold text-white">
              {initialOf(adminEmail || 'Admin')}
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-white">
                {adminEmail || 'Platform Admin'}
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Super admin
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-2.5 text-xs font-semibold text-zinc-300 transition hover:bg-white/5 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/90 backdrop-blur">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
                className="rounded-lg border border-zinc-200 p-2 text-zinc-600 transition hover:bg-zinc-100 lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-base font-extrabold tracking-tight text-[#18181B] sm:text-lg">
                  {meta.title}
                </h1>
                <p className="hidden truncate text-xs text-zinc-500 sm:block">{meta.subtitle}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold md:inline-flex ${
                  cloudDatabaseConnected
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                <Database className="h-3 w-3" aria-hidden="true" />
                {cloudDatabaseConnected ? 'Supabase connected' : 'Local data mode'}
              </span>

              <button
                type="button"
                onClick={copyAdminUrl}
                className="hidden items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-50 sm:inline-flex"
                title="Copy admin console URL"
              >
                {copiedAdminUrl ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copiedAdminUrl ? 'Copied' : 'Admin URL'}
              </button>

              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#18181B] px-3 py-2 text-xs font-semibold text-white transition hover:bg-zinc-800"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {activeSection === 'overview' && (
            <OverviewView
              stats={stats}
              restaurantStats={restaurantStats}
              revenueSeries={revenueSeries}
              payments={payments}
              restaurants={restaurants}
              onNavigate={goTo}
            />
          )}

          {activeSection === 'restaurants' && (
            <RestaurantsView
              restaurantStats={restaurantStats}
              onInspectRestaurant={onInspectRestaurant}
              onOpenStorefront={onOpenStorefront}
              onSetRestaurantStatus={onSetRestaurantStatus}
            />
          )}

          {activeSection === 'orders' && (
            <OrdersView orders={orders} restaurants={restaurants} />
          )}

          {activeSection === 'payments' && (
            <PaymentsView
              payments={payments}
              restaurants={restaurants}
              stats={stats}
              onVerifyPaymentRecord={onVerifyPaymentRecord}
            />
          )}

          {activeSection === 'domains' && (
            <DomainsView
              restaurants={restaurants}
              onUpdateDomainStatus={onUpdateDomainStatus}
              onPreviewCustomDomain={onPreviewCustomDomain}
              copiedAdminUrl={copiedAdminUrl}
              onCopyAdminUrl={copyAdminUrl}
            />
          )}

          {activeSection === 'calls' && (
            <CallsView
              waiterCalls={waiterCalls}
              restaurants={restaurants}
              onUpdateWaiterCallStatus={onUpdateWaiterCallStatus}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              adminEmail={adminEmail}
              cloudDatabaseConnected={cloudDatabaseConnected}
              copiedAdminUrl={copiedAdminUrl}
              onCopyAdminUrl={copyAdminUrl}
              onResetDemo={onResetDemo}
              onSignOut={onSignOut}
            />
          )}
        </main>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shared UI                                                           */
/* ------------------------------------------------------------------ */

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'red',
}: {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  tone?: 'red' | 'emerald' | 'amber' | 'blue' | 'violet' | 'zinc';
}) {
  const tones: Record<string, string> = {
    red: 'bg-red-50 text-[#DC2626]',
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    blue: 'bg-blue-50 text-blue-700',
    violet: 'bg-violet-50 text-violet-700',
    zinc: 'bg-zinc-100 text-zinc-600',
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
          {label}
        </span>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-3 text-2xl font-extrabold tracking-tight text-[#18181B]">{value}</div>
      <div className="mt-1 text-xs text-zinc-500">{hint}</div>
    </div>
  );
}

function Badge({ children, className }: { children: ReactNode; className: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold capitalize ${className}`}
    >
      {children}
    </span>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-400">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="mt-3 text-sm font-bold text-[#18181B]">{title}</div>
      <p className="mt-1 max-w-sm text-xs text-zinc-500">{description}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */

function OverviewView({
  stats,
  restaurantStats,
  revenueSeries,
  payments,
  restaurants,
  onNavigate,
}: {
  stats: PlatformStats;
  restaurantStats: RestaurantStat[];
  revenueSeries: RevenueDay[];
  payments: PaymentRecord[];
  restaurants: Restaurant[];
  onNavigate: (section: AdminSection) => void;
}) {
  const maxDaily = Math.max(1, ...revenueSeries.map((day) => day.total));
  const weekTotal = revenueSeries.reduce((sum, day) => sum + day.total, 0);
  const maxRestaurantSales = Math.max(1, ...restaurantStats.map((row) => row.collectedSales));
  const topRestaurants = restaurantStats
    .slice()
    .sort((a, b) => b.collectedSales - a.collectedSales)
    .slice(0, 5);
  const recentPayments = payments.slice(0, 5);
  const today = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const attention = [
    {
      label: 'Pending domains',
      description: 'Waiting for DNS / SSL verification',
      count: stats.pendingDomains,
      section: 'domains' as AdminSection,
      icon: Globe,
      tone: 'text-amber-700 bg-amber-50',
    },
    {
      label: 'Pending payments',
      description: 'Manual UPI / gateway verification',
      count: stats.pendingPayments,
      section: 'payments' as AdminSection,
      icon: CreditCard,
      tone: 'text-red-700 bg-red-50',
    },
    {
      label: 'Open waiter calls',
      description: 'Tables waiting for service',
      count: stats.openCalls,
      section: 'calls' as AdminSection,
      icon: BellRing,
      tone: 'text-violet-700 bg-violet-50',
    },
    {
      label: 'Suspended restaurants',
      description: 'Accounts currently paused',
      count: stats.suspendedRestaurants,
      section: 'restaurants' as AdminSection,
      icon: PauseCircle,
      tone: 'text-zinc-700 bg-zinc-100',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
            {today}
          </div>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#18181B]">
            Platform overview
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            {stats.activeRestaurants} active restaurants · {formatMoney(stats.grossSales)} gross
            sales · {stats.openOrders} live orders
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('restaurants')}
          className="inline-flex items-center justify-center gap-2 self-start rounded-xl bg-[#18181B] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-zinc-800 sm:self-auto"
        >
          Manage restaurants
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Active restaurants"
          value={`${stats.activeRestaurants}`}
          hint={`${stats.suspendedRestaurants} suspended of ${stats.activeRestaurants + stats.suspendedRestaurants} total`}
          icon={Store}
          tone="red"
        />
        <StatCard
          label="Gross sales (GMV)"
          value={formatMoney(stats.grossSales)}
          hint={`${formatMoney(stats.pendingSales)} pending verification`}
          icon={TrendingUp}
          tone="emerald"
        />
        <StatCard
          label="Total orders"
          value={`${stats.totalOrders}`}
          hint={`${stats.openOrders} open · ${formatMoney(stats.unpaidTotal)} unpaid tabs`}
          icon={Activity}
          tone="blue"
        />
        <StatCard
          label="SaaS MRR"
          value={`${formatMoney(stats.mrr)}/mo`}
          hint="Active subscription plans"
          icon={BarChart3}
          tone="amber"
        />
        <StatCard
          label="Custom domains"
          value={`${stats.verifiedDomains}`}
          hint={`${stats.pendingDomains} pending DNS verification`}
          icon={Globe}
          tone="violet"
        />
        <StatCard
          label="Open waiter calls"
          value={`${stats.openCalls}`}
          hint="Live service requests across all tables"
          icon={BellRing}
          tone="red"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm xl:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#18181B]">
                <TrendingUp className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
                Revenue trend
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500">Collected payments, last 7 days</p>
            </div>
            <div className="text-right">
              <div className="text-lg font-extrabold text-[#18181B]">{formatMoney(weekTotal)}</div>
              <div className="text-[11px] font-semibold text-emerald-700">Last 7 days</div>
            </div>
          </div>

          <div className="mt-6 flex h-52 items-end gap-2 sm:gap-3">
            {revenueSeries.map((day) => {
              const height =
                day.total === 0 ? 2 : Math.max(6, Math.round((day.total / maxDaily) * 100));
              return (
                <div key={day.key} className="group flex h-full flex-1 flex-col items-center justify-end gap-2">
                  <div className="text-[10px] font-semibold text-zinc-500 opacity-0 transition group-hover:opacity-100">
                    {formatMoney(day.total)}
                  </div>
                  <div className="flex w-full flex-1 items-end justify-center rounded-lg bg-zinc-50 px-1 pt-1">
                    <div
                      className={`w-full max-w-10 rounded-t-md transition-all ${
                        day.total === 0
                          ? 'bg-zinc-200'
                          : 'bg-gradient-to-t from-[#DC2626] to-[#FCA5A5]'
                      }`}
                      style={{ height: `${height}%` }}
                      title={`${day.label}: ${formatMoney(day.total)}`}
                    />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#18181B]">
                <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                Needs attention
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500">Operational queue</p>
            </div>
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-600">
              {attention.reduce((sum, item) => sum + item.count, 0)}
            </span>
          </div>

          <div className="mt-4 space-y-2">
            {attention.map(({ label, description, count, section, icon: Icon, tone }) => (
              <button
                key={label}
                type="button"
                onClick={() => onNavigate(section)}
                className="flex w-full items-center gap-3 rounded-xl border border-zinc-100 bg-zinc-50/60 p-3 text-left transition hover:border-zinc-200 hover:bg-white"
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-bold text-[#18181B]">{label}</span>
                  <span className="block truncate text-[11px] text-zinc-500">{description}</span>
                </span>
                <span className={`text-lg font-extrabold ${count > 0 ? 'text-[#18181B]' : 'text-zinc-300'}`}>
                  {count}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#18181B]">
                <Store className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
                Top restaurants
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500">Ranked by collected sales</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('restaurants')}
              className="text-[11px] font-semibold text-[#DC2626] hover:underline"
            >
              View all
            </button>
          </div>

          <div className="mt-4 space-y-3.5">
            {topRestaurants.map(({ restaurant, collectedSales, ordersCount }) => (
              <div key={restaurant.id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white"
                      style={{ backgroundColor: restaurant.accentColor }}
                    >
                      {initialOf(restaurant.name)}
                    </span>
                    <span className="truncate font-bold text-[#18181B]">{restaurant.name}</span>
                  </span>
                  <span className="shrink-0 font-bold text-[#18181B]">
                    {formatMoney(collectedSales, restaurant.currency)}
                    <span className="ml-1 font-normal text-zinc-500">({ordersCount} orders)</span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${collectedSales === 0 ? 2 : Math.max(4, (collectedSales / maxRestaurantSales) * 100)}%`,
                      backgroundColor: restaurant.accentColor,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
          <div className="flex items-center justify-between gap-3 p-5">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#18181B]">
                <Receipt className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
                Recent transactions
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500">Latest verified and pending payments</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="text-[11px] font-semibold text-[#DC2626] hover:underline"
            >
              View ledger
            </button>
          </div>

          {recentPayments.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No transactions yet"
              description="Payments will appear here as restaurants start collecting at tables."
            />
          ) : (
            <div className="divide-y divide-zinc-100">
              {recentPayments.map((payment) => {
                const restaurant = restaurants.find((item) => item.id === payment.restaurantId);
                return (
                  <div key={payment.id} className="flex items-center gap-3 px-5 py-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-500">
                      <Wallet className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-[#18181B]">
                        {restaurant?.name ?? payment.restaurantId}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {payment.tableLabel} · {payment.method.toUpperCase()} ·{' '}
                        {formatRelativeTime(payment.paidAt)}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-xs font-bold text-[#18181B]">
                        {formatMoney(payment.total, restaurant?.currency)}
                      </div>
                      <Badge className={paymentStatusClass(payment.verificationStatus)}>
                        {payment.verificationStatus.replace('_', ' ')}
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Restaurants                                                         */
/* ------------------------------------------------------------------ */

function RestaurantsView({
  restaurantStats,
  onInspectRestaurant,
  onOpenStorefront,
  onSetRestaurantStatus,
}: {
  restaurantStats: RestaurantStat[];
  onInspectRestaurant: (restaurant: Restaurant) => void;
  onOpenStorefront: (slug: string) => void;
  onSetRestaurantStatus: (restaurantId: string, status: RestaurantStatus) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [planFilter, setPlanFilter] = useState<'all' | Restaurant['plan']>('all');

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return restaurantStats.filter(({ restaurant }) => {
      if (statusFilter !== 'all' && restaurant.status !== statusFilter) return false;
      if (planFilter !== 'all' && restaurant.plan !== planFilter) return false;
      if (!query) return true;
      return (
        restaurant.name.toLowerCase().includes(query) ||
        restaurant.ownerName.toLowerCase().includes(query) ||
        restaurant.ownerEmail.toLowerCase().includes(query) ||
        restaurant.slug.toLowerCase().includes(query) ||
        restaurant.customDomain.domain.toLowerCase().includes(query)
      );
    });
  }, [restaurantStats, search, statusFilter, planFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight text-[#18181B]">
            Restaurant accounts
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            {restaurantStats.length} registered restaurants ·{' '}
            {restaurantStats.filter(({ restaurant }) => restaurant.status === 'active').length}{' '}
            active
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search restaurant, owner, domain..."
              className="w-64 rounded-xl border border-zinc-200 bg-white py-2.5 pl-9 pr-3 text-xs outline-none transition focus:border-[#DC2626] focus:ring-4 focus:ring-red-100"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')
            }
            aria-label="Filter restaurants by status"
            className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs font-semibold text-zinc-700 outline-none focus:border-[#DC2626]"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
          <select
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value as 'all' | Restaurant['plan'])}
            aria-label="Filter restaurants by plan"
            className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs font-semibold text-zinc-700 outline-none focus:border-[#DC2626]"
          >
            <option value="all">All plans</option>
            <option value="starter">Starter</option>
            <option value="pro">Pro Growth</option>
            <option value="enterprise">Custom Domain Pro</option>
          </select>
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <h3 className="text-sm font-bold text-[#18181B]">
            All restaurants{' '}
            <span className="ml-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600">
              {filtered.length}
            </span>
          </h3>
          <span className="hidden text-xs text-zinc-500 sm:block">
            Manage access, subscriptions and storefronts
          </span>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No restaurants found"
            description="Try a different search term or clear the status and plan filters."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-4 py-3">Restaurant</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Sales (GMV)</th>
                  <th className="px-4 py-3">Domain</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filtered.map(
                  ({ restaurant, collectedSales, ordersCount, openCalls }) => (
                    <tr key={restaurant.id} className="transition hover:bg-zinc-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"
                            style={{ backgroundColor: restaurant.accentColor }}
                          >
                            {initialOf(restaurant.name)}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate font-bold text-[#18181B]">
                              {restaurant.name}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {restaurant.cuisineType} · /r/{restaurant.slug}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#18181B]">{restaurant.ownerName}</div>
                        <div className="text-[11px] text-zinc-500">{restaurant.ownerEmail}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-full border border-red-100 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-[#991B1B]">
                          {PLAN_PRICING[restaurant.plan].name}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-emerald-700">
                          {formatMoney(collectedSales, restaurant.currency)}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {ordersCount} orders
                          {openCalls > 0 ? ` · ${openCalls} open calls` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {restaurant.customDomain.domain ? (
                          <div>
                            <div className="max-w-[190px] truncate font-mono text-[11px] font-semibold text-[#18181B]">
                              {restaurant.customDomain.domain}
                            </div>
                            <Badge className={domainStatusClass(restaurant.customDomain.status)}>
                              {restaurant.customDomain.status === 'pending_dns'
                                ? 'pending dns'
                                : restaurant.customDomain.status}
                            </Badge>
                          </div>
                        ) : (
                          <span className="text-xs text-zinc-400">Hosted only</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          className={
                            restaurant.status === 'active'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-red-200 bg-red-50 text-red-800'
                          }
                        >
                          {restaurant.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onInspectRestaurant(restaurant)}
                            className="rounded-lg bg-[#18181B] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-zinc-800"
                          >
                            Manage
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenStorefront(restaurant.slug)}
                            aria-label={`Open ${restaurant.name} storefront`}
                            title="Open storefront"
                            className="rounded-lg border border-zinc-200 p-1.5 text-zinc-600 transition hover:bg-zinc-50"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onSetRestaurantStatus(
                                restaurant.id,
                                restaurant.status === 'active' ? 'suspended' : 'active'
                              )
                            }
                            aria-label={
                              restaurant.status === 'active'
                                ? `Suspend ${restaurant.name}`
                                : `Activate ${restaurant.name}`
                            }
                            title={restaurant.status === 'active' ? 'Suspend' : 'Activate'}
                            className={`rounded-lg border p-1.5 transition ${
                              restaurant.status === 'active'
                                ? 'border-amber-200 text-amber-700 hover:bg-amber-50'
                                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {restaurant.status === 'active' ? (
                              <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Orders                                                              */
/* ------------------------------------------------------------------ */

function OrdersView({
  orders,
  restaurants,
}: {
  orders: TableOrder[];
  restaurants: Restaurant[];
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TableOrder['status']>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'paid' | 'unpaid'>('all');

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false;
      if (paymentFilter === 'paid' && !order.paid) return false;
      if (paymentFilter === 'unpaid' && order.paid) return false;
      if (!query) return true;
      const restaurant = restaurants.find((item) => item.id === order.restaurantId);
      return (
        order.id.toLowerCase().includes(query) ||
        order.tableLabel.toLowerCase().includes(query) ||
        (restaurant?.name.toLowerCase().includes(query) ?? false)
      );
    });
  }, [orders, restaurants, search, statusFilter, paymentFilter]);

  const openCount = orders.filter((order) => order.status !== 'served').length;
  const servedCount = orders.length - openCount;
  const unpaidTotal = orders
    .filter((order) => !order.paid)
    .reduce((sum, order) => sum + order.subtotal + order.tax, 0);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight text-[#18181B]">Order activity</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Real-time table orders across every restaurant on the platform.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Total orders"
          value={`${orders.length}`}
          hint={`${openCount} currently open`}
          icon={ClipboardList}
          tone="blue"
        />
        <StatCard
          label="Served orders"
          value={`${servedCount}`}
          hint="Completed service flow"
          icon={CheckCircle2}
          tone="emerald"
        />
        <StatCard
          label="Unpaid tabs"
          value={formatMoney(unpaidTotal)}
          hint={`${orders.filter((order) => !order.paid).length} tables with open bills`}
          icon={Wallet}
          tone="amber"
        />
      </div>

      <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-zinc-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-sm font-bold text-[#18181B]">
            All orders{' '}
            <span className="ml-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600">
              {filtered.length}
            </span>
          </h3>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search order, table, restaurant..."
                className="w-60 rounded-xl border border-zinc-200 py-2.5 pl-9 pr-3 text-xs outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-red-100"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | TableOrder['status'])}
              aria-label="Filter orders by status"
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs font-semibold text-zinc-700"
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="preparing">Preparing</option>
              <option value="ready">Ready</option>
              <option value="served">Served</option>
            </select>
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value as 'all' | 'paid' | 'unpaid')}
              aria-label="Filter orders by payment"
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs font-semibold text-zinc-700"
            >
              <option value="all">All payments</option>
              <option value="paid">Paid</option>
              <option value="unpaid">Unpaid</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="No orders match these filters"
            description="Try clearing the search or selecting a different status."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Restaurant</th>
                  <th className="px-4 py-3">Table</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Placed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filtered.map((order) => {
                  const restaurant = restaurants.find(
                    (item) => item.id === order.restaurantId
                  );
                  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
                  return (
                    <tr key={order.id} className="transition hover:bg-zinc-50/70">
                      <td className="px-4 py-3 font-mono text-[11px] font-semibold text-zinc-500">
                        {order.id}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#18181B]">
                          {restaurant?.name ?? order.restaurantId}
                        </div>
                        <div className="text-[11px] text-zinc-500">{restaurant?.cuisineType}</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-zinc-700">
                        {order.tableLabel}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-semibold text-zinc-700">
                          {itemCount} item{itemCount === 1 ? '' : 's'}
                        </div>
                        <div className="max-w-[180px] truncate text-[11px] text-zinc-500">
                          {order.items.map((item) => `${item.quantity}× ${item.name}`).join(', ')}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold text-[#18181B]">
                        {formatMoney(order.subtotal + order.tax, restaurant?.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge className={orderStatusClass(order.status)}>{order.status}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          className={
                            order.paid
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }
                        >
                          {order.paid ? 'paid' : 'unpaid'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-zinc-500">
                        {formatRelativeTime(order.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Payments                                                            */
/* ------------------------------------------------------------------ */

function PaymentsView({
  payments,
  restaurants,
  stats,
  onVerifyPaymentRecord,
}: {
  payments: PaymentRecord[];
  restaurants: Restaurant[];
  stats: PlatformStats;
  onVerifyPaymentRecord: (paymentId: string, status: 'verified' | 'rejected') => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] =
    useState<'all' | PaymentRecord['verificationStatus']>('all');

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return payments.filter((payment) => {
      if (statusFilter !== 'all' && payment.verificationStatus !== statusFilter) return false;
      if (!query) return true;
      const restaurant = restaurants.find((item) => item.id === payment.restaurantId);
      return (
        payment.id.toLowerCase().includes(query) ||
        payment.tableLabel.toLowerCase().includes(query) ||
        payment.method.toLowerCase().includes(query) ||
        (payment.utr?.toLowerCase().includes(query) ?? false) ||
        (payment.razorpayPaymentId?.toLowerCase().includes(query) ?? false) ||
        (restaurant?.name.toLowerCase().includes(query) ?? false)
      );
    });
  }, [payments, restaurants, search, statusFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight text-[#18181B]">
          Payments & settlement
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          Platform-wide ledger for UPI, Razorpay and cash collections.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Verified sales"
          value={formatMoney(stats.verifiedSales)}
          hint={`${formatMoney(stats.grossSales)} accepted incl. pending`}
          icon={TrendingUp}
          tone="emerald"
        />
        <StatCard
          label="Pending verification"
          value={`${stats.pendingPayments}`}
          hint={`${formatMoney(stats.pendingSales)} awaiting approval`}
          icon={Clock3}
          tone="amber"
        />
        <StatCard
          label="Tips collected"
          value={formatMoney(stats.tips)}
          hint="Includes verified and pending payments"
          icon={Wallet}
          tone="violet"
        />
        <StatCard
          label="Unpaid tabs"
          value={formatMoney(stats.unpaidTotal)}
          hint="Open table balances across platform"
          icon={Receipt}
          tone="red"
        />
      </div>

      <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-zinc-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-sm font-bold text-[#18181B]">
            Transaction ledger{' '}
            <span className="ml-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600">
              {filtered.length}
            </span>
          </h3>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search receipt, restaurant, UTR..."
                className="w-60 rounded-xl border border-zinc-200 py-2.5 pl-9 pr-3 text-xs outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-red-100"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | PaymentRecord['verificationStatus'])
              }
              aria-label="Filter payments by verification status"
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs font-semibold text-zinc-700"
            >
              <option value="all">All statuses</option>
              <option value="verified">Verified</option>
              <option value="pending_verification">Pending verification</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={CreditCard}
            title="No payments found"
            description="Payments will appear here once diners start checking out at tables."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-4 py-3">Receipt</th>
                  <th className="px-4 py-3">Restaurant</th>
                  <th className="px-4 py-3">Table</th>
                  <th className="px-4 py-3">Method / reference</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filtered.map((payment) => {
                  const restaurant = restaurants.find(
                    (item) => item.id === payment.restaurantId
                  );
                  return (
                    <tr key={payment.id} className="transition hover:bg-zinc-50/70">
                      <td className="px-4 py-3 font-mono text-[11px] font-semibold text-zinc-500">
                        {payment.id}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#18181B]">
                          {restaurant?.name ?? payment.restaurantId}
                        </div>
                        <div className="text-[11px] text-zinc-500">{restaurant?.cuisineType}</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-zinc-700">
                        {payment.tableLabel}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-bold uppercase text-zinc-700">{payment.method}</div>
                        {payment.utr && (
                          <div className="font-mono text-[11px] text-zinc-500">
                            UTR: {payment.utr}
                          </div>
                        )}
                        {payment.razorpayPaymentId && (
                          <div className="font-mono text-[11px] text-zinc-500">
                            {payment.razorpayPaymentId}
                          </div>
                        )}
                        {!payment.utr && !payment.razorpayPaymentId && (
                          <div className="text-[11px] text-zinc-400">No reference</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge className={paymentStatusClass(payment.verificationStatus)}>
                          {payment.verificationStatus.replace('_', ' ')}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-bold text-emerald-700">
                        {formatMoney(payment.total, restaurant?.currency)}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-zinc-500">
                        {formatDateTime(payment.paidAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          {payment.verificationStatus === 'pending_verification' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onVerifyPaymentRecord(payment.id, 'verified')}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-800"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Verify
                              </button>
                              <button
                                type="button"
                                onClick={() => onVerifyPaymentRecord(payment.id, 'rejected')}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 transition hover:bg-red-50"
                              >
                                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                Reject
                              </button>
                            </>
                          )}
                          {payment.verificationStatus === 'rejected' && (
                            <button
                              type="button"
                              onClick={() => onVerifyPaymentRecord(payment.id, 'verified')}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-50"
                            >
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                              Restore
                            </button>
                          )}
                          {payment.verificationStatus === 'verified' && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Settled
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Domains                                                             */
/* ------------------------------------------------------------------ */

function DomainsView({
  restaurants,
  onUpdateDomainStatus,
  onPreviewCustomDomain,
  copiedAdminUrl,
  onCopyAdminUrl,
}: {
  restaurants: Restaurant[];
  onUpdateDomainStatus: (restaurantId: string, status: DomainStatus) => void;
  onPreviewCustomDomain: (domain: string) => void;
  copiedAdminUrl: boolean;
  onCopyAdminUrl: () => void;
}) {
  const domainRestaurants = restaurants.filter(
    (restaurant) => Boolean(restaurant.customDomain.domain)
  );
  const verified = restaurants.filter(
    (restaurant) => restaurant.customDomain.status === 'verified'
  ).length;
  const pending = restaurants.filter(
    (restaurant) => restaurant.customDomain.status === 'pending_dns'
  ).length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight text-[#18181B]">
          Domain operations
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          Verify restaurant custom domains and manage the admin console URL.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Configured domains"
          value={`${domainRestaurants.length}`}
          hint="Restaurant custom domains"
          icon={Globe}
          tone="blue"
        />
        <StatCard
          label="Verified + SSL"
          value={`${verified}`}
          hint="Live on customer domains"
          icon={CheckCircle2}
          tone="emerald"
        />
        <StatCard
          label="Pending DNS"
          value={`${pending}`}
          hint="Waiting for verification"
          icon={Clock3}
          tone="amber"
        />
      </div>

      <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-[#111318] text-white shadow-sm">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-11 w-11" alt="Qarvia logo" />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-amber-300">
                Admin console domain
              </div>
              <div className="mt-1 break-all font-mono text-sm font-semibold sm:text-base">
                {ADMIN_HOSTNAME}
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">
                Add this domain to the same Vercel project. The app automatically opens the admin
                login on this hostname.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCopyAdminUrl}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15"
          >
            {copiedAdminUrl ? (
              <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copiedAdminUrl ? 'Copied URL' : 'Copy URL'}
          </button>
        </div>
        <div className="border-t border-white/10 bg-black/20 px-5 py-3 text-[11px] text-zinc-400">
          Vercel → Project → Settings → Domains → add{' '}
          <span className="font-mono text-zinc-200">{ADMIN_HOSTNAME}</span> → point the DNS CNAME
          to <span className="font-mono text-zinc-200">cname.vercel-dns.com</span>.
        </div>
      </section>

      {domainRestaurants.length === 0 ? (
        <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm">
          <EmptyState
            icon={Globe}
            title="No custom domains configured"
            description="Restaurant domains will appear here when owners submit them from their dashboard."
          />
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {domainRestaurants.map((restaurant) => {
            const domain = restaurant.customDomain;
            return (
              <section
                key={restaurant.id}
                className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"
                      style={{ backgroundColor: restaurant.accentColor }}
                    >
                      {initialOf(restaurant.name)}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-mono text-sm font-bold text-[#18181B]">
                        {domain.domain}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {restaurant.name} · {restaurant.ownerEmail}
                      </div>
                    </div>
                  </div>
                  <Badge className={domainStatusClass(domain.status)}>
                    {domain.status === 'pending_dns' ? 'pending dns' : domain.status}
                  </Badge>
                </div>

                <div className="mt-4 rounded-xl border border-zinc-100 bg-zinc-50 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    TXT verification token
                  </div>
                  <code className="mt-1 block break-all font-mono text-[11px] font-semibold text-zinc-700">
                    {domain.verificationToken || 'Not generated'}
                  </code>
                  <div className="mt-2 flex items-center gap-1.5 text-[10px] text-zinc-500">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    SSL {domain.sslActive ? 'active' : 'not active'} · Updated{' '}
                    {formatDate(domain.updatedAt)}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {domain.status !== 'verified' && (
                    <button
                      type="button"
                      onClick={() => onUpdateDomainStatus(restaurant.id, 'verified')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-[11px] font-semibold text-white transition hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Verify DNS &amp; activate SSL
                    </button>
                  )}
                  {domain.status === 'verified' && (
                    <button
                      type="button"
                      onClick={() => onPreviewCustomDomain(domain.domain)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#18181B] px-3 py-2 text-[11px] font-semibold text-white transition hover:bg-zinc-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Test custom domain
                    </button>
                  )}
                  {domain.status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => onUpdateDomainStatus(restaurant.id, 'rejected')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-[11px] font-semibold text-red-700 transition hover:bg-red-50"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Revoke domain
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Waiter calls                                                        */
/* ------------------------------------------------------------------ */

function CallsView({
  waiterCalls,
  restaurants,
  onUpdateWaiterCallStatus,
}: {
  waiterCalls: WaiterCall[];
  restaurants: Restaurant[];
  onUpdateWaiterCallStatus: (callId: string, status: WaiterCallStatus) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'all' | WaiterCallStatus>('all');

  const filtered = useMemo(() => {
    return waiterCalls
      .filter((call) => statusFilter === 'all' || call.status === statusFilter)
      .slice()
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [waiterCalls, statusFilter]);

  const open = waiterCalls.filter((call) => call.status === 'open').length;
  const acknowledged = waiterCalls.filter((call) => call.status === 'acknowledged').length;
  const resolved = waiterCalls.filter((call) => call.status === 'resolved').length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight text-[#18181B]">
          Waiter call queue
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          Live service requests across every restaurant table.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Open calls" value={`${open}`} hint="Waiting for acknowledgment" icon={BellRing} tone="red" />
        <StatCard label="Acknowledged" value={`${acknowledged}`} hint="Staff is on the way" icon={Users} tone="amber" />
        <StatCard label="Resolved" value={`${resolved}`} hint="Completed service requests" icon={CheckCircle2} tone="emerald" />
      </div>

      <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-zinc-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-sm font-bold text-[#18181B]">
            All calls{' '}
            <span className="ml-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600">
              {filtered.length}
            </span>
          </h3>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | WaiterCallStatus)}
            aria-label="Filter waiter calls by status"
            className="self-start rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs font-semibold text-zinc-700"
          >
            <option value="all">All calls</option>
            <option value="open">Open</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={BellRing}
            title="No waiter calls"
            description="New table service requests will show up here in real time."
          />
        ) : (
          <div className="divide-y divide-zinc-100">
            {filtered.map((call) => {
              const restaurant = restaurants.find((item) => item.id === call.restaurantId);
              return (
                <div
                  key={call.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-[#DC2626]">
                      <BellRing className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#18181B]">
                          {restaurant?.name ?? call.restaurantId}
                        </span>
                        <Badge className={callStatusClass(call.status)}>{call.status}</Badge>
                      </div>
                      <div className="mt-0.5 text-xs text-zinc-600">
                        {call.tableLabel} · {call.reason}
                        {call.note ? ` — ${call.note}` : ''}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        {formatRelativeTime(call.createdAt)} · {formatDateTime(call.createdAt)}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 gap-2 pl-12 sm:pl-0">
                    {call.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => onUpdateWaiterCallStatus(call.id, 'acknowledged')}
                        className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800 transition hover:bg-amber-100"
                      >
                        Acknowledge
                      </button>
                    )}
                    {call.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => onUpdateWaiterCallStatus(call.id, 'resolved')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Resolve
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

function SettingsView({
  adminEmail,
  cloudDatabaseConnected,
  copiedAdminUrl,
  onCopyAdminUrl,
  onResetDemo,
  onSignOut,
}: {
  adminEmail: string;
  cloudDatabaseConnected: boolean;
  copiedAdminUrl: boolean;
  onCopyAdminUrl: () => void;
  onResetDemo: () => void;
  onSignOut: () => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight text-[#18181B]">
          Platform settings
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          Admin access, deployment configuration and platform maintenance.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#18181B]">
            <ShieldCheck className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
            Administrator
          </h3>
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-zinc-100 bg-zinc-50 p-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#DC2626] text-sm font-bold text-white">
              {initialOf(adminEmail || 'Admin')}
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-[#18181B]">
                {adminEmail || 'Platform Admin'}
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Super administrator · 8-hour session
              </div>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-zinc-500">
            Credentials are managed in Vercel Environment Variables using{' '}
            <code className="font-mono text-[11px]">SUPER_ADMIN_EMAIL</code> and{' '}
            <code className="font-mono text-[11px]">SUPER_ADMIN_PASSWORD</code>. Passwords are
            never stored in the browser.
          </p>
          <button
            type="button"
            onClick={onSignOut}
            className="mt-4 inline-flex items-center gap-2 rounded-xl border border-zinc-200 px-3.5 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign out of admin console
          </button>
        </section>

        <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#18181B]">
            <Globe className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
            Admin console URL
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-zinc-500">
            Open the admin panel directly from this dedicated subdomain.
          </p>
          <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
            <code className="block break-all font-mono text-xs font-semibold text-[#18181B]">
              https://{ADMIN_HOSTNAME}
            </code>
          </div>
          <button
            type="button"
            onClick={onCopyAdminUrl}
            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#18181B] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-zinc-800"
          >
            {copiedAdminUrl ? (
              <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copiedAdminUrl ? 'Copied URL' : 'Copy admin URL'}
          </button>
          <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
            In Vercel, add this domain to the project and create a{' '}
            <span className="font-mono">CNAME</span> record pointing to{' '}
            <span className="font-mono">cname.vercel-dns.com</span>.
          </p>
        </section>
      </div>

      <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#18181B]">
          <Database className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
          Data &amp; integrations
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-zinc-100 bg-zinc-50 p-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-[#18181B]">Supabase Postgres</span>
              <Badge
                className={
                  cloudDatabaseConnected
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }
              >
                {cloudDatabaseConnected ? 'connected' : 'local fallback'}
              </Badge>
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">
              {cloudDatabaseConnected
                ? 'Platform state is syncing to the cloud database.'
                : 'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to enable cloud sync.'}
            </p>
          </div>
          <div className="rounded-xl border border-zinc-100 bg-zinc-50 p-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-[#18181B]">Admin authentication</span>
              <Badge className="border-emerald-200 bg-emerald-50 text-emerald-800">
                active
              </Badge>
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">
              Server-signed 8-hour session. Credentials live only in Vercel environment
              variables.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm">
        <h3 className="flex items-center gap-2 text-sm font-bold text-red-800">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          Danger zone
        </h3>
        <p className="mt-2 max-w-2xl text-xs leading-relaxed text-zinc-500">
          Reset demo data restores the sample restaurants, orders, waiter calls and payments.
          This is intended for demo environments and will replace current local platform data.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {confirmReset ? (
            <>
              <button
                type="button"
                onClick={() => {
                  onResetDemo();
                  setConfirmReset(false);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-red-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-800"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Yes, reset demo data
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-xl border border-zinc-200 px-3.5 py-2 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-50"
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800 transition hover:bg-red-100"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset demo data
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
