export type DateRangeKey =
  | "today"
  | "yesterday"
  | "last7"
  | "last30"
  | "this_month"
  | "custom";

export type ResolvedDateRange = {
  key: DateRangeKey;
  label: string;
  start: Date;
  end: Date;
  startDate: string;
  endDate: string;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function datePartsInZone(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const formatParts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const parts: Record<string, number> = {};
  for (const part of formatParts) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  const iso = formatter.format(date);
  return {
    date: iso,
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour === 24 ? 0 : parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

export function todayInTimeZone(timeZone: string, now = new Date()): string {
  try {
    return datePartsInZone(now, timeZone).date;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

function timeZoneOffsetMs(date: Date, timeZone: string): number {
  const parts = datePartsInZone(date, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - date.getTime();
}

/** Converts a local calendar date (YYYY-MM-DD) in the given timezone to a UTC instant. */
export function localDateStartToUtc(dateStr: string, timeZone: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number);
  const guess = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  try {
    const offset = timeZoneOffsetMs(guess, timeZone);
    let result = new Date(guess.getTime() - offset);
    const refinedOffset = timeZoneOffsetMs(result, timeZone);
    if (refinedOffset !== offset) {
      result = new Date(guess.getTime() - refinedOffset);
    }
    return result;
  } catch {
    return guess;
  }
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const base = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

function isValidDateString(value: string | undefined): value is string {
  if (!value || !DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function buildRange(
  key: DateRangeKey,
  label: string,
  startDate: string,
  endDateExclusive: string,
  timeZone: string,
): ResolvedDateRange {
  const start = localDateStartToUtc(startDate, timeZone);
  const end = localDateStartToUtc(endDateExclusive, timeZone);
  return {
    key,
    label,
    start,
    end,
    startDate,
    endDate: addDaysToDateString(endDateExclusive, -1),
  };
}

export function resolveDateRange(
  input: {
    range?: string;
    from?: string;
    to?: string;
  },
  timeZone: string,
  now = new Date(),
): ResolvedDateRange {
  const today = todayInTimeZone(timeZone, now);
  const rawKey = input.range;
  const key: DateRangeKey =
    rawKey === "today" ||
    rawKey === "yesterday" ||
    rawKey === "last7" ||
    rawKey === "last30" ||
    rawKey === "this_month" ||
    rawKey === "custom"
      ? rawKey
      : "last7";

  if (key === "today") {
    return buildRange("today", "Today", today, addDaysToDateString(today, 1), timeZone);
  }
  if (key === "yesterday") {
    const yesterday = addDaysToDateString(today, -1);
    return buildRange("yesterday", "Yesterday", yesterday, today, timeZone);
  }
  if (key === "last30") {
    return buildRange("last30", "Last 30 days", addDaysToDateString(today, -29), addDaysToDateString(today, 1), timeZone);
  }
  if (key === "this_month") {
    const monthStart = `${today.slice(0, 7)}-01`;
    const [year, month] = today.split("-").map(Number);
    const nextMonth = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
    return buildRange("this_month", "This month", monthStart, nextMonth, timeZone);
  }
  if (key === "custom") {
    const from = input.from;
    const to = input.to;
    if (isValidDateString(from) && isValidDateString(to) && from <= to) {
      const dayCount =
        (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
      if (dayCount <= 366) {
        return buildRange(
          "custom",
          `${from} to ${to}`,
          from,
          addDaysToDateString(to, 1),
          timeZone,
        );
      }
    }
    // Invalid or oversized custom range falls back safely to the default.
    return buildRange("last7", "Last 7 days", addDaysToDateString(today, -6), addDaysToDateString(today, 1), timeZone);
  }
  return buildRange("last7", "Last 7 days", addDaysToDateString(today, -6), addDaysToDateString(today, 1), timeZone);
}

export function currentMonthRange(timeZone: string, now = new Date()): { start: Date; end: Date; startDate: string; endDate: string } {
  const today = todayInTimeZone(timeZone, now);
  const monthStart = `${today.slice(0, 7)}-01`;
  const [year, month] = today.split("-").map(Number);
  const nextMonth = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  return {
    start: localDateStartToUtc(monthStart, timeZone),
    end: localDateStartToUtc(nextMonth, timeZone),
    startDate: monthStart,
    endDate: addDaysToDateString(nextMonth, -1),
  };
}

export function todayRange(timeZone: string, now = new Date()): { start: Date; end: Date } {
  const today = todayInTimeZone(timeZone, now);
  return {
    start: localDateStartToUtc(today, timeZone),
    end: localDateStartToUtc(addDaysToDateString(today, 1), timeZone),
  };
}

export const DATE_RANGE_OPTIONS: Array<{ value: DateRangeKey; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last7", label: "Last 7 days" },
  { value: "last30", label: "Last 30 days" },
  { value: "this_month", label: "This month" },
  { value: "custom", label: "Custom range" },
];
