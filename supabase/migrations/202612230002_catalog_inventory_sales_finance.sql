-- BizPilot AI — Stage 1 schema (part 2)
-- Catalog, inventory, sales, invoicing, payments, and expenses.
-- Every table below is business-owned: business_id is NOT NULL and every cross-table
-- reference uses a composite (business_id, id) FK so rows cannot point across tenants.

create type public.sale_status as enum ('draft', 'completed', 'cancelled', 'refunded');
create type public.invoice_status as enum (
  'draft', 'sent', 'partially_paid', 'paid', 'overdue', 'void'
);
create type public.payment_method as enum ('cash', 'mobile_money', 'card', 'bank_transfer', 'other');
create type public.inventory_movement_type as enum (
  'opening_balance', 'purchase', 'sale', 'return', 'adjustment', 'transfer_in', 'transfer_out'
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  parent_id uuid,
  name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint categories_name_length check (char_length(btrim(name)) between 1 and 120),
  constraint categories_not_self_parent check (parent_id is null or parent_id <> id),
  constraint categories_business_id_unique unique (business_id, id),
  constraint categories_parent_same_business_fk
    foreign key (business_id, parent_id) references public.categories (business_id, id)
    on delete restrict
);

create unique index categories_business_name_uidx on public.categories (business_id, lower(name));
create index categories_business_parent_idx on public.categories (business_id, parent_id);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  contact_name text,
  email text,
  phone text,
  address text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint suppliers_name_length check (char_length(btrim(name)) between 1 and 160),
  constraint suppliers_email_format check (email is null or (position('@' in email) > 1 and char_length(email) <= 320)),
  constraint suppliers_business_id_unique unique (business_id, id)
);

create unique index suppliers_business_name_uidx on public.suppliers (business_id, lower(name));
create index suppliers_business_active_idx on public.suppliers (business_id, is_active);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  category_id uuid,
  sku text,
  barcode text,
  name text not null,
  description text,
  unit text not null default 'unit',
  cost_price numeric(14, 2) not null default 0,
  selling_price numeric(14, 2) not null default 0,
  tax_rate numeric(5, 2) not null default 0,
  track_inventory boolean not null default true,
  reorder_level numeric(14, 3) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_name_length check (char_length(btrim(name)) between 1 and 200),
  constraint products_unit_length check (char_length(btrim(unit)) between 1 and 40),
  constraint products_cost_price_non_negative check (cost_price >= 0),
  constraint products_selling_price_non_negative check (selling_price >= 0),
  constraint products_tax_rate_range check (tax_rate between 0 and 100),
  constraint products_reorder_level_non_negative check (reorder_level >= 0),
  constraint products_business_id_unique unique (business_id, id),
  constraint products_category_same_business_fk
    foreign key (business_id, category_id) references public.categories (business_id, id)
    on delete restrict
);

create unique index products_business_sku_uidx
  on public.products (business_id, lower(sku))
  where sku is not null;
create unique index products_business_barcode_uidx
  on public.products (business_id, barcode)
  where barcode is not null;
create index products_business_name_idx on public.products (business_id, lower(name));
create index products_business_category_idx on public.products (business_id, category_id);
create index products_business_active_idx on public.products (business_id, is_active);

create table public.product_suppliers (
  business_id uuid not null references public.businesses (id) on delete cascade,
  product_id uuid not null,
  supplier_id uuid not null,
  supplier_sku text,
  cost_price numeric(14, 2),
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (product_id, supplier_id),
  constraint product_suppliers_cost_price_non_negative check (cost_price is null or cost_price >= 0),
  constraint product_suppliers_product_same_business_fk
    foreign key (business_id, product_id) references public.products (business_id, id) on delete cascade,
  constraint product_suppliers_supplier_same_business_fk
    foreign key (business_id, supplier_id) references public.suppliers (business_id, id) on delete cascade
);

create unique index product_suppliers_one_primary_uidx
  on public.product_suppliers (product_id)
  where is_primary;
