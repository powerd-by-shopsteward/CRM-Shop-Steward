-- ShopSteward CRM — Supabase PostgreSQL Schema & Row Level Security
-- Safe to run on a fresh project or re-run after updates (keeps all existing data).
-- Run this entire script in your Supabase Dashboard: SQL Editor -> New query -> Run.

create extension if not exists "pgcrypto";

-- 1. Customers table (holds both leads and paying customers)
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  phone_e164 text not null,
  phone_display text not null,
  name text not null default '',
  email text not null default '',
  category text not null default '',
  status text not null default 'new',
  advance_amount numeric(12, 2) not null default 0,
  last_call_at timestamptz,
  next_followup_at date,
  last_whatsapp_at timestamptz,
  last_email_at timestamptz,
  whatsapp_opt_out boolean not null default false,
  delivered_at timestamptz,
  subscription_price numeric(12, 2) not null default 0,
  subscription_days integer not null default 0,
  subscription_start_at date,
  subscription_renews_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_status_check check (
    status in ('new', 'interested', 'not_interested', 'hold', 'advance', 'confirmed')
  ),
  constraint customers_advance_non_negative check (advance_amount >= 0 and advance_amount <= 999999999),
  constraint customers_phone_e164_check check (phone_e164 ~ '^\+[0-9]{7,15}$'),
  constraint customers_name_length check (char_length(name) <= 120),
  constraint customers_category_length check (char_length(category) <= 80),
  constraint customers_user_phone_unique unique (user_id, phone_e164)
);

-- Non-destructive column additions for existing databases
alter table public.customers add column if not exists email text not null default '';
alter table public.customers add column if not exists last_email_at timestamptz;
alter table public.customers add column if not exists delivered_at timestamptz;
alter table public.customers add column if not exists subscription_price numeric(12, 2) not null default 0;
alter table public.customers add column if not exists subscription_days integer not null default 0;
alter table public.customers add column if not exists subscription_start_at date;
alter table public.customers add column if not exists subscription_renews_at date;

do $$
begin
  alter table public.customers
    add constraint customers_email_length check (char_length(email) <= 254);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.customers
    add constraint customers_subscription_price_check
    check (subscription_price >= 0 and subscription_price <= 999999999);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.customers
    add constraint customers_subscription_days_check
    check (subscription_days >= 0 and subscription_days <= 3650);
exception when duplicate_object then null;
end $$;

create index if not exists idx_customers_user_created on public.customers (user_id, created_at desc);
create index if not exists idx_customers_user_status on public.customers (user_id, status);
create index if not exists idx_customers_user_followup on public.customers (user_id, next_followup_at)
  where next_followup_at is not null;
create index if not exists idx_customers_user_renews on public.customers (user_id, subscription_renews_at)
  where subscription_renews_at is not null;
create index if not exists idx_customers_user_category on public.customers (user_id, category);

-- 2. Timestamped customer notes (append-only style history; editable/deletable per entry)
create table if not exists public.customer_notes (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_notes_body_not_empty check (char_length(trim(body)) > 0 and char_length(body) <= 4000)
);

create index if not exists idx_customer_notes_customer_created on public.customer_notes (customer_id, created_at desc);
create index if not exists idx_customer_notes_user on public.customer_notes (user_id);

-- 3. Saved WhatsApp message templates (ready for future Meta Cloud API mapping)
create table if not exists public.whatsapp_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  stage text not null default 'general',
  body text not null,
  meta_template_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_templates_stage_check check (
    stage in ('general', 'new', 'interested', 'not_interested', 'hold', 'advance', 'confirmed')
  ),
  constraint whatsapp_templates_title_check check (char_length(trim(title)) > 0 and char_length(title) <= 80),
  constraint whatsapp_templates_body_check check (char_length(trim(body)) > 0 and char_length(body) <= 2000)
);

create index if not exists idx_whatsapp_templates_user on public.whatsapp_templates (user_id, created_at asc);

-- 4. WhatsApp outreach log (tracks manual v1 opens and future Cloud API deliveries)
create table if not exists public.whatsapp_logs (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  channel text not null default 'manual',
  status text not null default 'opened',
  template_title text not null default '',
  message_body text not null,
  meta_message_id text,
  created_at timestamptz not null default now(),
  constraint whatsapp_logs_channel_check check (channel in ('manual', 'cloud_api')),
  constraint whatsapp_logs_status_check check (
    status in ('opened', 'copied', 'queued', 'sent', 'delivered', 'read', 'failed')
  ),
  constraint whatsapp_logs_body_check check (char_length(trim(message_body)) > 0 and char_length(message_body) <= 4000)
);

create index if not exists idx_whatsapp_logs_customer_created on public.whatsapp_logs (customer_id, created_at desc);

-- 5. Saved email templates (for paying customers)
create table if not exists public.email_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  stage text not null default 'general',
  subject text not null,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint email_templates_stage_check check (
    stage in ('general', 'delivered', 'renewal_soon', 'expired', 'renewed')
  ),
  constraint email_templates_title_check check (char_length(trim(title)) > 0 and char_length(title) <= 80),
  constraint email_templates_subject_check check (char_length(trim(subject)) > 0 and char_length(subject) <= 200),
  constraint email_templates_body_check check (char_length(trim(body)) > 0 and char_length(body) <= 4000)
);

create index if not exists idx_email_templates_user on public.email_templates (user_id, created_at asc);

-- 6. Email outreach log (tracks Mail app / Gmail opens and copied emails)
create table if not exists public.email_logs (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  channel text not null default 'gmail',
  template_title text not null default '',
  subject text not null default '',
  message_body text not null,
  created_at timestamptz not null default now(),
  constraint email_logs_channel_check check (channel in ('mail_app', 'gmail', 'copied')),
  constraint email_logs_subject_check check (char_length(subject) <= 200),
  constraint email_logs_body_check check (char_length(trim(message_body)) > 0 and char_length(message_body) <= 8000)
);

