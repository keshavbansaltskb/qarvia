import { useState, type FormEvent } from 'react';
import type { Workspace, WorkspaceActions } from '../../store/useRestaurantStore';
import type { BusinessType } from '../../types';
import { BUSINESS_TYPES } from '../../data/menuTemplates';
import { limitsFor, PLAN_NAMES } from '../../data/plans';
import { round2 } from '../../utils/bill';
import { openUpgrade } from '../../utils/upgrade';
import { ConfirmDialog } from '../ConfirmDialog';
import { ComingSoonTag } from '../Locked';

export function SettingsPage({
  workspace,
  actions,
  publicUrl,
}: {
  workspace: Workspace;
  actions: WorkspaceActions;
  publicUrl: string;
}) {
  const { restaurant, staff } = workspace;
  const [form, setForm] = useState({
    name: restaurant.name,
    ownerName: restaurant.ownerName,
    cuisineType: restaurant.cuisineType,
    tagline: restaurant.tagline,
    description: restaurant.description,
    slug: restaurant.slug,
    currency: restaurant.currency,
    tax: String(round2(restaurant.taxRate * 100)),
    accentColor: restaurant.accentColor,
  });
  const [businessType, setBusinessType] = useState<BusinessType>(restaurant.businessType);
  const [changingLink, setChangingLink] = useState(false);
  const [busy, setBusy] = useState(false);
  const limits = limitsFor(restaurant.plan);

  const field = (key: keyof typeof form) => ({
    id: `set-${key}`,
    className: 'm-field',
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm((prev) => ({ ...prev, [key]: e.target.value })),
  });

  const save = async () => {
    setChangingLink(false);
    const { tax, ...rest } = form;
    setBusy(true);
    await actions.updateSettings(
      restaurant.id,
      {
        ...rest,
        slug: form.slug.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
        businessType,
        taxRate: Math.min(1, Math.max(0, (Number(tax) || 0) / 100)),
      },
      'Settings saved.'
    );
    setBusy(false);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (form.slug !== restaurant.slug) setChangingLink(true);
    else void save();
  };

  const usage = [
    { label: 'Tables', used: restaurant.tables.length, limit: limits.tables },
    { label: 'Dishes', used: restaurant.menu.length, limit: limits.menuItems },
    { label: 'Staff', used: staff.length, limit: limits.staff },
  ];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-line bg-white p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="m-label" htmlFor="set-name">Restaurant name</label>
            <input {...field('name')} required maxLength={80} />
          </div>
          <div>
            <label className="m-label" htmlFor="set-ownerName">Your name</label>
            <input {...field('ownerName')} required maxLength={80} />
          </div>
          <div>
            <label className="m-label" htmlFor="set-type">Kind of place</label>
            <select
              id="set-type"
              className="m-field"
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value as BusinessType)}
            >
              {BUSINESS_TYPES.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="m-label" htmlFor="set-cuisineType">Food you serve</label>
            <input {...field('cuisineType')} maxLength={80} />
          </div>
        </div>
        <div>
          <label className="m-label" htmlFor="set-tagline">Line under your name</label>
          <input {...field('tagline')} maxLength={160} />
        </div>
        <div>
          <label className="m-label" htmlFor="set-description">About the place</label>
          <textarea {...field('description')} rows={3} maxLength={600} />
          <p className="m-hint mt-1.5">Guests see this when the line above is empty.</p>
        </div>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="m-label" htmlFor="set-tax">Tax %</label>
            <input {...field('tax')} type="number" inputMode="decimal" min={0} max={100} step="0.01" />
          </div>
          <div>
            <label className="m-label" htmlFor="set-currency">Currency</label>
            <input {...field('currency')} required maxLength={8} />
          </div>
          <div>
            <label className="m-label" htmlFor="set-accentColor">Colour</label>
            <input {...field('accentColor')} type="color" className="m-field cursor-pointer !p-1.5" />
          </div>
        </div>
        <div>
          <label className="m-label" htmlFor="set-slug">Menu link</label>
          <input {...field('slug')} required maxLength={60} autoCapitalize="none" spellCheck={false} />
          <p className="m-hint mt-1.5 break-all">Now: {publicUrl}</p>
          {form.slug !== restaurant.slug && (
            <p className="m-note mt-2 font-semibold">
              Changing the link breaks the QR codes you have already printed. You will have to print them again.
            </p>
          )}
        </div>
        <button type="submit" className="m-btn" disabled={busy}>
          {busy ? 'Saving…' : 'Save settings'}
        </button>
      </form>
      <ConfirmDialog
        open={changingLink}
        title="Change your menu link?"
        description="Every QR code you have printed stops working, and you will have to print them again."
        confirmLabel="Change link and save"
        cancelLabel="Go back"
        onCancel={() => setChangingLink(false)}
        onConfirm={() => void save()}
      />

      <section className="space-y-5 rounded-2xl bg-ink p-6 text-white">
        <h2 className="text-2xl font-bold">{PLAN_NAMES[restaurant.plan]}</h2>
        <dl className="space-y-4">
          {usage.map(({ label, used, limit }) => (
            <div key={label}>
              <div className="flex justify-between">
                <dt>{label}</dt>
                <dd className="font-bold tabular-nums">
                  {used} of {limit}
                </dd>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full bg-ember" style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
              </div>
            </div>
          ))}
        </dl>
        {restaurant.plan === 'starter' && (
          <div className="space-y-3 border-t border-white/15 pt-5">
            <ComingSoonTag />
            <p className="text-white/80">
              {PLAN_NAMES.pro} adds more tables, dishes and staff, card payments and every menu design.
            </p>
            <button type="button" className="m-btn w-full" onClick={() => openUpgrade()}>
              Upgrade
            </button>
          </div>
        )}
        <p className="border-t border-white/15 pt-4 text-sm text-white/75">
          Signed in as {restaurant.ownerEmail}
          {restaurant.authProvider === 'google' ? ' with Google' : ''}
        </p>
      </section>
    </div>
  );
}
