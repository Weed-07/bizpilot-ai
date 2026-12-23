import "server-only";
import { withUserContext } from "@/lib/db/tenant";

export type PlanOption = {
  id: string;
  code: string;
  name: string;
  description: string;
  priceMonthly: number;
  priceYearly: number;
  currency: string;
  trialDays: number;
  features: string[];
  limits: Record<string, number>;
};

type PlanRow = {
  id: string;
  code: string;
  name: string;
  description: string;
  price_monthly: string | number;
  price_yearly: string | number;
  currency: string;
  trial_days: number;
  features: unknown;
  limits: unknown;
};

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function toNumberRecord(value: unknown): Record<string, number> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const result: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const num = typeof raw === "number" ? raw : Number(raw);
    if (Number.isFinite(num)) result[key] = num;
  }
  return result;
}

export async function getActivePlans(userId: string): Promise<PlanOption[]> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<PlanRow[]>`
      select id, code, name, description, price_monthly, price_yearly, currency,
             trial_days, features, limits
      from public.subscription_plans
      where is_active = true
      order by sort_order asc, price_monthly asc
    `;
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      description: row.description,
      priceMonthly: Number(row.price_monthly),
      priceYearly: Number(row.price_yearly),
      currency: row.currency.trim(),
      trialDays: Number(row.trial_days),
      features: toStringArray(row.features),
      limits: toNumberRecord(row.limits),
    }));
  });
}
