import type { Metadata } from "next";
import { InventoryNav } from "@/components/inventory/inventory-nav";
import { IntelligencePanel } from "@/components/inventory/intelligence-panel";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { withUserContext } from "@/lib/db/tenant";
import { computeInventoryIntelligence } from "@/lib/inventory/intelligence";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Inventory intelligence" };

export default async function InventoryIntelligencePage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("inventory.view") && !access.can("products.view")) {
    return (
      <EmptyState
        title="Intelligence unavailable"
        description="Your role does not include permission to view inventory intelligence."
      />
    );
  }

  const data = await withUserContext(user.id, (tx) => computeInventoryIntelligence(tx, businessId));

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Inventory</p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
          Inventory intelligence
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
          Suggestions for restocking, fast movers, declining demand, overstock, and projected future needs — derived
          solely from your recorded sales and stock movements. This view never changes stock; all adjustments stay
          manual.
        </p>
      </div>

      <InventoryNav businessId={businessId} active="/intelligence" />

      <IntelligencePanel
        businessId={businessId}
        currency={access.business.currency.trim()}
        initialData={data}
      />
    </div>
  );
}
