import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Loader2, LockKeyhole, QrCode, RefreshCw, ShieldCheck } from 'lucide-react';
import type {
  OrderLineItem,
  PaymentMethod,
  PaymentRecord,
  Restaurant,
  TableOrder,
  WaiterCall,
} from '../types';
import { DinerTableView } from './DinerTableView';
import { BrandLogo } from './BrandLogo';
import { tableTokenMatches } from '../utils/security';

interface GuestPayload {
  restaurant: Restaurant;
  orders: TableOrder[];
  waiterCalls: WaiterCall[];
  payments: PaymentRecord[];
}

interface GuestTablePageProps {
  restaurant: Restaurant;
  tableId?: string;
  tableToken?: string;
  servedViaCustomDomain?: string;
  cloudConnected: boolean;
  cloudStatusKnown: boolean;
  localOrders: TableOrder[];
  localWaiterCalls: WaiterCall[];
  localPayments: PaymentRecord[];
  onExit: () => void;
  onPlaceOrder: (
    restaurantId: string,
    tableId: string,
    items: OrderLineItem[],
    kitchenNotes?: string,
    tableToken?: string
  ) => TableOrder | null;
  onCallWaiter: (
    restaurantId: string,
    tableId: string,
    reason: string,
    note?: string,
    tableToken?: string
  ) => WaiterCall;
  onCancelOrder: (orderId: string, tableToken?: string) => void;
  onCompletePayment: (
    restaurantId: string,
    tableId: string,
    tip: number,
    method: PaymentMethod,
    extras?: {
      utr?: string;
      razorpayPaymentId?: string;
      razorpayOrderId?: string;
      verificationStatus?: 'verified' | 'pending_verification' | 'rejected';
      last4?: string;
    },
    tableToken?: string
  ) => PaymentRecord | null;
}

type GateState = 'loading' | 'ready' | 'locked' | 'error';

