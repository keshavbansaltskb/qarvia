import { ArrowRight, Check, Mail, MessageCircle, Minus } from 'lucide-react';
import { FREE, limitsFor, PLAN_NAMES } from '../data/plans';
import { MENU_DESIGNS, type MenuDesign } from '../guest/designs';
import type { PlanTier } from '../types';
import { ComingSoonTag } from './Locked';

const ROLES = [
  {
    who: 'Guest',
    where: 'On their own phone',
    lead: 'Opens the menu with a scan. No app, no account.',
    points: [
      'Searches dishes and filters by veg and other diets',
      'Adds a note to a dish, such as less spicy',
      'Watches the order move from new to cooking to ready',
      'Calls a waiter, asks for the bill, pays by UPI or cash',
    ],
  },
  {
    who: 'Kitchen',
    where: 'On a phone or tablet by the stove',
    lead: 'Sees only what has to be cooked, never the prices.',
    points: [
      'A sound for every new order',
      'Table number, dishes and notes on one ticket',
      'One tap from new to cooking to ready, with undo',
    ],
  },
  {
    who: 'Waiter',
    where: 'On the phone in their pocket',
    lead: 'Knows which table needs them, and why.',
    points: [
      'Waiter calls with the table and the reason',
      'Orders that are ready to serve',
      'Which orders are still not paid',
    ],
  },
  {
    who: 'Owner',
    where: 'On any phone or computer',
    lead: 'Runs the place from one screen.',
    points: [
      'Changes a price or marks a dish sold out, on every table at once',
      'Confirms payments, closes bills and prints receipts',
      'Adds tables and prints their QR codes',
      'Gives each staff member a link, and switches it off when they leave',
    ],
  },
];

