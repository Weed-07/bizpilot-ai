import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createInvoiceAction } from "@/actions/invoices";
import { InvoiceForm } from "@/components/invoices/invoice-form";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PlanFeatureUpsell } from "@/components/billing/plan-feature-upsell";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { hasActivePlanFeature } from "@/lib/billing/plans";
import { addDaysToDateString, todayInTimeZone } from "@/lib/date-range";
import { listInvoiceFormOptions } from "@/lib/invoices/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "New invoice" };

export default async function NewInvoicePage({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;
  if (!access.can("invoices.manage")) {
    return (
      <EmptyState
        title="Permission required"
        description="Your role does not include permission to create invoices in this workspace."
        action={
          <Link href={`${basePath}/invoices`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Back to invoices
          </Link>
        }
      />
    );
  }
  if (!(await hasActivePlanFeature(user.id, businessId, "invoices"))) {
    return (
      <PlanFeatureUpsell
        businessId={businessId}
        title="Invoices are not included in your current plan"
        description="Upgrade to the Business plan or higher to create and send invoices for this workspace."
        planHint="Included with Business and Premium plans."
        canViewBilling={access.can("billing.view")}
      />
    );
  }

  const { products, customers } = await listInvoiceFormOptions(user.id, businessId);
  const today = todayInTimeZone(access.business.timezone);
  const due = addDaysToDateString(today, 14);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">New invoice</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">Create invoice</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Add catalog products or custom lines. A sequential invoice number is assigned when you save.
          </p>
        </div>
        <Link
          href={`${basePath}/invoices`}
          className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to invoices
        </Link>
      </div>
      <InvoiceForm
        businessId={businessId}
        currency={access.business.currency.trim()}
        products={products}
        customers={customers}
        action={createInvoiceAction}
        initial={{
          id: "",
          customerId: null,
          issueDate: today,
          dueDate: due,
          status: "pending",
          discountTotal: 0,
          notes: null,
          items: [],
        }}
        submitLabel="Create invoice"
      />
    </div>
  );
}
