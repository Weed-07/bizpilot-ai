-- BizPilot AI — Stage 5
-- Subscription & billing, team management & RBAC roles, notifications,
-- and platform administration. Tenant isolation and RLS remain enforced.

-- ---------------------------------------------------------------------------
-- 1. Platform administrator flag (protected: app role cannot update it)
-- ---------------------------------------------------------------------------
alter table public.users
  add column if not exists is_platform_admin boolean not null default false;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    where u.id = public.current_user_id()
      and u.is_platform_admin
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. Subscription plans: Starter / Business / Premium (configurable catalog)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from public.subscription_plans where code = 'free')
     and not exists (select 1 from public.subscription_plans where code = 'starter') then
    update public.subscription_plans set code = 'starter' where code = 'free';
  end if;
  if exists (select 1 from public.subscription_plans where code = 'growth')
     and not exists (select 1 from public.subscription_plans where code = 'business') then
    update public.subscription_plans set code = 'business' where code = 'growth';
  end if;
  if exists (select 1 from public.subscription_plans where code = 'pro')
     and not exists (select 1 from public.subscription_plans where code = 'premium') then
    update public.subscription_plans set code = 'premium' where code = 'pro';
  end if;
end;
$$;

insert into public.subscription_plans (
  code, name, description, price_monthly, price_yearly, currency, trial_days,
  limits, features, is_active, sort_order
)
values
  (
    'starter', 'Starter',
    'For solo operators and small shops: basic sales, basic inventory, customers, basic reporting, and limited AI usage.',
    0, 0, 'USD', 0,
    '{"max_users": 2, "max_products": 50, "max_ai_messages_per_month": 20}'::jsonb,
    '{
      "basic_sales": true,
      "basic_inventory": true,
      "customers": true,
      "basic_reporting": true,
      "limited_ai": true,
      "advanced_analytics": false,
      "ai_assistant": false,
      "invoices": false,
      "expenses": false,
      "advanced_inventory_reports": false,
      "advanced_ai": false,
      "multiple_staff_accounts": false,
      "advanced_reporting": false,
      "priority_support": false,
      "automation": false
    }'::jsonb,
    true, 10
  ),
  (
    'business', 'Business',
    'For growing teams: everything in Starter plus advanced analytics, AI business assistant, invoices, expenses, and advanced inventory reports.',
    29, 290, 'USD', 14,
    '{"max_users": 2, "max_products": 2000, "max_ai_messages_per_month": 500}'::jsonb,
    '{
      "basic_sales": true,
      "basic_inventory": true,
      "customers": true,
      "basic_reporting": true,
      "limited_ai": true,
      "advanced_analytics": true,
      "ai_assistant": true,
      "invoices": true,
      "expenses": true,
      "advanced_inventory_reports": true,
      "advanced_ai": false,
      "multiple_staff_accounts": false,
      "advanced_reporting": false,
      "priority_support": false,
      "automation": false
    }'::jsonb,
    true, 20
  ),
  (
    'premium', 'Premium',
    'For established businesses: everything in Business plus advanced AI features, multiple staff accounts, advanced reporting, priority support, and additional automation.',
    79, 790, 'USD', 14,
    '{"max_users": 25, "max_products": 25000, "max_ai_messages_per_month": 2500}'::jsonb,
    '{
      "basic_sales": true,
      "basic_inventory": true,
      "customers": true,
      "basic_reporting": true,
      "limited_ai": true,
      "advanced_analytics": true,
      "ai_assistant": true,
      "invoices": true,
      "expenses": true,
      "advanced_inventory_reports": true,
      "advanced_ai": true,
      "multiple_staff_accounts": true,
      "advanced_reporting": true,
      "priority_support": true,
      "automation": true
    }'::jsonb,
    true, 30
  )
on conflict (code) do update
set name = excluded.name,
    description = excluded.description,
    price_monthly = excluded.price_monthly,
    price_yearly = excluded.price_yearly,
    currency = excluded.currency,
    trial_days = excluded.trial_days,
    limits = excluded.limits,
    features = excluded.features,
    is_active = excluded.is_active,
    sort_order = excluded.sort_order,
    updated_at = now();

-- Plan helpers used by RLS and quota enforcement. SECURITY DEFINER because
-- subscriptions are tenant-scoped and RLS would otherwise hide them from checks
-- made on behalf of other tables' policies.
create or replace function public.get_current_subscription_plan(target_business_id uuid)
returns table (plan_id uuid, plan_code text, plan_name text, status public.subscription_status, limits jsonb, features jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select sp.id, sp.code, sp.name, s.status, sp.limits, sp.features
  from public.subscriptions s
  join public.subscription_plans sp on sp.id = s.plan_id
  where s.business_id = target_business_id
    and s.status in ('trialing', 'active', 'past_due')
  order by s.created_at desc
  limit 1;
$$;

create or replace function public.has_plan_feature(target_business_id uuid, feature_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select case
        when jsonb_typeof(p.features -> feature_key) = 'boolean'
          then (p.features ->> feature_key)::boolean
        else false
      end
      from public.get_current_subscription_plan(target_business_id) p
    ),
    false
  );
$$;

create or replace function public.get_plan_limit(target_business_id uuid, limit_key text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select case
        when (p.limits ->> limit_key) ~ '^[0-9]+$'
          then (p.limits ->> limit_key)::integer
        else 0
      end
      from public.get_current_subscription_plan(target_business_id) p
    ),
    0
  );
$$;

-- ---------------------------------------------------------------------------
-- 3. Subscription renewal / cancellation preferences and billing history
-- ---------------------------------------------------------------------------
alter table public.subscriptions
  add column if not exists auto_renew boolean not null default true;
alter table public.subscriptions
  add column if not exists canceled_at timestamptz;
alter table public.subscriptions
  add column if not exists cancellation_reason text;

alter table public.subscriptions
  drop constraint if exists subscriptions_cancellation_reason_length;
alter table public.subscriptions
  add constraint subscriptions_cancellation_reason_length
  check (cancellation_reason is null or char_length(btrim(cancellation_reason)) <= 500);

create unique index if not exists subscriptions_business_id_id_uidx
  on public.subscriptions (business_id, id);

create table if not exists public.billing_records (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  subscription_id uuid not null,
  plan_id uuid not null references public.subscription_plans (id) on delete restrict,
  amount numeric(12, 2) not null default 0,
  currency char(3) not null,
  billing_cycle public.billing_cycle not null default 'monthly',
  status text not null default 'local_dev_recorded',
  provider text not null default 'local_dev',
  provider_ref text,
  period_start timestamptz not null default now(),
  period_end timestamptz,
  description text not null default '',
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint billing_records_status_check check (
    status in ('local_dev_recorded', 'pending_payment', 'paid_external', 'failed', 'refunded', 'canceled')
  ),
  constraint billing_records_amount_non_negative check (amount >= 0),
  constraint billing_records_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint billing_records_description_length check (char_length(description) <= 500),
  constraint billing_records_business_id_unique unique (business_id, id),
  constraint billing_records_subscription_same_business_fk
    foreign key (business_id, subscription_id)
    references public.subscriptions (business_id, id)
    on delete cascade
);

create index if not exists billing_records_business_created_idx
  on public.billing_records (business_id, created_at desc);
create index if not exists billing_records_subscription_idx
  on public.billing_records (subscription_id);

