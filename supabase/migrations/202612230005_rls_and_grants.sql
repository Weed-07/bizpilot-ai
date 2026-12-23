-- BizPilot AI — Stage 1 Row Level Security and least-privilege grants.
-- The application role must be a non-owner role without BYPASSRLS (bizpilot_app).
-- All tenant access requires app.current_user_id to be set inside the transaction.

alter table public.users enable row level security;
alter table public.permissions enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.businesses enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.business_members enable row level security;
alter table public.subscriptions enable row level security;
alter table public.categories enable row level security;
alter table public.suppliers enable row level security;
alter table public.products enable row level security;
alter table public.product_suppliers enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.customers enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.payments enable row level security;
alter table public.expenses enable row level security;
alter table public.notifications enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.audit_logs enable row level security;

-- Remove permissive defaults (including Supabase's anon/authenticated grants if present).
revoke all on all tables in schema public from public;
revoke all on all functions in schema public from public;
revoke all on all tables in schema private from public;
revoke all on all sequences in schema private from public;
revoke all on all functions in schema private from public;
revoke create on schema public from public;
revoke create on schema private from public;

do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role']
  loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema public from %I', r);
      execute format('revoke all on all sequences in schema public from %I', r);
      execute format('revoke all on all functions in schema public from %I', r);
      execute format('revoke all on all tables in schema private from %I', r);
      execute format('revoke all on all functions in schema private from %I', r);
    end if;
  end loop;
end;
$$;

-- Application role grants
grant usage on schema public to bizpilot_app;
grant usage on schema private to bizpilot_app;

grant select on public.permissions, public.subscription_plans to bizpilot_app;

grant select on public.users to bizpilot_app;
grant update (full_name, avatar_url, phone, locale, timezone, updated_at)
  on public.users to bizpilot_app;

grant select, update on public.businesses to bizpilot_app;
grant select, update on public.subscriptions to bizpilot_app;

grant select, insert, update, delete on
  public.business_members,
  public.roles,
  public.role_permissions,
  public.categories,
  public.suppliers,
  public.products,
  public.product_suppliers,
  public.inventory_movements,
  public.customers,
  public.sales,
  public.sale_items,
  public.invoices,
  public.invoice_items,
  public.payments,
  public.expenses,
  public.notifications,
  public.ai_conversations
to bizpilot_app;

grant select, insert on public.ai_messages to bizpilot_app;
grant select on public.audit_logs to bizpilot_app;

-- Functions: execute only through the application role.
grant execute on function public.current_user_id() to bizpilot_app;
grant execute on function public.is_business_member(uuid) to bizpilot_app;
grant execute on function public.has_business_permission(uuid, text) to bizpilot_app;
grant execute on function public.shares_business_with(uuid) to bizpilot_app;
grant execute on function public.ensure_current_user(text, text, boolean) to bizpilot_app;
grant execute on function public.create_business_workspace(
  text, public.business_category, public.business_size, text, text, text, text, text,
  text, text, text, text, text, uuid, uuid
) to bizpilot_app;
grant execute on function public.set_updated_at() to bizpilot_app;

grant execute on function private.local_register_user(uuid, text, text, text, text, timestamptz) to bizpilot_app;
grant execute on function private.local_get_login(text) to bizpilot_app;
grant execute on function private.local_create_session(uuid, text, timestamptz, text, inet) to bizpilot_app;
grant execute on function private.local_get_session(text) to bizpilot_app;
grant execute on function private.local_touch_session(text) to bizpilot_app;
grant execute on function private.local_revoke_session(text) to bizpilot_app;
grant execute on function private.local_revoke_other_sessions(uuid, text) to bizpilot_app;
grant execute on function private.local_list_sessions(uuid, text) to bizpilot_app;
grant execute on function private.local_consume_email_token(text) to bizpilot_app;
grant execute on function private.local_resend_verification(text, text, timestamptz) to bizpilot_app;
grant execute on function private.local_request_password_reset(text, text, timestamptz) to bizpilot_app;
grant execute on function private.local_find_valid_reset_token(text) to bizpilot_app;
grant execute on function private.local_reset_password(text, text) to bizpilot_app;
grant execute on function private.local_update_password(uuid, text, text) to bizpilot_app;
grant execute on function private.local_record_attempt(text, text, boolean) to bizpilot_app;
grant execute on function private.local_count_failures(text, text, integer) to bizpilot_app;

-- ---------------------------------------------------------------------------
-- Global reference tables: readable by any authenticated app user, never writable.
-- ---------------------------------------------------------------------------
create policy permissions_select_authenticated
  on public.permissions for select to bizpilot_app
  using (public.current_user_id() is not null);

create policy subscription_plans_select_authenticated
  on public.subscription_plans for select to bizpilot_app
  using (public.current_user_id() is not null);

-- ---------------------------------------------------------------------------
-- Identity profile
-- ---------------------------------------------------------------------------
create policy users_select_self_or_teammate
  on public.users for select to bizpilot_app
  using (id = public.current_user_id() or public.shares_business_with(id));

create policy users_update_self
  on public.users for update to bizpilot_app
  using (id = public.current_user_id())
  with check (id = public.current_user_id());

-- ---------------------------------------------------------------------------
-- Tenant root
-- ---------------------------------------------------------------------------
create policy businesses_select_member
  on public.businesses for select to bizpilot_app
  using (public.is_business_member(id));

create policy businesses_update_manager
  on public.businesses for update to bizpilot_app
  using (public.has_business_permission(id, 'business.manage'))
  with check (public.has_business_permission(id, 'business.manage'));

-- ---------------------------------------------------------------------------
-- Membership and RBAC. Direct writes can never create or alter the owner row;
-- ownership is created by create_business_workspace().
-- ---------------------------------------------------------------------------
create policy business_members_select_own_or_member
  on public.business_members for select to bizpilot_app
  using (user_id = public.current_user_id() or public.is_business_member(business_id));

create policy business_members_insert_by_manager
  on public.business_members for insert to bizpilot_app
  with check (
    public.has_business_permission(business_id, 'members.manage') and not is_owner
  );

create policy business_members_update_by_manager
  on public.business_members for update to bizpilot_app
  using (
    public.has_business_permission(business_id, 'members.manage') and not is_owner
  )
  with check (
    public.has_business_permission(business_id, 'members.manage') and not is_owner
  );

create policy business_members_delete_by_manager
  on public.business_members for delete to bizpilot_app
  using (
    public.has_business_permission(business_id, 'members.manage') and not is_owner
  );

create policy roles_select_member
  on public.roles for select to bizpilot_app
  using (public.is_business_member(business_id));

create policy roles_insert_by_manager
  on public.roles for insert to bizpilot_app
  with check (
    public.has_business_permission(business_id, 'roles.manage') and not is_system
  );

create policy roles_update_custom_by_manager
  on public.roles for update to bizpilot_app
  using (
    public.has_business_permission(business_id, 'roles.manage') and not is_system
  )
  with check (
    public.has_business_permission(business_id, 'roles.manage') and not is_system
  );

create policy roles_delete_custom_by_manager
  on public.roles for delete to bizpilot_app
  using (
    public.has_business_permission(business_id, 'roles.manage') and not is_system
  );

create policy role_permissions_select_member
  on public.role_permissions for select to bizpilot_app
  using (public.is_business_member(business_id));

create policy role_permissions_insert_non_owner_role
  on public.role_permissions for insert to bizpilot_app
  with check (
    public.has_business_permission(business_id, 'roles.manage')
    and exists (
      select 1 from public.roles r
      where r.id = role_permissions.role_id
        and r.business_id = role_permissions.business_id
        and r.key <> 'owner'
        and not r.is_system
    )
  );

create policy role_permissions_update_non_owner_role
  on public.role_permissions for update to bizpilot_app
  using (
    public.has_business_permission(business_id, 'roles.manage')
    and exists (
      select 1 from public.roles r
      where r.id = role_permissions.role_id
        and r.business_id = role_permissions.business_id
        and r.key <> 'owner'
        and not r.is_system
    )
  )
  with check (
    public.has_business_permission(business_id, 'roles.manage')
    and exists (
      select 1 from public.roles r
      where r.id = role_permissions.role_id
        and r.business_id = role_permissions.business_id
        and r.key <> 'owner'
        and not r.is_system
    )
  );

create policy role_permissions_delete_non_owner_role
  on public.role_permissions for delete to bizpilot_app
  using (
    public.has_business_permission(business_id, 'roles.manage')
    and exists (
      select 1 from public.roles r
      where r.id = role_permissions.role_id
        and r.business_id = role_permissions.business_id
        and r.key <> 'owner'
        and not r.is_system
    )
  );

-- ---------------------------------------------------------------------------
-- Billing
-- ---------------------------------------------------------------------------
create policy subscriptions_select_billing_viewer
  on public.subscriptions for select to bizpilot_app
  using (public.has_business_permission(business_id, 'billing.view'));

create policy subscriptions_update_billing_manager
  on public.subscriptions for update to bizpilot_app
  using (public.has_business_permission(business_id, 'billing.manage'))
  with check (public.has_business_permission(business_id, 'billing.manage'));

-- ---------------------------------------------------------------------------
-- Operational tables (Stage 2 features read/write these through the same RLS).
-- ---------------------------------------------------------------------------
create policy categories_select on public.categories for select to bizpilot_app
  using (public.has_business_permission(business_id, 'categories.view'));
create policy categories_insert on public.categories for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'categories.manage'));
create policy categories_update on public.categories for update to bizpilot_app
  using (public.has_business_permission(business_id, 'categories.manage'))
  with check (public.has_business_permission(business_id, 'categories.manage'));
