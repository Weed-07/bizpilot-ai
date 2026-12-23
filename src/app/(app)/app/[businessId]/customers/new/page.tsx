import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CustomerForm } from "@/components/customers/customer-form";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Add customer" };

export default async function NewCustomerPage({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;

  if (!access.can("customers.manage")) {
    return (
      <EmptyState
        title="Permission required"
        description="Your role does not include permission to add customers in this workspace."
        action={
          <Link href={`${basePath}/customers`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Back to customers
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">CRM</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">Add customer</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Create a customer profile so sales, invoices, payments, and balances can be linked to the right person.
          </p>
        </div>
        <Link
          href={`${basePath}/customers`}
          className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to customers
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Customer details</CardTitle>
          <CardDescription>Only the name is required. Add contact details and notes to build a useful profile.</CardDescription>
        </CardHeader>
        <CardContent>
          <CustomerForm businessId={businessId} />
        </CardContent>
      </Card>
    </div>
  );
}
