import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Database,
  ExternalLink,
  Globe,
  Lock,
  Mail,
  PauseCircle,
  PlayCircle,
  Receipt,
  RotateCcw,
  Search,
  ShieldCheck,
  Store,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import type {
  DomainStatus,
  PaymentRecord,
  Restaurant,
  RestaurantStatus,
  TableOrder,
  WaiterCall,
} from '../types';
import { PLAN_PRICING } from '../data/seed';
import { formatMoney, formatRelativeTime } from '../utils/qr';
import { BrandLogo } from './BrandLogo';

interface SuperAdminConsoleProps {
  adminToken: string | null;
  cloudDatabaseConnected: boolean;
  restaurants: Restaurant[];
  orders: TableOrder[];
  waiterCalls: WaiterCall[];
  payments: PaymentRecord[];
  onSetAdminToken: (token: string | null) => void;
  onUpdateDomainStatus: (restaurantId: string, status: DomainStatus) => void;
  onSetRestaurantStatus: (restaurantId: string, status: RestaurantStatus) => void;
  onInspectRestaurant: (restaurant: Restaurant) => void;
  onOpenStorefront: (slug: string) => void;
  onPreviewCustomDomain: (domain: string) => void;
  onResetDemo: () => void;
}

export function SuperAdminConsole({
  adminToken,
  cloudDatabaseConnected,
  restaurants,
  orders,
  waiterCalls,
  payments,
  onSetAdminToken,
  onUpdateDomainStatus,
  onSetRestaurantStatus,
  onInspectRestaurant,
  onOpenStorefront,
  onPreviewCustomDomain,
  onResetDemo,
}: SuperAdminConsoleProps) {
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [verifyingSession, setVerifyingSession] = useState(Boolean(adminToken));
  const [submitting, setSubmitting] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');

  useEffect(() => {
    if (!adminToken) {
      setVerifyingSession(false);
      return;
    }
    let active = true;
    fetch('/api/auth/super-admin', {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((r) => {
        if (!active) return;
        if (!r.ok) {
          onSetAdminToken(null);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setVerifyingSession(false);
      });
    return () => {
      active = false;
    };
  }, [adminToken, onSetAdminToken]);

  const restaurantStats = useMemo(() => {
    return restaurants.map((rest) => {
      const restPayments = payments.filter(
        (p) => p.restaurantId === rest.id && p.verificationStatus !== 'rejected'
      );
      const restOrders = orders.filter((o) => o.restaurantId === rest.id);
      const restCalls = waiterCalls.filter(
        (c) => c.restaurantId === rest.id && c.status !== 'resolved'
      );
      const collectedSales = restPayments.reduce((s, p) => s + p.total, 0);
      const unpaidTabs = restOrders
        .filter((o) => !o.paid)
        .reduce((s, o) => s + o.subtotal + o.tax, 0);
      const tips = restPayments.reduce((s, p) => s + p.tip, 0);
      return {
        restaurant: rest,
        collectedSales,
        unpaidTabs,
        tips,
        ordersCount: restOrders.length,
        checkoutsCount: restPayments.length,
        openCalls: restCalls.length,
      };
    });
  }, [restaurants, orders, payments, waiterCalls]);

  const totals = useMemo(() => {
    const totalSales = restaurantStats.reduce((s, r) => s + r.collectedSales, 0);
    const totalUnpaid = restaurantStats.reduce((s, r) => s + r.unpaidTabs, 0);
    const totalTips = restaurantStats.reduce((s, r) => s + r.tips, 0);
    const totalOrders = orders.length;
    const activeCount = restaurants.filter((r) => r.status === 'active').length;
    const mrr = restaurants
      .filter((r) => r.status === 'active')
      .reduce((s, r) => s + PLAN_PRICING[r.plan].monthly, 0);
    const verifiedDomains = restaurants.filter(
      (r) => r.customDomain.status === 'verified'
    ).length;
    const pendingDomains = restaurants.filter(
      (r) => r.customDomain.status === 'pending_dns'
    ).length;

    return {
      totalSales,
      totalUnpaid,
      totalTips,
      totalOrders,
      activeCount,
      mrr,
      verifiedDomains,
      pendingDomains,
    };
  }, [restaurantStats, orders.length, restaurants]);

  const maxSales = Math.max(1, ...restaurantStats.map((r) => r.collectedSales));

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return restaurantStats.filter(({ restaurant }) => {
      if (statusFilter !== 'all' && restaurant.status !== statusFilter) return false;
      if (
        q &&
        !restaurant.name.toLowerCase().includes(q) &&
        !restaurant.ownerName.toLowerCase().includes(q) &&
        !restaurant.ownerEmail.toLowerCase().includes(q) &&
        !restaurant.slug.toLowerCase().includes(q) &&
        !restaurant.customDomain.domain.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [restaurantStats, search, statusFilter]);

  const domainQueue = useMemo(
    () => restaurants.filter((r) => Boolean(r.customDomain.domain)),
    [restaurants]
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setSubmitting(true);
    try {
      const resp = await fetch('/api/auth/super-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminEmail, password: adminPassword }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        adminToken?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.adminToken) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      onSetAdminToken(data.adminToken);
      setAdminPassword('');
    } catch {
      setAuthError('Unable to reach /api/auth/super-admin.');
    } finally {
      setSubmitting(false);
    }
  };

  if (verifyingSession) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center text-sm text-[#52525B]">
        Verifying Platform Admin session...
      </div>
    );
  }

  if (!adminToken) {
    return (
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="bg-white border border-[#F3D8D8] rounded-3xl p-7 shadow-xl space-y-5">
          <div className="flex items-center gap-3">
            <BrandLogo className="w-12 h-12 drop-shadow-sm" alt="Qarvia logo" />
            <div>
              <h1 className="text-xl font-extrabold text-[#18181B]">
                Platform Super Admin
              </h1>
              <p className="text-xs text-[#52525B]">
                Authenticated access required • Verified against server environment credentials
              </p>
            </div>
          </div>

          {authError && (
            <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
              {authError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="sa-email" className="block text-xs font-bold text-[#18181B]">
                Super Admin Email
              </label>
              <div className="relative mt-1">
                <Mail className="w-4 h-4 text-[#52525B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="sa-email"
                  required
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@keshavbansal.in"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="sa-password" className="block text-xs font-bold text-[#18181B]">
                Super Admin Password
              </label>
              <div className="relative mt-1">
                <Lock className="w-4 h-4 text-[#52525B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="sa-password"
                  required
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Enter SUPER_ADMIN_PASSWORD"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-[#18181B] hover:bg-zinc-800 text-white font-semibold text-sm disabled:opacity-50"
            >
              {submitting ? 'Signing In...' : 'Sign In to Platform Console'}
            </button>
          </form>

          <p className="text-[11px] text-[#52525B] leading-relaxed">
            Credentials are checked server-side against <code className="font-mono">SUPER_ADMIN_EMAIL</code> and{' '}
            <code className="font-mono">SUPER_ADMIN_PASSWORD</code> in <code className="font-mono">.env.local</code> / Vercel Environment Variables.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <section className="bg-[#18181B] text-white rounded-3xl p-6 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <BrandLogo className="w-11 h-11 drop-shadow-md" alt="Qarvia logo" />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                Platform Owner Console
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  cloudDatabaseConnected
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                    : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                }`}
              >
                <Database className="w-3 h-3" aria-hidden="true" />
                {cloudDatabaseConnected ? 'Supabase Postgres Connected' : 'Local Storage Mode'}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              Qarvia — Platform Analytics &amp; Domains
            </h1>
            <p className="text-sm text-zinc-300">
              Monitor all registered restaurants, platform sales (GMV), SaaS MRR, and custom domain DNS verifications.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onResetDemo}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset Demo Data
          </button>
          <button
            type="button"
            onClick={() => onSetAdminToken(null)}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-zinc-200"
          >
            Sign Out Admin
          </button>
        </div>
      </section>

      {/* KPI Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-[#F3D8D8] rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-[#52525B]">
            <span>Restaurants</span>
            <Store className="w-4 h-4 text-[#DC2626]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#18181B]">
            {restaurants.length}
          </div>
          <div className="text-xs text-[#52525B] mt-0.5">
            {totals.activeCount} active • {restaurants.length - totals.activeCount} suspended
          </div>
        </div>

        <div className="bg-white border border-[#F3D8D8] rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-[#52525B]">
            <span>Total Sales (GMV)</span>
            <TrendingUp className="w-4 h-4 text-emerald-700" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-emerald-700">
            {formatMoney(totals.totalSales)}
          </div>
          <div className="text-xs text-[#52525B] mt-0.5">
            +{formatMoney(totals.totalUnpaid)} open tabs
          </div>
        </div>

        <div className="bg-white border border-[#F3D8D8] rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-[#52525B]">
            <span>Total Orders</span>
            <Activity className="w-4 h-4 text-[#DC2626]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#18181B]">
            {totals.totalOrders}
          </div>
          <div className="text-xs text-[#52525B] mt-0.5">
            {payments.length} checkouts recorded
          </div>
        </div>

        <div className="bg-white border border-[#F3D8D8] rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-[#52525B]">
            <span>SaaS MRR</span>
            <BarChart3 className="w-4 h-4 text-[#B45309]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#B45309]">
            {formatMoney(totals.mrr)}/mo
          </div>
          <div className="text-xs text-[#52525B] mt-0.5">Active subscriptions</div>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-white border border-[#F3D8D8] rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-[#52525B]">
            <span>Custom Domains</span>
            <Globe className="w-4 h-4 text-[#DC2626]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#18181B]">
            {totals.verifiedDomains}
          </div>
          <div className="text-xs text-[#52525B] mt-0.5">
            {totals.pendingDomains} pending DNS check
          </div>
        </div>
      </section>

      {/* Sales Breakdown + Domain Control */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-[#F3D8D8] rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[#18181B] flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
              Sales by Restaurant
            </h2>
            <span className="text-xs text-[#52525B]">
              Total Tips: {formatMoney(totals.totalTips)}
            </span>
          </div>

          <div className="space-y-3.5">
            {restaurantStats
              .slice()
              .sort((a, b) => b.collectedSales - a.collectedSales)
              .map(({ restaurant, collectedSales, ordersCount, unpaidTabs }) => {
                const pct = Math.max(4, Math.round((collectedSales / maxSales) * 100));
                return (
                  <div key={restaurant.id} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-bold text-[#18181B] truncate pr-2">
                        {restaurant.name}
                      </span>
                      <span className="font-bold text-[#18181B] shrink-0">
                        {formatMoney(collectedSales, restaurant.currency)}
                        <span className="text-xs font-normal text-[#52525B] ml-1.5">
                          ({ordersCount} orders
                          {unpaidTabs > 0
                            ? ` • +${formatMoney(unpaidTabs, restaurant.currency)} open`
                            : ''}
                          )
                        </span>
                      </span>
                    </div>
                    <div className="w-full h-3 rounded-full bg-[#FEF2F2] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${collectedSales === 0 ? 2 : pct}%`,
                          backgroundColor: restaurant.accentColor,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-[#F3D8D8] rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[#18181B] flex items-center gap-2">
              <Globe className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
              Custom Domain Registry &amp; DNS Control
            </h2>
            <span className="text-xs text-[#52525B]">{domainQueue.length} configured</span>
          </div>

          {domainQueue.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#52525B]">
              No restaurants have requested a custom domain yet.
            </div>
          ) : (
            <div className="space-y-3">
              {domainQueue.map((rest) => (
                <div
                  key={rest.id}
                  className="p-3.5 rounded-xl border border-[#F3D8D8] bg-[#FFFDFB] space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-[#18181B] font-mono">
                        {rest.customDomain.domain}
                      </div>
                      <div className="text-xs text-[#52525B]">
                        {rest.name} • TXT:{' '}
                        <code className="font-mono">{rest.customDomain.verificationToken}</code>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        rest.customDomain.status === 'verified'
                          ? 'bg-emerald-100 text-emerald-800'
                          : rest.customDomain.status === 'pending_dns'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {rest.customDomain.status === 'verified'
                        ? 'Verified & SSL Active'
                        : rest.customDomain.status === 'pending_dns'
                        ? 'Pending DNS'
                        : 'Rejected'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {rest.customDomain.status !== 'verified' && (
                      <button
                        type="button"
                        onClick={() => onUpdateDomainStatus(rest.id, 'verified')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Verify DNS &amp; Activate SSL
                      </button>
                    )}
                    {rest.customDomain.status === 'verified' && (
                      <button
                        type="button"
                        onClick={() => onPreviewCustomDomain(rest.customDomain.domain)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#18181B] hover:bg-zinc-800 text-white text-xs font-semibold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        Test Custom Domain
                      </button>
                    )}
                    {rest.customDomain.status !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => onUpdateDomainStatus(rest.id, 'rejected')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold"
                      >
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        Revoke / Reject
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* All Restaurants Table */}
      <section className="bg-white border border-[#F3D8D8] rounded-2xl overflow-hidden shadow-sm">
        <div className="p-5 border-b border-[#F3D8D8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#18181B]">
              All Registered Restaurants ({filteredRows.length})
            </h2>
            <p className="text-xs text-[#52525B]">
              Inspect sales, hosted links, payment gateways, custom domains, or enter any restaurant’s dashboard.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#52525B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search restaurant, owner, domain..."
                className="pl-9 pr-3 py-2 rounded-xl border border-[#F3D8D8] text-xs w-56"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')
              }
              aria-label="Filter by status"
              className="px-3 py-2 rounded-xl border border-[#F3D8D8] text-xs font-semibold bg-white"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#FFFDFB] text-xs uppercase tracking-wider text-[#52525B] border-b border-[#F3D8D8]">
              <tr>
                <th className="px-4 py-3">Restaurant</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Links / Domain</th>
                <th className="px-4 py-3">Gateways</th>
                <th className="px-4 py-3">Sales (GMV)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3D8D8]/60">
              {filteredRows.map(({ restaurant, collectedSales, ordersCount }) => (
                <tr key={restaurant.id} className="hover:bg-[#FEF2F2]/40">
                  <td className="px-4 py-3">
                    <div className="font-bold text-[#18181B]">{restaurant.name}</div>
                    <div className="text-xs text-[#52525B]">{restaurant.cuisineType}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#18181B]">{restaurant.ownerName}</div>
                    <div className="text-xs text-[#52525B]">{restaurant.ownerEmail}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]">
                      {PLAN_PRICING[restaurant.plan].name}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs font-mono">
                    <div>/r/{restaurant.slug}</div>
                    {restaurant.customDomain.domain && (
                      <div className="text-emerald-700 font-semibold">
                        {restaurant.customDomain.domain} ({restaurant.customDomain.status})
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="flex flex-wrap gap-1">
                      {restaurant.paymentConfig.upiEnabled && (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                          UPI
                        </span>
                      )}
                      {restaurant.paymentConfig.razorpayEnabled && (
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                          Razorpay
                        </span>
                      )}
                      {restaurant.paymentConfig.cashEnabled && (
                        <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 font-semibold">
                          Cash
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-emerald-700">
                      {formatMoney(collectedSales, restaurant.currency)}
                    </div>
                    <div className="text-xs text-[#52525B]">{ordersCount} orders</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-bold capitalize ${
                        restaurant.status === 'active'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {restaurant.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onInspectRestaurant(restaurant)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#18181B] hover:bg-zinc-800 text-white text-xs font-semibold"
                      >
                        Manage
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenStorefront(restaurant.slug)}
                        aria-label={`Open ${restaurant.name} public storefront`}
                        title="Open Public Link"
                        className="p-1.5 rounded-lg border border-[#F3D8D8] text-[#18181B] hover:bg-[#FEF2F2]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSetRestaurantStatus(
                            restaurant.id,
                            restaurant.status === 'active' ? 'suspended' : 'active'
                          )
                        }
                        title={restaurant.status === 'active' ? 'Suspend' : 'Activate'}
                        className="p-1.5 rounded-lg border border-[#F3D8D8] text-[#52525B] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                      >
                        {restaurant.status === 'active' ? (
                          <PauseCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <PlayCircle className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Platform-Wide Transactions Feed */}
      <section className="bg-white border border-[#F3D8D8] rounded-2xl overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-[#F3D8D8] flex items-center gap-2">
          <Receipt className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
          <h2 className="text-lg font-bold text-[#18181B]">
            Platform-Wide Sales Ledger
          </h2>
        </div>

        {payments.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#52525B]">
            No transactions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#FFFDFB] text-xs uppercase tracking-wider text-[#52525B] border-b border-[#F3D8D8]">
                <tr>
                  <th className="px-4 py-3">Receipt</th>
                  <th className="px-4 py-3">Restaurant</th>
                  <th className="px-4 py-3">Table</th>
                  <th className="px-4 py-3">Method / Ref</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3D8D8]/60">
                {payments.map((p) => {
                  const rest = restaurants.find((r) => r.id === p.restaurantId);
                  return (
                    <tr key={p.id} className="hover:bg-[#FEF2F2]/40">
                      <td className="px-4 py-3 font-mono text-xs">{p.id}</td>
                      <td className="px-4 py-3 font-bold text-[#18181B]">
                        {rest?.name ?? p.restaurantId}
                      </td>
                      <td className="px-4 py-3">{p.tableLabel}</td>
                      <td className="px-4 py-3 text-xs">
                        <span className="uppercase font-semibold">{p.method}</span>
                        {p.utr && <div className="font-mono text-[#52525B]">UTR: {p.utr}</div>}
                        {p.razorpayPaymentId && (
                          <div className="font-mono text-[#52525B]">{p.razorpayPaymentId}</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                            p.verificationStatus === 'verified'
                              ? 'bg-emerald-100 text-emerald-800'
                              : p.verificationStatus === 'pending_verification'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {p.verificationStatus.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold text-emerald-700">
                        {formatMoney(p.total, rest?.currency)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#52525B]">
                        {formatRelativeTime(p.paidAt)}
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
