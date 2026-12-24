import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { InvoiceStatusBadge } from "@/components/invoices/status-badge";
import { PrintButton } from "@/components/ui/print-button";
import { buttonVariants } from "@/components/ui/button";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { todayInTimeZone } from "@/lib/date-range";
import { getBusinessInvoiceIdentity, getInvoiceDetail } from "@/lib/invoices/queries";
import { paymentMethodLabel } from "@/lib/operations";
import { formatAmount, formatDate, formatQuantity } from "@/lib/utils";
import { UUID_REGEX } from "@/lib/validation/common";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Invoice print view" };

export default async function InvoicePrintPage({
  params,
}: {
  params: Promise<{ businessId: string; invoiceId: string }>;
}) {
  const { businessId, invoiceId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("invoices.view") || !UUID_REGEX.test(invoiceId)) notFound();
  const today = todayInTimeZone(access.business.timezone);
  const [detail, identity] = await Promise.all([
    getInvoiceDetail(user.id, businessId, invoiceId, today),
    getBusinessInvoiceIdentity(user.id, businessId),
  ]);
  if (!detail) notFound();
  const { invoice, items, payments } = detail;
  const currency = access.business.currency.trim();
  const canPaymentsView = access.can("payments.view");
  const basePath = `/app/${businessId}`;
  const pdfHref = `/api/businesses/${businessId}/invoices/${invoice.id}/pdf`;

  return (
    <div className="space-y-5 print:space-y-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`${basePath}/invoices/${invoice.id}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to invoice
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <a href={pdfHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Download aria-hidden="true" className="h-4 w-4" />
            Download PDF
          </a>
          <PrintButton />
        </div>
      </div>

      <article className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-8 shadow-card print:max-w-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="flex items-start gap-3">
            {identity?.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={identity.logoUrl} alt="" className="h-12 w-12 rounded-xl object-cover" />
            ) : null}
            <div>
              <h1 className="text-xl font-semibold text-navy-900">{identity?.name ?? access.business.name}</h1>
              <div className="mt-1 space-y-0.5 text-xs leading-relaxed text-slate-500">
                {identity?.address ? <p>{identity.address}</p> : null}
                {identity && (identity.city || identity.country) ? (
                  <p>{[identity.city, identity.country].filter(Boolean).join(", ")}</p>
                ) : null}
                {identity?.contactEmail ? <p>{identity.contactEmail}</p> : null}
                {identity?.contactPhone ? <p>{identity.contactPhone}</p> : null}
                {identity?.website ? <p>{identity.website}</p> : null}
              </div>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Invoice</p>
            <p className="mt-1 font-mono text-lg font-semibold text-navy-900">{invoice.invoiceNumber}</p>
            <div className="mt-2 flex justify-end">
              <InvoiceStatusBadge status={invoice.status} />
            </div>
          </div>
        </header>

        <section className="grid gap-4 border-b border-slate-200 py-5 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Billed to</p>
            <p className="mt-1 font-medium text-navy-900">{invoice.customerName ?? "Walk-in / no customer"}</p>
          </div>
          <div className="space-y-1 text-sm sm:text-right">
            <p>
              <span className="text-slate-500">Issue date: </span>
              <span className="font-medium text-navy-900">{formatDate(invoice.issueDate)}</span>
            </p>
            <p>
              <span className="text-slate-500">Due date: </span>
              <span className="font-medium text-navy-900">{formatDate(invoice.dueDate)}</span>
            </p>
            <p>
              <span className="text-slate-500">Currency: </span>
              <span className="font-medium text-navy-900">{currency}</span>
            </p>
          </div>
        </section>

        <table className="mt-5 w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-300 text-xs uppercase tracking-wide text-slate-500">
              <th className="py-2 font-semibold">Description</th>
              <th className="py-2 text-right font-semibold">Qty</th>
              <th className="py-2 text-right font-semibold">Unit price</th>
              <th className="py-2 text-right font-semibold">Discount</th>
              <th className="py-2 text-right font-semibold">Tax</th>
              <th className="py-2 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-b border-slate-100">
                <td className="py-2.5 font-medium text-navy-900">{item.description}</td>
                <td className="py-2.5 text-right text-slate-700">{formatQuantity(item.quantity)}</td>
                <td className="py-2.5 text-right text-slate-700">{formatAmount(item.unitPrice, currency)}</td>
                <td className="py-2.5 text-right text-slate-700">{formatAmount(item.discount, currency)}</td>
                <td className="py-2.5 text-right text-slate-500">{item.taxRate}%</td>
                <td className="py-2.5 text-right font-semibold text-navy-900">{formatAmount(item.lineTotal, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <section className="mt-5 flex justify-end">
          <dl className="w-full max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Subtotal</dt>
              <dd>{formatAmount(invoice.subtotal, currency)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Discounts</dt>
              <dd>−{formatAmount(invoice.discountTotal, currency)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Tax</dt>
              <dd>{formatAmount(invoice.taxTotal, currency)}</dd>
            </div>
            <div className="flex justify-between gap-4 border-t border-slate-300 pt-1.5 text-base font-semibold">
              <dt>Total</dt>
              <dd>{formatAmount(invoice.total, currency)}</dd>
            </div>
            {canPaymentsView ? (
              <>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Paid</dt>
                  <dd>{formatAmount(invoice.paid, currency)}</dd>
                </div>
                <div className="flex justify-between gap-4 font-semibold">
                  <dt>Balance due</dt>
                  <dd>{formatAmount(invoice.balance, currency)}</dd>
                </div>
              </>
            ) : null}
          </dl>
        </section>

        {canPaymentsView && payments.length > 0 ? (
          <section className="mt-6 border-t border-slate-200 pt-4">
            <h2 className="text-sm font-semibold text-navy-900">Payments received</h2>
            <table className="mt-2 w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 uppercase tracking-wide text-slate-500">
                  <th className="py-1.5 font-semibold">Date</th>
                  <th className="py-1.5 font-semibold">Method</th>
                  <th className="py-1.5 font-semibold">Reference</th>
                  <th className="py-1.5 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.id} className="border-b border-slate-100 last:border-0">
                    <td className="py-1.5 text-slate-600">{formatDate(payment.paidAt)}</td>
                    <td className="py-1.5 text-slate-700">{paymentMethodLabel(payment.method)}</td>
                    <td className="py-1.5 text-slate-600">{payment.reference ?? "—"}</td>
                    <td className="py-1.5 text-right font-medium text-navy-900">
                      {formatAmount(payment.amount, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}

        {invoice.notes ? (
          <section className="mt-6 border-t border-slate-200 pt-4 text-sm leading-relaxed text-slate-600">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Notes</h2>
            <p className="mt-1.5 whitespace-pre-line">{invoice.notes}</p>
          </section>
        ) : null}
        {invoice.cancelledReason ? (
          <p className="mt-4 text-xs text-red-700">Cancelled: {invoice.cancelledReason}</p>
        ) : null}
      </article>
    </div>
  );
}
