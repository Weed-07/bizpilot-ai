import "server-only";
import { withUserContext } from "@/lib/db/tenant";

export type PlanRecord = {
  id: string;
  code: string;
  name: string;
  description: string;
  priceMonthly: number;
  priceYearly: number;
  currency: string;
  trialDays: number;
  limits: Record<string, number>;
  features: Record<string, boolean>;
  isActive: boolean;
  sortOrder: number;
};

export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "pending_payment"
  | "past_due"
  | "canceled"
  | "expired";

export type SubscriptionRecord = {
  id: string;
  businessId: string;
  planId: string;
  status: SubscriptionStatus;
  billingCycle: "monthly" | "yearly";
  trialEndsAt: string | Date | null;
  currentPeriodStart: string | Date;
  currentPeriodEnd: string | Date | null;
  cancelAt: string | Date | null;
  autoRenew: boolean;
  canceledAt: string | Date | null;
  cancellationReason: string | null;
  provider: string | null;
  providerRef: string | null;
  createdAt: string | Date;
};

export type EffectivePlan = {
  subscription: SubscriptionRecord;
  plan: PlanRecord;
  isEffective: boolean;
  limits: Record<string, number>;
  features: Record<string, boolean>;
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
  limits: unknown;
  features: unknown;
  is_active: boolean;
  sort_order: number;
};

type SubscriptionRow = {
  id: string;
  business_id: string;
  plan_id: string;
  status: SubscriptionStatus;
  billing_cycle: "monthly" | "yearly";
  trial_ends_at: string | Date | null;
  current_period_start: string | Date;
  current_period_end: string | Date | null;
  cancel_at: string | Date | null;
  auto_renew: boolean;
  canceled_at: string | Date | null;
  cancellation_reason: string | null;
  provider: string | null;
  provider_ref: string | null;
  created_at: string | Date;
};

export const EFFECTIVE_STATUSES: SubscriptionStatus[] = ["trialing", "active", "past_due"];

export function isEffectiveStatus(status: SubscriptionStatus): boolean {
  return EFFECTIVE_STATUSES.includes(status);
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

function toBooleanRecord(value: unknown): Record<string, boolean> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const result: Record<string, boolean> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw === "boolean") result[key] = raw;
  }
  return result;
}

export function mapPlanRow(row: PlanRow): PlanRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    priceMonthly: Number(row.price_monthly),
    priceYearly: Number(row.price_yearly),
    currency: row.currency.trim(),
    trialDays: Number(row.trial_days),
    limits: toNumberRecord(row.limits),
    features: toBooleanRecord(row.features),
    isActive: row.is_active,
    sortOrder: Number(row.sort_order),
  };
}

export function mapSubscriptionRow(row: SubscriptionRow): SubscriptionRecord {
  return {
    id: row.id,
    businessId: row.business_id,
    planId: row.plan_id,
    status: row.status,
    billingCycle: row.billing_cycle,
    trialEndsAt: row.trial_ends_at,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    cancelAt: row.cancel_at,
    autoRenew: row.auto_renew,
    canceledAt: row.canceled_at,
    cancellationReason: row.cancellation_reason,
    provider: row.provider,
    providerRef: row.provider_ref,
    createdAt: row.created_at,
  };
}

export function planHasFeature(plan: PlanRecord | null, key: string): boolean {
  return Boolean(plan?.features[key]);
}

export function planLimit(plan: PlanRecord | null, key: string): number {
  const value = plan?.limits[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Staff seats excluding the owner. Premium unlocks more than one staff seat. */
export function staffSeatLimit(plan: PlanRecord | null): number {
  if (!plan) return 0;
  const maxUsers = planLimit(plan, "max_users");
  if (maxUsers <= 1) return 0;
  if (planHasFeature(plan, "multiple_staff_accounts")) {
    return Math.max(0, maxUsers - 1);
  }
  return Math.min(1, maxUsers - 1);
}

export async function listActivePlans(userId: string): Promise<PlanRecord[]> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<PlanRow[]>`
      select id, code, name, description, price_monthly, price_yearly, currency,
             trial_days, limits, features, is_active, sort_order
      from public.subscription_plans
      where is_active = true
      order by sort_order asc, price_monthly asc
    `;
    return rows.map(mapPlanRow);
  });
}

export async function getEffectivePlan(
  userId: string,
  businessId: string,
): Promise<EffectivePlan | null> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<Array<SubscriptionRow & Omit<PlanRow, "id">>>`
      select s.id, s.business_id, s.plan_id, s.status, s.billing_cycle,
             s.trial_ends_at, s.current_period_start, s.current_period_end,
             s.cancel_at, s.auto_renew, s.canceled_at, s.cancellation_reason,
             s.provider, s.provider_ref, s.created_at,
             sp.code, sp.name, sp.description, sp.price_monthly, sp.price_yearly,
             sp.currency, sp.trial_days, sp.limits, sp.features, sp.is_active,
             sp.sort_order
      from public.subscriptions s
      join public.subscription_plans sp on sp.id = s.plan_id
      where s.business_id = ${businessId}::uuid
      order by (s.status in ('trialing', 'active')) desc, s.created_at desc
      limit 1
    `;
    const row = rows[0];
    if (!row) return null;
    const plan = mapPlanRow({ ...row, id: row.plan_id });
    const subscription = mapSubscriptionRow(row);
    const isEffective = isEffectiveStatus(subscription.status);
    return {
      subscription,
      plan,
      isEffective,
      limits: isEffective ? plan.limits : {},
      features: isEffective ? plan.features : {},
    };
  });
}

export async function hasActivePlanFeature(
  userId: string,
  businessId: string,
  featureKey: string,
): Promise<boolean> {
  const effective = await getEffectivePlan(userId, businessId);
  return Boolean(effective?.isEffective) && planHasFeature(effective?.plan ?? null, featureKey);
}

export async function getBusinessAiUsage(userId: string, businessId: string): Promise<number> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<Array<{ used: number }>>`
      select public.get_business_ai_usage(${businessId}::uuid) as used
    `;
    return Number(rows[0]?.used ?? 0);
  });
}

export type AiQuotaCheck = {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  message?: string;
};

export async function checkAiQuota(userId: string, businessId: string): Promise<AiQuotaCheck> {
  const effective = await getEffectivePlan(userId, businessId);
  if (!effective || !effective.isEffective) {
    return {
      allowed: false,
      used: 0,
      limit: 0,
      remaining: 0,
      message: "AI tools are unavailable because this workspace has no active plan. Choose a plan in Subscription settings.",
    };
  }
  const limit = planLimit(effective.plan, "max_ai_messages_per_month");
  const used = await getBusinessAiUsage(userId, businessId);
  if (limit <= 0) {
    return {
      allowed: false,
      used,
      limit,
      remaining: 0,
      message: "Your current plan does not include AI usage.",
    };
  }
  if (used >= limit) {
    return {
      allowed: false,
      used,
      limit,
      remaining: 0,
      message: `Monthly AI message limit reached (${used}/${limit}). Upgrade your plan or wait until next month.`,
    };
  }
  return { allowed: true, used, limit, remaining: Math.max(0, limit - used) };
}
