import "server-only";
import { localDateStartToUtc } from "@/lib/date-range";
import { withUserContext } from "@/lib/db/tenant";

type Numeric = string | number;

function num(value: Numeric | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export type ExpenseListItem = {
  id: string;
  category: string;
  description: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  reference: string | null;
  notes: string | null;
  paidAt: string;
  receiptUrl: string | null;
  archivedAt: string | null;
  createdAt: string;
  createdByName: string | null;
};

export type ExpenseDetail = ExpenseListItem & {
  updatedAt: string;
};

export type ExpenseCategoryItem = {
  id: string;
  name: string;
  isDefault: boolean;
  expenseCount: number;
};

export type ExpenseSummary = {
  total: number;
  count: number;
  average: number;
  topCategory: { name: string; total: number } | null;
};

export type ExpenseFilters = {
  q?: string;
  category?: string;
  paymentMethod?: string;
  fromDate?: string;
  toDate?: string;
  includeArchived?: boolean;
  timeZone: string;
};

type ExpenseRow = {
  id: string;
  category: string;
  description: string;
  amount: Numeric;
  currency: string;
  payment_method: string;
  reference: string | null;
  notes: string | null;
  paid_at: string | Date;
  receipt_url: string | null;
  archived_at: string | Date | null;
  created_at: string | Date;
  updated_at?: string | Date;
  created_by_name: string | null;
};

function mapExpense(row: ExpenseRow): ExpenseDetail {
  return {
    id: row.id,
    category: row.category,
    description: row.description,
    amount: num(row.amount),
    currency: row.currency.trim(),
    paymentMethod: row.payment_method,
    reference: row.reference,
    notes: row.notes,
    paidAt: new Date(row.paid_at).toISOString(),
    receiptUrl: row.receipt_url,
    archivedAt: row.archived_at ? new Date(row.archived_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date(row.created_at).toISOString(),
    createdByName: row.created_by_name,
  };
}

export async function listExpenses(
  userId: string,
  businessId: string,
  filters: ExpenseFilters,
): Promise<ExpenseListItem[]> {
  const term = (filters.q ?? "").trim();
  const pattern = `%${term.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
  const category = filters.category && filters.category !== "all" ? filters.category : null;
  const method = filters.paymentMethod && filters.paymentMethod !== "all" ? filters.paymentMethod : null;
  const fromDate = filters.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.fromDate) ? filters.fromDate : null;
  const toDate = filters.toDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.toDate) ? filters.toDate : null;
  const from = fromDate ? localDateStartToUtc(fromDate, filters.timeZone) : null;
  const toStart = toDate ? localDateStartToUtc(toDate, filters.timeZone) : null;
  const to = toStart ? new Date(toStart.getTime() + 86_400_000) : null;
  const includeArchived = Boolean(filters.includeArchived);

  return withUserContext(userId, async (tx) => {
    const rows = await tx<ExpenseRow[]>`
      select e.id, e.category, e.description, e.amount, e.currency,
             e.payment_method::text as payment_method, e.reference, e.notes,
             e.paid_at, e.receipt_url, e.archived_at, e.created_at,
             u.full_name as created_by_name
      from public.expenses e
      left join public.users u on u.id = e.created_by
      where e.business_id = ${businessId}::uuid
        and (${includeArchived} or e.archived_at is null)
        and (${category}::text is null or lower(e.category) = lower(${category}::text))
        and (${method}::text is null or e.payment_method::text = ${method}::text)
        and (${from}::timestamptz is null or e.paid_at >= ${from}::timestamptz)
        and (${to}::timestamptz is null or e.paid_at < ${to}::timestamptz)
        and (
          ${term} = ''
          or e.description ilike ${pattern} escape '\\'
          or e.category ilike ${pattern} escape '\\'
          or coalesce(e.notes, '') ilike ${pattern} escape '\\'
          or coalesce(e.reference, '') ilike ${pattern} escape '\\'
        )
      order by e.paid_at desc, e.created_at desc
      limit 500
    `;
    return rows.map(mapExpense);
  });
}

export function summarizeExpenses(expenses: ExpenseListItem[]): ExpenseSummary {
  const total = expenses.reduce((sum, item) => sum + item.amount, 0);
  const byCategory = new Map<string, number>();
  for (const item of expenses) {
    byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + item.amount);
  }
  let topCategory: ExpenseSummary["topCategory"] = null;
  for (const [name, value] of byCategory) {
    if (!topCategory || value > topCategory.total) topCategory = { name, total: value };
  }
  return {
    total: Math.round((total + Number.EPSILON) * 100) / 100,
    count: expenses.length,
    average: expenses.length > 0 ? Math.round((total / expenses.length + Number.EPSILON) * 100) / 100 : 0,
    topCategory,
  };
}

export async function getExpenseDetail(
  userId: string,
  businessId: string,
  expenseId: string,
): Promise<ExpenseDetail | null> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<ExpenseRow[]>`
      select e.id, e.category, e.description, e.amount, e.currency,
             e.payment_method::text as payment_method, e.reference, e.notes,
             e.paid_at, e.receipt_url, e.archived_at, e.created_at, e.updated_at,
             u.full_name as created_by_name
      from public.expenses e
      left join public.users u on u.id = e.created_by
      where e.business_id = ${businessId}::uuid and e.id = ${expenseId}::uuid
      limit 1
    `;
    const row = rows[0];
    return row ? mapExpense(row) : null;
  });
}

export async function listExpenseCategories(
  userId: string,
  businessId: string,
): Promise<ExpenseCategoryItem[]> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<
      Array<{
        id: string;
        name: string;
        is_default: boolean;
        expense_count: Numeric;
      }>
    >`
      select ec.id, ec.name, ec.is_default,
             (
               select count(*) from public.expenses e
               where e.business_id = ec.business_id and lower(e.category) = lower(ec.name)
             ) as expense_count
      from public.expense_categories ec
      where ec.business_id = ${businessId}::uuid
      order by ec.is_default desc, ec.name asc
    `;
    const legacyRows = await tx<Array<{ name: string; count: Numeric }>>`
      select min(e.category) as name, count(*) as count
      from public.expenses e
      where e.business_id = ${businessId}::uuid
        and not exists (
          select 1 from public.expense_categories ec
          where ec.business_id = e.business_id and lower(ec.name) = lower(e.category)
        )
      group by lower(e.category)
      order by min(e.category) asc
    `;
    return [
      ...rows.map((row) => ({
        id: row.id,
        name: row.name,
        isDefault: row.is_default,
        expenseCount: num(row.expense_count),
      })),
      ...legacyRows.map((row) => ({
        id: `legacy:${row.name}`,
        name: row.name,
        isDefault: false,
        expenseCount: num(row.count),
      })),
    ];
  });
}
