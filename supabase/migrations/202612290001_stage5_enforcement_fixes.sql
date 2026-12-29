-- BizPilot AI — Stage 5 follow-up
-- 1. Include all unpaid invoice statuses (pending, sent, partially_paid, overdue)
--    in overdue invoice notifications (previously partially_paid / sent past-due
--    invoices with an open balance were skipped).
-- 2. Enforce subscription_plans.limits.max_products at the database layer as well
--    as in server actions, matching staff seat and AI message quotas.

-- ---------------------------------------------------------------------------
-- 1. Overdue invoice notification sync: cover all unpaid statuses with balance
-- ---------------------------------------------------------------------------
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
      and i.status in ('pending', 'sent', 'partially_paid', 'overdue')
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

revoke all on function public.sync_overdue_invoice_notifications(uuid) from public;
grant execute on function public.sync_overdue_invoice_notifications(uuid) to bizpilot_app;

-- ---------------------------------------------------------------------------
-- 2. Product plan limit trigger (max_products > 0 is a hard cap; 0 = unlimited)
-- ---------------------------------------------------------------------------
create or replace function public.enforce_product_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_count integer;
begin
  v_limit := public.get_plan_limit(new.business_id, 'max_products');
  if v_limit <= 0 then
    return new;
  end if;

  -- Serialize concurrent product inserts per business so two parallel requests
  -- cannot both pass the count check and exceed the plan limit.
  perform 1 from public.businesses where id = new.business_id for update;

  select count(*) into v_count
  from public.products p
  where p.business_id = new.business_id;

  if v_count >= v_limit then
    raise exception 'product_plan_limit' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_products_enforce_plan_limit on public.products;
create trigger trg_products_enforce_plan_limit
  before insert on public.products
  for each row execute function public.enforce_product_plan_limit();

-- ---------------------------------------------------------------------------
-- 3. Allow active business members to read their workspace subscription row
--    so server-side plan checks (getEffectivePlan for AI quota/feature checks,
--    team seat limits, and inventory intelligence gates) work for roles without
--    billing.view (e.g. Manager, Accountant, Sales Staff). Billing amounts and
--    history stay restricted via billing_records RLS (billing.view), and plan
--    changes stay restricted via billing.manage (subscriptions_update_*).
-- ---------------------------------------------------------------------------
drop policy if exists subscriptions_select_member on public.subscriptions;
create policy subscriptions_select_member on public.subscriptions
  for select to bizpilot_app
  using (
    public.is_business_member(business_id)
    or public.is_platform_admin()
  );
