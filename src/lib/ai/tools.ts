import "server-only";
import type { BusinessAccess } from "@/lib/auth/guards";
import { addDaysToDateString, todayInTimeZone } from "@/lib/date-range";
import { withUserContext } from "@/lib/db/tenant";
import { computeInventoryIntelligence } from "@/lib/inventory/intelligence";
import { resolveReportRange } from "@/lib/reports/date-range";
import type { AiProductOption } from "./types";

type Numeric = string | number;

function num(value: Numeric | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toIso(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toDateOnly(value: string | Date | null | undefined): string {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

export type AiToolResource =
  | "sales"
  | "expenses"
  | "invoices"
  | "payments"
  | "products"
  | "inventory"
  | "customers";

export class AiToolError extends Error {
  readonly code: "forbidden" | "not_found" | "failed";
  readonly resource?: AiToolResource;

  constructor(code: "forbidden" | "not_found" | "failed", message: string, resource?: AiToolResource) {
    super(message);
    this.name = "AiToolError";
    this.code = code;
    this.resource = resource;
  }
}

function requirePermission(access: BusinessAccess, permission: string, resource: AiToolResource) {
  if (!access.can(permission)) {
    throw new AiToolError("forbidden", `Missing permission ${permission}.`, resource);
  }
}

export type AiPeriodKey = "today" | "week" | "month" | "last7" | "last30";

export type ResolvedAiRange = {
  key: AiPeriodKey;
  start: Date;
  end: Date;
  startDate: string;
  endDate: string;
};

/** Consistent timezone-aware date boundaries shared by every assistant tool. */
export function resolveAiRange(key: AiPeriodKey, timeZone: string, now = new Date()): ResolvedAiRange {
  if (key === "today") {
    const range = resolveReportRange({ period: "daily" }, timeZone, now);
    return { key, start: range.start, end: range.end, startDate: range.startDate, endDate: range.endDate };
  }
  if (key === "week") {
    const range = resolveReportRange({ period: "weekly" }, timeZone, now);
    return { key, start: range.start, end: range.end, startDate: range.startDate, endDate: range.endDate };
  }
  if (key === "month") {
    const range = resolveReportRange({ period: "monthly" }, timeZone, now);
    return { key, start: range.start, end: range.end, startDate: range.startDate, endDate: range.endDate };
  }
  const today = todayInTimeZone(timeZone, now);
  const days = key === "last7" ? 6 : 29;
  const range = resolveReportRange(
    { period: "custom", from: addDaysToDateString(today, -days), to: today },
    timeZone,
    now,
  );
  return { key, start: range.start, end: range.end, startDate: range.startDate, endDate: range.endDate };
}

export type AiSalesSummary = {
  period: AiPeriodKey;
  revenue: number;
  orders: number;
  averageOrder: number;
  unitsSold: number;
  range: ResolvedAiRange;
};

export async function getSalesSummary(
  userId: string,
  access: BusinessAccess,
  period: AiPeriodKey,
): Promise<AiSalesSummary> {
  requirePermission(access, "sales.view", "sales");
  const businessId = access.business.id;
  const range = resolveAiRange(period, access.business.timezone);
  const data = await withUserContext(userId, async (tx) => {
    const summaryRows = await tx<Array<{ revenue: Numeric; orders: Numeric }>>`
      select coalesce(sum(total), 0) as revenue, count(*)::int as orders
      from public.sales
      where business_id = ${businessId}::uuid
        and status = 'completed'
        and sold_at >= ${range.start}
        and sold_at < ${range.end}
    `;
    const unitRows = await tx<Array<{ units: Numeric }>>`
      select coalesce(sum(si.quantity), 0) as units
      from public.sale_items si
      join public.sales s on s.id = si.sale_id and s.business_id = si.business_id
      where s.business_id = ${businessId}::uuid
        and s.status = 'completed'
        and s.sold_at >= ${range.start}
        and s.sold_at < ${range.end}
    `;
    return { summary: summaryRows[0], units: num(unitRows[0]?.units) };
  });
  const revenue = round2(num(data.summary?.revenue));
  const orders = num(data.summary?.orders);
  return {
    period,
    revenue,
    orders,
    averageOrder: orders > 0 ? round2(revenue / orders) : 0,
    unitsSold: data.units,
    range,
  };
}

export type AiProfitSummary = {
  month: string;
  startDate: string;
  endDate: string;
  salesRevenue: number;
  invoicedRevenue: number;
  totalRevenue: number;
  cogs: number | null;
  grossProfit: number | null;
  expenses: number;
  netProfit: number | null;
  canViewCosts: boolean;
};

export async function getProfitSummary(
  userId: string,
  access: BusinessAccess,
  period: "month" | "last30" = "month",
): Promise<AiProfitSummary> {
  requirePermission(access, "sales.view", "sales");
  requirePermission(access, "expenses.view", "expenses");
  const businessId = access.business.id;
  const range = resolveAiRange(period, access.business.timezone);
  const canCost = access.can("products.view");

  const data = await withUserContext(userId, async (tx) => {
    const salesRows = await tx<Array<{ total: Numeric }>>`
      select coalesce(sum(total), 0) as total
      from public.sales
      where business_id = ${businessId}::uuid
        and status = 'completed'
        and sold_at >= ${range.start}
        and sold_at < ${range.end}
    `;
    const invoicedRows = await tx<Array<{ total: Numeric }>>`
      select coalesce(sum(total), 0) as total
      from public.invoices
      where business_id = ${businessId}::uuid
        and sale_id is null
        and status::text not in ('draft', 'cancelled', 'void')
        and issue_date >= ${range.startDate}::date
        and issue_date <= ${range.endDate}::date
    `;
    const expenseRows = await tx<Array<{ total: Numeric }>>`
      select coalesce(sum(amount), 0) as total
      from public.expenses
      where business_id = ${businessId}::uuid
        and archived_at is null
        and paid_at >= ${range.start}
        and paid_at < ${range.end}
    `;
    const cogsRows = canCost
      ? await tx<Array<{ cogs: Numeric }>>`
          select coalesce(sum(coalesce(p.cost_price, 0) * si.quantity), 0) as cogs
          from public.sale_items si
          join public.sales s on s.id = si.sale_id and s.business_id = si.business_id
          left join public.products p on p.id = si.product_id and p.business_id = si.business_id
          where s.business_id = ${businessId}::uuid
            and s.status = 'completed'
            and s.sold_at >= ${range.start}
            and s.sold_at < ${range.end}
        `
      : [];
    return {
      sales: round2(num(salesRows[0]?.total)),
      invoiced: round2(num(invoicedRows[0]?.total)),
      expenses: round2(num(expenseRows[0]?.total)),
      cogs: canCost ? round2(num(cogsRows[0]?.cogs)) : null,
    };
  });

  const totalRevenue = round2(data.sales + data.invoiced);
  const cogs = data.cogs;
  const grossProfit = cogs !== null ? round2(totalRevenue - cogs) : null;
  const netProfit = cogs !== null ? round2(totalRevenue - cogs - data.expenses) : null;
  return {
    month: range.startDate.slice(0, 7),
    startDate: range.startDate,
    endDate: range.endDate,
    salesRevenue: data.sales,
    invoicedRevenue: data.invoiced,
    totalRevenue,
    cogs,
    grossProfit,
    expenses: data.expenses,
    netProfit,
    canViewCosts: canCost,
  };
}

function requireInventoryRead(access: BusinessAccess) {
  requirePermission(access, "products.view", "products");
  requirePermission(access, "inventory.view", "inventory");
  requirePermission(access, "sales.view", "sales");
}

export async function getProductPerformance(userId: string, access: BusinessAccess) {
  requireInventoryRead(access);
  const data = await withUserContext(userId, (tx) =>
    computeInventoryIntelligence(tx, access.business.id),
  );
  return {
    generatedAt: data.generatedAt,
    fastMovers: data.fastMovers.slice(0, 6),
    decliningDemand: data.decliningDemand.slice(0, 6),
  };
}

export async function getRestockSuggestions(userId: string, access: BusinessAccess) {
  requireInventoryRead(access);
  const data = await withUserContext(userId, (tx) =>
    computeInventoryIntelligence(tx, access.business.id),
  );
  return {
    generatedAt: data.generatedAt,
    suggestions: data.restockSuggestions.slice(0, 8),
  };
}

export type AiInvoiceBalance = {
  invoiceNumber: string;
  customerName: string;
  issueDate: string;
  dueDate: string;
  total: number;
  paid: number;
  balance: number;
  daysOverdue: number;
  overdue: boolean;
};

export type AiInvoiceBalances = {
  today: string;
  currency: string;
  invoices: AiInvoiceBalance[];
  totalOutstanding: number;
  overdueAmount: number;
  overdueCount: number;
};

export async function getInvoiceBalances(
  userId: string,
  access: BusinessAccess,
): Promise<AiInvoiceBalances> {
  requirePermission(access, "invoices.view", "invoices");
  requirePermission(access, "payments.view", "payments");
  const businessId = access.business.id;
  const today = todayInTimeZone(access.business.timezone);
  const rows = await withUserContext(userId, async (tx) => {
    return tx<
      Array<{
        invoice_number: string;
        customer_name: string | null;
        issue_date: string | Date;
        due_date: string | Date;
        total: Numeric;
        paid: Numeric;
        balance: Numeric;
      }>
    >`
      with pay as (
        select invoice_id, coalesce(sum(amount), 0) as paid
        from public.payments
        where business_id = ${businessId}::uuid
          and invoice_id is not null
        group by invoice_id
      )
      select i.invoice_number,
             c.name as customer_name,
             i.issue_date,
             i.due_date,
             i.total,
             coalesce(pay.paid, 0) as paid,
             greatest(i.total - coalesce(pay.paid, 0), 0) as balance
      from public.invoices i
      left join public.customers c on c.id = i.customer_id and c.business_id = i.business_id
      left join pay on pay.invoice_id = i.id
      where i.business_id = ${businessId}::uuid
        and i.status::text not in ('draft', 'cancelled', 'void')
        and i.total - coalesce(pay.paid, 0) > 0.004
      order by i.due_date asc, i.invoice_number asc
      limit 100
    `;
  });

  const invoices: AiInvoiceBalance[] = rows.map((row) => {
    const dueDate = toDateOnly(row.due_date);
    const overdue = dueDate.length === 10 && dueDate < today;
    const daysOverdue = overdue
      ? Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000))
      : 0;
    return {
      invoiceNumber: String(row.invoice_number),
      customerName: row.customer_name ?? "—",
      issueDate: toDateOnly(row.issue_date),
      dueDate,
      total: round2(num(row.total)),
      paid: round2(num(row.paid)),
      balance: round2(num(row.balance)),
      daysOverdue,
      overdue,
    };
  });

  const overdue = invoices.filter((invoice) => invoice.overdue);
  return {
    today,
    currency: access.business.currency.trim(),
    invoices,
    totalOutstanding: round2(invoices.reduce((sum, invoice) => sum + invoice.balance, 0)),
    overdueAmount: round2(overdue.reduce((sum, invoice) => sum + invoice.balance, 0)),
    overdueCount: overdue.length,
  };
}

export type AiExpenseCategory = { name: string; count: number; total: number; share: number };

export type AiExpenseBreakdown = {
  period: AiPeriodKey;
  range: ResolvedAiRange;
  total: number;
  count: number;
  categories: AiExpenseCategory[];
};

export async function getExpenseBreakdown(
  userId: string,
  access: BusinessAccess,
  period: AiPeriodKey,
): Promise<AiExpenseBreakdown> {
  requirePermission(access, "expenses.view", "expenses");
  const businessId = access.business.id;
  const range = resolveAiRange(period, access.business.timezone);
  const rows = await withUserContext(userId, async (tx) => {
    return tx<Array<{ category: string; count: number; total: Numeric }>>`
      select category, count(*)::int as count, coalesce(sum(amount), 0) as total
      from public.expenses
      where business_id = ${businessId}::uuid
        and archived_at is null
        and paid_at >= ${range.start}
        and paid_at < ${range.end}
      group by category
      order by total desc, category asc
      limit 50
    `;
  });
  const total = round2(rows.reduce((sum, row) => sum + num(row.total), 0));
  const count = rows.reduce((sum, row) => sum + num(row.count), 0);
  return {
    period,
    range,
    total,
    count,
    categories: rows.map((row) => {
      const amount = round2(num(row.total));
      return {
        name: String(row.category),
        count: num(row.count),
        total: amount,
        share: total > 0 ? Math.round((amount / total) * 1000) / 10 : 0,
      };
    }),
  };
}

export type AiFrequentCustomer = {
  id: string;
  name: string;
  purchases: number;
  totalSpent: number;
  lastPurchaseAt: string | null;
};

export async function getFrequentCustomers(
  userId: string,
  access: BusinessAccess,
): Promise<AiFrequentCustomer[]> {
  requirePermission(access, "customers.view", "customers");
  requirePermission(access, "sales.view", "sales");
  const businessId = access.business.id;
  const rows = await withUserContext(userId, async (tx) => {
    return tx<
      Array<{
        id: string;
        name: string;
        purchases: number;
        total_spent: Numeric;
        last_purchase_at: string | Date | null;
      }>
    >`
      select c.id, c.name, count(s.id)::int as purchases,
             coalesce(sum(s.total), 0) as total_spent,
             max(s.sold_at) as last_purchase_at
      from public.customers c
      join public.sales s
        on s.customer_id = c.id and s.business_id = c.business_id
      where c.business_id = ${businessId}::uuid
        and s.status = 'completed'
      group by c.id, c.name
      order by purchases desc, total_spent desc, c.name asc
      limit 10
    `;
  });
  return rows.map((row) => ({
    id: row.id,
    name: String(row.name),
    purchases: num(row.purchases),
    totalSpent: round2(num(row.total_spent)),
    lastPurchaseAt: toIso(row.last_purchase_at),
  }));
}

export async function listActiveProducts(
  userId: string,
  access: BusinessAccess,
): Promise<AiProductOption[]> {
  if (!access.can("products.view")) return [];
  const businessId = access.business.id;
  const rows = await withUserContext(userId, async (tx) => {
    return tx<
      Array<{
        id: string;
        name: string;
        sku: string | null;
        unit: string;
        selling_price: Numeric;
        description: string | null;
      }>
    >`
      select id, name, sku, unit, selling_price, description
      from public.products
      where business_id = ${businessId}::uuid
        and is_active
      order by name asc
      limit 300
    `;
  });
  return rows.map((row) => ({
    id: row.id,
    name: String(row.name),
    sku: row.sku,
    unit: String(row.unit ?? "unit"),
    sellingPrice: round2(num(row.selling_price)),
    description: row.description,
  }));
}

export async function getActiveProduct(
  userId: string,
  access: BusinessAccess,
  productId: string,
): Promise<AiProductOption> {
  requirePermission(access, "products.view", "products");
  const businessId = access.business.id;
  const rows = await withUserContext(userId, async (tx) => {
    return tx<
      Array<{
        id: string;
        name: string;
        sku: string | null;
        unit: string;
        selling_price: Numeric;
        description: string | null;
      }>
    >`
      select id, name, sku, unit, selling_price, description
      from public.products
      where business_id = ${businessId}::uuid
        and id = ${productId}::uuid
        and is_active
      limit 1
    `;
  });
  const row = rows[0];
  if (!row) {
    throw new AiToolError("not_found", "Selected product was not found in this workspace.");
  }
  return {
    id: row.id,
    name: String(row.name),
    sku: row.sku,
    unit: String(row.unit ?? "unit"),
    sellingPrice: round2(num(row.selling_price)),
    description: row.description,
  };
}
