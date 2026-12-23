import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, History, Package, SlidersHorizontal } from "lucide-react";
import { InventoryNav } from "@/components/inventory/inventory-nav";
import {
  ProductArchiveToggle,
  ProductDeleteForm,
} from "@/components/inventory/product-actions";
import { ProductForm } from "@/components/inventory/product-form";
import { StockAdjustForm } from "@/components/inventory/stock-adjust-form";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { getProductDetail, listCategories } from "@/lib/inventory/queries";
import { INVENTORY_MOVEMENT_LABELS } from "@/lib/operations";
import { cn, formatAmount, formatDateTime, formatQuantity } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Product detail" };

export default async function ProductDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; productId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { businessId, productId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("products.view") && !access.can("inventory.view")) notFound();

  const result = await getProductDetail(user.id, businessId, productId);
  if (!result) notFound();
  const { product, movements } = result;
  const currency = access.business.currency.trim();
  const basePath = `/app/${businessId}`;
  const canManageProducts = access.can("products.manage");
  const canAdjustStock = access.can("inventory.manage");
  const categories = canManageProducts ? await listCategories(user.id, businessId) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-4">
          {product.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={product.imageUrl}
              alt={product.name}
              className="h-16 w-16 shrink-0 rounded-2xl border border-slate-200 object-cover"
            />
          ) : (
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
              <Package aria-hidden="true" className="h-7 w-7" />
            </span>
          )}
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Product</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">{product.name}</h1>
            <p className="mt-1.5 text-sm text-slate-600">
              {product.sku ? `SKU ${product.sku}` : "No SKU"}
              {product.categoryName ? ` · ${product.categoryName}` : ""} ·{" "}
              {product.isActive ? "Active" : "Archived"}
            </p>
          </div>
        </div>
        <Link
          href={`${basePath}/inventory`}
          className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          All products
        </Link>
      </div>

      <InventoryNav businessId={businessId} active="" />

      {query.created === "1" ? <Alert variant="success">Product created successfully.</Alert> : null}
      {product.outOfStock ? (
        <Alert variant="error" title="Out of stock">
          {product.name} is out of stock. Review the AI intelligence view for restock suggestions.
        </Alert>
      ) : product.lowStock ? (
        <Alert variant="warning" title="Low stock">
          {product.name} is at or below its minimum stock level ({formatQuantity(product.quantity)} of{" "}
          {product.unit} on hand, minimum {formatQuantity(product.reorderLevel)}).
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "On hand",
            value: product.trackInventory
              ? `${formatQuantity(product.quantity)} ${product.unit}`
              : "Not tracked",
          },
          { label: "Minimum level", value: product.trackInventory ? formatQuantity(product.reorderLevel) : "—" },
          { label: "Selling price", value: formatAmount(product.sellingPrice, currency) },
          { label: "Stock value at cost", value: formatAmount(product.stockValue, currency) },
        ].map((item) => (
          <Card key={item.label}>
            <CardContent className="p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{item.label}</p>
              <p className="mt-2 text-xl font-semibold tracking-tight text-navy-900">{item.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-5">
          {canManageProducts ? (
            <Card>
              <CardHeader>
                <CardTitle>Edit product</CardTitle>
                <CardDescription>
                  Update product details, pricing, stock, and image. Changes are recorded in the audit log.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ProductForm businessId={businessId} categories={categories} product={product} />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Product information</CardTitle>
                <CardDescription>You can view product details but not edit them.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Description</span>
                  <span className="text-right text-navy-900">{product.description ?? "—"}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Cost price</span>
                  <span className="font-medium text-navy-900">{formatAmount(product.costPrice, currency)}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Tax rate</span>
                  <span className="font-medium text-navy-900">{product.taxRate}%</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Barcode</span>
                  <span className="font-medium text-navy-900">{product.barcode ?? "—"}</span>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Movement history
              </CardTitle>
              <CardDescription>Every stock change for this product, newest first.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {movements.length === 0 ? (
                <p className="px-6 pb-6 text-sm text-slate-500">
                  No stock movements recorded for this product yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left text-sm">
                    <thead>
                      <tr className="border-y border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                        <th className="px-4 py-2.5 font-semibold">Date</th>
                        <th className="px-4 py-2.5 font-semibold">Type</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Change</th>
                        <th className="px-4 py-2.5 font-semibold">Notes</th>
                        <th className="px-4 py-2.5 font-semibold">By</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movements.map((movement) => (
                        <tr key={movement.id} className="border-b border-slate-100 last:border-0">
                          <td className="px-4 py-2.5 text-xs text-slate-500">
                            {formatDateTime(movement.occurredAt)}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">
                            {INVENTORY_MOVEMENT_LABELS[movement.movementType] ?? movement.movementType}
                          </td>
                          <td
                            className={cn(
                              "px-4 py-2.5 text-right font-semibold",
                              movement.sign > 0 ? "text-emerald-700" : "text-red-700",
                            )}
                          >
                            {movement.sign > 0 ? "+" : "−"}
                            {formatQuantity(movement.quantity)}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">{movement.notes ?? "—"}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-500">
                            {movement.createdByName ?? "System"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          {canAdjustStock ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <SlidersHorizontal aria-hidden="true" className="h-5 w-5 text-brand-600" />
                  Adjust stock
                </CardTitle>
                <CardDescription>
                  Correct counts, record returns, or log transfers. Every adjustment is tracked as a movement.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <StockAdjustForm
                  businessId={businessId}
                  productId={product.id}
                  productName={product.name}
                  unit={product.unit}
                  disabled={!product.trackInventory}
                />
              </CardContent>
            </Card>
          ) : null}

          {canManageProducts ? (
            <Card>
              <CardHeader>
                <CardTitle>Catalog status</CardTitle>
                <CardDescription>Archive products to hide them from new sales without deleting history.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <ProductArchiveToggle
                  businessId={businessId}
                  productId={product.id}
                  isActive={product.isActive}
                />
                <div className="border-t border-slate-100 pt-4">
                  <ProductDeleteForm
                    businessId={businessId}
                    productId={product.id}
                    productName={product.name}
                  />
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
