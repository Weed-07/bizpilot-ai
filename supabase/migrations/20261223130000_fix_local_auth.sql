-- BizPilot AI — Repair local auth RPCs to match the TypeScript adapter.
--
-- Runtime mismatch:
--   * private.local_register_user(uuid, text, text, text) is expected by
--     src/lib/auth/local.ts, but only a broken legacy overload
--     (text, text, text, uuid) and the old six-argument token RPC existed.
--   * private.local_mark_user_verified(uuid) was overwritten by
--     20261223120000_local_auth_functions.sql and referenced private.users,
--     which does not exist (users live in public.users).
--
-- This migration removes obsolete verification-token helpers and recreates the
-- two RPCs with the exact signatures, search_path, and grants expected by the
-- adapter. Registration creates a verified account ready for onboarding.

begin;

-- Remove legacy/incorrect overloads and unused verification-token helpers.
drop function if exists private.local_register_user(text, text, text, uuid);
drop function if exists private.local_register_user(uuid, text, text, text, text, timestamptz);
drop function if exists private.local_consume_email_token(text);
drop function if exists private.local_resend_verification(text, text, timestamptz);
drop function if exists private.local_claim_unverified_account(text, text, text);

-- Registration is a single idempotent operation:
--   * new email -> insert a verified user + credentials
--   * existing unverified local account -> mark verified, adopt the new
--     name/password, and return it so the adapter can open a session
--   * existing verified account -> return no rows so the adapter can report
--     that the account already exists
create or replace function private.local_register_user(
  p_user_id uuid,
  p_email text,
  p_full_name text,
  p_password_hash text
)
returns table (
  user_id uuid,
  email text,
  email_verified_at timestamptz,
  full_name text,
  avatar_url text,
  phone text,
  locale text,
  timezone text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(coalesce(p_full_name, ''));
  v_user public.users%rowtype;
  v_created boolean := false;
begin
  if position('@' in v_email) <= 1 or char_length(v_email) > 320 then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if char_length(v_name) not between 1 and 160 then
    raise exception 'invalid_full_name' using errcode = '22023';
  end if;

  -- Lock any existing local account with this email.
  select u.* into v_user
  from public.users u
  join private.local_credentials c on c.user_id = u.id
  where lower(u.email) = v_email
  order by u.created_at asc
  limit 1
  for update of u;

  if v_user.id is not null then
    if v_user.email_verified_at is not null then
      return;
    end if;

    update public.users u
    set email_verified_at = now(),
        full_name = v_name,
        updated_at = now()
    where u.id = v_user.id
    returning u.* into v_user;

    update private.local_credentials c
    set password_hash = p_password_hash,
        password_updated_at = now()
    where c.user_id = v_user.id;

    return query
    select v_user.id, v_user.email, v_user.email_verified_at, v_user.full_name,
           v_user.avatar_url, v_user.phone, v_user.locale, v_user.timezone;
    return;
  end if;

  begin
    insert into public.users (id, email, full_name, email_verified_at)
    values (p_user_id, v_email, v_name, now())
    returning * into v_user;

    insert into private.local_credentials (user_id, password_hash)
    values (p_user_id, p_password_hash);

    v_created := true;
  exception when unique_violation then
    v_created := false;
  end;

  if v_created then
    return query
    select v_user.id, v_user.email, v_user.email_verified_at, v_user.full_name,
           v_user.avatar_url, v_user.phone, v_user.locale, v_user.timezone;
    return;
  end if;

  -- A concurrent request may have inserted this email, or the email belongs to
  -- a non-local account. Only unverified local accounts are claimable here.
  select u.* into v_user
  from public.users u
  join private.local_credentials c on c.user_id = u.id
  where lower(u.email) = v_email
  order by u.created_at asc
  limit 1
  for update of u;

  if v_user.id is null or v_user.email_verified_at is not null then
    return;
  end if;

  update public.users u
  set email_verified_at = now(),
      full_name = v_name,
      updated_at = now()
  where u.id = v_user.id
  returning u.* into v_user;

  update private.local_credentials c
  set password_hash = p_password_hash,
      password_updated_at = now()
  where c.user_id = v_user.id;

  return query
  select v_user.id, v_user.email, v_user.email_verified_at, v_user.full_name,
         v_user.avatar_url, v_user.phone, v_user.locale, v_user.timezone;
end;
$$;

-- Used by local sign-in so accounts created before this migration can still
-- authenticate even if they were never verified.
create or replace function private.local_mark_user_verified(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.users
  set email_verified_at = coalesce(email_verified_at, now()),
      updated_at = now()
  where id = p_user_id
    and email_verified_at is null;
$$;

-- No account should require email verification anymore.
update public.users
set email_verified_at = coalesce(email_verified_at, now()),
    updated_at = now()
where email_verified_at is null;

revoke all on function private.local_register_user(uuid, text, text, text) from public;
revoke all on function private.local_mark_user_verified(uuid) from public;
grant execute on function private.local_register_user(uuid, text, text, text) to bizpilot_app;
grant execute on function private.local_mark_user_verified(uuid) to bizpilot_app;

commit;
