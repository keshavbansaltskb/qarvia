import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe2,
  Lock,
  Mail,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { BrandLogo } from '../BrandLogo';
import { ADMIN_HOSTNAME } from '../../utils/admin';

interface AdminLoginProps {
  submitting: boolean;
  error: string;
  onLogin: (email: string, password: string) => Promise<boolean>;
}

const FEATURES = [
  { icon: BarChart3, label: 'Live revenue, GMV and subscription analytics' },
  { icon: Store, label: 'Restaurant, menu and account controls' },
  { icon: Globe2, label: 'Custom domain verification and SSL queue' },
];

export function AdminLogin({ submitting, error, onLogin }: AdminLoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    document.title = 'Admin Sign In · Qarvia';
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onLogin(email, password);
  };

  return (
    <div className="min-h-screen bg-[#0B0D10] lg:grid lg:grid-cols-[1.05fr_0.95fr]">
      {/* Brand panel */}
      <section className="relative hidden overflow-hidden bg-[#111318] px-10 py-12 text-white lg:flex lg:flex-col lg:justify-between xl:px-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#DC2626]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-amber-500/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        <div className="relative">
          <div className="inline-flex items-center gap-3">
            <BrandLogo className="w-12 h-12 drop-shadow-lg" alt="Qarvia logo" />
            <div>
              <div className="text-xl font-extrabold tracking-tight">Qarvia</div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                Platform Admin
              </div>
            </div>
          </div>

          <div className="mt-16 max-w-lg space-y-5">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3.5 py-1.5 text-xs font-semibold text-amber-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Server-verified administrator access
            </span>
            <h2 className="text-4xl font-extrabold leading-[1.1] tracking-tight xl:text-5xl">
              Run the platform with complete clarity.
            </h2>
            <p className="text-base leading-relaxed text-zinc-400">
              One secure console for every restaurant, transaction, waiter call,
              subscription and custom domain across Qarvia.
            </p>

            <ul className="space-y-3 pt-4">
              {FEATURES.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-3 text-sm text-zinc-300">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-amber-300">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  {label}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="relative flex items-center justify-between gap-4 text-[11px] text-zinc-600">
          <span>Qarvia Platform Console</span>
          <span className="inline-flex items-center gap-1.5 font-mono text-zinc-500">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Encrypted session
          </span>
        </div>
      </section>

      {/* Login panel */}
      <section className="flex min-h-screen items-center justify-center bg-[#F6F7F9] px-4 py-10 sm:px-8 lg:min-h-0">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <BrandLogo className="h-11 w-11" alt="Qarvia logo" />
            <div>
              <div className="text-lg font-extrabold text-[#18181B]">Qarvia</div>
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-500">
                Platform Admin
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-[0_20px_60px_-30px_rgba(0,0,0,0.35)] sm:p-8">
            <div className="mb-6">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-red-100 bg-red-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#991B1B]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Restricted access
              </span>
              <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-[#18181B]">
                Admin sign in
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-500">
                Use the platform owner credentials configured in your Vercel
                environment variables.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs font-semibold leading-relaxed text-red-800"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="admin-email" className="mb-1.5 block text-xs font-bold text-[#18181B]">
                  Admin email
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-email"
                    required
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@keshavbansal.in"
                    className="w-full rounded-xl border border-zinc-200 bg-white py-3 pl-10 pr-3 text-sm outline-none transition focus:border-[#DC2626] focus:ring-4 focus:ring-red-100"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="admin-password" className="mb-1.5 block text-xs font-bold text-[#18181B]">
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-password"
                    required
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter admin password"
                    className="w-full rounded-xl border border-zinc-200 bg-white py-3 pl-10 pr-11 text-sm outline-none transition focus:border-[#DC2626] focus:ring-4 focus:ring-red-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#DC2626] py-3.5 text-sm font-bold text-white shadow-lg shadow-red-200 transition hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Verifying credentials...' : 'Sign in to Admin Console'}
                {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
              </button>
            </form>

            <div className="mt-6 rounded-xl border border-zinc-200 bg-[#FAFAFA] px-3.5 py-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                <Globe2 className="h-3 w-3" aria-hidden="true" />
                Admin console URL
              </div>
              <code className="mt-1 block break-all font-mono text-xs font-semibold text-[#18181B]">
                {ADMIN_HOSTNAME}
              </code>
            </div>

            <div className="mt-5 flex items-start gap-2 text-[11px] leading-relaxed text-zinc-500">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>
                Credentials are checked server-side against{' '}
                <code className="font-mono">SUPER_ADMIN_EMAIL</code> and{' '}
                <code className="font-mono">SUPER_ADMIN_PASSWORD</code>. Sessions expire after 8
                hours.
              </span>
            </div>
          </div>

          <p className="mt-5 text-center text-[11px] text-zinc-400">
            Qarvia Platform Console · Authorized personnel only
          </p>
        </div>
      </section>
    </div>
  );
}
