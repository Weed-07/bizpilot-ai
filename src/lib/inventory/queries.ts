import "server-only";
import { localDateStartToUtc } from "@/lib/date-range";
import { withUserContext, type DbTransaction } from "@/lib/db/tenant";

type Numeric = string | number;

function num(value: Numeric | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toIso(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toDateOnly(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

export type ProductListItem = {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  unit: string;
  categoryId: string | null;
  categoryName: string | null;
  costPrice: number;
  sellingPrice: number;
  taxRate: number;
  quantity: number;
  reorderLevel: number;
  trackInventory: boolean;
  isActive: boolean;
  imageUrl: string | null;
  updatedAt: string;
};

export type ProductDetail = ProductListItem & {
  description: string | null;
  createdAt: string;
  stockValue: number;
  lowStock: boolean;
  outOfStock: boolean;
};

export type ProductMovement = {
  id: string;
  movementType: string;
  quantity: number;
  sign: number;
  unitCost: number | null;
  referenceType: string | null;
  referenceId: string | null;
  notes: string | null;
  occurredAt: string;
  createdByName: string | null;
};

export type CategoryItem = {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  productCount: number;
};

export type SupplierItem = {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  purchaseCount: number;
};

export type PurchaseItem = {
  id: string;
  purchaseId: string;
  productId: string;
  productName: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
};

export type PurchaseRecord = {
  id: string;
  reference: string | null;
  supplierName: string | null;
  total: number;
  notes: string | null;
  purchasedAt: string;
  createdByName: string | null;
  items: PurchaseItem[];
};

export type InventoryMovementRow = ProductMovement & {
  productId: string;
  productName: string;
};

export type InventorySummary = {
  totalProducts: number;
  activeProducts: number;
  lowStock: number;
  outOfStock: number;
  stockValue: number;
};

type ProductRow = {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  description?: string | null;
  unit: string;
  category_id: string | null;
  category_name: string | null;
  cost_price: Numeric;
  selling_price: Numeric;
  tax_rate: Numeric;
  quantity: Numeric;
  reorder_level: Numeric;
  track_inventory: boolean;
  is_active: boolean;
  image_url: string | null;
  updated_at: string | Date;
  created_at?: string | Date;
};

function mapProduct(row: ProductRow): ProductListItem {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    barcode: row.barcode,
    unit: row.unit,
    categoryId: row.category_id,
    categoryName: row.category_name,
    costPrice: num(row.cost_price),
    sellingPrice: num(row.selling_price),
    taxRate: num(row.tax_rate),
    quantity: num(row.quantity),
    reorderLevel: num(row.reorder_level),
    trackInventory: row.track_inventory,
    isActive: row.is_active,
    imageUrl: row.image_url,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function listProducts(
  userId: string,
  businessId: string,
  filters: { q?: string; categoryId?: string; stock?: string; includeArchived?: boolean } = {},
): Promise<ProductListItem[]> {
  const term = (filters.q ?? "").trim();
  const pattern = `%${term.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
  const categoryId = filters.categoryId && filters.categoryId !== "all" ? filters.categoryId : null;
  const stock = filters.stock ?? "all";
  const includeArchived = Boolean(filters.includeArchived);

  return withUserContext(userId, async (tx) => {
    const rows = await tx<ProductRow[]>`
      select p.id, p.name, p.sku, p.barcode, p.unit, p.category_id,
             c.name as category_name, p.cost_price, p.selling_price, p.tax_rate,
             p.quantity, p.reorder_level, p.track_inventory, p.is_active,
             p.image_url, p.updated_at
      from public.products p
      left join public.categories c
        on c.id = p.category_id and c.business_id = p.business_id
      where p.business_id = ${businessId}::uuid
        and (${includeArchived} or p.is_active)
        and (${categoryId}::uuid is null or p.category_id = ${categoryId}::uuid)
        and (
          ${term} = ''
          or p.name ilike ${pattern} escape '\\'
          or coalesce(p.sku, '') ilike ${pattern} escape '\\'
          or coalesce(p.barcode, '') ilike ${pattern} escape '\\'
          or coalesce(p.description, '') ilike ${pattern} escape '\\'
        )
        and (
          ${stock} = 'all'
          or (${stock} = 'low' and p.track_inventory and p.quantity <= p.reorder_level)
          or (${stock} = 'out' and p.track_inventory and p.quantity <= 0)
          or (${stock} = 'ok' and p.track_inventory and p.quantity > p.reorder_level)
        )
      order by p.is_active desc, p.name asc
      limit 500
    `;
    return rows.map(mapProduct);
  });
}

export async function getInventorySummary(
  userId: string,
  businessId: string,
): Promise<InventorySummary> {
  return withUserContext(userId, async (tx) => {
    type Row = {
      total: Numeric;
      active: Numeric;
      low: Numeric;
      out: Numeric;
      stock_value: Numeric;
    };
    const rows = await tx<Row[]>`
      select count(*) as total,
             count(*) filter (where is_active) as active,
             count(*) filter (where is_active and track_inventory and quantity <= reorder_level) as low,
             count(*) filter (where is_active and track_inventory and quantity <= 0) as out,
             coalesce(sum(case when is_active and track_inventory then quantity * cost_price else 0 end), 0) as stock_value
      from public.products
      where business_id = ${businessId}::uuid
    `;
    const row = rows[0];
    return {
      totalProducts: num(row?.total),
      activeProducts: num(row?.active),
      lowStock: num(row?.low),
      outOfStock: num(row?.out),
      stockValue: num(row?.stock_value),
    };
  });
}

export async function listCategories(
  userId: string,
  businessId: string,
  includeInactive = false,
): Promise<CategoryItem[]> {
  return withUserContext(userId, async (tx) => {
    type Row = {
      id: string;
      name: string;
      description: string | null;
      is_active: boolean;
      product_count: Numeric;
    };
    const rows = await tx<Row[]>`
      select c.id, c.name, c.description, c.is_active,
             count(p.id) filter (where p.is_active) as product_count
      from public.categories c
      left join public.products p
        on p.category_id = c.id and p.business_id = c.business_id
      where c.business_id = ${businessId}::uuid
        and (${includeInactive} or c.is_active)
      group by c.id
      order by c.is_active desc, c.name asc
    `;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      isActive: row.is_active,
      productCount: num(row.product_count),
    }));
  });
}

export async function getProductDetail(
  userId: string,
  businessId: string,
  productId: string,
): Promise<{
  product: ProductDetail;
  movements: ProductMovement[];
} | null> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<ProductRow[]>`
      select p.id, p.name, p.sku, p.barcode, p.description, p.unit, p.category_id,
             c.name as category_name, p.cost_price, p.selling_price, p.tax_rate,
             p.quantity, p.reorder_level, p.track_inventory, p.is_active,
             p.image_url, p.created_at, p.updated_at
      from public.products p
      left join public.categories c
        on c.id = p.category_id and c.business_id = p.business_id
      where p.business_id = ${businessId}::uuid and p.id = ${productId}::uuid
      limit 1
    `;
    const row = rows[0];
    if (!row) return null;
    const base = mapProduct(row);
    const product: ProductDetail = {
      ...base,
      description: row.description ?? null,
      createdAt: new Date(row.created_at ?? row.updated_at).toISOString(),
      stockValue: Math.round(base.quantity * base.costPrice * 100) / 100,
      lowStock: base.trackInventory && base.quantity <= base.reorderLevel,
      outOfStock: base.trackInventory && base.quantity <= 0,
    };
    const movements = await listProductMovements(tx, businessId, productId, 100);
    return { product, movements };
  });
}

async function listProductMovements(
  tx: DbTransaction,
  businessId: string,
  productId: string,
  limit: number,
): Promise<ProductMovement[]> {
  type Row = {
    id: string;
    movement_type: string;
    quantity: Numeric;
    sign: Numeric;
    unit_cost: Numeric | null;
    reference_type: string | null;
    reference_id: string | null;
    notes: string | null;
    occurred_at: string | Date;
    created_by_name: string | null;
  };
  const rows = await tx<Row[]>`
    select m.id, m.movement_type::text as movement_type, m.quantity, m.sign,
           m.unit_cost, m.reference_type, m.reference_id, m.notes, m.occurred_at,
           u.full_name as created_by_name
    from public.inventory_movements m
    left join public.users u on u.id = m.created_by
    where m.business_id = ${businessId}::uuid
      and m.product_id = ${productId}::uuid
    order by m.occurred_at desc, m.created_at desc
    limit ${limit}
  `;
  return rows.map((row) => ({
    id: row.id,
    movementType: row.movement_type,
    quantity: num(row.quantity),
    sign: num(row.sign),
    unitCost: row.unit_cost === null ? null : num(row.unit_cost),
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    notes: row.notes,
    occurredAt: new Date(row.occurred_at).toISOString(),
    createdByName: row.created_by_name,
  }));
}

export async function listMovements(
  userId: string,
  businessId: string,
  filters: { productId?: string; type?: string; from?: string; to?: string; timeZone?: string } = {},
): Promise<InventoryMovementRow[]> {
  const productId = filters.productId && filters.productId !== "all" ? filters.productId : null;
  const type = filters.type && filters.type !== "all" ? filters.type : null;
  const timeZone = filters.timeZone ?? "UTC";
  const from = filters.from && /^\d{4}-\d{2}-\d{2}$/.test(filters.from)
    ? localDateStartToUtc(filters.from, timeZone)
    : null;
  const toStart = filters.to && /^\d{4}-\d{2}-\d{2}$/.test(filters.to)
    ? localDateStartToUtc(filters.to, timeZone)
    : null;
  const to = toStart ? new Date(toStart.getTime() + 86_400_000) : null;

  return withUserContext(userId, async (tx) => {
    type Row = {
      id: string;
      product_id: string;
      product_name: string;
      movement_type: string;
      quantity: Numeric;
      sign: Numeric;
      unit_cost: Numeric | null;
      reference_type: string | null;
      reference_id: string | null;
      notes: string | null;
      occurred_at: string | Date;
      created_by_name: string | null;
    };
    const rows = await tx<Row[]>`
      select m.id, m.product_id, p.name as product_name, m.movement_type::text as movement_type,
             m.quantity, m.sign, m.unit_cost, m.reference_type, m.reference_id,
             m.notes, m.occurred_at, u.full_name as created_by_name
      from public.inventory_movements m
      join public.products p on p.id = m.product_id and p.business_id = m.business_id
      left join public.users u on u.id = m.created_by
      where m.business_id = ${businessId}::uuid
        and (${productId}::uuid is null or m.product_id = ${productId}::uuid)
        and (${type}::text is null or m.movement_type::text = ${type}::text)
        and (${from}::timestamptz is null or m.occurred_at >= ${from}::timestamptz)
        and (${to}::timestamptz is null or m.occurred_at < ${to}::timestamptz)
      order by m.occurred_at desc, m.created_at desc
      limit 300
    `;
    return rows.map((row) => ({
      id: row.id,
      productId: row.product_id,
      productName: row.product_name,
      movementType: row.movement_type,
      quantity: num(row.quantity),
      sign: num(row.sign),
      unitCost: row.unit_cost === null ? null : num(row.unit_cost),
      referenceType: row.reference_type,
      referenceId: row.reference_id,
      notes: row.notes,
      occurredAt: new Date(row.occurred_at).toISOString(),
      createdByName: row.created_by_name,
    }));
  });
}

export async function listSuppliers(
  userId: string,
  businessId: string,
  includeInactive = false,
): Promise<SupplierItem[]> {
  return withUserContext(userId, async (tx) => {
    type Row = {
      id: string;
      name: string;
      contact_name: string | null;
      email: string | null;
      phone: string | null;
      address: string | null;
      notes: string | null;
      is_active: boolean;
      purchase_count: Numeric;
    };
    const rows = await tx<Row[]>`
      select s.id, s.name, s.contact_name, s.email, s.phone, s.address, s.notes, s.is_active,
             count(sp.id) as purchase_count
      from public.suppliers s
      left join public.stock_purchases sp
        on sp.supplier_id = s.id and sp.business_id = s.business_id
      where s.business_id = ${businessId}::uuid
        and (${includeInactive} or s.is_active)
      group by s.id
      order by s.is_active desc, s.name asc
    `;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      contactName: row.contact_name,
      email: row.email,
      phone: row.phone,
      address: row.address,
      notes: row.notes,
      isActive: row.is_active,
      purchaseCount: num(row.purchase_count),
    }));
  });
}

export async function listPurchases(
  userId: string,
  businessId: string,
): Promise<PurchaseRecord[]> {
  return withUserContext(userId, async (tx) => {
    type PurchaseRow = {
      id: string;
      reference: string | null;
      supplier_name: string | null;
      total: Numeric;
      notes: string | null;
      purchased_at: string | Date;
      created_by_name: string | null;
    };
    const purchases = await tx<PurchaseRow[]>`
      select sp.id, sp.reference, s.name as supplier_name, sp.total, sp.notes, sp.purchased_at,
             u.full_name as created_by_name
      from public.stock_purchases sp
      left join public.suppliers s on s.id = sp.supplier_id and s.business_id = sp.business_id
      left join public.users u on u.id = sp.created_by
      where sp.business_id = ${businessId}::uuid
      order by sp.purchased_at desc, sp.created_at desc
      limit 100
    `;
    if (purchases.length === 0) return [];

    type ItemRow = {
      id: string;
      purchase_id: string;
      product_id: string;
      product_name: string;
      quantity: Numeric;
      unit_cost: Numeric;
      line_total: Numeric;
    };
    const items = await tx<ItemRow[]>`
      select spi.id, spi.purchase_id, spi.product_id, p.name as product_name,
             spi.quantity, spi.unit_cost, spi.line_total
      from public.stock_purchase_items spi
      join public.products p on p.id = spi.product_id and p.business_id = spi.business_id
      where spi.business_id = ${businessId}::uuid
        and spi.purchase_id = any(${purchases.map((item) => item.id)}::uuid[])
      order by spi.created_at asc
    `;
    const byPurchase = new Map<string, PurchaseItem[]>();
    for (const item of items) {
      const list = byPurchase.get(item.purchase_id) ?? [];
      list.push({
        id: item.id,
        purchaseId: item.purchase_id,
        productId: item.product_id,
        productName: item.product_name,
        quantity: num(item.quantity),
        unitCost: num(item.unit_cost),
        lineTotal: num(item.line_total),
      });
      byPurchase.set(item.purchase_id, list);
    }
    return purchases.map((purchase) => ({
      id: purchase.id,
      reference: purchase.reference,
      supplierName: purchase.supplier_name,
      total: num(purchase.total),
      notes: purchase.notes,
      purchasedAt: new Date(purchase.purchased_at).toISOString(),
      createdByName: purchase.created_by_name,
      items: byPurchase.get(purchase.id) ?? [],
    }));
  });
}

export type InventoryProductOption = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  costPrice: number;
  quantity: number;
  trackInventory: boolean;
};

export async function listInventoryProductOptions(
  userId: string,
  businessId: string,
): Promise<InventoryProductOption[]> {
  return withUserContext(userId, async (tx) => {
    type Row = {
      id: string;
      name: string;
      sku: string | null;
      unit: string;
      cost_price: Numeric;
      quantity: Numeric;
      track_inventory: boolean;
    };
    const rows = await tx<Row[]>`
      select id, name, sku, unit, cost_price, quantity, track_inventory
      from public.products
      where business_id = ${businessId}::uuid and is_active
      order by name asc
      limit 1000
    `;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      sku: row.sku,
      unit: row.unit,
      costPrice: num(row.cost_price),
      quantity: num(row.quantity),
      trackInventory: row.track_inventory,
    }));
  });
}

export function dateOnly(value: string | Date | null | undefined): string | null {
  return toDateOnly(value);
}

export function isoOrNull(value: string | Date | null | undefined): string | null {
  return toIso(value);
}
