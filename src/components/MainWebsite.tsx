import {
  ArrowRight,
  BellRing,
  Check,
  ChevronDown,
  Clock,
  CreditCard,
  FileUp,
  Globe2,
  LayoutDashboard,
  PencilLine,
  Play,
  QrCode,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  UtensilsCrossed,
  Wallet,
  Zap,
} from 'lucide-react';
import type { PlanTier, Restaurant } from '../types';
import { PLAN_PRICING } from '../data/plans';
import { BrandLogo } from './BrandLogo';

interface MainWebsiteProps {
  loggedInRestaurant?: Restaurant;
  onGoSignup: (plan?: PlanTier) => void;
  onGoLogin: () => void;
  onGoDashboard: (slug?: string) => void;
  onGoSuperAdmin: () => void;
  onTryDemo: () => void;
}

const FEATURES = [
  {
    icon: FileUp,
    title: 'PDF Upload',
    desc: 'Upload an existing menu and go live in under 60 seconds. Our parser turns price lists into editable dishes.',
    badge: 'Fast setup',
  },
  {
    icon: Zap,
    title: 'Real-Time Updates',
    desc: 'Change prices, mark items sold out, or launch specials instantly. Every table sees the update immediately.',
    badge: 'Live sync',
  },
  {
    icon: QrCode,
    title: 'Table QR Studio',
    desc: 'Generate a unique QR for every table. Guests scan, order and pay — no app download, no login.',
    badge: '5 free on Starter',
  },
  {
    icon: CreditCard,
    title: 'Direct UPI & Razorpay',
    desc: 'Keep settlements direct with your own UPI ID, or accept cards and netbanking through Razorpay.',
    badge: 'Real payments',
  },
  {
    icon: BellRing,
    title: 'Waiter Call Queue',
    desc: 'Guests ask for water, cutlery or the bill from their phone. Staff see a prioritised live queue.',
    badge: 'Faster service',
  },
  {
    icon: Globe2,
    title: 'Custom Domain',
    desc: 'Serve your menu on menu.yourrestaurant.in with DNS verification, SSL status and clean branded links.',
    badge: 'Pro & above',
  },
];

const STEPS = [
  {
    icon: FileUp,
    step: '01',
    title: 'Upload or pick a menu',
    desc: 'Bring a PDF, or start with a ready-to-edit menu generated for your business type.',
  },
  {
    icon: QrCode,
    step: '02',
    title: 'Print your table QRs',
    desc: 'Download individual QR cards or print the whole batch for your dining room in one click.',
  },
  {
    icon: LayoutDashboard,
    step: '03',
    title: 'Run service live',
    desc: 'Watch orders arrive, resolve waiter calls and reconcile UPI, card and cash payments.',
  },
];

const FAQS = [
  {
    q: 'How many table QR codes do I get on the free plan?',
    a: 'Starter is free forever and includes five table QR codes. Each QR is unique to a table, so every order and waiter call arrives with the right table number. Pro Growth removes the table limit.',
  },
  {
    q: 'Can I upload my existing PDF menu?',
    a: 'Yes. Open Menu → Import PDF, choose your file and Qarvia extracts the dishes and prices into an editable preview. You can fix any line before importing, or paste text directly if your PDF is image-only.',
  },
  {
    q: 'Do guests need to install an app or create an account?',
    a: 'No. Guests scan the QR, browse your live menu and order from the browser. They can call a waiter, choose UPI, card or cash, and get a digital receipt.',
  },
  {
    q: 'How do payments settle?',
    a: 'With direct UPI, money goes straight to the UPI ID saved in your dashboard — Qarvia takes no commission. You can also connect Razorpay for cards and netbanking, or accept cash at the table.',
  },
  {
    q: 'Can I use my own domain?',
    a: 'Custom Domain Pro includes branded menu hosting such as menu.yourrestaurant.in, with DNS instructions, verification status and SSL tracking inside the dashboard.',
  },
  {
    q: 'What happens after I sign up?',
    a: 'You verify your email, choose your business type and land in a dashboard with a sample menu already loaded. Add your UPI ID, connect a gateway and set up a domain whenever you are ready.',
  },
];

