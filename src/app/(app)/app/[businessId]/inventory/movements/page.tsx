import type { Metadata } from "next";
import Link from "next/link";
import { History } from "lucide-react";
import { InventoryNav } from "@/components/inventory/inventory-nav";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { requireBusinessAccess } from "@/lib/auth/guards";
import {
  listInventoryProductOptions,
  listMovements,
} from "@/lib/inventory/queries";
import { INVENTORY_MOVEMENT_LABELS } from "@/lib/operations";
import { cn, formatAmount, formatDateTime, formatQuantity } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stock movements" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstString(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function MovementsPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: SearchParams;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("inventory.view")) {
    return (
      <EmptyState
        title="Movements unavailable"
        description="Your role does not include permission to view stock movement history."
      />
    );
  }

  const productId = firstString(query.product) ?? "all";
  const type = firstString(query.type) ?? "all";
  const from = firstString(query.from) ?? "";
  const to = firstString(query.to) ?? "";
  const basePath = `/app/${businessId}`;
  const currency = access.business.currency.trim();

  const [movements, products] = await Promise.all([
    listMovements(user.id, businessId, {
      productId,
      type,
      from,
      to,
      timeZone: access.business.timezone,
    }),
    listInventoryProductOptions(user.id, businessId),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Inventory</p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
          Stock movements
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Append-only history of every stock increase and decrease: opening balances, purchases, sales, returns,
          and adjustments.
        </p>
      </div>

      <InventoryNav businessId={businessId} active="/movements" />

      <Card>
        <CardContent className="p-4 sm:p-5">
          <form method="get" action={`${basePath}/inventory/movements`} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
            <label className="text-xs font-medium text-slate-600">
              Product
              <Select name="product" defaultValue={productId} className="mt-1">
                <option value="all">All products</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Type
              <Select name="type" defaultValue={type} className="mt-1">
                <option value="all">All types</option>
                {Object.entries(INVENTORY_MOVEMENT_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              From date
              <Input name="from" type="date" defaultValue={from} className="mt-1" />
            </label>
            <label className="text-xs font-medium text-slate-600">
              To date
              <Input name="to" type="date" defaultValue={to} className="mt-1" />
            </label>
            <div className="flex gap-2">
              <button type="submit" className={buttonVariants({ size: "sm" })}>
                Apply
              </button>
              <Link href={`${basePath}/inventory/movements`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                Clear
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      {movements.length === 0 ? (
        <EmptyState
          icon={<History aria-hidden="true" className="h-5 w-5" />}
          title="No movements found"
          description="Stock movements appear when products are created with opening stock, purchased, sold, returned, or adjusted."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Product</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 text-right font-semibold">Change</th>
                    <th className="px-4 py-3 text-right font-semibold">Unit cost</th>
                    <th className="px-4 py-3 font-semibold">Notes</th>
                    <th className="px-4 py-3 font-semibold">By</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((movement) => (
                    <tr key={movement.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatDateTime(movement.occurredAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`${basePath}/inventory/${movement.productId}`}
                          className="font-medium text-navy-900 hover:text-brand-700"
                        >
                          {movement.productName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {INVENTORY_MOVEMENT_LABELS[movement.movementType] ?? movement.movementType}
                      </td>
                      <td
                        className={cn(
                          "px-4 py-3 text-right font-semibold",
                          movement.sign > 0 ? "text-emerald-700" : "text-red-700",
                        )}
                      >
                        {movement.sign > 0 ? "+" : "−"}
                        {formatQuantity(movement.quantity)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600">
                        {movement.unitCost !== null ? formatAmount(movement.unitCost, currency) : "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{movement.notes ?? "—"}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{movement.createdByName ?? "System"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
