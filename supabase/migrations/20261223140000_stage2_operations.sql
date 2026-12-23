-- BizPilot AI — Stage 2 operational modules
-- Sales, inventory, suppliers/purchases, CRM interactions, tasks, and audit writes.
-- Every new table is tenant-owned (business_id NOT NULL + same-tenant composite FKs)
-- and protected by RLS using the Stage 1 permission helpers.

begin;

-- ---------------------------------------------------------------------------
-- Business-level payment method configuration (configurable per business)
-- ---------------------------------------------------------------------------
alter table public.businesses
  add column if not exists enabled_payment_methods public.payment_method[] not null
  default array[
    'cash', 'mobile_money', 'bank_transfer', 'card', 'other'
  ]::public.payment_method[];

alter table public.businesses
  drop constraint if exists businesses_enabled_payment_methods_check;
alter table public.businesses
  add constraint businesses_enabled_payment_methods_check check (
    cardinality(enabled_payment_methods) > 0
    and enabled_payment_methods <@ array[
      'cash', 'mobile_money', 'bank_transfer', 'card', 'other'
    ]::public.payment_method[]
  );

-- ---------------------------------------------------------------------------
-- Products: current stock quantity + image, inventory movement direction
-- ---------------------------------------------------------------------------
alter table public.products
  add column if not exists quantity numeric(14, 3) not null default 0;
alter table public.products
  add column if not exists image_url text;

alter table public.products
  drop constraint if exists products_quantity_non_negative;
alter table public.products
  add constraint products_quantity_non_negative check (quantity >= 0);
alter table public.products
  drop constraint if exists products_image_url_length;
alter table public.products
  add constraint products_image_url_length check (
    image_url is null or char_length(image_url) <= 2048
  );

create index if not exists products_business_low_stock_idx
  on public.products (business_id, quantity, reorder_level)
  where is_active and track_inventory;

-- quantity stays positive; sign stores whether the movement increases (+1) or
-- decreases (-1) the product's stock.
alter table public.inventory_movements
  add column if not exists sign smallint not null default 1;

alter table public.inventory_movements
  drop constraint if exists inventory_movements_sign_check;
alter table public.inventory_movements
  add constraint inventory_movements_sign_check check (sign in (-1, 1));

-- ---------------------------------------------------------------------------
-- Customers: reference code + interaction history
-- ---------------------------------------------------------------------------
alter table public.customers
  add column if not exists customer_reference text;

alter table public.customers
  drop constraint if exists customers_reference_length;
alter table public.customers
  add constraint customers_reference_length check (
    customer_reference is null or char_length(btrim(customer_reference)) between 1 and 60
  );

create unique index if not exists customers_business_reference_uidx
  on public.customers (business_id, lower(customer_reference))
  where customer_reference is not null;

create table if not exists public.customer_interactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null,
  interaction_type text not null default 'note',
  subject text,
  notes text not null,
  occurred_at timestamptz not null default now(),
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint customer_interactions_type_check check (
    interaction_type in ('call', 'email', 'meeting', 'note', 'follow_up', 'other')
  ),
  constraint customer_interactions_subject_length check (
    subject is null or char_length(btrim(subject)) <= 160
  ),
  constraint customer_interactions_notes_length check (
    char_length(btrim(notes)) between 1 and 2000
  ),
  constraint customer_interactions_customer_same_business_fk
    foreign key (business_id, customer_id) references public.customers (business_id, id)
    on delete cascade
);

create index if not exists customer_interactions_business_customer_idx
  on public.customer_interactions (business_id, customer_id, occurred_at desc);

-- ---------------------------------------------------------------------------
-- Sales: idempotency key prevents duplicate submissions
-- ---------------------------------------------------------------------------
alter table public.sales
  add column if not exists idempotency_key uuid;
alter table public.sales
  add column if not exists void_reason text;

alter table public.sales
  drop constraint if exists sales_void_reason_length;
alter table public.sales
  add constraint sales_void_reason_length check (
    void_reason is null or char_length(btrim(void_reason)) <= 500
  );

create unique index if not exists sales_business_idempotency_uidx
  on public.sales (business_id, idempotency_key)
  where idempotency_key is not null;

-- ---------------------------------------------------------------------------
-- Stock purchases from suppliers
-- ---------------------------------------------------------------------------
create table if not exists public.stock_purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  supplier_id uuid,
  reference text,
  total numeric(14, 2) not null default 0,
  notes text,
  purchased_at timestamptz not null default now(),
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stock_purchases_total_non_negative check (total >= 0),
  constraint stock_purchases_reference_length check (
    reference is null or char_length(btrim(reference)) <= 80
  ),
  constraint stock_purchases_notes_length check (
    notes is null or char_length(btrim(notes)) <= 1000
  ),
  constraint stock_purchases_business_id_unique unique (business_id, id),
  constraint stock_purchases_supplier_same_business_fk
    foreign key (business_id, supplier_id) references public.suppliers (business_id, id)
    on delete restrict
);

create index if not exists stock_purchases_business_purchased_idx
  on public.stock_purchases (business_id, purchased_at desc);

