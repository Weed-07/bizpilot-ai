import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  Coins,
  Package,
  PackageX,
  ReceiptText,
  ShoppingCart,
  TrendingUp,
  UserRound,
  Users,
  WalletCards,
} from "lucide-react";
import { DashboardCharts } from "@/components/dashboard/dashboard-charts";
import { DateRangeFilter } from "@/components/dashboard/date-filter";
import { TaskPanel } from "@/components/dashboard/task-panel";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { getDashboardData } from "@/lib/dashboard/queries";
import { SALE_STATUS_LABELS, paymentMethodLabel } from "@/lib/operations";
import { cn, formatAmount, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Dashboard" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstString(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function MetricCard({
  title,
  value,
  hint,
  icon: Icon,
  accent,
}: {
  title: string;
  value: string;
  hint?: string;
  icon: typeof ShoppingCart;
  accent?: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 p-5">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p>
          <p className="mt-2 truncate text-2xl font-semibold tracking-tight text-navy-900">{value}</p>
          {hint ? <p className="mt-1 text-xs leading-relaxed text-slate-500">{hint}</p> : null}
        </div>
        <span
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600",
            accent,
          )}
        >
          <Icon aria-hidden="true" className="h-5 w-5" />
        </span>
      </CardContent>
    </Card>
  );
}

const ALERT_STYLES = {
  critical: { box: "border-red-200 bg-red-50/70 text-red-900", icon: "text-red-600" },
  warning: { box: "border-amber-200 bg-amber-50/70 text-amber-900", icon: "text-amber-600" },
  info: { box: "border-slate-200 bg-slate-50/70 text-navy-900", icon: "text-brand-600" },
} as const;

