import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, Download, FileSpreadsheet, FileText } from "lucide-react";
import { ReportCharts } from "@/components/reports/report-charts";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/form-field";
import { Input, Select } from "@/components/ui/input";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { REPORT_PERIODS } from "@/lib/reports/date-range";
import {
  REPORT_TYPES,
  getReportData,
  normalizeReportType,
  reportHasAccess,
} from "@/lib/reports/queries";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reports" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstString(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: SearchParams;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;

  if (!reportHasAccess(access)) {
    return (
      <EmptyState
        title="Reports unavailable"
        description="Your role does not include permission to view sales, expenses, invoices, products, or customers."
      />
    );
  }

  const type = normalizeReportType(firstString(query.type));
  const period = firstString(query.period);
  const from = firstString(query.from);
  const to = firstString(query.to);
  const result = await getReportData(user.id, access, { type, period, from, to });

  const matchedPeriod = REPORT_PERIODS.find((item) => item.value === period);
  const periodValue = matchedPeriod ? matchedPeriod.value : result.range.period;
  const preserve = new URLSearchParams();
  preserve.set("period", periodValue);
  if (periodValue === "custom") {
    preserve.set("from", result.range.startDate);
    preserve.set("to", result.range.endDate);
  }
  const preserveQuery = preserve.toString();

  const exportBase = new URLSearchParams({
    type: result.type,
    period: result.range.period,
    from: result.range.startDate,
    to: result.range.endDate,
  });
  const csvHref = `/api/businesses/${businessId}/reports/export?${exportBase.toString()}&format=csv`;
  const pdfHref = `/api/businesses/${businessId}/reports/export?${exportBase.toString()}&format=pdf`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Reports</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Business intelligence
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Review sales, revenue, expenses, profit, inventory, customers, and outstanding invoices for daily, weekly,
            monthly, annual, or custom ranges.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={csvHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />
            Export CSV
          </a>
          <a href={pdfHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <FileText aria-hidden="true" className="h-4 w-4" />
            Export PDF
          </a>
        </div>
      </div>

      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Report</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {REPORT_TYPES.map((item) => (
                <Link
                  key={item.value}
                  href={`${basePath}/reports?type=${item.value}&${preserveQuery}`}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                    item.value === result.type
                      ? "border-brand-500 bg-brand-50 text-brand-700"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-navy-900",
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
          <form
            method="get"
            action={`${basePath}/reports`}
            className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
          >
            <input type="hidden" name="type" value={result.type} />
            <Field label="Period" htmlFor="report-period">
              <Select id="report-period" name="period" defaultValue={periodValue}>
                {REPORT_PERIODS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Custom from" htmlFor="report-from" optional>
              <Input id="report-from" name="from" type="date" defaultValue={result.range.startDate} />
            </Field>
            <Field label="Custom to" htmlFor="report-to" optional>
              <Input id="report-to" name="to" type="date" defaultValue={result.range.endDate} />
            </Field>
            <div className="flex gap-2 sm:col-span-2 lg:col-span-2">
              <button type="submit" className={buttonVariants({ size: "sm" })}>
                <BarChart3 aria-hidden="true" className="h-4 w-4" />
                Apply period
              </button>
              <Link
                href={`${basePath}/reports?type=${result.type}&period=monthly`}
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                Reset
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      <div>
        <h2 className="text-lg font-semibold tracking-tight text-navy-900">{result.title}</h2>
        <p className="mt-1 text-sm text-slate-600">{result.description}</p>
        <p className="mt-1 text-xs font-medium uppercase tracking-wide text-slate-500">{result.range.label}</p>
      </div>

      {!result.available ? (
        <EmptyState
          icon={<BarChart3 aria-hidden="true" className="h-5 w-5" />}
          title={`${result.title} is unavailable for your role`}
          description={result.message ?? "Your role does not include the permissions required for this report."}
        />
      ) : result.isEmpty ? (
        <EmptyState
          icon={<BarChart3 aria-hidden="true" className="h-5 w-5" />}
          title={result.emptyTitle ?? "No data in this range"}
          description={result.emptyDescription ?? "Try another period or record more business activity."}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {result.cards.map((card) => (
              <Card key={card.label}>
                <CardContent className="p-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{card.label}</p>
                  <p className="mt-1 text-xl font-semibold text-navy-900">{card.value}</p>
                  {card.hint ? <p className="mt-1 text-xs text-slate-500">{card.hint}</p> : null}
                </CardContent>
              </Card>
            ))}
          </div>

          <ReportCharts charts={result.charts} currency={result.currency} />

          <div className="space-y-5">
            {result.tables.map((table) => (
              <Card key={table.title}>
                <CardContent className="p-0">
                  <div className="border-b border-slate-100 px-4 py-3 sm:px-5">
                    <h3 className="text-sm font-semibold text-navy-900">{table.title}</h3>
                    {table.description ? (
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{table.description}</p>
                    ) : null}
                  </div>
                  {table.rows.length === 0 ? (
                    <p className="px-4 py-6 text-sm text-slate-500 sm:px-5">No rows to show for this table.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[640px] text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                            {table.columns.map((column, index) => (
                              <th
                                key={`${column}-${index}`}
                                className={cn(
                                  "px-4 py-2.5 font-semibold",
                                  table.align?.[index] === "right" && "text-right",
                                )}
                              >
                                {column}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {table.rows.map((row, rowIndex) => (
                            <tr key={rowIndex} className="border-b border-slate-100 last:border-0">
                              {row.map((cell, cellIndex) => (
                                <td
                                  key={cellIndex}
                                  className={cn(
                                    "px-4 py-2.5 text-slate-700",
                                    table.align?.[cellIndex] === "right" && "text-right",
                                    cellIndex === 0 && "font-medium text-navy-900",
                                  )}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}

      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        <Download aria-hidden="true" className="h-3.5 w-3.5" />
        Exports reflect the current report type and period for {access.business.name}.
      </p>
    </div>
  );
}
