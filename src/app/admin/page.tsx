import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Bot,
  Building2,
  CreditCard,
  LifeBuoy,
  ScrollText,
  Users,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requirePlatformAdmin } from "@/lib/platform/authorization";
import {
  getPlatformBusinessUsage,
  getPlatformDashboardStats,
  listPlatformAuditLogs,
} from "@/lib/platform/queries";
import { formatAmount, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Platform overview" };

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: typeof Building2;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
            <p className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900">{value}</p>
            {hint ? <p className="mt-1 text-xs leading-relaxed text-slate-500">{hint}</p> : null}
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Icon aria-hidden="true" className="h-5 w-5" />
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

export default async function AdminOverviewPage() {
  const admin = await requirePlatformAdmin();
  const [stats, usage, auditLogs] = await Promise.all([
    getPlatformDashboardStats(admin.id),
    getPlatformBusinessUsage(admin.id),
    listPlatformAuditLogs(admin.id, 25),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">
            Platform administration
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Overview
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Registered businesses, users, subscriptions, AI usage, support requests, and error records
            across BizPilot AI.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/businesses" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Building2 aria-hidden="true" className="h-4 w-4" />
            Businesses
          </Link>
          <Link href="/admin/support" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <LifeBuoy aria-hidden="true" className="h-4 w-4" />
            Support ({stats.openSupportRequests})
          </Link>
        </div>
      </div>

      {stats.unresolvedErrors > 0 ? (
        <Card className="border-amber-200 bg-amber-50/60">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <AlertTriangle aria-hidden="true" className="h-5 w-5 text-amber-600" />
              <p className="text-sm text-amber-950">
                {stats.unresolvedErrors} unresolved platform error
                {stats.unresolvedErrors === 1 ? "" : "s"} need review.
              </p>
            </div>
            <Link href="/admin/errors" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Review errors
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Businesses"
          value={stats.totalBusinesses}
          hint={`${stats.totalUsers} registered users`}
          icon={Building2}
        />
        <StatCard
          label="Active subscriptions"
          value={stats.activeSubscriptions}
          hint={`${stats.trialingSubscriptions} trialing · ${stats.pendingPaymentSubscriptions} pending payment`}
          icon={CreditCard}
        />
        <StatCard
          label="AI messages this month"
          value={stats.aiMessagesThisMonth}
          hint="Across all workspaces"
          icon={Bot}
        />
        <StatCard
          label="Local MRR reference"
          value={formatAmount(stats.mrrLocal, "USD")}
          hint="Monthly price of active paid plans; no live charges are collected in local/dev mode."
          icon={Activity}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Workspace usage
            </CardTitle>
            <CardDescription>
              Member, product, sales, and AI usage per registered business.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {usage.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Building2 aria-hidden="true" className="h-5 w-5" />}
                  title="No businesses registered yet"
                  description="Businesses will appear here once owners complete onboarding."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-y border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-semibold">Business</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Plan</th>
                      <th scope="col" className="px-4 py-3 text-right font-semibold">Members</th>
                      <th scope="col" className="px-4 py-3 text-right font-semibold">Products</th>
                      <th scope="col" className="px-4 py-3 text-right font-semibold">Sales</th>
                      <th scope="col" className="px-5 py-3 text-right font-semibold">AI / mo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {usage.map((row) => (
                      <tr key={row.businessId}>
                        <td className="px-5 py-3">
                          <Link
                            href={`/admin/businesses/${row.businessId}`}
                            className="font-medium text-navy-900 hover:text-brand-700"
                          >
                            {row.businessName}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {row.planName}
                          <span className="block capitalize text-slate-400">
                            {row.subscriptionStatus?.replaceAll("_", " ") ?? "no subscription"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{row.memberCount}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{row.productCount}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{row.salesCount}</td>
                        <td className="px-5 py-3 text-right tabular-nums">{row.aiMessagesThisMonth}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Platform admins
              </CardTitle>
              <CardDescription>
                Bootstrap grants are managed from SQL with the service role, never from tenant roles.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600">
              <p className="text-2xl font-semibold text-navy-900">{stats.platformAdmins}</p>
              <p className="text-xs leading-relaxed text-slate-500">
                To grant access locally, run <code className="rounded bg-slate-100 px-1">db/bootstrap/platform-admin.sql</code>{" "}
                with the target user&apos;s email.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ScrollText aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Recent admin audit
              </CardTitle>
              <CardDescription>Plan and subscription changes made from this panel.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {auditLogs.length === 0 ? (
                <p className="px-6 pb-6 text-sm text-slate-500">No admin actions recorded yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {auditLogs.slice(0, 10).map((entry) => (
                    <li key={entry.id} className="px-6 py-3 text-xs">
                      <p className="font-semibold text-navy-900">{entry.action}</p>
                      <p className="mt-0.5 text-slate-500">
                        {entry.entityType}
                        {entry.actorEmail ? ` · ${entry.actorEmail}` : ""} ·{" "}
                        {formatDateTime(entry.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
