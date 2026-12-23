import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DATE_RANGE_OPTIONS } from "@/lib/date-range";
import { cn } from "@/lib/utils";

export function DateRangeFilter({
  basePath,
  rangeKey,
  from,
  to,
}: {
  basePath: string;
  rangeKey: string;
  from?: string;
  to?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <CalendarDays aria-hidden="true" className="h-3.5 w-3.5" />
          Period
        </span>
        {DATE_RANGE_OPTIONS.map((option) => (
          <Link
            key={option.value}
            href={`${basePath}?range=${option.value}`}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-semibold transition",
              rangeKey === option.value
                ? "border-brand-600 bg-brand-600 text-white"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-navy-900",
            )}
          >
            {option.label}
          </Link>
        ))}
      </div>
      {rangeKey === "custom" ? (
        <form method="get" action={basePath} className="mt-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="range" value="custom" />
          <label className="text-xs font-medium text-slate-600">
            From
            <Input type="date" name="from" defaultValue={from} required className="mt-1 h-9 w-40" />
          </label>
          <label className="text-xs font-medium text-slate-600">
            To
            <Input type="date" name="to" defaultValue={to} required className="mt-1 h-9 w-40" />
          </label>
          <Button type="submit" size="sm" className="h-9">
            Apply range
          </Button>
        </form>
      ) : null}
    </div>
  );
}
