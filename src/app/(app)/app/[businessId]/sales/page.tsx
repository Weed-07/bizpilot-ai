import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Search, ShoppingCart } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { localDateStartToUtc } from "@/lib/date-range";
import { SALE_STATUS_LABELS, paymentMethodLabel } from "@/lib/operations";
import { listSales } from "@/lib/sales/queries";
import { cn, formatAmount, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sales" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstString(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseDayStartUtc(value: string | undefined, timeZone: string): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = localDateStartToUtc(value, timeZone);
  return Number.isNaN(date.getTime()) ? null : date;
}

export default async function SalesPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: SearchParams;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("sales.view")) {
    return (
      <EmptyState
        title="Sales unavailable"
        description="Your role does not include permission to view sales in this workspace."
      />
    );
  }

  const timeZone = access.business.timezone;
  const currency = access.business.currency.trim();
  const q = firstString(query.q) ?? "";
  const status = firstString(query.status) ?? "all";
  const fromRaw = firstString(query.from) ?? "";
  const toRaw = firstString(query.to) ?? "";
  const fromDate = parseDayStartUtc(fromRaw, timeZone);
  const toStart = parseDayStartUtc(toRaw, timeZone);
  const toDate = toStart ? new Date(toStart.getTime() + 86_400_000) : null;

  const sales = await listSales(user.id, businessId, {
    q,
    from: fromDate,
    to: toDate,
    status,
  });
  const basePath = `/app/${businessId}`;
  const justCreated = query.created === "1";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Sales</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Sales &amp; transactions
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Record multi-item sales, track payments and outstanding balances, print receipts, and review history.
          </p>
        </div>
        {access.can("sales.manage") ? (
          <Link href={`${basePath}/sales/new`} className={buttonVariants({ size: "sm", className: "w-fit" })}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            New sale
          </Link>
        ) : null}
      </div>

      {justCreated ? <Alert variant="success">Sale recorded successfully.</Alert> : null}

      <Card>
        <CardContent className="p-4 sm:p-5">
          <form method="get" action={`${basePath}/sales`} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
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
                  placeholder="Sale number, customer, notes…"
                  className="pl-9"
                  maxLength={120}
                />
              </div>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Status
              <Select name="status" defaultValue={status} className="mt-1">
                <option value="all">All statuses</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Voided</option>
                <option value="refunded">Refunded</option>
                <option value="draft">Draft</option>
              </Select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              From date
              <Input name="from" type="date" defaultValue={fromRaw} className="mt-1" />
            </label>
            <label className="text-xs font-medium text-slate-600">
              To date
              <Input name="to" type="date" defaultValue={toRaw} className="mt-1" />
            </label>
            <div className="flex gap-2 sm:col-span-2 lg:col-span-5">
              <button type="submit" className={buttonVariants({ size: "sm" })}>
                Apply filters
              </button>
              <Link href={`${basePath}/sales`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                Clear
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      {sales.length === 0 ? (
        <EmptyState
          icon={<ShoppingCart aria-hidden="true" className="h-5 w-5" />}
          title={q || fromRaw || toRaw || status !== "all" ? "No sales match these filters" : "No sales recorded yet"}
          description={
            q || fromRaw || toRaw || status !== "all"
              ? "Try clearing the search or widening the date range."
              : "Record your first sale to start tracking revenue, stock movements, and customer balances."
          }
          action={
            access.can("sales.manage") ? (
              <Link href={`${basePath}/sales/new`} className={buttonVariants({ size: "sm" })}>
                <Plus aria-hidden="true" className="h-4 w-4" />
                Record sale
              </Link>
            ) : undefined
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 font-semibold">Sale</th>
                    <th className="px-4 py-3 font-semibold">Customer</th>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Items</th>
                    <th className="px-4 py-3 font-semibold">Payment</th>
                    <th className="px-4 py-3 text-right font-semibold">Total</th>
                    <th className="px-4 py-3 text-right font-semibold">Balance</th>
                    <th className="px-4 py-3 text-right font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((sale) => (
                    <tr key={sale.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <Link
                          href={`${basePath}/sales/${sale.id}`}
                          className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                        >
                          {sale.saleNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{sale.customerName ?? "Walk-in"}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(sale.soldAt ?? sale.createdAt)}</td>
                      <td className="px-4 py-3 text-slate-600">{sale.itemCount}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {sale.paid > 0
                          ? `${formatAmount(sale.paid, currency)} · ${paymentMethodLabel(sale.paymentMethod)}`
                          : "Unpaid"}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-navy-900">
                        {formatAmount(sale.total, currency)}
                      </td>
                      <td
                        className={cn(
                          "px-4 py-3 text-right font-medium",
                          sale.balance > 0 ? "text-amber-700" : "text-slate-500",
                        )}
                      >
                        {formatAmount(sale.balance, currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold",
                            sale.status === "completed"
                              ? "bg-emerald-50 text-emerald-700"
                              : sale.status === "cancelled"
                                ? "bg-red-50 text-red-700"
                                : "bg-slate-100 text-slate-600",
                          )}
                        >
                          {SALE_STATUS_LABELS[sale.status] ?? sale.status}
                        </span>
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
