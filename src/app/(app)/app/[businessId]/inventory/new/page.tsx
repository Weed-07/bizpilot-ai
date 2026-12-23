import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ProductForm } from "@/components/inventory/product-form";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { listCategories } from "@/lib/inventory/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Add product" };

export default async function NewProductPage({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;

  if (!access.can("products.manage")) {
    return (
      <EmptyState
        title="Permission required"
        description="Your role does not include permission to add products in this workspace."
        action={
          <Link href={`${basePath}/inventory`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Back to inventory
          </Link>
        }
      />
    );
  }

  const categories = await listCategories(user.id, businessId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Inventory</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">Add product</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Enter product details, pricing, stock settings, and an optional image. Opening stock creates a stock
            movement record.
          </p>
        </div>
        <Link
          href={`${basePath}/inventory`}
          className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to inventory
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Product details</CardTitle>
          <CardDescription>
            Need a new category first?{" "}
            <Link href={`${basePath}/inventory/categories`} className="font-semibold text-brand-700 hover:underline">
              Manage categories
            </Link>
            .
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProductForm businessId={businessId} categories={categories} />
        </CardContent>
      </Card>
    </div>
  );
}
