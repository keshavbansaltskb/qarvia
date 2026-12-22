import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CirclePause, QrCode, RefreshCw, SearchX, WifiOff } from 'lucide-react';
import type {
  OrderLineItem,
  PaymentMethod,
  PaymentRecord,
  Restaurant,
  TableOrder,
  WaiterCall,
} from '../types';
import type { LocalGuest, Workspace } from '../store/useRestaurantStore';
import { BrandLogo } from '../components/BrandLogo';
import { Skeleton } from '../components/Skeleton';
import { act, api, ApiFailure } from '../utils/api';
import { tableTokenMatches } from '../utils/security';
import { GuestMenu } from './GuestMenu';

export interface GuestView {
  seated: boolean;
  restaurant: Restaurant;
  orders: TableOrder[];
  waiterCalls: WaiterCall[];
  payments: PaymentRecord[];
}

/** Each one throws an ApiFailure whose message can be shown to the guest. */
export interface GuestActions {
  placeOrder: (id: string, items: OrderLineItem[], notes: string) => Promise<void>;
  callWaiter: (reason: string, note: string) => Promise<void>;
  cancelOrder: (orderId: string) => Promise<void>;
  pay: (input: {
    method: PaymentMethod;
    tip: number;
    utr?: string;
    billToken?: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
  }) => Promise<PaymentRecord>;
  openCardBill: (tip: number) => Promise<{
    orderId: string;
    amount: number;
    currency: string;
    keyId: string;
    billToken: string;
  }>;
}

interface GuestTablePageProps {
  slug?: string;
  customDomain?: string;
  tableId?: string;
  tableToken?: string;
  /** Set when the restaurant exists only in this browser, like the demo. */
  local: Workspace | null;
  localGuest: LocalGuest | null;
  onExit: () => void;
}

const PROBLEMS: Record<string, { icon: typeof QrCode; title: string; text: string }> = {
  bad_qr: {
    icon: QrCode,
    title: 'Scan your table’s QR code',
    text: 'This link does not match a table. Scan the code on your table, or ask the staff for a new one.',
  },
  suspended: {
    icon: CirclePause,
    title: 'Not taking orders right now',
    text: 'This restaurant’s online menu is paused. Please ask the staff for a menu.',
  },
  not_found: {
    icon: SearchX,
    title: 'We couldn’t find this restaurant',
    text: 'The link may have changed. Scan the QR code on your table again.',
  },
  not_configured: {
    icon: SearchX,
    title: 'This menu is not available yet',
    text: 'Please ask the staff for a menu.',
  },
  other: {
    icon: WifiOff,
    title: 'The menu didn’t load',
    text: 'Check your connection and try again.',
  },
};

