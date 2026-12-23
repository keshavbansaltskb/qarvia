import type { ReactNode } from 'react';
import type { LegalDoc } from '../types';

const EMAIL = (
  <a href="mailto:info@keshavbansal.in" className="font-semibold text-rust underline underline-offset-4">
    info@keshavbansal.in
  </a>
);

interface Section {
  title: string;
  body: ReactNode;
}

/**
 * These pages describe what the code really does. When Qarvia starts to store
 * something new or uses another service, change them in the same commit.
 */
const PRIVACY: Section[] = [
  {
    title: 'Who we are',
    body: (
      <p>
        Qarvia is made and run by Keshav Bansal in Jaipur, India. It gives restaurants a QR menu that takes orders and
        waiter calls. For anything about your data, write to {EMAIL}.
      </p>
    ),
  },
  {
    title: 'What we keep about restaurant owners',
    body: (
      <ul>
        <li>Your name, email address and restaurant name.</li>
        <li>Your password in a scrambled form that we cannot read, if you sign up with an email.</li>
        <li>Your menu, tables, settings and the UPI ID your guests pay to.</li>
        <li>Your own Razorpay keys, if you connect card payments. We never show the secret key again.</li>
        <li>The names and roles of the staff you add, and when they last opened their board.</li>
        <li>When you last signed in, and the messages we send you in the dashboard.</li>
        <li>The name, email, phone number and message you send when you ask for an upgrade.</li>
      </ul>
    ),
  },
  {
    title: 'What we keep about guests',
    body: (
      <>
        <p>Guests need no account, and we do not ask for their name, phone number or email. For each table we keep:</p>
        <ul>
          <li>The dishes ordered, any notes, the time and the order status.</li>
          <li>Waiter calls and their notes.</li>
          <li>
            The bill, tip, way of paying and, for UPI, the UTR number the guest types in. For card payments we keep
            Razorpay’s payment number. We never see or keep card numbers.
          </li>
        </ul>
        <p>
          The restaurant sees all of this. Please do not write anything private in a note beyond what the kitchen needs,
          such as an allergy.
        </p>
      </>
    ),
  },
  {
    title: 'Signing in with Google',
    body: (
      <>
        <p>
          If you choose Google, we receive your name, email address and basic profile. We use your name and email only to
          create your account and sign you in. We do not keep your profile picture, and we cannot see your Gmail,
          contacts or files.
        </p>
        <p>
          We do not sell Google data, use it for advertising, or share it with anyone except the hosting and database
          services that run Qarvia. You can remove Qarvia’s access at any time in your Google Account.
        </p>
      </>
    ),
  },
  {
    title: 'How we use it',
    body: (
      <p>
        We use this data to run the menu, orders, bills and accounts, to answer you, to email sign-in codes, and to stop
        abuse. We show no ads and use no advertising or analytics trackers.
      </p>
    ),
  },
  {
    title: 'Cookies and storage in your browser',
    body: (
      <p>
        Signing in with Google uses short-lived cookies that are needed for it to work. Your browser also remembers that
        you are signed in, your sound setting, and a guest’s unsent order. A demo stays only in your browser until you
        leave it.
      </p>
    ),
  },
  {
    title: 'Services we rely on',
    body: (
      <>
        <p>These companies handle data for us, and their servers may be outside India:</p>
        <ul>
          <li>Vercel hosts the website.</li>
          <li>Supabase holds the database.</li>
          <li>Google handles Google sign-in and supplies the fonts of some menu designs.</li>
          <li>An email service delivers sign-in codes.</li>
          <li>Razorpay handles card payments, only at restaurants that connect it.</li>
        </ul>
        <p>UPI payments go from the guest’s own app straight to the restaurant. They do not pass through Qarvia.</p>
      </>
    ),
  },
  {
    title: 'Keeping it safe',
    body: (
      <p>
        Data travels over an encrypted connection. Each restaurant can open only its own data. To slow down attacks we
        count repeated attempts using a scrambled form of the internet address, not the address itself. As the operator,
        we can see restaurant accounts and orders to give support and stop misuse, and changes we make to an account are
        logged. No system is perfectly safe, so we will tell affected owners if a serious leak happens.
      </p>
    ),
  },
  {
    title: 'How long we keep it, and your choices',
    body: (
      <>
        <p>
          We keep a restaurant’s data while its account exists. You can correct most of it yourself in the dashboard. To
          get a copy, or to have your account and its data deleted, write to {EMAIL} from the email you signed up with. We
          do it within 30 days, unless the law requires us to keep something.
        </p>
        <p>Guests can ask the restaurant, or write to us with the restaurant’s name, table and time of the order.</p>
      </>
    ),
  },
  {
    title: 'Children',
    body: <p>Restaurant accounts are for people aged 18 or over.</p>,
  },
  {
    title: 'Changes',
    body: <p>When this policy changes, we update this page and its date. We tell owners about important changes.</p>,
  },
];

