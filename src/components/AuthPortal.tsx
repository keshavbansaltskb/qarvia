import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ChefHat, Coffee, HardDrive, Martini, Play, Store, TriangleAlert, Truck, UtensilsCrossed } from 'lucide-react';
import type { BusinessType, Restaurant } from '../types';
import type { SignupInput } from '../store/useRestaurantStore';
import { BUSINESS_TYPES } from '../data/menuTemplates';
import { FREE } from '../data/plans';
import { api, ApiFailure, errorText } from '../utils/api';
import { toast } from '../utils/toast';
import { GoogleMark } from './GoogleMark';

type Step = 'form' | 'code' | 'google' | 'forgot' | 'reset';

interface AuthPortalProps {
  initialMode: 'signup' | 'login';
  /** Restaurants from before accounts were kept on the server. */
  browserOnly: Restaurant[];
  onRegister: (input: SignupInput) => Promise<Restaurant>;
  onSignIn: (ownerToken: string) => void;
  onTryDemo: () => void;
  onModeChange: (mode: 'signup' | 'login') => void;
  onDone: (slug?: string) => void;
}

const ICONS: Record<BusinessType, typeof Coffee> = {
  cafe: Coffee,
  restaurant: UtensilsCrossed,
  bar: Martini,
  'cloud-kitchen': ChefHat,
  'food-truck': Truck,
  other: Store,
};

const GOOGLE_ERRORS: Record<string, string> = {
  cancelled: 'Google sign-in was cancelled.',
  failed: 'Google sign-in did not work. Please try again, or use your email.',
};

