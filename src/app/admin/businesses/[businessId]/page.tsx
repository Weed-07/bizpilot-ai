import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Bot, Building2, CreditCard, Package, Users } from "lucide-react";
import { AdminSubscriptionForm } from "@/components/platform/admin-subscription-form";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { billingRecordStatusLabel, subscriptionStatusLabel } from "@/lib/billing/catalog";
import { requirePlatformAdmin } from "@/lib/platform/authorization";
import {
  getPlatformBusinessDetail,
  listPlatformPlans,
} from "@/lib/platform/queries";
import { formatAmount, formatDate, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Business · Platform admin" };

export default async function AdminBusinessDetailPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const admin = await requirePlatformAdmin();
  const [detail, plans] = await Promise.all([
    getPlatformBusinessDetail(admin.id, businessId),
    listPlatformPlans(admin.id),
  ]);

  if (!detail.business) notFound();
  const { business, usage, members, billingRecords, subscription } = detail;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">
            Platform admin
          </p>
          <h1 className="mt-1.5 flex items-center gap-2 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            <Building2 aria-hidden="true" className="h-6 w-6 text-brand-600" />
            {business.name}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {business.category} · {business.country} · Owner {business.ownerEmail ?? "—"} · Created{" "}
            {formatDate(business.createdAt)}
          </p>
        </div>
        <Link
          href="/admin/businesses"
          className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          All businesses
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Plan</p>
            <p className="mt-1 text-lg font-semibold text-navy-900">
              {subscription?.planName ?? business.planName ?? "No subscription"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {subscription
                ? `${subscriptionStatusLabel(subscription.status)} · ${subscription.billingCycle}`
                : "No subscription record"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Users aria-hidden="true" className="h-3.5 w-3.5" />
              Members
            </p>
            <p className="mt-1 text-lg font-semibold text-navy-900">{usage?.memberCount ?? members.length}</p>
            <p className="mt-1 text-xs text-slate-500">{business.memberCount} active or invited</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Bot aria-hidden="true" className="h-3.5 w-3.5" />
              AI messages this month
            </p>
            <p className="mt-1 text-lg font-semibold text-navy-900">{usage?.aiMessagesThisMonth ?? 0}</p>
            <p className="mt-1 text-xs text-slate-500">Across all workspace users</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Package aria-hidden="true" className="h-3.5 w-3.5" />
              Products / sales
            </p>
            <p className="mt-1 text-lg font-semibold text-navy-900">
              {usage?.productCount ?? 0} / {usage?.salesCount ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-500">Inventory items / recorded sales</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Subscription override
            </CardTitle>
            <CardDescription>
              Manually set the plan and status for {business.name}. This is a labeled admin override, not
              a payment.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AdminSubscriptionForm
              businessId={business.id}
              businessName={business.name}
              subscription={
                subscription
                  ? {
                      planId: subscription.planId,
                      status: subscription.status,
                      billingCycle: subscription.billingCycle,
                      autoRenew: subscription.autoRenew,
                    }
                  : null
              }
              plans={plans.map((plan) => ({
                id: plan.id,
                code: plan.code,
                name: plan.name,
                isActive: plan.isActive,
              }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Team members
            </CardTitle>
            <CardDescription>Memberships for this workspace.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {members.length === 0 ? (
              <p className="px-6 pb-6 text-sm text-slate-500">No team members found.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {members.map((member) => (
                  <li key={member.memberId} className="flex items-center justify-between gap-3 px-6 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-navy-900">
                        {member.fullName}
                        {member.isOwner ? (
                          <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-700">
                            Owner
                          </span>
                        ) : null}
                      </p>
                      <p className="truncate text-xs text-slate-500">{member.email}</p>
                    </div>
                    <div className="text-right text-xs">
                      <p className="font-medium text-slate-700">{member.roleName}</p>
                      <p className="capitalize text-slate-400">{member.status}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Billing history</CardTitle>
          <CardDescription>
            All recorded billing state changes for this workspace. No live charge is performed in this
            environment.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {billingRecords.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No billing records yet"
                description="Plan changes, trials, cancellations, and admin overrides will appear here."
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
                      <td className="px-4 py-3 text-xs font-medium text-navy-900">{record.planName}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-700">
                        {formatAmount(record.amount, record.currency)}
                        <span className="block text-[11px] text-slate-400">
                          {record.provider.replaceAll("_", " ")}
                        </span>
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

      {subscription?.canceledAt ? (
        <Alert variant="info">
          Canceled {formatDateTime(subscription.canceledAt)}
          {subscription.cancellationReason ? ` · ${subscription.cancellationReason}` : ""}.
        </Alert>
      ) : null}
    </div>
  );
}
