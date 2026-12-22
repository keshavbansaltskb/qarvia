import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  BellRing,
  ChefHat,
  Minus,
  Plus,
  QrCode,
  Receipt,
  Search,
  ShoppingBag,
} from 'lucide-react';
import type { DietaryTag, MenuItem, OrderLineItem, OrderStatus, TableOrder } from '../types';
import { BrandLogo } from '../components/BrandLogo';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import { errorText } from '../utils/api';
import { billTotal, openOrders, round2 } from '../utils/bill';
import { formatMoney, formatRelativeTime } from '../utils/qr';
import { toast } from '../utils/toast';
import { DishTags } from './DishTags';
import { designOf, useDesignFonts } from './designs';
import type { GuestActions, GuestView } from './GuestTablePage';
import { PaySheet } from './PaySheet';

const REASONS = ['Need assistance', 'Refill water', 'Extra cutlery or napkins', 'Allergy question', 'Bring the bill'];

const FILTERS: { id: DietaryTag; label: string }[] = [
  { id: 'veg', label: 'Veg' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'gf', label: 'Gluten-free' },
  { id: 'spicy', label: 'Spicy' },
  { id: 'chef-special', label: 'Chef’s pick' },
];

const STEPS: { id: OrderStatus; label: string }[] = [
  { id: 'pending', label: 'Sent' },
  { id: 'preparing', label: 'Cooking' },
  { id: 'ready', label: 'Ready' },
  { id: 'served', label: 'Served' },
];

type Sheet = 'cart' | 'orders' | 'waiter' | 'pay' | null;