create index product_suppliers_business_supplier_idx on public.product_suppliers (business_id, supplier_id);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  product_id uuid not null,
  movement_type public.inventory_movement_type not null,
  quantity numeric(14, 3) not null,
  unit_cost numeric(14, 2),
  reference_type text,
  reference_id uuid,
  notes text,
  occurred_at timestamptz not null default now(),
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint inventory_movements_quantity_positive check (quantity > 0),
  constraint inventory_movements_unit_cost_non_negative check (unit_cost is null or unit_cost >= 0),
  constraint inventory_movements_product_same_business_fk
    foreign key (business_id, product_id) references public.products (business_id, id) on delete restrict
);

create index inventory_movements_business_product_idx
  on public.inventory_movements (business_id, product_id, occurred_at desc);
create index inventory_movements_business_occurred_idx
  on public.inventory_movements (business_id, occurred_at desc);
create index inventory_movements_business_reference_idx
  on public.inventory_movements (business_id, reference_type, reference_id);
create index inventory_movements_created_by_idx on public.inventory_movements (created_by);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  email text,
  phone text,
  address text,
  city text,
  country char(2),
  tax_number text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_name_length check (char_length(btrim(name)) between 1 and 160),
  constraint customers_email_format check (email is null or (position('@' in email) > 1 and char_length(email) <= 320)),
  constraint customers_country_format check (country is null or country ~ '^[A-Z]{2}$'),
  constraint customers_business_id_unique unique (business_id, id)
);

create unique index customers_business_email_uidx
  on public.customers (business_id, lower(email))
  where email is not null;
create index customers_business_phone_idx on public.customers (business_id, phone);
create index customers_business_name_idx on public.customers (business_id, lower(name));

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid,
  sale_number text not null,
  status public.sale_status not null default 'draft',
  subtotal numeric(14, 2) not null default 0,
  discount_total numeric(14, 2) not null default 0,
  tax_total numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  notes text,
  sold_at timestamptz,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sales_sale_number_length check (char_length(btrim(sale_number)) between 1 and 60),
  constraint sales_amounts_non_negative check (
    subtotal >= 0 and discount_total >= 0 and tax_total >= 0 and total >= 0
  ),
  constraint sales_business_id_unique unique (business_id, id),
  constraint sales_business_number_unique unique (business_id, sale_number),
  constraint sales_customer_same_business_fk
    foreign key (business_id, customer_id) references public.customers (business_id, id)
    on delete restrict
);

create index sales_business_status_sold_idx on public.sales (business_id, status, sold_at desc);
create index sales_business_customer_idx on public.sales (business_id, customer_id);
create index sales_business_sold_idx on public.sales (business_id, sold_at desc);
create index sales_created_by_idx on public.sales (created_by);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  sale_id uuid not null,
  product_id uuid,
  description text not null,
  quantity numeric(14, 3) not null,
  unit_price numeric(14, 2) not null,
  discount numeric(14, 2) not null default 0,
  tax_rate numeric(5, 2) not null default 0,
  line_total numeric(14, 2) not null,
  created_at timestamptz not null default now(),
  constraint sale_items_description_length check (char_length(btrim(description)) between 1 and 300),
  constraint sale_items_quantity_positive check (quantity > 0),
  constraint sale_items_unit_price_non_negative check (unit_price >= 0),
  constraint sale_items_discount_non_negative check (discount >= 0),
  constraint sale_items_tax_rate_range check (tax_rate between 0 and 100),
  constraint sale_items_line_total_non_negative check (line_total >= 0),
  constraint sale_items_sale_same_business_fk
    foreign key (business_id, sale_id) references public.sales (business_id, id) on delete cascade,
  constraint sale_items_product_same_business_fk
    foreign key (business_id, product_id) references public.products (business_id, id) on delete restrict
);

