import { useState } from 'react';
import { BellRing, Check, CheckCheck, Flame, HandPlatter, Trash2, Volume2, VolumeX } from 'lucide-react';
import type { OrderStatus, Restaurant, TableOrder, WaiterCall, WaiterCallStatus } from '../types';
import { round2 } from '../utils/bill';
import { formatMoney, formatRelativeTime } from '../utils/qr';
import { toast } from '../utils/toast';
import { ConfirmDialog } from './ConfirmDialog';

const COLUMNS: { id: OrderStatus; title: string; empty: string }[] = [
  { id: 'pending', title: 'New', empty: 'New orders land here.' },
  { id: 'preparing', title: 'Cooking', empty: 'Nothing on the stove.' },
  { id: 'ready', title: 'Ready', empty: 'Nothing waiting to go out.' },
];

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string; icon: typeof Check }>> = {
  pending: { to: 'preparing', label: 'Start cooking', icon: Flame },
  preparing: { to: 'ready', label: 'Mark ready', icon: Check },
  ready: { to: 'served', label: 'Mark served', icon: HandPlatter },
};

interface ServiceBoardProps {
  restaurant: Restaurant;
  orders: TableOrder[];
  calls: WaiterCall[];
  /** The kitchen has no use for waiter calls, or for prices. */
  role: 'owner' | 'kitchen' | 'waiter';
  sound: boolean;
  onToggleSound: () => void;
  onOrderStatus: (orderId: string, status: OrderStatus) => void;
  onCallStatus: (callId: string, status: WaiterCallStatus) => void;
  onDeleteOrder?: (orderId: string) => void;
}

