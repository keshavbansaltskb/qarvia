import { useState } from 'react';
import { Check, Printer, Smartphone, Wallet, X } from 'lucide-react';
import type { PaymentRecord } from '../../types';
import type { Workspace, WorkspaceActions } from '../../store/useRestaurantStore';
import { printReceipt } from '../../guest/PaySheet';
import { billTotal, openOrders } from '../../utils/bill';
import { formatMoney, formatRelativeTime } from '../../utils/qr';
import { ConfirmDialog } from '../ConfirmDialog';
import { SettleDialog } from './SettleDialog';

const METHOD = { upi: 'UPI', razorpay: 'Card', cash: 'Cash' } as const;
const STATE = { verified: 'Received', pending_verification: 'To check', rejected: 'Rejected' } as const;

export function SalesPage({ workspace, actions }: { workspace: Workspace; actions: WorkspaceActions }) {
  const { restaurant, orders, payments } = workspace;
  const [confirming, setConfirming] = useState<PaymentRecord | null>(null);
  const [rejecting, setRejecting] = useState<PaymentRecord | null>(null);
  const [settling, setSettling] = useState<{ id: string; label: string } | null>(null);
  const money = (amount: number) => formatMoney(amount, restaurant.currency);

  const waiting = payments.filter((p) => p.verificationStatus === 'pending_verification');
  const received = payments.filter((p) => p.verificationStatus === 'verified');
  const unpaid = openOrders(orders, payments);
  const bills = [...new Map(unpaid.map((o) => [o.tableId, o.tableLabel]))].map(([id, label]) => ({
    id,
    label,
    total: billTotal(unpaid.filter((o) => o.tableId === id)),
  }));
  const sum = (list: PaymentRecord[], key: 'total' | 'tip') => list.reduce((total, p) => total + p[key], 0);

  return (
    <div className="space-y-7">
      <section>
        <h2 className="text-xl font-bold">To check</h2>
        {waiting.length === 0 ? (
          <p className="mt-2 text-slate">Nothing to check. When a guest pays by UPI or asks to pay cash, it shows here.</p>
        ) : (
          <>
            <p className="mt-1 text-slate">
              For UPI, find the UTR number in your bank or UPI app first. Confirm only once the money is with you.
            </p>
            <ul className="mt-4 grid gap-3 lg:grid-cols-2">
              {waiting.map((p) => {
                const Icon = p.method === 'cash' ? Wallet : Smartphone;
                return (
                  <li key={p.id} className="rounded-2xl border-2 border-ember bg-white p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-lg font-bold">{p.tableLabel}</div>
                        <div className="flex items-center gap-1.5 text-sm text-slate">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                          {METHOD[p.method]}, {formatRelativeTime(p.paidAt)}
                        </div>
                      </div>
                      <div className="text-2xl font-extrabold tabular-nums">{money(p.total)}</div>
                    </div>
                    {p.utr && (
                      <p className="mt-3 rounded-xl bg-glow px-4 py-2.5 text-sm">
                        UTR <strong className="font-mono text-base tracking-wider">{p.utr}</strong>
                      </p>
                    )}
                    <div className="mt-4 flex gap-2">
                      <button type="button" className="m-btn flex-1" onClick={() => setConfirming(p)}>
                        <Check className="h-4 w-4" aria-hidden="true" /> {p.method === 'cash' ? 'Got the cash' : 'Money received'}
                      </button>
                      <button type="button" className="m-ghost" onClick={() => setRejecting(p)}>
                        <X className="h-4 w-4" aria-hidden="true" /> Not received
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {bills.length > 0 && (
        <section>
          <h2 className="text-xl font-bold">Open bills</h2>
          <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-white">
            {bills.map((bill) => (
              <li key={bill.id} className="flex items-center gap-4 px-5 py-2.5">
                <span className="flex-1 font-bold">{bill.label}</span>
                <span className="font-bold tabular-nums">{money(bill.total)}</span>
                <button type="button" className="m-ghost" onClick={() => setSettling(bill)}>
                  Close bill
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <h2 className="text-xl font-bold">All payments</h2>
          <p className="text-slate">
            Received <strong className="text-ink tabular-nums">{money(sum(received, 'total'))}</strong>, of which tips{' '}
            <strong className="text-ink tabular-nums">{money(sum(received, 'tip'))}</strong>
          </p>
        </div>
        {payments.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line px-5 py-12 text-center text-slate">
            No payments yet.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-white">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center gap-4 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <div className="font-bold">{p.tableLabel}</div>
                  <div className="truncate text-sm text-slate">
                    {METHOD[p.method]}
                    {p.utr ? `, UTR ${p.utr}` : ''}, {formatRelativeTime(p.paidAt)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold tabular-nums">{money(p.total)}</div>
                  <div
                    className={`text-sm font-semibold ${
                      p.verificationStatus === 'verified'
                        ? 'text-emerald-800'
                        : p.verificationStatus === 'rejected'
                          ? 'text-red-800'
                          : 'text-rust'
                    }`}
                  >
                    {STATE[p.verificationStatus]}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Print the receipt for ${p.tableLabel}`}
                  onClick={() => printReceipt(restaurant, p)}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line hover:bg-glow"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <SettleDialog
        table={settling}
        amount={money(bills.find((b) => b.id === settling?.id)?.total ?? 0)}
        onClose={() => setSettling(null)}
        onSettle={(tableId, method) => void actions.settleTable(restaurant.id, tableId, method)}
      />
      <ConfirmDialog
        open={Boolean(confirming)}
        tone="default"
        title={`Is ${money(confirming?.total ?? 0)} with you?`}
        description={`This marks the bill for ${confirming?.tableLabel ?? ''} as paid. It cannot be taken back.`}
        confirmLabel="Mark as paid"
        cancelLabel="Go back"
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          if (confirming) void actions.reviewPayment(confirming.id, 'verified');
          setConfirming(null);
        }}
      />
      <ConfirmDialog
        open={Boolean(rejecting)}
        title="Payment not received?"
        description={`${rejecting?.tableLabel ?? ''} will see that you could not find ${money(rejecting?.total ?? 0)}, and the bill opens again.`}
        confirmLabel="Not received"
        cancelLabel="Go back"
        onCancel={() => setRejecting(null)}
        onConfirm={() => {
          if (rejecting) void actions.reviewPayment(rejecting.id, 'rejected');
          setRejecting(null);
        }}
      />
    </div>
  );
}
