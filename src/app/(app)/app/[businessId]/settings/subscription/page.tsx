import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  Bot,
  Check,
  CreditCard,
  LifeBuoy,
  Package,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { CancelSubscriptionForm } from "@/components/billing/cancel-subscription-form";
import { PlanChangeForm } from "@/components/billing/plan-change-form";
import { RenewalPreferencesForm } from "@/components/billing/renewal-preferences-form";
import { SupportRequestForm } from "@/components/billing/support-request-form";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import {
  PLAN_FEATURE_ORDER,
  billingRecordStatusLabel,
  featureLabel,
  limitLabel,
  subscriptionStatusLabel,
} from "@/lib/billing/catalog";
import { LOCAL_DEV_BILLING_LABEL, getBillingProviderStatuses } from "@/lib/billing/providers";
import { getSubscriptionOverview } from "@/lib/billing/queries";
import { formatAmount, formatDate, formatDateTime, formatMoney } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Subscription & billing" };

function statusTone(status: string): string {
  if (status === "active") return "bg-emerald-50 text-emerald-700";
  if (status === "trialing") return "bg-brand-50 text-brand-700";
  if (status === "pending_payment" || status === "past_due") return "bg-amber-50 text-amber-700";
  return "bg-slate-100 text-slate-600";
}

