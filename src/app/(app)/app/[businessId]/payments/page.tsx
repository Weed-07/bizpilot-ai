import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard, FileText, Search, Wallet } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { PAYMENT_METHODS, paymentMethodLabel } from "@/lib/operations";
import { listPayments, summarizePayments } from "@/lib/payments/queries";
import { getPaymentProviderStatuses } from "@/lib/payments/providers";
import { cn, formatAmount, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Payments" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstString(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function PaymentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: SearchParams;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("payments.view")) {
    return (
      <EmptyState
        title="Payments unavailable"
        description="Your role does not include permission to view payments in this workspace."
      />
    );
  }

  const basePath = `/app/${businessId}`;
  const currency = access.business.currency.trim();
  const q = firstString(query.q) ?? "";
  const method = firstString(query.method) ?? "all";
  const source = firstString(query.source) ?? "all";
  const fromDate = firstString(query.from) ?? "";
  const toDate = firstString(query.to) ?? "";
  const payments = await listPayments(user.id, businessId, {
    q,
    method,
    source,
    fromDate,
    toDate,
    timeZone: access.business.timezone,
  });
  const summary = summarizePayments(payments);
  const providers = getPaymentProviderStatuses();
  const hasFilters = Boolean(q || method !== "all" || source !== "all" || fromDate || toDate);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Payments</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Payments received
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Review payments recorded against invoices and sales. Record new invoice payments from the invoice detail page.
          </p>
        </div>
        <Link href={`${basePath}/invoices`} className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}>
          <FileText aria-hidden="true" className="h-4 w-4" />
          Go to invoices
        </Link>
      </div>

      <Alert variant="info" title="Manual payment records only">
        Live mobile money and card collection is not connected in this workspace. Record payments after you confirm the
        money has been received.
      </Alert>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Payments in view</p>
            <p className="mt-1 text-xl font-semibold text-navy-900">{formatAmount(summary.total, currency)}</p>
            <p className="mt-1 text-xs text-slate-500">{summary.count} payments</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Invoice payments</p>
            <p className="mt-1 text-xl font-semibold text-brand-700">{formatAmount(summary.invoiceTotal, currency)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Sale payments</p>
            <p className="mt-1 text-xl font-semibold text-slate-700">{formatAmount(summary.saleTotal, currency)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Average payment</p>
            <p className="mt-1 text-xl font-semibold text-navy-900">{formatAmount(summary.average, currency)}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-4 sm:p-5">
          <form
            method="get"
            action={`${basePath}/payments`}
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end"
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
                  placeholder="Reference, invoice, sale, customer…"
                  className="pl-9"
                  maxLength={120}
                />
              </div>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Method
              <Select name="method" defaultValue={method} className="mt-1">
                <option value="all">All methods</option>
                {PAYMENT_METHODS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Source
              <Select name="source" defaultValue={source} className="mt-1">
                <option value="all">Invoices &amp; sales</option>
                <option value="invoice">Invoices</option>
                <option value="sale">Sales</option>
              </Select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              From
              <Input name="from" type="date" defaultValue={fromDate} className="mt-1" />
            </label>
            <label className="text-xs font-medium text-slate-600">
              To
              <Input name="to" type="date" defaultValue={toDate} className="mt-1" />
            </label>
            <div className="flex gap-2 sm:col-span-2 lg:col-span-6">
              <button type="submit" className={buttonVariants({ size: "sm" })}>
                Apply filters
              </button>
              <Link href={`${basePath}/payments`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                Clear
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      {payments.length === 0 ? (
        <EmptyState
          icon={<Wallet aria-hidden="true" className="h-5 w-5" />}
          title={hasFilters ? "No payments match these filters" : "No payments recorded yet"}
          description={
            hasFilters
              ? "Try clearing the search or widening the payment date range."
              : "Record a payment on an issued invoice or record a sale with a payment amount to see it here."
          }
          action={
            <Link href={`${basePath}/invoices`} className={buttonVariants({ size: "sm" })}>
              Open invoices
            </Link>
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Source</th>
                    <th className="px-4 py-3 font-semibold">Customer</th>
                    <th className="px-4 py-3 font-semibold">Method</th>
                    <th className="px-4 py-3 font-semibold">Reference</th>
                    <th className="px-4 py-3 font-semibold">Recorded by</th>
                    <th className="px-4 py-3 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr key={payment.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                      <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(payment.paidAt)}</td>
                      <td className="px-4 py-3">
                        {payment.source === "invoice" && payment.invoiceId ? (
                          <Link
                            href={`${basePath}/invoices/${payment.invoiceId}`}
                            className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                          >
                            {payment.invoiceNumber}
                          </Link>
                        ) : payment.saleId ? (
                          <Link
                            href={`${basePath}/sales/${payment.saleId}`}
                            className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                          >
                            {payment.saleNumber}
                          </Link>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                        <p className="mt-0.5 text-[11px] uppercase tracking-wide text-slate-400">
                          {payment.source}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{payment.customerName ?? "Walk-in"}</td>
                      <td className="px-4 py-3 text-slate-700">{paymentMethodLabel(payment.method)}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{payment.reference ?? "—"}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{payment.createdByName ?? "—"}</td>
                      <td className="px-4 py-3 text-right font-semibold text-navy-900">
                        {formatAmount(payment.amount, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <CreditCard aria-hidden="true" className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-navy-900">Payment provider integrations</h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Provider adapters exist for future online collection, but callbacks and live charges are not active. Each
            provider reports its own configuration status.
          </p>
          <ul className="mt-3 space-y-2">
            {providers.map((provider) => (
              <li
                key={provider.id}
                className="flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="flex items-center gap-2 font-medium text-navy-900">
                  {provider.label}
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      provider.configured ? "bg-amber-50 text-amber-700" : "bg-slate-200 text-slate-600",
                    )}
                  >
                    {provider.configured ? "Adapter not implemented" : "Not configured"}
                  </span>
                </span>
                <span className="text-xs text-slate-500">{provider.message}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
