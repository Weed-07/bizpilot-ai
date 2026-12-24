import "server-only";
import { localDateStartToUtc } from "@/lib/date-range";
import { withUserContext } from "@/lib/db/tenant";

type Numeric = string | number;

function num(value: Numeric | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export type PaymentListItem = {
  id: string;
  amount: number;
  currency: string;
  method: string;
  reference: string | null;
  notes: string | null;
  paidAt: string;
  source: "invoice" | "sale";
  invoiceId: string | null;
  invoiceNumber: string | null;
  saleId: string | null;
  saleNumber: string | null;
  customerId: string | null;
  customerName: string | null;
  createdByName: string | null;
};

export type PaymentSummary = {
  total: number;
  count: number;
  average: number;
  invoiceTotal: number;
  saleTotal: number;
};

export type PaymentFilters = {
  q?: string;
  method?: string;
  source?: string;
  fromDate?: string;
  toDate?: string;
  timeZone: string;
};

type PaymentRow = {
  id: string;
  amount: Numeric;
  currency: string;
  method: string;
  reference: string | null;
  notes: string | null;
  paid_at: string | Date;
  invoice_id: string | null;
  invoice_number: string | null;
  sale_id: string | null;
  sale_number: string | null;
  customer_id: string | null;
  customer_name: string | null;
  created_by_name: string | null;
};

function mapPayment(row: PaymentRow): PaymentListItem {
  return {
    id: row.id,
    amount: num(row.amount),
    currency: row.currency.trim(),
    method: row.method,
    reference: row.reference,
    notes: row.notes,
    paidAt: new Date(row.paid_at).toISOString(),
    source: row.invoice_id ? "invoice" : "sale",
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number,
    saleId: row.sale_id,
    saleNumber: row.sale_number,
    customerId: row.customer_id,
    customerName: row.customer_name,
    createdByName: row.created_by_name,
  };
}

export async function listPayments(
  userId: string,
  businessId: string,
  filters: PaymentFilters,
): Promise<PaymentListItem[]> {
  const term = (filters.q ?? "").trim();
  const pattern = `%${term.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
  const method = filters.method && filters.method !== "all" ? filters.method : null;
  const source =
    filters.source === "invoice" || filters.source === "sale" ? filters.source : null;
  const fromDate =
    filters.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.fromDate) ? filters.fromDate : null;
  const toDate =
    filters.toDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.toDate) ? filters.toDate : null;
  const fromUtc = fromDate ? localDateStartToUtc(fromDate, filters.timeZone) : null;
  const toStart = toDate ? localDateStartToUtc(toDate, filters.timeZone) : null;
  const toUtc = toStart ? new Date(toStart.getTime() + 86_400_000) : null;

  return withUserContext(userId, async (tx) => {
    const rows = await tx<PaymentRow[]>`
      select p.id, p.amount, p.currency, p.method::text as method, p.reference, p.notes, p.paid_at,
             p.invoice_id, i.invoice_number,
             p.sale_id, s.sale_number,
             p.customer_id, c.name as customer_name,
             u.full_name as created_by_name
      from public.payments p
      left join public.invoices i
        on i.id = p.invoice_id and i.business_id = p.business_id
      left join public.sales s
        on s.id = p.sale_id and s.business_id = p.business_id
      left join public.customers c
        on c.id = p.customer_id and c.business_id = p.business_id
      left join public.users u on u.id = p.created_by
      where p.business_id = ${businessId}::uuid
        and (${method}::text is null or p.method::text = ${method}::text)
        and (
          ${source}::text is null
          or (${source}::text = 'invoice' and p.invoice_id is not null)
          or (${source}::text = 'sale' and p.sale_id is not null)
        )
        and (${fromUtc}::timestamptz is null or p.paid_at >= ${fromUtc}::timestamptz)
        and (${toUtc}::timestamptz is null or p.paid_at < ${toUtc}::timestamptz)
        and (
          ${term} = ''
          or coalesce(p.reference, '') ilike ${pattern} escape '\\'
          or coalesce(p.notes, '') ilike ${pattern} escape '\\'
          or coalesce(i.invoice_number, '') ilike ${pattern} escape '\\'
          or coalesce(s.sale_number, '') ilike ${pattern} escape '\\'
          or coalesce(c.name, '') ilike ${pattern} escape '\\'
        )
      order by p.paid_at desc, p.created_at desc
      limit 500
    `;
    return rows.map(mapPayment);
  });
}

export function summarizePayments(payments: PaymentListItem[]): PaymentSummary {
  const total = payments.reduce((sum, item) => sum + item.amount, 0);
  const invoiceTotal = payments
    .filter((item) => item.source === "invoice")
    .reduce((sum, item) => sum + item.amount, 0);
  const saleTotal = payments
    .filter((item) => item.source === "sale")
    .reduce((sum, item) => sum + item.amount, 0);
  const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
  return {
    total: round(total),
    count: payments.length,
    average: payments.length > 0 ? round(total / payments.length) : 0,
    invoiceTotal: round(invoiceTotal),
    saleTotal: round(saleTotal),
  };
}
