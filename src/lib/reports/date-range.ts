import "server-only";
import {
  addDaysToDateString,
  localDateStartToUtc,
  todayInTimeZone,
} from "@/lib/date-range";

export type ReportPeriod = "daily" | "weekly" | "monthly" | "annual" | "custom";

export const REPORT_PERIODS: Array<{ value: ReportPeriod; label: string }> = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "annual", label: "Annual" },
  { value: "custom", label: "Custom" },
];

export type ReportGranularity = "hour" | "day" | "month";

export type ReportBucket = { key: string; label: string };

export type ResolvedReportRange = {
  period: ReportPeriod;
  label: string;
  startDate: string;
  endDate: string;
  start: Date;
  end: Date;
  granularity: ReportGranularity;
  bucketPattern: string;
  buckets: ReportBucket[];
};

function isValidDate(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, 1));
  return new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

function dayLabel(key: string): string {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
}

function buildBuckets(
  startDate: string,
  endDate: string,
  granularity: ReportGranularity,
): ReportBucket[] {
  if (granularity === "hour") {
    const buckets: ReportBucket[] = [];
    for (let hour = 0; hour < 24; hour += 1) {
      const key = `${String(hour).padStart(2, "0")}:00`;
      buckets.push({ key, label: key });
    }
    return buckets;
  }
  if (granularity === "month") {
    const buckets: ReportBucket[] = [];
    const [startYear, startMonth] = startDate.split("-").map(Number);
    const [endYear, endMonth] = endDate.split("-").map(Number);
    let year = startYear;
    let month = startMonth;
    while (year < endYear || (year === endYear && month <= endMonth)) {
      const key = `${year}-${String(month).padStart(2, "0")}`;
      buckets.push({ key, label: monthLabel(key) });
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
    return buckets;
  }
  const buckets: ReportBucket[] = [];
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 400) {
    buckets.push({ key: cursor, label: dayLabel(cursor) });
    cursor = addDaysToDateString(cursor, 1);
    guard += 1;
  }
  return buckets;
}

function todayWeekday(today: string): number {
  const [year, month, day] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function resolveReportRange(
  input: { period?: string; from?: string; to?: string },
  timeZone: string,
  now = new Date(),
): ResolvedReportRange {
  const today = todayInTimeZone(timeZone, now);
  const requested: ReportPeriod =
    input.period === "daily" ||
    input.period === "weekly" ||
    input.period === "monthly" ||
    input.period === "annual" ||
    input.period === "custom"
      ? input.period
      : "monthly";

  let period = requested;
  let startDate = today;
  let endDate = today;

  if (period === "daily") {
    startDate = today;
    endDate = today;
  } else if (period === "weekly") {
    const weekday = todayWeekday(today);
    const mondayOffset = (weekday + 6) % 7;
    startDate = addDaysToDateString(today, -mondayOffset);
    endDate = today;
  } else if (period === "monthly") {
    startDate = `${today.slice(0, 7)}-01`;
    endDate = today;
  } else if (period === "annual") {
    startDate = `${today.slice(0, 4)}-01-01`;
    endDate = today;
  } else {
    if (isValidDate(input.from) && isValidDate(input.to) && input.from <= input.to) {
      const dayCount =
        (Date.parse(`${input.to}T00:00:00Z`) - Date.parse(`${input.from}T00:00:00Z`)) / 86_400_000 + 1;
      if (dayCount <= 366) {
        startDate = input.from;
        endDate = input.to;
      } else {
        period = "monthly";
        startDate = `${today.slice(0, 7)}-01`;
        endDate = today;
      }
    } else {
      period = "monthly";
      startDate = `${today.slice(0, 7)}-01`;
      endDate = today;
    }
  }

  let granularity: ReportGranularity = "day";
  if (period === "daily") granularity = "hour";
  else if (period === "annual") granularity = "month";
  else if (period === "custom") {
    const dayCount =
      (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000 + 1;
    granularity = dayCount > 62 ? "month" : "day";
  }

  const bucketPattern =
    granularity === "hour" ? "HH24:00" : granularity === "month" ? "YYYY-MM" : "YYYY-MM-DD";

  const start = localDateStartToUtc(startDate, timeZone);
  const end = localDateStartToUtc(addDaysToDateString(endDate, 1), timeZone);

  const labels: Record<ReportPeriod, string> = {
    daily: `Daily · ${startDate}`,
    weekly: `Weekly · ${startDate} to ${endDate}`,
    monthly: `Monthly · ${startDate} to ${endDate}`,
    annual: `Annual · ${startDate} to ${endDate}`,
    custom: `Custom · ${startDate} to ${endDate}`,
  };

  return {
    period,
    label: labels[period],
    startDate,
    endDate,
    start,
    end,
    granularity,
    bucketPattern,
    buckets: buildBuckets(startDate, endDate, granularity),
  };
}
