import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Copy,
  CreditCard,
  ExternalLink,
  Globe,
  HardDrive,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  Palette,
  QrCode,
  Receipt,
  Settings,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { DashboardPage, TableConfig } from '../types';
import type { Workspace, WorkspaceActions } from '../store/useRestaurantStore';
import { PLAN_NAMES } from '../data/plans';
import { useArrivals } from '../utils/arrivals';
import { buildPublicStorefrontUrl } from '../utils/qr';
import { toast } from '../utils/toast';
import { openUpgrade } from '../utils/upgrade';
import { BrandLogo } from './BrandLogo';
import { ConfirmDialog } from './ConfirmDialog';
import { DesignPage } from './dashboard/DesignPage';
import { DomainPage } from './dashboard/DomainPage';
import { MenuPage } from './dashboard/MenuPage';
import { OverviewPage } from './dashboard/OverviewPage';
import { PaymentsPage } from './dashboard/PaymentsPage';
import { SalesPage } from './dashboard/SalesPage';
import { SettingsPage } from './dashboard/SettingsPage';
import { StaffPage } from './dashboard/StaffPage';
import { TablesPage } from './dashboard/TablesPage';
import { NoticeBell } from './dashboard/NoticeBell';
import { ServiceBoard } from './ServiceBoard';

interface RestaurantDashboardProps {
  workspace: Workspace;
  actions: WorkspaceActions;
  activePage: DashboardPage;
  /** An old restaurant that was never saved on the server. */
  browserOnly: boolean;
  onNavigatePage: (page: DashboardPage) => void;
  onOpenTable: (table: TableConfig | undefined, domain?: string) => void;
  onSignup: () => void;
  onLeave: () => void;
}

const PAGES: { id: DashboardPage; label: string; text: string; icon: typeof QrCode }[] = [
  { id: 'overview', label: 'Today', text: 'How the day is going.', icon: LayoutDashboard },
  { id: 'orders', label: 'Orders', text: 'Run the kitchen and answer the tables.', icon: BellRing },
  { id: 'tables', label: 'Tables', text: 'Print QR codes and close bills.', icon: QrCode },
  { id: 'menu', label: 'Menu', text: 'Changes reach every table at once.', icon: UtensilsCrossed },
  { id: 'design', label: 'Menu design', text: 'Choose how the menu looks on your guests’ phones.', icon: Palette },
  { id: 'staff', label: 'Staff', text: 'Give your kitchen and waiters their own screen.', icon: Users },
  { id: 'sales', label: 'Payments', text: 'Confirm what guests have paid.', icon: Receipt },
  { id: 'gateways', label: 'Ways to pay', text: 'Decide how guests can pay you.', icon: CreditCard },
  { id: 'domain', label: 'Your domain', text: 'Show the menu on your own web address.', icon: Globe },
  { id: 'settings', label: 'Settings', text: 'Your restaurant’s details and plan.', icon: Settings },
];