export function GuestTablePage({
  restaurant,
  tableId,
  tableToken,
  servedViaCustomDomain,
  cloudConnected,
  cloudStatusKnown,
  localOrders,
  localWaiterCalls,
  localPayments,
  onExit,
  onPlaceOrder,
  onCallWaiter,
  onCancelOrder,
  onCompletePayment,
}: GuestTablePageProps) {
  const isCloud = cloudConnected && !restaurant.isDemo;
  const [gate, setGate] = useState<GateState>('loading');
  const [payload, setPayload] = useState<GuestPayload | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const activeRef = useRef(true);

  const resolvedTableId = tableId;
  const localView = useMemo(() => {
    if (!resolvedTableId) return null;
    return {
      restaurant,
      orders: localOrders.filter(
        (o) => o.restaurantId === restaurant.id && o.tableId === resolvedTableId
      ),
      waiterCalls: localWaiterCalls.filter(
        (c) => c.restaurantId === restaurant.id && c.tableId === resolvedTableId
      ),
      payments: localPayments.filter(
        (p) => p.restaurantId === restaurant.id && p.tableId === resolvedTableId
      ),
    } satisfies GuestPayload;
  }, [restaurant, resolvedTableId, localOrders, localWaiterCalls, localPayments]);

  const loadGuest = useCallback(async () => {
    if (!isCloud) return;
    if (!resolvedTableId || !tableToken) {
      setGate('locked');
      setPayload(null);
      return;
    }
    const params = new URLSearchParams({
      table: resolvedTableId,
      k: tableToken,
    });
    if (servedViaCustomDomain) {
      params.set('domain', servedViaCustomDomain);
    } else {
      params.set('slug', restaurant.slug);
    }
    try {
      const res = await fetch(`/api/guest/table?${params.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (!activeRef.current) return;
      if (res.status === 401 || res.status === 403) {
        setGate('locked');
        setPayload(null);
        return;
      }
      if (!res.ok || !data.ok || !data.restaurant) {
        setGate((current) => (current === 'ready' ? 'ready' : 'error'));
        return;
      }
      setPayload({
        restaurant: data.restaurant as Restaurant,
        orders: Array.isArray(data.orders) ? data.orders : [],
        waiterCalls: Array.isArray(data.waiterCalls) ? data.waiterCalls : [],
        payments: Array.isArray(data.payments) ? data.payments : [],
      });
      setGate('ready');
    } catch {
      if (activeRef.current) {
        setGate((current) => (current === 'ready' ? 'ready' : 'error'));
      }
    }
  }, [isCloud, resolvedTableId, tableToken, servedViaCustomDomain, restaurant.slug]);

  // Reset the gate whenever the QR target changes.
  useEffect(() => {
    activeRef.current = true;
    setPayload(null);
    setGate('loading');
    return () => {
      activeRef.current = false;
    };
  }, [resolvedTableId, tableToken, restaurant.id]);

  // Local/demo workspaces are validated entirely in this browser.
  useEffect(() => {
    if (isCloud) return;
    if (!cloudStatusKnown) {
      setGate('loading');
      return;
    }
    if (
      resolvedTableId &&
      tableTokenMatches(restaurant.tables, resolvedTableId, tableToken) &&
      localView
    ) {
      setGate('ready');
    } else {
      setGate('locked');
    }
  }, [
    isCloud,
    cloudStatusKnown,
    restaurant.tables,
    resolvedTableId,
    tableToken,
    localView,
  ]);

  // Cloud guests receive only their own table's data. The server is the source
  // of truth, so editing the table id or removing ?k= reveals nothing.
  useEffect(() => {
    if (!isCloud) return;
    if (!cloudStatusKnown) {
      setGate('loading');
      return;
    }
    if (!resolvedTableId || !tableToken) {
      setGate('locked');
      return;
    }
    void loadGuest();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadGuest();
    }, 5000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void loadGuest();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isCloud, cloudStatusKnown, resolvedTableId, tableToken, loadGuest, retryKey]);

  const handlePlaceOrder = (
    restaurantId: string,
    tid: string,
    items: OrderLineItem[],
    kitchenNotes?: string
  ) => {
    const order = onPlaceOrder(restaurantId, tid, items, kitchenNotes, tableToken);
    if (order && isCloud) {
      setPayload((prev) =>
        prev ? { ...prev, orders: [order, ...prev.orders] } : prev
      );
      void loadGuest();
    }
    return order;
  };

  const handleCallWaiter = (
    restaurantId: string,
    tid: string,
    reason: string,
    note?: string
  ) => {
    const call = onCallWaiter(restaurantId, tid, reason, note, tableToken);
    if (isCloud) void loadGuest();
    return call;
  };

  const handleCancelOrder = (orderId: string) => {
    onCancelOrder(orderId, tableToken);
    if (isCloud) {
      setPayload((prev) =>
        prev ? { ...prev, orders: prev.orders.filter((o) => o.id !== orderId) } : prev
      );
      void loadGuest();
    }
  };

  const handleCompletePayment: GuestTablePageProps['onCompletePayment'] = (
    restaurantId,
    tid,
    tip,
    method,
    extras
  ) => {
    const receipt = onCompletePayment(
      restaurantId,
      tid,
      tip,
      method,
      extras,
      tableToken
    );
    if (isCloud) void loadGuest();
    return receipt;
  };

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen flex flex-col bg-[#FFFDFB]">
      <div className="flex-1">{children}</div>
      <footer className="py-4 flex items-center justify-center gap-1.5 text-xs text-[#52525B] border-t border-[#F3D8D8]/60 bg-white/70">
        <BrandLogo className="w-5 h-5" />
        <span>
          Powered by{' '}
          <button
            type="button"
            onClick={onExit}
            className="font-semibold text-[#18181B] hover:text-[#DC2626]"
          >
            Qarvia
          </button>
        </span>
      </footer>
    </div>
  );

  if (gate === 'loading') {
    return shell(
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-[#DC2626] animate-spin" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-[#2A0A0A]">Securing your table</h1>
          <p className="text-sm text-[#645454] mt-1">
            Checking the QR code before loading {restaurant.name}&apos;s menu.
          </p>
        </div>
      </div>
    );
  }

  if (gate === 'locked') {
    return shell(
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white border border-[#F5D5D5] rounded-3xl p-7 shadow-sm text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center">
            <LockKeyhole className="w-7 h-7 text-[#991B1B]" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-[#2A0A0A]">Scan your table QR</h1>
            <p className="text-sm text-[#645454] leading-relaxed">
              For your privacy, a table&apos;s order history and bill can only be opened
              from the QR code placed on that table. Changing the table number in the
              address bar does not work.
            </p>
          </div>
          <div className="rounded-2xl bg-[#FFFDFB] border border-[#F5D5D5] p-3.5 text-xs text-[#645454] flex items-start gap-2 text-left">
            <ShieldCheck
              className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              Every table QR carries its own private access key. Ask restaurant staff
              if the code on your table is damaged or missing.
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setGate('loading');
                setRetryKey((key) => key + 1);
                if (!isCloud) {
                  if (
                    resolvedTableId &&
                    tableTokenMatches(restaurant.tables, resolvedTableId, tableToken) &&
                    localView
                  ) {
                    setGate('ready');
                  } else {
                    setGate('locked');
                  }
                }
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#F5D5D5] bg-white hover:bg-[#FEF2F2] text-sm font-semibold text-[#2A0A0A]"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Try again
            </button>
            <button
              type="button"
              onClick={onExit}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#2A0A0A] hover:bg-[#450A0A] text-sm font-semibold text-white"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to Qarvia
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (gate === 'error') {
    return shell(
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white border border-[#F5D5D5] rounded-3xl p-7 shadow-sm text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center">
            <QrCode className="w-7 h-7 text-amber-800" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-[#2A0A0A]">Couldn&apos;t load this table</h1>
            <p className="text-sm text-[#645454] leading-relaxed">
              Check your connection and try again. If it keeps failing, ask restaurant
              staff for help.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setGate('loading');
              setRetryKey((key) => key + 1);
            }}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-sm font-semibold text-white"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const view = isCloud ? payload : localView;
  if (!view) {
    return shell(
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="text-sm text-[#645454]">Loading your table…</div>
      </div>
    );
  }

  return shell(
    <DinerTableView
      restaurant={view.restaurant}
      tableId={resolvedTableId!}
      tableToken={tableToken}
      servedViaCustomDomain={servedViaCustomDomain}
      orders={view.orders}
      waiterCalls={view.waiterCalls}
      payments={view.payments}
      onPlaceOrder={handlePlaceOrder}
      onCallWaiter={handleCallWaiter}
      onCancelOrder={handleCancelOrder}
      onCompletePayment={handleCompletePayment}
    />
  );
}
