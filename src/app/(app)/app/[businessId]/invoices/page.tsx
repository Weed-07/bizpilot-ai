import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, FileText, Plus, Search } from "lucide-react";
import { InvoiceStatusBadge } from "@/components/invoices/status-badge";
import { PlanFeatureUpsell } from "@/components/billing/plan-feature-upsell";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { hasActivePlanFeature } from "@/lib/billing/plans";
import { todayInTimeZone } from "@/lib/date-range";
import { INVOICE_STATUSES, getInvoiceSummary, listInvoices } from "@/lib/invoices/queries";
import { cn, formatAmount, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Invoices" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstString(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function InvoicesPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: SearchParams;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("invoices.view")) {
    return (
      <EmptyState
        title="Invoices unavailable"
        description="Your role does not include permission to view invoices in this workspace."
      />
    );
  }

  if (!(await hasActivePlanFeature(user.id, businessId, "invoices"))) {
    return (
      <PlanFeatureUpsell
        businessId={businessId}
        title="Invoices are not included in your current plan"
        description="Your current plan does not include the invoices feature. Any previously recorded invoices are safely preserved and remain accessible once your workspace has an active plan with invoices."
        planHint="Included with Business and Premium plans."
        canViewBilling={access.can("billing.view")}
      />
    );
  }

  const basePath = `/app/${businessId}`;
  const currency = access.business.currency.trim();
  const today = todayInTimeZone(access.business.timezone);
  const q = firstString(query.q) ?? "";
  const status = firstString(query.status) ?? "all";
  const fromDate = firstString(query.from) ?? "";
  const toDate = firstString(query.to) ?? "";
  const canPayments = access.can("payments.view");

  const [invoices, summary] = await Promise.all([
    listInvoices(user.id, businessId, { q, status, fromDate, toDate, today }),
    getInvoiceSummary(user.id, businessId, today),
  ]);

  const hasFilters = Boolean(q || fromDate || toDate || status !== "all");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Invoices</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Invoices &amp; receivables
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Create numbered invoices, track balances and due dates, record payments, and share or export invoice copies.
          </p>
        </div>
        {access.can("invoices.manage") ? (
          <Link href={`${basePath}/invoices/new`} className={buttonVariants({ size: "sm", className: "w-fit" })}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            New invoice
          </Link>
        ) : null}
      </div>

      {query.created === "1" ? <Alert variant="success">Invoice created.</Alert> : null}
      {!canPayments ? (
        <Alert variant="warning" title="Payment data is restricted">
          Your role can view invoices but not payments, so paid amounts and outstanding balances are hidden. Ask an owner
          for payments.view to see balances and effective status.
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Total billed</p>
            <p className="mt-1 text-xl font-semibold text-navy-900">
              {canPayments ? formatAmount(summary.totalBilled, currency) : "Restricted"}
            </p>
            <p className="mt-1 text-xs text-slate-500">{summary.totalInvoices} invoices</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Outstanding</p>
            <p className="mt-1 text-xl font-semibold text-amber-700">
              {canPayments ? formatAmount(summary.totalOutstanding, currency) : "Restricted"}
            </p>
            <p className="mt-1 text-xs text-slate-500">Unpaid balances across issued invoices</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Overdue</p>
            <p className="mt-1 text-xl font-semibold text-red-700">
              {canPayments ? formatAmount(summary.overdueAmount, currency) : "Restricted"}
            </p>
            <p className="mt-1 text-xs text-slate-500">{summary.overdueCount} overdue invoices</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Paid / drafts</p>
            <p className="mt-1 text-xl font-semibold text-emerald-700">
              {summary.paidCount} paid
            </p>
            <p className="mt-1 text-xs text-slate-500">{summary.draftCount} drafts</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-4 sm:p-5">
          <form
            method="get"
            action={`${basePath}/invoices`}
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
          >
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
                  placeholder="Invoice number, customer, notes…"
                  className="pl-9"
                  maxLength={120}
                />
              </div>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Status
              <Select name="status" defaultValue={status} className="mt-1">
                <option value="all">All statuses</option>
                {INVOICE_STATUSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Issue date from
              <Input name="from" type="date" defaultValue={fromDate} className="mt-1" />
            </label>
            <label className="text-xs font-medium text-slate-600">
              Issue date to
              <Input name="to" type="date" defaultValue={toDate} className="mt-1" />
            </label>
            <div className="flex gap-2 sm:col-span-2 lg:col-span-5">
              <button type="submit" className={buttonVariants({ size: "sm" })}>
                Apply filters
              </button>
              <Link href={`${basePath}/invoices`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                Clear
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      {invoices.length === 0 ? (
        <EmptyState
          icon={<FileText aria-hidden="true" className="h-5 w-5" />}
          title={hasFilters ? "No invoices match these filters" : "No invoices yet"}
          description={
            hasFilters
              ? "Try clearing the search or widening the issue date range."
              : "Create your first invoice to track what customers owe, due dates, and payments received."
          }
          action={
            access.can("invoices.manage") ? (
              <Link href={`${basePath}/invoices/new`} className={buttonVariants({ size: "sm" })}>
                <Plus aria-hidden="true" className="h-4 w-4" />
                Create invoice
              </Link>
            ) : undefined
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 font-semibold">Invoice</th>
                    <th className="px-4 py-3 font-semibold">Customer</th>
                    <th className="px-4 py-3 font-semibold">Issued</th>
                    <th className="px-4 py-3 font-semibold">Due</th>
                    <th className="px-4 py-3 text-right font-semibold">Total</th>
                    <th className="px-4 py-3 text-right font-semibold">Balance</th>
                    <th className="px-4 py-3 text-right font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((invoice) => (
                    <tr key={invoice.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <Link
                          href={`${basePath}/invoices/${invoice.id}`}
                          className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                        >
                          {invoice.invoiceNumber}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {invoice.itemCount} item{invoice.itemCount === 1 ? "" : "s"}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{invoice.customerName ?? "Walk-in / no customer"}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{formatDate(invoice.issueDate)}</td>
                      <td
                        className={cn(
                          "px-4 py-3 text-xs",
                          invoice.status === "overdue" ? "font-semibold text-red-700" : "text-slate-500",
                        )}
                      >
                        {formatDate(invoice.dueDate)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-navy-900">
                        {formatAmount(invoice.total, currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-700">
                        {canPayments ? formatAmount(invoice.balance, currency) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canPayments ? (
                          <InvoiceStatusBadge status={invoice.status} />
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                            <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
                            Restricted
                          </span>
                        )}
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