function newId(): string {
  // randomUUID is missing on plain http, for example a phone testing over Wi-Fi.
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `ord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

interface GuestMenuProps {
  view: GuestView;
  actions: GuestActions;
  onExit: () => void;
}

export function GuestMenu({ view, actions, onExit }: GuestMenuProps) {
  const { restaurant, seated } = view;
  const table = seated ? restaurant.tables[0] : undefined;
  const design = designOf(restaurant.menuDesign);
  useDesignFonts([design]);
  const money = (amount: number) => formatMoney(amount, restaurant.currency);

  const cartKey = `qarvia_cart_${restaurant.id}_${table?.id ?? ''}`;
  const [cart, setCart] = useState<OrderLineItem[]>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(cartKey) ?? '[]') as OrderLineItem[];
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [kitchenNotes, setKitchenNotes] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [diet, setDiet] = useState<DietaryTag[]>([]);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [customizing, setCustomizing] = useState<MenuItem | null>(null);
  const [removing, setRemoving] = useState<TableOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = useRef({ cart: '', id: '' });

  useEffect(() => {
    try {
      sessionStorage.setItem(cartKey, JSON.stringify(cart));
    } catch {
      // The cart still works, it just won't survive a refresh.
    }
  }, [cart, cartKey]);

  // Prices and availability always come from the live menu, never from the cart.
  const lines = useMemo(
    () =>
      cart.flatMap((line, index) => {
        const dish = restaurant.menu.find((item) => item.id === line.menuItemId);
        return dish?.available ? [{ ...line, name: dish.name, price: dish.price, index }] : [];
      }),
    [cart, restaurant.menu]
  );
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  const subtotal = round2(lines.reduce((sum, line) => sum + line.price * line.quantity, 0));
  const tax = round2(subtotal * restaurant.taxRate);

  const due = openOrders(view.orders, view.payments);
  const dueTotal = billTotal(due);
  const awaiting = view.payments.some((p) => p.verificationStatus === 'pending_verification');
  const activeCall = view.waiterCalls.find((call) => call.status !== 'resolved');

  const sections = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, MenuItem[]>();
    for (const name of restaurant.categories ?? []) map.set(name, []);
    for (const item of restaurant.menu) {
      if (category && item.category !== category) continue;
      if (!diet.every((tag) => item.dietary.includes(tag) || (tag === 'veg' && item.dietary.includes('vegan')))) {
        continue;
      }
      if (q && !`${item.name} ${item.description} ${item.category}`.toLowerCase().includes(q)) continue;
      map.set(item.category, [...(map.get(item.category) ?? []), item]);
    }
    return [...map].filter(([, items]) => items.length > 0);
  }, [restaurant.menu, restaurant.categories, search, category, diet]);

  const categories = useMemo(
    () => [...new Set(restaurant.menu.map((item) => item.category))],
    [restaurant.menu]
  );

  const change = (menuItemId: string, delta: number, notes?: string) => {
    setCart((prev) => {
      let index = prev.findIndex((l) => l.menuItemId === menuItemId && (l.notes ?? '') === (notes ?? ''));
      // The minus button on a dish also removes one that has a note.
      if (index < 0 && delta < 0) index = prev.findIndex((l) => l.menuItemId === menuItemId);
      if (index < 0) {
        const dish = restaurant.menu.find((item) => item.id === menuItemId);
        if (!dish || delta < 1) return prev;
        return [...prev, { menuItemId, name: dish.name, price: dish.price, quantity: delta, notes }];
      }
      const quantity = Math.min(99, prev[index].quantity + delta);
      return quantity < 1
        ? prev.filter((_, i) => i !== index)
        : prev.map((line, i) => (i === index ? { ...line, quantity } : line));
    });
  };

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const placeOrder = () =>
    run(async () => {
      // Tapping again after a slow reply reuses the id, so it cannot order twice.
      const signature = JSON.stringify([lines, kitchenNotes]);
      if (attempt.current.cart !== signature) attempt.current = { cart: signature, id: newId() };
      await actions.placeOrder(
        attempt.current.id,
        lines.map(({ menuItemId, name, price, quantity, notes }) => ({ menuItemId, name, price, quantity, notes })),
        kitchenNotes
      );
      attempt.current = { cart: '', id: '' };
      setCart([]);
      setKitchenNotes('');
      setSheet('orders');
      toast.success('Your order is with the kitchen.');
    });

  return (
    <div
      className="menu min-h-screen"
      data-design={design.id}
      style={{ '--m-brand': restaurant.accentColor } as CSSProperties}
    >
      <header className="m-hero">
        <div className="m-ornament" aria-hidden="true" />
        <div className="m-wrap">
          <p className="m-eyebrow">
            {restaurant.cuisineType}
            {table ? ` · ${table.label}` : ''}
          </p>
          <h1 className="m-title">{restaurant.name}</h1>
          {(restaurant.tagline || restaurant.description) && (
            <p className="m-tagline">{restaurant.tagline || restaurant.description}</p>
          )}
        </div>
      </header>

      <div className="m-wrap relative z-10 pb-4 pt-3">
        {seated ? (
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              className="m-ghost flex-col sm:flex-row"
              data-live={Boolean(activeCall)}
              onClick={() => setSheet('waiter')}
            >
              <BellRing className="h-5 w-5" aria-hidden="true" />
              {activeCall ? (activeCall.status === 'acknowledged' ? 'On the way' : 'Called') : 'Call waiter'}
            </button>
            <button type="button" className="m-ghost flex-col sm:flex-row" onClick={() => setSheet('orders')}>
              <ChefHat className="h-5 w-5" aria-hidden="true" />
              Orders{view.orders.length > 0 ? ` (${view.orders.length})` : ''}
            </button>
            <button
              type="button"
              className="m-ghost flex-col sm:flex-row"
              data-live={awaiting}
              onClick={() => setSheet('pay')}
            >
              <Receipt className="h-5 w-5" aria-hidden="true" />
              {dueTotal > 0 ? `Pay ${money(dueTotal)}` : awaiting ? 'Confirming' : 'Pay bill'}
            </button>
          </div>
        ) : (
          <p className="m-note flex items-center gap-3">
            <QrCode className="h-5 w-5 shrink-0" aria-hidden="true" />
            You are viewing the menu. Scan the QR code on your table to order.
          </p>
        )}
      </div>

      <div className="m-bar">
        <div className="m-wrap space-y-2.5 py-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--m-muted)' }}
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search the menu"
              aria-label="Search the menu"
              className="m-field"
              style={{ paddingLeft: 40 }}
            />
          </div>
          <div className="m-scroll" role="group" aria-label="Categories">
            {['', ...categories].map((name) => (
              <button
                key={name || 'all'}
                type="button"
                className="m-chip"
                aria-pressed={category === name}
                onClick={() => setCategory(name)}
              >
                {name || 'All'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <main className="m-wrap pb-36">
        <div className="m-scroll pt-4" role="group" aria-label="Dietary filters">
          {FILTERS.filter((f) => restaurant.menu.some((item) => item.dietary.includes(f.id))).map((filter) => (
            <button
              key={filter.id}
              type="button"
              className="m-chip"
              aria-pressed={diet.includes(filter.id)}
              onClick={() =>
                setDiet((prev) =>
                  prev.includes(filter.id) ? prev.filter((t) => t !== filter.id) : [...prev, filter.id]
                )
              }
            >
              {filter.label}
            </button>
          ))}
        </div>

        {sections.length === 0 && (
          <div className="m-card mt-6 px-6 py-12 text-center">
            <h2 className="text-xl font-bold">
              {restaurant.menu.length === 0 ? 'The menu is being written' : 'Nothing matches'}
            </h2>
            <p className="m-hint mt-2">
              {restaurant.menu.length === 0
                ? 'Please ask the staff what is cooking today.'
                : 'Try another word, or clear the filters.'}
            </p>
            {restaurant.menu.length > 0 && (
              <button
                type="button"
                className="m-ghost mt-4"
                onClick={() => {
                  setSearch('');
                  setCategory('');
                  setDiet([]);
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        )}

        {sections.map(([name, items]) => (
          <section key={name} className="m-section" aria-label={name}>
            <h2 className="m-heading">{name}</h2>
            <ul className="m-list">
              {items.map((item) => {
                const quantity = lines
                  .filter((line) => line.menuItemId === item.id)
                  .reduce((sum, line) => sum + line.quantity, 0);
                return (
                  <li key={item.id} className="m-dish" data-out={!item.available}>
                    <div>
                      <div className="m-dish-top">
                        <h3 className="m-dish-name">{item.name}</h3>
                        <span className="m-leader" aria-hidden="true" />
                        <span className="m-price">{money(item.price)}</span>
                      </div>
                      {item.description && <p className="m-desc">{item.description}</p>}
                      <DishTags item={item} />
                    </div>
                    {!item.available ? (
                      <p className="m-hint font-semibold">Sold out today</p>
                    ) : (
                      seated && (
                        <div className="m-dish-act">
                          <button type="button" className="m-link" onClick={() => setCustomizing(item)}>
                            Add a note
                          </button>
                          {quantity > 0 ? (
                            <Stepper
                              label={item.name}
                              value={quantity}
                              onMinus={() => change(item.id, -1)}
                              onPlus={() => change(item.id, 1)}
                            />
                          ) : (
                            <button
                              type="button"
                              className="m-btn"
                              onClick={() => change(item.id, 1)}
                              aria-label={`Add ${item.name}`}
                            >
                              <Plus className="h-4 w-4" aria-hidden="true" />
                              Add
                            </button>
                          )}
                        </div>
                      )
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        <footer className="mt-14 flex flex-wrap items-center justify-center gap-x-5">
          <button type="button" onClick={onExit} className="m-hint inline-flex min-h-11 items-center gap-2">
            <BrandLogo className="h-5 w-5" />
            Powered by Qarvia
          </button>
          <a href="/privacy" target="_blank" rel="noreferrer" className="m-hint inline-flex min-h-11 items-center underline underline-offset-4">
            Privacy
          </a>
        </footer>
      </main>

      {count > 0 && !sheet && !customizing && (
        <div className="fixed inset-x-3 bottom-3 z-30 mx-auto max-w-xl pb-[env(safe-area-inset-bottom)]">
          <button type="button" className="m-btn panel-in w-full shadow-2xl" style={{ minHeight: 58 }} onClick={() => setSheet('cart')}>
            <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            <span className="flex-1 text-left">
              Review order, {count} {count === 1 ? 'item' : 'items'}
            </span>
            <span className="text-base tabular-nums">{money(subtotal)}</span>
          </button>
        </div>
      )}

      {customizing && (
        <DishNoteDialog
          item={customizing}
          price={money}
          onClose={() => setCustomizing(null)}
          onAdd={(quantity, note) => {
            change(customizing.id, quantity, note || undefined);
            setCustomizing(null);
            toast.success(`${customizing.name} added.`);
          }}
        />
      )}

      <Modal open={sheet === 'cart'} onClose={() => setSheet(null)} title="Your order" subtitle={table?.label}>
        {lines.length === 0 ? (
          <p className="m-hint py-8 text-center">Your order is empty. Add something from the menu.</p>
        ) : (
          <div className="space-y-5">
            <ul className="divide-y" style={{ borderColor: 'var(--m-line)' }}>
              {lines.map((line) => (
                <li key={line.index} className="flex items-center justify-between gap-3 py-3" style={{ borderColor: 'var(--m-line)' }}>
                  <div className="min-w-0">
                    <div className="font-semibold">{line.name}</div>
                    {line.notes && <div className="m-hint">{line.notes}</div>}
                    <div className="m-hint tabular-nums">{money(line.price * line.quantity)}</div>
                  </div>
                  <Stepper
                    label={line.name}
                    value={line.quantity}
                    onMinus={() => change(line.menuItemId, -1, line.notes)}
                    onPlus={() => change(line.menuItemId, 1, line.notes)}
                  />
                </li>
              ))}
            </ul>
            <div>
              <label htmlFor="kitchen-note" className="m-label">
                Note for the kitchen (optional)
              </label>
              <input
                id="kitchen-note"
                className="m-field"
                maxLength={500}
                value={kitchenNotes}
                onChange={(e) => setKitchenNotes(e.target.value)}
                placeholder="Please bring starters first"
              />
            </div>
            <dl className="m-card space-y-1.5 p-4 text-sm tabular-nums">
              <Row label="Subtotal" value={money(subtotal)} />
              <Row label={`Tax (${round2(restaurant.taxRate * 100)}%)`} value={money(tax)} />
              <Row label="Total" value={money(subtotal + tax)} strong />
            </dl>
            <button type="button" className="m-btn w-full" disabled={busy} onClick={placeOrder}>
              {busy ? 'Sending…' : 'Send to the kitchen'}
            </button>
          </div>
        )}
      </Modal>

      <Modal open={sheet === 'orders'} onClose={() => setSheet(null)} title="Orders at this table" subtitle={table?.label}>
        {view.orders.length === 0 ? (
          <p className="m-hint py-8 text-center">Nothing ordered yet. Your orders will show up here.</p>
        ) : (
          <div className="space-y-3">
            {view.orders.map((order) => (
              <article key={order.id} className="m-card space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="m-hint">{formatRelativeTime(order.createdAt)}</span>
                  {order.paid ? (
                    <span className="text-sm font-bold">Paid</span>
                  ) : (
                    order.status === 'pending' &&
                    due.includes(order) && (
                      <button type="button" className="m-link" onClick={() => setRemoving(order)}>
                        Cancel order
                      </button>
                    )
                  )}
                </div>
                <OrderProgress status={order.status} />
                <ul className="space-y-1 text-sm">
                  {order.items.map((line, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span>
                        {line.quantity} × {line.name}
                      </span>
                      <span className="tabular-nums">{money(line.price * line.quantity)}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex justify-between border-t pt-2 text-sm font-bold" style={{ borderColor: 'var(--m-line)' }}>
                  <span>Total with tax</span>
                  <span className="tabular-nums">{money(order.subtotal + order.tax)}</span>
                </div>
              </article>
            ))}
            {dueTotal > 0 && (
              <button type="button" className="m-btn w-full" onClick={() => setSheet('pay')}>
                Pay {money(dueTotal)}
              </button>
            )}
          </div>
        )}
      </Modal>

      <WaiterDialog
        open={sheet === 'waiter'}
        status={activeCall ? { reason: activeCall.reason, acknowledged: activeCall.status === 'acknowledged' } : null}
        busy={busy}
        onClose={() => setSheet(null)}
        onSend={(reason, note) =>
          run(async () => {
            await actions.callWaiter(reason, note);
            setSheet(null);
            toast.success('Your waiter has been called.');
          })
        }
      />

      {table && (
        <PaySheet
          open={sheet === 'pay'}
          onClose={() => setSheet(null)}
          restaurant={restaurant}
          table={table}
          due={due}
          payments={view.payments}
          actions={actions}
        />
      )}

      <ConfirmDialog
        open={Boolean(removing)}
        title="Cancel this order?"
        description="The kitchen has not started yet, so it will be removed from your bill."
        confirmLabel="Cancel order"
        cancelLabel="Keep it"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const order = removing;
          setRemoving(null);
          if (!order) return;
          void run(async () => {
            await actions.cancelOrder(order.id);
            toast.success('Order cancelled.');
          });
        }}
      />
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? 'pt-1 text-base font-bold' : ''}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Stepper({
  label,
  value,
  onMinus,
  onPlus,
}: {
  label: string;
  value: number;
  onMinus: () => void;
  onPlus: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button type="button" className="m-step" onClick={onMinus} aria-label={`One less ${label}`}>
        <Minus className="h-4 w-4" aria-hidden="true" />
      </button>
      <span className="w-8 text-center font-bold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button type="button" className="m-step" onClick={onPlus} aria-label={`One more ${label}`}>
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function OrderProgress({ status }: { status: OrderStatus }) {
  const reached = STEPS.findIndex((step) => step.id === status);
  return (
    <ol className="grid grid-cols-4 gap-1.5 text-xs" aria-label={`Order status: ${STEPS[reached]?.label ?? status}`}>
      {STEPS.map((step, i) => (
        <li key={step.id} className={i === reached ? 'font-bold' : ''} style={{ opacity: i <= reached ? 1 : 0.6 }}>
          <span
            className="mb-1 block h-1.5 rounded-full transition-colors"
            style={{ background: i <= reached ? 'var(--m-accent)' : 'var(--m-line)' }}
          />
          {step.label}
        </li>
      ))}
    </ol>
  );
}

function DishNoteDialog({
  item,
  price,
  onClose,
  onAdd,
}: {
  item: MenuItem;
  price: (amount: number) => string;
  onClose: () => void;
  onAdd: (quantity: number, note: string) => void;
}) {
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  return (
    <Modal open onClose={onClose} title={item.name} subtitle={price(item.price)}>
      <form
        className="space-y-5"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          onAdd(quantity, note.trim());
        }}
      >
        <div>
          <label htmlFor="dish-note" className="m-label">
            Allergies or special requests
          </label>
          <textarea
            id="dish-note"
            rows={3}
            maxLength={280}
            className="m-field"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="No onion, less spicy"
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <Stepper
            label={item.name}
            value={quantity}
            onMinus={() => setQuantity((q) => Math.max(1, q - 1))}
            onPlus={() => setQuantity((q) => Math.min(99, q + 1))}
          />
          <button type="submit" className="m-btn">
            Add for {price(item.price * quantity)}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function WaiterDialog({
  open,
  status,
  busy,
  onClose,
  onSend,
}: {
  open: boolean;
  status: { reason: string; acknowledged: boolean } | null;
  busy: boolean;
  onClose: () => void;
  onSend: (reason: string, note: string) => void;
}) {
  const [reason, setReason] = useState(REASONS[0]);
  const [note, setNote] = useState('');
  return (
    <Modal open={open} onClose={onClose} title="Call a waiter">
      <form
        className="space-y-5"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          onSend(reason, note);
          setNote('');
        }}
      >
        {status && (
          <p className="m-note" role="status">
            {status.acknowledged
              ? `Your waiter is on the way (${status.reason.toLowerCase()}).`
              : `The staff have your call (${status.reason.toLowerCase()}).`}
          </p>
        )}
        <fieldset>
          <legend className="m-label">What do you need?</legend>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((option) => (
              <button
                key={option}
                type="button"
                className="m-chip"
                aria-pressed={reason === option}
                onClick={() => setReason(option)}
              >
                {option}
              </button>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="waiter-note" className="m-label">
            Anything else? (optional)
          </label>
          <input
            id="waiter-note"
            className="m-field"
            maxLength={280}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="A high chair, please"
          />
        </div>
        <button type="submit" className="m-btn w-full" disabled={busy}>
          <BellRing className="h-4 w-4" aria-hidden="true" />
          {busy ? 'Calling…' : status ? 'Call again' : 'Call waiter'}
        </button>
      </form>
    </Modal>
  );
}
