import { useState, type FormEvent } from 'react';
import { ExternalLink } from 'lucide-react';
import type { WorkspaceActions } from '../../store/useRestaurantStore';
import type { Restaurant } from '../../types';
import { limitsFor } from '../../data/plans';
import { ConfirmDialog } from '../ConfirmDialog';
import { LockedNotice } from '../Locked';

const STATUS = {
  none: 'Not set up',
  pending_dns: 'Waiting for our check',
  verified: 'Live',
  rejected: 'We could not confirm it',
} as const;

export function DomainPage({
  restaurant,
  actions,
  onPreview,
}: {
  restaurant: Restaurant;
  actions: WorkspaceActions;
  onPreview: () => void;
}) {
  const { domain, status, verificationToken } = restaurant.customDomain;
  const [input, setInput] = useState(domain);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const allowed = limitsFor(restaurant.plan).customDomain;

  if (!allowed && !domain) {
    return (
      <LockedNotice
        plan="enterprise"
        feature="Your own domain"
        text="Show your menu on an address like menu.yourrestaurant.in instead of ours."
      />
    );
  }

  const save = async (value: string) => {
    setBusy(true);
    await actions.setCustomDomain(restaurant.id, value);
    setBusy(false);
  };

  return (
    <div className="max-w-3xl space-y-5">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void save(input);
        }}
        className="space-y-4 rounded-2xl border border-line bg-white p-5"
      >
        <div>
          <label className="m-label" htmlFor="domain">Domain</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="domain"
              className="m-field"
              required
              disabled={!allowed}
              maxLength={253}
              autoCapitalize="none"
              spellCheck={false}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="menu.yourrestaurant.in"
            />
            {allowed && (
              <button type="submit" className="m-btn" disabled={busy || input.trim() === domain}>
                {busy ? 'Saving…' : 'Save'}
              </button>
            )}
          </div>
        </div>
        <p className="flex flex-wrap items-center gap-x-4">
          <span>
            Status: <strong>{STATUS[status]}</strong>
          </span>
          {domain && (
            <button type="button" className="min-h-10 text-sm font-semibold text-red-800 underline underline-offset-4" onClick={() => setRemoving(true)}>
              Remove
            </button>
          )}
        </p>
      </form>

      {domain && (
        <section className="space-y-4 rounded-2xl border border-line bg-white p-5">
          <h2 className="text-xl font-bold">Add these at your domain provider</h2>
          <dl className="space-y-3">
            {[
              ['CNAME', domain, 'cname.vercel-dns.com'],
              ['TXT', `_verify.${domain}`, verificationToken],
            ].map(([type, name, value]) => (
              <div key={type} className="rounded-xl bg-paper p-4 font-mono text-sm">
                <dt className="font-bold">{type}</dt>
                <dd className="mt-1 break-all">{name}</dd>
                <dd className="mt-1 break-all">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-slate">We check the records and switch the domain on for you. It can take a day to spread.</p>
          {status === 'verified' && (
            <button type="button" className="m-ghost" onClick={onPreview}>
              <ExternalLink className="h-4 w-4" aria-hidden="true" /> See the menu there
            </button>
          )}
        </section>
      )}
      <ConfirmDialog
        open={removing}
        title={`Remove ${domain}?`}
        description="QR codes printed with this domain stop working. Codes with the Qarvia address keep working."
        confirmLabel="Remove domain"
        cancelLabel="Keep it"
        onCancel={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false);
          setInput('');
          void save('');
        }}
      />
    </div>
  );
}
