-- Qarvia Multi-Tenant PostgreSQL Schema (Supabase Free Tier Ready)
-- Paste & run this entire script inside Supabase Dashboard -> SQL Editor

create table if not exists restaurants (
  id text primary key,
  slug text unique not null,
  owner_name text not null,
  owner_email text unique not null,
  owner_password_hash text not null,
  email_verified boolean not null default false,
  plan text not null default 'starter',
  status text not null default 'active',
  business_type text not null default 'restaurant',
  name text not null,
  cuisine_type text not null,
  tagline text not null default '',
  description text not null default '',
  accent_color text not null default '#DC2626',
  currency text not null default '₹',
  tax_rate numeric not null default 0.05,
  custom_domain jsonb not null default '{"domain":"","status":"none","verificationToken":"","sslActive":false}'::jsonb,
  payment_config jsonb not null default '{"upiEnabled":false,"upiId":"","merchantName":"","paytmMid":"","razorpayEnabled":false,"razorpayKeyId":"","razorpayKeySecret":"","cashEnabled":true}'::jsonb,
  tables jsonb not null default '[]'::jsonb,
  menu jsonb not null default '[]'::jsonb,
  categories jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists table_orders (
  id text primary key,
  restaurant_id text not null references restaurants(id) on delete cascade,
  table_id text not null,
  table_label text not null,
  items jsonb not null default '[]'::jsonb,
  subtotal numeric not null,
  tax numeric not null,
  status text not null default 'pending',
  paid boolean not null default false,
  payment_id text,
  kitchen_notes text,
  created_at timestamptz not null default now()
);

create table if not exists waiter_calls (
  id text primary key,
  restaurant_id text not null references restaurants(id) on delete cascade,
  table_id text not null,
  table_label text not null,
  reason text not null,
  note text,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists payments (
  id text primary key,
  restaurant_id text not null references restaurants(id) on delete cascade,
  table_id text not null,
  table_label text not null,
  order_ids jsonb not null default '[]'::jsonb,
  subtotal numeric not null,
  tax numeric not null,
  tip numeric not null default 0,
  total numeric not null,
  method text not null,
  utr text,
  razorpay_payment_id text,
  razorpay_order_id text,
  verification_status text not null default 'verified',
  last4 text,
  paid_at timestamptz not null default now()
);

-- Safe migration for databases created before business types were added.
alter table restaurants add column if not exists business_type text not null default 'restaurant';
alter table restaurants add column if not exists categories jsonb not null default '[]'::jsonb;

-- Clean up sample workspaces from early demo builds and local-only demo rows.
delete from payments where restaurant_id in ('bella-notte', 'kuro-ramen', 'saffron-courtyard', 'solis-cafe', 'qarvia-demo');
delete from waiter_calls where restaurant_id in ('bella-notte', 'kuro-ramen', 'saffron-courtyard', 'solis-cafe', 'qarvia-demo');
delete from table_orders where restaurant_id in ('bella-notte', 'kuro-ramen', 'saffron-courtyard', 'solis-cafe', 'qarvia-demo');
delete from restaurants where id in ('bella-notte', 'kuro-ramen', 'saffron-courtyard', 'solis-cafe', 'qarvia-demo');

create index if not exists idx_restaurants_slug on restaurants(slug);
create index if not exists idx_orders_rest_table on table_orders(restaurant_id, table_id);
create index if not exists idx_calls_rest on waiter_calls(restaurant_id);
create index if not exists idx_payments_rest on payments(restaurant_id);
