import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChefHat,
  Coffee,
  Globe,
  Lock,
  Mail,
  QrCode,
  ShieldCheck,
  Sparkles,
  Store,
  Truck,
  User,
  UtensilsCrossed,
} from 'lucide-react';
import type { BusinessType, PlanTier, Restaurant } from '../types';
import { PLAN_PRICING } from '../data/plans';
import { BUSINESS_TYPES } from '../data/menuTemplates';
import { BrandLogo } from './BrandLogo';

interface AuthPortalProps {
  initialMode: 'signup' | 'login';
  initialPlan?: PlanTier;
  onRegister: (input: {
    ownerName: string;
    ownerEmail: string;
    ownerPassword: string;
    emailVerified: boolean;
    name: string;
    businessType: BusinessType;
    plan: PlanTier;
    tableCount?: number;
    emailVerificationToken?: string;
  }) => Promise<{ ok: true; restaurant: Restaurant } | { ok: false; error: string }>;
  onLogin: (
    email: string,
    password: string
  ) => Promise<{ ok: true; restaurant: Restaurant } | { ok: false; error: string }>;
  onTryDemo: () => void;
  onSuccessNavigate: (restaurant: Restaurant) => void;
}

const BUSINESS_ICONS: Record<BusinessType, typeof Coffee> = {
  cafe: Coffee,
  restaurant: UtensilsCrossed,
  bar: Sparkles,
  'cloud-kitchen': ChefHat,
  'food-truck': Truck,
  other: Store,
};

const SIGNUP_PLANS: PlanTier[] = ['starter', 'pro', 'enterprise'];

