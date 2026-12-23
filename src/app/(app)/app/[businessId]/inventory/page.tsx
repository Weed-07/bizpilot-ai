import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  Archive,
  Boxes,
  Package,
  PackagePlus,
  Plus,
  Search,
  Wallet,
} from "lucide-react";
import { InventoryNav } from "@/components/inventory/inventory-nav";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { requireBusinessAccess } from "@/lib/auth/guards";
import {
  getInventorySummary,
  listCategories,
  listProducts,
} from "@/lib/inventory/queries";
import { cn, formatAmount, formatQuantity } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Inventory" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstString(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function InventoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: SearchParams;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("products.view") && !access.can("inventory.view")) {
    return (
      <EmptyState
        title="Inventory unavailable"
        description="Your role does not include permission to view inventory in this workspace."
      />
    );
  }

  const q = firstString(query.q) ?? "";
  const categoryId = firstString(query.category) ?? "all";
  const stock = firstString(query.stock) ?? "all";
  const archived = firstString(query.archived) === "1";
  const currency = access.business.currency.trim();
  const basePath = `/app/${businessId}`;

  const [products, categories, summary] = await Promise.all([
    listProducts(user.id, businessId, { q, categoryId, stock, includeArchived: archived }),
    listCategories(user.id, businessId),
    getInventorySummary(user.id, businessId),
  ]);

  const cards = [
    { label: "Active products", value: String(summary.activeProducts), icon: Package },
    { label: "Low stock", value: String(summary.lowStock), icon: AlertTriangle },
    { label: "Out of stock", value: String(summary.outOfStock), icon: PackagePlus },
    { label: "Stock value at cost", value: formatAmount(summary.stockValue, currency), icon: Wallet },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Inventory</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Products &amp; stock
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Manage products, minimum stock levels, suppliers, purchases, and full stock movement history.
          </p>
        </div>
        {access.can("products.manage") ? (
          <Link href={`${basePath}/inventory/new`} className={buttonVariants({ size: "sm", className: "w-fit" })}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            Add product
          </Link>
        ) : null}
      </div>

      <InventoryNav businessId={businessId} active="" />

      {query.deleted === "1" ? <Alert variant="success">Product deleted.</Alert> : null}
      {query.created === "1" ? <Alert variant="success">Product created.</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label}>
              <CardContent className="flex items-start justify-between gap-3 p-5">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{card.label}</p>
                  <p className="mt-2 text-2xl font-semibold tracking-tight text-navy-900">{card.value}</p>
                </div>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </span>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardContent className="p-4 sm:p-5">
          <form method="get" action={`${basePath}/inventory`} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
            <label className="text-xs font-medium text-slate-600 lg:col-span-2">
              Search
              <div className="relative mt-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="Name, SKU, barcode…"
                  className="pl-9"
                  maxLength={120}
                />
              </div>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Category
              <Select name="category" defaultValue={categoryId} className="mt-1">
                <option value="all">All categories</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Stock level
              <Select name="stock" defaultValue={stock} className="mt-1">
                <option value="all">All stock levels</option>
                <option value="low">At or below minimum</option>
                <option value="out">Out of stock</option>
                <option value="ok">Healthy stock</option>
              </Select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Archived
              <Select name="archived" defaultValue={archived ? "1" : "0"} className="mt-1">
                <option value="0">Active only</option>
                <option value="1">Include archived</option>
              </Select>
            </label>
            <div className="flex gap-2 sm:col-span-2 lg:col-span-5">
              <button type="submit" className={buttonVariants({ size: "sm" })}>
                Apply filters
              </button>
              <Link href={`${basePath}/inventory`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                Clear
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      {products.length === 0 ? (
        <EmptyState
          icon={<Boxes aria-hidden="true" className="h-5 w-5" />}
          title={
            q || categoryId !== "all" || stock !== "all" || archived
              ? "No products match these filters"
              : "No products yet"
          }
          description={
            q || categoryId !== "all" || stock !== "all" || archived
              ? "Try clearing the search or switching filters."
              : "Add your first product to start tracking stock, sales, and purchasing."
          }
          action={
            access.can("products.manage") ? (
              <Link href={`${basePath}/inventory/new`} className={buttonVariants({ size: "sm" })}>
                <Plus aria-hidden="true" className="h-4 w-4" />
                Add product
              </Link>
            ) : undefined
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 font-semibold">Product</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 text-right font-semibold">Stock</th>
                    <th className="px-4 py-3 text-right font-semibold">Minimum</th>
                    <th className="px-4 py-3 text-right font-semibold">Cost</th>
                    <th className="px-4 py-3 text-right font-semibold">Selling price</th>
                    <th className="px-4 py-3 text-right font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => {
                    const low = product.trackInventory && product.quantity <= product.reorderLevel;
                    const out = product.trackInventory && product.quantity <= 0;
                    return (
                      <tr key={product.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {product.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={product.imageUrl}
                                alt=""
                                className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                              />
                            ) : (
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                                <Package aria-hidden="true" className="h-4 w-4" />
                              </span>
                            )}
                            <div className="min-w-0">
                              <Link
                                href={`${basePath}/inventory/${product.id}`}
                                className="block truncate font-semibold text-navy-900 hover:text-brand-700"
                              >
                                {product.name}
                              </Link>
                              <p className="text-xs text-slate-500">
                                {product.sku ? `SKU ${product.sku}` : "No SKU"}
                                {product.barcode ? ` · ${product.barcode}` : ""}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{product.categoryName ?? "Uncategorized"}</td>
                        <td
                          className={cn(
                            "px-4 py-3 text-right font-medium",
                            out ? "text-red-700" : low ? "text-amber-700" : "text-navy-900",
                          )}
                        >
                          {product.trackInventory
                            ? `${formatQuantity(product.quantity)} ${product.unit}`
                            : "Not tracked"}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-600">
                          {product.trackInventory ? formatQuantity(product.reorderLevel) : "—"}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700">
                          {formatAmount(product.costPrice, currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-navy-900">
                          {formatAmount(product.sellingPrice, currency)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {!product.isActive ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                              <Archive aria-hidden="true" className="h-3 w-3" />
                              Archived
                            </span>
                          ) : out ? (
                            <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                              Out of stock
                            </span>
                          ) : low ? (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                              Low stock
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              Active
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