export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: SearchParams;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("business.view")) {
    return (
      <EmptyState
        title="Dashboard unavailable"
        description="Your role does not include access to this business overview."
      />
    );
  }

  const rangeInput = {
    range: firstString(query.range),
    from: firstString(query.from),
    to: firstString(query.to),
  };
  const data = await getDashboardData(user.id, access, rangeInput);
  const currency = access.business.currency.trim();
  const basePath = `/app/${access.business.id}`;
  const justOnboarded = query.onboarded === "1";
  const unavailable = "Not available for your role";

  const cards = [
    {
      title: "Total sales today",
      value: data.cards.todaySales === null ? "—" : formatAmount(data.cards.todaySales, currency),
      hint:
        data.cards.todayOrders === null
          ? unavailable
          : `${data.cards.todayOrders} completed order${data.cards.todayOrders === 1 ? "" : "s"} today`,
      icon: ShoppingCart,
    },
    {
      title: "Monthly revenue",
      value: data.cards.monthlyRevenue === null ? "—" : formatAmount(data.cards.monthlyRevenue, currency),
      hint: "Completed sales this calendar month",
      icon: TrendingUp,
    },
    {
      title: "Total expenses",
      value: data.cards.totalExpenses === null ? "—" : formatAmount(data.cards.totalExpenses, currency),
      hint: `Recorded for ${data.range.label.toLowerCase()}`,
      icon: WalletCards,
    },
    {
      title: "Estimated gross profit",
      value: data.cards.grossProfit === null ? "—" : formatAmount(data.cards.grossProfit, currency),
      hint:
        data.cards.cogs === null
          ? unavailable
          : `Revenue minus COGS (${formatAmount(data.cards.cogs, currency)})`,
      icon: Coins,
    },
    {
      title: "Outstanding customer balances",
      value:
        data.cards.outstandingBalances === null
          ? "—"
          : formatAmount(data.cards.outstandingBalances, currency),
      hint:
        data.cards.outstandingCustomers === null
          ? unavailable
          : `${data.cards.outstandingCustomers} customer${data.cards.outstandingCustomers === 1 ? "" : "s"} with a balance`,
      icon: CircleDollarSign,
    },
    {
      title: "Total products",
      value: data.cards.totalProducts === null ? "—" : String(data.cards.totalProducts),
      hint: data.cards.totalProducts === null ? unavailable : "Active products in catalog",
      icon: Package,
    },
    {
      title: "Low-stock products",
      value: data.cards.lowStockProducts === null ? "—" : String(data.cards.lowStockProducts),
      hint: data.cards.lowStockProducts === null ? unavailable : "At or below minimum stock level",
      icon: PackageX,
      accent: data.cards.lowStockProducts && data.cards.lowStockProducts > 0 ? "bg-amber-50 text-amber-600" : undefined,
    },
    {
      title: "Total customers",
      value: data.cards.totalCustomers === null ? "—" : String(data.cards.totalCustomers),
      hint: data.cards.totalCustomers === null ? unavailable : "Active customer profiles",
      icon: Users,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Main dashboard</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            {access.business.name}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Live operational overview built from your recorded sales, expenses, inventory, and customer records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {access.can("sales.manage") ? (
            <Link href={`${basePath}/sales/new`} className={buttonVariants({ size: "sm" })}>
              <ShoppingCart aria-hidden="true" className="h-4 w-4" />
              Record sale
            </Link>
          ) : null}
          {access.can("products.manage") ? (
            <Link
              href={`${basePath}/inventory/new`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Package aria-hidden="true" className="h-4 w-4" />
              Add product
            </Link>
          ) : null}
        </div>
      </div>

      {justOnboarded ? (
        <Alert variant="success" title="Your workspace is ready">
          <p className="flex items-start gap-2">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {access.business.name} is set up with you as {access.membership.roleName}. Start by adding products,
              customers, or recording your first sale.
            </span>
          </p>
        </Alert>
      ) : null}

      <DateRangeFilter
        basePath={basePath}
        rangeKey={data.range.key}
        from={rangeInput.from}
        to={rangeInput.to}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <MetricCard key={card.title} {...card} />
        ))}
      </div>

      <DashboardCharts currency={currency} rangeLabel={data.range.label} data={data.charts} />

      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ReceiptText aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Recent transactions
            </CardTitle>
            <CardDescription>The latest sales recorded in this business.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.recentTransactions.length === 0 ? (
              <EmptyState
                title="No transactions yet"
                description="Recorded sales will appear here with their payment status and total."
                className="border-slate-200 bg-slate-50/50 py-8"
              />
            ) : (
              <div className="-mx-2 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-2 py-2 font-semibold">Sale</th>
                      <th className="px-2 py-2 font-semibold">Customer</th>
                      <th className="px-2 py-2 font-semibold">Date</th>
                      <th className="px-2 py-2 font-semibold">Payment</th>
                      <th className="px-2 py-2 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentTransactions.map((transaction) => (
                      <tr key={transaction.id} className="border-b border-slate-100 last:border-0">
                        <td className="px-2 py-2.5">
                          <Link
                            href={`${basePath}/sales/${transaction.id}`}
                            className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                          >
                            {transaction.saleNumber}
                          </Link>
                          <span
                            className={cn(
                              "ml-2 rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                              transaction.status === "completed"
                                ? "bg-emerald-50 text-emerald-700"
                                : transaction.status === "cancelled"
                                  ? "bg-red-50 text-red-700"
                                  : "bg-slate-100 text-slate-600",
                            )}
                          >
                            {SALE_STATUS_LABELS[transaction.status] ?? transaction.status}
                          </span>
                        </td>
                        <td className="px-2 py-2.5 text-slate-700">
                          {transaction.customerName ?? "Walk-in"}
                        </td>
                        <td className="px-2 py-2.5 text-xs text-slate-500">
                          {formatDateTime(transaction.soldAt)}
                        </td>
                        <td className="px-2 py-2.5 text-xs text-slate-600">
                          {transaction.paid > 0
                            ? `${formatAmount(transaction.paid, currency)} · ${paymentMethodLabel(transaction.paymentMethod)}`
                            : "Unpaid"}
                        </td>
                        <td className="px-2 py-2.5 text-right font-semibold text-navy-900">
                          {formatAmount(transaction.total, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {data.recentTransactions.length > 0 && access.can("sales.view") ? (
              <div className="mt-4">
                <Link
                  href={`${basePath}/sales`}
                  className="text-sm font-semibold text-brand-700 hover:text-brand-800 hover:underline"
                >
                  View all sales
                </Link>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle aria-hidden="true" className="h-5 w-5 text-amber-600" />
              Notifications &amp; alerts
            </CardTitle>
            <CardDescription>Generated from current stock, invoices, orders, sales trends, and tasks.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.alerts.length === 0 ? (
              <EmptyState
                title="Nothing needs attention"
                description="Low stock, unpaid invoices, sales changes, and pending tasks will appear here."
                className="border-slate-200 bg-slate-50/50 py-8"
              />
            ) : (
              <ul className="space-y-2.5">
                {data.alerts.slice(0, 10).map((alert) => {
                  const style = ALERT_STYLES[alert.severity];
                  const body = (
                    <div className={cn("rounded-xl border px-3.5 py-2.5", style.box)}>
                      <p className="text-sm font-semibold">{alert.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed opacity-80">{alert.detail}</p>
                    </div>
                  );
                  return (
                    <li key={alert.id}>
                      {alert.href ? (
                        <Link href={alert.href} className="block transition hover:opacity-90">
                          {body}
                        </Link>
                      ) : (
                        body
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {data.salesChange ? (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 text-xs text-slate-600">
                <p className="flex items-center gap-1.5 font-semibold text-navy-900">
                  {data.salesChange.changePct !== null && data.salesChange.changePct < 0 ? (
                    <ArrowDownRight aria-hidden="true" className="h-4 w-4 text-red-500" />
                  ) : (
                    <ArrowUpRight aria-hidden="true" className="h-4 w-4 text-emerald-600" />
                  )}
                  7-day sales movement
                </p>
                <p className="mt-1">
                  Last 7 days: {formatAmount(data.salesChange.current7d, currency)} · Previous 7 days:{" "}
                  {formatAmount(data.salesChange.previous7d, currency)}
                  {data.salesChange.changePct !== null
                    ? ` (${data.salesChange.changePct > 0 ? "+" : ""}${data.salesChange.changePct.toFixed(1)}%)`
                    : " · no previous-week baseline yet"}
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock3 aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Pending tasks
            </CardTitle>
            <CardDescription>Track follow-ups and operational reminders for this business.</CardDescription>
          </CardHeader>
          <CardContent>
            <TaskPanel businessId={access.business.id} tasks={data.tasks} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserRound aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Stock watchlist
            </CardTitle>
            <CardDescription>Products at or below their minimum stock level.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.lowStockList.length === 0 ? (
              <EmptyState
                title="Stock levels look healthy"
                description="No tracked products are at or below their minimum stock level right now."
                className="border-slate-200 bg-slate-50/50 py-8"
              />
            ) : (
              <ul className="space-y-2">
                {data.lowStockList.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`${basePath}/inventory/${item.id}`}
                        className="truncate text-sm font-semibold text-navy-900 hover:text-brand-700"
                      >
                        {item.name}
                      </Link>
                      <p className="text-xs text-slate-500">
                        On hand: {item.quantity} {item.unit} · minimum {item.reorderLevel} {item.unit}
                      </p>
                    </div>
                    <Link
                      href={`${basePath}/inventory/intelligence`}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      Restock view
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