export function AuthPortal({
  initialMode,
  initialPlan = 'starter',
  onRegister,
  onLogin,
  onTryDemo,
  onSuccessNavigate,
}: AuthPortalProps) {
  const [mode, setMode] = useState<'signup' | 'login'>(initialMode);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Signup fields — intentionally short. UPI, gateways and domains are set up
  // inside the dashboard after the workspace is created.
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [restName, setRestName] = useState('');
  const [businessType, setBusinessType] = useState<BusinessType>('restaurant');
  const [plan, setPlan] = useState<PlanTier>(initialPlan);

  // Email OTP state
  const [otpStep, setOtpStep] = useState<'form' | 'otp'>('form');
  const [otpToken, setOtpToken] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');
  const [otpDeliveryInfo, setOtpDeliveryInfo] = useState('');

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (ownerPassword.length < 4) {
      setError('Choose a password with at least 4 characters.');
      return;
    }

    const emailLower = ownerEmail.trim().toLowerCase();
    setBusy(true);
    try {
      const resp = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailLower, restaurantName: restName }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        otpToken?: string;
        delivery?: string;
        devOtp?: string;
        error?: string;
      };

      if (!resp.ok || !data.ok || !data.otpToken) {
        setError(data.error || 'Could not send a verification code. Please try again.');
        return;
      }

      setOtpToken(data.otpToken);
      setDevOtpHint(data.devOtp ?? '');
      setOtpDeliveryInfo(
        data.delivery === 'dev-preview'
          ? 'Email delivery is not configured locally — use the preview code below.'
          : `We sent a 6-digit code to ${emailLower}.`
      );
      setOtpStep('otp');
    } catch {
      setError('Network error while sending the verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtpAndCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const resp = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: ownerEmail.trim().toLowerCase(),
          otp: otpCode.trim(),
          otpToken,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        verifiedEmailToken?: string;
      };
      if (!resp.ok || !data.ok) {
        setError(data.error || 'That code did not match. Please try again.');
        return;
      }

      const res = await onRegister({
        ownerName,
        ownerEmail,
        ownerPassword,
        emailVerified: true,
        name: restName,
        businessType,
        plan,
        tableCount: plan === 'starter' ? 5 : 8,
        emailVerificationToken: data.verifiedEmailToken,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onSuccessNavigate(res.restaurant);
    } catch {
      setError('Network error while verifying the code.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await onLogin(loginEmail, loginPassword);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onSuccessNavigate(res.restaurant);
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next: 'signup' | 'login') => {
    setMode(next);
    setOtpStep('form');
    setError('');
  };

  return (
    <div className="max-w-xl lg:max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="bg-white border border-[#F3D8D8] rounded-3xl shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left brand rail (desktop only) */}
        <aside className="hidden lg:flex lg:col-span-5 bg-[#18181B] text-white p-7 sm:p-10 flex-col justify-between gap-10 relative overflow-hidden">
          <div
            aria-hidden="true"
            className="absolute -top-20 -right-20 h-64 w-64 rounded-full bg-[#DC2626]/20 blur-2xl"
          />
          <div className="relative space-y-6">
            <div className="flex items-center gap-2.5">
              <BrandLogo className="w-10 h-10" />
              <div>
                <div className="font-bold text-lg leading-none">Qarvia</div>
                <div className="text-[11px] text-zinc-400">Smart Dining Platform</div>
              </div>
            </div>

            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-amber-300">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Live in under a minute
              </span>
              <h1 className="text-2xl sm:text-3xl font-extrabold leading-tight">
                Your menu, table service and payments — one scan away.
              </h1>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Create your workspace, pick your business type and start with a
                ready-to-edit menu. No card required.
              </p>
            </div>

            <ul className="space-y-3 text-sm text-zinc-200">
              {[
                '5 free table QR codes on Starter',
                'Upload a PDF menu or start from a template',
                'UPI, cards and cash — your choice',
                'Orders, waiter calls and sales in one dashboard',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check
                    className="w-4 h-4 mt-0.5 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="relative space-y-3">
            <button
              type="button"
              onClick={onTryDemo}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-semibold text-white transition-colors"
            >
              <BarChart3 className="w-4 h-4 text-amber-300" aria-hidden="true" />
              Explore the interactive demo
            </button>
            <p className="text-[11px] text-zinc-500 text-center">
              Randomly generated demo data. No account needed.
            </p>
          </div>
        </aside>

        {/* Right form */}
        <div className="col-span-12 lg:col-span-7 p-6 sm:p-9">
          <div className="grid grid-cols-2 rounded-xl bg-[#FFFDFB] border border-[#F3D8D8] p-1 mb-6">
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`py-2.5 rounded-lg text-sm font-bold transition-colors ${
                mode === 'signup'
                  ? 'bg-[#18181B] text-white shadow-sm'
                  : 'text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              Create account
            </button>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-2.5 rounded-lg text-sm font-bold transition-colors ${
                mode === 'login'
                  ? 'bg-[#18181B] text-white shadow-sm'
                  : 'text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              Owner login
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm font-semibold text-red-800"
            >
              {error}
            </div>
          )}

          {mode === 'signup' ? (
            otpStep === 'otp' ? (
              <form onSubmit={handleVerifyOtpAndCreate} className="max-w-md mx-auto space-y-5 py-4">
                <div className="text-center space-y-2">
                  <span className="inline-flex p-3 rounded-2xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]">
                    <ShieldCheck className="w-7 h-7" aria-hidden="true" />
                  </span>
                  <h2 className="text-2xl font-extrabold text-[#18181B]">Verify your email</h2>
                  <p className="text-sm text-[#52525B]">{otpDeliveryInfo}</p>
                </div>

                {devOtpHint && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-center text-xs text-amber-900">
                    Dev preview code:{' '}
                    <strong className="font-mono text-base ml-1 tracking-widest">{devOtpHint}</strong>
                  </div>
                )}

                <div>
                  <label htmlFor="otp-input" className="block text-xs font-bold text-[#18181B]">
                    6-digit verification code
                  </label>
                  <input
                    id="otp-input"
                    required
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="mt-1 w-full px-4 py-3 rounded-xl border border-[#F3D8D8] text-center font-mono text-2xl tracking-[0.4em] focus:outline-none focus:ring-2 focus:ring-[#DC2626]/30"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOtpStep('form');
                      setError('');
                    }}
                    className="px-4 py-3 rounded-xl border border-[#F3D8D8] text-sm font-semibold text-[#52525B] hover:bg-[#FFFDFB]"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={busy || otpCode.length !== 6}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-sm shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    {busy ? 'Creating workspace...' : 'Verify & create workspace'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSendOtp} className="space-y-5">
                <div>
                  <h2 className="text-2xl font-extrabold text-[#18181B]">Create your workspace</h2>
                  <p className="text-sm text-[#52525B] mt-1">
                    Six quick fields. We&apos;ll preload a menu you can edit immediately.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="su-owner" className="block text-xs font-bold text-[#18181B]">
                      Your name
                    </label>
                    <div className="relative mt-1">
                      <User
                        className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        id="su-owner"
                        required
                        type="text"
                        autoComplete="name"
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder="Priya Sharma"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm focus:outline-none focus:ring-2 focus:ring-[#DC2626]/25"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="su-email" className="block text-xs font-bold text-[#18181B]">
                      Work email
                    </label>
                    <div className="relative mt-1">
                      <Mail
                        className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        id="su-email"
                        required
                        type="email"
                        autoComplete="email"
                        value={ownerEmail}
                        onChange={(e) => setOwnerEmail(e.target.value)}
                        placeholder="owner@yourcafe.in"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm focus:outline-none focus:ring-2 focus:ring-[#DC2626]/25"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="su-pass" className="block text-xs font-bold text-[#18181B]">
                      Password
                    </label>
                    <div className="relative mt-1">
                      <Lock
                        className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        id="su-pass"
                        required
                        type="password"
                        autoComplete="new-password"
                        value={ownerPassword}
                        onChange={(e) => setOwnerPassword(e.target.value)}
                        placeholder="At least 4 characters"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm focus:outline-none focus:ring-2 focus:ring-[#DC2626]/25"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="su-rname" className="block text-xs font-bold text-[#18181B]">
                      Restaurant name
                    </label>
                    <input
                      id="su-rname"
                      required
                      type="text"
                      autoComplete="organization"
                      value={restName}
                      onChange={(e) => setRestName(e.target.value)}
                      placeholder="Bombay Spice House"
                      className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm focus:outline-none focus:ring-2 focus:ring-[#DC2626]/25"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-[#F3D8D8] space-y-2.5">
                  <div>
                    <span className="block text-xs font-bold text-[#18181B]">
                      What kind of business is it?
                    </span>
                    <p className="text-[11px] text-[#52525B] mt-0.5">
                      We&apos;ll preload a matching sample menu. You can edit or delete every dish.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {BUSINESS_TYPES.map((type) => {
                      const Icon = BUSINESS_ICONS[type.id];
                      const selected = businessType === type.id;
                      return (
                        <button
                          key={type.id}
                          type="button"
                          onClick={() => setBusinessType(type.id)}
                          aria-pressed={selected}
                          className={`p-2.5 rounded-xl border text-left transition-colors ${
                            selected
                              ? 'border-[#DC2626] bg-[#FEF2F2] ring-1 ring-[#DC2626]/20'
                              : 'border-[#F3D8D8] bg-white hover:bg-[#FFFDFB]'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 mb-1.5 ${selected ? 'text-[#DC2626]' : 'text-[#71717A]'}`}
                            aria-hidden="true"
                          />
                          <span className="block text-xs font-bold text-[#18181B] leading-tight">
                            {type.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-4 border-t border-[#F3D8D8] space-y-2.5">
                  <span className="block text-xs font-bold text-[#18181B]">Choose a plan</span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {SIGNUP_PLANS.map((tier) => {
                      const meta = PLAN_PRICING[tier];
                      const selected = plan === tier;
                      return (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setPlan(tier)}
                          aria-pressed={selected}
                          className={`p-3 rounded-xl border text-left transition-colors ${
                            selected
                              ? 'bg-[#18181B] text-white border-[#18181B]'
                              : 'bg-white text-[#18181B] border-[#F3D8D8] hover:bg-[#FEF2F2]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold leading-tight">{meta.name}</span>
                            {tier === 'starter' && (
                              <span className={`text-[9px] font-bold uppercase ${selected ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                Free
                              </span>
                            )}
                          </div>
                          <div className={`text-sm font-extrabold mt-1 ${selected ? 'text-white' : 'text-[#18181B]'}`}>
                            ₹{meta.monthly}
                            <span className={`text-[10px] font-medium ${selected ? 'text-zinc-400' : 'text-[#71717A]'}`}>
                              /mo
                            </span>
                          </div>
                          <div className={`text-[10px] leading-tight mt-1 ${selected ? 'text-zinc-400' : 'text-[#71717A]'}`}>
                            {tier === 'starter' ? '5 table QRs' : tier === 'pro' ? 'Unlimited tables' : 'Custom domain'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-sm shadow-md transition-colors disabled:opacity-50"
                >
                  {busy ? 'Sending verification code...' : 'Continue — verify email'}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>

                <p className="text-[11px] text-center text-[#71717A]">
                  By continuing you agree to Qarvia&apos;s terms of service and privacy policy.
                </p>

                <div className="pt-2 border-t border-[#F3D8D8] flex items-center justify-center gap-2 text-xs text-[#52525B]">
                  <span>Just looking around?</span>
                  <button
                    type="button"
                    onClick={onTryDemo}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#18181B] hover:text-[#DC2626]"
                  >
                    <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                    Open the demo
                  </button>
                </div>
              </form>
            )
          ) : (
            <div className="space-y-6">
              <form onSubmit={handleLoginSubmit} className="space-y-4 max-w-md">
                <div>
                  <h2 className="text-2xl font-extrabold text-[#18181B]">Welcome back</h2>
                  <p className="text-sm text-[#52525B] mt-1">
                    Sign in to manage your menu, tables, orders and payments.
                  </p>
                </div>

                <div>
                  <label htmlFor="li-email" className="block text-xs font-bold text-[#18181B]">
                    Owner email
                  </label>
                  <div className="relative mt-1">
                    <Mail
                      className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      id="li-email"
                      required
                      type="email"
                      autoComplete="email"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="owner@yourrestaurant.in"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm focus:outline-none focus:ring-2 focus:ring-[#DC2626]/25"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="li-pass" className="block text-xs font-bold text-[#18181B]">
                    Password
                  </label>
                  <div className="relative mt-1">
                    <Lock
                      className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      id="li-pass"
                      required
                      type="password"
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm focus:outline-none focus:ring-2 focus:ring-[#DC2626]/25"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-sm shadow-sm transition-colors disabled:opacity-50"
                >
                  {busy ? 'Signing in...' : 'Sign in to dashboard'}
                </button>
              </form>

              <div className="pt-5 border-t border-[#F3D8D8] rounded-2xl bg-[#FFFDFB] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="p-2 rounded-xl bg-white border border-[#F3D8D8] text-[#DC2626]">
                    <Globe className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-[#18181B]">Just looking around?</div>
                    <p className="text-xs text-[#52525B]">
                      Open a randomized demo workspace with QR codes and checkout.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onTryDemo}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#18181B] hover:bg-zinc-800 text-white text-xs font-semibold"
                >
                  <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                  Try demo
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
