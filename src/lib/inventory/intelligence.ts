import "server-only";
import type { DbTransaction } from "@/lib/db/tenant";

type Numeric = string | number;

function num(value: Numeric | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

type ProductRow = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  quantity: Numeric;
  reorder_level: Numeric;
  cost_price: Numeric;
  selling_price: Numeric;
  category_name: string | null;
};

type SalesRow = {
  product_id: string;
  units: Numeric;
  revenue: Numeric;
};

type MovementRow = {
  id: string;
  product_id: string;
  product_name: string;
  movement_type: string;
  quantity: Numeric;
  sign: Numeric;
  notes: string | null;
  reference_type: string | null;
  occurred_at: string | Date;
};

export type RestockSuggestion = {
  productId: string;
  name: string;
  sku: string | null;
  category: string | null;
  unit: string;
  quantity: number;
  reorderLevel: number;
  avgDailySales: number;
  daysOfCover: number | null;
  projected30DayNeed: number;
  suggestedRestock: number;
  stockValueAtCost: number;
  reason: string;
};

export type FastMover = {
  productId: string;
  name: string;
  sku: string | null;
  category: string | null;
  quantity: number;
  unitsSold30d: number;
  revenue30d: number;
  avgDailySales: number;
  daysOfCover: number | null;
};

export type DecliningProduct = {
  productId: string;
  name: string;
  sku: string | null;
  quantity: number;
  current30dUnits: number;
  previous30dUnits: number;
  declinePct: number;
};

export type OverstockProduct = {
  productId: string;
  name: string;
  sku: string | null;
  quantity: number;
  avgDailySales: number;
  daysOfCover: number | null;
  excessUnits: number;
  tiedUpValue: number;
  reason: string;
};

export type StockAlert = {
  id: string;
  productId: string | null;
  kind: "out_of_stock" | "low_stock" | "unexpected_change";
  severity: "info" | "warning" | "critical";
  title: string;
  detail: string;
  occurredAt?: string;
};

export type InventoryIntelligence = {
  generatedAt: string;
  basis: {
    salesWindowDays: number;
    comparisonWindowDays: number;
    leadTimeDays: number;
    overstockCoverDays: number;
    note: string;
  };
  restockSuggestions: RestockSuggestion[];
  fastMovers: FastMover[];
  decliningDemand: DecliningProduct[];
  overstock: OverstockProduct[];
  estimatedFutureNeeds: Array<{
    productId: string;
    name: string;
    unit: string;
    quantity: number;
    avgDailySales: number;
    projected30DayNeed: number;
    daysOfCover: number | null;
    suggestedRestock: number;
  }>;
  stockAlerts: StockAlert[];
};