create policy categories_delete on public.categories for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'categories.manage'));

create policy suppliers_select on public.suppliers for select to bizpilot_app
  using (public.has_business_permission(business_id, 'suppliers.view'));
create policy suppliers_insert on public.suppliers for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'suppliers.manage'));
create policy suppliers_update on public.suppliers for update to bizpilot_app
  using (public.has_business_permission(business_id, 'suppliers.manage'))
  with check (public.has_business_permission(business_id, 'suppliers.manage'));
create policy suppliers_delete on public.suppliers for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'suppliers.manage'));

create policy products_select on public.products for select to bizpilot_app
  using (public.has_business_permission(business_id, 'products.view'));
create policy products_insert on public.products for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'products.manage'));
create policy products_update on public.products for update to bizpilot_app
  using (public.has_business_permission(business_id, 'products.manage'))
  with check (public.has_business_permission(business_id, 'products.manage'));
create policy products_delete on public.products for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'products.manage'));

create policy product_suppliers_select on public.product_suppliers for select to bizpilot_app
  using (public.has_business_permission(business_id, 'products.view'));
create policy product_suppliers_insert on public.product_suppliers for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'products.manage'));
create policy product_suppliers_update on public.product_suppliers for update to bizpilot_app
  using (public.has_business_permission(business_id, 'products.manage'))
  with check (public.has_business_permission(business_id, 'products.manage'));
