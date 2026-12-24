import "server-only";
import type { BusinessAccess } from "@/lib/auth/guards";
import {
  addDaysToDateString,
  currentMonthRange,
  localDateStartToUtc,
  resolveDateRange,
  todayInTimeZone,
  todayRange,
  type ResolvedDateRange,
} from "@/lib/date-range";
import { withUserContext } from "@/lib/db/tenant";

type Numeric = string | number;

function num(value: Numeric | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export type DashboardTransaction = {
  id: string;
  saleNumber: string;
  status: string;
  total: number;
  paid: number;
  paymentMethod: string | null;
  soldAt: string | null;
  customerName: string | null;
};

export type DashboardAlert = {
  id: string;
  kind: "low_stock" | "unpaid_invoice" | "recent_order" | "sales_change" | "task";
  severity: "info" | "warning" | "critical";
  title: string;
  detail: string;
  href?: string;
  at?: string | null;
};

export type DashboardTask = {
  id: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  priority: string;
  status: string;
  createdAt: string;
};

export type DashboardData = {
  range: ResolvedDateRange;
  can: {
    sales: boolean;
    expenses: boolean;
    products: boolean;
    customers: boolean;
    invoices: boolean;
    payments: boolean;
    inventory: boolean;
  };
  cards: {
    todaySales: number | null;
    todayOrders: number | null;
    monthlyRevenue: number | null;
    periodRevenue: number | null;
    periodOrders: number | null;
    totalExpenses: number | null;
    grossProfit: number | null;
    cogs: number | null;
    outstandingBalances: number | null;
    outstandingCustomers: number | null;
    totalProducts: number | null;
    lowStockProducts: number | null;
    totalCustomers: number | null;
  };
  charts: {
    salesPerformance: Array<{ label: string; revenue: number; orders: number }>;
    revenueTrends: Array<{ label: string; revenue: number }>;
    expensesVsRevenue: Array<{ label: string; revenue: number; expenses: number }>;
    bestSellers: Array<{ name: string; units: number; revenue: number }>;
    salesByCategory: Array<{ name: string; value: number }>;
    granularity: "hour" | "day" | "month";
  };
  recentTransactions: DashboardTransaction[];
  recentOrders: DashboardTransaction[];
  alerts: DashboardAlert[];
  tasks: DashboardTask[];
  salesChange: { current7d: number; previous7d: number; changePct: number | null } | null;
  lowStockList: Array<{ id: string; name: string; quantity: number; reorderLevel: number; unit: string }>;
  unpaidInvoices: Array<{
    id: string;
    invoiceNumber: string;
    customerName: string;
    dueDate: string;
    balance: number;
    status: string;
  }>;
};

type BucketRow = { bucket: string; revenue?: Numeric; orders?: Numeric; expenses?: Numeric };
type ProductMetricRow = { count: Numeric };
type BestSellerRow = { name: string; units: Numeric; revenue: Numeric };
type CategoryRow = { name: string; value: Numeric };
type LowStockRow = {
  id: string;
  name: string;
  quantity: Numeric;
  reorder_level: Numeric;
  unit: string;
};
type TransactionRow = {
  id: string;
  sale_number: string;
  status: string;
  total: Numeric;
  paid: Numeric;
  payment_method: string | null;
  sold_at: string | Date | null;
  customer_name: string | null;
};
type BalanceRow = { total: Numeric; customer_count: Numeric };
type CogsRow = { cogs: Numeric };
type InvoiceRow = {
  id: string;
  invoice_number: string;
  customer_name: string;
  due_date: string | Date;
  balance: Numeric;
  status: string;
};
type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  due_date: string | Date | null;
  priority: string;
  status: string;
  created_at: string | Date;
};
type ChangeRow = { current_7d: Numeric; previous_7d: Numeric };

