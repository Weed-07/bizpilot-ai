import "server-only";
import { withUserContext } from "@/lib/db/tenant";

type Numeric = string | number;

function num(value: Numeric | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toIso(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export type SaleListItem = {
  id: string;
  saleNumber: string;
  status: string;
  total: number;
  paid: number;
  balance: number;
  soldAt: string | null;
  createdAt: string;
  customerId: string | null;
  customerName: string | null;
  itemCount: number;
  paymentMethod: string | null;
  notes: string | null;
};

export type SaleDetailItem = {
  id: string;
  productId: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
  lineTotal: number;
};

export type SalePayment = {
  id: string;
  amount: number;
  method: string;
  reference: string | null;
  paidAt: string;
  notes: string | null;
};

export type SaleDetail = {
  sale: SaleListItem & {
    subtotal: number;
    discountTotal: number;
    taxTotal: number;
    voidReason: string | null;
    createdByName: string | null;
  };
  items: SaleDetailItem[];
  payments: SalePayment[];
};

type SaleRow = {
  id: string;
  sale_number: string;
  status: string;
  subtotal: Numeric;
  discount_total: Numeric;
  tax_total: Numeric;
  total: Numeric;
  notes: string | null;
  void_reason: string | null;
  sold_at: string | Date | null;
  created_at: string | Date;
  customer_id: string | null;
  customer_name: string | null;
  paid: Numeric;
  payment_method: string | null;
  item_count: Numeric;
  created_by_name: string | null;
};

const SALE_SELECT = `
  select s.id, s.sale_number, s.status::text as status, s.subtotal, s.discount_total,
         s.tax_total, s.total, s.notes, s.void_reason, s.sold_at, s.created_at,
         s.customer_id, c.name as customer_name,
         coalesce((
           select sum(p.amount) from public.payments p
           where p.business_id = s.business_id and p.sale_id = s.id
         ), 0) as paid,
         (
           select p.method::text from public.payments p
           where p.business_id = s.business_id and p.sale_id = s.id
           order by p.created_at desc limit 1
         ) as payment_method,
         (
           select count(*) from public.sale_items si
           where si.business_id = s.business_id and si.sale_id = s.id
         ) as item_count,
         u.full_name as created_by_name
  from public.sales s
  left join public.customers c on c.id = s.customer_id and c.business_id = s.business_id
  left join public.users u on u.id = s.created_by
`;

function mapSaleRow(row: SaleRow): SaleListItem & {
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  voidReason: string | null;
  createdByName: string | null;
} {
  const total = num(row.total);
  const paid = num(row.paid);
  return {
    id: row.id,
    saleNumber: row.sale_number,
    status: row.status,
    total,
    paid,
    balance: row.status === "completed" ? Math.max(0, Math.round((total - paid) * 100) / 100) : 0,
    soldAt: toIso(row.sold_at),
    createdAt: new Date(row.created_at).toISOString(),
    customerId: row.customer_id,
    customerName: row.customer_name,
    itemCount: num(row.item_count),
    paymentMethod: row.payment_method,
    notes: row.notes,
    subtotal: num(row.subtotal),
    discountTotal: num(row.discount_total),
    taxTotal: num(row.tax_total),
    voidReason: row.void_reason,
    createdByName: row.created_by_name,
  };
}

export async function listSales(
  userId: string,
  businessId: string,
  filters: { q?: string; from?: Date | null; to?: Date | null; status?: string },
): Promise<SaleListItem[]> {
  const term = (filters.q ?? "").trim();
  const pattern = `%${term.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
  const status = filters.status && filters.status !== "all" ? filters.status : null;
  const from = filters.from ?? null;
  const to = filters.to ?? null;

  return withUserContext(userId, async (tx) => {
    const rows = await tx<SaleRow[]>`
      ${tx.unsafe(SALE_SELECT)}
      where s.business_id = ${businessId}::uuid
        and (
          ${term} = ''
          or s.sale_number ilike ${pattern} escape '\\'
          or coalesce(c.name, '') ilike ${pattern} escape '\\'
          or coalesce(s.notes, '') ilike ${pattern} escape '\\'
        )
        and (${status}::text is null or s.status::text = ${status}::text)
        and (${from}::timestamptz is null or coalesce(s.sold_at, s.created_at) >= ${from}::timestamptz)
        and (${to}::timestamptz is null or coalesce(s.sold_at, s.created_at) < ${to}::timestamptz)
      order by coalesce(s.sold_at, s.created_at) desc
      limit 200
    `;
    return rows.map((row) => {
      const mapped = mapSaleRow(row);
      return {
        id: mapped.id,
        saleNumber: mapped.saleNumber,
        status: mapped.status,
        total: mapped.total,
        paid: mapped.paid,
        balance: mapped.balance,
        soldAt: mapped.soldAt,
        createdAt: mapped.createdAt,
        customerId: mapped.customerId,
        customerName: mapped.customerName,
        itemCount: mapped.itemCount,
        paymentMethod: mapped.paymentMethod,
        notes: mapped.notes,
      };
    });
  });
}

export async function getSaleDetail(
  userId: string,
  businessId: string,
  saleId: string,
): Promise<SaleDetail | null> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<SaleRow[]>`
      ${tx.unsafe(SALE_SELECT)}
      where s.business_id = ${businessId}::uuid and s.id = ${saleId}::uuid
      limit 1
    `;
    const row = rows[0];
    if (!row) return null;
    const mapped = mapSaleRow(row);

    type ItemRow = {
      id: string;
      product_id: string | null;
      description: string;
      quantity: Numeric;
      unit_price: Numeric;
      discount: Numeric;
      tax_rate: Numeric;
      line_total: Numeric;
    };
    const itemRows = await tx<ItemRow[]>`
      select id, product_id, description, quantity, unit_price, discount, tax_rate, line_total
      from public.sale_items
      where business_id = ${businessId}::uuid and sale_id = ${saleId}::uuid
      order by created_at asc
    `;

    type PaymentRow = {
      id: string;
      amount: Numeric;
      method: string;
      reference: string | null;
      paid_at: string | Date;
      notes: string | null;
    };
    const paymentRows = await tx<PaymentRow[]>`
      select id, amount, method::text as method, reference, paid_at, notes
      from public.payments
      where business_id = ${businessId}::uuid and sale_id = ${saleId}::uuid
      order by paid_at asc
    `;

    return {
      sale: mapped,
      items: itemRows.map((item) => ({
        id: item.id,
        productId: item.product_id,
        description: item.description,
        quantity: num(item.quantity),
        unitPrice: num(item.unit_price),
        discount: num(item.discount),
        taxRate: num(item.tax_rate),
        lineTotal: num(item.line_total),
      })),
      payments: paymentRows.map((payment) => ({
        id: payment.id,
        amount: num(payment.amount),
        method: payment.method,
        reference: payment.reference,
        paidAt: new Date(payment.paid_at).toISOString(),
        notes: payment.notes,
      })),
    };
  });
}
