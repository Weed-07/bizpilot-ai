import type { Metadata } from "next";
import { Truck } from "lucide-react";
import { InventoryNav } from "@/components/inventory/inventory-nav";
import { SupplierManager } from "@/components/inventory/supplier-manager";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { listSuppliers } from "@/lib/inventory/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Suppliers" };

export default async function SuppliersPage({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("inventory.view") && !access.can("suppliers.manage")) {
    return (
      <EmptyState
        title="Suppliers unavailable"
        description="Your role does not include permission to view suppliers."
      />
    );
  }
  const canManage = access.can("suppliers.manage");
  const suppliers = await listSuppliers(user.id, businessId, canManage);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Inventory</p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">Suppliers</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Keep supplier contact details so stock purchases can be linked to where inventory came from.
        </p>
      </div>

      <InventoryNav businessId={businessId} active="/suppliers" />

      {canManage ? (
        <SupplierManager businessId={businessId} suppliers={suppliers} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Truck aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Supplier directory
            </CardTitle>
            <CardDescription>You can view suppliers but not manage them.</CardDescription>
          </CardHeader>
          <CardContent>
            {suppliers.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
                No suppliers yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {suppliers.map((supplier) => (
                  <li key={supplier.id} className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm">
                    <p className="font-medium text-navy-900">{supplier.name}</p>
                    <p className="text-xs text-slate-500">
                      {[supplier.contactName, supplier.phone, supplier.email].filter(Boolean).join(" · ") || "No contact details"}
                    </p>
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
