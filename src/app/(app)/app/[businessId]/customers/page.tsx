import type { Metadata } from "next";
import Link from "next/link";
import { Download, Plus, Search, UserRoundPlus, Users } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { listCustomers, type CustomerSegmentKey } from "@/lib/customers/queries";
import { CUSTOMER_SEGMENTS } from "@/lib/operations";
import { cn, formatAmount, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Customers" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstString(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const SEGMENT_STYLES: Record<CustomerSegmentKey, string> = {
  new: "bg-slate-100 text-slate-700",
  active: "bg-emerald-50 text-emerald-700",
  at_risk: "bg-amber-50 text-amber-700",
  dormant: "bg-red-50 text-red-700",
  vip: "bg-brand-50 text-brand-700",
};

const SEGMENT_LABELS: Record<CustomerSegmentKey, string> = {
  new: "New",
  active: "Active",
  at_risk: "At risk",
  dormant: "Dormant",
  vip: "VIP",
};

export default async function CustomersPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: SearchParams;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("customers.view")) {
    return (
      <EmptyState
        title="Customers unavailable"
        description="Your role does not include permission to view customers in this workspace."
      />
    );
  }

  const q = firstString(query.q) ?? "";
  const segment = firstString(query.segment) ?? "all";
  const includeInactive = firstString(query.archived) === "1";
  const currency = access.business.currency.trim();
  const basePath = `/app/${businessId}`;

  const customers = await listCustomers(user.id, businessId, {
    q,
    segment,
    includeInactive,
  });
  const totalOutstanding = customers.reduce((sum, customer) => sum + customer.outstandingBalance, 0);
  const totalSpent = customers.reduce((sum, customer) => sum + customer.totalSpent, 0);
  const exportParams = new URLSearchParams();
  if (q) exportParams.set("q", q);
  if (segment && segment !== "all") exportParams.set("segment", segment);
  const exportHref = `/api/businesses/${businessId}/customers/export${
    exportParams.toString() ? `?${exportParams.toString()}` : ""
  }`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">CRM</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">Customers</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Customer profiles with contact details, purchase history, outstanding balances, notes, interactions, and
            segmentation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={exportHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Download aria-hidden="true" className="h-4 w-4" />
            Export CSV
          </a>
          {access.can("customers.manage") ? (
            <Link href={`${basePath}/customers/new`} className={buttonVariants({ size: "sm" })}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              Add customer
            </Link>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Customers shown", value: String(customers.length) },
          { label: "Total spent (completed sales)", value: formatAmount(totalSpent, currency) },
          { label: "Outstanding balances", value: formatAmount(totalOutstanding, currency) },
        ].map((item) => (
          <Card key={item.label}>
            <CardContent className="p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{item.label}</p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-navy-900">{item.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {query.created === "1" ? <Alert variant="success">Customer created.</Alert> : null}

      <Card>
        <CardContent className="p-4 sm:p-5">
          <form method="get" action={`${basePath}/customers`} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
            <label className="text-xs font-medium text-slate-600 lg:col-span-2">
              Search
              <div className="relative mt-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="Name, phone, email, reference…"
                  className="pl-9"
                  maxLength={120}
                />
              </div>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Segment
              <Select name="segment" defaultValue={segment} className="mt-1">
                {CUSTOMER_SEGMENTS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Archived profiles
              <Select name="archived" defaultValue={includeInactive ? "1" : "0"} className="mt-1">
                <option value="0">Hide archived</option>
                <option value="1">Include archived</option>
              </Select>
            </label>
            <div className="flex gap-2">
              <button type="submit" className={buttonVariants({ size: "sm" })}>
                Apply
              </button>
              <Link href={`${basePath}/customers`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                Clear
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      {customers.length === 0 ? (
        <EmptyState
          icon={<Users aria-hidden="true" className="h-5 w-5" />}
          title={q || segment !== "all" ? "No customers match these filters" : "No customers yet"}
          description={
            q || segment !== "all"
              ? "Try a different search term or clear the segment filter."
              : "Add customer profiles to track purchase history, outstanding balances, and interactions."
          }
          action={
            access.can("customers.manage") ? (
              <Link href={`${basePath}/customers/new`} className={buttonVariants({ size: "sm" })}>
                <UserRoundPlus aria-hidden="true" className="h-4 w-4" />
                Add customer
              </Link>
            ) : undefined
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 font-semibold">Customer</th>
                    <th className="px-4 py-3 font-semibold">Contact</th>
                    <th className="px-4 py-3 font-semibold">Registered</th>
                    <th className="px-4 py-3 text-right font-semibold">Purchases</th>
                    <th className="px-4 py-3 text-right font-semibold">Total spent</th>
                    <th className="px-4 py-3 text-right font-semibold">Outstanding</th>
                    <th className="px-4 py-3 text-right font-semibold">Segment</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr key={customer.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <Link
                          href={`${basePath}/customers/${customer.id}`}
                          className="font-semibold text-navy-900 hover:text-brand-700"
                        >
                          {customer.name}
                        </Link>
                        <p className="text-xs text-slate-500">
                          {customer.customerReference ?? "No reference"}
                          {!customer.isActive ? " · Archived" : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {customer.phone ?? "—"}
                        {customer.email ? <span className="block text-slate-500">{customer.email}</span> : null}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">{formatDate(customer.createdAt)}</td>
                      <td className="px-4 py-3 text-right text-slate-700">{customer.purchaseCount}</td>
                      <td className="px-4 py-3 text-right font-medium text-navy-900">
                        {formatAmount(customer.totalSpent, currency)}
                      </td>
                      <td
                        className={cn(
                          "px-4 py-3 text-right font-medium",
                          customer.outstandingBalance > 0 ? "text-amber-700" : "text-slate-500",
                        )}
                      >
                        {formatAmount(customer.outstandingBalance, currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold",
                            SEGMENT_STYLES[customer.segment],
                          )}
                        >
                          {SEGMENT_LABELS[customer.segment]}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
