"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import type { ReportChart, ReportSeries } from "@/lib/reports/queries";
import { formatAmount } from "@/lib/utils";

const COLORS = ["#2563eb", "#0ea5e9", "#14b8a6", "#f59e0b", "#8b5cf6", "#ef4444", "#64748b", "#22c55e"];

function formatAxisValue(value: number, currency?: boolean, currencyCode?: string) {
  if (currency && currencyCode) {
    const formatted = formatAmount(value, currencyCode);
    return formatted.length > 12 ? formatted.slice(0, 12) : formatted;
  }
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}

function hasValues(data: Array<Record<string, string | number>>, keys: string[]) {
  return data.some((row) => keys.some((key) => Number(row[key] ?? 0) !== 0));
}

function ChartBody({ chart, currency }: { chart: ReportChart; currency: string }) {
  if (chart.data.length === 0) {
    return (
      <EmptyState
        title="No chart data"
        description="No records fall within the selected filters."
        className="min-h-[240px] border-slate-200 bg-slate-50/50"
      />
    );
  }

  if (chart.kind === "pie") {
    const nameKey = chart.nameKey ?? "name";
    const valueKey = chart.valueKey ?? "value";
    const positive = chart.data.some((row) => Number(row[valueKey] ?? 0) > 0);
    if (!positive) {
      return (
        <EmptyState
          title="No chart data"
          description="Values are zero for the selected range."
          className="min-h-[240px] border-slate-200 bg-slate-50/50"
        />
      );
    }
    return (
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chart.data}
              dataKey={valueKey}
              nameKey={nameKey}
              cx="50%"
              cy="50%"
              outerRadius={90}
              label
            >
              {chart.data.map((row, index) => (
                <Cell key={`${String(row[nameKey] ?? index)}-${index}`} fill={COLORS[index % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value, name) => [
                chart.currency ? formatAmount(Number(value), currency) : String(value),
                String(name),
              ]}
            />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>
    );
  }

  const xKey = chart.xKey ?? "label";
  const series: ReportSeries[] =
    chart.series && chart.series.length > 0
      ? chart.series
      : Object.keys(chart.data[0] ?? {})
          .filter((key) => key !== xKey)
          .map((key) => ({ key, label: key }));

  if (!hasValues(chart.data, series.map((item) => item.key))) {
    return (
      <EmptyState
        title="No chart data"
        description="Values are zero for the selected range."
        className="min-h-[240px] border-slate-200 bg-slate-50/50"
      />
    );
  }

  const tooltipFormatter = (value: unknown, name: unknown) => {
    const label = series.find((item) => item.key === name)?.label ?? String(name);
    if (chart.currency) return [formatAmount(Number(value), currency), label];
    return [String(value), label];
  };

  if (chart.kind === "line") {
    return (
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chart.data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: "#64748b" }} minTickGap={20} />
            <YAxis
              tick={{ fontSize: 11, fill: "#64748b" }}
              tickFormatter={(value: number) => formatAxisValue(value, chart.currency, currency)}
              width={78}
            />
            <Tooltip formatter={tooltipFormatter} />
            <Legend />
            {series.map((item, index) => (
              <Line
                key={item.key}
                type="monotone"
                dataKey={item.key}
                name={item.label}
                stroke={COLORS[index % COLORS.length]}
                strokeWidth={2.5}
                dot={{ r: 2.5 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (chart.kind === "composed") {
    return (
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chart.data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: "#64748b" }} minTickGap={20} />
            <YAxis
              tick={{ fontSize: 11, fill: "#64748b" }}
              tickFormatter={(value: number) => formatAxisValue(value, chart.currency, currency)}
              width={78}
            />
            <Tooltip formatter={tooltipFormatter} />
            <Legend />
            {series.map((item, index) =>
              item.kind === "line" ? (
                <Line
                  key={item.key}
                  type="monotone"
                  dataKey={item.key}
                  name={item.label}
                  stroke={COLORS[index % COLORS.length]}
                  strokeWidth={2.5}
                  dot={{ r: 2.5 }}
                />
              ) : (
                <Bar
                  key={item.key}
                  dataKey={item.key}
                  name={item.label}
                  fill={COLORS[index % COLORS.length]}
                  radius={[4, 4, 0, 0]}
                />
              ),
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chart.data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: "#64748b" }} minTickGap={20} />
          <YAxis
            tick={{ fontSize: 11, fill: "#64748b" }}
            tickFormatter={(value: number) => formatAxisValue(value, chart.currency, currency)}
            width={78}
          />
          <Tooltip formatter={tooltipFormatter} />
          <Legend />
          {series.map((item, index) => (
            <Bar
              key={item.key}
              dataKey={item.key}
              name={item.label}
              fill={COLORS[index % COLORS.length]}
              radius={[4, 4, 0, 0]}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ReportCharts({
  charts,
  currency,
}: {
  charts: ReportChart[];
  currency: string;
}) {
  if (charts.length === 0) return null;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {charts.map((chart) => (
        <Card key={chart.title} className={charts.length === 1 || chart.kind !== "pie" && charts.length === 2 ? "lg:col-span-2" : undefined}>
          <CardHeader>
            <CardTitle>{chart.title}</CardTitle>
            {chart.description ? <CardDescription>{chart.description}</CardDescription> : null}
          </CardHeader>
          <CardContent>
            <ChartBody chart={chart} currency={currency} />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