export function AuthPortal({
  initialMode: mode,
  browserOnly,
  onRegister,
  onSignIn,
  onTryDemo,
  onModeChange,
  onDone,
}: AuthPortalProps) {
  const [step, setStep] = useState<Step>('form');
  const [platform, setPlatform] = useState<{ configured: boolean; googleEnabled: boolean } | null>(null);
  const [form, setForm] = useState({ ownerName: '', email: '', password: '', name: '', code: '' });
  const [businessType, setBusinessType] = useState<BusinessType>('restaurant');
  const [otpToken, setOtpToken] = useState('');
  const [devCode, setDevCode] = useState('');
  /** Kept so a failed last step can be retried without a new code. */
  const [verified, setVerified] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const googleHandled = useRef(false);

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setErrorCode('');
    try {
      await work();
    } catch (err) {
      setError(errorText(err));
      setErrorCode(err instanceof ApiFailure ? err.code : '');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    api<{ configured: boolean; googleEnabled: boolean }>('/api/platform')
      .then(setPlatform)
      .catch(() => setPlatform(null));
  }, []);

  // Google sends the person back here. The API then hands over the result once.
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get('google');
    if (!result || googleHandled.current) return;
    googleHandled.current = true;
    window.history.replaceState({}, '', window.location.pathname);
    if (result !== 'done') {
      setError(GOOGLE_ERRORS[result] ?? GOOGLE_ERRORS.failed);
      return;
    }
    void run(async () => {
      const data = await api<{
        ownerToken?: string;
        signup?: { email: string; name: string; verifiedEmailToken: string };
      }>('/api/auth/google', { body: {} });
      if (data.ownerToken) {
        onSignIn(data.ownerToken);
        onDone();
      } else if (data.signup) {
        const { email, name, verifiedEmailToken } = data.signup;
        setForm((prev) => ({ ...prev, email, ownerName: name }));
        setVerified(verifiedEmailToken);
        setStep('google');
      }
    });
    // Runs once, for the address the page opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const field = (key: keyof typeof form) => ({
    id: `auth-${key}`,
    className: 'm-field',
    required: true,
    value: form[key],
    onChange: (e: { target: { value: string } }) => {
      const { value } = e.target;
      setForm((prev) => ({ ...prev, [key]: key === 'code' ? value.replace(/\D/g, '') : value }));
      if (key === 'email') setVerified('');
    },
  });

  const go = (next: Step) => {
    setStep(next);
    setError('');
    setErrorCode('');
    setForm((prev) => ({ ...prev, code: '' }));
  };

  const sendCode = async (reset: boolean) => {
    const data = await api<{ otpToken: string; devOtp?: string }>('/api/auth/send-otp', {
      body: { email: form.email, restaurantName: form.name, ...(reset ? { mode: 'reset' } : {}) },
    });
    setOtpToken(data.otpToken);
    setDevCode(data.devOtp ?? '');
    if (step === 'code' || step === 'reset') toast.success('We sent a new code. The old one still works for 10 minutes.');
    go(reset ? 'reset' : 'code');
  };

  const create = async (token: string, password?: string) => {
    const restaurant = await onRegister({
      emailVerificationToken: token,
      email: form.email.trim(),
      ownerName: form.ownerName,
      password,
      name: form.name,
      businessType,
    });
    toast.success(`${restaurant.name} is ready.`);
    onDone(restaurant.slug);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (step === 'forgot') return sendCode(true);
      if (step === 'google') return create(verified);
      if (step === 'reset') {
        const data = await api<{ ownerToken: string }>('/api/auth/verify-otp', {
          body: { otp: form.code, otpToken, newPassword: form.password },
        });
        toast.success('Your new password is saved.');
        onSignIn(data.ownerToken);
        return onDone();
      }
      if (step === 'code') {
        let token = verified;
        if (!token) {
          const data = await api<{ verifiedEmailToken: string }>('/api/auth/verify-otp', {
            body: { otp: form.code, otpToken },
          });
          token = data.verifiedEmailToken;
          setVerified(token);
        }
        return create(token, form.password);
      }
      if (mode === 'signup') return sendCode(false);
      const data = await api<{ ownerToken: string }>('/api/auth/owner-login', {
        body: { email: form.email, password: form.password },
      });
      onSignIn(data.ownerToken);
      onDone();
    });
  };

  const heading = {
    form: mode === 'signup' ? 'Open your restaurant' : 'Welcome back',
    code: 'Check your email',
    google: 'One last step',
    forgot: 'Reset your password',
    reset: 'Choose a new password',
  }[step];
  const intro = {
    form:
      mode === 'signup'
        ? `Free for ${FREE.tables} tables and ${FREE.menuItems} dishes. No card needed.`
        : 'Log in to your menu, tables and orders.',
    code: `We sent a 6-digit code to ${form.email}. Look in spam too.`,
    google: `Signed in as ${form.email}. Tell us about the restaurant.`,
    forgot: 'We will email you a code to set a new one.',
    reset: `We sent a 6-digit code to ${form.email}. Look in spam too.`,
  }[step];
  const action = {
    form: mode === 'signup' ? 'Email me a code' : 'Log in',
    code: 'Create my restaurant',
    google: 'Create my restaurant',
    forgot: 'Email me a code',
    reset: 'Save and log in',
  }[step];

  const showRestaurant = step === 'google' || (step === 'form' && mode === 'signup');

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:gap-16 lg:py-16">
      <aside className="hidden lg:block">
        <div className="sticky top-28 space-y-8">
          <h2 className="text-5xl font-extrabold leading-[1.02] tracking-tight">
            The table asks.
            <br />
            <span className="text-rust">You already know.</span>
          </h2>
          {/* An example of what lands on the owner's screen. */}
          <div className="max-w-sm rotate-[-2deg] rounded-2xl bg-ink p-5 text-white shadow-2xl" aria-hidden="true">
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>
                Table 4
              </span>
              <span className="text-sm text-white/70">Just now</span>
            </div>
            <ul className="mt-3 space-y-1.5">
              <li>2 × Paneer Tikka</li>
              <li>
                1 × Dal Makhani <span className="block pl-7 text-sm font-semibold text-ember">Less spicy</span>
              </li>
            </ul>
            <div className="mt-4 rounded-xl bg-ember py-2.5 text-center text-sm font-bold text-ink">Start cooking</div>
          </div>
          <button type="button" onClick={onTryDemo} className="m-ghost">
            <Play className="h-4 w-4" aria-hidden="true" />
            Try the demo without an account
          </button>
        </div>
      </aside>

      <div className="mx-auto w-full max-w-xl space-y-6">
        <header>
          <h1 className="text-4xl font-extrabold tracking-tight">{heading}</h1>
          <p className="mt-2 text-slate">{intro}</p>
        </header>

        {platform && !platform.configured && (
          <Note>
            Accounts are not open on this server yet. You can explore everything in the demo meanwhile.
          </Note>
        )}
        {error && (
          <p role="alert" className="flex gap-2.5 rounded-xl border border-red-300 bg-red-50 p-3.5 font-semibold text-red-900">
            <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        {errorCode === 'no_account' && (
          <button
            type="button"
            className="m-ghost w-full"
            onClick={() => {
              go('form');
              onModeChange('signup');
            }}
          >
            Create a free account
          </button>
        )}

        {(step === 'form' || errorCode === 'google_account') && platform?.googleEnabled && (
          <>
            <button
              type="button"
              className="m-ghost w-full"
              disabled={busy}
              onClick={() => window.location.assign('/api/auth/google?start=owner')}
            >
              <GoogleMark />
              Continue with Google
            </button>
            <div className="flex items-center gap-3 text-sm text-slate" aria-hidden="true">
              <span className="h-px flex-1 bg-line" /> or use your email <span className="h-px flex-1 bg-line" />
            </div>
          </>
        )}

        <form onSubmit={submit} className="space-y-5">
          {showRestaurant && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your name" id="auth-ownerName">
                <input {...field('ownerName')} autoComplete="name" maxLength={80} placeholder="Priya Sharma" />
              </Field>
              <Field label="Restaurant name" id="auth-name">
                <input {...field('name')} autoComplete="organization" maxLength={80} placeholder="Bombay Spice House" />
              </Field>
            </div>
          )}
          {(step === 'form' || step === 'forgot') && (
            <Field label="Email" id="auth-email">
              <input {...field('email')} type="email" autoComplete="email" maxLength={160} placeholder="you@restaurant.in" />
            </Field>
          )}
          {(step === 'code' || step === 'reset') && !verified && (
            <Field label="6-digit code" id="auth-code">
              <input
                {...field('code')}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                minLength={6}
                className="m-field text-center font-mono text-2xl tracking-[0.35em]"
              />
            </Field>
          )}
          {devCode && (step === 'code' || step === 'reset') && (
            <Note>
              Test mode, no email is sent. Your code is <strong className="font-mono">{devCode}</strong>
            </Note>
          )}
          {(step === 'form' || step === 'reset') && (
            <Field label={step === 'reset' ? 'New password' : 'Password'} id="auth-password">
              <input
                {...field('password')}
                type="password"
                autoComplete={mode === 'signup' || step === 'reset' ? 'new-password' : 'current-password'}
                minLength={mode === 'signup' || step === 'reset' ? 8 : undefined}
                maxLength={128}
              />
              {(mode === 'signup' || step === 'reset') && <p className="m-hint mt-1.5">At least 8 characters.</p>}
            </Field>
          )}
          {showRestaurant && (
            <fieldset>
              <legend className="m-label">What do you run?</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {BUSINESS_TYPES.map(({ id, label }) => {
                  const Icon = ICONS[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={businessType === id}
                      onClick={() => setBusinessType(id)}
                      className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 text-left text-sm font-semibold ${
                        businessType === id ? 'border-ink bg-ink text-white' : 'border-line bg-white hover:bg-glow'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className="m-hint mt-2">We start you with a sample menu. Change or delete any dish.</p>
            </fieldset>
          )}
          <button type="submit" className="m-btn w-full" disabled={busy}>
            {busy ? 'One moment…' : action}
          </button>
          {mode === 'signup' && (
            <p className="text-sm text-slate">
              By creating an account you agree to the <a href="/terms" target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-4">Terms of Service</a> and the{' '}
              <a href="/privacy" target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-4">Privacy Policy</a>.
            </p>
          )}
        </form>

        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-sm">
          {step === 'form' ? (
            <>
              <button
                type="button"
                className="min-h-11 font-semibold text-rust underline underline-offset-4"
                onClick={() => onModeChange(mode === 'signup' ? 'login' : 'signup')}
              >
                {mode === 'signup' ? 'I already have an account' : 'Create a free account'}
              </button>
              {mode === 'login' && (
                <button type="button" className="min-h-11 font-semibold text-slate" onClick={() => go('forgot')}>
                  Forgot password?
                </button>
              )}
            </>
          ) : (
            <>
              <button type="button" className="min-h-11 font-semibold text-slate" onClick={() => go('form')}>
                Go back
              </button>
              {(step === 'code' || step === 'reset') && !verified && (
                <button
                  type="button"
                  className="min-h-11 font-semibold text-rust"
                  disabled={busy}
                  onClick={() => void run(() => sendCode(step === 'reset'))}
                >
                  Send a new code
                </button>
              )}
            </>
          )}
        </div>

        {step === 'form' && browserOnly.length > 0 && (
          <section className="space-y-3 rounded-2xl border border-line bg-white p-5">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <HardDrive className="h-5 w-5 text-rust" aria-hidden="true" />
              Saved in this browser
            </h2>
            <p className="text-sm text-slate">
              These were made before accounts existed, so guests on other phones cannot open them. Create an account
              with the same email and the menu comes with you.
            </p>
            {browserOnly.map((r) => (
              <button key={r.id} type="button" className="m-ghost w-full" onClick={() => onDone(r.slug)}>
                Open {r.name}
              </button>
            ))}
          </section>
        )}
        <button type="button" onClick={onTryDemo} className="m-ghost w-full lg:hidden">
          <Play className="h-4 w-4" aria-hidden="true" /> Try the demo
        </button>
      </div>
    </div>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return (
    <div>
      <label className="m-label" htmlFor={id}>
        {label}
      </label>
      {children}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="m-note">{children}</p>;
}