create policy product_suppliers_delete on public.product_suppliers for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'products.manage'));

create policy inventory_movements_select on public.inventory_movements for select to bizpilot_app
  using (public.has_business_permission(business_id, 'inventory.view'));
create policy inventory_movements_insert on public.inventory_movements for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'inventory.manage'));
create policy inventory_movements_update on public.inventory_movements for update to bizpilot_app
  using (public.has_business_permission(business_id, 'inventory.manage'))
  with check (public.has_business_permission(business_id, 'inventory.manage'));
create policy inventory_movements_delete on public.inventory_movements for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'inventory.manage'));

create policy customers_select on public.customers for select to bizpilot_app
  using (public.has_business_permission(business_id, 'customers.view'));
create policy customers_insert on public.customers for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'customers.manage'));
create policy customers_update on public.customers for update to bizpilot_app
  using (public.has_business_permission(business_id, 'customers.manage'))
  with check (public.has_business_permission(business_id, 'customers.manage'));
create policy customers_delete on public.customers for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'customers.manage'));

create policy sales_select on public.sales for select to bizpilot_app
  using (public.has_business_permission(business_id, 'sales.view'));
create policy sales_insert on public.sales for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'sales.manage'));
create policy sales_update on public.sales for update to bizpilot_app
  using (public.has_business_permission(business_id, 'sales.manage'))
  with check (public.has_business_permission(business_id, 'sales.manage'));
create policy sales_delete on public.sales for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'sales.manage'));

create policy sale_items_select on public.sale_items for select to bizpilot_app
  using (public.has_business_permission(business_id, 'sales.view'));
create policy sale_items_insert on public.sale_items for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'sales.manage'));
create policy sale_items_update on public.sale_items for update to bizpilot_app
  using (public.has_business_permission(business_id, 'sales.manage'))
  with check (public.has_business_permission(business_id, 'sales.manage'));
create policy sale_items_delete on public.sale_items for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'sales.manage'));

create policy invoices_select on public.invoices for select to bizpilot_app
  using (public.has_business_permission(business_id, 'invoices.view'));
