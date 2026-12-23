import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  FileText,
  Pencil,
  ReceiptText,
  Wallet,
} from "lucide-react";
import { SaleEditForm } from "@/components/sales/sale-edit-form";
import { VoidSaleForm } from "@/components/sales/void-sale-form";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { listCustomers } from "@/lib/customers/queries";
import { SALE_STATUS_LABELS, paymentMethodLabel } from "@/lib/operations";
import { listSaleFormProducts } from "@/lib/sales/form-options";
import { getSaleDetail } from "@/lib/sales/queries";
import { cn, formatAmount, formatDateTime, formatQuantity } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sale detail" };

export default async function SaleDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; saleId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { businessId, saleId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;

  const sale = await getSaleDetail(user.id, businessId, saleId);
  if (!sale) notFound();
  const currency = access.business.currency.trim();
  const editable = sale.sale.status === "completed" && access.can("sales.manage");
  const justCreated = query.created === "1";

  const [products, customers] = editable
    ? await Promise.all([
        listSaleFormProducts(
          user.id,
          businessId,
          sale.items.map((item) => item.productId).filter((id): id is string => Boolean(id)),
        ),
        listCustomers(user.id, businessId, { segment: "all" }),
      ])
    : [[], []];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Sale</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
              {sale.sale.saleNumber}
            </h1>
            <span
              className={cn(
                "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
                sale.sale.status === "completed"
                  ? "bg-emerald-50 text-emerald-700"
                  : sale.sale.status === "cancelled"
                    ? "bg-red-50 text-red-700"
                    : "bg-slate-100 text-slate-600",
              )}
            >
              {SALE_STATUS_LABELS[sale.sale.status] ?? sale.sale.status}
            </span>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            {formatDateTime(sale.sale.soldAt ?? sale.sale.createdAt)} ·{" "}
            {sale.sale.customerName ?? "Walk-in customer"}
            {sale.sale.createdByName ? ` · Recorded by ${sale.sale.createdByName}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`${basePath}/sales`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            All sales
          </Link>
          <Link
            href={`${basePath}/sales/${sale.sale.id}/receipt`}
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            <ReceiptText aria-hidden="true" className="h-4 w-4" />
            Receipt
          </Link>
        </div>
      </div>

      {justCreated ? (
        <Alert variant="success" title="Sale recorded">
          Inventory movements and payment records were saved together with this sale.
        </Alert>
      ) : null}

      {sale.sale.status === "cancelled" ? (
        <Alert variant="warning" title="This sale has been voided">
          {sale.sale.voidReason ? `Reason: ${sale.sale.voidReason}. ` : ""}
          Tracked inventory was restored when the sale was voided. This record is kept for history.
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Items
              </CardTitle>
              <CardDescription>
                {sale.items.length} line item{sale.items.length === 1 ? "" : "s"} in this sale.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-sm">
                  <thead>
                    <tr className="border-y border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-2.5 font-semibold">Product</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Qty</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Unit price</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Discount</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Tax</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Line total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sale.items.map((item) => (
                      <tr key={item.id} className="border-b border-slate-100 last:border-0">
                        <td className="px-4 py-2.5 font-medium text-navy-900">{item.description}</td>
                        <td className="px-4 py-2.5 text-right text-slate-700">{formatQuantity(item.quantity)}</td>
                        <td className="px-4 py-2.5 text-right text-slate-700">
                          {formatAmount(item.unitPrice, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-700">
                          {formatAmount(item.discount, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-500">{item.taxRate}%</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-navy-900">
                          {formatAmount(item.lineTotal, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <dl className="space-y-2 border-t border-slate-200 p-4 text-sm sm:ml-auto sm:max-w-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Subtotal</dt>
                  <dd className="font-medium">{formatAmount(sale.sale.subtotal, currency)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Discounts</dt>
                  <dd className="font-medium">−{formatAmount(sale.sale.discountTotal, currency)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Tax</dt>
                  <dd className="font-medium">{formatAmount(sale.sale.taxTotal, currency)}</dd>
                </div>
                <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 text-base">
                  <dt className="font-semibold">Total</dt>
                  <dd className="font-semibold">{formatAmount(sale.sale.total, currency)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Paid</dt>
                  <dd className="font-medium">{formatAmount(sale.sale.paid, currency)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Balance</dt>
                  <dd className={cn("font-semibold", sale.sale.balance > 0 ? "text-amber-700" : "text-slate-700")}>
                    {formatAmount(sale.sale.balance, currency)}
                  </dd>
                </div>
              </dl>
              {sale.sale.notes ? (
                <div className="border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
                  <span className="font-medium text-navy-900">Notes: </span>
                  {sale.sale.notes}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {editable ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Pencil aria-hidden="true" className="h-5 w-5 text-brand-600" />
                  Edit sale
                </CardTitle>
                <CardDescription>
                  Adjust products, quantities, customer, or notes. Inventory and totals reconcile on save and the
                  edit is written to the audit log.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <SaleEditForm
                  businessId={businessId}
                  sale={sale}
                  currency={currency}
                  products={products}
                  customers={customers.map((customer) => ({
                    id: customer.id,
                    name: customer.name,
                    phone: customer.phone,
                    customerReference: customer.customerReference,
                  }))}
                />
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wallet aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Payments
              </CardTitle>
              <CardDescription>
                {sale.payments.length > 0
                  ? "Payments recorded against this sale."
                  : "No payment has been recorded for this sale."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {sale.payments.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500">
                  {sale.sale.balance > 0
                    ? "The full balance is outstanding on the customer profile."
                    : "Nothing was paid when this sale was recorded."}
                </p>
              ) : (
                <ul className="space-y-2">
                  {sale.payments.map((payment) => (
                    <li key={payment.id} className="rounded-xl border border-slate-200 px-3.5 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-navy-900">
                          {formatAmount(payment.amount, currency)}
                        </span>
                        <span className="text-xs text-slate-500">{formatDateTime(payment.paidAt)}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {paymentMethodLabel(payment.method)}
                        {payment.reference ? ` · Ref ${payment.reference}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              {sale.sale.customerName ? (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-600">
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-emerald-600" />
                  Linked to customer profile: {sale.sale.customerName}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {editable ? (
            <Card className="border-red-200">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-red-700">
                  <Ban aria-hidden="true" className="h-5 w-5" />
                  Void sale
                </CardTitle>
                <CardDescription>
                  Voiding cancels this sale, restores tracked stock, and keeps the record in history for audit.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <VoidSaleForm businessId={businessId} saleId={sale.sale.id} saleNumber={sale.sale.saleNumber} />
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
