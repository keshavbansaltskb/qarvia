import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  ExternalLink,
  Globe,
  Minus,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Trash2,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import type {
  DietaryTag,
  MenuItem,
  OrderLineItem,
  PaymentMethod,
  PaymentRecord,
  Restaurant,
  TableOrder,
  WaiterCall,
  WaiterCallReason,
} from '../types';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';
import { CategoryIcon, DietaryBadges } from './DishArtwork';
import {
  buildUpiPaymentUri,
  formatMoney,
  formatRelativeTime,
  generateQrDataUrl,
} from '../utils/qr';

interface DinerTableViewProps {
  restaurant: Restaurant;
  tableId: string;
  /** Secret from this table's QR. Required for table-scoped API writes. */
  tableToken?: string;
  servedViaCustomDomain?: string;
  orders: TableOrder[];
  waiterCalls: WaiterCall[];
  payments: PaymentRecord[];
  onPlaceOrder: (
    restaurantId: string,
    tableId: string,
    items: OrderLineItem[],
    kitchenNotes?: string
  ) => TableOrder | null;
  onCallWaiter: (
    restaurantId: string,
    tableId: string,
    reason: string,
    note?: string
  ) => WaiterCall;
  onCancelOrder: (orderId: string) => void;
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
    }
  ) => PaymentRecord | null;
}

const WAITER_REASONS: WaiterCallReason[] = [
  'Need Assistance',
  'Refill Water',
  'Extra Cutlery / Napkins',
  'Allergen Question',
  'Request Paper Bill',
];

const DIETARY_FILTERS: { id: DietaryTag; label: string }[] = [
  { id: 'veg', label: 'Veg' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'gf', label: 'Gluten-Free' },
  { id: 'spicy', label: 'Spicy' },
  { id: 'chef-special', label: 'Chef Pick' },
];