export default async function SubscriptionSettingsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;

  if (!access.can("billing.view")) {
    return (
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Settings</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Subscription &amp; billing
          </h1>
        </div>
        <EmptyState
          icon={<ShieldCheck aria-hidden="true" className="h-5 w-5" />}
          title="Billing access is restricted"
          description="Your role does not include permission to view subscription and billing details. Ask the business owner or an administrator for access."
          action={
            <Link href={basePath} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Back to dashboard
            </Link>
          }
        />
      </div>
    );
  }

  const overview = await getSubscriptionOverview(user.id, businessId);
  const providerStatuses = getBillingProviderStatuses();
  const { effective, plans, billingRecords, usage } = overview;
  const subscription = effective?.subscription ?? null;
  const plan = effective?.plan ?? null;
  const canManage = access.can("billing.manage");
  const isCanceled = subscription?.status === "canceled";
  const isExpired = subscription?.status === "expired";
  const canCancel = Boolean(subscription && !isCanceled && !isExpired);
  const hasUsageLimit = usage.aiLimit > 0;
  const staffPercent =
    usage.staffLimit > 0 ? Math.min(100, Math.round((usage.staffUsed / usage.staffLimit) * 100)) : 0;
  const aiPercent =
    usage.aiLimit > 0 ? Math.min(100, Math.round((usage.aiUsed / usage.aiLimit) * 100)) : 0;

  const enabledFeatures = plan
    ? [
        ...PLAN_FEATURE_ORDER.filter((key) => plan.features[key]),
        ...Object.keys(plan.features).filter(
          (key) => plan.features[key] && !(PLAN_FEATURE_ORDER as readonly string[]).includes(key),
        ),
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Settings</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Subscription &amp; billing
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Review your plan, compare options, manage renewal preferences, and see billing history for{" "}
            {access.business.name}.
          </p>
        </div>
        <Link
          href={basePath}
          className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to dashboard
        </Link>
      </div>

      <Alert variant="info" title="Local/dev billing mode">
        {LOCAL_DEV_BILLING_LABEL} Mobile Money provider adapters are integration-ready stubs and never
        simulate a successful live charge.
      </Alert>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CreditCard aria-hidden="true" className="h-5 w-5 text-brand-600" />
                  Current plan
                </CardTitle>
                <CardDescription>
                  Server-enforced limits and feature gates apply to this workspace.
                </CardDescription>
              </div>
              {subscription ? (
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone(subscription.status)}`}
                >
                  {subscriptionStatusLabel(subscription.status)}
                </span>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {!subscription || !plan ? (
              <EmptyState
                title="No subscription found"
                description="This workspace does not have a subscription record. Complete onboarding or contact platform support."
              />
            ) : (
              <>
                {!effective?.isEffective ? (
                  <Alert variant="warning" title="Plan features are currently paused">
                    The subscription status is {subscriptionStatusLabel(subscription.status)}. Choose a
                    plan below to restore plan features. No charge is collected in local/dev mode.
                  </Alert>
                ) : null}
                {subscription.status === "pending_payment" ? (
                  <Alert variant="warning" title="Payment pending — no charge collected">
                    This plan awaits payment confirmation from a billing provider. Live billing is not
                    connected in this build, so paid features stay pending until a provider integration
                    completes the payment.
                  </Alert>
                ) : null}
                {isCanceled ? (
                  <Alert variant="warning" title="Subscription canceled">
                    Canceled {formatDateTime(subscription.canceledAt)}.
                    {subscription.cancellationReason ? ` Reason: ${subscription.cancellationReason}` : ""}
                  </Alert>
                ) : null}

                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p className="text-2xl font-semibold tracking-tight text-navy-900">{plan.name}</p>
                  <p className="text-sm text-slate-600">
                    {plan.priceMonthly === 0 && plan.priceYearly === 0
                      ? "Free"
                      : `${formatMoney(
                          subscription.billingCycle === "yearly" ? plan.priceYearly : plan.priceMonthly,
                          plan.currency,
                        )} / ${subscription.billingCycle === "yearly" ? "year" : "month"}`}
                  </p>
                </div>
                <p className="text-sm leading-relaxed text-slate-600">{plan.description}</p>

                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                    <dt className="text-xs text-slate-500">Billing cycle</dt>
                    <dd className="mt-0.5 font-semibold capitalize text-navy-900">
                      {subscription.billingCycle}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                    <dt className="text-xs text-slate-500">Auto-renew</dt>
                    <dd className="mt-0.5 font-semibold text-navy-900">
                      {subscription.autoRenew ? "Enabled" : "Disabled"}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                    <dt className="text-xs text-slate-500">
                      {subscription.status === "trialing" ? "Trial ends" : "Current period ends"}
                    </dt>
                    <dd className="mt-0.5 font-semibold text-navy-900">
                      {formatDate(
                        subscription.status === "trialing"
                          ? subscription.trialEndsAt
                          : subscription.cancelAt ?? subscription.currentPeriodEnd,
                      )}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                    <dt className="text-xs text-slate-500">Billing provider</dt>
                    <dd className="mt-0.5 font-semibold text-navy-900">
                      {subscription.provider === "platform_admin"
                        ? "Platform admin override"
                        : subscription.provider === "local_dev"
                          ? "Local/dev (no charge)"
                          : subscription.provider ?? "Not connected"}
                    </dd>
                  </div>
                </dl>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Included features
                  </p>
                  {enabledFeatures.length === 0 ? (
                    <p className="mt-2 text-sm text-slate-500">No features are enabled on this plan.</p>
                  ) : (
                    <ul className="mt-2 grid gap-1.5 text-sm text-slate-700 sm:grid-cols-2">
                      {enabledFeatures.map((key) => (
                        <li key={key} className="flex items-center gap-2">
                          <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-600" />
                          {featureLabel(key)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Plan usage</CardTitle>
              <CardDescription>Enforced on the server for this workspace.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-medium text-navy-900">
                    <Users aria-hidden="true" className="h-4 w-4 text-slate-500" />
                    Staff seats
                  </span>
                  <span className="text-xs text-slate-600">
                    {usage.staffUsed} / {usage.staffLimit}
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-brand-500" style={{ width: `${staffPercent}%` }} />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Excludes the owner. {usage.staffLimit === 0 ? "No staff seats on this plan." : ""}
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-medium text-navy-900">
                    <Bot aria-hidden="true" className="h-4 w-4 text-slate-500" />
                    AI chat messages this month
                  </span>
                  <span className="text-xs text-slate-600">
                    {usage.aiUsed} / {usage.aiLimit}
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-brand-500" style={{ width: `${aiPercent}%` }} />
                </div>
                {!hasUsageLimit ? (
                  <p className="mt-1 text-xs text-amber-700">AI usage is not included on this plan.</p>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                <span className="flex items-center gap-1.5 font-medium text-navy-900">
                  <Package aria-hidden="true" className="h-4 w-4 text-slate-500" />
                  Product limit
                </span>
                <span className="text-xs font-semibold text-slate-700">
                  {usage.productLimit > 0
                    ? `Up to ${usage.productLimit.toLocaleString()} products`
                    : "Not configured"}
                </span>
              </div>

              <Link
                href={`${basePath}/settings/team`}
                className="inline-flex text-xs font-semibold text-brand-700 hover:text-brand-800"
              >
                Manage team members →
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Renewal preference</CardTitle>
              <CardDescription>Choose whether this workspace renews automatically.</CardDescription>
            </CardHeader>
            <CardContent>
              {canManage && subscription && !isCanceled && !isExpired ? (
                <RenewalPreferencesForm
                  businessId={businessId}
                  autoRenew={subscription.autoRenew}
                />
              ) : (
                <p className="text-sm text-slate-600">
                  {canManage
                    ? "Renewal settings are unavailable for this subscription state."
                    : "Only the business owner can change renewal preferences."}
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div>
        <div className="mb-3">
          <h2 className="text-lg font-semibold tracking-tight text-navy-900">Compare plans</h2>
          <p className="mt-1 text-sm text-slate-600">
            Change plans at any time. Paid plans start a trial if eligible; otherwise they are left pending
            payment — never marked active without a verified charge.
          </p>
        </div>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((item) => {
            const isCurrent = subscription?.planId === item.id;
            const itemFeatures = [
              ...PLAN_FEATURE_ORDER.filter((key) => item.features[key]),
              ...Object.keys(item.features).filter(
                (key) =>
                  item.features[key] && !(PLAN_FEATURE_ORDER as readonly string[]).includes(key),
              ),
            ];
            return (
              <Card
                key={item.id}
                className={isCurrent ? "border-brand-300 ring-2 ring-brand-100" : undefined}
              >
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-lg">
                        {item.name}
                        {isCurrent ? (
                          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                            Current
                          </span>
                        ) : null}
                      </CardTitle>
                      <p className="mt-2 text-2xl font-semibold tracking-tight text-navy-900">
                        {item.priceMonthly === 0 && item.priceYearly === 0
                          ? "Free"
                          : formatMoney(item.priceMonthly, item.currency)}
                        {item.priceMonthly !== 0 || item.priceYearly !== 0 ? (
                          <span className="text-sm font-normal text-slate-500"> / month</span>
                        ) : null}
                      </p>
                      {item.priceYearly > 0 ? (
                        <p className="text-xs text-slate-500">
                          or {formatMoney(item.priceYearly, item.currency)} / year
                        </p>
                      ) : null}
                    </div>
                    <Sparkles aria-hidden="true" className="h-5 w-5 shrink-0 text-brand-500" />
                  </div>
                  <CardDescription className="pt-2 text-xs">{item.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ul className="space-y-1.5 text-sm text-slate-700">
                    {itemFeatures.map((key) => (
                      <li key={key} className="flex items-start gap-2">
                        <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <span>{featureLabel(key)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs text-slate-600">
                    {Object.entries(item.limits).map(([key, value]) => (
                      <p key={key}>
                        {limitLabel(key)}:{" "}
                        <span className="font-semibold text-navy-900">{value.toLocaleString()}</span>
                      </p>
                    ))}
                  </div>
                  {canManage ? (
                    <PlanChangeForm
                      businessId={businessId}
                      planId={item.id}
                      planName={item.name}
                      currency={item.currency}
                      priceMonthly={item.priceMonthly}
                      priceYearly={item.priceYearly}
                      trialDays={item.trialDays}
                      isCurrentPlan={isCurrent}
                      currentCycle={subscription?.billingCycle ?? "monthly"}
                    />
                  ) : (
                    <p className="text-xs text-slate-500">
                      Only the business owner can change the subscription plan.
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <RefreshCw aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Billing history
            </CardTitle>
            <CardDescription>
              Every local/dev or platform-admin state change is recorded here. No card or mobile money
              charge is collected.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {billingRecords.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No billing history yet"
                  description="Plan changes, trials, cancellations, and platform admin overrides will appear here."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="border-y border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-semibold">Date</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Plan</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Amount</th>
                      <th scope="col" className="px-5 py-3 font-semibold">Status &amp; note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {billingRecords.map((record) => (
                      <tr key={record.id} className="align-top">
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">
                          {formatDateTime(record.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-navy-900">{record.planName}</p>
                          <p className="text-xs capitalize text-slate-500">{record.billingCycle}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-700">
                          {formatAmount(record.amount, record.currency)}
                          <p className="text-[11px] text-slate-400 capitalize">
                            {record.provider.replaceAll("_", " ")}
                          </p>
                        </td>
                        <td className="px-5 py-3">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            {billingRecordStatusLabel(record.status)}
                          </span>
                          <p className="mt-1 text-xs leading-relaxed text-slate-500">
                            {record.description}
                          </p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          {canManage && subscription && canCancel ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Cancel subscription</CardTitle>
                <CardDescription>
                  Stop the plan at the end of the period or immediately. Local/dev state change only — no
                  charge or refund is processed.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <CancelSubscriptionForm businessId={businessId} />
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Payment provider status</CardTitle>
              <CardDescription>
                Integration-ready adapter stubs for local payment providers. Nothing here simulates a live
                charge or claims missing credentials.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {providerStatuses.map((provider) => (
                <div
                  key={provider.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-navy-900">{provider.label}</p>
                    <span
                      className={
                        provider.configured
                          ? "rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700"
                          : "rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600"
                      }
                    >
                      {provider.configured ? "Credentials detected · stub" : "Not configured"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{provider.message}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Env: {provider.requiredEnv.join(", ")}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LifeBuoy aria-hidden="true" className="h-5 w-5 text-brand-600" />
            Contact platform support
          </CardTitle>
          <CardDescription>
            Send a request to the platform team. You can track updates in your notifications. Premium
            workspaces are flagged as high priority automatically.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SupportRequestForm businessId={businessId} />
        </CardContent>
      </Card>
    </div>
  );
}
