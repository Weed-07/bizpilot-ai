import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Building2,
  CheckCircle2,
  Clock3,
  CreditCard,
  Globe2,
  MapPin,
  Package,
  ReceiptText,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  UserRound,
  WalletCards,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { BUSINESS_CATEGORIES, getCountry, LANGUAGES } from "@/lib/constants";
import { withUserContext } from "@/lib/db/tenant";
import { formatDate, formatMoney } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Workspace overview" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

type SubscriptionRow = {
  plan_name: string;
  plan_code: string;
  status: string;
  billing_cycle: string;
  trial_ends_at: string | Date | null;
  current_period_end: string | Date | null;
  price_monthly: string | number;
  currency: string;
};

const SUBSCRIPTION_STATUS_LABELS: Record<string, string> = {
  trialing: "Trial active",
  active: "Active",
  pending_payment: "Payment setup pending",
  past_due: "Past due",
  canceled: "Canceled",
  expired: "Expired",
};

const stageTwoModules = [
  { label: "Dashboard & reports", icon: Sparkles },
  { label: "Sales & customers", icon: ShoppingCart },
  { label: "Inventory & suppliers", icon: Package },
  { label: "Invoices & payments", icon: ReceiptText },
  { label: "Expenses", icon: WalletCards },
  { label: "AI assistant", icon: Bot },
] as const;

export default async function WorkspaceOverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: SearchParams;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const justOnboarded = query.onboarded === "1";
  const { user, access } = await requireBusinessAccess(businessId);
  const { business, membership } = access;

  let subscription: SubscriptionRow | null = null;
  if (access.can("billing.view")) {
    subscription = await withUserContext(user.id, async (tx) => {
      const rows = await tx<SubscriptionRow[]>`
        select sp.name as plan_name, sp.code as plan_code, s.status::text as status,
               s.billing_cycle::text as billing_cycle, s.trial_ends_at, s.current_period_end,
               sp.price_monthly, sp.currency
        from public.subscriptions s
        join public.subscription_plans sp on sp.id = s.plan_id
        where s.business_id = ${business.id}::uuid
        order by s.created_at desc
        limit 1
      `;
      return rows[0] ?? null;
    });
  }

  const categoryLabel = BUSINESS_CATEGORIES.find((item) => item.value === business.category)?.label ?? business.category;
  const countryLabel = getCountry(business.country)?.name ?? business.country;
  const languageLabel = LANGUAGES.find((item) => item.code === business.language)?.label ?? business.language;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Workspace overview</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Welcome to {business.name}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            This is your secure workspace home. Account, business, role, and plan setup are complete — operational
            modules arrive in Stage 2.
          </p>
        </div>
        <Link
          href={`/app/${business.id}/settings/profile`}
          className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
        >
          <UserRound aria-hidden="true" className="h-4 w-4" />
          Profile &amp; security
        </Link>
      </div>

      {justOnboarded ? (
        <Alert variant="success" title="Your workspace is ready">
          <p className="flex items-start gap-2">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {business.name} was created in one atomic step with you as the owner, six default roles, and your{" "}
              {subscription ? `${subscription.plan_name} plan (${SUBSCRIPTION_STATUS_LABELS[subscription.status] ?? subscription.status.toLowerCase()})` : "selected plan"}.
            </span>
          </p>
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Business profile
            </CardTitle>
            <CardDescription>These details come from the business record you created during onboarding.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Business name</dt>
                <dd className="mt-1 text-sm font-semibold text-navy-900">{business.name}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Category</dt>
                <dd className="mt-1 text-sm text-navy-900">{categoryLabel}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Location</dt>
                <dd className="mt-1 flex items-center gap-1.5 text-sm text-navy-900">
                  <MapPin aria-hidden="true" className="h-3.5 w-3.5 text-slate-400" />
                  {countryLabel} · {business.country}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Regional settings</dt>
                <dd className="mt-1 flex items-center gap-1.5 text-sm text-navy-900">
                  <Globe2 aria-hidden="true" className="h-3.5 w-3.5 text-slate-400" />
                  {languageLabel} · {business.currency}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Workspace slug</dt>
                <dd className="mt-1 font-mono text-xs text-slate-600">{business.slug}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Your access
              </CardTitle>
              <CardDescription>Authorization is evaluated on the server from your active membership.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                <div>
                  <p className="text-xs text-slate-500">Signed in as</p>
                  <p className="text-sm font-semibold text-navy-900">{user.fullName}</p>
                  <p className="truncate text-xs text-slate-500">{user.email}</p>
                </div>
                <span className="shrink-0 rounded-full bg-brand-100 px-2.5 py-1 text-xs font-semibold text-brand-800">
                  {membership.roleName}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-500">
                {membership.isOwner
                  ? "As owner you have full workspace access, including billing and owner-protected membership controls."
                  : `Your ${membership.roleName} role grants ${access.permissions.length} permission${access.permissions.length === 1 ? "" : "s"} in this workspace.`}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Plan
              </CardTitle>
            </CardHeader>
            <CardContent>
              {subscription ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-base font-semibold text-navy-900">{subscription.plan_name}</p>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                      {SUBSCRIPTION_STATUS_LABELS[subscription.status] ?? subscription.status}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">
                    {Number(subscription.price_monthly) === 0
                      ? "Free plan"
                      : `${formatMoney(Number(subscription.price_monthly), subscription.currency.trim())} / month · ${subscription.billing_cycle} billing`}
                  </p>
                  {subscription.status === "trialing" && subscription.trial_ends_at ? (
                    <p className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Clock3 aria-hidden="true" className="h-3.5 w-3.5" />
                      Trial ends {formatDate(subscription.trial_ends_at)}
                    </p>
                  ) : null}
                  {subscription.status === "pending_payment" ? (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
                      No payment has been collected. Online billing is not part of Stage 1, so this plan stays pending
                      until checkout is added.
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm text-slate-500">Plan details are visible to roles with billing access.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>What comes next</CardTitle>
          <CardDescription>
            Stage 1 intentionally stops at the secure workspace foundation. No dashboard metrics, sales, or inventory
            screens are enabled yet, and no demo business data is shown.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {stageTwoModules.map((item) => (
              <li
                key={item.label}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 text-sm text-slate-600"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-slate-400 shadow-sm">
                  <item.icon aria-hidden="true" className="h-4 w-4" />
                </span>
                <span className="flex-1 font-medium text-navy-900">{item.label}</span>
                <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Stage 2
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Link
              href={`/app/${business.id}/settings/profile`}
              className={buttonVariants({ variant: "primary", size: "sm" })}
            >
              Review your profile
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
