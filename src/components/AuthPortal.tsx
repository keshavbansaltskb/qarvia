import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Globe,
  Lock,
  Mail,
  ShieldCheck,
  Store,
  User,
} from 'lucide-react';
import type { PlanTier, Restaurant } from '../types';
import { PLAN_PRICING } from '../data/seed';
import { slugify } from '../store/useRestaurantStore';
import { BrandLogo } from './BrandLogo';

interface AuthPortalProps {
  initialMode: 'signup' | 'login';
  initialPlan?: PlanTier;
  restaurants: Restaurant[];
  onRegister: (input: {
    ownerName: string;
    ownerEmail: string;
    ownerPassword: string;
    emailVerified: boolean;
    name: string;
    cuisineType: string;
    slug?: string;
    tagline: string;
    description: string;
    accentColor: string;
    currency: string;
    taxRate: number;
    tableCount: number;
    plan: PlanTier;
    customDomain?: string;
    upiId?: string;
  }) => { ok: true; restaurant: Restaurant } | { ok: false; error: string };
  onLogin: (
    email: string,
    password: string
  ) => Promise<{ ok: true; restaurant: Restaurant } | { ok: false; error: string }>;
  onQuickDemoLogin: (restaurant: Restaurant) => void;
  onSuccessNavigate: (restaurant: Restaurant) => void;
}

const ACCENT_PRESETS = [
  { label: 'Crimson', value: '#DC2626' },
  { label: 'Amber', value: '#B45309' },
  { label: 'Burgundy', value: '#991B1B' },
  { label: 'Emerald', value: '#047857' },
  { label: 'Slate', value: '#1E293B' },
];

