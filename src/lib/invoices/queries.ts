import "server-only";
import { withUserContext } from "@/lib/db/tenant";

type Numeric = string | number;

function num(value: Numeric | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toDateOnly(value: string | Date | null | undefined): string {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

export type InvoiceStatus =
  | "draft"
  | "pending"
  | "partially_paid"
  | "paid"
  | "overdue"
  | "cancelled";

export const INVOICE_STATUSES: Array<{ value: InvoiceStatus; label: string }> = [
  { value: "draft", label: "Draft" },
  { value: "pending", label: "Pending" },
  { value: "partially_paid", label: "Partially Paid" },
  { value: "paid", label: "Paid" },
  { value: "overdue", label: "Overdue" },
  { value: "cancelled", label: "Cancelled" },
];

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  pending: "Pending",
  sent: "Pending",
  partially_paid: "Partially Paid",
  paid: "Paid",
  overdue: "Overdue",
  cancelled: "Cancelled",
  void: "Cancelled",
};

export type InvoiceListItem = {
  id: string;
  invoiceNumber: string;
  status: InvoiceStatus;
  rawStatus: string;
  customerId: string | null;
  customerName: string | null;
  issueDate: string;
  dueDate: string;
  currency: string;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  total: number;
  paid: number;
  balance: number;
  paymentCount: number;
  itemCount: number;
  notes: string | null;
  createdAt: string;
};

export type InvoiceItemRow = {
  id: string;
  productId: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
  lineTotal: number;
};

export type InvoicePaymentRow = {
  id: string;
  amount: number;
  method: string;
  reference: string | null;
  notes: string | null;
  paidAt: string;
  createdByName: string | null;
};

export type InvoiceDetail = {
  invoice: InvoiceListItem & {
    cancelledReason: string | null;
    createdByName: string | null;
  };
  items: InvoiceItemRow[];
  payments: InvoicePaymentRow[];
};

export type InvoiceSummary = {
  totalInvoices: number;
  totalBilled: number;
  totalOutstanding: number;
  overdueCount: number;
  overdueAmount: number;
  paidCount: number;
  draftCount: number;
};

type InvoiceBaseRow = {
  id: string;
  invoice_number: string;
  raw_status: string;
  effective_status: string;
  customer_id: string | null;
  customer_name: string | null;
  issue_date: string | Date;
  due_date: string | Date;
  currency: string;
  subtotal: Numeric;
  discount_total: Numeric;
  tax_total: Numeric;
  total: Numeric;
  paid: Numeric;
  payment_count: Numeric;
  item_count: Numeric;
  notes: string | null;
  cancelled_reason: string | null;
  created_at: string | Date;
  created_by_name: string | null;
};

const BASE_SELECT = `
  select i.id, i.invoice_number, i.status::text as raw_status,
         case
           when i.status = 'draft' then 'draft'
           when i.status in ('cancelled', 'void') then 'cancelled'
           when i.status = 'paid' then 'paid'
           when i.total - coalesce(pay.paid, 0) <= 0.004 then 'paid'
           when i.due_date < ${"$"}1::date then 'overdue'
           when coalesce(pay.paid, 0) > 0.004 then 'partially_paid'
           else 'pending'
         end as effective_status,
         i.customer_id, c.name as customer_name, i.issue_date, i.due_date,
         i.currency, i.subtotal, i.discount_total, i.tax_total, i.total,
         coalesce(pay.paid, 0) as paid, coalesce(pay.payment_count, 0) as payment_count,
         coalesce(items.item_count, 0) as item_count,
         i.notes, i.cancelled_reason, i.created_at, u.full_name as created_by_name
  from public.invoices i
  left join public.customers c
    on c.id = i.customer_id and c.business_id = i.business_id
  left join lateral (
    select coalesce(sum(p.amount), 0) as paid, count(*) as payment_count
    from public.payments p
    where p.business_id = i.business_id and p.invoice_id = i.id
  ) pay on true
  left join lateral (
    select count(*) as item_count
    from public.invoice_items ii
    where ii.business_id = i.business_id and ii.invoice_id = i.id
  ) items on true
  left join public.users u on u.id = i.created_by
`;

function mapStatus(value: string): InvoiceStatus {
  if (
    value === "draft" ||
    value === "pending" ||
    value === "partially_paid" ||
    value === "paid" ||
    value === "overdue" ||
    value === "cancelled"
  ) {
    return value;
  }
  return "pending";
}

function mapBase(row: InvoiceBaseRow): InvoiceListItem {
  const total = num(row.total);
  const paid = num(row.paid);
  const status = mapStatus(row.effective_status);
  const balance = status === "cancelled" || status === "draft" ? 0 : round2(Math.max(total - paid, 0));
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    status,
    rawStatus: row.raw_status,
    customerId: row.customer_id,
    customerName: row.customer_name,
    issueDate: toDateOnly(row.issue_date),
    dueDate: toDateOnly(row.due_date),
    currency: row.currency.trim(),
    subtotal: num(row.subtotal),
    discountTotal: num(row.discount_total),
    taxTotal: num(row.tax_total),
    total,
    paid: round2(paid),
    balance,
    paymentCount: num(row.payment_count),
    itemCount: num(row.item_count),
    notes: row.notes,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function listInvoices(
  userId: string,
  businessId: string,
  filters: {
    q?: string;
    status?: string;
    customerId?: string;
    fromDate?: string;
    toDate?: string;
    today: string;
  },
): Promise<InvoiceListItem[]> {
  const term = (filters.q ?? "").trim();
  const pattern = `%${term.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
  const status = filters.status && filters.status !== "all" ? filters.status : null;
  const customerId = filters.customerId && filters.customerId !== "all" ? filters.customerId : null;
  const fromDate = filters.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.fromDate) ? filters.fromDate : null;
  const toDate = filters.toDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.toDate) ? filters.toDate : null;

  return withUserContext(userId, async (tx) => {
    const rows = await tx<InvoiceBaseRow[]>`
      with base as (
        ${tx.unsafe(BASE_SELECT.replace("$1", filters.today))}
        where i.business_id = ${businessId}::uuid
      )
      select * from base
      where (
          ${term} = ''
          or invoice_number ilike ${pattern} escape '\\'
          or coalesce(customer_name, '') ilike ${pattern} escape '\\'
          or coalesce(notes, '') ilike ${pattern} escape '\\'
        )
        and (${status}::text is null or effective_status = ${status}::text)
        and (${customerId}::uuid is null or customer_id = ${customerId}::uuid)
        and (${fromDate}::date is null or issue_date >= ${fromDate}::date)
        and (${toDate}::date is null or issue_date <= ${toDate}::date)
      order by created_at desc
      limit 200
    `;
    return rows.map(mapBase);
  });
}

export async function getInvoiceSummary(
  userId: string,
  businessId: string,
  today: string,
): Promise<InvoiceSummary> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<
      Array<{
        total_invoices: Numeric;
        total_billed: Numeric;
        total_outstanding: Numeric;
        overdue_count: Numeric;
        overdue_amount: Numeric;
        paid_count: Numeric;
        draft_count: Numeric;
      }>
    >`
      with base as (
        ${tx.unsafe(BASE_SELECT.replace("$1", today))}
        where i.business_id = ${businessId}::uuid
      ),
      balances as (
        select effective_status, total, paid,
               case
                 when effective_status in ('cancelled', 'draft') then 0
                 else greatest(total - paid, 0)
               end as balance
        from base
      )
      select
        count(*) as total_invoices,
        coalesce(sum(case when effective_status not in ('cancelled', 'draft') then total else 0 end), 0) as total_billed,
        coalesce(sum(case when effective_status in ('pending', 'partially_paid', 'overdue') then balance else 0 end), 0) as total_outstanding,
        count(*) filter (where effective_status = 'overdue') as overdue_count,
        coalesce(sum(case when effective_status = 'overdue' then balance else 0 end), 0) as overdue_amount,
        count(*) filter (where effective_status = 'paid') as paid_count,
        count(*) filter (where effective_status = 'draft') as draft_count
      from balances
    `;
    const row = rows[0];
    return {
      totalInvoices: num(row?.total_invoices),
      totalBilled: num(row?.total_billed),
      totalOutstanding: num(row?.total_outstanding),
      overdueCount: num(row?.overdue_count),
      overdueAmount: num(row?.overdue_amount),
      paidCount: num(row?.paid_count),
      draftCount: num(row?.draft_count),
    };
  });
}

export async function getInvoiceDetail(
  userId: string,
  businessId: string,
  invoiceId: string,
  today: string,
): Promise<InvoiceDetail | null> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<InvoiceBaseRow[]>`
      ${tx.unsafe(BASE_SELECT.replace("$1", today))}
      where i.business_id = ${businessId}::uuid and i.id = ${invoiceId}::uuid
      limit 1
    `;
    const row = rows[0];
    if (!row) return null;
    const mapped = mapBase(row);

    const itemRows = await tx<
      Array<{
        id: string;
        product_id: string | null;
        description: string;
        quantity: Numeric;
        unit_price: Numeric;
        discount: Numeric;
        tax_rate: Numeric;
        line_total: Numeric;
      }>
    >`
      select id, product_id, description, quantity, unit_price, discount, tax_rate, line_total
      from public.invoice_items
      where business_id = ${businessId}::uuid and invoice_id = ${invoiceId}::uuid
      order by created_at asc
    `;

    const paymentRows = await tx<
      Array<{
        id: string;
        amount: Numeric;
        method: string;
        reference: string | null;
        notes: string | null;
        paid_at: string | Date;
        created_by_name: string | null;
      }>
    >`
      select p.id, p.amount, p.method::text as method, p.reference, p.notes, p.paid_at,
             u.full_name as created_by_name
      from public.payments p
      left join public.users u on u.id = p.created_by
      where p.business_id = ${businessId}::uuid and p.invoice_id = ${invoiceId}::uuid
      order by p.paid_at asc, p.created_at asc
    `;

    return {
      invoice: {
        ...mapped,
        cancelledReason: row.cancelled_reason,
        createdByName: row.created_by_name,
      },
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
        notes: payment.notes,
        paidAt: new Date(payment.paid_at).toISOString(),
        createdByName: payment.created_by_name,
      })),
    };
  });
}

export type InvoiceFormProduct = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  description: string | null;
  sellingPrice: number;
  taxRate: number;
  isActive: boolean;
};

export type InvoiceFormCustomer = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  customerReference: string | null;
};

export async function listInvoiceFormOptions(
  userId: string,
  businessId: string,
): Promise<{ products: InvoiceFormProduct[]; customers: InvoiceFormCustomer[] }> {
  return withUserContext(userId, async (tx) => {
    const productRows = await tx<
      Array<{
        id: string;
        name: string;
        sku: string | null;
        unit: string;
        description: string | null;
        selling_price: Numeric;
        tax_rate: Numeric;
        is_active: boolean;
      }>
    >`
      select id, name, sku, unit, description, selling_price, tax_rate, is_active
      from public.products
      where business_id = ${businessId}::uuid and is_active
      order by name asc
      limit 1000
    `;
    const customerRows = await tx<
      Array<{
        id: string;
        name: string;
        email: string | null;
        phone: string | null;
        customer_reference: string | null;
      }>
    >`
      select id, name, email, phone, customer_reference
      from public.customers
      where business_id = ${businessId}::uuid and is_active
      order by name asc
      limit 1000
    `;
    return {
      products: productRows.map((row) => ({
        id: row.id,
        name: row.name,
        sku: row.sku,
        unit: row.unit,
        description: row.description,
        sellingPrice: num(row.selling_price),
        taxRate: num(row.tax_rate),
        isActive: row.is_active,
      })),
      customers: customerRows.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        customerReference: row.customer_reference,
      })),
    };
  });
}

export type BusinessInvoiceIdentity = {
  name: string;
  logoUrl: string | null;
  address: string | null;
  city: string;
  country: string;
  contactEmail: string;
  contactPhone: string | null;
  website: string | null;
  currency: string;
};

export async function getBusinessInvoiceIdentity(
  userId: string,
  businessId: string,
): Promise<BusinessInvoiceIdentity | null> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<
      Array<{
        name: string;
        logo_url: string | null;
        address: string | null;
        city: string;
        country: string;
        contact_email: string;
        contact_phone: string | null;
        website: string | null;
        currency: string;
      }>
    >`
      select name, logo_url, address, city, country::text as country, contact_email,
             contact_phone, website, currency
      from public.businesses
      where id = ${businessId}::uuid
      limit 1
    `;
    const row = rows[0];
    if (!row) return null;
    return {
      name: row.name,
      logoUrl: row.logo_url,
      address: row.address,
      city: row.city,
      country: row.country,
      contactEmail: row.contact_email,
      contactPhone: row.contact_phone,
      website: row.website,
      currency: row.currency.trim(),
    };
  });
}

export async function getEnabledPaymentMethodsForBusiness(
  userId: string,
  businessId: string,
): Promise<string[]> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<Array<{ enabled_payment_methods: string[] }>>`
      select enabled_payment_methods::text[] as enabled_payment_methods
      from public.businesses
      where id = ${businessId}::uuid
      limit 1
    `;
    return rows[0]?.enabled_payment_methods ?? ["cash"];
  });
}