const TERMS: Section[] = [
  {
    title: 'Agreeing to these terms',
    body: (
      <p>
        Qarvia is made and run by Keshav Bansal in Jaipur, India. By creating a restaurant account or using a Qarvia
        menu, you agree to these terms. If you sign up for a business, you confirm that you may do so for it.
      </p>
    ),
  },
  {
    title: 'What Qarvia does',
    body: (
      <p>
        Qarvia shows a restaurant’s menu, passes orders and waiter calls to its staff, and helps it keep track of bills.
        The restaurant prepares and serves the food. Qarvia is not a restaurant, a bank or a delivery service.
      </p>
    ),
  },
  {
    title: 'Your restaurant account',
    body: (
      <ul>
        <li>You must be 18 or over and give correct details.</li>
        <li>Keep your password and staff links private. You are responsible for what is done with them.</li>
        <li>Tell us quickly if you think someone else has got in.</li>
      </ul>
    ),
  },
  {
    title: 'What restaurants are responsible for',
    body: (
      <ul>
        <li>Correct dishes, prices, taxes, and veg and allergy information.</li>
        <li>The food, service, refunds and complaints.</li>
        <li>The licences, invoices and tax filings the law requires. A Qarvia receipt is not a tax invoice.</li>
        <li>The right to use every name, text and design you add.</li>
      </ul>
    ),
  },
  {
    title: 'Payments from guests',
    body: (
      <p>
        Guests pay the restaurant directly. Qarvia never holds that money and takes no share of it. For UPI and cash, the
        restaurant must check that the money has arrived before confirming it. Ask the restaurant about refunds or a
        payment that went wrong.
      </p>
    ),
  },
  {
    title: 'Free and paid plans',
    body: (
      <p>
        The free plan has limits on tables, dishes and staff, which are shown on the website and in your settings. Online
        payment for paid plans is not open yet. If you ask for an upgrade, we agree the price with you first, and you are
        never charged without your consent.
      </p>
    ),
  },
  {
    title: 'What is not allowed',
    body: (
      <ul>
        <li>Fake restaurants, fake orders, or using a UPI ID that is not yours to use.</li>
        <li>Anything illegal, harmful or misleading.</li>
        <li>Trying to open another restaurant’s data, or to overload or break the service.</li>
      </ul>
    ),
  },
  {
    title: 'Pausing or closing an account',
    body: (
      <p>
        You can stop at any time and ask us to delete your account at {EMAIL}. We may pause or close an account that
        breaks these terms or puts others at risk. When we reasonably can, we tell you first and explain why.
      </p>
    ),
  },
  {
    title: 'Your content and ours',
    body: (
      <p>
        Your menu and other content stay yours. You let us store and show it so that Qarvia can work. The Qarvia software,
        name and menu designs stay ours.
      </p>
    ),
  },
  {
    title: 'No guarantee, and limits',
    body: (
      <p>
        We work to keep Qarvia running, but it is provided as it is, and it can stop or make mistakes. Keep another way to
        take orders. As far as the law allows, we are not responsible for lost sales, lost data or other indirect losses,
        and our total responsibility is limited to what you paid us in the last 12 months. Nothing here removes rights
        that the law does not let us limit.
      </p>
    ),
  },
  {
    title: 'Changes and law',
    body: (
      <p>
        We may update these terms and will change the date on this page. We tell owners about important changes. Indian law
        applies, and the courts in Jaipur, Rajasthan handle disputes.
      </p>
    ),
  },
  {
    title: 'Contact',
    body: <p>Questions? Write to {EMAIL}.</p>,
  },
];

const DOCS = {
  privacy: {
    title: 'Privacy Policy',
    intro: 'What Qarvia knows about you, why, and how to have it removed.',
    sections: PRIVACY,
    other: { doc: 'terms', label: 'Read the Terms of Service' },
  },
  terms: {
    title: 'Terms of Service',
    intro: 'What you can expect from Qarvia, and what we expect from you.',
    sections: TERMS,
    other: { doc: 'privacy', label: 'Read the Privacy Policy' },
  },
} as const;

export function LegalPage({ doc, onOpen }: { doc: LegalDoc; onOpen: (doc: LegalDoc) => void }) {
  const { title, intro, sections, other } = DOCS[doc];
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-20">
      <h1 className="text-4xl font-extrabold tracking-tight sm:text-6xl">{title}</h1>
      <p className="mt-4 text-lg text-slate">{intro}</p>
      <p className="mt-2 text-sm text-slate">
        Last updated <time dateTime="2026-12-23">23 December 2026</time>
      </p>
      <div className="mt-10 divide-y divide-line border-y border-line">
        {sections.map((section) => (
          <section
            key={section.title}
            className="space-y-3 py-7 leading-relaxed [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5"
          >
            <h2 className="text-xl font-bold sm:text-2xl">{section.title}</h2>
            {section.body}
          </section>
        ))}
      </div>
      <a
        href={`/${other.doc}`}
        className="m-ghost mt-8"
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey) return;
          event.preventDefault();
          onOpen(other.doc);
        }}
      >
        {other.label}
      </a>
    </main>
  );
}