/** Read-only analysis of real historical sales and inventory movements. Never mutates stock. */
export async function computeInventoryIntelligence(
  tx: DbTransaction,
  businessId: string,
): Promise<InventoryIntelligence> {
  const products = await tx<ProductRow[]>`
    select p.id, p.name, p.sku, p.unit, p.quantity, p.reorder_level,
           p.cost_price, p.selling_price, c.name as category_name
    from public.products p
    left join public.categories c
      on c.id = p.category_id and c.business_id = p.business_id
    where p.business_id = ${businessId}::uuid
      and p.is_active
    order by p.name asc
  `;

  const currentSales = await tx<SalesRow[]>`
    select si.product_id, coalesce(sum(si.quantity), 0) as units,
           coalesce(sum(si.line_total), 0) as revenue
    from public.sale_items si
    join public.sales s
      on s.id = si.sale_id and s.business_id = si.business_id
    where s.business_id = ${businessId}::uuid
      and s.status = 'completed'
      and si.product_id is not null
      and s.sold_at >= now() - interval '30 days'
    group by si.product_id
  `;

  const previousSales = await tx<SalesRow[]>`
    select si.product_id, coalesce(sum(si.quantity), 0) as units,
           coalesce(sum(si.line_total), 0) as revenue
    from public.sale_items si
    join public.sales s
      on s.id = si.sale_id and s.business_id = si.business_id
    where s.business_id = ${businessId}::uuid
      and s.status = 'completed'
      and si.product_id is not null
      and s.sold_at >= now() - interval '60 days'
      and s.sold_at < now() - interval '30 days'
    group by si.product_id
  `;

  const recentAdjustments = await tx<MovementRow[]>`
    select m.id, m.product_id, p.name as product_name, m.movement_type::text as movement_type,
           m.quantity, m.sign, m.notes, m.reference_type, m.occurred_at
    from public.inventory_movements m
    join public.products p
      on p.id = m.product_id and p.business_id = m.business_id
    where m.business_id = ${businessId}::uuid
      and m.occurred_at >= now() - interval '14 days'
      and m.movement_type in ('adjustment', 'transfer_out')
    order by m.occurred_at desc
    limit 20
  `;

  const currentMap = new Map(currentSales.map((row) => [row.product_id, row]));
  const previousMap = new Map(previousSales.map((row) => [row.product_id, row]));

  const restockSuggestions: RestockSuggestion[] = [];
  const fastMovers: FastMover[] = [];
  const decliningDemand: DecliningProduct[] = [];
  const overstock: OverstockProduct[] = [];
  const estimatedFutureNeeds: InventoryIntelligence["estimatedFutureNeeds"] = [];
  const stockAlerts: StockAlert[] = [];

  for (const product of products) {
    const quantity = num(product.quantity);
    const reorderLevel = num(product.reorder_level);
    const costPrice = num(product.cost_price);
    const current = currentMap.get(product.id);
    const previous = previousMap.get(product.id);
    const currentUnits = num(current?.units);
    const currentRevenue = num(current?.revenue);
    const previousUnits = num(previous?.units);
    const avgDailySales = Math.round((currentUnits / 30) * 1000) / 1000;
    const daysOfCover =
      avgDailySales > 0 ? Math.round((quantity / avgDailySales) * 10) / 10 : null;
    const projected30DayNeed = Math.ceil(avgDailySales * 30);
    const isLow = quantity <= reorderLevel;
    const isOut = quantity <= 0;
    const lowCover = daysOfCover !== null && daysOfCover < 14;

    const targetStock = Math.max(
      reorderLevel,
      Math.ceil(avgDailySales * 14 + reorderLevel * 0.5),
      avgDailySales > 0 ? Math.ceil(avgDailySales * 14) : 0,
    );
    let suggestedRestock = 0;
    let restockReason = "";
    if (isLow || lowCover) {
      suggestedRestock = Math.max(1, Math.ceil(targetStock - quantity));
      restockReason = isOut
        ? "Out of stock"
        : isLow
          ? "At or below minimum stock level"
          : "Less than 14 days of cover at current sales velocity";
      restockSuggestions.push({
        productId: product.id,
        name: product.name,
        sku: product.sku,
        category: product.category_name,
        unit: product.unit,
        quantity,
        reorderLevel,
        avgDailySales,
        daysOfCover,
        projected30DayNeed,
        suggestedRestock,
        stockValueAtCost: Math.round(quantity * costPrice * 100) / 100,
        reason: restockReason,
      });
    }

    if (currentUnits > 0) {
      fastMovers.push({
        productId: product.id,
        name: product.name,
        sku: product.sku,
        category: product.category_name,
        quantity,
        unitsSold30d: currentUnits,
        revenue30d: currentRevenue,
        avgDailySales,
        daysOfCover,
      });
    }

    if (previousUnits > 0 && currentUnits < previousUnits * 0.75) {
      decliningDemand.push({
        productId: product.id,
        name: product.name,
        sku: product.sku,
        quantity,
        current30dUnits: currentUnits,
        previous30dUnits: previousUnits,
        declinePct: Math.round(((previousUnits - currentUnits) / previousUnits) * 1000) / 10,
      });
    }

    if (quantity > 0) {
      if (avgDailySales > 0 && daysOfCover !== null && daysOfCover > 60) {
        const excessUnits = Math.max(0, Math.ceil(quantity - avgDailySales * 45));
        if (excessUnits > 0) {
          overstock.push({
            productId: product.id,
            name: product.name,
            sku: product.sku,
            quantity,
            avgDailySales,
            daysOfCover,
            excessUnits,
            tiedUpValue: Math.round(excessUnits * costPrice * 100) / 100,
            reason: "More than 60 days of stock cover",
          });
        }
      } else if (avgDailySales === 0 && (previousUnits === 0 || currentUnits === 0)) {
        overstock.push({
          productId: product.id,
          name: product.name,
          sku: product.sku,
          quantity,
          avgDailySales,
          daysOfCover: null,
          excessUnits: quantity,
          tiedUpValue: Math.round(quantity * costPrice * 100) / 100,
          reason:
            previousUnits > 0
              ? "No sales in last 30 days after previous sales"
              : "No sales recorded in the last 30 days",
        });
      }
    }

    if (avgDailySales > 0 || suggestedRestock > 0) {
      estimatedFutureNeeds.push({
        productId: product.id,
        name: product.name,
        unit: product.unit,
        quantity,
        avgDailySales,
        projected30DayNeed,
        daysOfCover,
        suggestedRestock,
      });
    }

    if (isOut) {
      stockAlerts.push({
        id: `out-${product.id}`,
        productId: product.id,
        kind: "out_of_stock",
        severity: "critical",
        title: `${product.name} is unavailable`,
        detail: `0 ${product.unit} available · minimum stock level ${reorderLevel} ${product.unit}`,
      });
    } else if (isLow) {
      stockAlerts.push({
        id: `low-${product.id}`,
        productId: product.id,
        kind: "low_stock",
        severity: "warning",
        title: `${product.name} reached its minimum stock level`,
        detail: `${quantity} ${product.unit} left · minimum ${reorderLevel} ${product.unit}`,
      });
    }
  }

  for (const movement of recentAdjustments) {
    const quantity = num(movement.quantity);
    const sign = num(movement.sign);
    const threshold = movement.movement_type === "transfer_out" ? 10 : 5;
    if (quantity >= threshold) {
      stockAlerts.push({
        id: `movement-${movement.id}`,
        productId: movement.product_id,
        kind: "unexpected_change",
        severity: "info",
        title: `Large stock adjustment for ${movement.product_name}`,
        detail: `${sign > 0 ? "+" : "-"}${quantity} via ${movement.movement_type.replaceAll("_", " ")}${
          movement.notes ? ` · ${movement.notes}` : ""
        }`,
        occurredAt:
          movement.occurred_at instanceof Date
            ? movement.occurred_at.toISOString()
            : new Date(movement.occurred_at).toISOString(),
      });
    }
  }

  restockSuggestions.sort((a, b) => b.suggestedRestock - a.suggestedRestock || a.quantity - b.quantity);
  fastMovers.sort((a, b) => b.unitsSold30d - a.unitsSold30d || b.revenue30d - a.revenue30d);
  decliningDemand.sort((a, b) => b.declinePct - a.declinePct);
  overstock.sort((a, b) => b.tiedUpValue - a.tiedUpValue);
  estimatedFutureNeeds.sort((a, b) => b.projected30DayNeed - a.projected30DayNeed);

  return {
    generatedAt: new Date().toISOString(),
    basis: {
      salesWindowDays: 30,
      comparisonWindowDays: 30,
      leadTimeDays: 14,
      overstockCoverDays: 60,
      note:
        "Estimates use completed sales and recorded inventory movements only. Nothing is changed automatically; every restock or adjustment remains a manual decision.",
    },
    restockSuggestions: restockSuggestions.slice(0, 15),
    fastMovers: fastMovers.slice(0, 10),
    decliningDemand: decliningDemand.slice(0, 10),
    overstock: overstock.slice(0, 10),
    estimatedFutureNeeds: estimatedFutureNeeds.slice(0, 15),
    stockAlerts,
  };
}