export function RestaurantDashboard({
  workspace,
  actions,
  activePage,
  browserOnly,
  onNavigatePage,
  onOpenTable,
  onSignup,
  onLeave,
}: RestaurantDashboardProps) {
  const { restaurant, orders, waiterCalls, payments } = workspace;
  const [navOpen, setNavOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const { sound, toggleSound } = useArrivals(orders, waiterCalls, workspace.notices);
  const bell = (dark: boolean) => (
    <NoticeBell
      dark={dark}
      notices={workspace.notices}
      sound={sound}
      onToggleSound={toggleSound}
      onRead={() => void actions.readNotices()}
    />
  );

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setNavOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [navOpen]);

  const badges = useMemo<Partial<Record<DashboardPage, number>>>(
    () => ({
      orders:
        orders.filter((o) => o.status !== 'served').length +
        waiterCalls.filter((c) => c.status !== 'resolved').length,
      sales: payments.filter((p) => p.verificationStatus === 'pending_verification').length,
    }),
    [orders, waiterCalls, payments]
  );

  const page = PAGES.find((p) => p.id === activePage) ?? PAGES[0];
  const publicUrl = buildPublicStorefrontUrl(window.location.origin, restaurant, undefined, false);

  const nav = (
    <>
      <div className="flex items-center gap-3 px-2">
        <BrandLogo className="h-10 w-10 shrink-0" />
        <div className="min-w-0">
          <div className="truncate font-bold">{restaurant.name}</div>
          <div className="text-sm text-white/70">{PLAN_NAMES[restaurant.plan]}</div>
        </div>
      </div>
      <nav aria-label="Dashboard" className="mt-6 flex-1 space-y-0.5 overflow-y-auto">
        {PAGES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={activePage === id ? 'page' : undefined}
            onClick={() => {
              onNavigatePage(id);
              setNavOpen(false);
            }}
            className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold transition-colors ${
              activePage === id ? 'bg-ember text-ink' : 'text-white/80 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <span className="flex-1">{label}</span>
            {badges[id] ? (
              <span
                className={`min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs font-bold ${
                  activePage === id ? 'bg-ink text-white' : 'bg-ember text-ink'
                }`}
              >
                {badges[id]}
              </span>
            ) : null}
          </button>
        ))}
      </nav>
      <div className="mt-4 space-y-1 border-t border-white/15 pt-4">
        {restaurant.plan === 'starter' && !restaurant.isDemo && (
          <button
            type="button"
            onClick={() => openUpgrade()}
            className="min-h-11 w-full rounded-xl border border-ember/60 px-3 text-sm font-bold text-ember hover:bg-white/5"
          >
            Upgrade
          </button>
        )}
        <button
          type="button"
          onClick={() => (browserOnly ? onLeave() : setLeaving(true))}
          className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-white/80 hover:bg-white/10"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          {restaurant.isDemo ? 'Leave the demo' : browserOnly ? 'Close' : 'Log out'}
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-ink p-4 text-white md:flex">{nav}</aside>

      <div className="sticky top-0 z-30 flex h-16 items-center gap-3 bg-ink px-4 text-white md:hidden">
        <button
          type="button"
          onClick={() => setNavOpen(true)}
          aria-label="Open menu"
          className="relative -ml-2 grid h-11 w-11 place-items-center rounded-xl hover:bg-white/10"
        >
          <MenuIcon className="h-6 w-6" aria-hidden="true" />
          {Boolean(badges.orders || badges.sales) && (
            <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-ember" />
          )}
        </button>
        <span className="min-w-0 flex-1 truncate font-bold">{restaurant.name}</span>
        {bell(true)}
        <BrandLogo className="h-9 w-9" />
      </div>
      {navOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="overlay-in absolute inset-0 bg-black/55" onClick={() => setNavOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-ink p-4 text-white">
            <button
              type="button"
              autoFocus
              onClick={() => setNavOpen(false)}
              aria-label="Close menu"
              className="mb-2 grid h-11 w-11 place-items-center self-end rounded-xl hover:bg-white/10"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            {nav}
          </div>
        </div>
      )}

      <main className="min-w-0 flex-1">
        {restaurant.isDemo && (
          <Banner>
            This is a demo with made-up data, kept only in this browser.
            <button type="button" onClick={onSignup} className="font-bold underline underline-offset-4">
              Start with your own menu
            </button>
          </Banner>
        )}
        {browserOnly && (
          <Banner>
            <HardDrive className="h-4 w-4 shrink-0" aria-hidden="true" />
            Saved only in this browser. Guests on other phones cannot open it.
            <button type="button" onClick={onSignup} className="font-bold underline underline-offset-4">
              Create an account to move it
            </button>
          </Banner>
        )}
        {restaurant.status === 'suspended' && (
          <p role="alert" className="flex items-center gap-3 bg-red-800 px-5 py-3 font-semibold text-white">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            Your restaurant is paused, so guests cannot order. Write to info@keshavbansal.in to sort it out.
          </p>
        )}
        <div className="mx-auto max-w-6xl space-y-7 px-4 py-7 sm:px-6 lg:px-10 lg:py-10">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-4xl font-extrabold tracking-tight">{page.label}</h1>
              <p className="mt-1 text-slate">{page.text}</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className="m-ghost"
                onClick={() =>
                  navigator.clipboard
                    .writeText(publicUrl)
                    .then(() => toast.success('Menu link copied.'))
                    .catch(() => toast.error('Could not copy. The link is on the Settings page.'))
                }
              >
                <Copy className="h-4 w-4" aria-hidden="true" /> Copy link
              </button>
              <button type="button" className="m-ghost" onClick={() => onOpenTable(restaurant.tables[0])}>
                <ExternalLink className="h-4 w-4" aria-hidden="true" /> See menu
              </button>
              <div className="hidden md:block">{bell(false)}</div>
            </div>
          </header>

          {activePage === 'overview' && <OverviewPage workspace={workspace} onNavigatePage={onNavigatePage} />}
          {activePage === 'orders' && (
            <ServiceBoard
              restaurant={restaurant}
              orders={orders}
              calls={waiterCalls}
              role="owner"
              sound={sound}
              onToggleSound={toggleSound}
              onOrderStatus={(id, status) => void actions.setOrderStatus(id, status)}
              onCallStatus={(id, status) => void actions.setCallStatus(id, status)}
              onDeleteOrder={(id) => void actions.deleteOrder(id)}
            />
          )}
          {activePage === 'tables' && (
            <TablesPage workspace={workspace} actions={actions} onOpenTable={(table) => onOpenTable(table)} />
          )}
          {activePage === 'menu' && <MenuPage restaurant={restaurant} actions={actions} />}
          {activePage === 'design' && <DesignPage restaurant={restaurant} actions={actions} />}
          {activePage === 'staff' && <StaffPage workspace={workspace} actions={actions} />}
          {activePage === 'sales' && <SalesPage workspace={workspace} actions={actions} />}
          {activePage === 'gateways' && <PaymentsPage restaurant={restaurant} actions={actions} />}
          {activePage === 'domain' && (
            <DomainPage
              restaurant={restaurant}
              actions={actions}
              onPreview={() => onOpenTable(restaurant.tables[0], restaurant.customDomain.domain)}
            />
          )}
          {activePage === 'settings' && (
            <SettingsPage workspace={workspace} actions={actions} publicUrl={publicUrl} />
          )}
        </div>
      </main>

      <ConfirmDialog
        open={leaving}
        title={restaurant.isDemo ? 'Leave the demo?' : 'Log out?'}
        description={
          restaurant.isDemo
            ? 'The demo and everything you changed in it is deleted from this browser.'
            : 'New orders will not ring on this device until you log in again.'
        }
        confirmLabel={restaurant.isDemo ? 'Delete demo and leave' : 'Log out'}
        cancelLabel="Stay"
        tone="default"
        onCancel={() => setLeaving(false)}
        onConfirm={onLeave}
      />
    </div>
  );
}

function Banner({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-glow-line bg-glow px-5 py-3 text-sm text-rust-deep">
      {children}
    </div>
  );
}