-- ---------------------------------------------------------------------------
-- 4. RBAC roles: add Sales Staff and Inventory Staff to every business
-- ---------------------------------------------------------------------------
insert into public.roles (business_id, key, name, description, is_system)
select b.id, seed.key, seed.name, seed.description, true
from public.businesses b
cross join (
  values
    ('sales_staff', 'Sales Staff', 'Records sales and views customer, product, and sales information.'),
    ('inventory_staff', 'Inventory Staff', 'Manages products, stock movements, and suppliers.')
) as seed(key, name, description)
on conflict (business_id, key) do nothing;

insert into public.role_permissions (role_id, permission_id, business_id)
select r.id, p.id, r.business_id
from public.roles r
join public.permissions p on p.key in (
  'business.view', 'categories.view', 'products.view', 'inventory.view',
  'customers.view', 'customers.manage', 'sales.view', 'sales.manage',
  'invoices.view', 'payments.view', 'notifications.view', 'ai.use'
)
where r.key = 'sales_staff'
on conflict (role_id, permission_id) do nothing;

insert into public.role_permissions (role_id, permission_id, business_id)
select r.id, p.id, r.business_id
from public.roles r
join public.permissions p on p.key in (
  'business.view', 'categories.view', 'categories.manage',
  'suppliers.view', 'suppliers.manage', 'products.view', 'products.manage',
  'inventory.view', 'inventory.manage', 'notifications.view'
)
where r.key = 'inventory_staff'
on conflict (role_id, permission_id) do nothing;

-- ---------------------------------------------------------------------------
-- 5. Team invitations (for emails without an existing account yet)
-- ---------------------------------------------------------------------------
create table if not exists public.team_invitations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  email text not null,
  role_id uuid not null,
  status text not null default 'pending',
  token_hash text not null unique,
  invited_by uuid references public.users (id) on delete set null,
  expires_at timestamptz not null default (now() + interval '14 days'),
  accepted_by uuid references public.users (id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint team_invitations_email_format check (
    email = lower(btrim(email)) and position('@' in email) > 1 and char_length(email) <= 320
  ),
  constraint team_invitations_status_check check (status in ('pending', 'accepted', 'revoked', 'expired')),
  constraint team_invitations_role_same_business_fk
    foreign key (business_id, role_id) references public.roles (business_id, id) on delete restrict
);

create unique index if not exists team_invitations_pending_email_uidx
  on public.team_invitations (business_id, email)
  where status = 'pending';
create index if not exists team_invitations_email_status_idx
  on public.team_invitations (email, status);
create index if not exists team_invitations_business_idx
  on public.team_invitations (business_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 6. Notification preferences (in-app + integration-ready channel stubs)
-- ---------------------------------------------------------------------------
create table if not exists public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  channel text not null,
  event_type text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notification_preferences_channel_check check (channel in ('in_app', 'email', 'sms', 'whatsapp')),
  constraint notification_preferences_event_check check (
    event_type in ('low_inventory', 'new_sale', 'invoice_overdue', 'account_update', 'subscription_change', 'support_request')
  ),
  constraint notification_preferences_unique unique (business_id, user_id, channel, event_type)
);

create index if not exists notification_preferences_business_user_idx
  on public.notification_preferences (business_id, user_id);

-- ---------------------------------------------------------------------------
-- 7. Platform support requests, errors, and operator audit log
-- ---------------------------------------------------------------------------
create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  subject text not null,
  body text not null,
  priority text not null default 'normal',
  status text not null default 'open',
  resolution_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint support_requests_subject_length check (char_length(btrim(subject)) between 3 and 160),
  constraint support_requests_body_length check (char_length(btrim(body)) between 10 and 4000),
  constraint support_requests_priority_check check (priority in ('low', 'normal', 'high', 'urgent')),
  constraint support_requests_status_check check (status in ('open', 'in_progress', 'resolved', 'closed'))
);

create index if not exists support_requests_status_created_idx
  on public.support_requests (status, created_at desc);
create index if not exists support_requests_business_idx
  on public.support_requests (business_id);

create table if not exists public.platform_errors (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses (id) on delete set null,
  user_id uuid references public.users (id) on delete set null,
  source text not null,
  error_code text,
  message text not null,
  details jsonb not null default '{}'::jsonb,
  severity text not null default 'error',
  resolved_at timestamptz,
  resolved_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint platform_errors_source_length check (char_length(btrim(source)) between 1 and 120),
  constraint platform_errors_message_length check (char_length(btrim(message)) between 1 and 2000),
  constraint platform_errors_severity_check check (severity in ('warning', 'error', 'critical'))
);

create index if not exists platform_errors_created_idx on public.platform_errors (created_at desc);
create index if not exists platform_errors_unresolved_idx on public.platform_errors (created_at desc) where resolved_at is null;

create table if not exists public.platform_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.users (id) on delete set null,
  action text not null,
  entity_type text not null default '',
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint platform_audit_logs_action_length check (char_length(btrim(action)) between 1 and 120)
);

create index if not exists platform_audit_logs_created_idx on public.platform_audit_logs (created_at desc);

-- ---------------------------------------------------------------------------
-- 8. Notification generation helpers and triggers
-- ---------------------------------------------------------------------------
create or replace function public.notification_enabled(
  p_business_id uuid,
  p_user_id uuid,
  p_event_type text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select np.enabled
      from public.notification_preferences np
      where np.business_id = p_business_id
        and np.user_id = p_user_id
        and np.channel = 'in_app'
        and np.event_type = p_event_type
    ),
    true
  );
$$;

-- Low inventory alert: fires when stock drops to/below reorder level.
create or replace function public.notify_low_inventory()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_triggered boolean := false;
  v_message text;
begin
  if tg_op = 'INSERT' then
    v_triggered := new.track_inventory and new.is_active and new.reorder_level > 0 and new.quantity <= new.reorder_level;
  elsif tg_op = 'UPDATE' then
    v_triggered := new.track_inventory and new.is_active and new.reorder_level > 0
      and new.quantity <= new.reorder_level
      and (old.quantity > old.reorder_level or old.reorder_level <> new.reorder_level or not old.is_active);
  end if;

  if not v_triggered then
    return new;
  end if;

  v_message := format(
    '%s is low on stock: %s remaining (reorder level %s).',
    new.name, new.quantity, new.reorder_level
  );

  with eligible as (
    select bm.user_id
    from public.business_members bm
    where bm.business_id = new.business_id
      and bm.status = 'active'
      and (
        bm.is_owner
        or exists (
          select 1
          from public.role_permissions rp
          join public.permissions p on p.id = rp.permission_id
          where rp.role_id = bm.role_id
            and rp.business_id = bm.business_id
            and p.key in ('inventory.manage', 'products.manage')
        )
      )
  ),
  deduped as (
    delete from public.notifications n
    where n.business_id = new.business_id
      and n.type = 'low_inventory'
      and n.read_at is null
      and n.data ->> 'product_id' = new.id::text
    returning n.id
  )
  insert into public.notifications (business_id, user_id, type, title, body, data)
  select
    new.business_id,
    e.user_id,
    'low_inventory',
    'Low inventory alert',
    v_message,
    jsonb_build_object(
      'product_id', new.id,
      'product_name', new.name,
      'quantity', new.quantity,
      'reorder_level', new.reorder_level
    )
  from eligible e
  where public.notification_enabled(new.business_id, e.user_id, 'low_inventory');

  return new;
