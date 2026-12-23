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
import { formatAmount } from "@/lib/utils";

const COLORS = ["#2563eb", "#0ea5e9", "#14b8a6", "#f59e0b", "#8b5cf6", "#ef4444", "#64748b"];

function shortLabel(value: string) {
  if (value.includes(" ")) return value.slice(5);
  if (/^\d{4}-\d{2}$/.test(value)) return value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.slice(5);
  return value;
}

function ChartEmpty({ title, description }: { title: string; description: string }) {
  return (
    <EmptyState
      title={title}
      description={description}
      className="min-h-[240px] border-slate-200 bg-slate-50/50"
    />
  );
}

export function DashboardCharts({
  currency,
  rangeLabel,
  data,
}: {
  currency: string;
  rangeLabel: string;
  data: {
    salesPerformance: Array<{ label: string; revenue: number; orders: number }>;
    revenueTrends: Array<{ label: string; revenue: number }>;
    expensesVsRevenue: Array<{ label: string; revenue: number; expenses: number }>;
    bestSellers: Array<{ name: string; units: number; revenue: number }>;
    salesByCategory: Array<{ name: string; value: number }>;
    granularity: "hour" | "day" | "month";
  };
}) {
  const hasSales = data.salesPerformance.some((row) => row.revenue > 0 || row.orders > 0);
  const hasTrend = data.revenueTrends.some((row) => row.revenue > 0);
  const hasExpenses =
    data.expensesVsRevenue.some((row) => row.revenue > 0) ||
    data.expensesVsRevenue.some((row) => row.expenses > 0);
  const hasCategories = data.salesByCategory.some((row) => row.value > 0);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Sales performance</CardTitle>
          <CardDescription>
            Completed sales value and order count for {rangeLabel.toLowerCase()} (by {data.granularity}).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {hasSales ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={data.salesPerformance} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickFormatter={shortLabel}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    interval="preserveStartEnd"
                    minTickGap={24}
                  />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickFormatter={(value: number) => formatAmount(value, currency)}
                    width={78}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    width={36}
                  />
                  <Tooltip
                    formatter={(value, name) =>
                      name === "revenue"
                        ? [formatAmount(Number(value), currency), "Revenue"]
                        : [String(value), "Orders"]
                    }
                    labelFormatter={(label) => String(label)}
                  />
                  <Legend />
                  <Bar yAxisId="left" dataKey="revenue" name="revenue" fill="#bfdbfe" radius={[4, 4, 0, 0]} />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="orders"
                    name="orders"
                    stroke="#1d4ed8"
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <ChartEmpty
              title="No sales in this period"
              description="Record a sale from the Sales module and the performance chart will populate from real transactions."
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Revenue trends</CardTitle>
          <CardDescription>Completed sales revenue over the last six months.</CardDescription>
        </CardHeader>
        <CardContent>
          {hasTrend ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.revenueTrends} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickFormatter={(value: number) => formatAmount(value, currency)}
                    width={78}
                  />
                  <Tooltip formatter={(value) => [formatAmount(Number(value), currency), "Revenue"]} />
                  <Line
                    type="monotone"
                    dataKey="revenue"
                    stroke="#2563eb"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <ChartEmpty
              title="No revenue history yet"
              description="Monthly revenue trends appear once completed sales are recorded."
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Expenses vs revenue</CardTitle>
          <CardDescription>Completed sales compared with recorded expenses for {rangeLabel.toLowerCase()}.</CardDescription>
        </CardHeader>
        <CardContent>
          {hasExpenses ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.expensesVsRevenue} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickFormatter={shortLabel}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    interval="preserveStartEnd"
                    minTickGap={24}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickFormatter={(value: number) => formatAmount(value, currency)}
                    width={78}
                  />
                  <Tooltip
                    formatter={(value, name) => [
                      formatAmount(Number(value), currency),
                      name === "revenue" ? "Revenue" : "Expenses",
                    ]}
                  />
                  <Legend />
                  <Bar dataKey="revenue" name="revenue" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="expenses" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <ChartEmpty
              title="No revenue or expenses in this period"
              description="Add sales and expenses to compare them side by side."
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Best-selling products</CardTitle>
          <CardDescription>Top products by units sold for {rangeLabel.toLowerCase()}.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.bestSellers.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.bestSellers}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: "#64748b" }} allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={110}
                    tick={{ fontSize: 11, fill: "#334155" }}
                    tickFormatter={(value: string) => (value.length > 16 ? `${value.slice(0, 15)}…` : value)}
                  />
                  <Tooltip
                    formatter={(value, name) => [
                      name === "units" ? `${value} units` : formatAmount(Number(value), currency),
                      name === "units" ? "Units sold" : "Revenue",
                    ]}
                  />
                  <Bar dataKey="units" fill="#14b8a6" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <ChartEmpty
              title="No product sales yet"
              description="Best sellers are calculated from real sale line items in the selected period."
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sales by category</CardTitle>
          <CardDescription>Revenue share by product category for {rangeLabel.toLowerCase()}.</CardDescription>
        </CardHeader>
        <CardContent>
          {hasCategories ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.salesByCategory}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={82}
                    paddingAngle={2}
                  >
                    {data.salesByCategory.map((entry, index) => (
                      <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => formatAmount(Number(value), currency)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <ChartEmpty
              title="No category sales yet"
              description="Assign categories to products to see revenue split by category."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
