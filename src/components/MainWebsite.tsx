import { useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronDown, Lock, Mail, MessageCircle, Play } from 'lucide-react';
import { generateTemplateMenu } from '../data/menuTemplates';
import { FREE, limitsFor, PLAN_NAMES, PLAN_PRICES } from '../data/plans';
import { MENU_DESIGNS, useDesignFonts, type MenuDesign } from '../guest/designs';
import { MenuPreview } from '../guest/MenuPreview';
import type { LegalDoc, PlanTier } from '../types';
import { openUpgrade } from '../utils/upgrade';
import { BrandLogo } from './BrandLogo';
import { ContactSection, DesignsSection, PlanTable, RolesSection } from './HomeSections';
import { ComingSoonTag } from './Locked';

interface MainWebsiteProps {
  ownName?: string;
  onStart: () => void;
  onLogin: () => void;
  onTryDemo: () => void;
  onAdmin: () => void;
  onLegal: (doc: LegalDoc) => void;
}

const STEPS = [
  {
    title: 'The guest scans',
    text: 'Every table has its own QR code. The menu opens in the browser, with nothing to install.',
    line: 'Table 6 opened the menu',
  },
  {
    title: 'The order lands in the kitchen',
    text: 'With the table number, the notes and a sound. Your cook moves it from new to ready.',
    line: '1 × Masala Dosa, no onion',
  },
  {
    title: 'The table calls a waiter',
    text: 'Water, cutlery or the bill. Your staff see who asked and for what, on their own phone.',
    line: 'Table 6: Refill water',
  },
  {
    title: 'They pay you directly',
    text: 'The guest pays your own UPI ID or gives cash. You confirm it and the bill closes.',
    line: 'Confirm payment, Table 6',
  },
];

const FAQS = [
  {
    q: 'What is in the free plan?',
    a: `${FREE.tables} tables with QR codes, ${FREE.menuItems} dishes and ${FREE.staff} staff members, with orders, waiter calls, UPI and cash. No card is needed to start.`,
  },
  {
    q: 'When can I get the paid plans?',
    a: 'They are coming soon. You can ask for one now from the pricing section and we will talk to you on WhatsApp or email.',
  },
  {
    q: 'Can I bring my existing menu?',
    a: 'Yes. Upload a PDF or paste the text, check the dishes and prices we found, and add them to your menu. A scanned photo cannot be read, so paste the text for those.',
  },
  {
    q: 'Where does the guest’s money go?',
    a: 'Straight to your UPI ID. Qarvia does not hold it and takes no commission. You check the UTR number in your bank app and confirm the payment.',
  },
  {
    q: 'Do I have to print new QR codes when the menu changes?',
    a: 'No. A printed code always opens the menu as it is now, whether you change a price, a dish or the whole design.',
  },
  {
    q: 'Can someone order from home with a photo of the QR code?',
    a: 'The code opens the menu for that table, so a photo of it would work. Every order shows its table number, and your kitchen accepts it before cooking. If a code is misused, delete the table and print a new one.',
  },
  {
    q: 'What happens if the internet stops?',
    a: 'New orders cannot arrive until it is back, so keep another way to take orders. Orders that were already placed stay saved.',
  },
  {
    q: 'Does Qarvia give a tax invoice?',
    a: 'No. It adds the tax rate you set to the bill and prints a receipt. Tax invoices and filings stay with you.',
  },
  {
    q: 'Can I leave and have my data deleted?',
    a: 'Yes. Write to info@keshavbansal.in from the email you signed up with, and we delete the account and its data.',
  },
  {
    q: 'What does my staff need?',
    a: 'A phone with a browser. You send each person a link, and they see the kitchen or waiter board. You can switch a link off at any time.',
  },
];

