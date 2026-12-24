import "server-only";
import { type BusinessAccess } from "@/lib/auth/guards";
import { listCustomers } from "@/lib/customers/queries";
import { listExpenses, summarizeExpenses } from "@/lib/expenses/queries";
import { withUserContext } from "@/lib/db/tenant";
import { paymentMethodLabel } from "@/lib/operations";
import { INVOICE_STATUS_LABELS } from "@/lib/invoices/queries";
import { formatAmount, formatDate, formatQuantity } from "@/lib/utils";
import {
  resolveReportRange,
  type ReportPeriod,
  type ResolvedReportRange,
} from "./date-range";

export type ReportType =
  | "sales"
  | "revenue"
  | "expenses"
  | "profit"
  | "inventory"
  | "customers"
  | "outstanding";

export const REPORT_TYPES: Array<{ value: ReportType; label: string; description: string }> = [
  { value: "sales", label: "Sales report", description: "Daily, weekly, monthly, and annual sales performance." },
  { value: "revenue", label: "Revenue report", description: "Sales revenue, invoiced revenue, payments collected, and payment mix." },
  { value: "expenses", label: "Expense report", description: "Spending by category over the selected range." },
  { value: "profit", label: "Profit report", description: "Revenue, cost of goods sold, gross profit, expenses, and net profit." },
  { value: "inventory", label: "Inventory report", description: "Current stock quantities, valuation, and low-stock status." },
  { value: "customers", label: "Customer report", description: "Customer base, spending, segments, and outstanding balances." },
  { value: "outstanding", label: "Outstanding invoice report", description: "Receivables and aging as of the end of the selected range." },
];

export type ReportMetric = { label: string; value: string; hint?: string };

export type ReportTable = {
  title: string;
  description?: string;
  columns: string[];
  rows: string[][];
  align?: Array<"left" | "right">;
};

export type ReportSeries = { key: string; label: string; kind?: "bar" | "line" };

export type ReportChart = {
  title: string;
  description?: string;
  kind: "bar" | "line" | "composed" | "pie";
  data: Array<Record<string, string | number>>;
  xKey?: string;
  nameKey?: string;
  valueKey?: string;
  series?: ReportSeries[];
  currency?: boolean;
};

export type ReportResult = {
  type: ReportType;
  title: string;
  description: string;
  currency: string;
  range: ResolvedReportRange;
  available: boolean;
  message?: string;
  isEmpty: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  cards: ReportMetric[];
  charts: ReportChart[];
  tables: ReportTable[];
};

export type ReportInput = {
  type?: string;
  period?: string;
  from?: string;
  to?: string;
};

export function normalizeReportType(value: string | undefined): ReportType {
  return (
    value === "sales" ||
    value === "revenue" ||
    value === "expenses" ||
    value === "profit" ||
    value === "inventory" ||
    value === "customers" ||
    value === "outstanding"
      ? value
      : "sales"
  );
}

type Row = Record<string, unknown>;

