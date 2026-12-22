import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Mail, MessageCircle } from 'lucide-react';
import type { Restaurant } from '../types';
import { PLAN_NAMES } from '../data/plans';
import { api, errorText } from '../utils/api';
import { toast } from '../utils/toast';
import { onUpgradeRequested, type UpgradeContext } from '../utils/upgrade';
import { Modal } from './Modal';

const EMAIL = 'info@keshavbansal.in';
const WHATSAPP = 'https://wa.me/919358391857';

/** Upgrades are arranged by talking to a person. Nothing here takes money. */
export function UpgradeDialog({ restaurant }: { restaurant?: Restaurant }) {
  const [context, setContext] = useState<UpgradeContext | null>(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '', restaurantName: '', message: '', website: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(
    () =>
      onUpgradeRequested((next) => {
        setContext(next);
        setSent(false);
        setError('');
        setForm((prev) => ({
          ...prev,
          name: prev.name || restaurant?.ownerName || '',
          email: prev.email || restaurant?.ownerEmail || '',
          restaurantName: prev.restaurantName || restaurant?.name || '',
        }));
      }),
    [restaurant]
  );

  if (!context) return null;
  const close = () => setContext(null);
  const planName = PLAN_NAMES[context.plan];
  const greeting = `Hi, I would like ${planName} on Qarvia${form.restaurantName ? ` for ${form.restaurantName}` : ''}.`;

  const field = (key: keyof typeof form) => ({
    id: `upgrade-${key}`,
    className: 'm-field',
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm((prev) => ({ ...prev, [key]: e.target.value })),
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/platform', { body: { action: 'upgrade_request', plan: context.plan, ...form } });
      setSent(true);
      toast.success('Request sent.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={close}
      title={context.feature ? `${context.feature} is coming soon` : `${planName} is coming soon`}
      subtitle={`${context.feature ? `It is part of ${planName}. ` : ''}Tell us you want it and we will set it up with you.`}
    >
      {sent ? (
        <div className="space-y-4 py-4 text-center">
          <CheckCircle2 className="panel-in mx-auto h-12 w-12 text-emerald-700" aria-hidden="true" />
          <h3 className="text-xl font-bold">We have your request</h3>
          <p className="m-hint">
            We will write to {form.email}. For a faster answer, message us on WhatsApp.
          </p>
          <div className="flex justify-center gap-2">
            <a className="m-ghost" href={`${WHATSAPP}?text=${encodeURIComponent(greeting)}`} target="_blank" rel="noreferrer">
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp
            </a>
            <button type="button" className="m-btn" onClick={close}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-2 sm:grid-cols-2">
            <a className="m-btn" href={`${WHATSAPP}?text=${encodeURIComponent(greeting)}`} target="_blank" rel="noreferrer">
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> Chat on WhatsApp
            </a>
            <a className="m-ghost" href={`mailto:${EMAIL}?subject=${encodeURIComponent(`${planName} for Qarvia`)}&body=${encodeURIComponent(greeting)}`}>
              <Mail className="h-4 w-4" aria-hidden="true" /> {EMAIL}
            </a>
          </div>
          <form onSubmit={submit} className="space-y-4 border-t border-line pt-5">
            <h3 className="text-lg font-bold">Or leave your details</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="m-label" htmlFor="upgrade-name">Your name</label>
                <input {...field('name')} required maxLength={80} autoComplete="name" />
              </div>
              <div>
                <label className="m-label" htmlFor="upgrade-restaurantName">Restaurant</label>
                <input {...field('restaurantName')} maxLength={80} autoComplete="organization" />
              </div>
              <div>
                <label className="m-label" htmlFor="upgrade-email">Email</label>
                <input {...field('email')} type="email" required maxLength={160} autoComplete="email" />
              </div>
              <div>
                <label className="m-label" htmlFor="upgrade-phone">Phone (optional)</label>
                <input {...field('phone')} type="tel" maxLength={20} autoComplete="tel" />
              </div>
            </div>
            <div>
              <label className="m-label" htmlFor="upgrade-message">What do you need? (optional)</label>
              <textarea {...field('message')} rows={2} maxLength={1000} placeholder="We have 12 tables and need card payments" />
            </div>
            {/* Left empty by people. Filled in by spam bots. */}
            <div className="hidden" aria-hidden="true">
              <label htmlFor="upgrade-website">Website</label>
              <input {...field('website')} tabIndex={-1} autoComplete="off" />
            </div>
            {error && <p role="alert" className="m-note font-semibold">{error}</p>}
            <button type="submit" className="m-ghost w-full" disabled={busy}>
              {busy ? 'Sending…' : 'Send request'}
            </button>
            <p className="m-hint">We use these details only to answer you. <a href="/privacy" target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-4">Privacy Policy</a></p>
          </form>
        </div>
      )}
    </Modal>
  );
}
