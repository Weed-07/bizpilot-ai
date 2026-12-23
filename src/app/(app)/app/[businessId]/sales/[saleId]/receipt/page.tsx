import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PrintButton } from "@/components/sales/print-button";
import { buttonVariants } from "@/components/ui/button";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { SALE_STATUS_LABELS, paymentMethodLabel } from "@/lib/operations";
import { getSaleDetail } from "@/lib/sales/queries";
import { formatAmount, formatDateTime, formatQuantity } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sale receipt" };

export default async function SaleReceiptPage({
  params,
}: {
  params: Promise<{ businessId: string; saleId: string }>;
}) {
  const { businessId, saleId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("sales.view")) notFound();
  const sale = await getSaleDetail(user.id, businessId, saleId);
  if (!sale) notFound();
  const currency = access.business.currency.trim();
  const basePath = `/app/${businessId}`;

  return (
    <div className="space-y-5 print:space-y-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`${basePath}/sales/${sale.sale.id}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to sale
        </Link>
        <PrintButton />
      </div>

      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-7 shadow-card print:max-w-none print:border-0 print:p-0 print:shadow-none">
        <div className="border-b border-dashed border-slate-300 pb-4 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Receipt</p>
          <h1 className="mt-1 text-xl font-semibold text-navy-900">{access.business.name}</h1>
          <p className="mt-1 font-mono text-xs text-slate-600">{sale.sale.saleNumber}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {formatDateTime(sale.sale.soldAt ?? sale.sale.createdAt)}
          </p>
        </div>

        <div className="border-b border-dashed border-slate-300 py-4 text-sm">
          <div className="flex justify-between gap-3">
            <span className="text-slate-500">Customer</span>
            <span className="font-medium text-navy-900">{sale.sale.customerName ?? "Walk-in customer"}</span>
          </div>
          <div className="mt-1 flex justify-between gap-3">
            <span className="text-slate-500">Status</span>
            <span className="font-medium text-navy-900">
              {SALE_STATUS_LABELS[sale.sale.status] ?? sale.sale.status}
            </span>
          </div>
          {sale.sale.createdByName ? (
            <div className="mt-1 flex justify-between gap-3">
              <span className="text-slate-500">Served by</span>
              <span className="font-medium text-navy-900">{sale.sale.createdByName}</span>
            </div>
          ) : null}
        </div>

        <table className="w-full py-4 text-left text-xs">
          <thead>
            <tr className="border-b border-slate-300 text-[10px] uppercase tracking-wide text-slate-500">
              <th className="py-2 font-semibold">Item</th>
              <th className="py-2 text-right font-semibold">Qty</th>
              <th className="py-2 text-right font-semibold">Price</th>
              <th className="py-2 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            {sale.items.map((item) => (
              <tr key={item.id} className="border-b border-slate-100">
                <td className="py-2 pr-2 font-medium text-navy-900">
                  {item.description}
                  {item.discount > 0 ? (
                    <span className="block text-[10px] text-slate-500">
                      Discount {formatAmount(item.discount, currency)}
                    </span>
                  ) : null}
                </td>
                <td className="py-2 text-right text-slate-700">{formatQuantity(item.quantity)}</td>
                <td className="py-2 text-right text-slate-700">{formatAmount(item.unitPrice, currency)}</td>
                <td className="py-2 text-right font-medium text-navy-900">
                  {formatAmount(item.lineTotal, currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="space-y-1.5 border-b border-dashed border-slate-300 py-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-500">Subtotal</dt>
            <dd>{formatAmount(sale.sale.subtotal, currency)}</dd>
          </div>
          {sale.sale.discountTotal > 0 ? (
            <div className="flex justify-between">
              <dt className="text-slate-500">Discounts</dt>
              <dd>−{formatAmount(sale.sale.discountTotal, currency)}</dd>
            </div>
          ) : null}
          {sale.sale.taxTotal > 0 ? (
            <div className="flex justify-between">
              <dt className="text-slate-500">Tax</dt>
              <dd>{formatAmount(sale.sale.taxTotal, currency)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between pt-1 text-base font-semibold text-navy-900">
            <dt>Total</dt>
            <dd>{formatAmount(sale.sale.total, currency)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">Paid</dt>
            <dd>{formatAmount(sale.sale.paid, currency)}</dd>
          </div>
          <div className="flex justify-between font-semibold">
            <dt>Balance due</dt>
            <dd>{formatAmount(sale.sale.balance, currency)}</dd>
          </div>
        </dl>

        {sale.payments.length > 0 ? (
          <div className="py-3 text-xs text-slate-600">
            <p className="mb-1 font-semibold text-navy-900">Payments</p>
            {sale.payments.map((payment) => (
              <p key={payment.id}>
                {formatAmount(payment.amount, currency)} · {paymentMethodLabel(payment.method)}
                {payment.reference ? ` · ${payment.reference}` : ""}
              </p>
            ))}
          </div>
        ) : null}

        {sale.sale.notes ? (
          <p className="border-t border-slate-100 pt-3 text-xs text-slate-600">Note: {sale.sale.notes}</p>
        ) : null}
        <p className="mt-5 text-center text-[11px] text-slate-500">
          Thank you for your business. Generated by BizPilot AI.
        </p>
      </div>
    </div>
  );
}
