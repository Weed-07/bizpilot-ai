# BizPilot AI — Stage 2

BizPilot AI is a multi-tenant business operations workspace built on Next.js 15, React 19, TypeScript, Tailwind CSS, and PostgreSQL with Row Level Security.

Stage 1 delivered the secure foundation: branded responsive shell, tenant-isolated SQL schema + RLS, authentication/account recovery, and atomic onboarding. Stage 2 adds real database-backed operations:

- **Dashboard & analytics:** 8 live KPI cards, Recharts visuals (sales performance, six-month revenue trend, expenses vs revenue, best sellers, sales by category), recent transactions, alerts (low stock, unpaid invoices, recent orders, unusual sales movement, pending tasks), timezone-aware date filters (today, yesterday, last 7/30 days, this month, custom), and business tasks.
- **Sales:** multi-item sales with server-calculated totals/tax/discounts, configurable payment methods, unique references, idempotency keys, atomic stock decrement + movement records, printable receipt, searchable/filterable history, and permission-gated edit/void with stock reconciliation and append-only audit logs.
- **Inventory:** product CRUD/archive/delete with image upload, categories, suppliers, stock purchases, movement history, stock adjustment alerts, and read-only inventory intelligence (restock suggestions, fast movers, declining demand, overstock, projected future needs) exposed via UI and `GET /api/businesses/[businessId]/inventory/intelligence`.
- **CRM:** customer profiles with contacts, reference code, registration date, purchase history, outstanding balances, notes, interactions, segmentation, and CSV export (`GET /api/businesses/[businessId]/customers/export`).

No demo users, businesses, products, customers, or transactions are seeded.

## Stack

- Next.js 15 (App Router) + React 19 + TypeScript
- Tailwind CSS with a navy/brand design system
- PostgreSQL via `postgres` (server-only), Supabase-compatible SQL schema + RLS
- Supabase Auth **or** a built-in secure local auth adapter
- Zod validation on every server action

## Security architecture

