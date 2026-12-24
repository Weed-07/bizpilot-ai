import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Lock } from "lucide-react";
import { updateInvoiceAction } from "@/actions/invoices";
import { InvoiceForm } from "@/components/invoices/invoice-form";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { todayInTimeZone } from "@/lib/date-range";
import { getInvoiceDetail, listInvoiceFormOptions } from "@/lib/invoices/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Edit invoice" };

export default async function EditInvoicePage({
  params,
}: {
  params: Promise<{ businessId: string; invoiceId: string }>;
}) {
  const { businessId, invoiceId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;
  if (!access.can("invoices.manage")) {
    return (
      <EmptyState
        title="Permission required"
        description="Your role does not include permission to edit invoices in this workspace."
        action={
          <Link href={`${basePath}/invoices/${invoiceId}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Back to invoice
          </Link>
        }
      />
    );
  }
  const today = todayInTimeZone(access.business.timezone);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invoiceId)) notFound();
  const detail = await getInvoiceDetail(user.id, businessId, invoiceId, today);
  if (!detail) notFound();
  const { invoice, items, payments } = detail;
  const blockedReason =
    !access.can("payments.view")
      ? "Editing invoices requires permission to view payment records so existing payments are protected."
      : invoice.status === "cancelled"
        ? "Cancelled invoices are read-only."
        : invoice.status === "paid"
          ? "Paid invoices cannot be edited."
          : payments.length > 0
            ? "This invoice already has payments recorded. Line items and totals are locked to keep payment records consistent."
            : null;

  if (blockedReason) {
    return (
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Edit invoice</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            {invoice.invoiceNumber}
          </h1>
        </div>
        <EmptyState
          icon={<Lock aria-hidden="true" className="h-5 w-5" />}
          title="This invoice cannot be edited"
          description={blockedReason}
          action={
            <Link
              href={`${basePath}/invoices/${invoice.id}`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Back to invoice
            </Link>
          }
        />
      </div>
    );
  }

  const { products, customers } = await listInvoiceFormOptions(user.id, businessId);
  const editableStatus: "draft" | "pending" = invoice.status === "draft" ? "draft" : "pending";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Edit invoice</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            {invoice.invoiceNumber}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Update customer, dates, line items, discounts, or notes. Saving replaces the line items and writes an audit entry.
          </p>
        </div>
        <Link
          href={`${basePath}/invoices/${invoice.id}`}
          className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to invoice
        </Link>
      </div>
      <InvoiceForm
        businessId={businessId}
        currency={access.business.currency.trim()}
        products={products}
        customers={customers}
        action={updateInvoiceAction}
        initial={{
          id: invoice.id,
          customerId: invoice.customerId,
          issueDate: invoice.issueDate,
          dueDate: invoice.dueDate,
          status: editableStatus,
          discountTotal: invoice.discountTotal,
          notes: invoice.notes,
          items: items.map((item) => ({
            productId: item.productId,
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            discount: item.discount,
            taxRate: item.taxRate,
          })),
        }}
        submitLabel="Save changes"
      />
    </div>
  );
}
