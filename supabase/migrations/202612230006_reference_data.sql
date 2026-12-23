-- BizPilot AI — Stage 1 reference data.
-- No demo users, businesses, customers, or transactions are seeded.
-- These are permission definitions and an editable initial plan catalog.

insert into public.permissions (key, resource, action, description)
values
  ('business.view', 'business', 'view', 'View business profile'),
  ('business.manage', 'business', 'manage', 'Edit business profile and settings'),
  ('members.view', 'members', 'view', 'View workspace members'),
  ('members.manage', 'members', 'manage', 'Invite, update, and remove non-owner members'),
  ('roles.view', 'roles', 'view', 'View roles and permissions'),
  ('roles.manage', 'roles', 'manage', 'Create and edit custom roles'),
  ('billing.view', 'billing', 'view', 'View subscription and plan'),
  ('billing.manage', 'billing', 'manage', 'Change subscription and billing settings'),
  ('audit.view', 'audit', 'view', 'View audit logs'),
  ('categories.view', 'categories', 'view', 'View product categories'),
  ('categories.manage', 'categories', 'manage', 'Manage product categories'),
  ('suppliers.view', 'suppliers', 'view', 'View suppliers'),
  ('suppliers.manage', 'suppliers', 'manage', 'Manage suppliers'),
  ('products.view', 'products', 'view', 'View products'),
  ('products.manage', 'products', 'manage', 'Manage products'),
  ('inventory.view', 'inventory', 'view', 'View inventory movements'),
  ('inventory.manage', 'inventory', 'manage', 'Manage inventory movements'),
  ('customers.view', 'customers', 'view', 'View customers'),
  ('customers.manage', 'customers', 'manage', 'Manage customers'),
  ('sales.view', 'sales', 'view', 'View sales'),
  ('sales.manage', 'sales', 'manage', 'Create and update sales'),
  ('invoices.view', 'invoices', 'view', 'View invoices'),
  ('invoices.manage', 'invoices', 'manage', 'Manage invoices'),
  ('payments.view', 'payments', 'view', 'View payments'),
  ('payments.manage', 'payments', 'manage', 'Record and manage payments'),
  ('expenses.view', 'expenses', 'view', 'View expenses'),
  ('expenses.manage', 'expenses', 'manage', 'Manage expenses'),
  ('notifications.view', 'notifications', 'view', 'View own notifications'),
  ('notifications.manage', 'notifications', 'manage', 'Send workspace notifications'),
  ('ai.use', 'ai', 'use', 'Use the AI assistant')
on conflict (key) do update
set resource = excluded.resource,
    action = excluded.action,
    description = excluded.description;

insert into public.subscription_plans (
  code, name, description, price_monthly, price_yearly, currency, trial_days,
  limits, features, is_active, sort_order
)
values
  (
    'free', 'Free', 'For solo operators getting started with BizPilot.',
    0, 0, 'USD', 0,
    '{"max_users": 2, "max_products": 50, "max_ai_messages_per_month": 20}'::jsonb,
    '["Core business profile", "Basic team roles", "Limited AI usage"]'::jsonb,
    true, 10
  ),
  (
    'growth', 'Growth', 'For growing teams that need inventory, sales, and finance tools.',
    29, 290, 'USD', 14,
    '{"max_users": 10, "max_products": 2000, "max_ai_messages_per_month": 500}'::jsonb,
    '["All Free features", "Inventory and invoicing", "Team roles", "Higher AI limits"]'::jsonb,
    true, 20
  ),
  (
    'pro', 'Pro', 'For established businesses with larger catalogs and teams.',
    79, 790, 'USD', 14,
    '{"max_users": 50, "max_products": 25000, "max_ai_messages_per_month": 2500}'::jsonb,
    '["All Growth features", "Priority AI limits", "Audit log access", "Expanded team roles"]'::jsonb,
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
