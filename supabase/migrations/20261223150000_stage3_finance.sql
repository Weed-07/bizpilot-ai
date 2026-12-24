-- BizPilot AI — Stage 3 finance, expenses, receipts, and reporting
-- Invoices, sequential numbering, discounts, expense categories/receipts, RLS.

-- New invoice lifecycle values. "pending" replaces "sent" and "cancelled" replaces
-- "void"; legacy rows are normalised in the next migration after this enum commit.
alter type public.invoice_status add value if not exists 'pending';
alter type public.invoice_status add value if not exists 'cancelled';

-- ---------------------------------------------------------------------------
-- Invoices: optional customer, discounts, cancellation reason
-- ---------------------------------------------------------------------------
alter table public.invoices
  alter column customer_id drop not null;

alter table public.invoices
  add column if not exists discount_total numeric(14, 2) not null default 0;

alter table public.invoices
  add column if not exists cancelled_reason text;

alter table public.invoices
  drop constraint if exists invoices_discount_total_non_negative;
alter table public.invoices
  add constraint invoices_discount_total_non_negative check (discount_total >= 0);

alter table public.invoices
  drop constraint if exists invoices_cancelled_reason_length;
alter table public.invoices
  add constraint invoices_cancelled_reason_length check (
    cancelled_reason is null or char_length(btrim(cancelled_reason)) <= 500
  );

alter table public.invoice_items
  add column if not exists discount numeric(14, 2) not null default 0;

alter table public.invoice_items
  drop constraint if exists invoice_items_discount_non_negative;
alter table public.invoice_items
  add constraint invoice_items_discount_non_negative check (discount >= 0);

-- Sequential invoice numbering, locked per business inside a transaction.
create table if not exists public.invoice_counters (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  last_number bigint not null default 0,
  updated_at timestamptz not null default now(),
  constraint invoice_counters_last_number_non_negative check (last_number >= 0)
);

alter table public.invoice_counters enable row level security;
grant select, insert, update on public.invoice_counters to bizpilot_app;

drop policy if exists invoice_counters_select on public.invoice_counters;
create policy invoice_counters_select on public.invoice_counters
  for select to bizpilot_app
  using (public.has_business_permission(business_id, 'invoices.view'));
drop policy if exists invoice_counters_insert on public.invoice_counters;
create policy invoice_counters_insert on public.invoice_counters
  for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'invoices.manage'));
drop policy if exists invoice_counters_update on public.invoice_counters;
create policy invoice_counters_update on public.invoice_counters
  for update to bizpilot_app
  using (public.has_business_permission(business_id, 'invoices.manage'))
  with check (public.has_business_permission(business_id, 'invoices.manage'));

-- ---------------------------------------------------------------------------
-- Expense categories (defaults seeded per business + custom categories)
-- ---------------------------------------------------------------------------
create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expense_categories_name_length check (char_length(btrim(name)) between 1 and 80),
  constraint expense_categories_business_id_unique unique (business_id, id)
);

create unique index if not exists expense_categories_business_name_uidx
  on public.expense_categories (business_id, lower(name));
create index if not exists expense_categories_business_idx
  on public.expense_categories (business_id, name);

alter table public.expense_categories enable row level security;
grant select, insert, update, delete on public.expense_categories to bizpilot_app;

drop policy if exists expense_categories_select on public.expense_categories;
create policy expense_categories_select on public.expense_categories
  for select to bizpilot_app
  using (public.has_business_permission(business_id, 'expenses.view'));
drop policy if exists expense_categories_insert on public.expense_categories;
create policy expense_categories_insert on public.expense_categories
  for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'expenses.manage'));
drop policy if exists expense_categories_update on public.expense_categories;
create policy expense_categories_update on public.expense_categories
  for update to bizpilot_app
  using (public.has_business_permission(business_id, 'expenses.manage'))
  with check (public.has_business_permission(business_id, 'expenses.manage'));
drop policy if exists expense_categories_delete on public.expense_categories;
create policy expense_categories_delete on public.expense_categories
  for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'expenses.manage'));

drop trigger if exists trg_expense_categories_set_updated_at on public.expense_categories;
create trigger trg_expense_categories_set_updated_at
  before update on public.expense_categories
  for each row execute function public.set_updated_at();

-- Seed default categories for every existing business.
insert into public.expense_categories (business_id, name, is_default)
select b.id, defaults.name, true
from public.businesses b
cross join (
  values
    ('Rent'), ('Salaries'), ('Transportation'), ('Electricity'),
    ('Internet'), ('Stock purchases'), ('Marketing'), ('Maintenance'), ('Other')
) as defaults(name)
on conflict (business_id, (lower(name))) do nothing;

-- New businesses receive the same defaults automatically.
create or replace function public.seed_default_expense_categories()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.expense_categories (business_id, name, is_default)
  select new.id, defaults.name, true
  from (
    values
      ('Rent'), ('Salaries'), ('Transportation'), ('Electricity'),
      ('Internet'), ('Stock purchases'), ('Marketing'), ('Maintenance'), ('Other')
  ) as defaults(name)
  on conflict (business_id, (lower(name))) do nothing;
  return new;
end;
$$;

revoke all on function public.seed_default_expense_categories() from public;
drop trigger if exists trg_businesses_seed_expense_categories on public.businesses;
create trigger trg_businesses_seed_expense_categories
  after insert on public.businesses
  for each row execute function public.seed_default_expense_categories();

-- ---------------------------------------------------------------------------
-- Expenses: receipt upload, archive support
-- ---------------------------------------------------------------------------
alter table public.expenses
  add column if not exists receipt_url text;
alter table public.expenses
  add column if not exists archived_at timestamptz;

alter table public.expenses
  drop constraint if exists expenses_receipt_url_length;
alter table public.expenses
  add constraint expenses_receipt_url_length check (
    receipt_url is null or char_length(receipt_url) <= 2048
  );

create index if not exists expenses_business_archived_idx
  on public.expenses (business_id, archived_at, paid_at desc);

-- Reporting indexes --------------------------------------------------------
create index if not exists invoice_counters_business_idx on public.invoice_counters (business_id);
create index if not exists payments_business_paid_method_idx
  on public.payments (business_id, paid_at, method);
