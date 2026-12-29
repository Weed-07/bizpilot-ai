import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Download,
  FileText,
  Pencil,
  Printer,
  Wallet,
} from "lucide-react";
import {
  CancelInvoiceForm,
  IssueInvoiceForm,
  RecordPaymentForm,
  ShareInvoiceButton,
} from "@/components/invoices/invoice-actions";
import { InvoiceStatusBadge } from "@/components/invoices/status-badge";
import { PlanFeatureUpsell } from "@/components/billing/plan-feature-upsell";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { hasActivePlanFeature } from "@/lib/billing/plans";
import { todayInTimeZone } from "@/lib/date-range";
import { getEnabledPaymentMethodsForBusiness, getInvoiceDetail } from "@/lib/invoices/queries";
import { paymentMethodLabel } from "@/lib/operations";
import { getPaymentProviderStatuses } from "@/lib/payments/providers";
import { cn, formatAmount, formatDate, formatDateTime, formatQuantity } from "@/lib/utils";
import { UUID_REGEX } from "@/lib/validation/common";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Invoice detail" };

export default async function InvoiceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; invoiceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { businessId, invoiceId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;
  if (!access.can("invoices.view")) {
    return (
      <EmptyState
        title="Invoice unavailable"
        description="Your role does not include permission to view invoices in this workspace."
      />
    );
  }
  if (!UUID_REGEX.test(invoiceId)) notFound();
  if (!(await hasActivePlanFeature(user.id, businessId, "invoices"))) {
    return (
      <PlanFeatureUpsell
        businessId={businessId}
        title="Invoices are not included in your current plan"
        description="This invoice is safely preserved. Upgrade to an active Business or Premium plan to view and manage invoices again."
        planHint="Included with Business and Premium plans."
        canViewBilling={access.can("billing.view")}
      />
    );
  }
  const today = todayInTimeZone(access.business.timezone);
  const detail = await getInvoiceDetail(user.id, businessId, invoiceId, today);
  if (!detail) notFound();

  const { invoice, items, payments } = detail;
  const currency = access.business.currency.trim();
  const canManage = access.can("invoices.manage");
  const canPaymentsView = access.can("payments.view");
  const canPaymentsManage = access.can("payments.manage");
  const isCancelled = invoice.status === "cancelled";
  const isPaid = invoice.status === "paid";
  const canRecordPayment =
    canPaymentsManage && canPaymentsView && !isCancelled && invoice.status !== "draft" && invoice.balance > 0.004;
  const canEdit =
    canManage && canPaymentsView && !isCancelled && !isPaid && payments.length === 0;
  const canCancel =
    canManage && canPaymentsView && !isCancelled && !isPaid && payments.length === 0;
  const enabledMethods = canPaymentsManage
    ? await getEnabledPaymentMethodsForBusiness(user.id, businessId)
    : [];
  const providerStatuses = getPaymentProviderStatuses();
  const mobileProviders = providerStatuses.filter(
    (provider) => provider.id === "mtn_momo" || provider.id === "airtel_money",
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Invoice</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
              {invoice.invoiceNumber}
            </h1>
            <InvoiceStatusBadge status={invoice.status} />
          </div>
          <p className="mt-2 text-sm text-slate-600">
            {invoice.customerName ?? "Walk-in / no customer"} · Issued {formatDate(invoice.issueDate)} · Due{" "}
            <span className={cn(invoice.status === "overdue" && "font-semibold text-red-700")}>
              {formatDate(invoice.dueDate)}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`${basePath}/invoices`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            All invoices
          </Link>
          {canEdit ? (
            <Link href={`${basePath}/invoices/${invoice.id}/edit`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              <Pencil aria-hidden="true" className="h-4 w-4" />
              Edit
            </Link>
          ) : null}
          <Link
            href={`${basePath}/invoices/${invoice.id}/print`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Printer aria-hidden="true" className="h-4 w-4" />
            Print view
          </Link>
          <a
            href={`/api/businesses/${businessId}/invoices/${invoice.id}/pdf`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Download aria-hidden="true" className="h-4 w-4" />
            Download PDF
          </a>
          <ShareInvoiceButton path={`${basePath}/invoices/${invoice.id}/print`} />
        </div>
      </div>

      {query.created === "1" ? <Alert variant="success">Invoice created.</Alert> : null}
      {isCancelled ? (
        <Alert variant="warning" title="This invoice is cancelled">
          {invoice.cancelledReason ? `Reason: ${invoice.cancelledReason}. ` : ""}
          Cancelled invoices are read-only and excluded from outstanding balances.
        </Alert>
      ) : null}
      {!canPaymentsView ? (
        <Alert variant="warning" title="Payment data is restricted">
          Your role can view invoices but not payments, so paid amounts, balances, and payment history are hidden.
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.4fr_0.6fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Line items
              </CardTitle>
              <CardDescription>
                {items.length} line item{items.length === 1 ? "" : "s"} · Currency {currency}
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead>
                    <tr className="border-y border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-2.5 font-semibold">Description</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Qty</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Unit price</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Discount</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Tax</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Line total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id} className="border-b border-slate-100 last:border-0">
                        <td className="px-4 py-2.5 font-medium text-navy-900">{item.description}</td>
                        <td className="px-4 py-2.5 text-right text-slate-700">{formatQuantity(item.quantity)}</td>
                        <td className="px-4 py-2.5 text-right text-slate-700">{formatAmount(item.unitPrice, currency)}</td>
                        <td className="px-4 py-2.5 text-right text-slate-700">{formatAmount(item.discount, currency)}</td>
                        <td className="px-4 py-2.5 text-right text-slate-500">{item.taxRate}%</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-navy-900">
                          {formatAmount(item.lineTotal, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <dl className="space-y-2 p-4 text-sm sm:ml-auto sm:max-w-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Subtotal</dt>
                  <dd className="font-medium">{formatAmount(invoice.subtotal, currency)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Discounts</dt>
                  <dd className="font-medium">−{formatAmount(invoice.discountTotal, currency)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Tax</dt>
                  <dd className="font-medium">{formatAmount(invoice.taxTotal, currency)}</dd>
                </div>
                <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 text-base">
                  <dt className="font-semibold">Total</dt>
                  <dd className="font-semibold">{formatAmount(invoice.total, currency)}</dd>
                </div>
                {canPaymentsView ? (
                  <>
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-500">Paid</dt>
                      <dd className="font-medium">{formatAmount(invoice.paid, currency)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-500">Balance</dt>
                      <dd className={cn("font-semibold", invoice.balance > 0 ? "text-amber-700" : "text-emerald-700")}>
                        {formatAmount(invoice.balance, currency)}
                      </dd>
                    </div>
                  </>
                ) : null}
              </dl>
              {invoice.notes ? (
                <div className="border-t border-slate-100 px-4 py-3 text-sm leading-relaxed text-slate-600">
                  <span className="font-medium text-navy-900">Notes: </span>
                  {invoice.notes}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {canPaymentsView ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Wallet aria-hidden="true" className="h-5 w-5 text-brand-600" />
                  Payment history
                </CardTitle>
                <CardDescription>
                  {payments.length === 0
                    ? "No payments have been recorded against this invoice."
                    : `${payments.length} payment${payments.length === 1 ? "" : "s"} recorded.`}
                </CardDescription>
              </CardHeader>
              <CardContent className={payments.length === 0 ? "" : "p-0"}>
                {payments.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    {invoice.status === "draft"
                      ? "Issue this invoice before recording a payment."
                      : "Record a payment when money is received."}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                          <th className="px-4 py-2.5 font-semibold">Date</th>
                          <th className="px-4 py-2.5 font-semibold">Method</th>
                          <th className="px-4 py-2.5 font-semibold">Reference</th>
                          <th className="px-4 py-2.5 font-semibold">Recorded by</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {payments.map((payment) => (
                          <tr key={payment.id} className="border-b border-slate-100 last:border-0">
                            <td className="px-4 py-2.5 text-xs text-slate-500">{formatDate(payment.paidAt)}</td>
                            <td className="px-4 py-2.5 text-slate-700">{paymentMethodLabel(payment.method)}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-600">{payment.reference ?? "—"}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-600">{payment.createdByName ?? "—"}</td>
                            <td className="px-4 py-2.5 text-right font-semibold text-navy-900">
                              {formatAmount(payment.amount, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-5">
          {canRecordPayment ? (
            <Card>
              <CardHeader>
                <CardTitle>Record payment</CardTitle>
                <CardDescription>
                  Log money received against this invoice. Balance updates atomically with the invoice status.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <RecordPaymentForm
                  businessId={businessId}
                  invoiceId={invoice.id}
                  currency={currency}
                  balance={invoice.balance}
                  enabledMethods={enabledMethods}
                  today={today}
                />
                {mobileProviders.length > 0 ? (
                  <Alert variant="info" title="Mobile money providers">
                    <ul className="space-y-1">
                      {mobileProviders.map((provider) => (
                        <li key={provider.id}>
                          <span className="font-medium">{provider.label}:</span> {provider.message}
                        </li>
                      ))}
                    </ul>
                  </Alert>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {canManage && invoice.status === "draft" ? (
            <Card>
              <CardHeader>
                <CardTitle>Issue invoice</CardTitle>
                <CardDescription>Drafts are not counted as receivables and cannot accept payments.</CardDescription>
              </CardHeader>
              <CardContent>
                <IssueInvoiceForm businessId={businessId} invoiceId={invoice.id} />
              </CardContent>
            </Card>
          ) : null}

          {canCancel ? (
            <Card>
              <CardHeader>
                <CardTitle>Cancel invoice</CardTitle>
                <CardDescription>Use for invoices issued in error or cancelled before payment.</CardDescription>
              </CardHeader>
              <CardContent>
                <CancelInvoiceForm
                  businessId={businessId}
                  invoiceId={invoice.id}
                  invoiceNumber={invoice.invoiceNumber}
                />
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Invoice info</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Created</span>
                <span className="text-right text-slate-700">{formatDateTime(invoice.createdAt)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Created by</span>
                <span className="text-right text-slate-700">{invoice.createdByName ?? "—"}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Currency</span>
                <span className="text-right text-slate-700">{currency}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Payments</span>
                <span className="text-right text-slate-700">{canPaymentsView ? invoice.paymentCount : "Restricted"}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
