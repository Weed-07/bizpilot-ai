import "server-only";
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

export type CustomerSegmentKey = "new" | "active" | "at_risk" | "dormant" | "vip";

export type CustomerListItem = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  customerReference: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  purchaseCount: number;
  totalSpent: number;
  outstandingBalance: number;
  lastPurchaseAt: string | null;
  interactionCount: number;
  segment: CustomerSegmentKey;
};

export type CustomerSaleRow = {
  id: string;
  saleNumber: string;
  status: string;
  total: number;
  paid: number;
  balance: number;
  soldAt: string | null;
};

export type CustomerInvoiceRow = {
  id: string;
  invoiceNumber: string;
  status: string;
  issueDate: string;
  dueDate: string;
  total: number;
  paid: number;
  balance: number;
};

export type CustomerInteractionRow = {
  id: string;
  interactionType: string;
  subject: string | null;
  notes: string;
  occurredAt: string;
  createdByName: string | null;
};

export type CustomerDetail = {
  customer: CustomerListItem;
  sales: CustomerSaleRow[];
  invoices: CustomerInvoiceRow[];
  interactions: CustomerInteractionRow[];
};

type CustomerRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  customer_reference: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string | Date;
  purchase_count: Numeric;
  total_spent: Numeric;
  outstanding_balance: Numeric;
  last_purchase_at: string | Date | null;
  interaction_count: Numeric;
};