create table if not exists public.stock_purchase_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  purchase_id uuid not null,
  product_id uuid not null,
  quantity numeric(14, 3) not null,
  unit_cost numeric(14, 2) not null,
  line_total numeric(14, 2) not null,
  created_at timestamptz not null default now(),
  constraint stock_purchase_items_quantity_positive check (quantity > 0),
  constraint stock_purchase_items_unit_cost_non_negative check (unit_cost >= 0),
  constraint stock_purchase_items_line_total_non_negative check (line_total >= 0),
  constraint stock_purchase_items_purchase_same_business_fk
    foreign key (business_id, purchase_id) references public.stock_purchases (business_id, id)
    on delete cascade,
  constraint stock_purchase_items_product_same_business_fk
    foreign key (business_id, product_id) references public.products (business_id, id)
    on delete restrict
);

create index if not exists stock_purchase_items_business_purchase_idx
  on public.stock_purchase_items (business_id, purchase_id);
create index if not exists stock_purchase_items_business_product_idx
  on public.stock_purchase_items (business_id, product_id);

-- ---------------------------------------------------------------------------
-- Pending business tasks / alerts
-- ---------------------------------------------------------------------------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  title text not null,
  description text,
  due_date date,
  priority text not null default 'normal',
  status text not null default 'pending',
  completed_at timestamptz,
  completed_by uuid references public.users (id) on delete set null,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_title_length check (char_length(btrim(title)) between 1 and 200),
  constraint tasks_description_length check (
    description is null or char_length(btrim(description)) <= 2000
  ),
  constraint tasks_priority_check check (priority in ('low', 'normal', 'high')),
  constraint tasks_status_check check (status in ('pending', 'completed')),
  constraint tasks_business_id_unique unique (business_id, id)
);

create index if not exists tasks_business_status_due_idx
  on public.tasks (business_id, status, due_date nulls last);

drop trigger if exists trg_stock_purchases_set_updated_at on public.stock_purchases;
create trigger trg_stock_purchases_set_updated_at
  before update on public.stock_purchases
  for each row execute function public.set_updated_at();

drop trigger if exists trg_tasks_set_updated_at on public.tasks;
create trigger trg_tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS + grants for new tenant-owned tables
-- ---------------------------------------------------------------------------
alter table public.customer_interactions enable row level security;
alter table public.stock_purchases enable row level security;
alter table public.stock_purchase_items enable row level security;
alter table public.tasks enable row level security;

grant select, insert, update, delete on
  public.customer_interactions,
  public.stock_purchases,
  public.stock_purchase_items,
  public.tasks
to bizpilot_app;

grant insert on public.audit_logs to bizpilot_app;

create policy customer_interactions_select on public.customer_interactions
  for select to bizpilot_app
  using (public.has_business_permission(business_id, 'customers.view'));
create policy customer_interactions_insert on public.customer_interactions
  for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'customers.manage'));
create policy customer_interactions_update on public.customer_interactions
  for update to bizpilot_app
  using (public.has_business_permission(business_id, 'customers.manage'))
  with check (public.has_business_permission(business_id, 'customers.manage'));
create policy customer_interactions_delete on public.customer_interactions
  for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'customers.manage'));

create policy stock_purchases_select on public.stock_purchases
  for select to bizpilot_app
  using (public.has_business_permission(business_id, 'inventory.view'));
create policy stock_purchases_insert on public.stock_purchases
  for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'inventory.manage'));
create policy stock_purchases_update on public.stock_purchases
  for update to bizpilot_app
  using (public.has_business_permission(business_id, 'inventory.manage'))
  with check (public.has_business_permission(business_id, 'inventory.manage'));
create policy stock_purchases_delete on public.stock_purchases
  for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'inventory.manage'));

create policy stock_purchase_items_select on public.stock_purchase_items
  for select to bizpilot_app
  using (public.has_business_permission(business_id, 'inventory.view'));
create policy stock_purchase_items_insert on public.stock_purchase_items
  for insert to bizpilot_app
  with check (public.has_business_permission(business_id, 'inventory.manage'));
create policy stock_purchase_items_update on public.stock_purchase_items
  for update to bizpilot_app
  using (public.has_business_permission(business_id, 'inventory.manage'))
  with check (public.has_business_permission(business_id, 'inventory.manage'));
create policy stock_purchase_items_delete on public.stock_purchase_items
  for delete to bizpilot_app
  using (public.has_business_permission(business_id, 'inventory.manage'));

create policy tasks_select_member on public.tasks
  for select to bizpilot_app
  using (public.is_business_member(business_id));
create policy tasks_insert_member on public.tasks
  for insert to bizpilot_app
  with check (
    public.is_business_member(business_id)
    and created_by = public.current_user_id()
  );
create policy tasks_update_member on public.tasks
  for update to bizpilot_app
  using (public.is_business_member(business_id))
  with check (public.is_business_member(business_id));
create policy tasks_delete_member on public.tasks
  for delete to bizpilot_app
  using (public.is_business_member(business_id));

-- Audit logs remain append-only: INSERT is allowed for the acting member, while
-- UPDATE/DELETE grants and policies are intentionally absent.
create policy audit_logs_insert_member on public.audit_logs
  for insert to bizpilot_app
  with check (
    actor_user_id = public.current_user_id()
    and public.is_business_member(business_id)
  );

commit;