create policy invoices_insert on public.invoices for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'invoices.manage'));
create policy invoices_update on public.invoices for update to bizpilot_app
  using (public.has_business_permission(business_id, 'invoices.manage'))
  with check (public.has_business_permission(business_id, 'invoices.manage'));
create policy invoices_delete on public.invoices for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'invoices.manage'));

create policy invoice_items_select on public.invoice_items for select to bizpilot_app
  using (public.has_business_permission(business_id, 'invoices.view'));
create policy invoice_items_insert on public.invoice_items for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'invoices.manage'));
create policy invoice_items_update on public.invoice_items for update to bizpilot_app
  using (public.has_business_permission(business_id, 'invoices.manage'))
  with check (public.has_business_permission(business_id, 'invoices.manage'));
create policy invoice_items_delete on public.invoice_items for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'invoices.manage'));

create policy payments_select on public.payments for select to bizpilot_app
  using (public.has_business_permission(business_id, 'payments.view'));
create policy payments_insert on public.payments for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'payments.manage'));
create policy payments_update on public.payments for update to bizpilot_app
  using (public.has_business_permission(business_id, 'payments.manage'))
  with check (public.has_business_permission(business_id, 'payments.manage'));
create policy payments_delete on public.payments for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'payments.manage'));

create policy expenses_select on public.expenses for select to bizpilot_app
  using (public.has_business_permission(business_id, 'expenses.view'));
create policy expenses_insert on public.expenses for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'expenses.manage'));
create policy expenses_update on public.expenses for update to bizpilot_app
  using (public.has_business_permission(business_id, 'expenses.manage'))
  with check (public.has_business_permission(business_id, 'expenses.manage'));
create policy expenses_delete on public.expenses for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'expenses.manage'));

-- ---------------------------------------------------------------------------
-- Notifications (per-user inbox inside a tenant)
-- ---------------------------------------------------------------------------
create policy notifications_select_own
  on public.notifications for select to bizpilot_app
  using (user_id = public.current_user_id() and public.is_business_member(business_id));

create policy notifications_insert_by_manager
  on public.notifications for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'notifications.manage'));

create policy notifications_update_own
  on public.notifications for update to bizpilot_app
  using (user_id = public.current_user_id() and public.is_business_member(business_id))
  with check (user_id = public.current_user_id() and public.is_business_member(business_id));

create policy notifications_delete_own
  on public.notifications for delete to bizpilot_app
  using (user_id = public.current_user_id() and public.is_business_member(business_id));

-- ---------------------------------------------------------------------------
-- AI conversations: private to the creating user inside the tenant.
-- ---------------------------------------------------------------------------
create policy ai_conversations_select_own
  on public.ai_conversations for select to bizpilot_app
  using (
    user_id = public.current_user_id()
    and public.has_business_permission(business_id, 'ai.use')
  );

create policy ai_conversations_insert_own
  on public.ai_conversations for insert to bizpilot_app
  with check (
    user_id = public.current_user_id()
    and public.has_business_permission(business_id, 'ai.use')
  );

create policy ai_conversations_update_own
  on public.ai_conversations for update to bizpilot_app
  using (
    user_id = public.current_user_id()
    and public.has_business_permission(business_id, 'ai.use')
  )
  with check (
    user_id = public.current_user_id()
    and public.has_business_permission(business_id, 'ai.use')
  );

create policy ai_conversations_delete_own
  on public.ai_conversations for delete to bizpilot_app
  using (
    user_id = public.current_user_id()
    and public.has_business_permission(business_id, 'ai.use')
  );

create policy ai_messages_select_own_conversation
  on public.ai_messages for select to bizpilot_app
  using (
    public.has_business_permission(business_id, 'ai.use')
    and exists (
      select 1 from public.ai_conversations c
      where c.id = ai_messages.conversation_id
        and c.business_id = ai_messages.business_id
        and c.user_id = public.current_user_id()
    )
  );

create policy ai_messages_insert_own_conversation
  on public.ai_messages for insert to bizpilot_app
  with check (
    public.has_business_permission(business_id, 'ai.use')
    and exists (
      select 1 from public.ai_conversations c
      where c.id = ai_messages.conversation_id
        and c.business_id = ai_messages.business_id
        and c.user_id = public.current_user_id()
    )
  );

-- ---------------------------------------------------------------------------
-- Audit logs: append-only, tenant-scoped, no client writes.
-- ---------------------------------------------------------------------------
create policy audit_logs_select_auditor
  on public.audit_logs for select to bizpilot_app
  using (public.has_business_permission(business_id, 'audit.view'));