create index sale_items_business_sale_idx on public.sale_items (business_id, sale_id);
create index sale_items_business_product_idx on public.sale_items (business_id, product_id);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  sale_id uuid,
  customer_id uuid not null,
  invoice_number text not null,
  status public.invoice_status not null default 'draft',
  issue_date date not null default current_date,
  due_date date not null,
  currency char(3) not null,
  subtotal numeric(14, 2) not null default 0,
  tax_total numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  notes text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint invoices_invoice_number_length check (char_length(btrim(invoice_number)) between 1 and 60),
  constraint invoices_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint invoices_due_after_issue check (due_date >= issue_date),
  constraint invoices_amounts_non_negative check (subtotal >= 0 and tax_total >= 0 and total >= 0),
  constraint invoices_business_id_unique unique (business_id, id),
  constraint invoices_business_number_unique unique (business_id, invoice_number),
  constraint invoices_sale_same_business_fk
    foreign key (business_id, sale_id) references public.sales (business_id, id) on delete restrict,
  constraint invoices_customer_same_business_fk
    foreign key (business_id, customer_id) references public.customers (business_id, id) on delete restrict
);

create index invoices_business_status_due_idx on public.invoices (business_id, status, due_date);
create index invoices_business_customer_idx on public.invoices (business_id, customer_id);
create index invoices_business_sale_idx on public.invoices (business_id, sale_id);
create index invoices_created_by_idx on public.invoices (created_by);

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  invoice_id uuid not null,
  product_id uuid,
  description text not null,
  quantity numeric(14, 3) not null,
  unit_price numeric(14, 2) not null,
  tax_rate numeric(5, 2) not null default 0,
  line_total numeric(14, 2) not null,
  created_at timestamptz not null default now(),
  constraint invoice_items_description_length check (char_length(btrim(description)) between 1 and 300),
  constraint invoice_items_quantity_positive check (quantity > 0),
  constraint invoice_items_unit_price_non_negative check (unit_price >= 0),
  constraint invoice_items_tax_rate_range check (tax_rate between 0 and 100),
  constraint invoice_items_line_total_non_negative check (line_total >= 0),
  constraint invoice_items_invoice_same_business_fk
    foreign key (business_id, invoice_id) references public.invoices (business_id, id) on delete cascade,
  constraint invoice_items_product_same_business_fk
    foreign key (business_id, product_id) references public.products (business_id, id) on delete restrict
);

create index invoice_items_business_invoice_idx on public.invoice_items (business_id, invoice_id);
create index invoice_items_business_product_idx on public.invoice_items (business_id, product_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  invoice_id uuid,
  sale_id uuid,
  customer_id uuid,
  amount numeric(14, 2) not null,
  currency char(3) not null,
  method public.payment_method not null,
  reference text,
  notes text,
  paid_at timestamptz not null default now(),
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payments_amount_positive check (amount > 0),
  constraint payments_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint payments_has_target check (invoice_id is not null or sale_id is not null),
  constraint payments_invoice_same_business_fk
    foreign key (business_id, invoice_id) references public.invoices (business_id, id) on delete restrict,
  constraint payments_sale_same_business_fk
    foreign key (business_id, sale_id) references public.sales (business_id, id) on delete restrict,
  constraint payments_customer_same_business_fk
    foreign key (business_id, customer_id) references public.customers (business_id, id) on delete restrict
);

create index payments_business_invoice_idx on public.payments (business_id, invoice_id);
create index payments_business_sale_idx on public.payments (business_id, sale_id);
create index payments_business_paid_idx on public.payments (business_id, paid_at desc);
create index payments_created_by_idx on public.payments (created_by);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  supplier_id uuid,
  category text not null,
  description text not null,
  amount numeric(14, 2) not null,
  currency char(3) not null,
  paid_at timestamptz not null default now(),
  payment_method public.payment_method not null default 'cash',
  reference text,
  notes text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expenses_category_length check (char_length(btrim(category)) between 1 and 80),
  constraint expenses_description_length check (char_length(btrim(description)) between 1 and 300),
  constraint expenses_amount_positive check (amount > 0),
  constraint expenses_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint expenses_supplier_same_business_fk
    foreign key (business_id, supplier_id) references public.suppliers (business_id, id) on delete restrict
);

create index expenses_business_paid_idx on public.expenses (business_id, paid_at desc);
create index expenses_business_category_idx on public.expenses (business_id, category);
create index expenses_business_supplier_idx on public.expenses (business_id, supplier_id);
create index expenses_created_by_idx on public.expenses (created_by);