function toDateOnly(value: string | Date | null | undefined): string {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function classifySegment(row: {
  purchaseCount: number;
  lastPurchaseAt: string | null;
  totalSpent: number;
}, averageSpend: number): CustomerSegmentKey {
  if (row.purchaseCount === 0) return "new";
  const last = row.lastPurchaseAt ? new Date(row.lastPurchaseAt).getTime() : 0;
  const daysSince = last ? (Date.now() - last) / 86_400_000 : Number.POSITIVE_INFINITY;
  if (row.purchaseCount >= 3 && row.totalSpent >= averageSpend && daysSince <= 90) return "vip";
  if (daysSince <= 30) return "active";
  if (daysSince <= 90) return "at_risk";
  return "dormant";
}

async function loadCustomerRows(
  tx: DbTransaction,
  businessId: string,
  search: string,
): Promise<CustomerRow[]> {
  const term = search.trim();
  const pattern = `%${term.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
  return tx<CustomerRow[]>`
    with completed_sales as (
      select customer_id,
             count(*) as purchase_count,
             coalesce(sum(total), 0) as total_spent,
             max(sold_at) as last_purchase_at
      from public.sales
      where business_id = ${businessId}::uuid
        and status = 'completed'
        and customer_id is not null
      group by customer_id
    ),
    sale_payments as (
      select p.sale_id, coalesce(sum(p.amount), 0) as paid
      from public.payments p
      join public.sales s on s.id = p.sale_id and s.business_id = p.business_id
      where p.business_id = ${businessId}::uuid
        and s.status = 'completed'
        and s.customer_id is not null
      group by p.sale_id
    ),
    sale_balances as (
      select s.customer_id,
             coalesce(sum(greatest(s.total - coalesce(sp.paid, 0), 0)), 0) as balance
      from public.sales s
      left join sale_payments sp on sp.sale_id = s.id
      where s.business_id = ${businessId}::uuid
        and s.status = 'completed'
        and s.customer_id is not null
      group by s.customer_id
    ),
    invoice_payments as (
      select p.invoice_id, coalesce(sum(p.amount), 0) as paid
      from public.payments p
      where p.business_id = ${businessId}::uuid and p.invoice_id is not null
      group by p.invoice_id
    ),
    invoice_balances as (
      select i.customer_id,
             coalesce(sum(greatest(i.total - coalesce(ip.paid, 0), 0)), 0) as balance
      from public.invoices i
      left join invoice_payments ip on ip.invoice_id = i.id
      where i.business_id = ${businessId}::uuid
        and i.sale_id is null
        and i.status::text not in ('draft', 'cancelled', 'void', 'paid')
      group by i.customer_id
    ),
    interaction_counts as (
      select customer_id, count(*) as interaction_count
      from public.customer_interactions
      where business_id = ${businessId}::uuid
      group by customer_id
    )
    select c.id, c.name, c.email, c.phone, c.address, c.city, c.country,
           c.customer_reference, c.notes, c.is_active, c.created_at,
           coalesce(cs.purchase_count, 0) as purchase_count,
           coalesce(cs.total_spent, 0) as total_spent,
           coalesce(sb.balance, 0) + coalesce(ib.balance, 0) as outstanding_balance,
           cs.last_purchase_at,
           coalesce(ic.interaction_count, 0) as interaction_count
    from public.customers c
    left join completed_sales cs on cs.customer_id = c.id
    left join sale_balances sb on sb.customer_id = c.id
    left join invoice_balances ib on ib.customer_id = c.id
    left join interaction_counts ic on ic.customer_id = c.id
    where c.business_id = ${businessId}::uuid
      and (
        ${term} = ''
        or c.name ilike ${pattern} escape '\\'
        or coalesce(c.email, '') ilike ${pattern} escape '\\'
        or coalesce(c.phone, '') ilike ${pattern} escape '\\'
        or coalesce(c.customer_reference, '') ilike ${pattern} escape '\\'
      )
    order by c.name asc
    limit 1000
  `;
}

export async function listCustomers(
  userId: string,
  businessId: string,
  filters: { q?: string; segment?: string; includeInactive?: boolean } = {},
): Promise<CustomerListItem[]> {
  return withUserContext(userId, async (tx) => {
    const rows = await loadCustomerRows(tx, businessId, filters.q ?? "");
    const mappedBase = rows.map((row) => {
      const purchaseCount = num(row.purchase_count);
      const totalSpent = num(row.total_spent);
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        address: row.address,
        city: row.city,
        country: row.country,
        customerReference: row.customer_reference,
        notes: row.notes,
        isActive: row.is_active,
        createdAt: new Date(row.created_at).toISOString(),
        purchaseCount,
        totalSpent,
        outstandingBalance: num(row.outstanding_balance),
        lastPurchaseAt: toIso(row.last_purchase_at),
        interactionCount: num(row.interaction_count),
        segment: "new" as CustomerSegmentKey,
      };
    });
    const purchasing = mappedBase.filter((row) => row.purchaseCount > 0);
    const averageSpend =
      purchasing.length > 0
        ? purchasing.reduce((sum, row) => sum + row.totalSpent, 0) / purchasing.length
        : 0;
    let result = mappedBase.map((row) => ({
      ...row,
      segment: classifySegment(row, averageSpend),
    }));
    if (!filters.includeInactive) {
      result = result.filter((row) => row.isActive);
    }
    const segment = filters.segment;
    if (segment && segment !== "all") {
      result = result.filter((row) => row.segment === segment);
    }
    return result;
  });
}

export async function getCustomerDetail(
  userId: string,
  businessId: string,
  customerId: string,
): Promise<CustomerDetail | null> {
  return withUserContext(userId, async (tx) => {
    const rows = await loadCustomerRows(tx, businessId, "");
    const row = rows.find((item) => item.id === customerId);
    if (!row) return null;
    const purchasing = rows.filter((item) => num(item.purchase_count) > 0);
    const averageSpend =
      purchasing.length > 0
        ? purchasing.reduce((sum, item) => sum + num(item.total_spent), 0) / purchasing.length
        : 0;
    const purchaseCount = num(row.purchase_count);
    const totalSpent = num(row.total_spent);
    const base = {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      address: row.address,
      city: row.city,
      country: row.country,
      customerReference: row.customer_reference,
      notes: row.notes,
      isActive: row.is_active,
      createdAt: new Date(row.created_at).toISOString(),
      purchaseCount,
      totalSpent,
      outstandingBalance: num(row.outstanding_balance),
      lastPurchaseAt: toIso(row.last_purchase_at),
      interactionCount: num(row.interaction_count),
    };
    const customer: CustomerListItem = {
      ...base,
      segment: classifySegment(base, averageSpend),
    };

    type SaleRow = {
      id: string;
      sale_number: string;
      status: string;
      total: Numeric;
      paid: Numeric;
      sold_at: string | Date | null;
    };
    const salesRows = await tx<SaleRow[]>`
      select s.id, s.sale_number, s.status::text as status, s.total, s.sold_at,
             coalesce((
               select sum(p.amount) from public.payments p
               where p.business_id = s.business_id and p.sale_id = s.id
             ), 0) as paid
      from public.sales s
      where s.business_id = ${businessId}::uuid
        and s.customer_id = ${customerId}::uuid
      order by s.sold_at desc nulls last, s.created_at desc
      limit 50
    `;

    type InvoiceRow = {
      id: string;
      invoice_number: string;
      status: string;
      issue_date: string | Date;
      due_date: string | Date;
      total: Numeric;
      paid: Numeric;
    };
    const invoiceRows = await tx<InvoiceRow[]>`
      select i.id, i.invoice_number, i.status::text as status, i.issue_date, i.due_date,
             i.total,
             coalesce((
               select sum(p.amount) from public.payments p
               where p.business_id = i.business_id and p.invoice_id = i.id
             ), 0) as paid
      from public.invoices i
      where i.business_id = ${businessId}::uuid
        and i.customer_id = ${customerId}::uuid
      order by i.issue_date desc, i.created_at desc
      limit 50
    `;

    type InteractionRow = {
      id: string;
      interaction_type: string;
      subject: string | null;
      notes: string;
      occurred_at: string | Date;
      created_by_name: string | null;
    };
    const interactionRows = await tx<InteractionRow[]>`
      select ci.id, ci.interaction_type, ci.subject, ci.notes, ci.occurred_at,
             u.full_name as created_by_name
      from public.customer_interactions ci
      left join public.users u on u.id = ci.created_by
      where ci.business_id = ${businessId}::uuid
        and ci.customer_id = ${customerId}::uuid
      order by ci.occurred_at desc, ci.created_at desc
      limit 100
    `;

    return {
      customer,
      sales: salesRows.map((sale) => {
        const total = num(sale.total);
        const paid = num(sale.paid);
        return {
          id: sale.id,
          saleNumber: sale.sale_number,
          status: sale.status,
          total,
          paid,
          balance: sale.status === "completed" ? Math.max(0, Math.round((total - paid) * 100) / 100) : 0,
          soldAt: toIso(sale.sold_at),
        };
      }),
      invoices: invoiceRows.map((invoice) => {
        const total = num(invoice.total);
        const paid = num(invoice.paid);
        return {
          id: invoice.id,
          invoiceNumber: invoice.invoice_number,
          status: invoice.status,
          issueDate: toDateOnly(invoice.issue_date),
          dueDate: toDateOnly(invoice.due_date),
          total,
          paid,
          balance:
            invoice.status === "paid" || invoice.status === "void" || invoice.status === "cancelled" || invoice.status === "draft"
              ? 0
              : Math.max(0, Math.round((total - paid) * 100) / 100),
        };
      }),
      interactions: interactionRows.map((item) => ({
        id: item.id,
        interactionType: item.interaction_type,
        subject: item.subject,
        notes: item.notes,
        occurredAt: new Date(item.occurred_at).toISOString(),
        createdByName: item.created_by_name,
      })),
    };
  });
}
