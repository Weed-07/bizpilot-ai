import type { Metadata } from "next";
import { Tags } from "lucide-react";
import { CategoryManager } from "@/components/inventory/category-manager";
import { InventoryNav } from "@/components/inventory/inventory-nav";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { listCategories } from "@/lib/inventory/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Product categories" };

export default async function CategoriesPage({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("products.view") && !access.can("categories.manage")) {
    return (
      <EmptyState
        title="Categories unavailable"
        description="Your role does not include permission to view product categories."
      />
    );
  }
  const canManage = access.can("categories.manage");
  const categories = await listCategories(user.id, businessId, canManage);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Inventory</p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">Categories</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Group products into categories for easier browsing and sales-by-category analytics.
        </p>
      </div>

      <InventoryNav businessId={businessId} active="/categories" />

      {canManage ? (
        <CategoryManager businessId={businessId} categories={categories} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Tags aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Categories
            </CardTitle>
            <CardDescription>You can view categories but not manage them.</CardDescription>
          </CardHeader>
          <CardContent>
            {categories.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
                No categories yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {categories.map((category) => (
                  <li
                    key={category.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  >
                    <span className="font-medium text-navy-900">{category.name}</span>
                    <span className="text-xs text-slate-500">
                      {category.productCount} product{category.productCount === 1 ? "" : "s"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
