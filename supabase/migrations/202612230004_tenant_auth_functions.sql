-- BizPilot AI — Stage 1 functions, private local-auth storage, and onboarding RPC.
-- All SECURITY DEFINER functions pin search_path and revoke PUBLIC execute in migration 0005.

-- ---------------------------------------------------------------------------
-- Request/tenant context helpers
-- The application sets app.current_user_id with set_config(..., true) inside
-- each transaction, after verifying the session server-side.
-- ---------------------------------------------------------------------------
create or replace function public.current_user_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif(current_setting('app.current_user_id', true), '')::uuid;
$$;

create or replace function public.is_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members bm
    where bm.business_id = target_business_id
      and bm.user_id = public.current_user_id()
      and bm.status = 'active'
  );
$$;

create or replace function public.has_business_permission(target_business_id uuid, permission_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members bm
    where bm.business_id = target_business_id
      and bm.user_id = public.current_user_id()
      and bm.status = 'active'
      and bm.is_owner
  )
  or exists (
    select 1
    from public.business_members bm
    join public.role_permissions rp
      on rp.role_id = bm.role_id and rp.business_id = bm.business_id
    join public.permissions p on p.id = rp.permission_id
    where bm.business_id = target_business_id
      and bm.user_id = public.current_user_id()
      and bm.status = 'active'
      and p.key = permission_key
  );
$$;

create or replace function public.shares_business_with(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members me
    join public.business_members other on other.business_id = me.business_id
    where me.user_id = public.current_user_id()
      and me.status = 'active'
      and other.user_id = target_user_id
      and other.status = 'active'
  );
$$;

-- Ensures the public profile row exists for the authenticated provider user.
-- Safe to call after every sign-in: it never overwrites user-edited profile fields.
create or replace function public.ensure_current_user(
  p_email text,
  p_full_name text,
  p_email_verified boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := public.current_user_id();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(coalesce(p_full_name, ''));
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if position('@' in v_email) <= 1 or char_length(v_email) > 320 then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if v_name = '' then
    v_name := split_part(v_email, '@', 1);
  end if;

  insert into public.users (id, email, full_name, email_verified_at)
  values (
    v_user_id,
    v_email,
    left(v_name, 160),
    case when p_email_verified then now() else null end
  )
  on conflict (id) do update
    set email = excluded.email,
        email_verified_at = coalesce(public.users.email_verified_at, excluded.email_verified_at),
        updated_at = now();

  return v_user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Private local-auth tables. The app role has no direct table privileges here;
-- access is only through the SECURITY DEFINER functions below.
-- Password hashes and raw tokens are never stored in public tables.
-- ---------------------------------------------------------------------------
create table private.local_credentials (
  user_id uuid primary key references public.users (id) on delete cascade,
  password_hash text not null,
  password_updated_at timestamptz not null default now()
);

create table private.auth_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz not null default now(),
  user_agent text,
  ip inet,
  created_at timestamptz not null default now()
);

create index auth_sessions_user_id_idx on private.auth_sessions (user_id);
create index auth_sessions_expires_at_idx on private.auth_sessions (expires_at);

create table private.auth_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  token_type text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint auth_tokens_type_check check (token_type in ('email_verification', 'password_reset'))
);

create index auth_tokens_user_type_idx on private.auth_tokens (user_id, token_type);

create table private.auth_rate_limits (
  id bigserial primary key,
  action text not null,
  key_hash text not null,
  success boolean not null default false,
  attempted_at timestamptz not null default now()
);

create index auth_rate_limits_lookup_idx
  on private.auth_rate_limits (action, key_hash, attempted_at desc);

revoke all on all tables in schema private from public;
revoke all on all sequences in schema private from public;

