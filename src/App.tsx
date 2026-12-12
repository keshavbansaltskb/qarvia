import { useEffect, useState } from 'react';
import { Play, Sparkles, Store, UserPlus, X } from 'lucide-react';
import type { AppRoute, DashboardPage, PlanTier } from './types';
import { DASHBOARD_PAGES } from './types';
import { useRestaurantStore } from './store/useRestaurantStore';
import { getAdminLoginUrl, isAdminHostname, parseAdminSection } from './utils/admin';
import { BrandLogo } from './components/BrandLogo';
import { MainWebsite } from './components/MainWebsite';
import { AuthPortal } from './components/AuthPortal';
import { RestaurantDashboard } from './components/RestaurantDashboard';
import { GuestTablePage } from './components/GuestTablePage';
import { SuperAdminConsole } from './components/SuperAdminConsole';

function parseLocationRoute(): AppRoute {
  if (typeof window === 'undefined') return { view: 'home' };

  // Support clean pathname routing (for Vercel / resturant.keshavbansal.in)
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash.replace(/^#/, '');
  const searchToken = new URLSearchParams(window.location.search).get('k') ?? undefined;

  const raw = pathname !== '/' ? pathname : hash;
  const parts = raw.split('/').filter(Boolean);

  // The dedicated admin subdomain always opens the admin console. Admin section
  // paths (e.g. /restaurants) are deep-linkable; other paths still resolve
  // normally so "Manage" can open an owner dashboard from the admin host.
  if (isAdminHostname()) {
    const adminSection = parseAdminSection(parts[0]);
    if (parts.length === 0 || adminSection) {
      return { view: 'super-admin', section: adminSection ?? 'overview' };
    }
  }

  if (parts[0] === 'signup') return { view: 'auth', mode: 'signup' };
  if (parts[0] === 'login') return { view: 'auth', mode: 'login' };
  if (parts[0] === 'admin') {
    return {
      view: 'super-admin',
      section: parseAdminSection(parts[1]) ?? 'overview',
    };
  }
  if (parts[0] === 'super-admin') {
    return {
      view: 'super-admin',
      section: parseAdminSection(parts[1]) ?? 'overview',
    };
  }
  if (parts[0] === 'dashboard') {
    const page = parts[2] as DashboardPage | undefined;
    return {
      view: 'dashboard',
      slug: parts[1] ? decodeURIComponent(parts[1]) : undefined,
      page: page && DASHBOARD_PAGES.includes(page) ? page : undefined,
    };
  }
  if ((parts[0] === 'r' || parts[0] === 'menu') && parts[1]) {
    return {
      view: 'storefront',
      slug: decodeURIComponent(parts[1]),
      tableId: parts[2] ? decodeURIComponent(parts[2]) : undefined,
      tableToken: searchToken,
    };
  }
  if (parts[0] === 'domain' && parts[1]) {
    return {
      view: 'storefront',
      customDomain: decodeURIComponent(parts[1]),
      tableId: parts[2] ? decodeURIComponent(parts[2]) : undefined,
      tableToken: searchToken,
    };
  }
  if (parts[0] === 'table' && parts[1]) {
    return {
      view: 'storefront',
      customDomain: window.location.hostname,
      tableId: decodeURIComponent(parts[1]),
      tableToken: searchToken,
    };
  }

  return { view: 'home' };
}

function routeToPath(next: AppRoute): string {
  if (next.view === 'home') return '/';
  if (next.view === 'auth') return next.mode === 'signup' ? '/signup' : '/login';
  if (next.view === 'super-admin') {
    if (isAdminHostname()) {
      return next.section && next.section !== 'overview' ? `/${next.section}` : '/';
    }
    return next.section && next.section !== 'overview'
      ? `/admin/${next.section}`
      : '/admin';
  }
  if (next.view === 'dashboard') {
    if (!next.slug) return '/dashboard';
    const base = `/dashboard/${encodeURIComponent(next.slug)}`;
    return next.page && next.page !== 'overview' ? `${base}/${next.page}` : base;
  }
  if (next.view === 'storefront') {
    const tokenQuery = next.tableToken
      ? `?k=${encodeURIComponent(next.tableToken)}`
      : '';
    if (next.customDomain) {
      const d = encodeURIComponent(next.customDomain);
      const onCustomHost =
        typeof window !== 'undefined' &&
        window.location.hostname.toLowerCase() ===
          next.customDomain.toLowerCase();
      if (onCustomHost) {
        return next.tableId
          ? `/table/${encodeURIComponent(next.tableId)}${tokenQuery}`
          : '/';
      }
      return next.tableId
        ? `/domain/${d}/${encodeURIComponent(next.tableId)}${tokenQuery}`
        : `/domain/${d}`;
    }
    if (next.slug) {
      const s = encodeURIComponent(next.slug);
      return next.tableId
        ? `/r/${s}/${encodeURIComponent(next.tableId)}${tokenQuery}`
        : `/r/${s}`;
    }
  }
  return '/';
}

export function App() {
  const store = useRestaurantStore();
  const [route, setRoute] = useState<AppRoute>(() => parseLocationRoute());
  const [signupPlan, setSignupPlan] = useState<PlanTier>('starter');

  // Auto-detect if deployed/visited directly on a restaurant's verified custom domain hostname
  const hostnameCustomRestaurant =
    typeof window !== 'undefined'
      ? store.restaurants.find(
          (r) =>
            r.customDomain.status === 'verified' &&
            r.customDomain.domain.toLowerCase() === window.location.hostname.toLowerCase()
        )
      : undefined;

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseLocationRoute());
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, []);

  const navigate = (next: AppRoute) => {
    // On the admin subdomain, "home" is always the admin console (never the
    // public marketing site). This keeps the logo and storefront links sane.
    const resolved: AppRoute =
      isAdminHostname() && next.view === 'home'
        ? { view: 'super-admin', section: 'overview' }
        : next;
    const targetPath = routeToPath(resolved);
    if (window.location.pathname + window.location.hash !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(resolved);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTryDemo = () => {
    const demo = store.startDemo();
    navigate({ view: 'dashboard', slug: demo.slug });
  };

  const scrollToLandingSection = (sectionId: string) => {
    if (route.view !== 'home') {
      navigate({ view: 'home' });
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const loggedInRestaurant = store.restaurants.find(
    (r) => r.id === store.session.ownerRestaurantId
  );

  const routeDashboardTarget =
    route.view === 'dashboard' && route.slug
      ? store.restaurants.find((r) => r.slug === route.slug || r.id === route.slug)
      : undefined;

  // A slug in the address bar must never unlock an owner dashboard by itself.
  // Only the signed-in owner, a platform admin or the local demo may open it.
  const dashboardRestaurant =
    route.view === 'dashboard'
      ? route.slug
        ? routeDashboardTarget &&
          (routeDashboardTarget.isDemo ||
            routeDashboardTarget.id === loggedInRestaurant?.id ||
            Boolean(store.session.superAdminToken))
          ? routeDashboardTarget
          : undefined
        : loggedInRestaurant
      : loggedInRestaurant;

  const storefrontRestaurant = (() => {
    if (hostnameCustomRestaurant && route.view === 'home') {
      return hostnameCustomRestaurant;
    }
    if (route.view !== 'storefront') return undefined;
    if (route.customDomain) {
      return store.restaurants.find(
        (r) =>
          r.customDomain.domain.toLowerCase() === route.customDomain!.toLowerCase() &&
          r.customDomain.status === 'verified'
      );
    }
    if (route.slug) {
      return store.restaurants.find(
        (r) => r.slug === route.slug || r.id === route.slug
      );
    }
    return undefined;
  })();

  const isPublicStorefront = Boolean(
    storefrontRestaurant || route.view === 'storefront' || hostnameCustomRestaurant
  );

  const openWaiterCallsCount = loggedInRestaurant
    ? store.waiterCalls.filter(
        (c) => c.restaurantId === loggedInRestaurant.id && c.status !== 'resolved'
      ).length
    : 0;

  // Demo workspaces are local-only and must never surface in the platform admin.
  const adminRestaurants = store.restaurants.filter((r) => !r.isDemo);
  const adminRestaurantIds = new Set(adminRestaurants.map((r) => r.id));
  const adminOrders = store.orders.filter((o) => adminRestaurantIds.has(o.restaurantId));
  const adminCalls = store.waiterCalls.filter((c) => adminRestaurantIds.has(c.restaurantId));
  const adminPayments = store.payments.filter((p) => adminRestaurantIds.has(p.restaurantId));

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFDFB] text-[#18181B]">
      {/* Show SaaS Platform Navbar ONLY on platform pages, NOT on customer QR storefronts or the admin console */}
      {!isPublicStorefront && route.view !== 'super-admin' && route.view !== 'dashboard' && (
        <nav
          aria-label="Primary navigation"
          className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#F3D8D8] no-print"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => navigate({ view: 'home' })}
              className="inline-flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] rounded-xl px-1"
            >
              <BrandLogo className="w-9 h-9 drop-shadow-sm" />
              <div className="whitespace-nowrap">
                <span className="font-bold text-lg text-[#18181B] block leading-none tracking-tight">
                  Qarvia
                </span>
                <span className="text-[11px] text-[#52525B] font-medium">
                  Smart Dining Platform
                </span>
              </div>
            </button>

            {/* Clean SaaS Landing Links */}
            <div className="hidden md:flex items-center gap-6 text-sm font-semibold text-[#52525B]">
              <button
                type="button"
                onClick={() => scrollToLandingSection('features')}
                className="hover:text-[#18181B] transition-colors"
              >
                Features
              </button>
              <button
                type="button"
                onClick={() => scrollToLandingSection('pricing')}
                className="hover:text-[#18181B] transition-colors"
              >
                Pricing
              </button>
              <button
                type="button"
                onClick={handleTryDemo}
                className="hover:text-[#18181B] transition-colors"
              >
                Live Demo
              </button>
            </div>

            <div className="flex items-center gap-2">
              {loggedInRestaurant ? (
                <button
                  type="button"
                  onClick={() =>
                    navigate({ view: 'dashboard', slug: loggedInRestaurant.slug })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap text-[#18181B] hover:bg-[#FEF2F2] border border-[#F3D8D8]"
                >
                  <Store className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">{loggedInRestaurant.name}</span>
                  <span className="sm:hidden">Dashboard</span>
                  {openWaiterCallsCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#DC2626] text-white">
                      {openWaiterCallsCount}
                    </span>
                  )}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => navigate({ view: 'auth', mode: 'login' })}
                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                      route.view === 'auth' && route.mode === 'login'
                        ? 'bg-[#18181B] text-white'
                        : 'text-[#18181B] hover:bg-[#FEF2F2] border border-[#F3D8D8]'
                    }`}
                  >
                    Owner Login
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSignupPlan('starter');
                      navigate({ view: 'auth', mode: 'signup' });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shadow-sm"
                  >
                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    Start Free
                  </button>
                </>
              )}
            </div>
          </div>
        </nav>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {route.view === 'home' && !hostnameCustomRestaurant && (
          <MainWebsite
            loggedInRestaurant={loggedInRestaurant}
            onGoSignup={(plan) => {
              if (plan) setSignupPlan(plan);
              navigate({ view: 'auth', mode: 'signup' });
            }}
            onGoLogin={() => navigate({ view: 'auth', mode: 'login' })}
            onGoDashboard={(slug) => navigate({ view: 'dashboard', slug })}
            onGoSuperAdmin={() => {
              const adminUrl = getAdminLoginUrl();
              if (adminUrl.startsWith(`${window.location.origin}/`)) {
                navigate({ view: 'super-admin', section: 'overview' });
                return;
              }
              window.location.assign(adminUrl);
            }}
            onTryDemo={handleTryDemo}
          />
        )}

        {route.view === 'auth' && (
          <AuthPortal
            key={route.mode}
            initialMode={route.mode}
            initialPlan={signupPlan}
            onRegister={store.registerRestaurant}
            onLogin={store.loginOwner}
            onTryDemo={handleTryDemo}
            onSuccessNavigate={(r) =>
              navigate({ view: 'dashboard', slug: r.slug })
            }
          />
        )}

        {route.view === 'dashboard' && (
          <>
            {dashboardRestaurant?.isDemo && (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
                <div className="rounded-2xl bg-[#18181B] text-white px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
                  <div className="flex items-start sm:items-center gap-2.5">
                    <span className="p-1.5 rounded-lg bg-white/10 text-amber-300">
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div>
                      <div className="text-sm font-bold">Interactive demo workspace</div>
                      <p className="text-[11px] text-zinc-400">
                        Randomized data, saved only in this browser. Nothing here touches your live restaurant.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        navigate({
                          view: 'storefront',
                          slug: dashboardRestaurant.slug,
                          tableId: dashboardRestaurant.tables[0]?.id,
                          tableToken: dashboardRestaurant.tables[0]?.accessToken,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold"
                    >
                      <Play className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                      Open guest menu
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        store.removeDemo();
                        navigate({ view: 'home' });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white text-[#18181B] hover:bg-zinc-100 text-xs font-semibold"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      Exit demo
                    </button>
                  </div>
                </div>
              </div>
            )}

            {dashboardRestaurant ? (
              <RestaurantDashboard
                key={dashboardRestaurant.id}
                restaurant={dashboardRestaurant}
                orders={store.orders}
                waiterCalls={store.waiterCalls}
                payments={store.payments}
                activePage={route.view === 'dashboard' ? route.page ?? 'overview' : 'overview'}
                onNavigatePage={(page) =>
                  navigate({
                    view: 'dashboard',
                    slug: dashboardRestaurant.slug,
                    page,
                  })
                }
                onLogout={() => {
                  store.logoutOwner();
                  navigate({ view: 'auth', mode: 'login' });
                }}
                onUpdateSettings={store.updateRestaurantSettings}
                onUpdatePaymentConfig={store.updatePaymentConfig}
                onVerifyPaymentRecord={store.verifyPaymentRecord}
                onSetCustomDomain={store.setCustomDomain}
                onAddMenuItem={store.addMenuItem}
                onImportMenuItems={store.importMenuItems}
                onUpdateMenuItem={store.updateMenuItem}
                onDeleteMenuItem={store.deleteMenuItem}
                onAddCategory={store.addCategory}
                onRenameCategory={store.renameCategory}
                onDeleteCategory={store.deleteCategory}
                onAddTable={store.addTable}
                onDeleteTable={store.deleteTable}
                onAdvanceOrderStatus={store.advanceOrderStatus}
                onUpdateWaiterCallStatus={store.updateWaiterCallStatus}
                onOpenStorefront={(slug, tableId, tableToken) => {
                  const target = store.restaurants.find((r) => r.slug === slug);
                  const selected = tableId
                    ? target?.tables.find((t) => t.id === tableId)
                    : target?.tables[0];
                  navigate({
                    view: 'storefront',
                    slug,
                    tableId: tableId ?? selected?.id,
                    tableToken: tableToken ?? selected?.accessToken,
                  });
                }}
                onPreviewCustomDomain={(domain, tableId, tableToken) => {
                  const target = store.restaurants.find(
                    (r) =>
                      r.customDomain.domain.toLowerCase() === domain.toLowerCase() &&
                      r.customDomain.status === 'verified'
                  );
                  const selected = tableId
                    ? target?.tables.find((t) => t.id === tableId)
                    : target?.tables[0];
                  navigate({
                    view: 'storefront',
                    customDomain: domain,
                    tableId: tableId ?? selected?.id,
                    tableToken: tableToken ?? selected?.accessToken,
                  });
                }}
              />
            ) : (
              <AuthPortal
                initialMode="login"
                initialPlan={signupPlan}
                onRegister={store.registerRestaurant}
                onLogin={store.loginOwner}
                onTryDemo={handleTryDemo}
                onSuccessNavigate={(r) =>
                  navigate({ view: 'dashboard', slug: r.slug })
                }
              />
            )}
          </>
        )}

        {(route.view === 'storefront' || hostnameCustomRestaurant) &&
          (storefrontRestaurant ? (
            <GuestTablePage
              restaurant={storefrontRestaurant}
              tableId={route.view === 'storefront' ? route.tableId : undefined}
              tableToken={route.view === 'storefront' ? route.tableToken : undefined}
              servedViaCustomDomain={
                hostnameCustomRestaurant
                  ? hostnameCustomRestaurant.customDomain.domain
                  : route.view === 'storefront' && route.customDomain
                  ? storefrontRestaurant.customDomain.domain
                  : undefined
              }
              cloudConnected={store.cloudDatabaseConnected}
              cloudStatusKnown={store.cloudStatusKnown}
              localOrders={store.orders}
              localWaiterCalls={store.waiterCalls}
              localPayments={store.payments}
              onExit={() => navigate({ view: 'home' })}
              onPlaceOrder={store.placeOrder}
              onCallWaiter={store.callWaiter}
              onCancelOrder={store.cancelOrder}
              onCompletePayment={store.completeTablePayment}
            />
          ) : (
            <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
              <div className="bg-white border border-[#F3D8D8] rounded-3xl p-8 shadow-sm space-y-3">
                <h1 className="text-xl font-bold text-[#18181B]">
                  Restaurant Link or Custom Domain Not Found
                </h1>
                <p className="text-sm text-[#52525B]">
                  This restaurant link doesn’t exist yet, or its custom domain is still pending DNS verification.
                </p>
                <button
                  type="button"
                  onClick={() => navigate({ view: 'home' })}
                  className="px-5 py-2.5 rounded-xl bg-[#DC2626] text-white text-sm font-semibold"
                >
                  Back to Home
                </button>
              </div>
            </div>
          ))}

        {route.view === 'super-admin' && (
          <SuperAdminConsole
            adminToken={store.session.superAdminToken}
            activeSection={route.section ?? 'overview'}
            onSectionChange={(section) =>
              navigate({ view: 'super-admin', section })
            }
            cloudDatabaseConnected={store.cloudDatabaseConnected}
            restaurants={adminRestaurants}
            orders={adminOrders}
            waiterCalls={adminCalls}
            payments={adminPayments}
            onSetAdminToken={store.setSuperAdminToken}
            onUpdateDomainStatus={store.updateDomainStatus}
            onSetRestaurantStatus={store.setRestaurantStatus}
            onInspectRestaurant={(r) => {
              store.loginOwnerQuick(r.id);
              navigate({ view: 'dashboard', slug: r.slug });
            }}
            onOpenStorefront={(slug) => {
              const target = store.restaurants.find((r) => r.slug === slug);
              const table = target?.tables[0];
              navigate({
                view: 'storefront',
                slug,
                tableId: table?.id,
                tableToken: table?.accessToken,
              });
            }}
            onPreviewCustomDomain={(domain) => {
              const target = store.restaurants.find(
                (r) =>
                  r.customDomain.domain.toLowerCase() === domain.toLowerCase() &&
                  r.customDomain.status === 'verified'
              );
              const table = target?.tables[0];
              navigate({
                view: 'storefront',
                customDomain: domain,
                tableId: table?.id,
                tableToken: table?.accessToken,
              });
            }}
            onVerifyPaymentRecord={store.verifyPaymentRecord}
            onUpdateWaiterCallStatus={store.updateWaiterCallStatus}
          />
        )}
      </main>
    </div>
  );
}

export default App;
