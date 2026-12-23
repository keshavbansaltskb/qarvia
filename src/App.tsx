import { lazy, Suspense, useEffect, useState } from 'react';
import { CloudOff, RefreshCw } from 'lucide-react';
import type { AppRoute, DashboardPage, TableConfig } from './types';
import { BrandLogo } from './components/BrandLogo';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DashboardSkeleton } from './components/Skeleton';
import { Toaster } from './components/Toaster';
import { UpgradeDialog } from './components/UpgradeDialog';
import { GuestTablePage } from './guest/GuestTablePage';
import { useRestaurantStore, type Workspace } from './store/useRestaurantStore';
import { onRestaurantDomain, parseLocationRoute, PUBLIC_SITE } from './routes';
import { screens } from './screens';
import { getAdminLoginUrl, isAdminHostname } from './utils/admin';
import { tableTokenMatches } from './utils/security';

// Each screen is its own download, so nobody waits for one they did not open.
const RestaurantDashboard = lazy(screens.dashboard);
const StaffBoard = lazy(screens.staff);
const AdminConsole = lazy(screens.admin);
const MainWebsite = lazy(screens.home);
const LegalPage = lazy(screens.legal);
const AuthPortal = lazy(screens.auth);

function routeToPath(next: AppRoute): string {
  switch (next.view) {
    case 'home':
      return '/';
    case 'legal':
      return `/${next.doc}`;
    case 'auth':
      return next.mode === 'signup' ? '/signup' : '/login';
    case 'staff':
      return '/staff';
    case 'super-admin': {
      const section = next.section && next.section !== 'overview' ? `/${next.section}` : '';
      return isAdminHostname() ? section || '/' : `/admin${section}`;
    }
    case 'dashboard': {
      if (!next.slug) return '/dashboard';
      const base = `/dashboard/${encodeURIComponent(next.slug)}`;
      return next.page && next.page !== 'overview' ? `${base}/${next.page}` : base;
    }
    case 'storefront': {
      const query = next.tableToken ? `?k=${encodeURIComponent(next.tableToken)}` : '';
      const table = next.tableId ? encodeURIComponent(next.tableId) : '';
      if (next.customDomain) {
        if (window.location.hostname.toLowerCase() === next.customDomain.toLowerCase()) {
          return table ? `/table/${table}${query}` : '/';
        }
        return `/domain/${encodeURIComponent(next.customDomain)}${table ? `/${table}${query}` : ''}`;
      }
      return `/r/${encodeURIComponent(next.slug ?? '')}${table ? `/${table}${query}` : ''}`;
    }
  }
}