function n(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function r2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function bucketMap(rows: Row[]): Map<string, Row> {
  const map = new Map<string, Row>();
  for (const row of rows) {
    const bucket = String(row.bucket ?? "");
    if (bucket) map.set(bucket, row);
  }
  return map;
}

function emptyResult(
  type: ReportType,
  range: ResolvedReportRange,
  currency: string,
  message: string,
): ReportResult {
  const meta = REPORT_TYPES.find((item) => item.value === type)!;
  return {
    type,
    title: meta.label,
    description: meta.description,
    currency,
    range,
    available: false,
    message,
    isEmpty: true,
    cards: [],
    charts: [],
    tables: [],
  };
}

function trendTable(
  range: ResolvedReportRange,
  rows: string[][],
  title: string,
  columns: string[],
  firstColumn = "Period",
  align?: Array<"left" | "right">,
): ReportTable {
  return {
    title,
    description: `${range.startDate} to ${range.endDate}`,
    columns: [firstColumn, ...columns],
    rows,
    align: align ?? ["left", ...columns.map(() => "right" as const)],
  };
}

async function buildSalesReport(
  userId: string,
  access: BusinessAccess,
  range: ResolvedReportRange,
  currency: string,
): Promise<ReportResult> {
  const businessId = access.business.id;
  const timeZone = access.business.timezone;
  if (!access.can("sales.view")) {
    return emptyResult("sales", range, currency, "Your role does not include permission to view sales.");
  }
  const data = await withUserContext(userId, async (tx) => {
    type SummaryRow = { total: unknown; orders: unknown; discounts: unknown; tax: unknown };
    const summaryRows = await tx<SummaryRow[]>`
      select coalesce(sum(total), 0) as total, count(*) as orders,
             coalesce(sum(discount_total), 0) as discounts,
             coalesce(sum(tax_total), 0) as tax
      from public.sales
      where business_id = ${businessId}::uuid
        and status = 'completed'
        and sold_at >= ${range.start} and sold_at < ${range.end}
    `;
    const unitsRows = await tx<Row[]>`
      select coalesce(sum(si.quantity), 0) as units
      from public.sale_items si
      join public.sales s on s.id = si.sale_id and s.business_id = si.business_id
      where s.business_id = ${businessId}::uuid
        and s.status = 'completed'
        and s.sold_at >= ${range.start} and s.sold_at < ${range.end}
    `;
    const bucketRows = await tx<Row[]>`
      select to_char(date_trunc(${range.granularity}, sold_at at time zone ${timeZone}), ${range.bucketPattern}) as bucket,
             coalesce(sum(total), 0) as revenue,
             count(*) as orders
      from public.sales
      where business_id = ${businessId}::uuid
        and status = 'completed'
        and sold_at >= ${range.start} and sold_at < ${range.end}
      group by 1
    `;
    const topRows = await tx<Row[]>`
      select coalesce(p.name, si.description) as name,
             coalesce(sum(si.quantity), 0) as units,
             coalesce(sum(si.line_total), 0) as revenue
      from public.sale_items si
      join public.sales s on s.id = si.sale_id and s.business_id = si.business_id
      left join public.products p on p.id = si.product_id and p.business_id = si.business_id
      where s.business_id = ${businessId}::uuid
        and s.status = 'completed'
        and s.sold_at >= ${range.start} and s.sold_at < ${range.end}
      group by coalesce(p.name, si.description)
      order by units desc, revenue desc
      limit 8
    `;
    const transactionRows = await tx<Row[]>`
      select s.id, s.sale_number, s.status::text as status, s.total, s.sold_at,
             c.name as customer_name,
             coalesce((
               select sum(p.amount) from public.payments p
               where p.business_id = s.business_id and p.sale_id = s.id
             ), 0) as paid
      from public.sales s
      left join public.customers c on c.id = s.customer_id and c.business_id = s.business_id
      where s.business_id = ${businessId}::uuid
        and s.sold_at >= ${range.start} and s.sold_at < ${range.end}
      order by s.sold_at desc nulls last
      limit 100
    `;
    return { summary: summaryRows[0], units: n(unitsRows[0]?.units), bucketRows, topRows, transactionRows };
  });

  const revenue = n(data.summary?.total);
  const orders = n(data.summary?.orders);
  const bucketRevenue = bucketMap(data.bucketRows);
  const chartData = range.buckets.map((bucket) => ({
    label: bucket.label,
    revenue: n(bucketRevenue.get(bucket.key)?.revenue),
    orders: n(bucketRevenue.get(bucket.key)?.orders),
  }));
  const trendRows = range.buckets.map((bucket) => {
    const row = bucketRevenue.get(bucket.key);
    return [
      bucket.label,
      formatAmount(n(row?.revenue), currency),
      String(n(row?.orders)),
    ];
  });

  return {
    type: "sales",
    title: "Sales report",
    description: `Completed sales performance for ${range.label.toLowerCase()}.`,
    currency,
    range,
    available: true,
    isEmpty: orders === 0,
    emptyTitle: "No sales in this range",
    emptyDescription: "Recorded completed sales will appear here with trends, top products, and transactions.",
    cards: [
      { label: "Revenue", value: formatAmount(revenue, currency) },
      { label: "Orders", value: String(orders) },
      { label: "Average order", value: formatAmount(orders > 0 ? r2(revenue / orders) : 0, currency) },
      { label: "Units sold", value: formatQuantity(data.units) },
      { label: "Discounts", value: formatAmount(n(data.summary?.discounts), currency) },
      { label: "Tax collected", value: formatAmount(n(data.summary?.tax), currency) },
    ],
    charts: [
      {
        title: "Sales trend",
        description: `Revenue and order count by ${range.granularity}.`,
        kind: "composed",
        data: chartData,
        xKey: "label",
        currency: true,
        series: [
          { key: "revenue", label: "Revenue", kind: "bar" },
          { key: "orders", label: "Orders", kind: "line" },
        ],
      },
    ],
    tables: [
      trendTable(range, trendRows, "Sales by period", ["Revenue", "Orders"]),
      {
        title: "Top products",
        columns: ["Product", "Units", "Revenue"],
        align: ["left", "right", "right"],
        rows: data.topRows.map((row) => [
          String(row.name ?? ""),
          formatQuantity(n(row.units)),
          formatAmount(n(row.revenue), currency),
        ]),
      },
      {
        title: "Sales transactions",
        description: "Latest 100 sales in the selected period.",
        columns: ["Sale", "Date", "Customer", "Status", "Total", "Paid", "Balance"],
        align: ["left", "left", "left", "left", "right", "right", "right"],
        rows: data.transactionRows.map((row) => {
          const total = n(row.total);
          const paid = n(row.paid);
          return [
            String(row.sale_number ?? ""),
            formatDate(String(row.sold_at ?? "")),
            String(row.customer_name ?? "Walk-in"),
            String(row.status ?? ""),
            formatAmount(total, currency),
            formatAmount(paid, currency),
            formatAmount(Math.max(r2(total - paid), 0), currency),
          ];
        }),
      },
    ],
  };
}

async function buildRevenueReport(
  userId: string,
  access: BusinessAccess,
  range: ResolvedReportRange,
  currency: string,
): Promise<ReportResult> {
  const businessId = access.business.id;
  const timeZone = access.business.timezone;
  if (!access.can("sales.view")) {
    return emptyResult("revenue", range, currency, "Your role does not include permission to view sales revenue.");
  }
  if (!access.can("payments.view")) {
    return emptyResult("revenue", range, currency, "Revenue reporting needs payments.view permission to read collected payments.");
  }
  const data = await withUserContext(userId, async (tx) => {
    const salesRows = await tx<Row[]>`
      select coalesce(sum(total), 0) as total, count(*) as orders
      from public.sales
      where business_id = ${businessId}::uuid
        and status = 'completed'
        and sold_at >= ${range.start} and sold_at < ${range.end}
    `;
    const collectedRows = await tx<Row[]>`
      select coalesce(sum(amount), 0) as total, count(*) as count
      from public.payments
      where business_id = ${businessId}::uuid
        and paid_at >= ${range.start} and paid_at < ${range.end}
    `;
    const invoicedRows = await tx<Row[]>`
      select coalesce(sum(total), 0) as total, count(*) as count
      from public.invoices
      where business_id = ${businessId}::uuid
        and sale_id is null
        and status::text not in ('draft', 'cancelled', 'void')
        and issue_date >= ${range.startDate}::date and issue_date <= ${range.endDate}::date
    `;
    const outstandingRows = await tx<Row[]>`
      with pay as (
        select invoice_id, coalesce(sum(amount), 0) as paid
        from public.payments
        where business_id = ${businessId}::uuid
          and invoice_id is not null
          and paid_at < ${range.end}
        group by invoice_id
      )
      select coalesce(sum(greatest(i.total - coalesce(pay.paid, 0), 0)), 0) as total
      from public.invoices i
      left join pay on pay.invoice_id = i.id
      where i.business_id = ${businessId}::uuid
        and i.status::text not in ('draft', 'cancelled', 'void')
        and i.issue_date <= ${range.endDate}::date
    `;
    const salesBuckets = await tx<Row[]>`
      select to_char(date_trunc(${range.granularity}, sold_at at time zone ${timeZone}), ${range.bucketPattern}) as bucket,
             coalesce(sum(total), 0) as revenue
      from public.sales
      where business_id = ${businessId}::uuid
        and status = 'completed'
        and sold_at >= ${range.start} and sold_at < ${range.end}
      group by 1
    `;
    const collectedBuckets = await tx<Row[]>`
      select to_char(date_trunc(${range.granularity}, paid_at at time zone ${timeZone}), ${range.bucketPattern}) as bucket,
             coalesce(sum(amount), 0) as collected
      from public.payments
      where business_id = ${businessId}::uuid
        and paid_at >= ${range.start} and paid_at < ${range.end}
      group by 1
    `;
    const methodRows = await tx<Row[]>`
      select method::text as method, count(*) as count, coalesce(sum(amount), 0) as total
      from public.payments
      where business_id = ${businessId}::uuid
        and paid_at >= ${range.start} and paid_at < ${range.end}
      group by method
      order by total desc
    `;
    const customerRows = await tx<Row[]>`
      select coalesce(c.name, 'Walk-in') as customer_name, coalesce(sum(s.total), 0) as revenue
      from public.sales s
      left join public.customers c on c.id = s.customer_id and c.business_id = s.business_id
      where s.business_id = ${businessId}::uuid
        and s.status = 'completed'
        and s.sold_at >= ${range.start} and s.sold_at < ${range.end}
      group by coalesce(c.name, 'Walk-in')
      order by revenue desc
      limit 10
    `;
    return { salesRows, collectedRows, invoicedRows, outstandingRows, salesBuckets, collectedBuckets, methodRows, customerRows };
  });

  const salesRevenue = n(data.salesRows[0]?.total);
  const collected = n(data.collectedRows[0]?.total);
  const invoiced = n(data.invoicedRows[0]?.total);
  const outstanding = n(data.outstandingRows[0]?.total);
  const salesMap = bucketMap(data.salesBuckets);
  const collectedMap = bucketMap(data.collectedBuckets);
  const chartData = range.buckets.map((bucket) => ({
    label: bucket.label,
    revenue: n(salesMap.get(bucket.key)?.revenue),
    collected: n(collectedMap.get(bucket.key)?.collected),
  }));
  const trendRows = range.buckets.map((bucket) => [
    bucket.label,
    formatAmount(n(salesMap.get(bucket.key)?.revenue), currency),
    formatAmount(n(collectedMap.get(bucket.key)?.collected), currency),
  ]);

  return {
    type: "revenue",
    title: "Revenue report",
    description: `Revenue recognised, invoices issued, and payments collected for ${range.label.toLowerCase()}.`,
    currency,
    range,
    available: true,
    isEmpty: salesRevenue === 0 && invoiced === 0 && collected === 0,
    emptyTitle: "No revenue in this range",
    emptyDescription: "Completed sales, issued invoices, and payments recorded in the period will appear here.",
    cards: [
      { label: "Sales revenue", value: formatAmount(salesRevenue, currency) },
      { label: "Invoiced revenue", value: formatAmount(invoiced, currency) },
      { label: "Payments collected", value: formatAmount(collected, currency) },
      { label: "Outstanding invoices", value: formatAmount(outstanding, currency) },
    ],
    charts: [
      {
        title: "Revenue vs collected",
        kind: "bar",
        description: `Sales revenue and payments collected by ${range.granularity}.`,
        data: chartData,
        xKey: "label",
        currency: true,
        series: [
          { key: "revenue", label: "Sales revenue" },
          { key: "collected", label: "Payments collected" },
        ],
      },
      {
        title: "Payment method mix",
        description: "Payments collected by method.",
        kind: "pie",
        data: data.methodRows.map((row) => ({
          name: paymentMethodLabel(String(row.method ?? "")),
          value: n(row.total),
        })),
        nameKey: "name",
        valueKey: "value",
        currency: true,
      },
    ],
    tables: [
      trendTable(range, trendRows, "Revenue trend", ["Sales revenue", "Payments collected"]),
      {
        title: "Payment methods",
        columns: ["Method", "Payments", "Total collected"],
        align: ["left", "right", "right"],
        rows: data.methodRows.map((row) => [
          paymentMethodLabel(String(row.method ?? "")),
          String(n(row.count)),
          formatAmount(n(row.total), currency),
        ]),
      },
      {
        title: "Top customers by sales revenue",
        columns: ["Customer", "Sales revenue"],
        align: ["left", "right"],
        rows: data.customerRows.map((row) => [
          String(row.customer_name ?? ""),
          formatAmount(n(row.revenue), currency),
        ]),
      },
    ],
  };
}

async function buildExpensesReport(
  userId: string,
  access: BusinessAccess,
  range: ResolvedReportRange,
  currency: string,
): Promise<ReportResult> {
  if (!access.can("expenses.view")) {
    return emptyResult("expenses", range, currency, "Your role does not include permission to view expenses.");
  }
  const businessId = access.business.id;
  const timeZone = access.business.timezone;
  const expenses = await listExpenses(userId, businessId, {
    fromDate: range.startDate,
    toDate: range.endDate,
    timeZone,
  });
  const summary = summarizeExpenses(expenses);
  const buckets = await withUserContext(userId, async (tx) => {
    const bucketRows = await tx<Row[]>`
      select to_char(date_trunc(${range.granularity}, paid_at at time zone ${timeZone}), ${range.bucketPattern}) as bucket,
             coalesce(sum(amount), 0) as total
      from public.expenses
      where business_id = ${businessId}::uuid
        and archived_at is null
        and paid_at >= ${range.start} and paid_at < ${range.end}
      group by 1
    `;
    return bucketMap(bucketRows);
  });
  const byCategory = new Map<string, { total: number; count: number }>();
  for (const expense of expenses) {
    const current = byCategory.get(expense.category) ?? { total: 0, count: 0 };
    current.total = r2(current.total + expense.amount);
    current.count += 1;
    byCategory.set(expense.category, current);
  }
  const categoryRows = Array.from(byCategory.entries())
    .map(([name, value]) => ({ name, ...value }))
    .sort((a, b) => b.total - a.total);

  return {
    type: "expenses",
    title: "Expense report",
    description: `Recorded business expenses for ${range.label.toLowerCase()}.`,
    currency,
    range,
    available: true,
    isEmpty: expenses.length === 0,
    emptyTitle: "No expenses in this range",
    emptyDescription: "Record expenses with categories and receipts to see spending trends here.",
    cards: [
      { label: "Total expenses", value: formatAmount(summary.total, currency) },
      { label: "Expenses recorded", value: String(summary.count) },
      { label: "Average expense", value: formatAmount(summary.average, currency) },
      {
        label: "Top category",
        value: summary.topCategory ? summary.topCategory.name : "—",
        hint: summary.topCategory ? formatAmount(summary.topCategory.total, currency) : undefined,
      },
    ],
    charts: [
      {
        title: "Expense trend",
        description: `Expenses by ${range.granularity}.`,
        kind: "bar",
        data: range.buckets.map((bucket) => ({
          label: bucket.label,
          expenses: n(buckets.get(bucket.key)?.total),
        })),
        xKey: "label",
        currency: true,
        series: [{ key: "expenses", label: "Expenses" }],
      },
      {
        title: "Expenses by category",
        kind: "pie",
        data: categoryRows.map((row) => ({ name: row.name, value: row.total })),
        nameKey: "name",
        valueKey: "value",
        currency: true,
      },
    ],
    tables: [
      {
        title: "Category breakdown",
        columns: ["Category", "Expenses", "Total", "Share"],
        align: ["left", "right", "right", "right"],
        rows: categoryRows.map((row) => [
          row.name,
          String(row.count),
          formatAmount(row.total, currency),
          summary.total > 0 ? `${((row.total / summary.total) * 100).toFixed(1)}%` : "0%",
        ]),
      },
      {
        title: "Expense entries",
        columns: ["Date", "Category", "Description", "Method", "Reference", "Amount", "Receipt"],
        align: ["left", "left", "left", "left", "left", "right", "left"],
        rows: expenses.map((expense) => [
          formatDate(expense.paidAt),
          expense.category,
          expense.description,
          paymentMethodLabel(expense.paymentMethod),
          expense.reference ?? "",
          formatAmount(expense.amount, currency),
          expense.receiptUrl ? "Yes" : "No",
        ]),
      },
    ],
  };
}

async function buildProfitReport(
  userId: string,
  access: BusinessAccess,
  range: ResolvedReportRange,
  currency: string,
): Promise<ReportResult> {
  if (!access.can("sales.view") || !access.can("expenses.view")) {
    return emptyResult(
      "profit",
      range,
      currency,
      "Profit reporting needs sales.view and expenses.view permissions.",
    );
  }
  const businessId = access.business.id;
  const timeZone = access.business.timezone;
  const canCost = access.can("products.view");
  const data = await withUserContext(userId, async (tx) => {
    const salesRows = await tx<Row[]>`
      select coalesce(sum(total), 0) as total
      from public.sales
      where business_id = ${businessId}::uuid
        and status = 'completed'
        and sold_at >= ${range.start} and sold_at < ${range.end}
    `;
    const invoicedRows = await tx<Row[]>`
      select coalesce(sum(total), 0) as total
      from public.invoices
      where business_id = ${businessId}::uuid
        and sale_id is null
        and status::text not in ('draft', 'cancelled', 'void')
        and issue_date >= ${range.startDate}::date and issue_date <= ${range.endDate}::date
    `;
    const expensesRows = await tx<Row[]>`
      select coalesce(sum(amount), 0) as total
      from public.expenses
      where business_id = ${businessId}::uuid
        and archived_at is null
        and paid_at >= ${range.start} and paid_at < ${range.end}
    `;
    const cogsRows = canCost
      ? await tx<Row[]>`
          select coalesce(sum(coalesce(p.cost_price, 0) * si.quantity), 0) as cogs
          from public.sale_items si
          join public.sales s on s.id = si.sale_id and s.business_id = si.business_id
          left join public.products p on p.id = si.product_id and p.business_id = si.business_id
          where s.business_id = ${businessId}::uuid
            and s.status = 'completed'
            and s.sold_at >= ${range.start} and s.sold_at < ${range.end}
        `
      : [];
    const revenueBuckets = await tx<Row[]>`
      select to_char(date_trunc(${range.granularity}, sold_at at time zone ${timeZone}), ${range.bucketPattern}) as bucket,
             coalesce(sum(total), 0) as revenue
      from public.sales
      where business_id = ${businessId}::uuid
        and status = 'completed'
        and sold_at >= ${range.start} and sold_at < ${range.end}
      group by 1
    `;
    const expenseBuckets = await tx<Row[]>`
      select to_char(date_trunc(${range.granularity}, paid_at at time zone ${timeZone}), ${range.bucketPattern}) as bucket,
             coalesce(sum(amount), 0) as expenses
      from public.expenses
      where business_id = ${businessId}::uuid
        and archived_at is null
        and paid_at >= ${range.start} and paid_at < ${range.end}
      group by 1
    `;
    const cogsBuckets = canCost
      ? await tx<Row[]>`
          select to_char(date_trunc(${range.granularity}, s.sold_at at time zone ${timeZone}), ${range.bucketPattern}) as bucket,
                 coalesce(sum(coalesce(p.cost_price, 0) * si.quantity), 0) as cogs
          from public.sale_items si
          join public.sales s on s.id = si.sale_id and s.business_id = si.business_id
          left join public.products p on p.id = si.product_id and p.business_id = si.business_id
          where s.business_id = ${businessId}::uuid
            and s.status = 'completed'
            and s.sold_at >= ${range.start} and s.sold_at < ${range.end}
          group by 1
        `
      : [];
    const expenseCategoryRows = await tx<Row[]>`
      select category, coalesce(sum(amount), 0) as total
      from public.expenses
      where business_id = ${businessId}::uuid
        and archived_at is null
        and paid_at >= ${range.start} and paid_at < ${range.end}
      group by category
      order by total desc
    `;
    return {
      sales: n(salesRows[0]?.total),
      invoiced: n(invoicedRows[0]?.total),
      expenses: n(expensesRows[0]?.total),
      cogs: canCost ? n(cogsRows[0]?.cogs) : null,
      revenueBuckets,
      expenseBuckets,
      cogsBuckets,
      expenseCategoryRows,
    };
  });

  const totalRevenue = r2(data.sales + data.invoiced);
  const cogs = data.cogs;
  const grossProfit = cogs !== null ? r2(totalRevenue - cogs) : null;
  const netProfit = r2(totalRevenue - (cogs ?? 0) - data.expenses);
  const revenueMap = bucketMap(data.revenueBuckets);
  const expenseMap = bucketMap(data.expenseBuckets);
  const cogsMap = bucketMap(data.cogsBuckets);
  const chartData = range.buckets.map((bucket) => {
    const revenue = n(revenueMap.get(bucket.key)?.revenue);
    const expenses = n(expenseMap.get(bucket.key)?.expenses);
    const bucketCogs = canCost ? n(cogsMap.get(bucket.key)?.cogs) : 0;
    return {
      label: bucket.label,
      revenue,
      expenses,
      profit: r2(revenue - bucketCogs - expenses),
    };
  });
  const trendRows = chartData.map((row) => [
    row.label,
    formatAmount(row.revenue, currency),
    formatAmount(row.expenses, currency),
    formatAmount(row.profit, currency),
  ]);

  return {
    type: "profit",
    title: "Profit report",
    description: `Revenue, costs, and net profit for ${range.label.toLowerCase()}.${
      cogs === null ? " Cost of goods sold is unavailable without products.view permission." : ""
    }`,
    currency,
    range,
    available: true,
    isEmpty: totalRevenue === 0 && data.expenses === 0,
    emptyTitle: "No revenue or expenses in this range",
    emptyDescription: "Completed sales, issued invoices, and expenses will produce a profit breakdown here.",
    cards: [
      { label: "Total revenue", value: formatAmount(totalRevenue, currency), hint: "Sales + invoiced revenue" },
      {
        label: "Cost of goods sold",
        value: cogs === null ? "—" : formatAmount(cogs, currency),
        hint: cogs === null ? "Requires products.view" : "Current product cost × units sold",
      },
      {
        label: "Gross profit",
        value: grossProfit === null ? "—" : formatAmount(grossProfit, currency),
        hint: grossProfit === null ? "Requires product cost data" : "Revenue − COGS",
      },
      { label: "Operating expenses", value: formatAmount(data.expenses, currency) },
      {
        label: "Net profit",
        value: formatAmount(netProfit, currency),
        hint: cogs === null ? "COGS excluded (cost data unavailable)" : "Revenue − COGS − expenses",
      },
    ],
    charts: [
      {
        title: "Revenue, expenses & profit",
        description: `Values by ${range.granularity}.`,
        kind: "composed",
        data: chartData,
        xKey: "label",
        currency: true,
        series: [
          { key: "revenue", label: "Revenue", kind: "bar" },
          { key: "expenses", label: "Expenses", kind: "bar" },
          { key: "profit", label: "Net profit", kind: "line" },
        ],
      },
    ],
    tables: [
      trendTable(range, trendRows, "Profit trend", ["Revenue", "Expenses", "Net profit"]),
      {
        title: "Profit summary",
        columns: ["Line item", "Amount"],
        align: ["left", "right"],
        rows: [
          ["Completed sales revenue", formatAmount(data.sales, currency)],
          ["Invoiced revenue (standalone invoices)", formatAmount(data.invoiced, currency)],
          ["Total revenue", formatAmount(totalRevenue, currency)],
          ["Cost of goods sold", cogs === null ? "Not available" : formatAmount(cogs, currency)],
          ["Gross profit", grossProfit === null ? "Not available" : formatAmount(grossProfit, currency)],
          ["Operating expenses", formatAmount(data.expenses, currency)],
          [
            cogs === null ? "Net profit (before COGS)" : "Net profit",
            formatAmount(netProfit, currency),
          ],
        ],
      },
      {
        title: "Expenses by category",
        columns: ["Category", "Amount"],
        align: ["left", "right"],
        rows: data.expenseCategoryRows.map((row) => [
          String(row.category ?? ""),
          formatAmount(n(row.total), currency),
        ]),
      },
    ],
  };
}

async function buildInventoryReport(
  userId: string,
  access: BusinessAccess,
  range: ResolvedReportRange,
  currency: string,
): Promise<ReportResult> {
  if (!access.can("products.view")) {
    return emptyResult("inventory", range, currency, "Your role does not include permission to view products and stock.");
  }
  const businessId = access.business.id;
  const rows = await withUserContext(userId, async (tx) => {
    return tx<Row[]>`
      select p.id, p.name, p.sku, p.unit, p.quantity, p.cost_price, p.selling_price,
             p.reorder_level, p.track_inventory, p.is_active,
             coalesce(c.name, 'Uncategorized') as category_name
      from public.products p
      left join public.categories c on c.id = p.category_id and c.business_id = p.business_id
      where p.business_id = ${businessId}::uuid
        and p.is_active
      order by p.name asc
      limit 1000
    `;
  });

  let stockValue = 0;
  let retailValue = 0;
  let lowStock = 0;
  let outOfStock = 0;
  const byCategory = new Map<string, { quantity: number; value: number }>();
  const mapped = rows.map((row) => {
    const quantity = n(row.quantity);
    const costPrice = n(row.cost_price);
    const sellingPrice = n(row.selling_price);
    const track = Boolean(row.track_inventory);
    const reorder = n(row.reorder_level);
    const value = track ? r2(quantity * costPrice) : 0;
    const retail = track ? r2(quantity * sellingPrice) : 0;
    stockValue = r2(stockValue + value);
    retailValue = r2(retailValue + retail);
    const low = track && quantity <= reorder;
    const out = track && quantity <= 0;
    if (low) lowStock += 1;
    if (out) outOfStock += 1;
    const category = String(row.category_name ?? "Uncategorized");
    const current = byCategory.get(category) ?? { quantity: 0, value: 0 };
    current.quantity = r2(current.quantity + (track ? quantity : 0));
    current.value = r2(current.value + value);
    byCategory.set(category, current);
    return {
      name: String(row.name ?? ""),
      sku: String(row.sku ?? ""),
      category,
      quantity,
      unit: String(row.unit ?? ""),
      costPrice,
      sellingPrice,
      reorder,
      track,
      value,
      retail,
      status: !track ? "Not tracked" : out ? "Out of stock" : low ? "Low stock" : "In stock",
    };
  });
  const categories = Array.from(byCategory.entries())
    .map(([name, value]) => ({ name, ...value }))
    .sort((a, b) => b.value - a.value);

  return {
    type: "inventory",
    title: "Inventory report",
    description: "Current stock snapshot for active products (valuation uses cost price).",
    currency,
    range,
    available: true,
    isEmpty: mapped.length === 0,
    emptyTitle: "No active products",
    emptyDescription: "Add products with stock quantities to generate an inventory valuation report.",
    cards: [
      { label: "Active products", value: String(mapped.length) },
      { label: "Stock value (cost)", value: formatAmount(stockValue, currency) },
      { label: "Retail value", value: formatAmount(retailValue, currency) },
      { label: "Low stock", value: String(lowStock) },
      { label: "Out of stock", value: String(outOfStock) },
    ],
    charts: [
      {
        title: "Stock value by category",
        kind: "bar",
        data: categories.map((item) => ({ label: item.name, value: item.value })),
        xKey: "label",
        currency: true,
        series: [{ key: "value", label: "Stock value" }],
      },
    ],
    tables: [
      {
        title: "Inventory by category",
        columns: ["Category", "Units on hand", "Stock value"],
        align: ["left", "right", "right"],
        rows: categories.map((item) => [
          item.name,
          formatQuantity(item.quantity),
          formatAmount(item.value, currency),
        ]),
      },
      {
        title: "Products",
        columns: ["Product", "SKU", "Category", "Qty", "Unit", "Cost", "Price", "Stock value", "Status"],
        align: ["left", "left", "left", "right", "left", "right", "right", "right", "left"],
        rows: mapped.map((item) => [
          item.name,
          item.sku,
          item.category,
          item.track ? formatQuantity(item.quantity) : "—",
          item.unit,
          formatAmount(item.costPrice, currency),
          formatAmount(item.sellingPrice, currency),
          formatAmount(item.value, currency),
          item.status,
        ]),
      },
    ],
  };
}

const SEGMENT_LABELS: Record<string, string> = {
  new: "New",
  active: "Active",
  at_risk: "At risk",
  dormant: "Dormant",
  vip: "VIP",
};

async function buildCustomersReport(
  userId: string,
  access: BusinessAccess,
  range: ResolvedReportRange,
  currency: string,
): Promise<ReportResult> {
  if (!access.can("customers.view")) {
    return emptyResult("customers", range, currency, "Your role does not include permission to view customers.");
  }
  if (!access.can("sales.view") || !access.can("payments.view")) {
    return emptyResult(
      "customers",
      range,
      currency,
      "Customer reporting needs sales.view and payments.view to calculate purchases and balances.",
    );
  }
  const businessId = access.business.id;
  const customers = await listCustomers(userId, businessId, { segment: "all" });
  const startMs = range.start.getTime();
  const endMs = range.end.getTime();
  const newCustomers = customers.filter((customer) => {
    const created = new Date(customer.createdAt).getTime();
    return created >= startMs && created < endMs;
  });
  const withPurchases = customers.filter((customer) => customer.purchaseCount > 0);
  const outstanding = customers.reduce((sum, customer) => sum + customer.outstandingBalance, 0);
  const bySegment = new Map<string, number>();
  for (const customer of customers) {
    bySegment.set(customer.segment, (bySegment.get(customer.segment) ?? 0) + 1);
  }
  const topCustomers = [...customers].sort((a, b) => b.totalSpent - a.totalSpent).slice(0, 8);

  return {
    type: "customers",
    title: "Customer report",
    description: `Customer base and spending overview for ${range.label.toLowerCase()}.`,
    currency,
    range,
    available: true,
    isEmpty: customers.length === 0,
    emptyTitle: "No customers yet",
    emptyDescription: "Add customer profiles to analyse purchases, segments, and outstanding balances.",
    cards: [
      { label: "Active customers", value: String(customers.length) },
      { label: "New in period", value: String(newCustomers.length) },
      { label: "Customers with purchases", value: String(withPurchases.length) },
      { label: "Outstanding balances", value: formatAmount(outstanding, currency) },
    ],
    charts: [
      {
        title: "Customer segments",
        kind: "pie",
        data: Array.from(bySegment.entries()).map(([segment, count]) => ({
          name: SEGMENT_LABELS[segment] ?? segment,
          value: count,
        })),
        nameKey: "name",
        valueKey: "value",
      },
      {
        title: "Top customers by lifetime spend",
        kind: "bar",
        data: topCustomers.map((customer) => ({ label: customer.name, value: customer.totalSpent })),
        xKey: "label",
        currency: true,
        series: [{ key: "value", label: "Total spent" }],
      },
    ],
    tables: [
      {
        title: "Customer list",
        columns: ["Customer", "Phone", "Segment", "Purchases", "Total spent", "Outstanding"],
        align: ["left", "left", "left", "right", "right", "right"],
        rows: customers.map((customer) => [
          customer.name,
          customer.phone ?? "",
          SEGMENT_LABELS[customer.segment] ?? customer.segment,
          String(customer.purchaseCount),
          formatAmount(customer.totalSpent, currency),
          formatAmount(customer.outstandingBalance, currency),
        ]),
      },
    ],
  };
}

async function buildOutstandingReport(
  userId: string,
  access: BusinessAccess,
  range: ResolvedReportRange,
  currency: string,
): Promise<ReportResult> {
  if (!access.can("invoices.view")) {
    return emptyResult("outstanding", range, currency, "Your role does not include permission to view invoices.");
  }
  if (!access.can("payments.view")) {
    return emptyResult(
      "outstanding",
      range,
      currency,
      "The outstanding invoice report needs payments.view to calculate balances accurately.",
    );
  }
  const businessId = access.business.id;
  const rows = await withUserContext(userId, async (tx) => {
    return tx<Row[]>`
      with pay as (
        select invoice_id, coalesce(sum(amount), 0) as paid
        from public.payments
        where business_id = ${businessId}::uuid
          and invoice_id is not null
          and paid_at < ${range.end}
        group by invoice_id
      )
      select i.id, i.invoice_number, i.issue_date, i.due_date, i.total, i.status::text as raw_status,
             c.name as customer_name,
             coalesce(pay.paid, 0) as paid,
             greatest(i.total - coalesce(pay.paid, 0), 0) as balance,
             (${range.endDate}::date - i.due_date) as days_from_due
      from public.invoices i
      left join public.customers c on c.id = i.customer_id and c.business_id = i.business_id
      left join pay on pay.invoice_id = i.id
      where i.business_id = ${businessId}::uuid
        and i.status::text not in ('draft', 'cancelled', 'void')
        and i.issue_date <= ${range.endDate}::date
        and i.total - coalesce(pay.paid, 0) > 0.004
      order by i.due_date asc
      limit 500
    `;
  });

  let totalOutstanding = 0;
  let overdueAmount = 0;
  let overdueCount = 0;
  const aging = new Map<string, { count: number; amount: number }>();
  const agingOrder = ["Not due", "1-30 days", "31-60 days", "61-90 days", "90+ days"];
  const mapped = rows.map((row) => {
    const total = n(row.total);
    const paid = n(row.paid);
    const balance = r2(n(row.balance));
    const daysFromDue = n(row.days_from_due);
    const overdue = daysFromDue > 0;
    let bucket = "Not due";
    if (overdue) {
      if (daysFromDue <= 30) bucket = "1-30 days";
      else if (daysFromDue <= 60) bucket = "31-60 days";
      else if (daysFromDue <= 90) bucket = "61-90 days";
      else bucket = "90+ days";
    }
    totalOutstanding = r2(totalOutstanding + balance);
    if (overdue) {
      overdueAmount = r2(overdueAmount + balance);
      overdueCount += 1;
    }
    const current = aging.get(bucket) ?? { count: 0, amount: 0 };
    current.count += 1;
    current.amount = r2(current.amount + balance);
    aging.set(bucket, current);
    return {
      invoiceNumber: String(row.invoice_number ?? ""),
      customerName: String(row.customer_name ?? "—"),
      issueDate: String(row.issue_date ?? "").slice(0, 10),
      dueDate: String(row.due_date ?? "").slice(0, 10),
      total,
      paid,
      balance,
      status: overdue ? "overdue" : paid > 0.004 ? "partially_paid" : "pending",
      daysOverdue: overdue ? daysFromDue : 0,
      bucket,
    };
  });

  return {
    type: "outstanding",
    title: "Outstanding invoice report",
    description: `Receivables as of ${range.endDate} (payments up to the end of the selected range).`,
    currency,
    range,
    available: true,
    isEmpty: mapped.length === 0,
    emptyTitle: "No outstanding invoices",
    emptyDescription: "All issued invoices are paid or none have been issued as of the end of this period.",
    cards: [
      { label: "Total outstanding", value: formatAmount(totalOutstanding, currency) },
      { label: "Open invoices", value: String(mapped.length) },
      { label: "Overdue amount", value: formatAmount(overdueAmount, currency) },
      { label: "Overdue invoices", value: String(overdueCount) },
    ],
    charts: [
      {
        title: "Receivables aging",
        kind: "bar",
        data: agingOrder.map((bucket) => ({
          label: bucket,
          value: aging.get(bucket)?.amount ?? 0,
        })),
        xKey: "label",
        currency: true,
        series: [{ key: "value", label: "Outstanding" }],
      },
    ],
    tables: [
      {
        title: "Aging summary",
        columns: ["Bucket", "Invoices", "Outstanding"],
        align: ["left", "right", "right"],
        rows: agingOrder.map((bucket) => [
          bucket,
          String(aging.get(bucket)?.count ?? 0),
          formatAmount(aging.get(bucket)?.amount ?? 0, currency),
        ]),
      },
      {
        title: "Outstanding invoices",
        columns: ["Invoice", "Customer", "Issued", "Due", "Status", "Total", "Paid", "Balance", "Days overdue"],
        align: ["left", "left", "left", "left", "left", "right", "right", "right", "right"],
        rows: mapped.map((row) => [
          row.invoiceNumber,
          row.customerName,
          row.issueDate,
          row.dueDate,
          INVOICE_STATUS_LABELS[row.status] ?? row.status,
          formatAmount(row.total, currency),
          formatAmount(row.paid, currency),
          formatAmount(row.balance, currency),
          row.daysOverdue > 0 ? String(row.daysOverdue) : "—",
        ]),
      },
    ],
  };
}

export function parseReportInput(input: ReportInput): {
  type: ReportType;
  period: ReportPeriod | undefined;
  from?: string;
  to?: string;
} {
  return {
    type: normalizeReportType(input.type),
    period: input.period as ReportPeriod | undefined,
    from: input.from,
    to: input.to,
  };
}

export async function getReportData(
  userId: string,
  access: BusinessAccess,
  input: ReportInput,
): Promise<ReportResult> {
  const type = normalizeReportType(input.type);
  const range = resolveReportRange(input, access.business.timezone);
  const currency = access.business.currency.trim();
  switch (type) {
    case "sales":
      return buildSalesReport(userId, access, range, currency);
    case "revenue":
      return buildRevenueReport(userId, access, range, currency);
    case "expenses":
      return buildExpensesReport(userId, access, range, currency);
    case "profit":
      return buildProfitReport(userId, access, range, currency);
    case "inventory":
      return buildInventoryReport(userId, access, range, currency);
    case "customers":
      return buildCustomersReport(userId, access, range, currency);
    case "outstanding":
      return buildOutstandingReport(userId, access, range, currency);
    default:
      return buildSalesReport(userId, access, range, currency);
  }
}

export function reportHasAccess(access: BusinessAccess): boolean {
  return (
    access.can("sales.view") ||
    access.can("expenses.view") ||
    access.can("invoices.view") ||
    access.can("products.view") ||
    access.can("customers.view")
  );
}
