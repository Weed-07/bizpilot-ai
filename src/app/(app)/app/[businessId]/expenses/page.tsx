import type { Metadata } from "next";
import Link from "next/link";
import { Download, Plus, Receipt, Search } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { PlanFeatureUpsell } from "@/components/billing/plan-feature-upsell";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { hasActivePlanFeature } from "@/lib/billing/plans";
import {
  listExpenseCategories,
  listExpenses,
  summarizeExpenses,
} from "@/lib/expenses/queries";
import { PAYMENT_METHODS, paymentMethodLabel } from "@/lib/operations";
import { cn, formatAmount, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Expenses" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstString(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ExpensesPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: SearchParams;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("expenses.view")) {
    return (
      <EmptyState
        title="Expenses unavailable"
        description="Your role does not include permission to view expenses in this workspace."
      />
    );
  }

  if (!(await hasActivePlanFeature(user.id, businessId, "expenses"))) {
    return (
      <PlanFeatureUpsell
        businessId={businessId}
        title="Expenses are not included in your current plan"
        description="Your current plan does not include expense tracking. Any previously recorded expenses are safely preserved and remain accessible once your workspace has an active plan with expenses."
        planHint="Included with Business and Premium plans."
        canViewBilling={access.can("billing.view")}
      />
    );
  }

  const basePath = `/app/${businessId}`;
  const currency = access.business.currency.trim();
  const q = firstString(query.q) ?? "";
  const category = firstString(query.category) ?? "all";
  const method = firstString(query.method) ?? "all";
  const fromDate = firstString(query.from) ?? "";
  const toDate = firstString(query.to) ?? "";
  const includeArchived = query.archived === "1";

  const [expenses, categories] = await Promise.all([
    listExpenses(user.id, businessId, {
      q,
      category,
      paymentMethod: method,
      fromDate,
      toDate,
      includeArchived,
      timeZone: access.business.timezone,
    }),
    listExpenseCategories(user.id, businessId),
  ]);
  const summary = summarizeExpenses(expenses.filter((expense) => !expense.archivedAt));
  const hasFilters = Boolean(q || category !== "all" || method !== "all" || fromDate || toDate || includeArchived);

  const exportParams = new URLSearchParams();
  if (q) exportParams.set("q", q);
  if (category !== "all") exportParams.set("category", category);
  if (method !== "all") exportParams.set("method", method);
  if (fromDate) exportParams.set("from", fromDate);
  if (toDate) exportParams.set("to", toDate);
  if (includeArchived) exportParams.set("archived", "1");
  const exportQuery = exportParams.toString();
  const exportHref = `/api/businesses/${businessId}/expenses/export${exportQuery ? `?${exportQuery}` : ""}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Expenses</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Expenses &amp; receipts
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Track spending by category and payment method, attach receipt files, and export filtered expense records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={exportHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Download aria-hidden="true" className="h-4 w-4" />
            Export CSV
          </a>
          {access.can("expenses.manage") ? (
            <Link href={`${basePath}/expenses/new`} className={buttonVariants({ size: "sm" })}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              New expense
            </Link>
          ) : null}
        </div>
      </div>

      {query.deleted === "1" ? <Alert variant="success">Expense deleted.</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Active expenses in view</p>
            <p className="mt-1 text-xl font-semibold text-navy-900">{formatAmount(summary.total, currency)}</p>
            <p className="mt-1 text-xs text-slate-500">{summary.count} active records</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Average expense</p>
            <p className="mt-1 text-xl font-semibold text-navy-900">{formatAmount(summary.average, currency)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Top category</p>
            <p className="mt-1 truncate text-xl font-semibold text-navy-900">
              {summary.topCategory?.name ?? "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {summary.topCategory ? formatAmount(summary.topCategory.total, currency) : "No expenses in view"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Categories</p>
            <p className="mt-1 text-xl font-semibold text-navy-900">{categories.length}</p>
            <p className="mt-1 text-xs text-slate-500">Default and custom categories</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-4 sm:p-5">
          <form
            method="get"
            action={`${basePath}/expenses`}
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end"
          >
            <label className="text-xs font-medium text-slate-600 lg:col-span-2">
              Search
              <div className="relative mt-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="Description, category, reference, notes…"
                  className="pl-9"
                  maxLength={120}
                />
              </div>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Category
              <Select name="category" defaultValue={category} className="mt-1">
                <option value="all">All categories</option>
                {categories.map((item) => (
                  <option key={item.id} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Method
              <Select name="method" defaultValue={method} className="mt-1">
                <option value="all">All methods</option>
                {PAYMENT_METHODS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              From date
              <Input name="from" type="date" defaultValue={fromDate} className="mt-1" />
            </label>
            <label className="text-xs font-medium text-slate-600">
              To date
              <Input name="to" type="date" defaultValue={toDate} className="mt-1" />
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600 lg:col-span-2">
              <input
                type="checkbox"
                name="archived"
                value="1"
                defaultChecked={includeArchived}
                className="h-4 w-4 rounded border-slate-300"
              />
              Include archived expenses
            </label>
            <div className="flex gap-2 lg:col-span-4">
              <button type="submit" className={buttonVariants({ size: "sm" })}>
                Apply filters
              </button>
              <Link href={`${basePath}/expenses`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                Clear
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      {expenses.length === 0 ? (
        <EmptyState
          icon={<Receipt aria-hidden="true" className="h-5 w-5" />}
          title={hasFilters ? "No expenses match these filters" : "No expenses recorded yet"}
          description={
            hasFilters
              ? "Try clearing the search or widening the date range."
              : "Record rent, salaries, stock purchases, utilities, and other costs with optional receipt uploads."
          }
          action={
            access.can("expenses.manage") ? (
              <Link href={`${basePath}/expenses/new`} className={buttonVariants({ size: "sm" })}>
                <Plus aria-hidden="true" className="h-4 w-4" />
                Record expense
              </Link>
            ) : undefined
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Description</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">Method</th>
                    <th className="px-4 py-3 font-semibold">Reference</th>
                    <th className="px-4 py-3 font-semibold">Receipt</th>
                    <th className="px-4 py-3 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((expense) => (
                    <tr key={expense.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                      <td className="px-4 py-3 text-xs text-slate-500">{formatDate(expense.paidAt)}</td>
                      <td className="px-4 py-3">
                        <Link
                          href={`${basePath}/expenses/${expense.id}`}
                          className="font-medium text-brand-700 hover:underline"
                        >
                          {expense.description}
                        </Link>
                        {expense.archivedAt ? (
                          <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                            Archived
                          </span>
                        ) : null}
                        {expense.createdByName ? (
                          <p className="mt-0.5 text-[11px] text-slate-400">By {expense.createdByName}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{expense.category}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{paymentMethodLabel(expense.paymentMethod)}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{expense.reference ?? "—"}</td>
                      <td className="px-4 py-3 text-xs">
                        {expense.receiptUrl ? (
                          <a
                            href={expense.receiptUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-brand-700 hover:underline"
                          >
                            View
                          </a>
                        ) : (
                          <span className="text-slate-400">None</span>
                        )}
                      </td>
                      <td className={cn("px-4 py-3 text-right font-semibold", expense.archivedAt ? "text-slate-500" : "text-navy-900")}>
                        {formatAmount(expense.amount, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
