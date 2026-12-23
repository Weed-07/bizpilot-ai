import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CreditCard } from "lucide-react";
import { PaymentMethodsForm } from "@/components/settings/payment-methods-form";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { withUserContext } from "@/lib/db/tenant";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Business settings" };

export default async function BusinessSettingsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;
  const canManage = access.can("business.manage");

  const rows = await withUserContext(user.id, (tx) =>
    tx<{ name: string; currency: string; country: string; timezone: string; enabled_payment_methods: string[] }[]>`
      select name, currency, country, timezone, enabled_payment_methods::text[] as enabled_payment_methods
      from public.businesses
      where id = ${access.business.id}::uuid
      limit 1
    `,
  );
  const business = rows[0];
  if (!business) {
    return (
      <EmptyState
        title="Business not found"
        description="We could not load this business workspace."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Settings</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Business settings
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Configure operational preferences for {business.name}.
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

      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Payment methods
            </CardTitle>
            <CardDescription>
              Choose which payment methods are available when recording payments against sales.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canManage ? (
              <PaymentMethodsForm
                businessId={businessId}
                enabledMethods={business.enabled_payment_methods}
              />
            ) : (
              <div className="space-y-3 text-sm">
                <p className="text-slate-600">
                  You can view enabled payment methods, but changing them requires business management permission.
                </p>
                <ul className="flex flex-wrap gap-2">
                  {business.enabled_payment_methods.map((method) => (
                    <li
                      key={method}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700"
                    >
                      {method.replaceAll("_", " ")}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Workspace profile</CardTitle>
            <CardDescription>Core details used across reports and receipts.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500">Business name</span>
              <span className="font-semibold text-navy-900">{business.name}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500">Currency</span>
              <span className="font-semibold text-navy-900">{business.currency.trim()}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500">Country</span>
              <span className="font-semibold text-navy-900">{business.country}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500">Timezone</span>
              <span className="font-semibold text-navy-900">{business.timezone.replaceAll("_", " ")}</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