end;
$$;

-- New sale alert for workspace members who can view sales, excluding the actor.
create or replace function public.notify_new_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.current_user_id();
begin
  if new.status <> 'completed' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'completed' then
    return new;
  end if;

  insert into public.notifications (business_id, user_id, type, title, body, data)
  select
    new.business_id,
    bm.user_id,
    'new_sale',
    'New sale recorded',
    format('Sale %s was recorded for %s.', new.sale_number, new.total),
    jsonb_build_object(
      'sale_id', new.id,
      'sale_number', new.sale_number,
      'total', new.total
    )
  from public.business_members bm
  where bm.business_id = new.business_id
    and bm.status = 'active'
    and (v_actor is null or bm.user_id <> v_actor)
    and (
      bm.is_owner
      or exists (
        select 1
        from public.role_permissions rp
        join public.permissions p on p.id = rp.permission_id
        where rp.role_id = bm.role_id
          and rp.business_id = bm.business_id
          and p.key = 'sales.view'
      )
    )
    and public.notification_enabled(new.business_id, bm.user_id, 'new_sale');

  return new;
end;
$$;

-- Overdue / unpaid invoice scan. Called server-side when a member opens
-- notifications so no background worker is required. Deduplicates per invoice.
create or replace function public.sync_overdue_invoice_notifications(target_business_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted integer := 0;
begin
  if not public.is_business_member(target_business_id) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  with overdue as (
    select
      i.id,
      i.invoice_number,
      i.due_date,
      i.total,
      i.currency,
      i.total - coalesce((
        select sum(p.amount)
        from public.payments p
        where p.business_id = i.business_id
          and p.invoice_id = i.id
      ), 0) as balance
    from public.invoices i
    where i.business_id = target_business_id
      and i.status in ('pending', 'overdue')
      and i.due_date < current_date
  ),
  recipients as (
    select bm.user_id
    from public.business_members bm
    where bm.business_id = target_business_id
      and bm.status = 'active'
      and (
        bm.is_owner
        or exists (
          select 1
          from public.role_permissions rp
          join public.permissions p on p.id = rp.permission_id
          where rp.role_id = bm.role_id
            and rp.business_id = bm.business_id
            and p.key = 'invoices.view'
        )
      )
  ),
  inserted as (
    insert into public.notifications (business_id, user_id, type, title, body, data)
    select
      target_business_id,
      r.user_id,
      'invoice_overdue',
      'Overdue invoice',
      format('Invoice %s is overdue since %s with a balance of %s %s.', o.invoice_number, o.due_date, o.balance, o.currency),
      jsonb_build_object(
        'invoice_id', o.id,
        'invoice_number', o.invoice_number,
        'due_date', o.due_date,
        'balance', o.balance
      )
    from overdue o
    cross join recipients r
    where o.balance > 0
      and public.notification_enabled(target_business_id, r.user_id, 'invoice_overdue')
      and not exists (
        select 1
        from public.notifications n
        where n.business_id = target_business_id
          and n.user_id = r.user_id
          and n.type = 'invoice_overdue'
          and n.data ->> 'invoice_id' = o.id::text
      )
    returning 1
  )
  select count(*) into v_inserted from inserted;

  return v_inserted;
end;
$$;

-- Enforce monthly AI message quota at the database layer as well.
create or replace function public.enforce_ai_message_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_count integer;
begin
  if new.role <> 'user' then
    return new;
  end if;

  v_limit := public.get_plan_limit(new.business_id, 'max_ai_messages_per_month');
  if v_limit <= 0 then
    raise exception 'ai_quota_exceeded' using errcode = 'P0001';
  end if;

  select count(*) into v_count
  from public.ai_messages m
  where m.business_id = new.business_id
    and m.role = 'user'
    and m.created_at >= date_trunc('month', now())
    and m.created_at < date_trunc('month', now()) + interval '1 month';

  if v_count >= v_limit then
    raise exception 'ai_quota_exceeded' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_products_notify_low_inventory on public.products;
create trigger trg_products_notify_low_inventory
  after insert or update of quantity, reorder_level, track_inventory, is_active
  on public.products
  for each row execute function public.notify_low_inventory();

drop trigger if exists trg_sales_notify_new_sale on public.sales;
create trigger trg_sales_notify_new_sale
  after insert or update of status
  on public.sales
  for each row execute function public.notify_new_sale();

drop trigger if exists trg_ai_messages_enforce_quota on public.ai_messages;
create trigger trg_ai_messages_enforce_quota
  before insert on public.ai_messages
  for each row execute function public.enforce_ai_message_quota();

-- ---------------------------------------------------------------------------
-- 9. RLS and grants for new tables
-- ---------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.billing_records enable row level security;
alter table public.team_invitations enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.support_requests enable row level security;
alter table public.platform_errors enable row level security;
alter table public.platform_audit_logs enable row level security;

grant select, insert on public.billing_records to bizpilot_app;
grant select, insert, update, delete on public.team_invitations to bizpilot_app;
grant select, insert, update, delete on public.notification_preferences to bizpilot_app;
grant select, insert, update on public.support_requests to bizpilot_app;
grant select, insert, update on public.platform_errors to bizpilot_app;
grant select, insert on public.platform_audit_logs to bizpilot_app;
grant select, insert, update on public.subscription_plans to bizpilot_app;

-- Billing records (append-only history)
drop policy if exists billing_records_select on public.billing_records;
create policy billing_records_select on public.billing_records
  for select to bizpilot_app
  using (
    public.has_business_permission(business_id, 'billing.view')
    or public.is_platform_admin()
  );
drop policy if exists billing_records_insert on public.billing_records;
create policy billing_records_insert on public.billing_records
  for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'billing.manage'));

-- Team invitations
drop policy if exists team_invitations_select on public.team_invitations;
create policy team_invitations_select on public.team_invitations
  for select to bizpilot_app
  using (
    public.has_business_permission(business_id, 'members.view')
    or lower(email) = (select lower(u.email) from public.users u where u.id = public.current_user_id())
  );

drop policy if exists team_invitations_insert on public.team_invitations;
create policy team_invitations_insert on public.team_invitations
  for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'members.manage'));

drop policy if exists team_invitations_update on public.team_invitations;
create policy team_invitations_update on public.team_invitations
  for update to bizpilot_app
  using (public.has_business_permission(business_id, 'members.manage'))
  with check (public.has_business_permission(business_id, 'members.manage'));

drop policy if exists team_invitations_delete on public.team_invitations;
create policy team_invitations_delete on public.team_invitations
  for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'members.manage'));

-- Notification preferences (own rows only)
drop policy if exists notification_preferences_select_own on public.notification_preferences;
create policy notification_preferences_select_own on public.notification_preferences
  for select to bizpilot_app
  using (user_id = public.current_user_id() and public.is_business_member(business_id));

drop policy if exists notification_preferences_insert_own on public.notification_preferences;
create policy notification_preferences_insert_own on public.notification_preferences
  for insert to bizpilot_app
  with check (user_id = public.current_user_id() and public.is_business_member(business_id));