export function DinerTableView({
  restaurant,
  tableId,
  tableToken,
  servedViaCustomDomain,
  orders,
  waiterCalls,
  payments,
  onPlaceOrder,
  onCallWaiter,
  onCancelOrder,
  onCompletePayment,
}: DinerTableViewProps) {
  const table =
    restaurant.tables.find((t) => t.id === tableId) ?? restaurant.tables[0];

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedDietary, setSelectedDietary] = useState<DietaryTag[]>([]);

  // Cart state
  const [cart, setCart] = useState<OrderLineItem[]>([]);
  const [kitchenNotes, setKitchenNotes] = useState('');

  // Modals
  const [customizingDish, setCustomizingDish] = useState<MenuItem | null>(null);
  const [dishQty, setDishQty] = useState(1);
  const [dishNote, setDishNote] = useState('');

  const [showCartModal, setShowCartModal] = useState(false);
  const [showOrdersModal, setShowOrdersModal] = useState(false);
  const [showPaidHistory, setShowPaidHistory] = useState(false);
  const [orderPendingRemoval, setOrderPendingRemoval] = useState<TableOrder | null>(null);
  const [showWaiterModal, setShowWaiterModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  // Waiter Call form
  const [waiterReason, setWaiterReason] = useState<string>('Need Assistance');
  const [waiterNote, setWaiterNote] = useState('');

  // Payment form
  const [tipPreset, setTipPreset] = useState<'0' | '10' | '15' | '18' | 'custom'>('10');
  const [customTip, setCustomTip] = useState('50');
  const [platformRazorpay, setPlatformRazorpay] = useState(false);
  const restaurantRazorpayReady =
    Boolean(restaurant.paymentConfig.razorpayKeyId) &&
    Boolean(
      restaurant.paymentConfig.razorpayKeySecret ||
        restaurant.paymentConfig.hasRazorpaySecret ||
        platformRazorpay
    );
  const razorpayAvailable =
    platformRazorpay ||
    (restaurant.paymentConfig.razorpayEnabled && restaurantRazorpayReady);
  const defaultMethod: PaymentMethod = restaurant.paymentConfig.upiEnabled
    ? 'upi'
    : razorpayAvailable
    ? 'razorpay'
    : 'cash';
  const [payMethod, setPayMethod] = useState<PaymentMethod>(defaultMethod);
  const [utrInput, setUtrInput] = useState('');
  const [upiQrUrl, setUpiQrUrl] = useState('');
  const [upiTxnRef] = useState(() => `TT${Date.now().toString().slice(-8)}`);
  const [payBusy, setPayBusy] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [latestReceipt, setLatestReceipt] = useState<PaymentRecord | null>(null);

  // Toast feedback
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  // Platform-level Razorpay makes card checkout available even before an owner
  // connects their own gateway keys.
  useEffect(() => {
    let active = true;
    fetch('/api/payments/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { razorpayEnabled?: boolean } | null) => {
        if (active && data?.razorpayEnabled) setPlatformRazorpay(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const showToast = (msg: string) => {
    setBannerMessage(msg);
    window.setTimeout(() => {
      setBannerMessage((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  const categories = useMemo(() => {
    const unique = Array.from(new Set(restaurant.menu.map((m) => m.category)));
    return ['All', ...unique];
  }, [restaurant.menu]);

  const filteredMenu = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return restaurant.menu.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (
        selectedDietary.length > 0 &&
        !selectedDietary.every((tag) => item.dietary.includes(tag))
      ) {
        return false;
      }
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.description.toLowerCase().includes(q) &&
        !item.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [restaurant.menu, selectedCategory, selectedDietary, searchQuery]);

  const tableOrders = useMemo(
    () => orders.filter((o) => o.restaurantId === restaurant.id && o.tableId === table?.id),
    [orders, restaurant.id, table?.id]
  );

  const unpaidOrders = useMemo(
    () => tableOrders.filter((o) => !o.paid),
    [tableOrders]
  );

  const paidTableOrders = useMemo(
    () => tableOrders.filter((o) => o.paid),
    [tableOrders]
  );

  const tableCalls = useMemo(
    () =>
      waiterCalls.filter((c) => c.restaurantId === restaurant.id && c.tableId === table?.id),
    [waiterCalls, restaurant.id, table?.id]
  );

  const activeCall = tableCalls.find((c) => c.status !== 'resolved');

  const tablePayments = useMemo(
    () =>
      payments.filter((p) => p.restaurantId === restaurant.id && p.tableId === table?.id),
    [payments, restaurant.id, table?.id]
  );

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const cartSubtotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const cartTax = cartSubtotal * restaurant.taxRate;

  const unpaidSubtotal = unpaidOrders.reduce((s, o) => s + o.subtotal, 0);
  const unpaidTax = unpaidOrders.reduce((s, o) => s + o.tax, 0);
  const unpaidPreTip = unpaidSubtotal + unpaidTax;

  const computedTip = useMemo(() => {
    if (tipPreset === 'custom') return Math.max(0, Number(customTip) || 0);
    const pct = Number(tipPreset) / 100;
    return Number((unpaidSubtotal * pct).toFixed(2));
  }, [tipPreset, customTip, unpaidSubtotal]);

  const grandTotal = Number((unpaidPreTip + computedTip).toFixed(2));

  const addQuickItem = (item: MenuItem) => {
    if (!item.available) return;
    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (c) => c.menuItemId === item.id && !c.notes
      );
      if (existingIdx >= 0) {
        return prev.map((c, idx) =>
          idx === existingIdx ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [
        ...prev,
        { menuItemId: item.id, name: item.name, price: item.price, quantity: 1 },
      ];
    });
  };

  const decrementQuickItem = (itemId: string) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menuItemId === itemId);
      if (idx < 0) return prev;
      if (prev[idx].quantity <= 1) {
        return prev.filter((_, i) => i !== idx);
      }
      return prev.map((c, i) =>
        i === idx ? { ...c, quantity: c.quantity - 1 } : c
      );
    });
  };

  const openDishCustomization = (item: MenuItem) => {
    setCustomizingDish(item);
    setDishQty(1);
    setDishNote('');
  };

  const handleConfirmCustomDish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customizingDish || !customizingDish.available) return;
    const cleanNote = dishNote.trim() || undefined;
    setCart((prev) => {
      const idx = prev.findIndex(
        (c) => c.menuItemId === customizingDish.id && (c.notes ?? '') === (cleanNote ?? '')
      );
      if (idx >= 0) {
        return prev.map((c, i) =>
          i === idx ? { ...c, quantity: c.quantity + dishQty } : c
        );
      }
      return [
        ...prev,
        {
          menuItemId: customizingDish.id,
          name: customizingDish.name,
          price: customizingDish.price,
          quantity: dishQty,
          notes: cleanNote,
        },
      ];
    });
    showToast(`Added ${dishQty}× ${customizingDish.name} to order`);
    setCustomizingDish(null);
  };

  const handlePlaceOrder = () => {
    if (!table || cart.length === 0) return;
    const order = onPlaceOrder(restaurant.id, table.id, cart, kitchenNotes);
    if (order) {
      setCart([]);
      setKitchenNotes('');
      setShowCartModal(false);
      setShowOrdersModal(true);
      showToast(`Order sent to ${restaurant.name} kitchen for ${table.label}!`);
    }
  };

  const handleSendWaiterCall = (e: React.FormEvent) => {
    e.preventDefault();
    if (!table) return;
    onCallWaiter(restaurant.id, table.id, waiterReason, waiterNote);
    setWaiterNote('');
    showToast(`Waiter summoned to ${table.label}: ${waiterReason}`);
  };

  const upiDeepLink = useMemo(() => {
    if (!restaurant.paymentConfig.upiEnabled || !restaurant.paymentConfig.upiId || grandTotal <= 0) {
      return '';
    }
    return buildUpiPaymentUri({
      upiId: restaurant.paymentConfig.upiId,
      merchantName: restaurant.paymentConfig.merchantName || restaurant.name,
      amount: grandTotal,
      txnRef: upiTxnRef,
      note: `${restaurant.name} - ${table?.label ?? ''}`,
    });
  }, [restaurant, grandTotal, upiTxnRef, table?.label]);

  useEffect(() => {
    if (!showPaymentModal || payMethod !== 'upi' || !upiDeepLink) {
      setUpiQrUrl('');
      return;
    }
    let cancelled = false;
    generateQrDataUrl(upiDeepLink, '#18181B')
      .then((url) => {
        if (!cancelled) setUpiQrUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showPaymentModal, payMethod, upiDeepLink]);

  const handleProcessPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!table || unpaidOrders.length === 0) return;
    setPaymentError('');

    if (payMethod === 'upi') {
      if (!restaurant.paymentConfig.upiEnabled || !restaurant.paymentConfig.upiId) {
        setPaymentError('Merchant UPI is not configured for this restaurant.');
        return;
      }
      setPayBusy(true);
      try {
        const resp = await fetch('/api/payments/upi-verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            txnRef: upiTxnRef,
            amount: grandTotal,
            utr: utrInput,
            paytmMid: restaurant.paymentConfig.paytmMid,
          }),
        });
        const data = (await resp.json()) as {
          ok?: boolean;
          verificationStatus?: 'verified' | 'pending_verification';
          utr?: string;
          error?: string;
        };
        if (!resp.ok || !data.ok) {
          setPaymentError(data.error || 'Please enter a valid 12-digit UTR number.');
          return;
        }
        const receipt = onCompletePayment(restaurant.id, table.id, computedTip, 'upi', {
          utr: data.utr || utrInput.trim(),
          verificationStatus: data.verificationStatus ?? 'pending_verification',
        });
        if (receipt) {
          setLatestReceipt(receipt);
          setUtrInput('');
          showToast(
            receipt.verificationStatus === 'verified'
              ? `UPI payment verified (${formatMoney(receipt.total, restaurant.currency)})!`
              : 'UTR submitted! Restaurant staff will confirm shortly.'
          );
        }
      } catch {
        setPaymentError('Unable to verify UPI payment right now.');
      } finally {
        setPayBusy(false);
      }
      return;
    }

    if (payMethod === 'razorpay') {
      if (!razorpayAvailable) {
        setPaymentError('Card payments are not configured for this restaurant yet.');
        return;
      }
      setPayBusy(true);
      try {
        const orderResp = await fetch('/api/payments/razorpay-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            restaurantId: restaurant.id,
            tableId: table.id,
            tableToken,
            tip: computedTip,
            amount: grandTotal,
            currency: restaurant.currency,
            receipt: `tt-${table.id}-${Date.now()}`,
          }),
        });
        const orderData = (await orderResp.json()) as {
          ok?: boolean;
          orderId?: string;
          amount?: number;
          currency?: string;
          keyId?: string;
          error?: string;
        };

        if (!orderResp.ok || !orderData.ok || !orderData.orderId) {
          setPaymentError(orderData.error || 'Could not initialize Razorpay checkout.');
          setPayBusy(false);
          return;
        }

        const RazorpayCtor = (window as unknown as { Razorpay?: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
        if (!RazorpayCtor) {
          setPaymentError('Razorpay checkout script failed to load.');
          setPayBusy(false);
          return;
        }

        const rzp = new RazorpayCtor({
          key: orderData.keyId,
          amount: orderData.amount,
          currency: orderData.currency,
          name: restaurant.name,
          description: `${table.label} Table Bill`,
          order_id: orderData.orderId,
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            const verifyResp = await fetch('/api/payments/razorpay-verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                restaurantId: restaurant.id,
                tableId: table.id,
                tableToken,
                ...response,
              }),
            });
            const verifyData = (await verifyResp.json()) as { ok?: boolean; error?: string };
            if (!verifyResp.ok || !verifyData.ok) {
              setPaymentError(verifyData.error || 'Payment signature verification failed.');
              setPayBusy(false);
              return;
            }
            const receipt = onCompletePayment(restaurant.id, table.id, computedTip, 'razorpay', {
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              verificationStatus: 'verified',
            });
            if (receipt) {
              setLatestReceipt(receipt);
              showToast(`Razorpay payment verified (${formatMoney(receipt.total, restaurant.currency)})!`);
            }
            setPayBusy(false);
          },
          modal: {
            ondismiss: () => setPayBusy(false),
          },
          theme: { color: restaurant.accentColor },
        });
        rzp.open();
      } catch {
        setPaymentError('Network error initializing Razorpay.');
        setPayBusy(false);
      }
      return;
    }

    // Cash at table
    const receipt = onCompletePayment(restaurant.id, table.id, computedTip, 'cash', {
      verificationStatus: 'verified',
    });
    if (receipt) {
      setLatestReceipt(receipt);
      showToast(`Cash checkout confirmed for ${table.label}!`);
    }
  };

  const handlePrintReceipt = (receipt: PaymentRecord) => {
    const win = window.open('', '_blank', 'width=460,height=680');
    if (!win) return;
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Receipt ${receipt.id}</title>
          <style>
            body { font-family: ui-monospace, SFMono-Regular, monospace; padding: 24px; color: #111; }
            .box { max-width: 340px; margin: auto; border: 1px dashed #666; padding: 20px; }
            h2 { margin: 0 0 4px; text-align: center; }
            .sub { text-align: center; font-size: 12px; color: #555; margin-bottom: 16px; }
            .row { display: flex; justify-content: space-between; margin: 6px 0; font-size: 13px; }
            .total { border-top: 1px solid #111; padding-top: 8px; margin-top: 8px; font-weight: 700; font-size: 15px; }
            .powered { display: flex; align-items: center; justify-content: center; gap: 6px; margin-top: 14px; font-size: 10px; color: #666; }
            .powered img { width: 16px; height: 16px; }
          </style>
        </head>
        <body>
          <div class="box">
            <h2>${restaurant.name}</h2>
            <div class="sub">${receipt.tableLabel} • Receipt ${receipt.id}</div>
            <div class="row"><span>Date</span><span>${new Date(receipt.paidAt).toLocaleString()}</span></div>
            <div class="row"><span>Method</span><span>${receipt.method.toUpperCase()}${receipt.last4 ? ` •••• ${receipt.last4}` : ''}</span></div>
            <hr />
            <div class="row"><span>Subtotal</span><span>${formatMoney(receipt.subtotal, restaurant.currency)}</span></div>
            <div class="row"><span>Tax</span><span>${formatMoney(receipt.tax, restaurant.currency)}</span></div>
            <div class="row"><span>Tip</span><span>${formatMoney(receipt.tip, restaurant.currency)}</span></div>
            <div class="row total"><span>Total Paid</span><span>${formatMoney(receipt.total, restaurant.currency)}</span></div>
          </div>
          <div class="powered"><img src="${window.location.origin}/brand-logo.png" alt="" /> Powered by Qarvia</div>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  if (!table) return null;

  if (restaurant.status === 'suspended') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-3">
        <div className="bg-white border border-[#F5D5D5] rounded-3xl p-8 shadow-sm space-y-2">
          <h1 className="text-2xl font-bold text-[#2A0A0A]">{restaurant.name}</h1>
          <p className="text-sm text-[#645454]">
            This restaurant storefront is currently paused by the platform administrator.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 pb-28 space-y-6">
      {/* Live Feedback Toast */}
      {bannerMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 right-4 z-40 max-w-sm bg-[#2A0A0A] text-white px-4 py-3 rounded-2xl shadow-xl border border-white/15 flex items-center gap-2.5 text-sm font-medium"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{bannerMessage}</span>
        </div>
      )}

      {/* Restaurant & Table Header */}
      <header className="bg-white border border-[#F5D5D5] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold text-white"
                style={{ backgroundColor: restaurant.accentColor }}
              >
                {restaurant.cuisineType}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]">
                <QrCode className="w-3 h-3" aria-hidden="true" />
                {table.label} • {table.zone}
              </span>
              {servedViaCustomDomain && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono">
                  <Globe className="w-3 h-3" aria-hidden="true" />
                  {servedViaCustomDomain}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#2A0A0A]">
              {restaurant.name}
            </h1>
            <p className="text-sm text-[#645454]">{restaurant.description}</p>
          </div>

          <div className="shrink-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-[11px] font-bold text-emerald-800">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Verified table QR
            </span>
          </div>
        </div>

        {/* Quick Table Actions: Call Waiter | Orders | Pay Bill */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#F5D5D5]/70">
          <button
            type="button"
            onClick={() => setShowWaiterModal(true)}
            className={`inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-sm font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] ${
              activeCall
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-[#FEF2F2] hover:bg-[#FECACA]/60 border-[#FECACA] text-[#991B1B]'
            }`}
          >
            <BellRing className={`w-4 h-4 ${activeCall ? 'animate-bounce' : ''}`} aria-hidden="true" />
            {activeCall
              ? activeCall.status === 'acknowledged'
                ? 'Waiter On The Way'
                : 'Waiter Requested...'
              : 'Call Waiter'}
          </button>

          <button
            type="button"
            onClick={() => setShowOrdersModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-sm font-semibold border border-[#F5D5D5] bg-white hover:bg-[#FFFDFB] text-[#2A0A0A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
          >
            <ChefHat className="w-4 h-4 text-[#DC2626]" aria-hidden="true" />
            Table Orders ({tableOrders.length})
          </button>

          <button
            type="button"
            onClick={() => {
              setLatestReceipt(null);
              setPaymentError('');
              setShowPaymentModal(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-sm font-semibold bg-[#2A0A0A] hover:bg-[#450A0A] text-white transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
          >
            <CreditCard className="w-4 h-4" aria-hidden="true" />
            {unpaidPreTip > 0
              ? `Pay Bill (${formatMoney(unpaidPreTip, restaurant.currency)})`
              : tablePayments.length > 0
              ? 'View Receipt / Paid'
              : 'Pay Table Bill'}
          </button>
        </div>
      </header>

      {/* Menu Search, Categories & Dietary Filters */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#645454] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${restaurant.name} menu...`}
              aria-label="Search menu items"
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[#F5D5D5] bg-white text-sm text-[#2A0A0A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
            />
          </div>

          <div className="flex flex-wrap gap-1.5 items-center">
            {DIETARY_FILTERS.map((df) => {
              const active = selectedDietary.includes(df.id);
              return (
                <button
                  key={df.id}
                  type="button"
                  onClick={() =>
                    setSelectedDietary((prev) =>
                      active ? prev.filter((t) => t !== df.id) : [...prev, df.id]
                    )
                  }
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] ${
                    active
                      ? 'bg-[#2A0A0A] text-white border-[#2A0A0A]'
                      : 'bg-white text-[#645454] border-[#F5D5D5] hover:bg-[#FEF2F2]'
                  }`}
                >
                  {df.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] ${
                selectedCategory === cat
                  ? 'bg-[#DC2626] text-white border-[#DC2626] shadow-sm'
                  : 'bg-white text-[#2A0A0A] border-[#F5D5D5] hover:bg-[#FEF2F2]'
              }`}
            >
              {cat !== 'All' && <CategoryIcon category={cat} className="w-3.5 h-3.5" />}
              {cat}
            </button>
          ))}
        </div>
      </section>

      {/* Menu Grid */}
      <section aria-label="Restaurant Menu">
        {filteredMenu.length === 0 ? (
          <div className="bg-white border border-[#F5D5D5] rounded-2xl p-10 text-center space-y-2">
            <UtensilsCrossed className="w-8 h-8 mx-auto text-[#DC2626]" aria-hidden="true" />
            <h2 className="text-lg font-bold text-[#2A0A0A]">No matching dishes</h2>
            <p className="text-sm text-[#645454]">
              Try clearing your filters or ask the restaurant staff to add dishes in the Menu Builder.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredMenu.map((item) => {
              const qtyInCart = cart
                .filter((c) => c.menuItemId === item.id)
                .reduce((s, c) => s + c.quantity, 0);

              return (
                <article
                  key={item.id}
                  className={`bg-white border rounded-2xl p-4 sm:p-5 shadow-sm transition-all flex flex-col justify-between gap-4 ${
                    item.available
                      ? 'border-[#F5D5D5] hover:shadow-md'
                      : 'border-slate-200 bg-slate-50 opacity-70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#645454]">
                        <span className="inline-flex items-center gap-1 text-[#DC2626]">
                          <CategoryIcon category={item.category} className="w-3.5 h-3.5" />
                          {item.category}
                        </span>
                        <span aria-hidden="true">•</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {item.prepMinutes}m
                        </span>
                        {item.calories && (
                          <>
                            <span aria-hidden="true">•</span>
                            <span>{item.calories} kcal</span>
                          </>
                        )}
                      </div>

                      <h3 className="text-lg font-bold text-[#2A0A0A] leading-snug">
                        {item.name}
                      </h3>

                      <p className="text-sm text-[#645454] leading-relaxed">
                        {item.description}
                      </p>

                      <DietaryBadges tags={item.dietary} />
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-lg font-bold text-[#2A0A0A]">
                        {formatMoney(item.price, restaurant.currency)}
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#F5D5D5]/70 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={!item.available}
                      onClick={() => openDishCustomization(item)}
                      className="text-xs font-semibold text-[#645454] hover:text-[#2A0A0A] underline underline-offset-2 disabled:opacity-40"
                    >
                      Customize / Add Note
                    </button>

                    {!item.available ? (
                      <span className="px-3 py-1.5 rounded-xl bg-slate-200 text-slate-700 text-xs font-bold">
                        Currently Sold Out
                      </span>
                    ) : qtyInCart > 0 ? (
                      <div className="inline-flex items-center gap-2 bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-1">
                        <button
                          type="button"
                          onClick={() => decrementQuickItem(item.id)}
                          aria-label={`Remove one ${item.name}`}
                          className="p-1.5 rounded-lg bg-white text-[#2A0A0A] hover:bg-[#DC2626] hover:text-white transition-colors"
                        >
                          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-6 text-center text-sm font-bold text-[#2A0A0A]">
                          {qtyInCart}
                        </span>
                        <button
                          type="button"
                          onClick={() => addQuickItem(item)}
                          aria-label={`Add one more ${item.name}`}
                          className="p-1.5 rounded-lg bg-[#DC2626] text-white hover:bg-[#B91C1C] transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addQuickItem(item)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        Add to Order
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Sticky Bottom Cart Bar */}
      {cartCount > 0 && (
        <div className="fixed bottom-4 inset-x-4 z-30 max-w-3xl mx-auto">
          <button
            type="button"
            onClick={() => setShowCartModal(true)}
            className="w-full flex items-center justify-between gap-4 px-5 py-4 rounded-2xl bg-[#2A0A0A] hover:bg-[#450A0A] text-white shadow-2xl border border-white/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
          >
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#DC2626] text-sm font-bold">
                {cartCount}
              </span>
              <div className="text-left">
                <div className="text-sm font-bold">Review &amp; Place Order</div>
                <div className="text-xs text-rose-100/80">
                  {table.label} • {restaurant.name}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 text-base font-bold">
              <span>{formatMoney(cartSubtotal, restaurant.currency)}</span>
              <ShoppingBag className="w-5 h-5" aria-hidden="true" />
            </div>
          </button>
        </div>
      )}

      {/* MODAL: CUSTOMIZE DISH */}
      <Modal
        open={Boolean(customizingDish)}
        onClose={() => setCustomizingDish(null)}
        title={customizingDish?.name ?? ''}
        subtitle={
          customizingDish
            ? `${formatMoney(customizingDish.price, restaurant.currency)} • ${customizingDish.prepMinutes} mins`
            : undefined
        }
      >
        {customizingDish && (
          <form onSubmit={handleConfirmCustomDish} className="space-y-4">
            <p className="text-sm text-[#645454]">{customizingDish.description}</p>
            <DietaryBadges tags={customizingDish.dietary} />

            <div>
              <label htmlFor="dish-custom-note" className="block text-xs font-bold text-[#2A0A0A]">
                Special Instructions / Allergies
              </label>
              <textarea
                id="dish-custom-note"
                rows={2}
                value={dishNote}
                onChange={(e) => setDishNote(e.target.value)}
                placeholder="e.g. No onions, sauce on the side, extra spicy..."
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F5D5D5] text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <div className="inline-flex items-center gap-3 bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-1.5">
                <button
                  type="button"
                  onClick={() => setDishQty((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="p-2 rounded-lg bg-white text-[#2A0A0A]"
                >
                  <Minus className="w-4 h-4" aria-hidden="true" />
                </button>
                <span className="w-6 text-center font-bold">{dishQty}</span>
                <button
                  type="button"
                  onClick={() => setDishQty((q) => q + 1)}
                  aria-label="Increase quantity"
                  className="p-2 rounded-lg bg-[#DC2626] text-white"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <button
                type="submit"
                className="px-5 py-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold shadow-sm"
              >
                Add {formatMoney(customizingDish.price * dishQty, restaurant.currency)}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL: CART & ORDER SUBMISSION */}
      <Modal
        open={showCartModal}
        onClose={() => setShowCartModal(false)}
        title={`Your Order — ${table.label}`}
        subtitle={restaurant.name}
      >
        {cart.length === 0 ? (
          <div className="py-8 text-center text-sm text-[#645454]">
            Your cart is empty. Add dishes from the menu to send an order to the kitchen.
          </div>
        ) : (
          <div className="space-y-4">
            <ul className="divide-y divide-[#F5D5D5]">
              {cart.map((line, idx) => (
                <li key={`${line.menuItemId}-${idx}`} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm text-[#2A0A0A]">{line.name}</div>
                    {line.notes && (
                      <div className="text-xs text-[#A16207] mt-0.5">Note: {line.notes}</div>
                    )}
                    <div className="text-xs text-[#645454] mt-0.5">
                      {formatMoney(line.price, restaurant.currency)} each
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="inline-flex items-center gap-1.5 bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-1">
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev[idx].quantity <= 1
                              ? prev.filter((_, i) => i !== idx)
                              : prev.map((c, i) =>
                                  i === idx ? { ...c, quantity: c.quantity - 1 } : c
                                )
                          )
                        }
                        aria-label={`Decrease ${line.name}`}
                        className="p-1 rounded bg-white text-[#2A0A0A]"
                      >
                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <span className="w-5 text-center text-xs font-bold">{line.quantity}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev.map((c, i) =>
                              i === idx ? { ...c, quantity: c.quantity + 1 } : c
                            )
                          )
                        }
                        aria-label={`Increase ${line.name}`}
                        className="p-1 rounded bg-[#DC2626] text-white"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <span className="w-16 text-right font-bold text-sm">
                      {formatMoney(line.price * line.quantity, restaurant.currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove ${line.name} from order`}
                      className="p-1.5 rounded-lg border border-[#F5D5D5] text-[#645454] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div>
              <label htmlFor="kitchen-note" className="block text-xs font-bold text-[#2A0A0A]">
                Note for Kitchen (Optional)
              </label>
              <input
                id="kitchen-note"
                type="text"
                value={kitchenNotes}
                onChange={(e) => setKitchenNotes(e.target.value)}
                placeholder="e.g. Please bring starters together"
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F5D5D5] text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
              />
            </div>

            <div className="bg-[#FFFDFB] border border-[#F5D5D5] rounded-2xl p-4 space-y-1.5 text-sm">
              <div className="flex justify-between text-[#645454]">
                <span>Subtotal</span>
                <span>{formatMoney(cartSubtotal, restaurant.currency)}</span>
              </div>
              <div className="flex justify-between text-[#645454]">
                <span>Estimated Tax ({Math.round(restaurant.taxRate * 100)}%)</span>
                <span>{formatMoney(cartTax, restaurant.currency)}</span>
              </div>
              <div className="flex justify-between font-bold text-base text-[#2A0A0A] pt-1.5 border-t border-[#F5D5D5]">
                <span>Order Total</span>
                <span>{formatMoney(cartSubtotal + cartTax, restaurant.currency)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handlePlaceOrder}
              className="w-full py-3.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-sm shadow-md transition-colors"
            >
              Send Order to Kitchen
            </button>
          </div>
        )}
      </Modal>

      {/* MODAL: LIVE TABLE ORDERS */}
      <Modal
        open={showOrdersModal}
        onClose={() => setShowOrdersModal(false)}
        title={`Live Orders — ${table.label}`}
        subtitle="Track preparation progress across all rounds at your table."
      >
        {tableOrders.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#645454]">
            <ShoppingBag className="w-8 h-8 mx-auto mb-2 text-[#F5D5D5]" aria-hidden="true" />
            No orders placed yet for {table.label}.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#F5D5D5] bg-[#FFFDFB] px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] uppercase tracking-wider font-bold text-[#645454]">
                  Current bill
                </div>
                <div className="text-2xl font-extrabold text-[#2A0A0A]">
                  {formatMoney(unpaidPreTip, restaurant.currency)}
                </div>
                <div className="text-[11px] text-[#645454]">
                  {unpaidOrders.length} active order{unpaidOrders.length === 1 ? '' : 's'}
                  {' · '}excludes tip
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#FEF2F2] border border-[#FECACA] text-xs font-bold text-[#991B1B]">
                {table.label}
              </span>
            </div>

            {unpaidOrders.length === 0 ? (
              <div className="py-4 text-center text-sm text-[#645454]">
                Every order at this table is paid. Add more dishes below whenever you like.
              </div>
            ) : (
              <div className="space-y-3">
                {unpaidOrders.map((order) => (
                  <div
                    key={order.id}
                    className="border border-[#F5D5D5] rounded-2xl p-4 space-y-2.5 bg-white"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold capitalize bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]">
                          {order.status}
                        </span>
                        <span className="text-[11px] text-[#645454] truncate">
                          Added {formatRelativeTime(order.createdAt)}
                        </span>
                      </div>
                      {order.status !== 'served' && (
                        <button
                          type="button"
                          onClick={() => {
                            setOrderPendingRemoval(order);
                            setShowOrdersModal(false);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#FECACA] text-[11px] font-bold text-[#991B1B] hover:bg-[#FEF2F2] shrink-0"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          Remove
                        </button>
                      )}
                    </div>

                    <ul className="space-y-1 text-sm">
                      {order.items.map((line, i) => (
                        <li key={`${order.id}-${i}`} className="flex justify-between gap-3">
                          <span className="text-[#2A0A0A]">
                            {line.quantity}× {line.name}
                          </span>
                          <span className="font-semibold text-[#2A0A0A]">
                            {formatMoney(line.price * line.quantity, restaurant.currency)}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <div className="pt-2 border-t border-[#F5D5D5] flex justify-between text-sm font-bold text-[#2A0A0A]">
                      <span>Total with tax</span>
                      <span>{formatMoney(order.subtotal + order.tax, restaurant.currency)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {paidTableOrders.length > 0 && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowPaidHistory((prev) => !prev)}
                  className="w-full py-2.5 rounded-xl border border-[#F5D5D5] bg-[#FFFDFB] text-xs font-semibold text-[#645454] hover:bg-[#FEF2F2]"
                >
                  {showPaidHistory ? 'Hide paid history' : 'Show paid history'} (
                  {paidTableOrders.length})
                </button>
                {showPaidHistory && (
                  <div className="mt-2 space-y-2">
                    {paidTableOrders.map((order) => (
                      <div
                        key={order.id}
                        className="border border-[#F5D5D5] rounded-xl px-3.5 py-3 bg-white/60 text-sm space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#645454]">
                            {formatRelativeTime(order.createdAt)}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            Paid
                          </span>
                        </div>
                        {order.items.map((line, i) => (
                          <div key={`${order.id}-h-${i}`} className="flex justify-between gap-3">
                            <span className="text-[#645454]">
                              {line.quantity}× {line.name}
                            </span>
                            <span className="font-semibold text-[#2A0A0A]">
                              {formatMoney(line.price * line.quantity, restaurant.currency)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {unpaidPreTip > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowOrdersModal(false);
                  setLatestReceipt(null);
                  setShowPaymentModal(true);
                }}
                className="w-full py-3 rounded-xl bg-[#2A0A0A] hover:bg-[#450A0A] text-white font-semibold text-sm"
              >
                Proceed to Complete Payment ({formatMoney(unpaidPreTip, restaurant.currency)})
              </button>
            )}
          </div>
        )}
      </Modal>

      {/* MODAL: CALL WAITER */}
      <Modal
        open={showWaiterModal}
        onClose={() => setShowWaiterModal(false)}
        title={`Call Waiter — ${table.label}`}
        subtitle={`Alert floor staff at ${restaurant.name}`}
      >
        <div className="space-y-5">
          {tableCalls.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#645454]">
                Recent Table Requests
              </div>
              {tableCalls.slice(0, 3).map((call) => (
                <div
                  key={call.id}
                  className="p-3 rounded-xl border border-[#F5D5D5] bg-[#FFFDFB] flex items-center justify-between gap-2 text-sm"
                >
                  <div>
                    <div className="font-bold text-[#2A0A0A]">{call.reason}</div>
                    {call.note && <div className="text-xs text-[#645454]">{call.note}</div>}
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold capitalize ${
                      call.status === 'open'
                        ? 'bg-red-100 text-red-800'
                        : call.status === 'acknowledged'
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {call.status === 'acknowledged' ? 'On the way' : call.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleSendWaiterCall} className="space-y-4">
            <div>
              <span className="block text-xs font-bold text-[#2A0A0A] mb-2">
                Select Request
              </span>
              <div className="flex flex-wrap gap-2">
                {WAITER_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setWaiterReason(reason)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      waiterReason === reason
                        ? 'bg-[#DC2626] text-white border-[#DC2626]'
                        : 'bg-white text-[#2A0A0A] border-[#F5D5D5] hover:bg-[#FEF2F2]'
                    }`}
                  >
                    {reason}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="waiter-note" className="block text-xs font-bold text-[#2A0A0A]">
                Additional Note (Optional)
              </label>
              <input
                id="waiter-note"
                type="text"
                value={waiterNote}
                onChange={(e) => setWaiterNote(e.target.value)}
                placeholder="e.g. Sparkling water, child high chair..."
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F5D5D5] text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-sm shadow-sm"
            >
              <BellRing className="w-4 h-4" aria-hidden="true" />
              Send Request to Waiter
            </button>
          </form>
        </div>
      </Modal>

      {/* MODAL: COMPLETE PAYMENT */}
      <Modal
        open={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        title={latestReceipt ? 'Payment Complete' : `Complete Payment — ${table.label}`}
        subtitle={restaurant.name}
      >
        {latestReceipt ? (
          (() => {
            const liveReceipt =
              tablePayments.find((p) => p.id === latestReceipt.id) ?? latestReceipt;
            const isPendingVerify = liveReceipt.verificationStatus === 'pending_verification';
            return (
              <div className="space-y-4">
                <div
                  className={`p-5 rounded-2xl border text-center space-y-2 ${
                    isPendingVerify
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-emerald-50 border-emerald-200'
                  }`}
                >
                  <CheckCircle2
                    className={`w-10 h-10 mx-auto ${
                      isPendingVerify ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                    aria-hidden="true"
                  />
                  <h3 className="text-lg font-bold text-[#18181B]">
                    {isPendingVerify
                      ? 'UPI Reference Submitted — Awaiting Confirmation'
                      : `Thank you for dining at ${restaurant.name}!`}
                  </h3>
                  <p className="text-sm text-[#52525B]">
                    Receipt <span className="font-mono font-bold">{liveReceipt.id}</span>
                    {liveReceipt.utr ? ` • UTR ${liveReceipt.utr}` : ''}
                    {liveReceipt.razorpayPaymentId
                      ? ` • ${liveReceipt.razorpayPaymentId}`
                      : ''}
                  </p>
                </div>

                <div className="border border-[#F5D5D5] rounded-2xl p-4 space-y-2 text-sm bg-[#FFFDFB]">
                  <div className="flex justify-between">
                    <span className="text-[#645454]">Table</span>
                    <span className="font-semibold">{liveReceipt.tableLabel}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#645454]">Method</span>
                    <span className="font-semibold uppercase">{liveReceipt.method}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#645454]">Status</span>
                    <span className="font-semibold capitalize">
                      {liveReceipt.verificationStatus.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#645454]">Subtotal</span>
                    <span>{formatMoney(liveReceipt.subtotal, restaurant.currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#645454]">Tax</span>
                    <span>{formatMoney(liveReceipt.tax, restaurant.currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#645454]">Tip</span>
                    <span>{formatMoney(liveReceipt.tip, restaurant.currency)}</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-[#F5D5D5] text-base font-bold text-[#2A0A0A]">
                    <span>Total Paid</span>
                    <span>{formatMoney(liveReceipt.total, restaurant.currency)}</span>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handlePrintReceipt(liveReceipt)}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-xl border border-[#2A0A0A] text-sm font-semibold text-[#2A0A0A] hover:bg-[#FEF2F2]"
                  >
                    <Printer className="w-4 h-4" aria-hidden="true" />
                    Print Receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPaymentModal(false)}
                    className="flex-1 py-3 rounded-xl bg-[#2A0A0A] text-white text-sm font-semibold"
                  >
                    Done
                  </button>
                </div>
              </div>
            );
          })()
        ) : unpaidOrders.length === 0 ? (
          <div className="space-y-4">
            <div className="py-6 text-center space-y-2">
              <Receipt className="w-9 h-9 mx-auto text-[#645454]" aria-hidden="true" />
              <h3 className="text-base font-bold text-[#2A0A0A]">No unpaid balance</h3>
              <p className="text-sm text-[#645454]">
                Place an order from the menu first, or view your recent paid receipts below.
              </p>
            </div>
            {tablePayments.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-[#645454]">
                  Paid Receipts for {table.label}
                </div>
                {tablePayments.map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-xl border border-[#F5D5D5] flex items-center justify-between text-sm"
                  >
                    <div>
                      <div className="font-bold">{formatMoney(p.total, restaurant.currency)}</div>
                      <div className="text-xs text-[#645454] font-mono">{p.id}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePrintReceipt(p)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#F5D5D5] text-xs font-semibold hover:bg-[#FEF2F2]"
                    >
                      <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                      Receipt
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleProcessPayment} className="space-y-4">
            <div className="bg-[#FFFDFB] border border-[#F5D5D5] rounded-2xl p-4 space-y-1.5 text-sm">
              <div className="text-xs font-bold uppercase tracking-wider text-[#645454] mb-1">
                Bill Summary ({unpaidOrders.length} order{unpaidOrders.length > 1 ? 's' : ''})
              </div>
              <div className="flex justify-between text-[#645454]">
                <span>Subtotal</span>
                <span>{formatMoney(unpaidSubtotal, restaurant.currency)}</span>
              </div>
              <div className="flex justify-between text-[#645454]">
                <span>Tax</span>
                <span>{formatMoney(unpaidTax, restaurant.currency)}</span>
              </div>
              <div className="flex justify-between text-[#645454]">
                <span>Tip</span>
                <span>{formatMoney(computedTip, restaurant.currency)}</span>
              </div>
              <div className="flex justify-between font-bold text-base text-[#2A0A0A] pt-2 border-t border-[#F5D5D5]">
                <span>Total Due</span>
                <span>{formatMoney(grandTotal, restaurant.currency)}</span>
              </div>
            </div>

            {/* Tip Selector */}
            <div>
              <span className="block text-xs font-bold text-[#2A0A0A] mb-1.5">
                Add Gratuity / Tip
              </span>
              <div className="grid grid-cols-5 gap-1.5">
                {(['0', '10', '15', '18', 'custom'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTipPreset(preset)}
                    className={`py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      tipPreset === preset
                        ? 'bg-[#2A0A0A] text-white border-[#2A0A0A]'
                        : 'bg-white text-[#2A0A0A] border-[#F5D5D5] hover:bg-[#FEF2F2]'
                    }`}
                  >
                    {preset === 'custom' ? 'Custom' : `${preset}%`}
                  </button>
                ))}
              </div>
              {tipPreset === 'custom' && (
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.50"
                  value={customTip}
                  onChange={(e) => setCustomTip(e.target.value)}
                  aria-label="Custom tip amount"
                  className="mt-2 w-full px-3.5 py-2 rounded-xl border border-[#F5D5D5] text-sm"
                />
              )}
            </div>

            {/* Payment Method */}
            <div>
              <span className="block text-xs font-bold text-[#2A0A0A] mb-1.5">
                Choose Payment Method
              </span>
              <div className="grid grid-cols-3 gap-2">
                {restaurant.paymentConfig.upiEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      setPayMethod('upi');
                      setPaymentError('');
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-semibold border transition-colors ${
                      payMethod === 'upi'
                        ? 'bg-[#DC2626] text-white border-[#DC2626]'
                        : 'bg-white text-[#2A0A0A] border-[#F5D5D5] hover:bg-[#FEF2F2]'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                    UPI (0% Fee)
                  </button>
                )}

                {razorpayAvailable && (
                  <button
                    type="button"
                    onClick={() => {
                      setPayMethod('razorpay');
                      setPaymentError('');
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-semibold border transition-colors ${
                      payMethod === 'razorpay'
                        ? 'bg-[#DC2626] text-white border-[#DC2626]'
                        : 'bg-white text-[#2A0A0A] border-[#F5D5D5] hover:bg-[#FEF2F2]'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                    Card / Razorpay
                  </button>
                )}

                {restaurant.paymentConfig.cashEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      setPayMethod('cash');
                      setPaymentError('');
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-semibold border transition-colors ${
                      payMethod === 'cash'
                        ? 'bg-[#DC2626] text-white border-[#DC2626]'
                        : 'bg-white text-[#2A0A0A] border-[#F5D5D5] hover:bg-[#FEF2F2]'
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                    Cash at Table
                  </button>
                )}
              </div>
            </div>

            {payMethod === 'upi' && (
              <div className="p-4 rounded-2xl bg-[#FFFDFB] border border-[#F5D5D5] space-y-3">
                <div className="flex flex-col items-center text-center space-y-2">
                  {upiQrUrl && (
                    <img
                      src={upiQrUrl}
                      alt="Dynamic UPI Payment QR"
                      className="w-40 h-40 rounded-xl border border-[#F5D5D5] p-1 bg-white"
                    />
                  )}
                  <div className="text-xs text-[#52525B]">
                    Pay <strong>{formatMoney(grandTotal, restaurant.currency)}</strong> directly to{' '}
                    <code className="font-mono font-bold text-[#18181B]">
                      {restaurant.paymentConfig.upiId}
                    </code>
                  </div>
                  {upiDeepLink && (
                    <a
                      href={upiDeepLink}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#18181B] text-white text-xs font-semibold hover:bg-zinc-800"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      Open GPay / PhonePe / Paytm
                    </a>
                  )}
                </div>

                <div>
                  <label htmlFor="utr-input" className="block text-xs font-bold text-[#18181B]">
                    Enter 12-Digit UPI UTR / Reference Number *
                  </label>
                  <input
                    id="utr-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    value={utrInput}
                    onChange={(e) => setUtrInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="e.g. 434298112233"
                    className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F5D5D5] text-sm font-mono"
                  />
                  <p className="mt-1 text-[11px] text-[#52525B]">
                    After paying via UPI, enter the 12-digit UTR shown in your UPI app for instant confirmation.
                  </p>
                </div>
              </div>
            )}

            {payMethod === 'razorpay' && (
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
                Clicking below opens Razorpay’s secure checkout for Cards, Netbanking, Wallets, and UPI.
              </div>
            )}

            {payMethod === 'cash' && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Confirming marks your tab settled by cash—our waiter will collect payment at {table.label}.
              </div>
            )}

            {paymentError && (
              <p role="alert" className="text-xs font-semibold text-[#DC2626]">
                {paymentError}
              </p>
            )}

            <button
              type="submit"
              disabled={payBusy}
              className="w-full py-3.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-sm shadow-md transition-colors disabled:opacity-50"
            >
              {payBusy
                ? 'Processing Payment...'
                : payMethod === 'upi'
                ? `Submit UTR & Complete • ${formatMoney(grandTotal, restaurant.currency)}`
                : payMethod === 'razorpay'
                ? `Pay via Razorpay • ${formatMoney(grandTotal, restaurant.currency)}`
                : `Confirm Cash Payment • ${formatMoney(grandTotal, restaurant.currency)}`}
            </button>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(orderPendingRemoval)}
        title="Remove this order?"
        description={
          orderPendingRemoval
            ? `Remove this order from ${table.label}? The kitchen will stop preparing it and the bill will update immediately.`
            : ''
        }
        confirmLabel="Remove order"
        cancelLabel="Keep order"
        onCancel={() => {
          setOrderPendingRemoval(null);
          setShowOrdersModal(true);
        }}
        onConfirm={() => {
          const order = orderPendingRemoval;
          setOrderPendingRemoval(null);
          if (order) {
            onCancelOrder(order.id);
            showToast('Order removed. Your updated bill is ready.');
          }
          setShowOrdersModal(true);
        }}
      />
    </div>
  );
}