export function App() {
  const store = useRestaurantStore();
  const [route, setRoute] = useState<AppRoute>(parseLocationRoute);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const onChange = () => setRoute(parseLocationRoute());
    window.addEventListener('popstate', onChange);
    window.addEventListener('hashchange', onChange);
    return () => {
      window.removeEventListener('popstate', onChange);
      window.removeEventListener('hashchange', onChange);
    };
  }, []);

  const navigate = (next: AppRoute) => {
    // On the admin subdomain, "home" is the console, never the public website.
    const resolved: AppRoute =
      isAdminHostname() && next.view === 'home' ? { view: 'super-admin', section: 'overview' } : next;
    const path = routeToPath(resolved);
    if (window.location.pathname + window.location.search + window.location.hash !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(resolved);
    window.scrollTo({ top: 0 });
  };

  const { cloud } = store;
  const own = cloud?.restaurant;

  const tryDemo = () => navigate({ view: 'dashboard', slug: store.startDemo().slug });

  /**
   * A slug in the address bar never unlocks anything: it can only pick between
   * the signed-in owner's restaurant and ones stored in this very browser.
   */
  const dashboardWorkspace = (slug?: string): Workspace | null => {
    if (!slug || own?.slug === slug || own?.id === slug) return cloud;
    return store.localWorkspace(slug) ?? cloud;
  };

  const localStorefront = (slug?: string, tableId?: string, tableToken?: string): Workspace | null => {
    if (!slug || own?.slug === slug) return null;
    const found = store.localWorkspace(slug);
    if (!found) return null;
    // An old copy in this browser must not hide the real restaurant.
    return found.restaurant.isDemo || !tableId || tableTokenMatches(found.restaurant.tables, tableId, tableToken)
      ? found
      : null;
  };

  const openTable = (workspace: Workspace, table: TableConfig | undefined, domain?: string) =>
    navigate({
      view: 'storefront',
      ...(domain ? { customDomain: domain } : { slug: workspace.restaurant.slug }),
      tableId: table?.id,
      tableToken: table?.accessToken,
    });

  const title =
    route.view === 'super-admin'
      ? 'Admin | Qarvia'
      : route.view === 'legal'
        ? route.doc === 'privacy' ? 'Privacy Policy | Qarvia' : 'Terms of Service | Qarvia'
        : route.view === 'dashboard'
        ? 'Dashboard | Qarvia'
        : route.view === 'staff'
          ? 'Staff board | Qarvia'
          : route.view === 'auth'
            ? 'Sign in | Qarvia'
            : route.view === 'storefront'
              ? 'Menu'
              : 'Qarvia | QR menu, table orders and waiter calls for restaurants';
  useEffect(() => {
    document.title = title;
  }, [title]);

  const auth = (mode: 'signup' | 'login') => (
    <AuthPortal
      key={mode}
      initialMode={mode}
      browserOnly={store.browserOnlyRestaurants}
      onRegister={store.register}
      onSignIn={store.signIn}
      onTryDemo={tryDemo}
      onModeChange={(next) => navigate({ view: 'auth', mode: next })}
      onDone={(slug) => navigate({ view: 'dashboard', slug })}
    />
  );

  const renderDashboard = (page: DashboardPage, slug?: string) => {
    const workspace = dashboardWorkspace(slug);
    if (workspace) {
      const { restaurant } = workspace;
      return (
        <RestaurantDashboard
          key={restaurant.id}
          workspace={workspace}
          actions={store.actions}
          activePage={page}
          browserOnly={workspace !== cloud && !restaurant.isDemo}
          onNavigatePage={(next) => navigate({ view: 'dashboard', slug: restaurant.slug, page: next })}
          onOpenTable={(table, domain) => openTable(workspace, table, domain)}
          onSignup={() => navigate({ view: 'auth', mode: 'signup' })}
          onLeave={() => {
            if (restaurant.isDemo) store.removeDemo();
            else if (workspace === cloud) store.signOut();
            navigate(restaurant.isDemo ? { view: 'home' } : { view: 'auth', mode: 'login' });
          }}
        />
      );
    }
    if (store.status === 'loading') return <DashboardSkeleton />;
    if (store.status === 'error') {
      return (
        <div className="grid min-h-[80vh] place-items-center px-5 text-center">
          <div className="max-w-sm space-y-3">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-ink text-ember">
              <CloudOff className="h-7 w-7" aria-hidden="true" />
            </span>
            <h1 className="text-2xl font-bold">Your dashboard didn’t load</h1>
            <p className="text-slate">Your data is safe. Check your connection and try again.</p>
            <div className="flex justify-center gap-2">
              <button type="button" className="m-btn" onClick={() => void store.refresh()}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again
              </button>
              <button
                type="button"
                className="m-ghost"
                onClick={() => setLeaving(true)}
              >
                Log out
              </button>
            </div>
          </div>
        </div>
      );
    }
    return auth('login');
  };

  const showNav =
    route.view === 'home' ||
    route.view === 'auth' ||
    route.view === 'legal' ||
    (route.view === 'dashboard' && store.status === 'signed_out' && !dashboardWorkspace(route.slug));

  return (
    <div className="min-h-screen bg-paper text-ink">
      {showNav && (
        <nav aria-label="Main" className="sticky top-0 z-40 border-b border-line bg-paper/95 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <button type="button" onClick={() => navigate({ view: 'home' })} className="flex items-center gap-2.5">
              <BrandLogo className="h-9 w-9" />
              <span className="text-xl font-extrabold tracking-tight" style={{ fontFamily: 'var(--font-display)' }}>
                Qarvia
              </span>
            </button>
            {route.view === 'home' && (
              <div className="hidden items-center gap-7 text-sm font-semibold text-slate md:flex">
                <a href="#how" className="hover:text-ink">How it works</a>
                <a href="#designs" className="hover:text-ink">Menu designs</a>
                <a href="#roles" className="hover:text-ink">Who uses it</a>
                <a href="#pricing" className="hover:text-ink">Pricing</a>
                <a href="#faq" className="hover:text-ink">Questions</a>
              </div>
            )}
            <div className="flex items-center gap-2">
              {own ? (
                <button type="button" className="m-btn" onClick={() => navigate({ view: 'dashboard', slug: own.slug })}>
                  Open dashboard
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="min-h-11 px-3 text-sm font-bold hover:text-rust"
                    onClick={() => navigate({ view: 'auth', mode: 'login' })}
                  >
                    Log in
                  </button>
                  <button type="button" className="m-btn" onClick={() => navigate({ view: 'auth', mode: 'signup' })}>
                    Start free
                  </button>
                </>
              )}
            </div>
          </div>
        </nav>
      )}

      <Suspense fallback={<DashboardSkeleton />}>
        {route.view === 'home' && (
          <MainWebsite
            ownName={own?.name}
            onStart={() =>
              own ? navigate({ view: 'dashboard', slug: own.slug }) : navigate({ view: 'auth', mode: 'signup' })
            }
            onLogin={() => navigate({ view: 'auth', mode: 'login' })}
            onTryDemo={tryDemo}
            onLegal={(doc) => navigate({ view: 'legal', doc })}
            onAdmin={() => {
              const url = getAdminLoginUrl();
              if (url.startsWith(`${window.location.origin}/`)) navigate({ view: 'super-admin' });
              else window.location.assign(url);
            }}
          />
        )}
        {route.view === 'legal' && <LegalPage doc={route.doc} onOpen={(doc) => navigate({ view: 'legal', doc })} />}
        {route.view === 'auth' && auth(route.mode)}
        {route.view === 'staff' && <StaffBoard />}
        {route.view === 'dashboard' && renderDashboard(route.page ?? 'overview', route.slug)}
        {route.view === 'storefront' && (
          <GuestTablePage
            slug={route.slug}
            customDomain={route.customDomain}
            tableId={route.tableId}
            tableToken={route.tableToken}
            local={localStorefront(route.slug, route.tableId, route.tableToken)}
            localGuest={store.localGuest}
            onExit={() => {
              if (onRestaurantDomain) window.location.assign(PUBLIC_SITE);
              else navigate({ view: 'home' });
            }}
          />
        )}
        {route.view === 'super-admin' && (
          <AdminConsole
            section={route.section ?? 'overview'}
            onSection={(section) => navigate({ view: 'super-admin', section })}
          />
        )}
      </Suspense>
      <ConfirmDialog
        open={leaving}
        title="Log out?"
        description="You will need to sign in again to see your restaurant."
        confirmLabel="Log out"
        cancelLabel="Stay signed in"
        onCancel={() => setLeaving(false)}
        onConfirm={() => {
          setLeaving(false);
          store.signOut();
          navigate({ view: 'auth', mode: 'login' });
        }}
      />
      <UpgradeDialog restaurant={own} />
      <Toaster />
    </div>
  );
}

export default App;
