import type { Metadata } from "next";
import { ClipboardList } from "lucide-react";
import { InventoryNav } from "@/components/inventory/inventory-nav";
import { StockPurchaseForm } from "@/components/inventory/stock-purchase-form";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import {
  listInventoryProductOptions,
  listPurchases,
  listSuppliers,
} from "@/lib/inventory/queries";
import { formatAmount, formatDateTime, formatQuantity } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stock purchases" };

export default async function PurchasesPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("inventory.view")) {
    return (
      <EmptyState
        title="Purchases unavailable"
        description="Your role does not include permission to view stock purchases."
      />
    );
  }
  const canManage = access.can("inventory.manage");
  const currency = access.business.currency.trim();

  const [purchases, products, suppliers] = await Promise.all([
    listPurchases(user.id, businessId),
    canManage ? listInventoryProductOptions(user.id, businessId) : Promise.resolve([]),
    canManage ? listSuppliers(user.id, businessId) : Promise.resolve([]),
  ]);

  const totalSpend = purchases.reduce((sum, purchase) => sum + purchase.total, 0);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Inventory</p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
          Stock purchases
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Record stock bought from suppliers. Purchases increase tracked stock, update average cost, and appear in
          movement history.
        </p>
      </div>

      <InventoryNav businessId={businessId} active="/purchases" />

      {query.created === "1" ? <Alert variant="success">Stock purchase recorded and inventory updated.</Alert> : null}

      {canManage ? (
        products.length === 0 ? (
          <Alert variant="warning" title="No products to purchase">
            Add at least one active product before recording a stock purchase.
          </Alert>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Record a stock purchase</CardTitle>
              <CardDescription>Add one or more products with quantity and unit cost.</CardDescription>
            </CardHeader>
            <CardContent>
              <StockPurchaseForm
                businessId={businessId}
                currency={currency}
                products={products}
                suppliers={suppliers}
              />
            </CardContent>
          </Card>
        )
      ) : (
        <Alert variant="info">
          You can review purchase history, but recording new stock purchases requires inventory management
          permission.
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardList aria-hidden="true" className="h-5 w-5 text-brand-600" />
            Purchase history
          </CardTitle>
          <CardDescription>
            {purchases.length} purchase{purchases.length === 1 ? "" : "s"} · total spend{" "}
            {formatAmount(totalSpend, currency)}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {purchases.length === 0 ? (
            <EmptyState
              title="No stock purchases yet"
              description="Record a purchase when new inventory arrives from a supplier to keep stock and costs accurate."
              className="border-slate-200 bg-slate-50/50 py-8"
            />
          ) : (
            <div className="space-y-3">
              {purchases.map((purchase) => (
                <div key={purchase.id} className="rounded-xl border border-slate-200 px-4 py-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-navy-900">
                        {purchase.reference ?? "Stock purchase"}
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          {purchase.supplierName ?? "No supplier"}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatDateTime(purchase.purchasedAt)}
                        {purchase.createdByName ? ` · Recorded by ${purchase.createdByName}` : ""}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-navy-900">
                      {formatAmount(purchase.total, currency)}
                    </p>
                  </div>
                  {purchase.items.length > 0 ? (
                    <ul className="mt-2.5 space-y-1 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                      {purchase.items.map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-3">
                          <span>
                            {item.productName} · {formatQuantity(item.quantity)} ×{" "}
                            {formatAmount(item.unitCost, currency)}
                          </span>
                          <span className="font-medium text-navy-900">
                            {formatAmount(item.lineTotal, currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {purchase.notes ? <p className="mt-2 text-xs text-slate-500">{purchase.notes}</p> : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