export function RolesSection() {
  return (
    <section id="roles" className="mx-auto max-w-7xl scroll-mt-16 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      <h2 className="max-w-3xl text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
        Four people, one order, nobody shouting across the room
      </h2>
      <div className="mt-10 border-t-2 border-ink lg:mt-14">
        {ROLES.map((role) => (
          <article
            key={role.who}
            className="grid gap-x-10 gap-y-4 border-b border-line py-8 md:grid-cols-[1fr_1.1fr_1.5fr] lg:py-10"
          >
            <div>
              <h3 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{role.who}</h3>
              <p className="mt-1 text-sm text-slate">{role.where}</p>
            </div>
            <p className="text-lg font-semibold leading-snug text-rust md:pt-1.5">{role.lead}</p>
            <ul className="space-y-2 md:pt-1.5">
              {role.points.map((point) => (
                <li key={point} className="flex gap-2.5">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-rust" aria-hidden="true" />
                  {point}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}

/** The full list of looks. Picking one shows it on the phone at the top. */
export function DesignsSection({ current, onPick }: { current: string; onPick: (design: MenuDesign) => void }) {
  return (
    <section className="bg-glow py-16 lg:py-24">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.7fr] lg:px-8">
        <div>
          <h2 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            A menu that looks like your place
          </h2>
          <p className="mt-4 max-w-md text-lg text-slate">
            Same dishes, different room. Switch the design whenever you like. The printed QR codes stay the same.
          </p>
        </div>
        <ul className="border-t border-ink/15">
          {MENU_DESIGNS.map((design) => (
            <li key={design.id} className="border-b border-ink/15">
              <button
                type="button"
                aria-pressed={current === design.id}
                onClick={() => {
                  onPick(design);
                  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                  document.getElementById('designs')?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
                }}
                className="group grid w-full gap-x-6 gap-y-1 py-4 text-left sm:grid-cols-[15.5rem_1fr_auto] sm:items-center"
              >
                <span className="flex items-center gap-3 text-xl font-bold">
                  {design.name}
                  {design.premium && <ComingSoonTag />}
                </span>
                <span className="text-slate">{design.blurb}</span>
                <span className="flex items-center gap-1.5 text-sm font-bold text-rust group-hover:underline">
                  See it <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const TIERS: PlanTier[] = ['starter', 'pro', 'enterprise'];
const ROWS: { label: string; value: (tier: PlanTier) => string | boolean }[] = [
  { label: 'Tables with their own QR code', value: (t) => String(limitsFor(t).tables) },
  { label: 'Dishes', value: (t) => limitsFor(t).menuItems.toLocaleString('en-IN') },
  { label: 'Staff members', value: (t) => String(limitsFor(t).staff) },
  { label: 'Orders', value: () => 'No limit' },
  { label: 'UPI and cash', value: () => true },
  { label: 'Card payments with your Razorpay account', value: (t) => limitsFor(t).razorpay },
  { label: 'Menu designs', value: (t) => String(MENU_DESIGNS.filter((d) => limitsFor(t).premiumDesigns || !d.premium).length) },
  { label: 'Menu on your own domain name', value: (t) => limitsFor(t).customDomain },
];

export function PlanTable() {
  return (
    <div className="mt-12">
      <h3 className="text-2xl font-bold">What each plan includes</h3>
      <div className="m-scroll mt-4 overflow-x-auto rounded-2xl border border-line bg-white" tabIndex={0} role="group" aria-label="Plan comparison">
        <table className="w-full min-w-[36rem] text-left">
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="px-5 py-4 text-sm font-semibold text-slate">
                Included
              </th>
              {TIERS.map((tier) => (
                <th key={tier} scope="col" className={`px-5 py-4 font-bold ${tier === 'starter' ? 'bg-glow' : ''}`}>
                  {PLAN_NAMES[tier]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {ROWS.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="px-5 py-3.5 font-normal">
                  {row.label}
                </th>
                {TIERS.map((tier) => {
                  const value = row.value(tier);
                  return (
                    <td key={tier} className={`px-5 py-3.5 font-bold tabular-nums ${tier === 'starter' ? 'bg-glow' : ''}`}>
                      {typeof value === 'string' ? (
                        value
                      ) : value ? (
                        <Check className="h-5 w-5" aria-label="Yes" />
                      ) : (
                        <Minus className="h-5 w-5 text-mist" aria-label="No" />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-slate">
        At {FREE.tables} tables, {FREE.menuItems} dishes or {FREE.staff} staff you cannot add more on the free plan.
        Everything you already have keeps working.
      </p>
    </div>
  );
}

export function ContactSection({ start, onStart }: { start: string; onStart: () => void }) {
  return (
    <section id="contact" className="scroll-mt-16 bg-ember py-16 lg:py-20">
      <div className="mx-auto grid max-w-7xl items-end gap-10 px-4 sm:px-6 lg:grid-cols-[1.4fr_1fr] lg:px-8">
        <div>
          <h2 className="text-4xl font-extrabold leading-[1.02] tracking-tight sm:text-6xl">Try it on one table tonight</h2>
          <p className="mt-5 max-w-xl text-lg">
            Make the account, add your UPI ID, print one QR code and place an order yourself. If something is unclear, ask
            Keshav, who makes Qarvia.
          </p>
          <button type="button" onClick={onStart} className="mt-7 min-h-12 rounded-xl bg-ink px-6 font-bold text-white hover:bg-ink-soft">
            {start}
          </button>
        </div>
        <div className="divide-y divide-ink/20 border-y border-ink/20">
          <a href="https://wa.me/919358391857" target="_blank" rel="noreferrer" className="flex min-h-16 items-center gap-3 text-lg font-bold hover:underline">
            <MessageCircle className="h-5 w-5" aria-hidden="true" /> Message us on WhatsApp
          </a>
          <a href="mailto:info@keshavbansal.in" className="flex min-h-16 items-center gap-3 break-all text-lg font-bold hover:underline">
            <Mail className="h-5 w-5 shrink-0" aria-hidden="true" /> info@keshavbansal.in
          </a>
        </div>
      </div>
    </section>
  );
}
