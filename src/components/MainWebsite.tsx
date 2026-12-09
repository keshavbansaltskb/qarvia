import {
  ArrowRight,
  BellRing,
  Check,
  CreditCard,
  ExternalLink,
  Globe,
  Link2,
  QrCode,
  Sparkles,
  Store,
  UtensilsCrossed,
} from 'lucide-react';
import type { PlanTier, Restaurant } from '../types';
import { PLAN_PRICING } from '../data/seed';
import { BrandLogo } from './BrandLogo';

interface MainWebsiteProps {
  restaurants: Restaurant[];
  loggedInRestaurant?: Restaurant;
  onGoSignup: (plan?: PlanTier) => void;
  onGoLogin: () => void;
  onGoDashboard: (slug?: string) => void;
  onGoSuperAdmin: () => void;
  onOpenStorefront: (slug: string, tableId?: string) => void;
}

export function MainWebsite({
  restaurants,
  loggedInRestaurant,
  onGoSignup,
  onGoLogin,
  onGoDashboard,
  onGoSuperAdmin,
  onOpenStorefront,
}: MainWebsiteProps) {
  const activeRestaurants = restaurants.filter((r) => r.status === 'active');
  const totalTables = activeRestaurants.reduce((s, r) => s + r.tables.length, 0);
  const verifiedDomains = activeRestaurants.filter(
    (r) => r.customDomain.status === 'verified'
  ).length;

  return (
    <div className="space-y-20 pb-12">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-10">
        <div className="relative overflow-hidden rounded-3xl bg-[#18181B] text-white p-7 sm:p-12 lg:p-16 shadow-2xl border border-zinc-800">
          <div className="max-w-3xl space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-semibold tracking-wide text-amber-300">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Zero-Commission QR Ordering • Direct UPI &amp; Razorpay
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-[54px] font-extrabold leading-[1.1] text-white tracking-tight">
              Turn every restaurant table into a smart ordering &amp; checkout counter.
            </h1>

            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-2xl">
              Register your restaurant with email OTP, build your menu, generate unique table QR codes, accept 0%-fee direct UPI or Razorpay card payments, and connect your own custom domain like{' '}
              <span className="font-mono text-amber-300">menu.yourbrand.in</span>.
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              {loggedInRestaurant ? (
                <button
                  type="button"
                  onClick={() => onGoDashboard(loggedInRestaurant.slug)}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-semibold text-sm transition-colors shadow-lg"
                >
                  <Store className="w-4 h-4" aria-hidden="true" />
                  Open {loggedInRestaurant.name} Dashboard
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onGoSignup('pro')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-semibold text-sm transition-colors shadow-lg"
                >
                  <Store className="w-4 h-4" aria-hidden="true" />
                  Create Restaurant Account
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={onGoLogin}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white font-semibold text-sm transition-colors"
              >
                Owner Login
              </button>

              {activeRestaurants[0]?.tables[0] && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenStorefront(
                      activeRestaurants[0].slug,
                      activeRestaurants[0].tables[0].id
                    )
                  }
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-transparent hover:bg-white/10 border border-zinc-700 text-zinc-200 font-semibold text-sm transition-colors"
                >
                  <QrCode className="w-4 h-4 text-amber-300" aria-hidden="true" />
                  Try Live Table Menu
                </button>
              )}
            </div>
          </div>

          {/* Live Platform Metrics */}
          <div className="mt-12 pt-8 border-t border-zinc-800 grid grid-cols-2 sm:grid-cols-4 gap-6">
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white">
                {activeRestaurants.length}
              </div>
              <div className="text-xs text-zinc-400 mt-0.5">Active Restaurants</div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white">{totalTables}</div>
              <div className="text-xs text-zinc-400 mt-0.5">Table QR Codes Live</div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white">
                {verifiedDomains}
              </div>
              <div className="text-xs text-zinc-400 mt-0.5">Custom Domains Active</div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-amber-300">0% Fee</div>
              <div className="text-xs text-zinc-400 mt-0.5">Direct UPI Settlements</div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 scroll-mt-20">
        <div className="max-w-2xl">
          <span className="text-xs font-bold uppercase tracking-wider text-[#DC2626]">
            Built for Hospitality
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#18181B] mt-1">
            Everything a restaurant gets right after signup
          </h2>
          <p className="text-sm sm:text-base text-[#52525B] mt-2">
            Each restaurant operates in its own isolated dashboard with custom URLs, table QR studio, waiter alerts, and its own payment gateways.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            {
              icon: Link2,
              title: 'Instant Restaurant URL',
              desc: 'Every signup gets a shareable link (/r/your-restaurant) and unique QR links for every table.',
            },
            {
              icon: Globe,
              title: 'Custom Domain Support',
              desc: 'Map menu.yourrestaurant.in with CNAME & TXT verification managed in the Platform Console.',
            },
            {
              icon: CreditCard,
              title: 'Free Direct UPI + Razorpay',
              desc: 'Add your own Merchant UPI ID for zero-fee dynamic QR + UTR verification, or add Razorpay keys for Cards & Netbanking.',
            },
            {
              icon: QrCode,
              title: 'Printable Table Tent QRs',
              desc: 'Download high-res PNGs or print table tent cards in one click for indoor, patio, or counter seats.',
            },
            {
              icon: UtensilsCrossed,
              title: 'Live Kitchen Display & Stock',
              desc: 'Toggle sold-out dishes anytime and advance kitchen orders from Pending → Preparing → Ready → Served.',
            },
            {
              icon: BellRing,
              title: 'One-Tap Waiter Call Queue',
              desc: 'Diners summon staff for water, cutlery, allergens, or the check without waving across the room.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="bg-white border border-[#F3D8D8] rounded-2xl p-6 shadow-sm hover:shadow-md transition-all space-y-3"
              >
                <span className="inline-flex p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626]">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </span>
                <h3 className="text-lg font-bold text-[#18181B]">{feat.title}</h3>
                <p className="text-sm text-[#52525B] leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 scroll-mt-20">
        <div className="max-w-2xl">
          <span className="text-xs font-bold uppercase tracking-wider text-[#DC2626]">
            Transparent Pricing
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#18181B] mt-1">
            Start free, upgrade when you want your own domain
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {(
            [
              {
                tier: 'starter' as PlanTier,
                features: [
                  'Up to 10 tables & unique QR codes',
                  'Hosted link (/r/your-restaurant)',
                  'Free Direct UPI QR + UTR verification',
                  'Live waiter calls & kitchen tickets',
                ],
                featured: false,
              },
              {
                tier: 'pro' as PlanTier,
                features: [
                  'Unlimited tables & dining zones',
                  'Razorpay Cards / UPI / Netbanking',
                  'Printable table tent batches',
                  'Sales, tax & tips ledger',
                ],
                featured: true,
              },
              {
                tier: 'enterprise' as PlanTier,
                features: [
                  'Everything in Pro Growth',
                  'Custom Domain (menu.yourbrand.in)',
                  'DNS verification & SSL status',
                  'Priority onboarding support',
                ],
                featured: false,
              },
            ] as const
          ).map((plan) => {
            const meta = PLAN_PRICING[plan.tier];
            return (
              <div
                key={plan.tier}
                className={`rounded-3xl p-6 flex flex-col justify-between gap-6 border ${
                  plan.featured
                    ? 'bg-[#18181B] text-white border-[#18181B] shadow-xl'
                    : 'bg-white text-[#18181B] border-[#F3D8D8] shadow-sm'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold">{meta.name}</h3>
                    {plan.featured && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#DC2626] text-white">
                        Most Popular
                      </span>
                    )}
                  </div>
                  <div className="text-3xl font-extrabold">
                    ₹{meta.monthly}
                    <span
                      className={`text-sm font-normal ${
                        plan.featured ? 'text-zinc-400' : 'text-[#52525B]'
                      }`}
                    >
                      /month
                    </span>
                  </div>
                  <p className={`text-xs ${plan.featured ? 'text-zinc-400' : 'text-[#52525B]'}`}>
                    {meta.feeLabel}
                  </p>

                  <ul className="space-y-2.5 pt-4 border-t border-current/15 text-sm">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            plan.featured ? 'text-amber-300' : 'text-[#DC2626]'
                          }`}
                          aria-hidden="true"
                        />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onGoSignup(plan.tier)}
                  className={`w-full py-3 rounded-xl font-semibold text-sm transition-colors ${
                    plan.featured
                      ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white'
                      : 'bg-[#FEF2F2] hover:bg-[#FECACA]/70 text-[#991B1B] border border-[#FECACA]'
                  }`}
                >
                  Get Started with {meta.name}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Demo Storefronts */}
      <section id="showcase" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5 scroll-mt-20">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#DC2626]">
            Live Storefronts
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#18181B] mt-1">
            Preview live restaurant QR menus
          </h2>
          <p className="text-sm text-[#52525B] mt-1">
            Open any restaurant’s public link or scan a table to test ordering, waiter calls, UPI QR, and Razorpay checkout.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {activeRestaurants.map((rest) => (
            <div
              key={rest.id}
              className="bg-white border border-[#F3D8D8] rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold text-white"
                    style={{ backgroundColor: rest.accentColor }}
                  >
                    {rest.cuisineType}
                  </span>
                  {rest.customDomain.status === 'verified' && rest.customDomain.domain ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono">
                      <Globe className="w-3 h-3" aria-hidden="true" />
                      {rest.customDomain.domain}
                    </span>
                  ) : (
                    <span className="text-xs font-mono text-[#52525B]">/r/{rest.slug}</span>
                  )}
                </div>
                <h3 className="text-lg font-bold text-[#18181B]">{rest.name}</h3>
                <p className="text-sm text-[#52525B]">{rest.tagline}</p>
              </div>

              <div className="flex flex-wrap gap-2 pt-3 border-t border-[#F3D8D8]/70">
                <button
                  type="button"
                  onClick={() => onOpenStorefront(rest.slug)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#18181B] hover:bg-zinc-800 text-white text-xs font-semibold transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  Open Storefront
                </button>
                {rest.tables[0] && (
                  <button
                    type="button"
                    onClick={() => onOpenStorefront(rest.slug, rest.tables[0].id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FEF2F2] hover:bg-[#FECACA]/70 text-[#991B1B] border border-[#FECACA] text-xs font-semibold transition-colors"
                  >
                    <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                    Test {rest.tables[0].label}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Clean SaaS Footer */}
      <footer className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 border-t border-[#F3D8D8] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#52525B]">
        <div className="flex items-center gap-2">
          <BrandLogo className="w-6 h-6" />
          <span className="font-bold text-[#18181B]">Qarvia</span>
          <span>•</span>
          <span>Multi-Restaurant QR Ordering &amp; Payment SaaS</span>
        </div>
        <div className="flex items-center gap-5">
          <a href="#features" className="hover:text-[#18181B]">
            Features
          </a>
          <a href="#pricing" className="hover:text-[#18181B]">
            Pricing
          </a>
          <button type="button" onClick={onGoLogin} className="hover:text-[#18181B]">
            Owner Login
          </button>
          <button
            type="button"
            onClick={onGoSuperAdmin}
            className="hover:text-[#18181B] font-medium"
          >
            Platform Admin
          </button>
        </div>
      </footer>
    </div>
  );
}
