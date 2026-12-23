import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SaleForm } from "@/components/sales/sale-form";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { listCustomers } from "@/lib/customers/queries";
import { withUserContext } from "@/lib/db/tenant";
import { listSaleFormProducts } from "@/lib/sales/form-options";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "New sale" };

export default async function NewSalePage({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;

  if (!access.can("sales.manage")) {
    return (
      <EmptyState
        title="Permission required"
        description="Your role does not include permission to record sales in this workspace."
        action={
          <Link href={`${basePath}/sales`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Back to sales
          </Link>
        }
      />
    );
  }

  const [products, customers, businessRows] = await Promise.all([
    listSaleFormProducts(user.id, businessId),
    listCustomers(user.id, businessId, { segment: "all" }),
    withUserContext(user.id, (tx) =>
      tx<{ enabled_payment_methods: string[] }[]>`
        select enabled_payment_methods::text[] as enabled_payment_methods
        from public.businesses
        where id = ${access.business.id}::uuid
        limit 1
      `,
    ),
  ]);
  const enabledMethods = businessRows[0]?.enabled_payment_methods ?? ["cash"];
  const currency = access.business.currency.trim();

  if (products.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">New sale</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">Record a sale</h1>
        </div>
        <EmptyState
          title="Add a product before recording a sale"
          description="Your catalog has no active products yet. Add at least one product so it can be included in a sale."
          action={
            access.can("products.manage") ? (
              <Link href={`${basePath}/inventory/new`} className={buttonVariants({ size: "sm" })}>
                Add product
              </Link>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">New sale</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">Record a sale</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Totals recalculate as you add products. Stock and payment records are saved together in one transaction.
          </p>
        </div>
        <Link
          href={`${basePath}/sales`}
          className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to sales
        </Link>
      </div>

      {enabledMethods.length === 0 ? (
        <Alert variant="warning" title="No payment methods enabled">
          Enable at least one payment method in business settings, or record the sale as fully unpaid with a customer.
        </Alert>
      ) : null}

      <SaleForm
        businessId={businessId}
        currency={currency}
        products={products}
        customers={customers.map((customer) => ({
          id: customer.id,
          name: customer.name,
          phone: customer.phone,
          customerReference: customer.customerReference,
        }))}
        enabledPaymentMethods={enabledMethods}
      />
    </div>
  );
}
