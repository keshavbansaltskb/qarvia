-- Qarvia Multi-Tenant PostgreSQL Schema (Supabase Free Tier Ready)
-- New database: paste this whole file into Supabase Dashboard -> SQL Editor and run it.
-- Database made before 2026-12-22: running this file is also safe. It adds what
-- is missing and never changes or deletes a row.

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
  accent_color text not null default '#E8850C',
  currency text not null default '₹',
  tax_rate numeric not null default 0.05,
  custom_domain jsonb not null default '{"domain":"","status":"none","verificationToken":"","sslActive":false}'::jsonb,
  payment_config jsonb not null default '{"upiEnabled":false,"upiId":"","merchantName":"","razorpayEnabled":false,"razorpayKeyId":"","razorpayKeySecret":"","cashEnabled":true}'::jsonb,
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

create index if not exists idx_restaurants_slug on restaurants(slug);
create index if not exists idx_orders_rest_table on table_orders(restaurant_id, table_id);
create index if not exists idx_calls_rest on waiter_calls(restaurant_id);
create index if not exists idx_payments_rest on payments(restaurant_id);

-- Same as supabase/migrations/20261222_plans_staff_admin.sql

alter table public.restaurants add column if not exists settings jsonb not null default '{}'::jsonb;
alter table public.restaurants add column if not exists auth_provider text not null default 'password';
alter table public.restaurants add column if not exists last_login_at timestamptz;

create table if not exists public.staff_members (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  name text not null,
  role text not null check (role in ('kitchen', 'waiter')),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
create index if not exists idx_staff_rest on public.staff_members(restaurant_id);

create table if not exists public.upgrade_requests (
  id text primary key,
  restaurant_id text references public.restaurants(id) on delete set null,
  name text not null,
  email text not null,
  phone text not null default '',
  restaurant_name text not null default '',
  plan text not null check (plan in ('pro', 'enterprise')),
  message text not null default '',
  status text not null default 'new' check (status in ('new', 'contacted', 'closed')),
  created_at timestamptz not null default now()
);
create index if not exists idx_upgrade_created on public.upgrade_requests(created_at desc);

create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  admin_email text not null,
  action text not null,
  target_id text not null default '',
  details jsonb not null default '{}'::jsonb,
  outcome text not null default 'started' check (outcome in ('started', 'done', 'failed')),
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_created on public.admin_audit_log(created_at desc);

create table if not exists public.rate_limits (
  key text primary key,
  count integer not null,
  reset_at timestamptz not null
);

create or replace function public.qarvia_rate_limit(p_key text, p_limit integer, p_window integer)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.rate_limits as r (key, count, reset_at)
  values (p_key, 1, now() + make_interval(secs => p_window))
  on conflict (key) do update
    set count = case when r.reset_at < now() then 1 else r.count + 1 end,
        reset_at = case when r.reset_at < now()
                        then now() + make_interval(secs => p_window)
                        else r.reset_at end
  returning r.count into v_count;

  if random() < 0.01 then
    delete from public.rate_limits where reset_at < now() - interval '1 day';
  end if;
  return v_count <= p_limit;
end;
$$;

-- One row per restaurant for the super admin.
create or replace function public.qarvia_usage()
returns table (
  restaurant_id text, tables_count bigint, menu_count bigint, staff_count bigint,
  orders_total bigint, orders_30d bigint, sales_30d numeric, last_order_at timestamptz
)
language sql stable
set search_path = ''
as $$
  select r.id,
         jsonb_array_length(case when jsonb_typeof(r.tables) = 'array' then r.tables else '[]'::jsonb end)::bigint,
         jsonb_array_length(case when jsonb_typeof(r.menu) = 'array' then r.menu else '[]'::jsonb end)::bigint,
         (select count(*) from public.staff_members s where s.restaurant_id = r.id),
         coalesce(o.total, 0), coalesce(o.recent, 0), coalesce(o.sales, 0), o.last_at
  from public.restaurants r
  left join (
    select t.restaurant_id,
           count(*) as total,
           count(*) filter (where t.created_at > now() - interval '30 days') as recent,
           sum(t.subtotal + t.tax) filter (where t.paid and t.created_at > now() - interval '30 days') as sales,
           max(t.created_at) as last_at
    from public.table_orders t group by t.restaurant_id
  ) o on o.restaurant_id = r.id;
$$;

create index if not exists idx_orders_rest_created on public.table_orders(restaurant_id, created_at desc);

create index if not exists idx_payments_rest_table on public.payments(restaurant_id, table_id);
-- One card payment can settle one bill only.
create unique index if not exists uq_payments_razorpay
  on public.payments(razorpay_payment_id) where razorpay_payment_id is not null;

-- Qarvia talks to the database only from its own server with the service role
-- key, which bypasses row level security. Turning RLS on with no policies means
-- the public "anon" key can read and change nothing.
alter table public.restaurants enable row level security;
alter table public.table_orders enable row level security;
alter table public.waiter_calls enable row level security;
alter table public.payments enable row level security;
alter table public.staff_members enable row level security;
alter table public.upgrade_requests enable row level security;
alter table public.admin_audit_log enable row level security;
alter table public.rate_limits enable row level security;

revoke all on public.restaurants, public.table_orders, public.waiter_calls, public.payments,
  public.staff_members, public.upgrade_requests, public.admin_audit_log, public.rate_limits
  from anon, authenticated;
revoke all on function public.qarvia_rate_limit(text, integer, integer) from public, anon, authenticated;
revoke all on function public.qarvia_usage() from public, anon, authenticated;

grant all on public.restaurants, public.table_orders, public.waiter_calls, public.payments,
  public.staff_members, public.upgrade_requests, public.admin_audit_log, public.rate_limits
  to service_role;
grant execute on function public.qarvia_rate_limit(text, integer, integer) to service_role;
grant execute on function public.qarvia_usage() to service_role;


-- Makes the new tables visible to the API straight away.
notify pgrst, 'reload schema';