export function MainWebsite({
  loggedInRestaurant,
  onGoSignup,
  onGoLogin,
  onGoDashboard,
  onGoSuperAdmin,
  onTryDemo,
}: MainWebsiteProps) {
  const primaryCta = () => {
    if (loggedInRestaurant) {
      onGoDashboard(loggedInRestaurant.slug);
      return;
    }
    onGoSignup('starter');
  };

  return (
    <div className="space-y-16 sm:space-y-24 pb-10">
      {/* HERO */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-[#F3D8D8] text-xs font-semibold text-[#991B1B] shadow-sm">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#DC2626] opacity-60" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#DC2626]" />
              </span>
              Built for independent restaurants, cafés &amp; bars
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[56px] font-extrabold leading-[1.05] tracking-tight text-[#18181B]">
              Serve faster.
              <br />
              Sell smarter.
              <br />
              <span className="text-[#DC2626]">One scan at a time.</span>
            </h1>

            <p className="text-base sm:text-lg text-[#52525B] leading-relaxed max-w-xl">
              Qarvia turns your menu into a live QR experience. Guests order,
              call a waiter and pay from their phone. You update prices and
              sold-out dishes instantly — no reprints, no app, no commission.
            </p>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={primaryCta}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-sm shadow-lg shadow-red-600/15 transition-colors"
              >
                {loggedInRestaurant ? (
                  <>
                    <Store className="w-4 h-4" aria-hidden="true" />
                    Open {loggedInRestaurant.name}
                  </>
                ) : (
                  <>
                    Start free — 5 table QRs
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onTryDemo}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-white hover:bg-[#FEF2F2] border border-[#F3D8D8] text-[#18181B] font-semibold text-sm transition-colors"
              >
                <Play className="w-4 h-4 text-[#DC2626]" aria-hidden="true" />
                Try the live demo
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs font-semibold text-[#52525B]">
              {['No card required', 'No commissions on UPI', 'Live in under a minute'].map(
                (item) => (
                  <span key={item} className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    {item}
                  </span>
                )
              )}
            </div>
          </div>

          {/* Product visual */}
          <div className="lg:col-span-6 relative" aria-hidden="true">
            <div className="absolute -top-6 -right-4 h-40 w-40 rounded-full bg-[#FECACA]/60 blur-3xl" />
            <div className="absolute -bottom-8 -left-6 h-44 w-44 rounded-full bg-amber-100 blur-3xl" />

            <div className="relative rounded-3xl bg-[#18181B] p-3 sm:p-4 shadow-2xl border border-zinc-800">
              <div className="rounded-2xl bg-[#FFFDFB] overflow-hidden">
                {/* Mock browser bar */}
                <div className="flex items-center gap-2 px-4 py-3 bg-white border-b border-[#F3D8D8]">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-300" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-300" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-300" />
                  <div className="ml-2 flex-1 rounded-md bg-[#FFFDFB] border border-[#F3D8D8] px-3 py-1 text-[10px] font-mono text-[#71717A]">
                    qarvia.app/r/your-restaurant/table-12
                  </div>
                </div>

                <div className="grid grid-cols-5">
                  {/* Menu mock */}
                  <div className="col-span-3 p-4 sm:p-5 space-y-3.5">
                    <div className="flex items-center gap-2">
                      <div className="h-9 w-9 rounded-xl bg-[#DC2626] text-white grid place-items-center font-extrabold text-sm">
                        B
                      </div>
                      <div>
                        <div className="text-sm font-extrabold text-[#18181B]">Bombay Spice House</div>
                        <div className="text-[10px] text-[#52525B]">Table 12 • Dine-in</div>
                      </div>
                    </div>

                    <div className="flex gap-1.5">
                      {['Popular', 'Mains', 'Drinks'].map((tab, i) => (
                        <span
                          key={tab}
                          className={`px-2.5 py-1 rounded-full text-[9px] font-bold ${
                            i === 0
                              ? 'bg-[#18181B] text-white'
                              : 'bg-white border border-[#F3D8D8] text-[#52525B]'
                          }`}
                        >
                          {tab}
                        </span>
                      ))}
                    </div>

                    {[
                      { name: 'Butter Chicken', price: '₹460', tag: 'Chef pick' },
                      { name: 'Garlic Butter Naan', price: '₹70', tag: 'Veg' },
                      { name: 'Masala Chaas', price: '₹90', tag: 'Chilled' },
                    ].map((dish) => (
                      <div
                        key={dish.name}
                        className="flex items-center justify-between gap-2 rounded-xl bg-white border border-[#F3D8D8] p-2.5"
                      >
                        <div>
                          <div className="text-[11px] font-bold text-[#18181B]">{dish.name}</div>
                          <div className="text-[9px] text-[#71717A]">{dish.tag}</div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold text-[#18181B]">{dish.price}</span>
                          <span className="h-5 w-5 rounded-md bg-[#DC2626] text-white grid place-items-center text-xs font-bold">
                            +
                          </span>
                        </div>
                      </div>
                    ))}

                    <div className="rounded-xl bg-[#18181B] text-white px-3 py-2.5 flex items-center justify-between">
                      <span className="text-[10px] font-semibold">2 items • Table 12</span>
                      <span className="text-[10px] font-bold text-amber-300">Pay ₹530</span>
                    </div>
                  </div>

                  {/* Side panel mock */}
                  <div className="col-span-2 bg-white border-l border-[#F3D8D8] p-3 space-y-3">
                    <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-2.5">
                      <QrCode className="w-6 h-6 text-[#DC2626] mb-1.5" />
                      <div className="text-[9px] font-bold text-[#18181B]">Table QR active</div>
                      <div className="text-[8px] text-[#52525B]">Table 12 • Main Hall</div>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
                      <ShieldCheck className="w-5 h-5 text-emerald-700 mb-1" />
                      <div className="text-[9px] font-bold text-emerald-900">UPI verified</div>
                      <div className="text-[8px] text-emerald-700">Direct settlement</div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[8px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                        Live updates
                      </div>
                      {['Prices synced', 'Stock toggled', 'Waiter alerts on'].map((label) => (
                        <div key={label} className="flex items-center gap-1.5 text-[8px] text-[#52525B]">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          {label}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Floating cards */}
            <div className="absolute -bottom-5 left-3 sm:left-6 rounded-xl bg-white border border-[#F3D8D8] shadow-xl p-3 flex items-center gap-2.5">
              <span className="h-9 w-9 rounded-full bg-emerald-100 text-emerald-700 grid place-items-center">
                <Wallet className="w-4 h-4" />
              </span>
              <div>
                <div className="text-[10px] text-[#71717A]">Table 12 paid</div>
                <div className="text-sm font-extrabold text-[#18181B]">₹530.00</div>
              </div>
            </div>

            <div className="absolute -top-4 right-2 sm:right-4 rounded-xl bg-white border border-[#F3D8D8] shadow-xl px-3 py-2 flex items-center gap-2">
              <span className="h-7 w-7 rounded-full bg-amber-100 text-amber-800 grid place-items-center">
                <BellRing className="w-3.5 h-3.5" />
              </span>
              <div className="text-[9px] font-bold text-[#18181B]">Waiter called · Table 7</div>
            </div>
          </div>
        </div>
      </section>

      {/* VALUE STRIP */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-[#F3D8D8] bg-white shadow-sm grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-[#F3D8D8] overflow-hidden">
          {[
            { value: '< 60s', label: 'PDF menu to live' },
            { value: '0%', label: 'Commission on direct UPI' },
            { value: '5', label: 'Free table QR codes' },
            { value: '24×7', label: 'Real-time menu sync' },
          ].map((stat) => (
            <div key={stat.label} className="p-5 sm:p-6 text-center">
              <div className="text-2xl sm:text-3xl font-extrabold text-[#18181B]">{stat.value}</div>
              <div className="text-[11px] sm:text-xs text-[#52525B] mt-1">{stat.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* PROBLEM / SOLUTION */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-10 items-stretch">
          <div className="rounded-3xl border border-[#F3D8D8] bg-[#FFF7F7] p-6 sm:p-8">
            <span className="text-xs font-bold uppercase tracking-wider text-[#991B1B]">
              The everyday rush
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#18181B] mt-2">
              Printed menus can&apos;t keep up with your kitchen.
            </h2>
            <ul className="mt-5 space-y-3.5 text-sm text-[#52525B]">
              {[
                'A price change means a full reprint — and stale copies still on tables.',
                'Sold-out dishes keep getting ordered because nobody updated the menu.',
                'Servers spend the evening taking orders instead of reading the room.',
                'Guests wait for the bill while staff hunt for the card machine.',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#DC2626] shrink-0" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-3xl border border-[#18181B] bg-[#18181B] text-white p-6 sm:p-8 relative overflow-hidden">
            <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#DC2626]/20 blur-2xl" />
            <span className="relative text-xs font-bold uppercase tracking-wider text-amber-300">
              The Qarvia way
            </span>
            <h2 className="relative text-2xl sm:text-3xl font-extrabold mt-2">
              One live menu. Every table. Always current.
            </h2>
            <ul className="relative mt-5 space-y-3.5 text-sm text-zinc-300">
              {[
                'Change a price or mark an item sold out — every QR reflects it instantly.',
                'Orders land on a kitchen display with table numbers and notes attached.',
                'Guests call a waiter from their phone; your team sees one prioritised queue.',
                'UPI settles directly to you, cards verify automatically, cash stays simple.',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircleMark />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-24">
        <div className="max-w-2xl">
          <span className="text-xs font-bold uppercase tracking-wider text-[#DC2626]">
            From PDF to first order
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#18181B] mt-1.5">
            Three steps. One short setup.
          </h2>
          <p className="text-sm sm:text-base text-[#52525B] mt-2">
            No implementation calls, no hardware, no long onboarding. Sign up,
            bring your menu and print your table QRs.
          </p>
        </div>

        <div className="mt-7 grid grid-cols-1 md:grid-cols-3 gap-5">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <div key={step.step} className="relative bg-white border border-[#F3D8D8] rounded-2xl p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="inline-flex p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626]">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <span className="text-2xl font-extrabold text-[#F3D8D8]">{step.step}</span>
                </div>
                <h3 className="text-lg font-bold text-[#18181B] mt-4">{step.title}</h3>
                <p className="text-sm text-[#52525B] leading-relaxed mt-1.5">{step.desc}</p>
                {index < STEPS.length - 1 && (
                  <span className="hidden md:block absolute top-1/2 -right-4 w-3 border-t-2 border-dashed border-[#F3D8D8]" />
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-24 space-y-6">
        <div className="max-w-2xl">
          <span className="text-xs font-bold uppercase tracking-wider text-[#DC2626]">
            Everything in one place
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#18181B] mt-1.5">
            Built for the floor, not the back office.
          </h2>
          <p className="text-sm sm:text-base text-[#52525B] mt-2">
            Qarvia keeps the guest experience simple and gives your team one
            clear place to run service.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
                className="group bg-white border border-[#F3D8D8] rounded-2xl p-6 shadow-sm hover:shadow-md hover:border-[#FECACA] transition-all"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="inline-flex p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626]">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FFFDFB] border border-[#F3D8D8] text-[#71717A]">
                    {feature.badge}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-[#18181B] mt-4">{feature.title}</h3>
                <p className="text-sm text-[#52525B] leading-relaxed mt-1.5">{feature.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* REAL-TIME SPOTLIGHT */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-3xl bg-[#18181B] text-white p-6 sm:p-10 lg:p-12 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center overflow-hidden relative">
          <div className="absolute -left-20 -bottom-24 h-72 w-72 rounded-full bg-[#DC2626]/20 blur-3xl" />
          <div className="relative space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-amber-300">
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />
              Real-time by default
            </span>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold leading-tight">
              Change a price. It&apos;s already live.
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
              No publish button, no cache to clear, no reprint. Edit a dish once
              and every table QR serves the same up-to-date menu instantly.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {['Prices', 'Sold-out items', 'Special menus', 'Availability'].map((tag) => (
                <span key={tag} className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200">
                  {tag}
                </span>
              ))}
            </div>
          </div>

          <div className="relative" aria-hidden="true">
            <div className="rounded-2xl bg-white text-[#18181B] p-5 shadow-2xl space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                    Menu editor
                  </div>
                  <div className="text-sm font-extrabold">Truffle Cacio e Pepe</div>
                </div>
                <span className="px-2 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                  Live now
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-[#F3D8D8] p-3">
                  <div className="text-[10px] text-[#71717A]">Price</div>
                  <div className="text-lg font-extrabold">₹790</div>
                </div>
                <div className="rounded-xl border border-[#F3D8D8] p-3">
                  <div className="text-[10px] text-[#71717A]">Status</div>
                  <div className="text-sm font-bold text-emerald-700">In stock</div>
                </div>
              </div>
              <div className="rounded-xl bg-[#FFFDFB] border border-[#F3D8D8] p-3 space-y-2">
                {[
                  { label: 'Diavola Pizza', status: 'In stock', ok: true },
                  { label: 'Burrata & Tomato', status: 'Sold out', ok: false },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between text-xs">
                    <span className="font-semibold">{row.label}</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        row.ok
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${row.ok ? 'bg-emerald-500' : 'bg-zinc-400'}`} />
                      {row.status}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 text-[10px] text-emerald-700 font-semibold">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Synced to 18 table QRs just now
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* DEMO */}
      <section id="demo" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-24">
        <div className="rounded-3xl border border-[#F3D8D8] bg-white p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center shadow-sm">
          <div className="space-y-4">
            <span className="text-xs font-bold uppercase tracking-wider text-[#DC2626]">
              See it before you sign up
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#18181B]">
              Take the guest journey for a spin.
            </h2>
            <p className="text-sm sm:text-base text-[#52525B] leading-relaxed">
              Launch a private demo with a randomized menu, six table QR codes,
              live orders, a waiter call and a working checkout. Explore the
              dashboard, open a table menu and pay — no account needed.
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-[#52525B]">
              {[
                'Randomized menu & tables',
                'QR codes you can preview',
                'UPI, card & cash checkout',
                'Kitchen and waiter queues',
              ].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={onTryDemo}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#18181B] hover:bg-zinc-800 text-white text-sm font-semibold"
              >
                <Play className="w-4 h-4 text-amber-300" aria-hidden="true" />
                Launch the demo
              </button>
              <button
                type="button"
                onClick={() => onGoSignup('starter')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#F3D8D8] bg-white hover:bg-[#FEF2F2] text-sm font-semibold text-[#18181B]"
              >
                Start with my own menu
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="relative" aria-hidden="true">
            <div className="rounded-2xl bg-[#FFFDFB] border border-[#F3D8D8] p-4 shadow-lg">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="h-8 w-8 rounded-lg bg-[#DC2626] text-white grid place-items-center">
                    <QrCode className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-xs font-extrabold text-[#18181B]">Demo Bistro</div>
                    <div className="text-[9px] text-[#71717A]">6 tables • 10 dishes</div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-800">
                  Live demo
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {['Table 1', 'Table 2', 'Garden 1', 'Table 3', 'Chef Counter', 'Bar Seat'].map((table) => (
                  <div key={table} className="rounded-lg border border-[#F3D8D8] bg-white p-2 text-center">
                    <div className="mx-auto mb-1.5 h-8 w-8 rounded bg-[#18181B] grid place-items-center">
                      <QrCode className="w-5 h-5 text-white" />
                    </div>
                    <div className="text-[8px] font-bold text-[#18181B] truncate">{table}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between rounded-xl bg-[#18181B] text-white p-3">
                <div>
                  <div className="text-[9px] text-zinc-400">Today</div>
                  <div className="text-sm font-extrabold">₹4,280</div>
                </div>
                <div className="flex items-center gap-1.5 text-[9px] text-emerald-300 font-semibold">
                  <ScanLine className="w-3.5 h-3.5" />
                  42 scans
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PRICING */}
      <section id="pricing" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-24 space-y-6">
        <div className="max-w-2xl">
          <span className="text-xs font-bold uppercase tracking-wider text-[#DC2626]">
            Simple pricing
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#18181B] mt-1.5">
            Start free. Upgrade when you grow.
          </h2>
          <p className="text-sm sm:text-base text-[#52525B] mt-2">
            Every plan includes QR ordering, live menu updates, waiter calls and
            the full owner dashboard. No setup fee.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
          {(
            [
              {
                tier: 'starter' as PlanTier,
                features: [
                  '5 unique table QR codes',
                  'Hosted link (/r/your-restaurant)',
                  'PDF menu import & templates',
                  'Direct UPI QR + UTR verification',
                  'Live orders & waiter calls',
                ],
                featured: false,
                cta: 'Start free',
              },
              {
                tier: 'pro' as PlanTier,
                features: [
                  'Unlimited tables & zones',
                  'Razorpay cards, UPI & netbanking',
                  'Printable table-tent batches',
                  'Sales, tax & tips ledger',
                  'Priority kitchen display',
                ],
                featured: true,
                cta: 'Choose Pro Growth',
              },
              {
                tier: 'enterprise' as PlanTier,
                features: [
                  'Everything in Pro Growth',
                  'Custom domain (menu.yourbrand.in)',
                  'DNS verification & SSL status',
                  'White-label guest experience',
                  'Priority onboarding support',
                ],
                featured: false,
                cta: 'Choose Custom Domain',
              },
            ] as const
          ).map((plan) => {
            const meta = PLAN_PRICING[plan.tier];
            return (
              <div
                key={plan.tier}
                className={`rounded-3xl p-6 flex flex-col justify-between gap-6 border relative ${
                  plan.featured
                    ? 'bg-[#18181B] text-white border-[#18181B] shadow-xl md:-mt-2 md:mb-2'
                    : 'bg-white text-[#18181B] border-[#F3D8D8] shadow-sm'
                }`}
              >
                {plan.featured && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-[10px] font-bold bg-[#DC2626] text-white shadow">
                    Most popular
                  </span>
                )}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold">{meta.name}</h3>
                    {plan.tier === 'starter' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                        Free forever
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
                  {plan.cta}
                </button>
              </div>
            );
          })}
        </div>

        <p className="text-center text-xs text-[#71717A]">
          Prices in INR. Cancel or change plans anytime. Payment gateway fees are
          charged by your gateway provider.
        </p>
      </section>

      {/* FAQ */}
      <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-24 space-y-5">
        <div className="text-center max-w-2xl mx-auto">
          <span className="text-xs font-bold uppercase tracking-wider text-[#DC2626]">
            Questions, answered
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#18181B] mt-1.5">
            The details restaurant owners ask about.
          </h2>
        </div>

        <div className="space-y-3">
          {FAQS.map((faq) => (
            <details
              key={faq.q}
              className="group bg-white border border-[#F3D8D8] rounded-2xl p-5 shadow-sm open:shadow-md transition-shadow"
            >
              <summary className="flex items-center justify-between gap-3 cursor-pointer list-none">
                <span className="text-sm sm:text-base font-bold text-[#18181B]">{faq.q}</span>
                <ChevronDown className="w-4 h-4 text-[#52525B] shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="mt-3 text-sm text-[#52525B] leading-relaxed">{faq.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-3xl bg-[#DC2626] text-white p-8 sm:p-12 text-center relative overflow-hidden">
          <div className="absolute inset-0 opacity-15" aria-hidden="true">
            <div className="absolute -top-24 -left-10 h-64 w-64 rounded-full bg-white blur-3xl" />
            <div className="absolute -bottom-28 right-0 h-72 w-72 rounded-full bg-amber-200 blur-3xl" />
          </div>
          <div className="relative max-w-2xl mx-auto space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-[11px] font-semibold">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Five table QRs free, forever
            </span>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold leading-tight">
              Your next menu update should take seconds, not a print run.
            </h2>
            <p className="text-sm sm:text-base text-red-50">
              Create your workspace, pick a menu template and be serving from QR
              before your next guest sits down.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={primaryCta}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white hover:bg-red-50 text-[#991B1B] font-bold text-sm shadow-lg"
              >
                <Store className="w-4 h-4" aria-hidden="true" />
                {loggedInRestaurant ? 'Open my dashboard' : 'Create my restaurant'}
              </button>
              <button
                type="button"
                onClick={onTryDemo}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/25 text-white font-semibold text-sm"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                Explore demo
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 border-t border-[#F3D8D8]">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6 pb-6">
          <div className="space-y-2 max-w-sm">
            <div className="flex items-center gap-2">
              <BrandLogo className="w-7 h-7" />
              <span className="font-bold text-lg text-[#18181B]">Qarvia</span>
            </div>
            <p className="text-xs text-[#52525B] leading-relaxed">
              QR ordering, live menus, waiter calls and table payments for
              independent restaurants, cafés and bars.
            </p>
            <div className="flex items-center gap-2 pt-1 text-[11px] font-semibold text-[#52525B]">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-[#F3D8D8]">
                <Smartphone className="w-3 h-3" aria-hidden="true" />
                UPI
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-[#F3D8D8]">
                <CreditCard className="w-3 h-3" aria-hidden="true" />
                Razorpay
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-[#F3D8D8]">
                <Wallet className="w-3 h-3" aria-hidden="true" />
                Cash
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-10 gap-y-4 text-xs">
            <div className="space-y-2">
              <div className="font-bold text-[#18181B]">Product</div>
              <a href="#features" className="block text-[#52525B] hover:text-[#18181B]">
                Features
              </a>
              <a href="#pricing" className="block text-[#52525B] hover:text-[#18181B]">
                Pricing
              </a>
              <a href="#demo" className="block text-[#52525B] hover:text-[#18181B]">
                Interactive demo
              </a>
            </div>
            <div className="space-y-2">
              <div className="font-bold text-[#18181B]">Get started</div>
              <button type="button" onClick={() => onGoSignup('starter')} className="block text-left text-[#52525B] hover:text-[#18181B]">
                Create account
              </button>
              <button type="button" onClick={onGoLogin} className="block text-left text-[#52525B] hover:text-[#18181B]">
                Owner login
              </button>
              <a href="#faq" className="block text-[#52525B] hover:text-[#18181B]">
                FAQ
              </a>
            </div>
            <div className="space-y-2">
              <div className="font-bold text-[#18181B]">Platform</div>
              <button type="button" onClick={onGoSuperAdmin} className="block text-left text-[#52525B] hover:text-[#18181B]">
                Platform admin
              </button>
              <span className="block text-[#A1A1AA]">Made for India</span>
              <span className="inline-flex items-center gap-1 text-[#A1A1AA]">
                <Clock className="w-3 h-3" aria-hidden="true" />
                2026 Qarvia
              </span>
            </div>
          </div>
        </div>

        <div className="py-4 border-t border-[#F3D8D8]/70 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#71717A]">
          <span className="text-center sm:text-left">
            © 2026 Qarvia. All rights reserved. · Made by{" "}
            <a href="https://keshavbansal.in" rel="author" className="font-medium text-[#3F3F46] hover:text-[#18181B] hover:underline">
              Keshav Bansal
            </a>
          </span>
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" aria-hidden="true" />
              Secure payments
            </span>
            <span className="inline-flex items-center gap-1">
              <UtensilsCrossed className="w-3 h-3" aria-hidden="true" />
              Built for hospitality
            </span>
            <span className="inline-flex items-center gap-1">
              <PencilLine className="w-3 h-3" aria-hidden="true" />
              Cancel anytime
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function CheckCircleMark() {
  return (
    <span className="mt-0.5 h-4 w-4 rounded-full bg-emerald-500/20 text-emerald-300 grid place-items-center shrink-0">
      <Check className="w-2.5 h-2.5" aria-hidden="true" />
    </span>
  );
}