drop policy if exists notification_preferences_update_own on public.notification_preferences;
create policy notification_preferences_update_own on public.notification_preferences
  for update to bizpilot_app
  using (user_id = public.current_user_id() and public.is_business_member(business_id))
  with check (user_id = public.current_user_id() and public.is_business_member(business_id));

drop policy if exists notification_preferences_delete_own on public.notification_preferences;
create policy notification_preferences_delete_own on public.notification_preferences
  for delete to bizpilot_app
  using (user_id = public.current_user_id() and public.is_business_member(business_id));

-- Support requests
drop policy if exists support_requests_select on public.support_requests;
create policy support_requests_select on public.support_requests
  for select to bizpilot_app
  using (
    user_id = public.current_user_id()
    or (business_id is not null and public.has_business_permission(business_id, 'business.manage'))
    or public.is_platform_admin()
  );

drop policy if exists support_requests_insert on public.support_requests;
create policy support_requests_insert on public.support_requests
  for insert to bizpilot_app
  with check (
    user_id = public.current_user_id()
    and (business_id is null or public.is_business_member(business_id))
  );

drop policy if exists support_requests_update_admin on public.support_requests;
create policy support_requests_update_admin on public.support_requests
  for update to bizpilot_app
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

-- Platform errors
drop policy if exists platform_errors_select_admin on public.platform_errors;
create policy platform_errors_select_admin on public.platform_errors
  for select to bizpilot_app
  using (public.is_platform_admin());

drop policy if exists platform_errors_insert_authenticated on public.platform_errors;
create policy platform_errors_insert_authenticated on public.platform_errors
  for insert to bizpilot_app
  with check (user_id is null or user_id = public.current_user_id());

drop policy if exists platform_errors_update_admin on public.platform_errors;
create policy platform_errors_update_admin on public.platform_errors
  for update to bizpilot_app
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

-- Platform audit logs (operator-only, append-only)
drop policy if exists platform_audit_logs_select_admin on public.platform_audit_logs;
create policy platform_audit_logs_select_admin on public.platform_audit_logs
  for select to bizpilot_app
  using (public.is_platform_admin());

