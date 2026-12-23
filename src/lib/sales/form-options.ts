import "server-only";
import { withUserContext } from "@/lib/db/tenant";

type Numeric = string | number;

function num(value: Numeric | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export type SaleFormProduct = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  sellingPrice: number;
  taxRate: number;
  quantity: number;
  trackInventory: boolean;
  isActive: boolean;
};

export async function listSaleFormProducts(
  userId: string,
  businessId: string,
  includeIds: string[] = [],
): Promise<SaleFormProduct[]> {
  const extraIds = Array.from(new Set(includeIds.filter((id) => id.length > 0))).sort();
  return withUserContext(userId, async (tx) => {
    type Row = {
      id: string;
      name: string;
      sku: string | null;
      unit: string;
      selling_price: Numeric;
      tax_rate: Numeric;
      quantity: Numeric;
      track_inventory: boolean;
      is_active: boolean;
    };
    const rows = await tx<Row[]>`
      select id, name, sku, unit, selling_price, tax_rate, quantity, track_inventory, is_active
      from public.products
      where business_id = ${businessId}::uuid
        and (
          is_active
          or id = any(${extraIds}::uuid[])
        )
      order by is_active desc, name asc
      limit 1000
    `;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      sku: row.sku,
      unit: row.unit,
      sellingPrice: num(row.selling_price),
      taxRate: num(row.tax_rate),
      quantity: num(row.quantity),
      trackInventory: row.track_inventory,
      isActive: row.is_active,
    }));
  });
}
