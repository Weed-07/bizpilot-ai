import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, Receipt } from "lucide-react";
import { updateExpenseAction } from "@/actions/expenses";
import { ArchiveExpenseForm, DeleteExpenseForm } from "@/components/expenses/expense-actions";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { PlanFeatureUpsell } from "@/components/billing/plan-feature-upsell";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { hasActivePlanFeature } from "@/lib/billing/plans";
import { todayInTimeZone } from "@/lib/date-range";
import { getExpenseDetail, listExpenseCategories } from "@/lib/expenses/queries";
import { paymentMethodLabel } from "@/lib/operations";
import { formatAmount, formatDate, formatDateTime } from "@/lib/utils";
import { UUID_REGEX } from "@/lib/validation/common";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Expense detail" };

export default async function ExpenseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; expenseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { businessId, expenseId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;
  if (!access.can("expenses.view")) {
    return (
      <EmptyState
        title="Expense unavailable"
        description="Your role does not include permission to view expenses in this workspace."
      />
    );
  }
  if (!UUID_REGEX.test(expenseId)) notFound();
  if (!(await hasActivePlanFeature(user.id, businessId, "expenses"))) {
    return (
      <PlanFeatureUpsell
        businessId={businessId}
        title="Expenses are not included in your current plan"
        description="This expense is safely preserved. Upgrade to an active Business or Premium plan to view and manage expense records again."
        planHint="Included with Business and Premium plans."
        canViewBilling={access.can("billing.view")}
      />
    );
  }
  const expense = await getExpenseDetail(user.id, businessId, expenseId);
  if (!expense) notFound();
  const currency = access.business.currency.trim();
  const canManage = access.can("expenses.manage");
  const categories = canManage ? await listExpenseCategories(user.id, businessId) : [];
  const isPdf = Boolean(expense.receiptUrl && /\.pdf($|\?)/i.test(expense.receiptUrl));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Expense</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
              {expense.description}
            </h1>
            {expense.archivedAt ? (
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                Archived
              </span>
            ) : (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                Active
              </span>
            )}
          </div>
          <p className="mt-2 text-sm text-slate-600">
            {expense.category} · {formatDate(expense.paidAt)} · {formatAmount(expense.amount, currency)} ·{" "}
            {paymentMethodLabel(expense.paymentMethod)}
          </p>
        </div>
        <Link href={`${basePath}/expenses`} className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          All expenses
        </Link>
      </div>

      {query.created === "1" ? <Alert variant="success">Expense recorded.</Alert> : null}
      {expense.archivedAt ? (
        <Alert variant="warning" title="This expense is archived">
          Archived expenses are excluded from default lists, totals, and reports. Restore it below to make it active again.
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Receipt aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Expense info
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Category</span>
                <span className="font-medium text-navy-900">{expense.category}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Amount</span>
                <span className="font-semibold text-navy-900">{formatAmount(expense.amount, currency)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Expense date</span>
                <span className="text-slate-700">{formatDate(expense.paidAt)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Payment method</span>
                <span className="text-slate-700">{paymentMethodLabel(expense.paymentMethod)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Reference</span>
                <span className="text-right text-slate-700">{expense.reference ?? "—"}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Recorded by</span>
                <span className="text-right text-slate-700">{expense.createdByName ?? "—"}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Created</span>
                <span className="text-right text-xs text-slate-600">{formatDateTime(expense.createdAt)}</span>
              </div>
              {expense.archivedAt ? (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Archived</span>
                  <span className="text-right text-xs text-slate-600">{formatDateTime(expense.archivedAt)}</span>
                </div>
              ) : null}
              {expense.notes ? (
                <div className="border-t border-slate-100 pt-2.5">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Notes</p>
                  <p className="mt-1 whitespace-pre-line leading-relaxed text-slate-700">{expense.notes}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Receipt</CardTitle>
              <CardDescription>
                {expense.receiptUrl
                  ? "Receipt file attached to this expense."
                  : "No receipt was uploaded for this expense."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {expense.receiptUrl ? (
                <div className="space-y-3">
                  <a
                    href={expense.receiptUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    <ExternalLink aria-hidden="true" className="h-4 w-4" />
                    Open receipt in new tab
                  </a>
                  {isPdf ? (
                    <iframe
                      src={expense.receiptUrl}
                      title="Expense receipt PDF"
                      className="h-80 w-full rounded-xl border border-slate-200"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={expense.receiptUrl}
                      alt={`Receipt for ${expense.description}`}
                      className="max-h-80 w-full rounded-xl border border-slate-200 object-contain"
                    />
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-500">Edit this expense to attach a receipt file.</p>
              )}
            </CardContent>
          </Card>

          {canManage ? (
            <Card>
              <CardHeader>
                <CardTitle>Archive or delete</CardTitle>
                <CardDescription>Archiving keeps history; deleting removes the expense and its receipt permanently.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <ArchiveExpenseForm
                  businessId={businessId}
                  expenseId={expense.id}
                  archived={Boolean(expense.archivedAt)}
                />
                <div className="border-t border-slate-100 pt-4">
                  <DeleteExpenseForm
                    businessId={businessId}
                    expenseId={expense.id}
                    description={expense.description}
                  />
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div>
          {canManage ? (
            <div className="space-y-3">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-navy-900">Edit expense</h2>
                <p className="text-sm text-slate-600">
                  Update details, swap the category, or add/replace/remove the receipt.
                </p>
              </div>
              <ExpenseForm
                businessId={businessId}
                currency={currency}
                categories={categories}
                action={updateExpenseAction}
                today={todayInTimeZone(access.business.timezone)}
                initial={{
                  id: expense.id,
                  category: expense.category,
                  description: expense.description,
                  amount: expense.amount,
                  currency: expense.currency,
                  paidAt: expense.paidAt,
                  paymentMethod: expense.paymentMethod,
                  reference: expense.reference,
                  notes: expense.notes,
                  receiptUrl: expense.receiptUrl,
                }}
                submitLabel="Save changes"
              />
            </div>
          ) : (
            <EmptyState
              title="Read-only access"
              description="Your role can view this expense but does not include permission to edit, archive, or delete it."
            />
          )}
        </div>
      </div>
    </div>
  );
}
