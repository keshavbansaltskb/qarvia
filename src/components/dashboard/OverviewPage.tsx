import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import type { DashboardPage } from '../../types';
import type { Workspace } from '../../store/useRestaurantStore';
import { billTotal, openOrders } from '../../utils/bill';
import { formatMoney, formatRelativeTime } from '../../utils/qr';

const STATUS = { pending: 'New', preparing: 'Cooking', ready: 'Ready', served: 'Served' } as const;

export function OverviewPage({
  workspace,
  onNavigatePage,
}: {
  workspace: Workspace;
  onNavigatePage: (page: DashboardPage) => void;
}) {
  const { restaurant, orders, waiterCalls, payments, staff } = workspace;
  const hiddenKey = `qarvia_setup_${restaurant.id}`;
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(hiddenKey) === 'hidden';
    } catch {
      return false;
    }
  });
  const money = (amount: number) => formatMoney(amount, restaurant.currency);
  const today = new Date().toDateString();
  const isToday = (iso: string) => new Date(iso).toDateString() === today;

  const paidToday = payments
    .filter((p) => p.verificationStatus === 'verified' && isToday(p.paidAt))
    .reduce((sum, p) => sum + p.total, 0);
  const waiting = payments.filter((p) => p.verificationStatus === 'pending_verification').length;
  const unpaid = openOrders(orders, payments);
  const openTables = new Set(unpaid.map((o) => o.tableId)).size;
  const calls = waiterCalls.filter((c) => c.status !== 'resolved').length;
  const cooking = orders.filter((o) => o.status !== 'served').length;

  const { upiEnabled, upiId } = restaurant.paymentConfig;
  const steps: { label: string; text: string; done: boolean; page: DashboardPage }[] = [
    { label: 'Check your menu', text: 'Set your own dishes and prices', done: orders.length > 0, page: 'menu' },
    { label: 'Add your UPI ID', text: 'So guests can pay you directly', done: Boolean(upiEnabled && upiId), page: 'gateways' },
    { label: 'Print the QR codes', text: 'Then scan one and place a test order', done: orders.length > 0, page: 'tables' },
    { label: 'Invite your kitchen', text: 'They get a screen on their own phone', done: staff.length > 0, page: 'staff' },
  ];
  const showSetup = !restaurant.isDemo && !hidden && steps.some((s) => !s.done);

  const stats: { label: string; value: string; text: string; page: DashboardPage }[] = [
    { label: 'Orders today', value: String(orders.filter((o) => isToday(o.createdAt)).length), text: `${cooking} still to serve`, page: 'orders' },
    { label: 'Tables with a bill', value: String(openTables), text: `${money(billTotal(unpaid))} to collect`, page: 'tables' },
    { label: 'Waiter calls', value: String(calls), text: calls > 0 ? 'Someone is waiting' : 'Nobody is waiting', page: 'orders' },
  ];

  return (
    <div className="space-y-7">
      {showSetup && (
        <section className="rounded-3xl bg-ember p-5 sm:p-7">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-2xl font-extrabold">Ready for your first table</h2>
            <button
              type="button"
              className="min-h-10 text-sm font-bold underline underline-offset-4"
              onClick={() => {
                setHidden(true);
                try {
                  localStorage.setItem(hiddenKey, 'hidden');
                } catch {
                  // It comes back next time, which is harmless.
                }
              }}
            >
              Hide
            </button>
          </div>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {steps.map((step) => (
              <li key={step.label}>
                <button
                  type="button"
                  onClick={() => onNavigatePage(step.page)}
                  className="flex h-full w-full items-start gap-3 rounded-2xl bg-white/70 p-4 text-left hover:bg-white"
                >
                  <span
                    className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${
                      step.done ? 'bg-ink text-white' : 'border-2 border-ink'
                    }`}
                  >
                    {step.done && <Check className="h-3 w-3" aria-label="Done" />}
                  </span>
                  <span>
                    <span className="block font-bold">{step.label}</span>
                    <span className="block text-sm">{step.text}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid gap-4 lg:grid-cols-[1.2fr_2fr]">
        <button
          type="button"
          onClick={() => onNavigatePage('sales')}
          className="rounded-3xl bg-ink p-6 text-left text-white hover:bg-ink-soft"
        >
          <span className="text-white/75">Received today</span>
          <span className="mt-3 block text-5xl font-extrabold tracking-tight tabular-nums">{money(paidToday)}</span>
          <span className={`mt-3 block text-sm ${waiting > 0 ? 'font-bold text-ember' : 'text-white/75'}`}>
            {waiting > 0
              ? `${waiting} ${waiting === 1 ? 'payment needs' : 'payments need'} your check`
              : 'All payments are checked'}
          </span>
        </button>
        <div className="grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-3">
          {stats.map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={() => onNavigatePage(stat.page)}
              className="flex items-center justify-between gap-3 bg-white p-5 text-left hover:bg-glow sm:flex-col sm:items-start sm:justify-start"
            >
              <span>
                <span className="block text-slate">{stat.label}</span>
                <span className="mt-1 block text-sm text-slate sm:hidden">{stat.text}</span>
              </span>
              <span className="text-4xl font-extrabold tabular-nums">{stat.value}</span>
              <span className="hidden text-sm text-slate sm:block">{stat.text}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <h2 className="text-xl font-bold">Latest orders</h2>
          <button
            type="button"
            onClick={() => onNavigatePage('orders')}
            className="inline-flex min-h-10 items-center gap-1.5 text-sm font-bold text-rust"
          >
            Open the board <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {orders.length === 0 ? (
          <p className="px-5 py-12 text-center text-slate">No orders yet. Scan one of your table codes to try it.</p>
        ) : (
          <ul className="divide-y divide-line">
            {orders.slice(0, 6).map((order) => (
              <li key={order.id} className="flex items-center gap-4 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="font-bold">{order.tableLabel}</div>
                  <div className="truncate text-sm text-slate">
                    {order.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold tabular-nums">{money(order.subtotal + order.tax)}</div>
                  <div className="text-sm text-slate">
                    {STATUS[order.status]}, {formatRelativeTime(order.createdAt)}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