- **Tenant isolation:** every business-owned table has a `business_id NOT NULL` foreign key and RLS policies that check active membership. Same-tenant composite foreign keys prevent cross-tenant references.
- **Server-side authorization:** pages, layouts, and actions verify the session and membership on the server. Roles are never trusted from the browser. The app connects to PostgreSQL as the non-owner `bizpilot_app` role (`NOSUPERUSER NOBYPASSRLS`) so RLS is always enforced.
- **Request context:** each tenant query runs in a transaction that sets `app.current_user_id` from the server-verified session user; RLS helpers read this context.
- **Auth provider modes:**
  - *Supabase Auth* is selected when both `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are present. Supabase is used for Auth only; application data still goes through the server-side Postgres connection with RLS.
  - *Local adapter* requires explicit `AUTH_PROVIDER=local`, `DATABASE_URL`, and `AUTH_SECRET`. Passwords use `scrypt` (N=32768, r=8, p=1). Session and reset tokens are stored only as HMAC-SHA256 hashes; sessions are `httpOnly`, `SameSite=Lax` cookies. Local registration creates accounts with `email_verified_at` set, starts a session immediately, and routes straight to `/onboarding`. Auth data lives in the `private` schema behind `SECURITY DEFINER` functions with revoked direct privileges. Rate limiting is database-backed.
  - If neither is configured, auth pages show a clear configuration error. There is no fake fallback login.
- **No email verification:** BizPilot AI has no email verification UI, verification tokens, or email delivery integration. `/verify-email` is only a legacy redirect to `/onboarding` (when authenticated) or `/login`.
- **Logo uploads:** PNG, JPG, or WebP only, ≤ 2 MB, validated by declared type and magic bytes. Supabase mode uploads to Storage using `SUPABASE_SERVICE_ROLE_KEY` (bucket `business-logos`). Local mode stores files under gitignored `var/uploads/logos/` and serves them through an authenticated route.
- **Validation and states:** all API/form input is validated with Zod. Features include loading skeletons, empty states, error boundaries, and success alerts.

## Prerequisites

- Node.js 20+ (tested on Node 24) and npm
- PostgreSQL 15+ (local or Supabase-hosted)

## 1. Install dependencies

```bash
npm install
```

## 2. Prepare the database

### 2.1 Create the non-owner app role (once)

Run as a database admin/owner, before migrations:

```bash
psql "$ADMIN_DATABASE_URL" -v app_password='<strong-random-password>' -f db/bootstrap/roles.sql
```

This creates or updates `bizpilot_app` with `NOSUPERUSER NOBYPASSRLS` and connect access. Do not point `DATABASE_URL` at the owner/superuser connection.

### 2.2 Apply migrations in order

The SQL migrations are in `supabase/migrations/` and must be applied in filename order as the database owner/admin:

1. `202612230001_foundation.sql` — users, businesses, memberships, roles, permissions, subscriptions
2. `202612230002_catalog_inventory_sales_finance.sql` — products, categories, suppliers, inventory, customers, sales, invoices, payments, expenses
3. `202612230003_ai_notifications_audit.sql` — notifications, AI conversations/messages, audit logs
4. `202612230004_tenant_auth_functions.sql` — RLS helpers, private local-auth tables/functions, `create_business_workspace`
5. `202612230005_rls_and_grants.sql` — enables RLS, policies, and grants for `bizpilot_app`
6. `202612230006_reference_data.sql` — 30 permission definitions and the Free/Growth/Pro plan catalog
7. `202612230007_local_auth_verified_registration.sql` — verified local registration, removes unused verification RPCs, and marks existing users verified
8. `20261223120000_local_auth_functions.sql`, `20261223130000_fix_local_auth.sql`, `20261223140000_stage2_operations.sql` — local auth helpers and Stage 2 schema/RLS additions (`products.quantity`/`image_url`, movement `sign`, customer references/interactions, sales idempotency, stock purchases, tasks, payment method settings, audit log inserts)

Stage 2 product images reuse the same validation rules as logos (PNG/JPG/WebP, ≤ 2 MB). Local mode stores them under gitignored `var/uploads/products/[businessId]/` and serves them through `/api/uploads/products/[businessId]/[filename]`; Supabase mode uses the optional `product-images` bucket.

Example with psql:

```bash
for f in supabase/migrations/*.sql; do
  psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done
```

If you use the Supabase CLI with your own linked project, apply the same files as migrations in order. The workspace does not include a `supabase/config.toml`; `psql` or the SQL editor works without it.

### 2.3 Supabase Auth configuration (Option A only)

- In Supabase Auth URL Configuration, add `<NEXT_PUBLIC_APP_URL>/auth/callback` to Redirect URLs.
- Password reset links use the PKCE callback route `/auth/callback`.
- For logo uploads, create a Storage bucket named `business-logos` (or set `SUPABASE_LOGO_BUCKET`). The server uploads with the service-role key and stores the public URL, so make the bucket public-read if you want direct public logo URLs.

## 3. Configure environment variables

Copy `.env.example` to `.env.local` and fill in the values required for your chosen auth provider.

**Supabase mode:** set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `DATABASE_URL`, `NEXT_PUBLIC_APP_URL`, and optionally `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_LOGO_BUCKET`.

**Local mode:** set `AUTH_PROVIDER=local`, `DATABASE_URL`, `AUTH_SECRET` (32+ random characters), and `NEXT_PUBLIC_APP_URL`.

See `.env.example` for all options.

## 4. Run the app

```bash
npm run dev
```

Open `http://localhost:3000`.

### First-run flow

1. Register at `/register`. Local mode creates the account already verified, signs the user in immediately, and goes straight to onboarding.
2. Complete onboarding at `/onboarding`: business name, category, team size, country, city/address, language, currency, timezone, contact info, logo (optional), and plan.
3. Submitting atomically creates the business, the owner membership, six default roles (Owner, Administrator, Manager, Accountant, Cashier, Viewer), role permissions, the subscription state, and an audit log entry. Idempotency keys prevent duplicate workspaces on retry.
4. The workspace overview at `/app/[businessId]` shows the business profile, your role, and plan. Profile and security settings are at `/app/[businessId]/settings/profile`.

## Subscription behavior in Stage 1

- Free plan → `active` immediately.
- Paid plans with a trial → `trialing` with `trial_ends_at`.
- Other paid plans → `pending_payment`; no payment is collected and online billing is not part of Stage 1.

## Scripts

```bash
npm run dev        # start development server
npm run build      # production build
npm run start      # start production server
npm run lint       # ESLint
npm run typecheck  # TypeScript strict check
```

## Route map

| Route | Purpose |
| --- | --- |
| `/` | Public landing page |
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Authentication flows |
| `/verify-email` | Legacy redirect to `/onboarding` or `/login` |
| `/auth/callback` | Supabase PKCE callback for password recovery |
| `/onboarding` | Authenticated onboarding wizard |
| `/app` | Workspace chooser for multi-workspace users |
| `/app/[businessId]` | Live operations dashboard |
| `/app/[businessId]/sales`, `/sales/new`, `/sales/[saleId]`, `/sales/[saleId]/receipt` | Sales history, recording, detail/edit/void, printable receipt |
| `/app/[businessId]/inventory`, `/new`, `/[productId]`, `/categories`, `/suppliers`, `/purchases`, `/movements`, `/intelligence` | Products, categories, suppliers, purchases, movement history, inventory intelligence |
| `/app/[businessId]/customers`, `/new`, `/[customerId]` | Customer list/segmentation, create profile, profile/history/interactions |
| `/app/[businessId]/settings/profile` | Profile, password, and session management |
| `/app/[businessId]/settings/business` | Business payment method configuration and workspace profile |
| `/api/businesses/[businessId]/inventory/intelligence` | Auth-gated read-only inventory intelligence JSON |
| `/api/businesses/[businessId]/customers/export` | Auth-gated customers CSV export |
| `/api/uploads/logos/[userId]/[filename]` | Auth-gated local logo file serving |
| `/api/uploads/products/[businessId]/[filename]` | Auth-gated local product image serving |

## Database schema overview

Global/reference tables: `users`, `permissions`, `subscription_plans`.
Tenant root: `businesses` (`id` is the tenant key).
Business-owned tables (all have `business_id NOT NULL`): `business_members`, `roles`, `role_permissions`, `products`, `categories`, `suppliers`, `inventory_movements`, `customers`, `sales`, `sale_items`, `invoices`, `invoice_items`, `payments`, `expenses`, `notifications`, `subscriptions`, `ai_conversations`, `ai_messages`, `audit_logs`.

`audit_logs` are tenant-scoped and append-only. `business_members` cannot be written directly with `is_owner = true`; owner memberships are created only by `create_business_workspace`. `roles` and `role_permissions` protect system roles from direct modification.

## Verification notes

- `npm run typecheck` and `npm run build` must pass before a stage is done.
- Build/typecheck do not require runtime secrets or a live database connection.
- End-to-end auth, onboarding, and RLS behavior require applying the migrations to a real PostgreSQL/Supabase database and configuring one auth provider. Runtime database/RLS behavior is not verified unless a database is available in your environment.