const PLANS: { tier: PlanTier; features: string[] }[] = [
  {
    tier: 'starter',
    features: [
      `${FREE.tables} tables with QR codes`,
      `${FREE.menuItems} dishes`,
      `${FREE.staff} staff members`,
      'Orders, waiter calls, UPI and cash',
      `${MENU_DESIGNS.filter((d) => !d.premium).length} menu designs`,
    ],
  },
  {
    tier: 'pro',
    features: [
      `Up to ${limitsFor('pro').tables} tables`,
      `Up to ${limitsFor('pro').menuItems} dishes`,
      `Up to ${limitsFor('pro').staff} staff members`,
      'Card payments with your Razorpay account',
      `All ${MENU_DESIGNS.length} menu designs`,
    ],
  },
  { tier: 'enterprise', features: ['Everything in Pro Growth', 'The menu on your own domain name'] },
];

export function MainWebsite({ ownName, onStart, onLogin, onTryDemo, onAdmin, onLegal }: MainWebsiteProps) {
  const [design, setDesign] = useState<MenuDesign>(MENU_DESIGNS.find((d) => d.id === 'courtyard')!);
  useDesignFonts([design]);
  const sample = useMemo(
    () => ({
      name: 'Your Restaurant',
      cuisineType: 'Indian kitchen',
      tagline: 'This is what your guests see.',
      accentColor: '#ff9f1c',
      currency: '₹',
      menu: generateTemplateMenu('restaurant'),
    }),
    []
  );
  const start = ownName ? `Open ${ownName}` : 'Start free';

  return (
    <div>
      <header className="mx-auto grid max-w-7xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:px-8 lg:pb-24 lg:pt-20">
        <div className="rise">
          <h1 className="text-[clamp(2.9rem,7vw,4.9rem)] font-extrabold leading-[0.94] tracking-[-0.045em]">
            Your whole menu, <span className="text-rust">on every table.</span>
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-slate">
            Guests scan, order, call a waiter and pay from their own phone. You change a price once and every table
            sees it.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" onClick={onStart} className="m-btn px-6 text-base">
              {start} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={onTryDemo} className="m-ghost px-6 text-base">
              <Play className="h-4 w-4" aria-hidden="true" /> Try the demo
            </button>
          </div>
          <p className="mt-5 text-sm text-slate">Free for {FREE.tables} tables. No card needed.</p>
        </div>

        <div id="designs" className="scroll-mt-24">
          <div className="mx-auto w-full max-w-[350px] rounded-[44px] bg-ink p-3 shadow-[0_40px_80px_-30px_rgba(27,36,41,0.6)]">
            <div key={design.id} className="overlay-in overflow-hidden rounded-[34px]">
              <MenuPreview restaurant={sample} design={design} height={560} />
            </div>
          </div>
          <div className="mx-auto mt-6 max-w-md">
            <p className="text-center text-sm font-semibold text-slate">Pick a look for your menu</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2" role="group" aria-label="Menu designs">
              {MENU_DESIGNS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="m-chip"
                  aria-pressed={design.id === option.id}
                  onClick={() => setDesign(option)}
                >
                  {option.name}
                  {option.premium && <Lock className="h-3 w-3" aria-label="Pro, coming soon" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <section id="how" className="scroll-mt-16 bg-ink py-16 text-white lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="max-w-2xl text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            One dinner, from scan to paid
          </h2>
          <ol className="mt-12 grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <div
                  className="rounded-lg rounded-b-none border-b-2 border-dashed border-ink bg-glow px-4 py-5 font-mono text-sm font-semibold text-ink"
                  style={{ transform: `rotate(${i % 2 ? 1.5 : -1.5}deg)` }}
                  aria-hidden="true"
                >
                  {step.line}
                </div>
                <h3 className="mt-6 text-xl font-bold">
                  <span className="text-ember">{i + 1}.</span> {step.title}
                </h3>
                <p className="mt-2 leading-relaxed text-white/75">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <RolesSection />
      <DesignsSection current={design.id} onPick={setDesign} />

      <section id="pricing" className="mx-auto max-w-7xl scroll-mt-16 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <h2 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Start free. Ask us for more.</h2>
        <p className="mt-3 max-w-xl text-lg text-slate">
          The free plan is open now. The paid plans are coming soon, and we set them up with you personally.
        </p>
        <div className="mt-10 grid gap-5 lg:grid-cols-[1.25fr_1fr_1fr]">
          {PLANS.map(({ tier, features }) => {
            const free = tier === 'starter';
            return (
              <article
                key={tier}
                className={`flex flex-col rounded-3xl p-6 sm:p-8 ${free ? 'bg-ember' : 'border border-line bg-white'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xl font-bold">{PLAN_NAMES[tier]}</h3>
                  {!free && <ComingSoonTag />}
                </div>
                <p className="mt-4 text-5xl font-extrabold tracking-tight" style={{ fontFamily: 'var(--font-body)' }}>
                  ₹{PLAN_PRICES[tier]}
                  <span className="ml-1.5 text-base font-semibold tracking-normal">a month</span>
                </p>
                <ul className="mt-6 flex-1 space-y-2.5">
                  {features.map((feature) => (
                    <li key={feature} className="flex gap-2.5">
                      <Check className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => (free ? onStart() : openUpgrade({ plan: tier }))}
                  className={`mt-8 min-h-12 rounded-xl px-5 font-bold ${
                    free ? 'bg-ink text-white hover:bg-ink-soft' : 'border border-ink hover:bg-glow'
                  }`}
                >
                  {free ? start : 'Talk to us'}
                </button>
              </article>
            );
          })}
        </div>
        <PlanTable />
      </section>

      <section id="faq" className="scroll-mt-16 border-t border-line bg-white py-16 lg:py-24">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.6fr] lg:px-8">
          <h2 className="text-4xl font-extrabold leading-tight tracking-tight">Before you print the QR codes</h2>
          <div className="divide-y divide-line border-y border-line">
            {FAQS.map((faq) => (
              <details key={faq.q} className="group">
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 text-lg font-bold">
                  {faq.q}
                  <ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="max-w-2xl pb-6 leading-relaxed text-slate">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <ContactSection start={start} onStart={onStart} />

      <footer className="bg-ink text-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-10 md:flex-row">
            <div className="max-w-sm">
              <div className="flex items-center gap-2.5">
                <BrandLogo className="h-10 w-10" />
                <span className="text-2xl font-extrabold" style={{ fontFamily: 'var(--font-display)' }}>
                  Qarvia
                </span>
              </div>
              <p className="mt-3 text-white/75">QR menus, table orders and waiter calls for restaurants and cafés.</p>
            </div>
            <div className="grid grid-cols-2 gap-x-14 text-white/85">
              <div className="flex flex-col items-start">
                <button type="button" onClick={onStart} className="min-h-10 hover:text-ember">{start}</button>
                <button type="button" onClick={onLogin} className="min-h-10 hover:text-ember">Log in</button>
                <button type="button" onClick={onTryDemo} className="min-h-10 hover:text-ember">Demo</button>
                <a
                  href="/privacy"
                  className="flex min-h-10 items-center hover:text-ember"
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                    event.preventDefault();
                    onLegal('privacy');
                  }}
                >
                  Privacy Policy
                </a>
                <a
                  href="/terms"
                  className="flex min-h-10 items-center hover:text-ember"
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                    event.preventDefault();
                    onLegal('terms');
                  }}
                >
                  Terms of Service
                </a>
              </div>
              <div className="flex flex-col items-start">
                <a href="https://wa.me/919358391857" target="_blank" rel="noreferrer" className="flex min-h-10 items-center gap-2 hover:text-ember">
                  <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp
                </a>
                <a href="mailto:info@keshavbansal.in" className="flex min-h-10 items-center gap-2 hover:text-ember">
                  <Mail className="h-4 w-4" aria-hidden="true" /> Email us
                </a>
                <button type="button" onClick={onAdmin} className="min-h-10 hover:text-ember">Admin</button>
              </div>
            </div>
          </div>
          <p className="mt-10 border-t border-white/15 pt-6 text-sm text-white/70">
            © 2026 Qarvia. Made by{' '}
            <a href="https://keshavbansal.in" rel="author" className="font-semibold text-white hover:text-ember">
              Keshav Bansal
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