export function AuthPortal({
  initialMode,
  initialPlan = 'pro',
  restaurants,
  onRegister,
  onLogin,
  onQuickDemoLogin,
  onSuccessNavigate,
}: AuthPortalProps) {
  const [mode, setMode] = useState<'signup' | 'login'>(initialMode);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Signup fields
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [restName, setRestName] = useState('');
  const [cuisineType, setCuisineType] = useState('');
  const [customSlug, setCustomSlug] = useState('');
  const [tagline, setTagline] = useState('');
  const [currency, setCurrency] = useState('₹');
  const [taxRate, setTaxRate] = useState('5');
  const [tableCount, setTableCount] = useState('6');
  const [plan, setPlan] = useState<PlanTier>(initialPlan);
  const [customDomain, setCustomDomain] = useState('');
  const [upiId, setUpiId] = useState('');
  const [accentColor, setAccentColor] = useState('#DC2626');

  // Email OTP state
  const [otpStep, setOtpStep] = useState<'form' | 'otp'>('form');
  const [otpToken, setOtpToken] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');
  const [otpDeliveryInfo, setOtpDeliveryInfo] = useState('');

  const effectiveSlug = slugify(customSlug || restName || 'your-restaurant');

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (ownerPassword.length < 4) {
      setError('Password must be at least 4 characters.');
      return;
    }

    const emailLower = ownerEmail.trim().toLowerCase();
    if (restaurants.some((r) => r.ownerEmail.toLowerCase() === emailLower)) {
      setError('An account with this email already exists. Please log in.');
      return;
    }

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
        setError(data.error || 'Could not send verification OTP.');
        return;
      }

      setOtpToken(data.otpToken);
      setDevOtpHint(data.devOtp ?? '');
      setOtpDeliveryInfo(
        data.delivery === 'dev-preview'
          ? 'SMTP/Resend not configured locally — use the dev preview OTP below.'
          : `We sent a 6-digit verification code to ${emailLower}.`
      );
      setOtpStep('otp');
    } catch {
      setError('Network error while sending OTP.');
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
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        setError(data.error || 'OTP verification failed.');
        return;
      }

      const res = onRegister({
        ownerName,
        ownerEmail,
        ownerPassword,
        emailVerified: true,
        name: restName,
        cuisineType,
        slug: customSlug || restName,
        tagline,
        description: '',
        accentColor,
        currency,
        taxRate: Math.max(0, Number(taxRate) || 0) / 100,
        tableCount: Math.max(1, Number(tableCount) || 4),
        plan,
        customDomain: customDomain.trim() || undefined,
        upiId: upiId.trim() || undefined,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }
      onSuccessNavigate(res.restaurant);
    } catch {
      setError('Network error verifying OTP.');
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

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="bg-white border border-[#F3D8D8] rounded-3xl shadow-xl overflow-hidden">
        {/* Mode Switcher */}
        <div className="grid grid-cols-2 border-b border-[#F3D8D8] bg-[#FFFDFB]">
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setOtpStep('form');
              setError('');
            }}
            className={`py-4 text-sm font-bold transition-colors ${
              mode === 'signup'
                ? 'bg-[#18181B] text-white'
                : 'text-[#52525B] hover:text-[#18181B]'
            }`}
          >
            Register Restaurant (Sign Up)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`py-4 text-sm font-bold transition-colors ${
              mode === 'login'
                ? 'bg-[#18181B] text-white'
                : 'text-[#52525B] hover:text-[#18181B]'
            }`}
          >
            Restaurant Owner Login
          </button>
        </div>

        <div className="p-6 sm:p-8">
          <div className="mb-5 flex items-center gap-2.5 pb-5 border-b border-[#F3D8D8]">
            <BrandLogo className="w-9 h-9" />
            <div>
              <span className="font-bold text-sm text-[#18181B] block leading-none">
                Qarvia
              </span>
              <span className="text-[11px] text-[#52525B]">Smart Dining Platform</span>
            </div>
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
                  <h1 className="text-2xl font-extrabold text-[#18181B]">
                    Verify Your Email OTP
                  </h1>
                  <p className="text-sm text-[#52525B]">{otpDeliveryInfo}</p>
                </div>

                {devOtpHint && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-center text-xs text-amber-900">
                    Dev Preview OTP (set SMTP/Resend in Vercel for live email):{' '}
                    <strong className="font-mono text-base ml-1">{devOtpHint}</strong>
                  </div>
                )}

                <div>
                  <label htmlFor="otp-input" className="block text-xs font-bold text-[#18181B]">
                    Enter 6-Digit OTP *
                  </label>
                  <input
                    id="otp-input"
                    required
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="123456"
                    className="mt-1 w-full px-4 py-3 rounded-xl border border-[#F3D8D8] text-center font-mono text-2xl tracking-[0.4em]"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setOtpStep('form')}
                    className="px-4 py-3 rounded-xl border border-[#F3D8D8] text-sm font-semibold text-[#52525B]"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-sm shadow-md disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    {busy ? 'Verifying...' : 'Verify OTP & Launch Restaurant'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSendOtp} className="space-y-6">
                <div>
                  <h1 className="text-2xl font-extrabold text-[#18181B]">
                    Create your restaurant workspace
                  </h1>
                  <p className="text-sm text-[#52525B] mt-1">
                    Verify your email via OTP and get your hosted restaurant URL, table QR codes, and payment setup immediately.
                  </p>
                </div>

                <div className="space-y-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
                    1. Owner Account (Email OTP Verified)
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="su-owner" className="block text-xs font-bold text-[#18181B]">
                        Your Name *
                      </label>
                      <div className="relative mt-1">
                        <User className="w-4 h-4 text-[#52525B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                        <input
                          id="su-owner"
                          required
                          type="text"
                          value={ownerName}
                          onChange={(e) => setOwnerName(e.target.value)}
                          placeholder="Priya Sharma"
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="su-email" className="block text-xs font-bold text-[#18181B]">
                        Email *
                      </label>
                      <div className="relative mt-1">
                        <Mail className="w-4 h-4 text-[#52525B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                        <input
                          id="su-email"
                          required
                          type="email"
                          value={ownerEmail}
                          onChange={(e) => setOwnerEmail(e.target.value)}
                          placeholder="owner@mybistro.in"
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="su-pass" className="block text-xs font-bold text-[#18181B]">
                        Password *
                      </label>
                      <div className="relative mt-1">
                        <Lock className="w-4 h-4 text-[#52525B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                        <input
                          id="su-pass"
                          required
                          type="password"
                          value={ownerPassword}
                          onChange={(e) => setOwnerPassword(e.target.value)}
                          placeholder="Min 4 chars"
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 pt-4 border-t border-[#F3D8D8]">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
                    2. Restaurant, Link &amp; UPI Setup
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="su-rname" className="block text-xs font-bold text-[#18181B]">
                        Restaurant Name *
                      </label>
                      <input
                        id="su-rname"
                        required
                        type="text"
                        value={restName}
                        onChange={(e) => setRestName(e.target.value)}
                        placeholder="e.g. Bombay Spice House"
                        className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="su-cuisine" className="block text-xs font-bold text-[#18181B]">
                        Restaurant Type / Cuisine *
                      </label>
                      <input
                        id="su-cuisine"
                        required
                        type="text"
                        value={cuisineType}
                        onChange={(e) => setCuisineType(e.target.value)}
                        placeholder="e.g. North Indian, Café, South Indian"
                        className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="su-slug" className="block text-xs font-bold text-[#18181B]">
                        Hosted URL Slug
                      </label>
                      <input
                        id="su-slug"
                        type="text"
                        value={customSlug}
                        onChange={(e) => setCustomSlug(e.target.value)}
                        placeholder={effectiveSlug}
                        className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm font-mono"
                      />
                      <p className="mt-1 text-[11px] text-[#52525B] font-mono">
                        Public URL: /r/{effectiveSlug}
                      </p>
                    </div>
                    <div>
                      <label htmlFor="su-upi" className="block text-xs font-bold text-[#18181B]">
                        Merchant UPI ID (Optional — 0% Fee)
                      </label>
                      <input
                        id="su-upi"
                        type="text"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="e.g. mybistro@okaxis"
                        className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="su-tagline" className="block text-xs font-bold text-[#18181B]">
                      Short Tagline
                    </label>
                    <input
                      id="su-tagline"
                      type="text"
                      value={tagline}
                      onChange={(e) => setTagline(e.target.value)}
                      placeholder="Wood-fired grill & craft beverages"
                      className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="su-currency" className="block text-xs font-bold text-[#18181B]">
                        Currency
                      </label>
                      <select
                        id="su-currency"
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm bg-white"
                      >
                        <option value="₹">₹ (INR)</option>
                        <option value="$">$ (USD)</option>
                        <option value="€">€ (EUR)</option>
                        <option value="£">£ (GBP)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="su-tax" className="block text-xs font-bold text-[#18181B]">
                        GST / Tax %
                      </label>
                      <input
                        id="su-tax"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={30}
                        step="0.5"
                        value={taxRate}
                        onChange={(e) => setTaxRate(e.target.value)}
                        className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="su-tables" className="block text-xs font-bold text-[#18181B]">
                        Tables
                      </label>
                      <input
                        id="su-tables"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={30}
                        value={tableCount}
                        onChange={(e) => setTableCount(e.target.value)}
                        className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-xs font-bold text-[#18181B] mr-1">Brand Color:</span>
                    {ACCENT_PRESETS.map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => setAccentColor(p.value)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                          accentColor === p.value ? 'border-[#18181B] ring-2 ring-[#18181B]/20' : 'border-[#F3D8D8]'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full" style={{ backgroundColor: p.value }} />
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 pt-4 border-t border-[#F3D8D8]">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
                    3. Plan &amp; Optional Custom Domain
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(['starter', 'pro', 'enterprise'] as PlanTier[]).map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => setPlan(tier)}
                        className={`p-3 rounded-xl border text-left transition-colors ${
                          plan === tier
                            ? 'bg-[#18181B] text-white border-[#18181B]'
                            : 'bg-[#FFFDFB] text-[#18181B] border-[#F3D8D8] hover:bg-[#FEF2F2]'
                        }`}
                      >
                        <div className="text-sm font-bold">{PLAN_PRICING[tier].name}</div>
                        <div className={`text-xs mt-0.5 ${plan === tier ? 'text-zinc-300' : 'text-[#52525B]'}`}>
                          ₹{PLAN_PRICING[tier].monthly}/mo
                        </div>
                      </button>
                    ))}
                  </div>

                  <div>
                    <label htmlFor="su-domain" className="block text-xs font-bold text-[#18181B]">
                      Custom Domain (Optional)
                    </label>
                    <div className="relative mt-1">
                      <Globe className="w-4 h-4 text-[#52525B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                      <input
                        id="su-domain"
                        type="text"
                        value={customDomain}
                        onChange={(e) => setCustomDomain(e.target.value)}
                        placeholder="e.g. menu.myrestaurant.in"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#F3D8D8] text-sm font-mono"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-sm shadow-md transition-colors disabled:opacity-50"
                >
                  {busy ? 'Sending Verification OTP...' : 'Send Email Verification OTP'}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>
            )
          ) : (
            <div className="space-y-6">
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <h1 className="text-2xl font-extrabold text-[#18181B]">
                    Restaurant Owner Login
                  </h1>
                  <p className="text-sm text-[#52525B] mt-1">
                    Sign in to manage your menu, table QRs, UPI &amp; Razorpay gateways, orders, and custom domain.
                  </p>
                </div>

                <div>
                  <label htmlFor="li-email" className="block text-xs font-bold text-[#18181B]">
                    Owner Email
                  </label>
                  <input
                    id="li-email"
                    required
                    type="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="marco@bellanotte.com"
                    className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="li-pass" className="block text-xs font-bold text-[#18181B]">
                    Password
                  </label>
                  <input
                    id="li-pass"
                    required
                    type="password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter password (demo: demo123)"
                    className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-[#F3D8D8] text-sm"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-sm shadow-sm transition-colors"
                >
                  Log In to Restaurant Dashboard
                </button>
              </form>

              <div className="pt-5 border-t border-[#F3D8D8] space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
                  Demo Restaurant Accounts (password: demo123)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {restaurants.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        onQuickDemoLogin(r);
                        onSuccessNavigate(r);
                      }}
                      className="flex items-center justify-between gap-2 p-3 rounded-xl border border-[#F3D8D8] bg-[#FFFDFB] hover:bg-[#FEF2F2] text-left transition-colors"
                    >
                      <div>
                        <div className="text-sm font-bold text-[#18181B] flex items-center gap-1.5">
                          <Store className="w-3.5 h-3.5 text-[#DC2626]" aria-hidden="true" />
                          {r.name}
                        </div>
                        <div className="text-xs text-[#52525B]">{r.ownerEmail}</div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#52525B] shrink-0" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