drop policy if exists platform_audit_logs_insert_admin on public.platform_audit_logs;
create policy platform_audit_logs_insert_admin on public.platform_audit_logs
  for insert to bizpilot_app
  with check (public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- 10. Platform administrator policies on existing tables
-- ---------------------------------------------------------------------------
drop policy if exists users_select_platform_admin on public.users;
create policy users_select_platform_admin on public.users
  for select to bizpilot_app
  using (public.is_platform_admin());

drop policy if exists businesses_select_platform_admin on public.businesses;
create policy businesses_select_platform_admin on public.businesses
  for select to bizpilot_app
  using (public.is_platform_admin());

drop policy if exists business_members_select_platform_admin on public.business_members;
create policy business_members_select_platform_admin on public.business_members
  for select to bizpilot_app
  using (public.is_platform_admin());

drop policy if exists subscriptions_select_platform_admin on public.subscriptions;
create policy subscriptions_select_platform_admin on public.subscriptions
  for select to bizpilot_app
  using (public.is_platform_admin());

drop policy if exists subscriptions_update_platform_admin on public.subscriptions;
create policy subscriptions_update_platform_admin on public.subscriptions
  for update to bizpilot_app
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

drop policy if exists audit_logs_select_platform_admin on public.audit_logs;
create policy audit_logs_select_platform_admin on public.audit_logs
  for select to bizpilot_app
  using (public.is_platform_admin());

drop policy if exists ai_conversations_select_platform_admin on public.ai_conversations;
create policy ai_conversations_select_platform_admin on public.ai_conversations
  for select to bizpilot_app
  using (public.is_platform_admin());

drop policy if exists ai_messages_select_platform_admin on public.ai_messages;
create policy ai_messages_select_platform_admin on public.ai_messages
  for select to bizpilot_app
  using (public.is_platform_admin());

-- Subscription plan management by platform admins
drop policy if exists subscription_plans_insert_admin on public.subscription_plans;
create policy subscription_plans_insert_admin on public.subscription_plans
  for insert to bizpilot_app
  with check (public.is_platform_admin());

drop policy if exists subscription_plans_update_admin on public.subscription_plans;
create policy subscription_plans_update_admin on public.subscription_plans
  for update to bizpilot_app
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- 11. Plan feature gates in RLS (invoices, expenses)
-- ---------------------------------------------------------------------------
drop policy if exists invoices_select on public.invoices;
create policy invoices_select on public.invoices for select to bizpilot_app
  using (
    public.has_business_permission(business_id, 'invoices.view')
    and (public.has_plan_feature(business_id, 'invoices') or public.is_platform_admin())
  );
drop policy if exists invoices_insert on public.invoices;
create policy invoices_insert on public.invoices for insert to bizpilot_app
  with check (
    public.has_business_permission(business_id, 'invoices.manage')
    and public.has_plan_feature(business_id, 'invoices')
  );
drop policy if exists invoices_update on public.invoices;
create policy invoices_update on public.invoices for update to bizpilot_app
  using (
    public.has_business_permission(business_id, 'invoices.manage')
    and public.has_plan_feature(business_id, 'invoices')
  )
  with check (
    public.has_business_permission(business_id, 'invoices.manage')
    and public.has_plan_feature(business_id, 'invoices')
  );
drop policy if exists invoices_delete on public.invoices;
create policy invoices_delete on public.invoices for delete to bizpilot_app
  using (
    public.has_business_permission(business_id, 'invoices.manage')
    and public.has_plan_feature(business_id, 'invoices')
  );

drop policy if exists invoice_items_select on public.invoice_items;
create policy invoice_items_select on public.invoice_items for select to bizpilot_app
  using (
    public.has_business_permission(business_id, 'invoices.view')
    and (public.has_plan_feature(business_id, 'invoices') or public.is_platform_admin())
  );
drop policy if exists invoice_items_insert on public.invoice_items;
create policy invoice_items_insert on public.invoice_items for insert to bizpilot_app
  with check (
    public.has_business_permission(business_id, 'invoices.manage')
    and public.has_plan_feature(business_id, 'invoices')
  );
drop policy if exists invoice_items_update on public.invoice_items;
create policy invoice_items_update on public.invoice_items for update to bizpilot_app
  using (
    public.has_business_permission(business_id, 'invoices.manage')
    and public.has_plan_feature(business_id, 'invoices')
  )
  with check (
    public.has_business_permission(business_id, 'invoices.manage')
    and public.has_plan_feature(business_id, 'invoices')
  );
drop policy if exists invoice_items_delete on public.invoice_items;
create policy invoice_items_delete on public.invoice_items for delete to bizpilot_app
  using (
    public.has_business_permission(business_id, 'invoices.manage')
    and public.has_plan_feature(business_id, 'invoices')
  );

drop policy if exists invoice_counters_select on public.invoice_counters;
create policy invoice_counters_select on public.invoice_counters for select to bizpilot_app
  using (
    public.has_business_permission(business_id, 'invoices.view')
    and (public.has_plan_feature(business_id, 'invoices') or public.is_platform_admin())
  );
drop policy if exists invoice_counters_insert on public.invoice_counters;
create policy invoice_counters_insert on public.invoice_counters for insert to bizpilot_app
  with check (
    public.has_business_permission(business_id, 'invoices.manage')
    and public.has_plan_feature(business_id, 'invoices')
  );
drop policy if exists invoice_counters_update on public.invoice_counters;
create policy invoice_counters_update on public.invoice_counters for update to bizpilot_app
  using (
    public.has_business_permission(business_id, 'invoices.manage')
    and public.has_plan_feature(business_id, 'invoices')
  )
  with check (
    public.has_business_permission(business_id, 'invoices.manage')
    and public.has_plan_feature(business_id, 'invoices')
  );

drop policy if exists expenses_select on public.expenses;
create policy expenses_select on public.expenses for select to bizpilot_app
  using (
    public.has_business_permission(business_id, 'expenses.view')
    and (public.has_plan_feature(business_id, 'expenses') or public.is_platform_admin())
  );
drop policy if exists expenses_insert on public.expenses;
create policy expenses_insert on public.expenses for insert to bizpilot_app
  with check (
    public.has_business_permission(business_id, 'expenses.manage')
    and public.has_plan_feature(business_id, 'expenses')
  );
drop policy if exists expenses_update on public.expenses;
create policy expenses_update on public.expenses for update to bizpilot_app
  using (
    public.has_business_permission(business_id, 'expenses.manage')
    and public.has_plan_feature(business_id, 'expenses')
  )
  with check (
    public.has_business_permission(business_id, 'expenses.manage')
    and public.has_plan_feature(business_id, 'expenses')
  );
drop policy if exists expenses_delete on public.expenses;
create policy expenses_delete on public.expenses for delete to bizpilot_app
  using (
    public.has_business_permission(business_id, 'expenses.manage')
    and public.has_plan_feature(business_id, 'expenses')
  );

drop policy if exists expense_categories_select on public.expense_categories;
create policy expense_categories_select on public.expense_categories for select to bizpilot_app
  using (
    public.has_business_permission(business_id, 'expenses.view')
    and (public.has_plan_feature(business_id, 'expenses') or public.is_platform_admin())
  );
drop policy if exists expense_categories_insert on public.expense_categories;
create policy expense_categories_insert on public.expense_categories for insert to bizpilot_app
  with check (
    public.has_business_permission(business_id, 'expenses.manage')
    and public.has_plan_feature(business_id, 'expenses')
  );
drop policy if exists expense_categories_update on public.expense_categories;
create policy expense_categories_update on public.expense_categories for update to bizpilot_app
  using (
    public.has_business_permission(business_id, 'expenses.manage')
    and public.has_plan_feature(business_id, 'expenses')
  )
  with check (
    public.has_business_permission(business_id, 'expenses.manage')
    and public.has_plan_feature(business_id, 'expenses')
  );
drop policy if exists expense_categories_delete on public.expense_categories;
create policy expense_categories_delete on public.expense_categories for delete to bizpilot_app
  using (
    public.has_business_permission(business_id, 'expenses.manage')
    and public.has_plan_feature(business_id, 'expenses')
  );

-- ---------------------------------------------------------------------------
-- 12. Platform aggregate helpers (avoid exposing raw tenant tables)
-- ---------------------------------------------------------------------------
create or replace function public.platform_business_usage()
returns table (
  business_id uuid,
  business_name text,
  plan_code text,
  plan_name text,
  subscription_status public.subscription_status,
  member_count bigint,
  product_count bigint,
  sales_count bigint,
  ai_messages_this_month bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  select
    b.id,
    b.name,
    coalesce(sp.code, ''),
    coalesce(sp.name, ''),
    s.status,
    (select count(*) from public.business_members bm where bm.business_id = b.id and bm.status in ('active', 'invited')),
    (select count(*) from public.products p where p.business_id = b.id),
    (select count(*) from public.sales sa where sa.business_id = b.id),
    (
      select count(*)
      from public.ai_messages m
      where m.business_id = b.id
        and m.role = 'user'
        and m.created_at >= date_trunc('month', now())
    )
  from public.businesses b
  left join public.subscriptions s on s.business_id = b.id
  left join public.subscription_plans sp on sp.id = s.plan_id
  order by b.created_at desc;
end;
$$;

create or replace function public.platform_dashboard_stats()
returns table (
  total_businesses bigint,
  total_users bigint,
  platform_admins bigint,
  active_subscriptions bigint,
  trialing_subscriptions bigint,
  pending_payment_subscriptions bigint,
  ai_messages_this_month bigint,
  open_support_requests bigint,
  unresolved_errors bigint,
  mrr_local numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  select
    (select count(*) from public.businesses),
    (select count(*) from public.users),
    (select count(*) from public.users where is_platform_admin),
    (select count(*) from public.subscriptions where status = 'active'),
    (select count(*) from public.subscriptions where status = 'trialing'),
    (select count(*) from public.subscriptions where status = 'pending_payment'),
    (
      select count(*) from public.ai_messages m
      where m.role = 'user'
        and m.created_at >= date_trunc('month', now())
    ),
    (select count(*) from public.support_requests where status in ('open', 'in_progress')),
    (select count(*) from public.platform_errors where resolved_at is null),
    coalesce((
      select sum(
        case when s.billing_cycle = 'yearly'
          then round(sp.price_yearly / 12, 2)
          else sp.price_monthly
        end
      )
      from public.subscriptions s
      join public.subscription_plans sp on sp.id = s.plan_id
      where s.status = 'active'
    ), 0);
end;
$$;

create or replace function public.platform_record_audit(
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_metadata jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into public.platform_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  values (public.current_user_id(), p_action, coalesce(p_entity_type, ''), p_entity_id, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

create or replace function public.get_business_ai_usage(target_business_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when public.is_business_member(target_business_id) or public.is_platform_admin() then (
      select count(*)::integer
      from public.ai_messages m
      where m.business_id = target_business_id
        and m.role = 'user'
        and m.created_at >= date_trunc('month', now())
        and m.created_at < date_trunc('month', now()) + interval '1 month'
    )
    else 0
  end;
$$;

-- ---------------------------------------------------------------------------
-- 12b. Team capacity and invitation RPCs (security definer, permission-checked)
-- ---------------------------------------------------------------------------
create or replace function public.team_staff_capacity(p_business_id uuid)
returns table (staff_cap integer, staff_used integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_max integer := public.get_plan_limit(p_business_id, 'max_users');
  v_cap integer;
  v_used integer;
begin
  if public.has_plan_feature(p_business_id, 'multiple_staff_accounts') then
    v_cap := greatest(0, v_max - 1);
  else
    v_cap := least(1, greatest(0, v_max - 1));
  end if;

  select count(*)::integer into v_used
  from public.business_members bm
  where bm.business_id = p_business_id
    and bm.is_owner = false
    and bm.status in ('active', 'invited');

  v_used := v_used + (
    select count(*)::integer
    from public.team_invitations ti
    where ti.business_id = p_business_id
      and ti.status = 'pending'
      and ti.expires_at > now()
  );

  return query select v_cap, v_used;
end;
$$;

create or replace function public.team_add_member_by_email(
  p_business_id uuid,
  p_email text,
  p_role_id uuid
)
returns table (result_kind text, member_id uuid, invitation_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user_id uuid := public.current_user_id();
  v_target_user_id uuid;
  v_role_key text;
  v_existing_member_id uuid;
  v_existing_status public.member_status;
  v_cap integer;
  v_used integer;
  v_inv_id uuid;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.has_business_permission(p_business_id, 'members.manage') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;

  select r.key into v_role_key
  from public.roles r
  where r.id = p_role_id and r.business_id = p_business_id;
  if not found then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  if v_role_key = 'owner' then
    raise exception 'owner_role_protected' using errcode = '22023';
  end if;

  select u.id into v_target_user_id
  from public.users u
  where lower(u.email) = v_email
  limit 1;

  if v_target_user_id is not null then
    select bm.id, bm.status into v_existing_member_id, v_existing_status
    from public.business_members bm
    where bm.business_id = p_business_id and bm.user_id = v_target_user_id
    limit 1;
    if v_existing_member_id is not null and v_existing_status in ('active', 'invited') then
      raise exception 'already_member' using errcode = '23505';
    end if;
  else
    if exists (
      select 1 from public.team_invitations ti
      where ti.business_id = p_business_id and ti.email = v_email
        and ti.status = 'pending' and ti.expires_at > now()
    ) then
      raise exception 'invitation_exists' using errcode = '23505';
    end if;
  end if;

  select ts.staff_cap, ts.staff_used into v_cap, v_used
  from public.team_staff_capacity(p_business_id) ts;
  if v_used >= v_cap then
    raise exception 'plan_staff_limit' using errcode = 'P0001';
  end if;

  if v_target_user_id is not null then
    update public.team_invitations ti
    set status = 'accepted', accepted_by = v_target_user_id, accepted_at = now()
    where ti.business_id = p_business_id and ti.email = v_email and ti.status = 'pending';

    if v_existing_member_id is not null then
      update public.business_members bm
      set role_id = p_role_id, status = 'active',
          joined_at = coalesce(bm.joined_at, now()), updated_at = now()
      where bm.id = v_existing_member_id;
      return query select 'member_added'::text, v_existing_member_id, null::uuid;
    end if;

    insert into public.business_members (business_id, user_id, role_id, status, is_owner, invited_by, joined_at)
    values (p_business_id, v_target_user_id, p_role_id, 'active', false, v_user_id, now())
    returning id into v_existing_member_id;
    return query select 'member_added'::text, v_existing_member_id, null::uuid;
  end if;

  insert into public.team_invitations (business_id, email, role_id, status, token_hash, invited_by, expires_at)
  values (
    p_business_id, v_email, p_role_id, 'pending',
    replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
    v_user_id, now() + interval '14 days'
  )
  returning id into v_inv_id;
  return query select 'invited'::text, null::uuid, v_inv_id;
end;
$$;

create or replace function public.team_accept_invitation(p_invitation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := public.current_user_id();
  v_email text;
  v_verified timestamptz;
  v_inv record;
  v_member_id uuid;
  v_cap integer;
  v_used integer;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select u.email, u.email_verified_at into v_email, v_verified
  from public.users u where u.id = v_user_id;
  if v_verified is null then
    raise exception 'email_not_verified' using errcode = 'P0001';
  end if;

  select ti.*, r.key as role_key, r.name as role_name
  into v_inv
  from public.team_invitations ti
  join public.roles r on r.id = ti.role_id and r.business_id = ti.business_id
  where ti.id = p_invitation_id
    and ti.status = 'pending'
    and ti.expires_at > now()
    and ti.email = lower(v_email)
  for update of ti;

  if not found then
    raise exception 'invitation_not_found' using errcode = 'P0001';
  end if;
  if v_inv.role_key = 'owner' then
    raise exception 'owner_role_protected' using errcode = '22023';
  end if;

  select bm.id into v_member_id
  from public.business_members bm
  where bm.business_id = v_inv.business_id and bm.user_id = v_user_id;

  if v_member_id is not null then
    update public.business_members bm
    set role_id = case when bm.is_owner then bm.role_id else v_inv.role_id end,
        status = 'active',
        joined_at = coalesce(bm.joined_at, now()),
        updated_at = now()
    where bm.id = v_member_id;
  else
    select ts.staff_cap, ts.staff_used into v_cap, v_used
    from public.team_staff_capacity(v_inv.business_id) ts;
    if v_used >= v_cap then
      raise exception 'plan_staff_limit' using errcode = 'P0001';
    end if;

    insert into public.business_members (business_id, user_id, role_id, status, is_owner, invited_by, joined_at)
    values (v_inv.business_id, v_user_id, v_inv.role_id, 'active', false, v_inv.invited_by, now())
    returning id into v_member_id;
  end if;

  update public.team_invitations ti
  set status = 'accepted', accepted_by = v_user_id, accepted_at = now()
  where ti.id = p_invitation_id;

  insert into public.audit_logs (business_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (
    v_inv.business_id, v_user_id, 'member.invitation_accepted', 'business_member', v_member_id,
    jsonb_build_object('invitation_id', p_invitation_id, 'role_id', v_inv.role_id)
  );

  return v_inv.business_id;
end;
$$;

create or replace function public.list_business_members(p_business_id uuid)
returns table (
  member_id uuid,
  user_id uuid,
  email text,
  full_name text,
  role_id uuid,
  role_key text,
  role_name text,
  status public.member_status,
  is_owner boolean,
  joined_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.has_business_permission(p_business_id, 'members.view') or public.is_platform_admin()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  select
    bm.id,
    bm.user_id,
    u.email,
    u.full_name,
    bm.role_id,
    r.key,
    r.name,
    bm.status,
    bm.is_owner,
    bm.joined_at,
    bm.created_at
  from public.business_members bm
  join public.users u on u.id = bm.user_id
  join public.roles r on r.id = bm.role_id and r.business_id = bm.business_id
  where bm.business_id = p_business_id
  order by bm.is_owner desc, bm.created_at asc;
end;
$$;

create or replace function public.list_my_pending_invitations()
returns table (
  invitation_id uuid,
  business_id uuid,
  business_name text,
  role_name text,
  role_key text,
  invited_by_name text,
  expires_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := public.current_user_id();
  v_email text;
begin
  if v_user_id is null then
    return;
  end if;

  select lower(u.email) into v_email from public.users u where u.id = v_user_id;
  if v_email is null then
    return;
  end if;

  return query
  select
    ti.id,
    ti.business_id,
    b.name,
    r.name,
    r.key,
    coalesce(inviter.full_name, inviter.email, 'Workspace administrator'),
    ti.expires_at,
    ti.created_at
  from public.team_invitations ti
  join public.businesses b on b.id = ti.business_id
  join public.roles r on r.id = ti.role_id and r.business_id = ti.business_id
  left join public.users inviter on inviter.id = ti.invited_by
  where ti.email = v_email
    and ti.status = 'pending'
    and ti.expires_at > now()
  order by ti.created_at desc;
end;
$$;

-- Controlled server-side notification writers. These run as SECURITY DEFINER so
-- app-level actions performed by workspace managers or platform admins can
-- fan out notifications without broadening the notifications RLS policy.
create or replace function public.notify_business_permission(
  p_business_id uuid,
  p_permission text,
  p_type text,
  p_title text,
  p_body text,
  p_data jsonb,
  p_exclude_user_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
begin
  if not (
    public.is_platform_admin()
    or public.has_business_permission(p_business_id, 'notifications.manage')
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into public.notifications (business_id, user_id, type, title, body, data)
  select
    p_business_id,
    bm.user_id,
    p_type,
    p_title,
    p_body,
    coalesce(p_data, '{}'::jsonb)
  from public.business_members bm
  where bm.business_id = p_business_id
    and bm.status = 'active'
    and (p_exclude_user_id is null or bm.user_id <> p_exclude_user_id)
    and (
      bm.is_owner
      or exists (
        select 1
        from public.role_permissions rp
        join public.permissions perm on perm.id = rp.permission_id
        where rp.role_id = bm.role_id
          and rp.business_id = bm.business_id
          and perm.key = p_permission
      )
    )
    and public.notification_enabled(p_business_id, bm.user_id, p_type);

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.notify_user(
  p_business_id uuid,
  p_user_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_data jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
begin
  if not (
    public.is_platform_admin()
    or public.has_business_permission(p_business_id, 'notifications.manage')
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.business_members bm
    where bm.business_id = p_business_id
      and bm.user_id = p_user_id
  ) then
    return false;
  end if;

  insert into public.notifications (business_id, user_id, type, title, body, data)
  select
    p_business_id,
    p_user_id,
    p_type,
    p_title,
    p_body,
    coalesce(p_data, '{}'::jsonb)
  where public.notification_enabled(p_business_id, p_user_id, p_type);

  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

-- Platform admins may record billing override entries (clearly labelled by caller).
drop policy if exists billing_records_insert_platform_admin on public.billing_records;
create policy billing_records_insert_platform_admin on public.billing_records
  for insert to bizpilot_app
  with check (public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- 13. Grants for stage 5 functions
-- ---------------------------------------------------------------------------
revoke all on function public.is_platform_admin() from public;
revoke all on function public.get_current_subscription_plan(uuid) from public;
revoke all on function public.has_plan_feature(uuid, text) from public;
revoke all on function public.get_plan_limit(uuid, text) from public;
revoke all on function public.notification_enabled(uuid, uuid, text) from public;
revoke all on function public.notify_low_inventory() from public;
revoke all on function public.notify_new_sale() from public;
revoke all on function public.sync_overdue_invoice_notifications(uuid) from public;
revoke all on function public.enforce_ai_message_quota() from public;
revoke all on function public.platform_business_usage() from public;
revoke all on function public.platform_dashboard_stats() from public;
revoke all on function public.get_business_ai_usage(uuid) from public;
revoke all on function public.team_staff_capacity(uuid) from public;
revoke all on function public.team_add_member_by_email(uuid, text, uuid) from public;
revoke all on function public.team_accept_invitation(uuid) from public;
revoke all on function public.list_business_members(uuid) from public;
revoke all on function public.list_my_pending_invitations() from public;
revoke all on function public.platform_record_audit(text, text, uuid, jsonb) from public;
revoke all on function public.notify_business_permission(uuid, text, text, text, text, jsonb, uuid) from public;
revoke all on function public.notify_user(uuid, uuid, text, text, text, jsonb) from public;

grant execute on function public.is_platform_admin() to bizpilot_app;
grant execute on function public.notify_business_permission(uuid, text, text, text, text, jsonb, uuid) to bizpilot_app;
grant execute on function public.notify_user(uuid, uuid, text, text, text, jsonb) to bizpilot_app;
grant execute on function public.team_staff_capacity(uuid) to bizpilot_app;
grant execute on function public.list_business_members(uuid) to bizpilot_app;
grant execute on function public.list_my_pending_invitations() to bizpilot_app;
grant execute on function public.get_business_ai_usage(uuid) to bizpilot_app;
grant execute on function public.team_add_member_by_email(uuid, text, uuid) to bizpilot_app;
grant execute on function public.team_accept_invitation(uuid) to bizpilot_app;
grant execute on function public.get_current_subscription_plan(uuid) to bizpilot_app;
grant execute on function public.has_plan_feature(uuid, text) to bizpilot_app;
grant execute on function public.get_plan_limit(uuid, text) to bizpilot_app;
grant execute on function public.notification_enabled(uuid, uuid, text) to bizpilot_app;
grant execute on function public.sync_overdue_invoice_notifications(uuid) to bizpilot_app;
grant execute on function public.platform_business_usage() to bizpilot_app;
grant execute on function public.platform_dashboard_stats() to bizpilot_app;
grant execute on function public.platform_record_audit(text, text, uuid, jsonb) to bizpilot_app;

-- ---------------------------------------------------------------------------
-- 14. updated_at triggers for new tables
-- ---------------------------------------------------------------------------
drop trigger if exists trg_team_invitations_set_updated_at on public.team_invitations;
create trigger trg_team_invitations_set_updated_at
  before update on public.team_invitations
  for each row execute function public.set_updated_at();

drop trigger if exists trg_notification_preferences_set_updated_at on public.notification_preferences;
create trigger trg_notification_preferences_set_updated_at
  before update on public.notification_preferences
  for each row execute function public.set_updated_at();

drop trigger if exists trg_support_requests_set_updated_at on public.support_requests;
create trigger trg_support_requests_set_updated_at
  before update on public.support_requests
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 15. Update create_business_workspace() with the Stage 5 role catalog
-- ---------------------------------------------------------------------------
create or replace function public.create_business_workspace(
  p_name text,
  p_category public.business_category,
  p_size public.business_size,
  p_country text,
  p_city text,
  p_address text,
  p_language text,
  p_currency text,
  p_timezone text,
  p_logo_url text,
  p_contact_email text,
  p_contact_phone text,
  p_website text,
  p_plan_id uuid,
  p_idempotency_key uuid
)
returns table (business_id uuid, slug text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := public.current_user_id();
  v_verified_at timestamptz;
  v_name text := btrim(coalesce(p_name, ''));
  v_country text := upper(btrim(coalesce(p_country, '')));
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_language text := lower(btrim(coalesce(p_language, '')));
  v_timezone text := btrim(coalesce(p_timezone, 'UTC'));
  v_slug text;
  v_base_slug text;
  v_business_id uuid;
  v_existing_id uuid;
  v_existing_slug text;
  v_trial_days integer;
  v_price_monthly numeric(12, 2);
  v_price_yearly numeric(12, 2);
  v_sub_status public.subscription_status;
  v_trial_ends_at timestamptz;
  v_period_end timestamptz;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select u.email_verified_at into v_verified_at
  from public.users u
  where u.id = v_user_id;

  if not found or v_verified_at is null then
    raise exception 'email_not_verified' using errcode = 'P0001';
  end if;

  if p_idempotency_key is not null then
    select b.id, b.slug into v_existing_id, v_existing_slug
    from public.businesses b
    where b.created_by = v_user_id
      and b.onboarding_key = p_idempotency_key
    limit 1;

    if v_existing_id is not null then
      return query select v_existing_id, v_existing_slug;
      return;
    end if;
  end if;

  if char_length(v_name) not between 2 and 120 then
    raise exception 'invalid_business_name' using errcode = '22023';
  end if;
  if v_country !~ '^[A-Z]{2}$' then
    raise exception 'invalid_country' using errcode = '22023';
  end if;
  if v_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_currency' using errcode = '22023';
  end if;
  if v_language !~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$' then
    raise exception 'invalid_language' using errcode = '22023';
  end if;
  if char_length(v_timezone) not between 1 and 64 then
    raise exception 'invalid_timezone' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_city, ''))) not between 1 and 120 then
    raise exception 'invalid_city' using errcode = '22023';
  end if;
  if position('@' in coalesce(p_contact_email, '')) <= 1 then
    raise exception 'invalid_contact_email' using errcode = '22023';
  end if;

  select sp.trial_days, sp.price_monthly, sp.price_yearly
  into v_trial_days, v_price_monthly, v_price_yearly
  from public.subscription_plans sp
  where sp.id = p_plan_id
    and sp.is_active;

  if not found then
    raise exception 'invalid_plan' using errcode = '22023';
  end if;

  v_base_slug := regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g');
  v_base_slug := regexp_replace(v_base_slug, '(^-+|-+$)', '', 'g');
  if v_base_slug = '' then
    v_base_slug := 'business';
  end if;
  v_slug := left(v_base_slug, 48) || '-' ||
    substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_business_id := gen_random_uuid();

  insert into public.businesses (
    id, name, slug, category, size, country, language, currency, timezone,
    city, address, logo_url, contact_email, contact_phone, website,
    onboarding_key, created_by
  )
  values (
    v_business_id,
    v_name,
    v_slug,
    p_category,
    p_size,
    v_country,
    v_language,
    v_currency,
    v_timezone,
    btrim(p_city),
    nullif(btrim(coalesce(p_address, '')), ''),
    nullif(btrim(coalesce(p_logo_url, '')), ''),
    lower(btrim(p_contact_email)),
    nullif(btrim(coalesce(p_contact_phone, '')), ''),
    nullif(btrim(coalesce(p_website, '')), ''),
    p_idempotency_key,
    v_user_id
  );

  insert into public.roles (business_id, key, name, description, is_system)
  values
    (v_business_id, 'owner', 'Owner', 'Full access, including billing and workspace ownership.', true),
    (v_business_id, 'admin', 'Administrator', 'Manages the team, roles, and daily operations.', true),
    (v_business_id, 'manager', 'Manager', 'Manages catalog, inventory, sales, and finance operations.', true),
    (v_business_id, 'accountant', 'Accountant', 'Manages invoices, payments, expenses, and views reports data.', true),
    (v_business_id, 'sales_staff', 'Sales Staff', 'Records sales and views customer, product, and sales information.', true),
    (v_business_id, 'inventory_staff', 'Inventory Staff', 'Manages products, stock movements, and suppliers.', true),
    (v_business_id, 'cashier', 'Cashier', 'Records sales and payments for customers.', true),
    (v_business_id, 'viewer', 'Viewer', 'Read-only access to operational data.', true);

  -- Owner receives every permission in the catalog.
  insert into public.role_permissions (role_id, permission_id, business_id)
  select r.id, p.id, v_business_id
  from public.roles r
  cross join public.permissions p
  where r.business_id = v_business_id
    and r.key = 'owner';

  -- Administrator receives everything except billing management.
  insert into public.role_permissions (role_id, permission_id, business_id)
  select r.id, p.id, v_business_id
  from public.roles r
  cross join public.permissions p
  where r.business_id = v_business_id
    and r.key = 'admin'
    and p.key <> 'billing.manage';

  -- Manager runs operations but cannot change ownership, roles, billing, or audit access.
  insert into public.role_permissions (role_id, permission_id, business_id)
  select r.id, p.id, v_business_id
  from public.roles r
  cross join public.permissions p
  where r.business_id = v_business_id
    and r.key = 'manager'
    and p.key not in (
      'business.manage', 'members.manage', 'roles.manage',
      'billing.view', 'billing.manage', 'audit.view'
    );

  insert into public.role_permissions (role_id, permission_id, business_id)
  select r.id, p.id, v_business_id
  from public.roles r
  cross join public.permissions p
  where r.business_id = v_business_id
    and r.key = 'accountant'
    and p.key in (
      'business.view', 'members.view', 'categories.view', 'suppliers.view',
      'products.view', 'inventory.view', 'customers.view', 'sales.view',
      'invoices.view', 'invoices.manage', 'payments.view', 'payments.manage',
      'expenses.view', 'expenses.manage', 'billing.view', 'audit.view',
      'notifications.view', 'ai.use'
    );

  insert into public.role_permissions (role_id, permission_id, business_id)
  select r.id, p.id, v_business_id
  from public.roles r
  cross join public.permissions p
  where r.business_id = v_business_id
    and r.key = 'sales_staff'
    and p.key in (
      'business.view', 'categories.view', 'products.view', 'inventory.view',
      'customers.view', 'customers.manage', 'sales.view', 'sales.manage',
      'invoices.view', 'payments.view', 'notifications.view', 'ai.use'
    );

  insert into public.role_permissions (role_id, permission_id, business_id)
  select r.id, p.id, v_business_id
  from public.roles r
  cross join public.permissions p
  where r.business_id = v_business_id
    and r.key = 'inventory_staff'
    and p.key in (
      'business.view', 'categories.view', 'categories.manage',
      'suppliers.view', 'suppliers.manage', 'products.view', 'products.manage',
      'inventory.view', 'inventory.manage', 'notifications.view'
    );

  insert into public.role_permissions (role_id, permission_id, business_id)
  select r.id, p.id, v_business_id
  from public.roles r
  cross join public.permissions p
  where r.business_id = v_business_id
    and r.key = 'cashier'
    and p.key in (
      'business.view', 'categories.view', 'products.view', 'inventory.view',
      'customers.view', 'sales.view', 'sales.manage', 'invoices.view',
      'invoices.manage', 'payments.view', 'payments.manage',
      'notifications.view', 'ai.use'
    );

  insert into public.role_permissions (role_id, permission_id, business_id)
  select r.id, p.id, v_business_id
  from public.roles r
  cross join public.permissions p
  where r.business_id = v_business_id
    and r.key = 'viewer'
    and p.action = 'view'
    and p.key not in ('billing.view', 'audit.view');

  insert into public.business_members (
    business_id, user_id, role_id, status, is_owner, joined_at
  )
  select v_business_id, v_user_id, r.id, 'active', true, now()
  from public.roles r
  where r.business_id = v_business_id
    and r.key = 'owner';

  if v_price_monthly = 0 and v_price_yearly = 0 then
    v_sub_status := 'active';
    v_period_end := now() + interval '1 month';
  elsif v_trial_days > 0 then
    v_sub_status := 'trialing';
    v_trial_ends_at := now() + make_interval(days => v_trial_days);
    v_period_end := v_trial_ends_at;
  else
    v_sub_status := 'pending_payment';
    v_trial_ends_at := null;
    v_period_end := null;
  end if;

  insert into public.subscriptions (
    business_id, plan_id, status, billing_cycle, trial_ends_at,
    current_period_start, current_period_end, created_by
  )
  values (
    v_business_id, p_plan_id, v_sub_status, 'monthly', v_trial_ends_at,
    now(), v_period_end, v_user_id
  );

  insert into public.audit_logs (business_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (
    v_business_id,
    v_user_id,
    'business.created',
    'business',
    v_business_id,
    jsonb_build_object('plan_id', p_plan_id, 'onboarding_key', p_idempotency_key)
  );

  return query select v_business_id, v_slug;
end;
$$;

-- Keep the existing execute grant on the exact signature.
grant execute on function public.create_business_workspace(
  text, public.business_category, public.business_size, text, text, text, text, text,
  text, text, text, text, text, uuid, uuid
) to bizpilot_app;
