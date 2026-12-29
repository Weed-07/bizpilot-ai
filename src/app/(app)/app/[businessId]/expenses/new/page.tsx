import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createExpenseAction } from "@/actions/expenses";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { PlanFeatureUpsell } from "@/components/billing/plan-feature-upsell";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { hasActivePlanFeature } from "@/lib/billing/plans";
import { todayInTimeZone } from "@/lib/date-range";
import { listExpenseCategories } from "@/lib/expenses/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "New expense" };

export default async function NewExpensePage({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;
  if (!access.can("expenses.manage")) {
    return (
      <EmptyState
        title="Permission required"
        description="Your role does not include permission to record expenses in this workspace."
        action={
          <Link href={`${basePath}/expenses`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Back to expenses
          </Link>
        }
      />
    );
  }
  if (!(await hasActivePlanFeature(user.id, businessId, "expenses"))) {
    return (
      <PlanFeatureUpsell
        businessId={businessId}
        title="Expenses are not included in your current plan"
        description="Upgrade to the Business plan or higher to record and track expenses for this workspace."
        planHint="Included with Business and Premium plans."
        canViewBilling={access.can("billing.view")}
      />
    );
  }
  const categories = await listExpenseCategories(user.id, businessId);
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">New expense</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">Record an expense</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Choose a default category or create a custom one, then attach an optional receipt file.
          </p>
        </div>
        <Link
          href={`${basePath}/expenses`}
          className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to expenses
        </Link>
      </div>
      <ExpenseForm
        businessId={businessId}
        currency={access.business.currency.trim()}
        categories={categories}
        action={createExpenseAction}
        today={todayInTimeZone(access.business.timezone)}
        submitLabel="Record expense"
      />
    </div>
  );
}