create index if not exists idx_email_logs_customer_created on public.email_logs (customer_id, created_at desc);

-- 7. Automatic updated_at timestamp trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_customers_updated_at on public.customers;
create trigger trg_customers_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();

drop trigger if exists trg_customer_notes_updated_at on public.customer_notes;
create trigger trg_customer_notes_updated_at
  before update on public.customer_notes
  for each row execute function public.set_updated_at();

drop trigger if exists trg_whatsapp_templates_updated_at on public.whatsapp_templates;
create trigger trg_whatsapp_templates_updated_at
  before update on public.whatsapp_templates
  for each row execute function public.set_updated_at();

drop trigger if exists trg_email_templates_updated_at on public.email_templates;
create trigger trg_email_templates_updated_at
  before update on public.email_templates
  for each row execute function public.set_updated_at();

-- 8. Table privileges & Row Level Security (strict per-user isolation)
grant usage on schema public to authenticated;

revoke all on table
  public.customers,
  public.customer_notes,
  public.whatsapp_templates,
  public.whatsapp_logs,
  public.email_templates,
  public.email_logs
  from anon, public;

grant select, insert, update, delete on table
  public.customers,
  public.customer_notes,
  public.whatsapp_templates,
  public.whatsapp_logs,
  public.email_templates,
  public.email_logs
  to authenticated;

grant execute on function public.set_updated_at() to authenticated;

alter table public.customers enable row level security;
alter table public.customer_notes enable row level security;
alter table public.whatsapp_templates enable row level security;
alter table public.whatsapp_logs enable row level security;
alter table public.email_templates enable row level security;
alter table public.email_logs enable row level security;

-- Customers policies
drop policy if exists "customers_select_own" on public.customers;
create policy "customers_select_own" on public.customers
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "customers_insert_own" on public.customers;
create policy "customers_insert_own" on public.customers
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "customers_update_own" on public.customers;
create policy "customers_update_own" on public.customers
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "customers_delete_own" on public.customers;
create policy "customers_delete_own" on public.customers
  for delete to authenticated using (auth.uid() = user_id);

-- Customer notes policies (also verify referenced customer belongs to caller)
drop policy if exists "customer_notes_select_own" on public.customer_notes;
create policy "customer_notes_select_own" on public.customer_notes
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "customer_notes_insert_own" on public.customer_notes;
create policy "customer_notes_insert_own" on public.customer_notes
  for insert to authenticated with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.customers c
      where c.id = customer_id and c.user_id = auth.uid()
    )
  );

drop policy if exists "customer_notes_update_own" on public.customer_notes;
create policy "customer_notes_update_own" on public.customer_notes
  for update to authenticated using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.customers c
      where c.id = customer_id and c.user_id = auth.uid()
    )
  );

drop policy if exists "customer_notes_delete_own" on public.customer_notes;
create policy "customer_notes_delete_own" on public.customer_notes
  for delete to authenticated using (auth.uid() = user_id);

-- WhatsApp templates policies
drop policy if exists "whatsapp_templates_select_own" on public.whatsapp_templates;
create policy "whatsapp_templates_select_own" on public.whatsapp_templates
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "whatsapp_templates_insert_own" on public.whatsapp_templates;
create policy "whatsapp_templates_insert_own" on public.whatsapp_templates
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "whatsapp_templates_update_own" on public.whatsapp_templates;
create policy "whatsapp_templates_update_own" on public.whatsapp_templates
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "whatsapp_templates_delete_own" on public.whatsapp_templates;
create policy "whatsapp_templates_delete_own" on public.whatsapp_templates
  for delete to authenticated using (auth.uid() = user_id);

-- WhatsApp logs policies (also verify referenced customer belongs to caller)
drop policy if exists "whatsapp_logs_select_own" on public.whatsapp_logs;
create policy "whatsapp_logs_select_own" on public.whatsapp_logs
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "whatsapp_logs_insert_own" on public.whatsapp_logs;
create policy "whatsapp_logs_insert_own" on public.whatsapp_logs
  for insert to authenticated with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.customers c
      where c.id = customer_id and c.user_id = auth.uid()
    )
  );

drop policy if exists "whatsapp_logs_delete_own" on public.whatsapp_logs;
create policy "whatsapp_logs_delete_own" on public.whatsapp_logs
  for delete to authenticated using (auth.uid() = user_id);

-- Email templates policies
drop policy if exists "email_templates_select_own" on public.email_templates;
create policy "email_templates_select_own" on public.email_templates
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "email_templates_insert_own" on public.email_templates;
create policy "email_templates_insert_own" on public.email_templates
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "email_templates_update_own" on public.email_templates;
create policy "email_templates_update_own" on public.email_templates
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "email_templates_delete_own" on public.email_templates;
create policy "email_templates_delete_own" on public.email_templates
  for delete to authenticated using (auth.uid() = user_id);

-- Email logs policies (also verify referenced customer belongs to caller)
drop policy if exists "email_logs_select_own" on public.email_logs;
create policy "email_logs_select_own" on public.email_logs
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "email_logs_insert_own" on public.email_logs;
create policy "email_logs_insert_own" on public.email_logs
  for insert to authenticated with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.customers c
      where c.id = customer_id and c.user_id = auth.uid()
    )
  );

drop policy if exists "email_logs_delete_own" on public.email_logs;
create policy "email_logs_delete_own" on public.email_logs
  for delete to authenticated using (auth.uid() = user_id);

-- Refresh Supabase API schema cache
notify pgrst, 'reload schema';
