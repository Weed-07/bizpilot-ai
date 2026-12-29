import "server-only";
import { withUserContext } from "@/lib/db/tenant";
import {
  getBusinessAiUsage,
  getEffectivePlan,
  listActivePlans,
  planLimit,
  staffSeatLimit,
  type EffectivePlan,
  type PlanRecord,
} from "./plans";

export type BillingRecord = {
  id: string;
  businessId: string;
  subscriptionId: string;
  planId: string;
  planName: string;
  planCode: string;
  amount: number;
  currency: string;
  billingCycle: "monthly" | "yearly";
  status: string;
  provider: string;
  providerRef: string | null;
  periodStart: string | Date;
  periodEnd: string | Date | null;
  description: string;
  createdAt: string | Date;
};

type BillingRecordRow = {
  id: string;
  business_id: string;
  subscription_id: string;
  plan_id: string;
  plan_name: string;
  plan_code: string;
  amount: string | number;
  currency: string;
  billing_cycle: "monthly" | "yearly";
  status: string;
  provider: string;
  provider_ref: string | null;
  period_start: string | Date;
  period_end: string | Date | null;
  description: string;
  created_at: string | Date;
};

export type SubscriptionUsage = {
  aiUsed: number;
  aiLimit: number;
  staffUsed: number;
  staffLimit: number;
  productLimit: number;
};

export type SubscriptionOverview = {
  effective: EffectivePlan | null;
  plans: PlanRecord[];
  billingRecords: BillingRecord[];
  usage: SubscriptionUsage;
};

export async function listBillingRecords(
  userId: string,
  businessId: string,
  limit = 50,
): Promise<BillingRecord[]> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<BillingRecordRow[]>`
      select br.id, br.business_id, br.subscription_id, br.plan_id,
             sp.name as plan_name, sp.code as plan_code,
             br.amount, br.currency, br.billing_cycle, br.status,
             br.provider, br.provider_ref, br.period_start, br.period_end,
             br.description, br.created_at
      from public.billing_records br
      join public.subscription_plans sp on sp.id = br.plan_id
      where br.business_id = ${businessId}::uuid
      order by br.created_at desc
      limit ${limit}
    `;
    return rows.map((row) => ({
      id: row.id,
      businessId: row.business_id,
      subscriptionId: row.subscription_id,
      planId: row.plan_id,
      planName: row.plan_name,
      planCode: row.plan_code,
      amount: Number(row.amount),
      currency: row.currency.trim(),
      billingCycle: row.billing_cycle,
      status: row.status,
      provider: row.provider,
      providerRef: row.provider_ref,
      periodStart: row.period_start,
      periodEnd: row.period_end,
      description: row.description,
      createdAt: row.created_at,
    }));
  });
}

export async function getSubscriptionOverview(
  userId: string,
  businessId: string,
): Promise<SubscriptionOverview> {
  const [effective, plans, billingRecords] = await Promise.all([
    getEffectivePlan(userId, businessId),
    listActivePlans(userId),
    listBillingRecords(userId, businessId, 50),
  ]);

  const counts = await withUserContext(userId, async (tx) => {
    const rows = await tx<Array<{ staff_used: number; invitations_used: number }>>`
      select
        (select count(*)::int from public.business_members bm
          where bm.business_id = ${businessId}::uuid
            and bm.is_owner = false
            and bm.status in ('active', 'invited')) as staff_used,
        (select count(*)::int from public.team_invitations ti
          where ti.business_id = ${businessId}::uuid
            and ti.status = 'pending'
            and ti.expires_at > now()) as invitations_used
    `;
    return rows[0] ?? { staff_used: 0, invitations_used: 0 };
  });

  const aiUsed = effective ? await getBusinessAiUsage(userId, businessId) : 0;
  const plan = effective?.plan ?? null;

  return {
    effective,
    plans,
    billingRecords,
    usage: {
      aiUsed,
      aiLimit: plan ? planLimit(plan, "max_ai_messages_per_month") : 0,
      staffUsed: Number(counts.staff_used ?? 0) + Number(counts.invitations_used ?? 0),
      staffLimit: staffSeatLimit(plan),
      productLimit: plan ? planLimit(plan, "max_products") : 0,
    },
  };
}
