import { useState, type FormEvent, type ReactNode } from 'react';
import type { WorkspaceActions } from '../../store/useRestaurantStore';
import type { Restaurant } from '../../types';
import { limitsFor } from '../../data/plans';
import { LockedNotice } from '../Locked';

export function PaymentsPage({ restaurant, actions }: { restaurant: Restaurant; actions: WorkspaceActions }) {
  const saved = restaurant.paymentConfig;
  const [form, setForm] = useState({
    upiEnabled: saved.upiEnabled,
    upiId: saved.upiId,
    merchantName: saved.merchantName || restaurant.name,
    cashEnabled: saved.cashEnabled,
    razorpayEnabled: saved.razorpayEnabled,
    razorpayKeyId: saved.razorpayKeyId,
    razorpayKeySecret: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Whoever set cards up before the plans changed keeps them.
  const cards = limitsFor(restaurant.plan).razorpay || Boolean(saved.razorpayEnabled && saved.hasRazorpaySecret);
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const upiId = form.upiId.trim();
    if (form.upiEnabled && !/^[\w.-]{2,256}@[a-z][a-z0-9.-]{1,63}$/i.test(upiId)) {
      setError('Enter a UPI ID like name@bank, or switch UPI off.');
      return;
    }
    setError('');
    setBusy(true);
    const ok = await actions.updatePaymentConfig(restaurant.id, {
      ...saved,
      ...form,
      upiId,
      merchantName: form.merchantName.trim() || restaurant.name,
      razorpayKeyId: form.razorpayKeyId.trim(),
      razorpayKeySecret: form.razorpayKeySecret.trim(),
    });
    setBusy(false);
    if (ok) set({ razorpayKeySecret: '' });
  };

  return (
    <form onSubmit={submit} className="max-w-3xl space-y-5">
      <Way
        title="UPI"
        text="Guests pay your UPI ID directly, then send you the UTR number to check. No fee from Qarvia."
        checked={form.upiEnabled}
        onChange={(upiEnabled) => set({ upiEnabled })}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="m-label" htmlFor="pay-upi">Your UPI ID</label>
            <input
              id="pay-upi"
              className="m-field"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={120}
              value={form.upiId}
              onChange={(e) => set({ upiId: e.target.value })}
              placeholder="yourname@okaxis"
            />
          </div>
          <div>
            <label className="m-label" htmlFor="pay-name">Name guests see</label>
            <input
              id="pay-name"
              className="m-field"
              maxLength={80}
              value={form.merchantName}
              onChange={(e) => set({ merchantName: e.target.value })}
            />
          </div>
        </div>
        <p className="m-hint">
          Check it twice, because money sent to a wrong ID cannot be brought back. Scan one of your own bills to test it.
        </p>
      </Way>

      <Way
        title="Cash"
        text="The guest taps cash and your waiter is called to collect it."
        checked={form.cashEnabled}
        onChange={(cashEnabled) => set({ cashEnabled })}
      />

      {cards ? (
        <Way
          title="Cards with Razorpay"
          text="Uses your own Razorpay account. Razorpay charges you its usual fee."
          checked={form.razorpayEnabled}
          onChange={(razorpayEnabled) => set({ razorpayEnabled })}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="m-label" htmlFor="pay-key">Key ID</label>
              <input
                id="pay-key"
                className="m-field"
                autoComplete="off"
                spellCheck={false}
                maxLength={80}
                value={form.razorpayKeyId}
                onChange={(e) => set({ razorpayKeyId: e.target.value })}
              />
            </div>
            <div>
              <label className="m-label" htmlFor="pay-secret">Key secret</label>
              <input
                id="pay-secret"
                className="m-field"
                type="password"
                autoComplete="new-password"
                maxLength={120}
                value={form.razorpayKeySecret}
                onChange={(e) => set({ razorpayKeySecret: e.target.value })}
                placeholder={saved.hasRazorpaySecret ? 'Saved. Type to replace it' : ''}
              />
            </div>
          </div>
          <p className="m-hint">The secret is kept on the server and never shown again, not even to you.</p>
        </Way>
      ) : (
        <LockedNotice feature="Card payments" text="Take cards at the table with your own Razorpay account." />
      )}

      {error && (
        <p role="alert" className="m-note font-semibold">
          {error}
        </p>
      )}
      <button type="submit" className="m-btn" disabled={busy}>
        {busy ? 'Saving…' : 'Save ways to pay'}
      </button>
    </form>
  );
}

function Way({
  title,
  text,
  checked,
  onChange,
  children,
}: {
  title: string;
  text: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-line bg-white p-5">
      <label className="flex cursor-pointer items-start justify-between gap-5">
        <span>
          <span className="block text-xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>
            {title}
          </span>
          <span className="mt-1 block text-slate">{text}</span>
        </span>
        <input
          type="checkbox"
          className="mt-1 h-6 w-6 shrink-0 accent-[#1b2429]"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
      </label>
      {checked && children && <div className="mt-5 space-y-3">{children}</div>}
    </section>
  );
}
