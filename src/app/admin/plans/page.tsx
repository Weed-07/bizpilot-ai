import type { Metadata } from "next";
import { PackageCheck } from "lucide-react";
import { AdminPlanForm } from "@/components/platform/admin-plan-form";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { featureLabel, limitLabel } from "@/lib/billing/catalog";
import { requirePlatformAdmin } from "@/lib/platform/authorization";
import { listPlatformPlans } from "@/lib/platform/queries";
import { formatMoney } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Plans · Platform admin" };

export default async function AdminPlansPage() {
  const admin = await requirePlatformAdmin();
  const plans = await listPlatformPlans(admin.id);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Platform admin</p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
          Subscription plans
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Configure Starter, Business, and Premium pricing, limits, and feature gates. Changes apply to
          plan selection immediately and are audited in platform audit logs.
        </p>
      </div>

      <Alert variant="warning" title="Plan changes affect access">
        Limits and feature gates are enforced on the server and in database policies. Removing a feature
        can immediately hide or block invoices, expenses, AI, or other gated functionality for workspaces
        on the plan.
      </Alert>

      {plans.length === 0 ? (
        <EmptyState
          icon={<PackageCheck aria-hidden="true" className="h-5 w-5" />}
          title="No plans configured"
          description="Create the first subscription plan below."
        />
      ) : (
        <div className="space-y-5">
          {plans.map((plan) => (
            <Card key={plan.id}>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="flex flex-wrap items-center gap-2">
                      {plan.name}
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                        {plan.code}
                      </span>
                      {!plan.isActive ? (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                          Inactive
                        </span>
                      ) : null}
                    </CardTitle>
                    <CardDescription className="mt-1">
                      {formatMoney(plan.priceMonthly, plan.currency)} / month ·{" "}
                      {formatMoney(plan.priceYearly, plan.currency)} / year ·{" "}
                      {plan.trialDays} trial day{plan.trialDays === 1 ? "" : "s"} · {plan.subscriptionCount}{" "}
                      subscription{plan.subscriptionCount === 1 ? "" : "s"}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
                    <p className="font-semibold text-slate-500">Limits</p>
                    <ul className="mt-1 space-y-0.5 text-slate-700">
                      {Object.entries(plan.limits).map(([key, value]) => (
                        <li key={key}>
                          {limitLabel(key)}:{" "}
                          <span className="font-semibold text-navy-900">
                            {typeof value === "number" ? value.toLocaleString() : String(value)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 sm:col-span-2 lg:col-span-3">
                    <p className="font-semibold text-slate-500">Enabled features</p>
                    <p className="mt-1 leading-relaxed text-slate-700">
                      {Object.entries(plan.features)
                        .filter(([, enabled]) => enabled === true)
                        .map(([key]) => featureLabel(key))
                        .join(", ") || "None"}
                    </p>
                  </div>
                </div>

                <details className="rounded-xl border border-slate-200">
                  <summary className="cursor-pointer select-none px-4 py-3 text-sm font-semibold text-navy-900">
                    Edit {plan.name}
                  </summary>
                  <div className="border-t border-slate-200 p-4">
                    <AdminPlanForm
                      plan={{
                        id: plan.id,
                        code: plan.code,
                        name: plan.name,
                        description: plan.description,
                        priceMonthly: plan.priceMonthly,
                        priceYearly: plan.priceYearly,
                        currency: plan.currency,
                        trialDays: plan.trialDays,
                        limits: plan.limits,
                        features: plan.features,
                        isActive: plan.isActive,
                        sortOrder: plan.sortOrder,
                      }}
                    />
                  </div>
                </details>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <PackageCheck aria-hidden="true" className="h-5 w-5 text-brand-600" />
            Create a plan
          </CardTitle>
          <CardDescription>
            Add a new plan offering. It becomes available to businesses when marked active.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AdminPlanForm />
        </CardContent>
      </Card>
    </div>
  );
}