-- ---------------------------------------------------------------------------
-- Local auth operations
-- ---------------------------------------------------------------------------
create or replace function private.local_register_user(
  p_user_id uuid,
  p_email text,
  p_full_name text,
  p_password_hash text,
  p_token_hash text,
  p_token_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(coalesce(p_full_name, ''));
begin
  if position('@' in v_email) <= 1 or char_length(v_email) > 320 then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if char_length(v_name) not between 1 and 160 then
    raise exception 'invalid_full_name' using errcode = '22023';
  end if;

  insert into public.users (id, email, full_name)
  values (p_user_id, v_email, v_name);

  insert into private.local_credentials (user_id, password_hash)
  values (p_user_id, p_password_hash);

  insert into private.auth_tokens (user_id, token_type, token_hash, expires_at)
  values (p_user_id, 'email_verification', p_token_hash, p_token_expires_at);

  return p_user_id;
end;
$$;

create or replace function private.local_get_login(p_email text)
returns table (
  user_id uuid,
  password_hash text,
  email_verified_at timestamptz,
  email text,
  full_name text,
  avatar_url text,
  phone text,
  locale text,
  timezone text
)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, c.password_hash, u.email_verified_at, u.email, u.full_name,
         u.avatar_url, u.phone, u.locale, u.timezone
  from public.users u
  join private.local_credentials c on c.user_id = u.id
  where u.email = lower(btrim(coalesce(p_email, '')))
  limit 1;
$$;

create or replace function private.local_create_session(
  p_user_id uuid,
  p_token_hash text,
  p_expires_at timestamptz,
  p_user_agent text default null,
  p_ip inet default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
begin
  insert into private.auth_sessions (user_id, token_hash, expires_at, user_agent, ip)
  values (p_user_id, p_token_hash, p_expires_at, left(p_user_agent, 400), p_ip)
  returning id into v_session_id;
  return v_session_id;
end;
$$;

create or replace function private.local_get_session(p_token_hash text)
returns table (
  session_id uuid,
  user_id uuid,
  email text,
  email_verified_at timestamptz,
  full_name text,
  avatar_url text,
  phone text,
  locale text,
  timezone text,
  expires_at timestamptz,
  revoked_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.user_id, u.email, u.email_verified_at, u.full_name,
         u.avatar_url, u.phone, u.locale, u.timezone, s.expires_at, s.revoked_at
  from private.auth_sessions s
  join public.users u on u.id = s.user_id
  where s.token_hash = p_token_hash
  limit 1;
$$;

create or replace function private.local_touch_session(p_token_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.auth_sessions
  set last_used_at = now()
  where token_hash = p_token_hash
    and revoked_at is null
    and expires_at > now();
$$;

create or replace function private.local_revoke_session(p_token_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.auth_sessions
  set revoked_at = now()
  where token_hash = p_token_hash
    and revoked_at is null;
$$;

create or replace function private.local_revoke_other_sessions(
  p_user_id uuid,
  p_current_token_hash text
)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.auth_sessions
  set revoked_at = now()
  where user_id = p_user_id
    and revoked_at is null
    and token_hash <> p_current_token_hash;
$$;

create or replace function private.local_list_sessions(
  p_user_id uuid,
  p_current_token_hash text
)
returns table (
  id uuid,
  user_agent text,
  ip text,
  last_used_at timestamptz,
  created_at timestamptz,
  expires_at timestamptz,
  is_current boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.user_agent, host(s.ip), s.last_used_at, s.created_at, s.expires_at,
         (s.token_hash = p_current_token_hash) as is_current
  from private.auth_sessions s
  where s.user_id = p_user_id
    and s.revoked_at is null
    and s.expires_at > now()
  order by s.last_used_at desc
  limit 25;
$$;

create or replace function private.local_consume_email_token(p_token_hash text)
returns table (user_id uuid, email text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_email text;
begin
  update private.auth_tokens t
  set consumed_at = now()
  where t.token_hash = p_token_hash
    and t.token_type = 'email_verification'
    and t.consumed_at is null
    and t.expires_at > now()
  returning t.user_id into v_user_id;

  if v_user_id is null then
    return;
  end if;

  update public.users u
  set email_verified_at = coalesce(u.email_verified_at, now()),
      updated_at = now()
  where u.id = v_user_id
  returning u.email into v_email;

  return query select v_user_id, v_email;
end;
$$;

create or replace function private.local_resend_verification(
  p_email text,
  p_token_hash text,
  p_token_expires_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  select u.id into v_user_id
  from public.users u
  join private.local_credentials c on c.user_id = u.id
  where u.email = lower(btrim(coalesce(p_email, '')))
    and u.email_verified_at is null
  limit 1;

  if v_user_id is null then
    return false;
  end if;

  update private.auth_tokens
  set consumed_at = now()
  where user_id = v_user_id
    and token_type = 'email_verification'
    and consumed_at is null;

  insert into private.auth_tokens (user_id, token_type, token_hash, expires_at)
  values (v_user_id, 'email_verification', p_token_hash, p_token_expires_at);

  return true;
end;
$$;

create or replace function private.local_request_password_reset(
  p_email text,
  p_token_hash text,
  p_token_expires_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  select u.id into v_user_id
  from public.users u
  join private.local_credentials c on c.user_id = u.id
  where u.email = lower(btrim(coalesce(p_email, '')))
    and u.email_verified_at is not null
  limit 1;

  if v_user_id is null then
    return false;
  end if;

  update private.auth_tokens
  set consumed_at = now()
  where user_id = v_user_id
    and token_type = 'password_reset'
    and consumed_at is null;

  insert into private.auth_tokens (user_id, token_type, token_hash, expires_at)
  values (v_user_id, 'password_reset', p_token_hash, p_token_expires_at);

  return true;
end;
$$;

create or replace function private.local_find_valid_reset_token(p_token_hash text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.auth_tokens t
    where t.token_hash = p_token_hash
      and t.token_type = 'password_reset'
      and t.consumed_at is null
      and t.expires_at > now()
  );
$$;

create or replace function private.local_reset_password(
  p_token_hash text,
  p_password_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  update private.auth_tokens t
  set consumed_at = now()
  where t.token_hash = p_token_hash
    and t.token_type = 'password_reset'
    and t.consumed_at is null
    and t.expires_at > now()
  returning t.user_id into v_user_id;

  if v_user_id is null then
    return null;
  end if;

  update private.local_credentials
  set password_hash = p_password_hash,
      password_updated_at = now()
  where user_id = v_user_id;

  update private.auth_sessions
  set revoked_at = now()
  where user_id = v_user_id
    and revoked_at is null;

  return v_user_id;
end;
$$;

create or replace function private.local_update_password(
  p_user_id uuid,
  p_password_hash text,
  p_current_token_hash text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.local_credentials
  set password_hash = p_password_hash,
      password_updated_at = now()
  where user_id = p_user_id;

  if not found then
    raise exception 'invalid_credentials' using errcode = 'P0001';
  end if;

  update private.auth_sessions
  set revoked_at = now()
  where user_id = p_user_id
    and revoked_at is null
    and token_hash is distinct from p_current_token_hash;
end;
$$;

create or replace function private.local_record_attempt(
  p_action text,
  p_key_hash text,
  p_success boolean
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.auth_rate_limits (action, key_hash, success)
  values (p_action, p_key_hash, p_success);
$$;

create or replace function private.local_count_failures(
  p_action text,
  p_key_hash text,
  p_window_seconds integer
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from private.auth_rate_limits
  where action = p_action
    and key_hash = p_key_hash
    and success = false
    and attempted_at > now() - make_interval(secs => p_window_seconds);
$$;

-- ---------------------------------------------------------------------------
-- Atomic onboarding: business + default roles + owner membership + subscription + audit.
-- Caller must be a verified user; the actor is derived from app.current_user_id, never
-- from a client-supplied role or user id.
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

-- Keep updated_at accurate on every table that has the column.
do $$
declare
  t text;
begin
  foreach t in array array[
    'users', 'businesses', 'roles', 'subscription_plans', 'subscriptions',
    'business_members', 'categories', 'suppliers', 'products', 'product_suppliers',
    'customers', 'sales', 'invoices', 'payments', 'expenses', 'ai_conversations'
  ]
  loop
    execute format(
      'create trigger trg_%1$s_set_updated_at before update on public.%1$I for each row execute function public.set_updated_at()',
      t
    );
  end loop;
end;
$$;