/** One screen for a whole shift, shared by the owner and the staff links. */
export function ServiceBoard({
  restaurant,
  orders,
  calls,
  role,
  sound,
  onToggleSound,
  onOrderStatus: sendOrderStatus,
  onCallStatus: sendCallStatus,
  onDeleteOrder,
}: ServiceBoardProps) {
  const [column, setColumn] = useState<OrderStatus>(role === 'waiter' ? 'ready' : 'pending');
  const [removing, setRemoving] = useState<TableOrder | null>(null);
  const openCalls = calls.filter((call) => call.status !== 'resolved').reverse();
  const dayAgo = Date.now() - 24 * 60 * 60_000;
  const served = orders.filter((o) => o.status === 'served' && Date.parse(o.createdAt) > dayAgo);

  // One tap keeps the kitchen moving. A wrong tap is put right with Undo.
  const onOrderStatus = (id: string, status: OrderStatus) => {
    const order = orders.find((o) => o.id === id);
    if (!order || order.status === status) return;
    sendOrderStatus(id, status);
    const done = { pending: 'is new again', preparing: 'is cooking', ready: 'is ready', served: 'is served' }[status];
    toast.success(`${order.tableLabel} ${done}.`, {
      label: 'Undo',
      run: () => sendOrderStatus(id, order.status),
    });
  };
  const onCallStatus = (id: string, status: WaiterCallStatus) => {
    const call = calls.find((c) => c.id === id);
    if (!call || call.status === status) return;
    sendCallStatus(id, status);
    toast.success(status === 'resolved' ? `${call.tableLabel} is taken care of.` : `You are on the way to ${call.tableLabel}.`, {
      label: 'Undo',
      run: () => sendCallStatus(id, call.status),
    });
  };
  const inColumn = (id: OrderStatus) => orders.filter((o) => o.status === id).reverse();

  return (
    <div className="space-y-7">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate" aria-live="polite">
          {inColumn('pending').length} new, {inColumn('preparing').length} cooking, {inColumn('ready').length} ready
        </p>
        <button
          type="button"
          onClick={onToggleSound}
          aria-pressed={sound}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-white px-3.5 text-sm font-semibold"
        >
          {sound ? <Volume2 className="h-4 w-4" aria-hidden="true" /> : <VolumeX className="h-4 w-4" aria-hidden="true" />}
          Sound {sound ? 'on' : 'off'}
        </button>
      </div>

      {role !== 'kitchen' && (
        <section aria-label="Waiter calls">
          <h2 className="text-xl font-bold">Waiter calls</h2>
          {openCalls.length === 0 ? (
            <p className="mt-2 text-sm text-slate">Nobody is waiting. Calls from tables show up here.</p>
          ) : (
            <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {openCalls.map((call) => (
                <li
                  key={call.id}
                  className={`rounded-2xl p-4 ${call.status === 'open' ? 'bg-ink text-white' : 'border border-line bg-white'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xl font-bold">{call.tableLabel}</div>
                      <div className="font-semibold">{call.reason}</div>
                      {call.note && <div className="text-sm opacity-80">{call.note}</div>}
                    </div>
                    <span className="flex items-center gap-1.5 whitespace-nowrap text-sm opacity-80">
                      <BellRing className="h-4 w-4" aria-hidden="true" />
                      {formatRelativeTime(call.createdAt)}
                    </span>
                  </div>
                  <div className="mt-3 flex gap-2">
                    {call.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => onCallStatus(call.id, 'acknowledged')}
                        className="min-h-11 flex-1 rounded-xl bg-ember px-3 text-sm font-bold text-ink hover:bg-ember-deep"
                      >
                        On my way
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onCallStatus(call.id, 'resolved')}
                      className={`min-h-11 flex-1 rounded-xl border px-3 text-sm font-bold ${
                        call.status === 'open' ? 'border-white/30 hover:bg-white/10' : 'border-line hover:bg-paper'
                      }`}
                    >
                      Done
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-label="Kitchen orders">
        <h2 className="text-xl font-bold">Kitchen</h2>
        <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-[#ece6da] p-1 lg:hidden" role="group" aria-label="Order stage">
          {COLUMNS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={column === c.id}
              onClick={() => setColumn(c.id)}
              className={`min-h-11 rounded-xl text-sm font-bold ${column === c.id ? 'bg-white shadow-sm' : 'text-slate'}`}
            >
              {c.title} {inColumn(c.id).length || ''}
            </button>
          ))}
        </div>
        <div className="mt-3 grid gap-4 lg:grid-cols-3">
          {COLUMNS.map((c) => {
            const list = inColumn(c.id);
            return (
              <div key={c.id} className={`space-y-3 ${column === c.id ? '' : 'hidden'} lg:block`}>
                <h3 className="hidden border-b-2 border-ink pb-2 text-base font-bold lg:block">
                  {c.title} <span className="font-normal text-slate">{list.length}</span>
                </h3>
                {list.length === 0 && (
                  <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-slate">
                    {c.empty}
                  </p>
                )}
                {list.map((order) => (
                  <Ticket
                    key={order.id}
                    order={order}
                    currency={role === 'kitchen' ? null : restaurant.currency}
                    onAdvance={onOrderStatus}
                    onDelete={onDeleteOrder && !order.paid ? () => setRemoving(order) : undefined}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </section>

      {served.length > 0 && (
        <details className="group rounded-2xl border border-line bg-white">
          <summary className="flex min-h-14 list-none items-center gap-2 px-4 font-bold">
            <CheckCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Served in the last 24 hours ({served.length})
            <span className="ml-auto text-sm font-semibold text-slate group-open:hidden">Show</span>
            <span className="ml-auto hidden text-sm font-semibold text-slate group-open:inline">Hide</span>
          </summary>
          <ul className="divide-y divide-line border-t border-line">
            {served.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span className="font-bold">{order.tableLabel}</span>
                <span className="min-w-0 flex-1 truncate text-slate">
                  {order.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}
                </span>
                {role !== 'kitchen' && <span>{order.paid ? 'Paid' : 'Not paid'}</span>}
                <button
                  type="button"
                  onClick={() => onOrderStatus(order.id, 'ready')}
                  className="min-h-9 font-semibold text-rust underline underline-offset-2"
                >
                  Undo
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <ConfirmDialog
        open={Boolean(removing)}
        title="Delete this order?"
        description={`${removing?.tableLabel ?? ''}’s order is removed from the kitchen and from the bill. This cannot be undone.`}
        confirmLabel="Delete order"
        cancelLabel="Keep it"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) onDeleteOrder?.(removing.id);
          setRemoving(null);
        }}
      />
    </div>
  );
}

function Ticket({
  order,
  currency,
  onAdvance,
  onDelete,
}: {
  order: TableOrder;
  currency: string | null;
  onAdvance: (orderId: string, status: OrderStatus) => void;
  onDelete?: () => void;
}) {
  const next = NEXT[order.status];
  const minutes = Math.floor((Date.now() - Date.parse(order.createdAt)) / 60_000);
  const late = order.status !== 'ready' && minutes >= 20;
  return (
    <article className="rounded-2xl border border-line bg-white p-4 shadow-sm">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>
          {order.tableLabel}
        </h4>
        <span className={`text-sm ${late ? 'font-bold text-red-700' : 'text-slate'}`}>
          {formatRelativeTime(order.createdAt)}
        </span>
      </div>
      <ul className="mt-3 space-y-2">
        {order.items.map((line, i) => (
          <li key={i} className="flex gap-3">
            <span className="min-w-7 font-bold tabular-nums">{line.quantity} ×</span>
            <span>
              {line.name}
              {line.notes && <span className="block text-sm font-semibold text-rust">{line.notes}</span>}
            </span>
          </li>
        ))}
      </ul>
      {order.kitchenNotes && (
        <p className="mt-3 rounded-xl bg-glow px-3 py-2 text-sm font-semibold text-rust-deep">{order.kitchenNotes}</p>
      )}
      {currency !== null && (
        <p className="mt-3 text-sm text-slate tabular-nums">
          {formatMoney(round2(order.subtotal + order.tax), currency)} {order.paid ? 'paid' : 'not paid'}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        {next && (
          <button
            type="button"
            onClick={() => onAdvance(order.id, next.to)}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-ember px-3 text-sm font-bold text-ink hover:bg-ember-deep"
          >
            <next.icon className="h-4 w-4" aria-hidden="true" />
            {next.label}
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete order from ${order.tableLabel}`}
            className="grid h-11 w-11 place-items-center rounded-xl border border-line text-slate hover:text-red-700"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </article>
  );
}
