import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Clock3, CreditCard, ExternalLink, Printer, Smartphone, TriangleAlert, Wallet } from 'lucide-react';
import type { PaymentMethod, PaymentRecord, Restaurant, TableConfig, TableOrder } from '../types';
import { Modal } from '../components/Modal';
import { errorText } from '../utils/api';
import { billTotal, round2 } from '../utils/bill';
import { escapeHtml, printDocument } from '../utils/print';
import { buildUpiPaymentUri, formatMoney, generateQrDataUrl } from '../utils/qr';
import type { GuestActions } from './GuestTablePage';

const METHOD_NAMES: Record<PaymentMethod, string> = { upi: 'UPI', razorpay: 'Card', cash: 'Cash' };
const TIPS = [0, 5, 10] as const;

interface RazorpayReply {
  razorpay_payment_id: string;
  razorpay_signature: string;
}
type RazorpayConstructor = new (options: Record<string, unknown>) => { open: () => void };

/** The card window's script is only fetched when a guest really pays by card. */
async function loadRazorpay(): Promise<RazorpayConstructor> {
  const holder = window as unknown as { Razorpay?: RazorpayConstructor };
  if (!holder.Razorpay) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        reject(new Error('blocked'));
      };
      document.head.appendChild(script);
    });
  }
  if (!holder.Razorpay) throw new Error('blocked');
  return holder.Razorpay;
}

export function printReceipt(restaurant: Restaurant, payment: PaymentRecord) {
  const money = (amount: number) => escapeHtml(formatMoney(amount, restaurant.currency));
  const row = (label: string, value: string, strong = false) =>
    `<tr class="${strong ? 'total' : ''}"><td>${label}</td><td>${value}</td></tr>`;
  printDocument(
    `Receipt ${payment.id}`,
    `body{font:14px/1.5 ui-monospace,Menlo,monospace;color:#111;padding:24px}
     main{max-width:320px;margin:auto}h1{font-size:20px;text-align:center;margin:0}
     p{text-align:center;margin:4px 0 16px;color:#555}table{width:100%;border-collapse:collapse}
     td{padding:4px 0}td:last-child{text-align:right}.total td{border-top:1px solid #111;font-weight:700}`,
    `<main><h1>${escapeHtml(restaurant.name)}</h1>
     <p>${escapeHtml(payment.tableLabel)}<br>${escapeHtml(new Date(payment.paidAt).toLocaleString())}</p>
     <table>${row('Subtotal', money(payment.subtotal))}${row('Tax', money(payment.tax))}
     ${payment.tip > 0 ? row('Tip', money(payment.tip)) : ''}${row('Total', money(payment.total), true)}
     ${row('Paid by', METHOD_NAMES[payment.method])}${payment.utr ? row('UTR', escapeHtml(payment.utr)) : ''}</table>
     <p>${payment.verificationStatus === 'verified' ? 'Paid. Thank you!' : 'Not confirmed by the restaurant yet'}</p></main>`
  );
}

interface PaySheetProps {
  open: boolean;
  onClose: () => void;
  restaurant: Restaurant;
  table: TableConfig;
  due: TableOrder[];
  payments: PaymentRecord[];
  actions: GuestActions;
}

