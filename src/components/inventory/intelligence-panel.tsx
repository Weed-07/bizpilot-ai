"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  BrainCircuit,
  PackagePlus,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Warehouse,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import type { InventoryIntelligence } from "@/lib/inventory/intelligence";
import { formatAmount, formatDateTime, formatQuantity } from "@/lib/utils";

export function IntelligencePanel({
  businessId,
  currency,
  initialData,
}: {
  businessId: string;
  currency: string;
  initialData: InventoryIntelligence;
}) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/businesses/${businessId}/inventory/intelligence`, {
        cache: "no-store",
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "Could not refresh inventory intelligence.");
      }
      const next = (await response.json()) as InventoryIntelligence;
      setData(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not refresh inventory intelligence.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      {error ? (
        <Alert variant="error" title="Analysis failed">
          {error}
        </Alert>
      ) : null}

      <Alert variant="info" title="Decision support only">
        {data.basis.note} Analysis generated {formatDateTime(data.generatedAt)} using the last{" "}
        {data.basis.salesWindowDays} days of completed sales compared with the previous{" "}
        {data.basis.comparisonWindowDays} days.
      </Alert>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 font-medium">
            Lead time: {data.basis.leadTimeDays} days
          </span>
          <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 font-medium">
            Overstock threshold: {data.basis.overstockCoverDays} days cover
          </span>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={refresh} disabled={loading}>
          {loading ? <Spinner className="h-4 w-4" label="Refreshing" /> : <RefreshCw aria-hidden="true" className="h-4 w-4" />}
          {loading ? "Analyzing…" : "Run analysis again"}
        </Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PackagePlus aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Suggested restocks
            </CardTitle>
            <CardDescription>
              Products at or below minimum stock, or with under 14 days of cover at current sales velocity.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.restockSuggestions.length === 0 ? (
              <EmptyState
                title="No restock suggestions"
                description="No active product is below its minimum stock level or running low on days of cover."
                className="border-slate-200 bg-slate-50/50 py-8"
              />
            ) : (
              <ul className="space-y-2.5">
                {data.restockSuggestions.map((item) => (
                  <li key={item.productId} className="rounded-xl border border-slate-200 px-3.5 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-navy-900">{item.name}</p>
                        <p className="text-xs text-slate-500">
                          {item.sku ? `${item.sku} · ` : ""}
                          {item.category ?? "Uncategorized"} · on hand {formatQuantity(item.quantity)} {item.unit}
                          {item.daysOfCover !== null ? ` · ${item.daysOfCover} days cover` : ""}
                        </p>
                      </div>
                      <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">
                        Restock ~{formatQuantity(item.suggestedRestock)} {item.unit}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600">
                      {item.reason} · avg {item.avgDailySales.toFixed(2)} {item.unit}/day · 30-day projected need{" "}
                      {formatQuantity(item.projected30DayNeed)} {item.unit}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp aria-hidden="true" className="h-5 w-5 text-emerald-600" />
              Fast movers
            </CardTitle>
            <CardDescription>Highest unit sales over the last 30 days.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.fastMovers.length === 0 ? (
              <EmptyState
                title="No sales in the last 30 days"
                description="Fast movers appear once products have completed sales history."
                className="border-slate-200 bg-slate-50/50 py-8"
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <th className="py-2 pr-3 font-semibold">Product</th>
                      <th className="py-2 pr-3 text-right font-semibold">Units 30d</th>
                      <th className="py-2 pr-3 text-right font-semibold">Revenue</th>
                      <th className="py-2 text-right font-semibold">Cover</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.fastMovers.map((item) => (
                      <tr key={item.productId} className="border-b border-slate-100 last:border-0">
                        <td className="py-2 pr-3 font-medium text-navy-900">{item.name}</td>
                        <td className="py-2 pr-3 text-right text-slate-700">{formatQuantity(item.unitsSold30d)}</td>
                        <td className="py-2 pr-3 text-right text-slate-700">{formatAmount(item.revenue30d, currency)}</td>
                        <td className="py-2 text-right text-slate-600">
                          {item.daysOfCover !== null ? `${item.daysOfCover}d` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingDown aria-hidden="true" className="h-5 w-5 text-amber-600" />
              Declining demand
            </CardTitle>
            <CardDescription>
              Products whose last 30 days of unit sales fell 25% or more compared with the previous 30 days.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.decliningDemand.length === 0 ? (
              <EmptyState
                title="No declining demand detected"
                description="No product with prior sales dropped by 25% or more in the last 30 days."
                className="border-slate-200 bg-slate-50/50 py-8"
              />
            ) : (
              <ul className="space-y-2.5">
                {data.decliningDemand.map((item) => (
                  <li key={item.productId} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5">
                    <div>
                      <p className="text-sm font-semibold text-navy-900">{item.name}</p>
                      <p className="text-xs text-slate-500">
                        {formatQuantity(item.previous30dUnits)} → {formatQuantity(item.current30dUnits)} units · on hand{" "}
                        {formatQuantity(item.quantity)}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700">
                      <ArrowDownRight aria-hidden="true" className="h-3.5 w-3.5" />
                      {item.declinePct.toFixed(1)}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Warehouse aria-hidden="true" className="h-5 w-5 text-slate-600" />
              Overstock
            </CardTitle>
            <CardDescription>
              Stock covering more than 60 days of sales, or with no sales in the last 30 days.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.overstock.length === 0 ? (
              <EmptyState
                title="No overstock detected"
                description="No product holds excess stock relative to its recorded sales velocity."
                className="border-slate-200 bg-slate-50/50 py-8"
              />
            ) : (
              <ul className="space-y-2.5">
                {data.overstock.map((item) => (
                  <li key={item.productId} className="rounded-xl border border-slate-200 px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-navy-900">{item.name}</p>
                      <span className="text-xs font-semibold text-slate-700">
                        {formatAmount(item.tiedUpValue, currency)} tied up
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {item.reason} · {formatQuantity(item.quantity)} on hand
                      {item.daysOfCover !== null ? ` · ${item.daysOfCover} days cover` : ""} ·{" "}
                      {formatQuantity(item.excessUnits)} excess units
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BrainCircuit aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Estimated future needs
            </CardTitle>
            <CardDescription>
              Projected 30-day requirement from each product&apos;s 30-day average daily sales.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.estimatedFutureNeeds.length === 0 ? (
              <EmptyState
                title="Not enough history for projections"
                description="Future-need estimates appear once products have recent sales or restock suggestions."
                className="border-slate-200 bg-slate-50/50 py-8"
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <th className="py-2 pr-3 font-semibold">Product</th>
                      <th className="py-2 pr-3 text-right font-semibold">On hand</th>
                      <th className="py-2 pr-3 text-right font-semibold">Avg daily sales</th>
                      <th className="py-2 pr-3 text-right font-semibold">30-day need</th>
                      <th className="py-2 pr-3 text-right font-semibold">Days cover</th>
                      <th className="py-2 text-right font-semibold">Suggested restock</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.estimatedFutureNeeds.map((item) => (
                      <tr key={item.productId} className="border-b border-slate-100 last:border-0">
                        <td className="py-2 pr-3 font-medium text-navy-900">{item.name}</td>
                        <td className="py-2 pr-3 text-right text-slate-700">
                          {formatQuantity(item.quantity)} {item.unit}
                        </td>
                        <td className="py-2 pr-3 text-right text-slate-700">{item.avgDailySales.toFixed(2)}</td>
                        <td className="py-2 pr-3 text-right text-slate-700">
                          {formatQuantity(item.projected30DayNeed)} {item.unit}
                        </td>
                        <td className="py-2 pr-3 text-right text-slate-600">
                          {item.daysOfCover !== null ? `${item.daysOfCover}d` : "—"}
                        </td>
                        <td className="py-2 text-right font-semibold text-brand-700">
                          {item.suggestedRestock > 0 ? `${formatQuantity(item.suggestedRestock)} ${item.unit}` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle aria-hidden="true" className="h-5 w-5 text-amber-600" />
              Stock alerts
            </CardTitle>
            <CardDescription>Out-of-stock products, minimum-level warnings, and large recent adjustments.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.stockAlerts.length === 0 ? (
              <EmptyState
                title="No stock alerts"
                description="Stock levels and recent adjustments look normal."
                className="border-slate-200 bg-slate-50/50 py-8"
              />
            ) : (
              <ul className="grid gap-2.5 sm:grid-cols-2">
                {data.stockAlerts.map((alert) => (
                  <li
                    key={alert.id}
                    className={
                      alert.severity === "critical"
                        ? "rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5"
                        : alert.severity === "warning"
                          ? "rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5"
                          : "rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
                    }
                  >
                    <p className="text-sm font-semibold text-navy-900">{alert.title}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{alert.detail}</p>
                    {alert.occurredAt ? (
                      <p className="mt-0.5 text-[11px] text-slate-500">{formatDateTime(alert.occurredAt)}</p>
                    ) : null}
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