function toIso(value: string | Date | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toDateOnly(value: string | Date): string {
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function shiftMonth(dateStr: string, delta: number): string {
  const [year, month] = dateStr.split("-").map(Number);
  const index = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(index / 12);
  const nextMonth = (index % 12) + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`;
}

function pickGranularity(range: ResolvedDateRange): "hour" | "day" | "month" {
  const hours = (range.end.getTime() - range.start.getTime()) / 3_600_000;
  if (hours <= 48) return "hour";
  if (hours > 62 * 24) return "month";
  return "day";
}

function bucketPattern(granularity: "hour" | "day" | "month"): string {
  if (granularity === "hour") return "YYYY-MM-DD HH24:00";
  if (granularity === "month") return "YYYY-MM";
  return "YYYY-MM-DD";
}

function listBucketKeys(granularity: "hour" | "day" | "month", range: ResolvedDateRange): string[] {
  const keys: string[] = [];
  if (granularity === "month") {
    let cursor = `${range.startDate.slice(0, 7)}-01`;
    const last = range.endDate.slice(0, 7);
    let guard = 0;
    while (cursor.slice(0, 7) <= last && guard < 400) {
      keys.push(cursor.slice(0, 7));
      cursor = shiftMonth(cursor, 1);
      guard += 1;
    }
    return keys;
  }
  if (granularity === "hour") {
    let date = range.startDate;
    let guard = 0;
    while (date <= range.endDate && guard < 10) {
      for (let hour = 0; hour < 24; hour += 1) {
        keys.push(`${date} ${String(hour).padStart(2, "0")}:00`);
      }
      date = addDaysToDateString(date, 1);
      guard += 1;
    }
    return keys;
  }
  let cursor = range.startDate;
  let guard = 0;
  while (cursor <= range.endDate && guard < 400) {
    keys.push(cursor);
    cursor = addDaysToDateString(cursor, 1);
    guard += 1;
  }
  return keys;
}

export function dashboardRangeFromParams(
  params: { range?: string; from?: string; to?: string },
  timeZone: string,
): ResolvedDateRange {
  return resolveDateRange(params, timeZone);
}

export async function getDashboardData(
  userId: string,
  access: BusinessAccess,
  rangeInput: { range?: string; from?: string; to?: string },
): Promise<DashboardData> {
  const businessId = access.business.id;
  const timeZone = access.business.timezone;
  const range = resolveDateRange(rangeInput, timeZone);
  const today = todayRange(timeZone);
  const todayDate = todayInTimeZone(timeZone);
  const month = currentMonthRange(timeZone);

  const canSales = access.can("sales.view");
  const canExpenses = access.can("expenses.view");
  const canProducts = access.can("products.view");
  const canCustomers = access.can("customers.view");
  const canInvoices = access.can("invoices.view");
  const canPayments = access.can("payments.view");
  const canInventory = access.can("inventory.view");

  const granularity = pickGranularity(range);
  const pattern = bucketPattern(granularity);
  const bucketKeys = listBucketKeys(granularity, range);

  const last7Start = localDateStartToUtc(addDaysToDateString(todayDate, -6), timeZone);
  const previous7Start = localDateStartToUtc(addDaysToDateString(todayDate, -13), timeZone);
  const todayEndOfTomorrow = localDateStartToUtc(addDaysToDateString(todayDate, 1), timeZone);

  const sixMonthStartDate = shiftMonth(`${todayDate.slice(0, 7)}-01`, -5);
  const sixMonthStart = localDateStartToUtc(sixMonthStartDate, timeZone);
  const sixMonthEnd = month.end;
  const sixMonthKeys: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    sixMonthKeys.push(shiftMonth(sixMonthStartDate, i).slice(0, 7));
  }

  return withUserContext(userId, async (tx) => {
    const cards: DashboardData["cards"] = {
      todaySales: null,
      todayOrders: null,
      monthlyRevenue: null,
      periodRevenue: null,
      periodOrders: null,
      totalExpenses: null,
      grossProfit: null,
      cogs: null,
      outstandingBalances: null,
      outstandingCustomers: null,
      totalProducts: null,
      lowStockProducts: null,
      totalCustomers: null,
    };

    let salesPerformance: Array<{ label: string; revenue: number; orders: number }> = [];
    let revenueTrends: Array<{ label: string; revenue: number }> = [];
    let expensesVsRevenue: Array<{ label: string; revenue: number; expenses: number }> = [];
    let bestSellers: Array<{ name: string; units: number; revenue: number }> = [];
    let salesByCategory: Array<{ name: string; value: number }> = [];
    let recentTransactions: DashboardTransaction[] = [];
    let recentOrders: DashboardTransaction[] = [];
    let salesChange: DashboardData["salesChange"] = null;
    let lowStockList: DashboardData["lowStockList"] = [];
    let unpaidInvoices: DashboardData["unpaidInvoices"] = [];
    let tasks: DashboardTask[] = [];

    if (canSales) {
      const todayRows = await tx<{ total: Numeric; orders: Numeric }[]>`
        select coalesce(sum(total), 0) as total, count(*) as orders
        from public.sales
        where business_id = ${businessId}::uuid
          and status = 'completed'
          and sold_at >= ${today.start} and sold_at < ${today.end}
      `;
      cards.todaySales = num(todayRows[0]?.total);
      cards.todayOrders = num(todayRows[0]?.orders);

      const monthRows = await tx<{ total: Numeric }[]>`
        select coalesce(sum(total), 0) as total
        from public.sales
        where business_id = ${businessId}::uuid
          and status = 'completed'
          and sold_at >= ${month.start} and sold_at < ${month.end}
      `;
      cards.monthlyRevenue = num(monthRows[0]?.total);

      const bucketRows = await tx<BucketRow[]>`
        select to_char(date_trunc(${granularity}, sold_at at time zone ${timeZone}), ${pattern}) as bucket,
               coalesce(sum(total), 0) as revenue,
               count(*) as orders
        from public.sales
        where business_id = ${businessId}::uuid
          and status = 'completed'
          and sold_at >= ${range.start} and sold_at < ${range.end}
        group by 1
        order by 1
      `;
      const bucketMap = new Map(
        bucketRows.map((row) => [
          row.bucket,
          { revenue: num(row.revenue), orders: num(row.orders) },
        ]),
      );
      salesPerformance = bucketKeys.map((label) => ({
        label,
        revenue: bucketMap.get(label)?.revenue ?? 0,
        orders: bucketMap.get(label)?.orders ?? 0,
      }));
      cards.periodRevenue = salesPerformance.reduce((sum, row) => sum + row.revenue, 0);
      cards.periodOrders = salesPerformance.reduce((sum, row) => sum + row.orders, 0);

      const cogsRows = await tx<CogsRow[]>`
        select coalesce(sum(coalesce(p.cost_price, 0) * si.quantity), 0) as cogs
        from public.sale_items si
        join public.sales s
          on s.id = si.sale_id and s.business_id = si.business_id
        left join public.products p
          on p.id = si.product_id and p.business_id = si.business_id
        where s.business_id = ${businessId}::uuid
          and s.status = 'completed'
          and s.sold_at >= ${range.start} and s.sold_at < ${range.end}
      `;
      cards.cogs = num(cogsRows[0]?.cogs);
      cards.grossProfit = Math.round(((cards.periodRevenue ?? 0) - (cards.cogs ?? 0)) * 100) / 100;

      const trendRows = await tx<BucketRow[]>`
        select to_char(date_trunc('month', sold_at at time zone ${timeZone}), 'YYYY-MM') as bucket,
               coalesce(sum(total), 0) as revenue
        from public.sales
        where business_id = ${businessId}::uuid
          and status = 'completed'
          and sold_at >= ${sixMonthStart} and sold_at < ${sixMonthEnd}
        group by 1
        order by 1
      `;
      const trendMap = new Map(trendRows.map((row) => [row.bucket, num(row.revenue)]));
      revenueTrends = sixMonthKeys.map((key) => ({ label: key, revenue: trendMap.get(key) ?? 0 }));

      const sellerRows = await tx<BestSellerRow[]>`
        select coalesce(p.name, si.description) as name,
               coalesce(sum(si.quantity), 0) as units,
               coalesce(sum(si.line_total), 0) as revenue
        from public.sale_items si
        join public.sales s
          on s.id = si.sale_id and s.business_id = si.business_id
        left join public.products p
          on p.id = si.product_id and p.business_id = si.business_id
        where s.business_id = ${businessId}::uuid
          and s.status = 'completed'
          and s.sold_at >= ${range.start} and s.sold_at < ${range.end}
        group by coalesce(p.name, si.description)
        order by units desc, revenue desc
        limit 6
      `;
      bestSellers = sellerRows.map((row) => ({
        name: row.name,
        units: num(row.units),
        revenue: num(row.revenue),
      }));

      const categoryRows = await tx<CategoryRow[]>`
        select coalesce(c.name, 'Uncategorized') as name,
               coalesce(sum(si.line_total), 0) as value
        from public.sale_items si
        join public.sales s
          on s.id = si.sale_id and s.business_id = si.business_id
        left join public.products p
          on p.id = si.product_id and p.business_id = si.business_id
        left join public.categories c
          on c.id = p.category_id and c.business_id = p.business_id
        where s.business_id = ${businessId}::uuid
          and s.status = 'completed'
          and s.sold_at >= ${range.start} and s.sold_at < ${range.end}
        group by coalesce(c.name, 'Uncategorized')
        order by value desc
      `;
      salesByCategory = categoryRows.map((row) => ({ name: row.name, value: num(row.value) }));

      const transactionRows = await tx<TransactionRow[]>`
        select s.id, s.sale_number, s.status::text as status, s.total, s.sold_at,
               c.name as customer_name,
               coalesce((
                 select sum(amount) from public.payments p
                 where p.business_id = s.business_id and p.sale_id = s.id
               ), 0) as paid,
               (
                 select p.method::text from public.payments p
                 where p.business_id = s.business_id and p.sale_id = s.id
                 order by p.created_at desc limit 1
               ) as payment_method
        from public.sales s
        left join public.customers c
          on c.id = s.customer_id and c.business_id = s.business_id
        where s.business_id = ${businessId}::uuid
        order by s.created_at desc
        limit 8
      `;
      recentTransactions = transactionRows.map((row) => ({
        id: row.id,
        saleNumber: row.sale_number,
        status: row.status,
        total: num(row.total),
        paid: num(row.paid),
        paymentMethod: row.payment_method,
        soldAt: toIso(row.sold_at),
        customerName: row.customer_name,
      }));

      const orderRows = await tx<TransactionRow[]>`
        select s.id, s.sale_number, s.status::text as status, s.total, s.sold_at,
               c.name as customer_name,
               coalesce((
                 select sum(amount) from public.payments p
                 where p.business_id = s.business_id and p.sale_id = s.id
               ), 0) as paid,
               (
                 select p.method::text from public.payments p
                 where p.business_id = s.business_id and p.sale_id = s.id
                 order by p.created_at desc limit 1
               ) as payment_method
        from public.sales s
        left join public.customers c
          on c.id = s.customer_id and c.business_id = s.business_id
        where s.business_id = ${businessId}::uuid
          and s.status = 'completed'
        order by s.sold_at desc
        limit 5
      `;
      recentOrders = orderRows.map((row) => ({
        id: row.id,
        saleNumber: row.sale_number,
        status: row.status,
        total: num(row.total),
        paid: num(row.paid),
        paymentMethod: row.payment_method,
        soldAt: toIso(row.sold_at),
        customerName: row.customer_name,
      }));

      const changeRows = await tx<ChangeRow[]>`
        select
          coalesce(sum(total) filter (
            where sold_at >= ${last7Start} and sold_at < ${todayEndOfTomorrow}
          ), 0) as current_7d,
          coalesce(sum(total) filter (
            where sold_at >= ${previous7Start} and sold_at < ${last7Start}
          ), 0) as previous_7d
        from public.sales
        where business_id = ${businessId}::uuid
          and status = 'completed'
          and sold_at >= ${previous7Start} and sold_at < ${todayEndOfTomorrow}
      `;
      const current7d = num(changeRows[0]?.current_7d);
      const previous7d = num(changeRows[0]?.previous_7d);
      salesChange = {
        current7d,
        previous7d,
        changePct:
          previous7d > 0 ? Math.round(((current7d - previous7d) / previous7d) * 1000) / 10 : null,
      };
    }

    if (canExpenses) {
      const expenseRows = await tx<{ total: Numeric }[]>`
        select coalesce(sum(amount), 0) as total
        from public.expenses
        where business_id = ${businessId}::uuid
          and paid_at >= ${range.start} and paid_at < ${range.end}
      `;
      cards.totalExpenses = num(expenseRows[0]?.total);
    }

    if (canSales) {
      if (canExpenses) {
        const expenseBucketRows = await tx<BucketRow[]>`
          select to_char(date_trunc(${granularity}, paid_at at time zone ${timeZone}), ${pattern}) as bucket,
                 coalesce(sum(amount), 0) as expenses
          from public.expenses
          where business_id = ${businessId}::uuid
            and paid_at >= ${range.start} and paid_at < ${range.end}
          group by 1
          order by 1
        `;
        const expenseMap = new Map(expenseBucketRows.map((row) => [row.bucket, num(row.expenses)]));
        expensesVsRevenue = salesPerformance.map((row) => ({
          label: row.label,
          revenue: row.revenue,
          expenses: expenseMap.get(row.label) ?? 0,
        }));
      } else {
        expensesVsRevenue = salesPerformance.map((row) => ({
          label: row.label,
          revenue: row.revenue,
          expenses: 0,
        }));
      }
    } else if (canExpenses) {
      const expenseBucketRows = await tx<BucketRow[]>`
        select to_char(date_trunc(${granularity}, paid_at at time zone ${timeZone}), ${pattern}) as bucket,
               coalesce(sum(amount), 0) as expenses
        from public.expenses
        where business_id = ${businessId}::uuid
          and paid_at >= ${range.start} and paid_at < ${range.end}
        group by 1
        order by 1
      `;
      const expenseMap = new Map(expenseBucketRows.map((row) => [row.bucket, num(row.expenses)]));
      expensesVsRevenue = bucketKeys.map((label) => ({
        label,
        revenue: 0,
        expenses: expenseMap.get(label) ?? 0,
      }));
    }

    if (canSales && canPayments) {
      const balanceRows = await tx<BalanceRow[]>`
        with completed_sales as (
          select id, customer_id, total
          from public.sales
          where business_id = ${businessId}::uuid
            and status = 'completed'
        ),
        sale_payments as (
          select sale_id, sum(amount) as paid
          from public.payments
          where business_id = ${businessId}::uuid and sale_id is not null
          group by sale_id
        ),
        sale_balances as (
          select s.customer_id,
                 coalesce(sum(s.total), 0) - coalesce(sum(coalesce(p.paid, 0)), 0) as balance
          from completed_sales s
          left join sale_payments p on p.sale_id = s.id
          where s.customer_id is not null
          group by s.customer_id
        ),
        invoice_payments as (
          select invoice_id, sum(amount) as paid
          from public.payments
          where business_id = ${businessId}::uuid and invoice_id is not null
          group by invoice_id
        ),
        invoice_balances as (
          select i.customer_id,
                 coalesce(sum(i.total), 0) - coalesce(sum(coalesce(p.paid, 0)), 0) as balance
          from public.invoices i
          left join invoice_payments p on p.invoice_id = i.id
          where i.business_id = ${businessId}::uuid
            and i.sale_id is null
            and i.status::text not in ('draft', 'cancelled', 'void', 'paid')
          group by i.customer_id
        ),
        all_balances as (
          select customer_id, sum(balance) as balance
          from (
            select * from sale_balances
            union all
            select * from invoice_balances
          ) combined
          group by customer_id
        )
        select
          coalesce(sum(case when balance > 0.004 then balance else 0 end), 0) as total,
          count(*) filter (where balance > 0.004) as customer_count
        from all_balances
      `;
      cards.outstandingBalances = num(balanceRows[0]?.total);
      cards.outstandingCustomers = num(balanceRows[0]?.customer_count);
    }

    if (canProducts) {
      const productRows = await tx<ProductMetricRow[]>`
        select count(*) as count
        from public.products
        where business_id = ${businessId}::uuid and is_active
      `;
      cards.totalProducts = num(productRows[0]?.count);
      const lowRows = await tx<ProductMetricRow[]>`
        select count(*) as count
        from public.products
        where business_id = ${businessId}::uuid
          and is_active
          and track_inventory
          and quantity <= reorder_level
      `;
      cards.lowStockProducts = num(lowRows[0]?.count);
      const lowListRows = await tx<LowStockRow[]>`
        select id, name, quantity, reorder_level, unit
        from public.products
        where business_id = ${businessId}::uuid
          and is_active
          and track_inventory
          and quantity <= reorder_level
        order by (quantity <= 0) desc, quantity asc, name asc
        limit 5
      `;
      lowStockList = lowListRows.map((row) => ({
        id: row.id,
        name: row.name,
        quantity: num(row.quantity),
        reorderLevel: num(row.reorder_level),
        unit: row.unit,
      }));
    }

    if (canCustomers) {
      const customerRows = await tx<ProductMetricRow[]>`
        select count(*) as count
        from public.customers
        where business_id = ${businessId}::uuid and is_active
      `;
      cards.totalCustomers = num(customerRows[0]?.count);
    }

    if (canInvoices) {
      const invoiceRows = await tx<InvoiceRow[]>`
        select i.id, i.invoice_number, i.due_date, i.status::text as status,
               c.name as customer_name,
               i.total - coalesce((
                 select sum(p.amount) from public.payments p
                 where p.business_id = i.business_id and p.invoice_id = i.id
               ), 0) as balance
        from public.invoices i
        join public.customers c
          on c.id = i.customer_id and c.business_id = i.business_id
        where i.business_id = ${businessId}::uuid
          and i.status::text not in ('draft', 'cancelled', 'void', 'paid')
          and i.total > coalesce((
            select sum(p.amount) from public.payments p
            where p.business_id = i.business_id and p.invoice_id = i.id
          ), 0)
        order by i.due_date asc
        limit 10
      `;
      unpaidInvoices = invoiceRows.map((row) => ({
        id: row.id,
        invoiceNumber: row.invoice_number,
        customerName: row.customer_name,
        dueDate: toDateOnly(row.due_date),
        balance: num(row.balance),
        status: row.status,
      }));
    }

    const taskRows = await tx<TaskRow[]>`
      select id, title, description, due_date, priority, status, created_at
      from public.tasks
      where business_id = ${businessId}::uuid
      order by (status = 'pending') desc, due_date nulls last, created_at desc
      limit 12
    `;
    tasks = taskRows.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      dueDate: row.due_date ? toDateOnly(row.due_date) : null,
      priority: row.priority,
      status: row.status,
      createdAt: new Date(row.created_at).toISOString(),
    }));

    const alerts: DashboardAlert[] = [];
    for (const item of lowStockList.slice(0, 5)) {
      alerts.push({
        id: `low-${item.id}`,
        kind: "low_stock",
        severity: item.quantity <= 0 ? "critical" : "warning",
        title: item.quantity <= 0 ? `${item.name} is out of stock` : `${item.name} is low on stock`,
        detail: `${item.quantity} ${item.unit} on hand · minimum ${item.reorderLevel} ${item.unit}`,
        href: `/app/${businessId}/inventory/${item.id}`,
      });
    }
    for (const invoice of unpaidInvoices.slice(0, 5)) {
      alerts.push({
        id: `invoice-${invoice.id}`,
        kind: "unpaid_invoice",
        severity: invoice.dueDate < todayDate ? "critical" : "warning",
        title: `Invoice ${invoice.invoiceNumber} is unpaid`,
        detail: `${invoice.customerName} · ${invoice.balance.toFixed(2)} outstanding · due ${invoice.dueDate}`,
        href: `/app/${businessId}/invoices/${invoice.id}`,
      });
    }
    for (const order of recentOrders.slice(0, 3)) {
      alerts.push({
        id: `order-${order.id}`,
        kind: "recent_order",
        severity: "info",
        title: `Recent order ${order.saleNumber}`,
        detail: `${order.customerName ?? "Walk-in customer"} · ${order.total.toFixed(2)}`,
        href: `/app/${businessId}/sales/${order.id}`,
        at: order.soldAt,
      });
    }
    if (salesChange && salesChange.changePct !== null && Math.abs(salesChange.changePct) >= 35) {
      const rising = salesChange.changePct > 0;
      alerts.push({
        id: "sales-change",
        kind: "sales_change",
        severity: rising ? "info" : "warning",
        title: rising ? "Unusual sales increase" : "Unusual sales decline",
        detail: `Last 7 days are ${rising ? "up" : "down"} ${Math.abs(salesChange.changePct).toFixed(1)}% vs the previous 7 days.`,
        href: `/app/${businessId}/sales?range=last7`,
      });
    }
    const pendingTasks = tasks.filter((task) => task.status === "pending").slice(0, 4);
    for (const task of pendingTasks) {
      alerts.push({
        id: `task-${task.id}`,
        kind: "task",
        severity: task.dueDate && task.dueDate < todayDate ? "warning" : "info",
        title: `Pending task: ${task.title}`,
        detail: task.dueDate
          ? `${task.priority} priority · due ${task.dueDate}`
          : `${task.priority} priority · no due date`,
      });
    }

    return {
      range,
      can: {
        sales: canSales,
        expenses: canExpenses,
        products: canProducts,
        customers: canCustomers,
        invoices: canInvoices,
        payments: canPayments,
        inventory: canInventory,
      },
      cards,
      charts: {
        salesPerformance,
        revenueTrends,
        expensesVsRevenue,
        bestSellers,
        salesByCategory,
        granularity,
      },
      recentTransactions,
      recentOrders,
      alerts,
      tasks,
      salesChange,
      lowStockList,
      unpaidInvoices,
    };
  });
}