export function PaySheet({ open, onClose, restaurant, table, due, payments, actions }: PaySheetProps) {
  const config = restaurant.paymentConfig;
  const methods = useMemo(() => {
    const list: { id: PaymentMethod; label: string; icon: typeof Wallet }[] = [];
    // UPI only moves rupees.
    if (config.upiEnabled && config.upiId && /^(₹|rs\.?|inr)$/i.test(restaurant.currency)) {
      list.push({ id: 'upi', label: 'UPI', icon: Smartphone });
    }
    if (config.razorpayEnabled && config.hasRazorpaySecret) {
      list.push({ id: 'razorpay', label: 'Card', icon: CreditCard });
    }
    if (config.cashEnabled) list.push({ id: 'cash', label: 'Cash', icon: Wallet });
    return list;
  }, [config, restaurant.currency]);

  const [picked, setPicked] = useState<PaymentMethod | null>(null);
  const [tipPercent, setTipPercent] = useState<number | 'custom'>(0);
  const [customTip, setCustomTip] = useState('');
  const [utr, setUtr] = useState('');
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');

  const method = methods.find((m) => m.id === picked)?.id ?? methods[0]?.id;
  const money = (amount: number) => formatMoney(amount, restaurant.currency);
  const bill = billTotal(due);
  const subtotal = round2(due.reduce((sum, order) => sum + order.subtotal, 0));
  const tip =
    method === 'cash'
      ? 0
      : tipPercent === 'custom'
        ? Math.max(0, round2(Number(customTip) || 0))
        : round2((subtotal * tipPercent) / 100);
  const total = round2(bill + tip);

  useEffect(() => {
    if (open) {
      setError('');
      setReference(`QV${Date.now().toString(36).toUpperCase()}`);
    }
  }, [open]);

  const upiLink =
    method === 'upi' && total > 0
      ? buildUpiPaymentUri({
          upiId: config.upiId,
          merchantName: config.merchantName || restaurant.name,
          amount: total,
          txnRef: reference,
          note: `${restaurant.name} ${table.label}`,
        })
      : '';

  useEffect(() => {
    if (!open || !upiLink) return;
    let current = true;
    generateQrDataUrl(upiLink)
      .then((url) => current && setQr(url))
      .catch(() => current && setQr(''));
    return () => {
      current = false;
    };
  }, [open, upiLink]);

  const payByCard = async () => {
    const cardBill = await actions.openCardBill(tip);
    let Razorpay: RazorpayConstructor;
    try {
      Razorpay = await loadRazorpay();
    } catch {
      setError('The card window could not open. Please pay another way.');
      setBusy(false);
      return;
    }
    new Razorpay({
      key: cardBill.keyId,
      amount: cardBill.amount,
      currency: cardBill.currency,
      name: restaurant.name,
      description: `${table.label} bill`,
      order_id: cardBill.orderId,
      theme: { color: restaurant.accentColor },
      modal: { ondismiss: () => setBusy(false) },
      handler: async (reply: RazorpayReply) => {
        try {
          await actions.pay({
            method: 'razorpay',
            tip,
            billToken: cardBill.billToken,
            razorpayPaymentId: reply.razorpay_payment_id,
            razorpaySignature: reply.razorpay_signature,
          });
        } catch (err) {
          setError(
            `${errorText(err)} If money left your account, show the staff this number: ${reply.razorpay_payment_id}`
          );
        } finally {
          setBusy(false);
        }
      },
    }).open();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !method) return;
    setError('');
    if (method === 'upi' && utr.length !== 12) {
      setError('Enter the 12-digit UTR from your UPI app.');
      return;
    }
    setBusy(true);
    try {
      if (method === 'razorpay') {
        await payByCard();
        return;
      }
      await actions.pay({ method, tip, utr: method === 'upi' ? utr : undefined });
      setUtr('');
      setBusy(false);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Pay the bill" subtitle={table.label}>
      <div className="space-y-5">
        {due.length > 0 && (
          <form onSubmit={submit} className="space-y-5">
            <div>
              <div className="m-hint">To pay</div>
              <div className="text-4xl font-extrabold tabular-nums" style={{ fontFamily: 'var(--m-body)' }}>
                {money(total)}
              </div>
              <div className="m-hint">
                Bill {money(bill)} with tax{tip > 0 ? `, tip ${money(tip)}` : ''}
              </div>
            </div>

            {methods.length === 0 ? (
              <p className="m-note">Please pay at the counter. Your waiter can help you.</p>
            ) : (
              <>
                <fieldset>
                  <legend className="m-label">Pay with</legend>
                  <div className="flex gap-2">
                    {methods.map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        type="button"
                        className="m-chip flex-1"
                        style={{ minHeight: 46 }}
                        aria-pressed={method === id}
                        onClick={() => {
                          setPicked(id);
                          setError('');
                        }}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                        {label}
                      </button>
                    ))}
                  </div>
                </fieldset>

                {method !== 'cash' && (
                  <fieldset>
                    <legend className="m-label">Add a tip (optional)</legend>
                    <div className="flex flex-wrap gap-2">
                      {[...TIPS, 'custom' as const].map((option) => (
                        <button
                          key={option}
                          type="button"
                          className="m-chip"
                          aria-pressed={tipPercent === option}
                          onClick={() => setTipPercent(option)}
                        >
                          {option === 0 ? 'No tip' : option === 'custom' ? 'Other' : `${option}%`}
                        </button>
                      ))}
                    </div>
                    {tipPercent === 'custom' && (
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="1"
                        value={customTip}
                        onChange={(e) => setCustomTip(e.target.value)}
                        aria-label="Tip amount"
                        placeholder="50"
                        className="m-field mt-2"
                      />
                    )}
                  </fieldset>
                )}

                {method === 'upi' && (
                  <div className="space-y-4">
                    <div className="m-card flex flex-col items-center gap-3 p-4 text-center">
                      {qr ? (
                        <img src={qr} alt={`UPI QR code for ${money(total)}`} className="h-44 w-44 rounded-lg bg-white" />
                      ) : (
                        <div className="skeleton h-44 w-44 rounded-lg" />
                      )}
                      <p className="m-hint break-all">
                        Pays <strong>{config.upiId}</strong> directly
                      </p>
                      <a href={upiLink} className="m-ghost">
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        Open my UPI app
                      </a>
                    </div>
                    <div>
                      <label htmlFor="utr" className="m-label">
                        12-digit UTR number
                      </label>
                      <input
                        id="utr"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={12}
                        value={utr}
                        onChange={(e) => setUtr(e.target.value.replace(/\D/g, ''))}
                        placeholder="434298112233"
                        className="m-field tracking-wider"
                      />
                      <p className="m-hint mt-1.5">
                        After paying, find this in your UPI app under the payment’s details. The restaurant checks it.
                      </p>
                    </div>
                  </div>
                )}
                {method === 'cash' && (
                  <p className="m-note">We will call your waiter to collect {money(total)} at {table.label}.</p>
                )}
                {error && (
                  <p role="alert" className="m-note flex gap-2 font-semibold">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    {error}
                  </p>
                )}
                <button type="submit" className="m-btn w-full" disabled={busy}>
                  {busy
                    ? 'One moment…'
                    : method === 'upi'
                      ? 'I have paid'
                      : method === 'cash'
                        ? 'Call waiter to collect cash'
                        : `Pay ${money(total)} by card`}
                </button>
              </>
            )}
          </form>
        )}

        {due.length === 0 && payments.length === 0 && (
          <p className="m-hint py-8 text-center">Nothing to pay yet. Your bill appears here once you order.</p>
        )}

        {payments.length > 0 && (
          <div className="space-y-3">
            {due.length > 0 && <h3 className="text-lg font-bold">Earlier payments</h3>}
            {payments.map((payment) => (
              <PaymentCard key={payment.id} payment={payment} restaurant={restaurant} />
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

const STATES = {
  verified: { icon: CheckCircle2, title: 'Paid. Thank you!', text: 'The restaurant has your payment.' },
  pending_verification: {
    icon: Clock3,
    title: 'Waiting for the restaurant',
    text: 'The staff will confirm it shortly. This page updates by itself.',
  },
  rejected: {
    icon: TriangleAlert,
    title: 'Not confirmed',
    text: 'The restaurant could not find this payment. Please talk to the staff.',
  },
} as const;

function PaymentCard({ payment, restaurant }: { payment: PaymentRecord; restaurant: Restaurant }) {
  const { icon: Icon, title, text } = STATES[payment.verificationStatus];
  const cash = payment.method === 'cash' && payment.verificationStatus === 'pending_verification';
  return (
    <article className="m-card flex gap-3 p-4">
      <Icon className="mt-0.5 h-5 w-5 shrink-0" style={{ color: 'var(--m-accent)' }} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-baseline justify-between gap-2">
          <strong>{cash ? 'Your waiter is coming to collect' : title}</strong>
          <span className="font-bold tabular-nums">{formatMoney(payment.total, restaurant.currency)}</span>
        </div>
        <p className="m-hint">
          {METHOD_NAMES[payment.method]}
          {payment.utr ? `, UTR ${payment.utr}` : ''}. {cash ? 'Keep the cash ready.' : text}
        </p>
        {payment.verificationStatus === 'verified' && (
          <button type="button" className="m-link inline-flex items-center gap-1.5" onClick={() => printReceipt(restaurant, payment)}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            Print receipt
          </button>
        )}
      </div>
    </article>
  );
}