export function GuestTablePage({
  slug,
  customDomain,
  tableId,
  tableToken,
  local,
  localGuest,
  onExit,
}: GuestTablePageProps) {
  const [remote, setRemote] = useState<GuestView | null>(null);
  const [problem, setProblem] = useState('');
  const latest = useRef(0);
  const isLocal = Boolean(local);

  const query = useMemo(() => {
    const params = new URLSearchParams(customDomain ? { domain: customDomain } : { slug: slug ?? '' });
    if (tableId) params.set('table', tableId);
    if (tableToken) params.set('k', tableToken);
    return params.toString();
  }, [customDomain, slug, tableId, tableToken]);

  const load = useCallback(async () => {
    latest.current += 1;
    const request = latest.current;
    try {
      const data = await api<GuestView>(`/api/guest/table?${query}`);
      if (request !== latest.current) return;
      setRemote(data);
      setProblem('');
    } catch (err) {
      if (request !== latest.current) return;
      const failure = err instanceof ApiFailure ? err : new ApiFailure('');
      if (failure.code in PROBLEMS) {
        setRemote(null);
        setProblem(failure.code);
      } else {
        // A dropped connection should not take away a menu already on screen.
        // The API answers 200 with ok:false when it has no database yet.
        setProblem(failure.status === 200 ? 'not_configured' : 'other');
      }
    }
  }, [query]);

  useEffect(() => {
    if (isLocal) return;
    setRemote(null);
    setProblem('');
    void load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const timer = window.setInterval(onVisible, tableId ? 5000 : 30_000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      latest.current += 1;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isLocal, load, tableId]);

  const view = useMemo<GuestView | null>(() => {
    if (!local) return remote;
    const { restaurant } = local;
    if (!tableId && !tableToken) {
      return { seated: false, restaurant, orders: [], waiterCalls: [], payments: [] };
    }
    if (!tableTokenMatches(restaurant.tables, tableId, tableToken)) return null;
    const mine = (item: { tableId: string }) => item.tableId === tableId;
    return {
      seated: true,
      restaurant: { ...restaurant, tables: restaurant.tables.filter((t) => t.id === tableId) },
      orders: local.orders.filter(mine),
      waiterCalls: local.waiterCalls.filter(mine),
      payments: local.payments.filter(mine),
    };
  }, [local, remote, tableId, tableToken]);

  const restaurantId = view?.restaurant.id ?? '';
  const actions = useMemo<GuestActions>(() => {
    const seat = { restaurantId, tableId, tableToken };
    if (isLocal) {
      return {
        placeOrder: async (_id, items, notes) => {
          await localGuest!.placeOrder(restaurantId, tableId!, items, notes);
        },
        callWaiter: (reason, note) => localGuest!.callWaiter(restaurantId, tableId!, reason, note),
        cancelOrder: (orderId) => localGuest!.cancelOrder(orderId),
        pay: ({ method, tip, utr }) => localGuest!.pay(restaurantId, tableId!, method, tip, utr),
        openCardBill: async () => {
          throw new ApiFailure('Card payments are not available here.');
        },
      };
    }
    return {
      placeOrder: async (id, items, kitchenNotes) => {
        await act('insert_order', {
          ...seat,
          id,
          kitchenNotes,
          items: items.map(({ menuItemId, quantity, notes }) => ({ menuItemId, quantity, notes })),
        });
        await load();
      },
      callWaiter: async (reason, note) => {
        await act('insert_call', { ...seat, reason, note });
        await load();
      },
      cancelOrder: async (orderId) => {
        await act('cancel_order', { ...seat, orderId });
        await load();
      },
      pay: async (input) => {
        const { payment } = await act<{ payment: PaymentRecord }>('record_payment', { ...seat, ...input });
        await load();
        return payment;
      },
      openCardBill: (tip) => api('/api/payments/razorpay-order', { body: { ...seat, tip } }),
    };
  }, [isLocal, load, localGuest, restaurantId, tableId, tableToken]);

  if (view) {
    return (
      <GuestMenu key={`${restaurantId}:${tableId ?? ''}`} view={view} actions={actions} onExit={onExit} />
    );
  }

  const shown = isLocal ? 'bad_qr' : problem;
  if (!shown) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-10" role="status" aria-label="Loading the menu">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-14 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
        <div className="grid grid-cols-3 gap-2 pt-3">
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
        </div>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
    );
  }

  const { icon: Icon, title, text } = PROBLEMS[shown] ?? PROBLEMS.other;
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 px-5 py-12 text-center">
      <div className="max-w-sm space-y-3">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-ink text-ember">
          <Icon className="h-7 w-7" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-slate">{text}</p>
        {!isLocal && (
          <button
            type="button"
            onClick={() => {
              setProblem('');
              void load();
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-ember px-5 py-3 text-sm font-bold text-ink hover:bg-ember-deep"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </button>
        )}
      </div>
      <button type="button" onClick={onExit} className="inline-flex items-center gap-2 text-sm text-slate">
        <BrandLogo className="h-5 w-5" /> Qarvia
      </button>
    </div>
  );
}
