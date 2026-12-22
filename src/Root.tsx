import { lazy, Suspense, useEffect, useState } from 'react';
import { DashboardSkeleton } from './components/Skeleton';
import { Toaster } from './components/Toaster';
import { GuestTablePage } from './guest/GuestTablePage';
import { onRestaurantDomain, parseLocationRoute, PUBLIC_SITE } from './routes';
import { screens } from './screens';

const App = lazy(screens.app);

/** Only the demo, and restaurants from before accounts, live in the browser. */
function hasLocalRestaurants(): boolean {
  try {
    const saved = JSON.parse(localStorage.getItem('qarvia_saas_v3') ?? 'null') as { restaurants?: unknown[] } | null;
    return Boolean(saved?.restaurants?.length);
  } catch {
    return false;
  }
}

/**
 * A guest who scanned a QR code gets the menu straight from the first download.
 * Everyone else gets the full app.
 */
export function Root() {
  const [guest, setGuest] = useState(() => {
    const route = parseLocationRoute();
    return route.view === 'storefront' && !hasLocalRestaurants() ? route : null;
  });

  useEffect(() => {
    if (!guest) return;
    document.title = 'Menu';
    const leave = () => setGuest(null);
    window.addEventListener('popstate', leave);
    return () => window.removeEventListener('popstate', leave);
  }, [guest]);

  if (!guest) {
    return (
      <Suspense fallback={<DashboardSkeleton />}>
        <App />
      </Suspense>
    );
  }
  return (
    <div className="min-h-screen bg-paper text-ink">
      <GuestTablePage
        slug={guest.slug}
        customDomain={guest.customDomain}
        tableId={guest.tableId}
        tableToken={guest.tableToken}
        local={null}
        localGuest={null}
        onExit={() => {
          if (onRestaurantDomain) {
            window.location.assign(PUBLIC_SITE);
            return;
          }
          window.history.pushState({}, '', '/');
          setGuest(null);
        }}
      />
      <Toaster />
    </div>
  );
}
