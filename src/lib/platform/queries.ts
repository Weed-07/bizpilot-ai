import "server-only";
import { withUserContext } from "@/lib/db/tenant";
import type { SubscriptionStatus } from "@/lib/billing/plans";

export type PlatformDashboardStats = {
  totalBusinesses: number;
  totalUsers: number;
  platformAdmins: number;
  activeSubscriptions: number;
  trialingSubscriptions: number;
  pendingPaymentSubscriptions: number;
  aiMessagesThisMonth: number;
  openSupportRequests: number;
  unresolvedErrors: number;
  mrrLocal: number;
};

type DashboardRow = {
  total_businesses: string | number;
  total_users: string | number;
  platform_admins: string | number;
  active_subscriptions: string | number;
  trialing_subscriptions: string | number;
  pending_payment_subscriptions: string | number;
  ai_messages_this_month: string | number;
  open_support_requests: string | number;
  unresolved_errors: string | number;
  mrr_local: string | number;
};

export type PlatformBusinessUsage = {
  businessId: string;
  businessName: string;
  planCode: string;
  planName: string;
  subscriptionStatus: SubscriptionStatus | null;
  memberCount: number;
  productCount: number;
  salesCount: number;
  aiMessagesThisMonth: number;
};

type UsageRow = {
  business_id: string;
  business_name: string;
  plan_code: string;
  plan_name: string;
  subscription_status: SubscriptionStatus | null;
  member_count: string | number;
  product_count: string | number;
  sales_count: string | number;
  ai_messages_this_month: string | number;
};

export type PlatformBusiness = {
  id: string;
  name: string;
  slug: string;
  category: string;
  currency: string;
  country: string;
  createdAt: string | Date;
  ownerEmail: string | null;
  subscriptionId: string | null;
  subscriptionStatus: SubscriptionStatus | null;
  billingCycle: "monthly" | "yearly" | null;
  autoRenew: boolean | null;
  currentPeriodEnd: string | Date | null;
  cancelAt: string | Date | null;
  planId: string | null;
  planCode: string | null;
  planName: string | null;
  priceMonthly: number | null;
  priceYearly: number | null;
  memberCount: number;
};

type BusinessRow = {
  id: string;
  name: string;
  slug: string;
  category: string;
  currency: string;
  country: string;
  created_at: string | Date;
  owner_email: string | null;
  subscription_id: string | null;
  subscription_status: SubscriptionStatus | null;
  billing_cycle: "monthly" | "yearly" | null;
  auto_renew: boolean | null;
  current_period_end: string | Date | null;
  cancel_at: string | Date | null;
  plan_id: string | null;
  plan_code: string | null;
  plan_name: string | null;
  price_monthly: string | number | null;
  price_yearly: string | number | null;
  member_count: string | number;
};

export type PlatformUser = {
  id: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
  isPlatformAdmin: boolean;
  createdAt: string | Date;
  businessCount: number;
};

export type PlatformPlan = {
  id: string;
  code: string;
  name: string;
  description: string;
  priceMonthly: number;
  priceYearly: number;
  currency: string;
  trialDays: number;
  limits: Record<string, unknown>;
  features: Record<string, unknown>;
  isActive: boolean;
  sortOrder: number;
  subscriptionCount: number;
};

export type PlatformPlanRow = {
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
  subscription_count: string | number;
};

export type SupportRequestItem = {
  id: string;
  businessId: string | null;
  businessName: string | null;
  userId: string;
  userEmail: string;
  userFullName: string;
  subject: string;
  body: string;
  priority: "low" | "normal" | "high" | "urgent";
  status: "open" | "in_progress" | "resolved" | "closed";
  resolutionNotes: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
};

export type PlatformErrorItem = {
  id: string;
  businessId: string | null;
  businessName: string | null;
  userId: string | null;
  userEmail: string | null;
  source: string;
  errorCode: string | null;
  message: string;
  details: Record<string, unknown>;
  severity: "warning" | "error" | "critical";
  resolvedAt: string | Date | null;
  createdAt: string | Date;
};

export type PlatformAuditItem = {
  id: string;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string | Date;
};

function toRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

export async function getPlatformDashboardStats(adminId: string): Promise<PlatformDashboardStats> {
  return withUserContext(adminId, async (tx) => {
    const rows = await tx<DashboardRow[]>`
      select total_businesses, total_users, platform_admins, active_subscriptions,
             trialing_subscriptions, pending_payment_subscriptions, ai_messages_this_month,
             open_support_requests, unresolved_errors, mrr_local
      from public.platform_dashboard_stats()
    `;
    const row = rows[0];
    return {
      totalBusinesses: Number(row?.total_businesses ?? 0),
      totalUsers: Number(row?.total_users ?? 0),
      platformAdmins: Number(row?.platform_admins ?? 0),
      activeSubscriptions: Number(row?.active_subscriptions ?? 0),
      trialingSubscriptions: Number(row?.trialing_subscriptions ?? 0),
      pendingPaymentSubscriptions: Number(row?.pending_payment_subscriptions ?? 0),
      aiMessagesThisMonth: Number(row?.ai_messages_this_month ?? 0),
      openSupportRequests: Number(row?.open_support_requests ?? 0),
      unresolvedErrors: Number(row?.unresolved_errors ?? 0),
      mrrLocal: Number(row?.mrr_local ?? 0),
    };
  });
}

export async function getPlatformBusinessUsage(adminId: string): Promise<PlatformBusinessUsage[]> {
  return withUserContext(adminId, async (tx) => {
    const rows = await tx<UsageRow[]>`
      select business_id, business_name, plan_code, plan_name, subscription_status,
             member_count, product_count, sales_count, ai_messages_this_month
      from public.platform_business_usage()
    `;
    return rows.map((row) => ({
      businessId: row.business_id,
      businessName: row.business_name,
      planCode: row.plan_code,
      planName: row.plan_name,
      subscriptionStatus: row.subscription_status,
      memberCount: Number(row.member_count),
      productCount: Number(row.product_count),
      salesCount: Number(row.sales_count),
      aiMessagesThisMonth: Number(row.ai_messages_this_month),
    }));
  });
}

export async function listPlatformBusinesses(adminId: string): Promise<PlatformBusiness[]> {
  return withUserContext(adminId, async (tx) => {
    const rows = await tx<BusinessRow[]>`
      select b.id, b.name, b.slug, b.category::text as category, b.currency,
             b.country::text as country, b.created_at,
             (select u.email from public.users u where u.id = b.created_by) as owner_email,
             s.id as subscription_id, s.status as subscription_status,
             s.billing_cycle, s.auto_renew, s.current_period_end, s.cancel_at,
             sp.id as plan_id, sp.code as plan_code, sp.name as plan_name,
             sp.price_monthly, sp.price_yearly,
             (select count(*)::int from public.business_members bm
               where bm.business_id = b.id and bm.status in ('active', 'invited')) as member_count
      from public.businesses b
      left join lateral (
        select s.* from public.subscriptions s
        where s.business_id = b.id
        order by (s.status in ('trialing', 'active', 'pending_payment', 'past_due')) desc,
                 s.created_at desc
        limit 1
      ) s on true
      left join public.subscription_plans sp on sp.id = s.plan_id
      order by b.created_at desc
    `;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      category: row.category,
      currency: row.currency.trim(),
      country: row.country.trim(),
      createdAt: row.created_at,
      ownerEmail: row.owner_email,
      subscriptionId: row.subscription_id,
      subscriptionStatus: row.subscription_status,
      billingCycle: row.billing_cycle,
      autoRenew: row.auto_renew,
      currentPeriodEnd: row.current_period_end,
      cancelAt: row.cancel_at,
      planId: row.plan_id,
      planCode: row.plan_code,
      planName: row.plan_name,
      priceMonthly: row.price_monthly === null ? null : Number(row.price_monthly),
      priceYearly: row.price_yearly === null ? null : Number(row.price_yearly),
      memberCount: Number(row.member_count),
    }));
  });
}

export async function listPlatformUsers(adminId: string): Promise<PlatformUser[]> {
  return withUserContext(adminId, async (tx) => {
    const rows = await tx<
      Array<{
        id: string;
        email: string;
        full_name: string;
        email_verified_at: string | Date | null;
        is_platform_admin: boolean;
        created_at: string | Date;
        business_count: string | number;
      }>
    >`
      select u.id, u.email, u.full_name, u.email_verified_at, u.is_platform_admin, u.created_at,
             (select count(*)::int from public.business_members bm
               where bm.user_id = u.id and bm.status = 'active') as business_count
      from public.users u
      order by u.created_at desc
      limit 200
    `;
    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      emailVerified: Boolean(row.email_verified_at),
      isPlatformAdmin: row.is_platform_admin,
      createdAt: row.created_at,
      businessCount: Number(row.business_count),
    }));
  });
}

export async function listPlatformPlans(adminId: string): Promise<PlatformPlan[]> {
  return withUserContext(adminId, async (tx) => {
    const rows = await tx<PlatformPlanRow[]>`
      select sp.id, sp.code, sp.name, sp.description, sp.price_monthly, sp.price_yearly,
             sp.currency, sp.trial_days, sp.limits, sp.features, sp.is_active, sp.sort_order,
             (select count(*)::int from public.subscriptions s where s.plan_id = sp.id) as subscription_count
      from public.subscription_plans sp
      order by sp.sort_order asc, sp.price_monthly asc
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
      limits: toRecord(row.limits),
      features: toRecord(row.features),
      isActive: row.is_active,
      sortOrder: Number(row.sort_order),
      subscriptionCount: Number(row.subscription_count),
    }));
  });
}

export async function listPlatformSupportRequests(adminId: string): Promise<SupportRequestItem[]> {
  return withUserContext(adminId, async (tx) => {
    const rows = await tx<
      Array<{
        id: string;
        business_id: string | null;
        business_name: string | null;
        user_id: string;
        user_email: string;
        user_full_name: string;
        subject: string;
        body: string;
        priority: SupportRequestItem["priority"];
        status: SupportRequestItem["status"];
        resolution_notes: string | null;
        created_at: string | Date;
        updated_at: string | Date;
      }>
    >`
      select sr.id, sr.business_id, b.name as business_name, sr.user_id,
             u.email as user_email, u.full_name as user_full_name,
             sr.subject, sr.body, sr.priority, sr.status, sr.resolution_notes,
             sr.created_at, sr.updated_at
      from public.support_requests sr
      join public.users u on u.id = sr.user_id
      left join public.businesses b on b.id = sr.business_id
      order by (sr.status in ('open', 'in_progress')) desc, sr.created_at desc
      limit 100
    `;
    return rows.map((row) => ({
      id: row.id,
      businessId: row.business_id,
      businessName: row.business_name,
      userId: row.user_id,
      userEmail: row.user_email,
      userFullName: row.user_full_name,
      subject: row.subject,
      body: row.body,
      priority: row.priority,
      status: row.status,
      resolutionNotes: row.resolution_notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  });
}

export async function listPlatformErrors(adminId: string): Promise<PlatformErrorItem[]> {
  return withUserContext(adminId, async (tx) => {
    const rows = await tx<
      Array<{
        id: string;
        business_id: string | null;
        business_name: string | null;
        user_id: string | null;
        user_email: string | null;
        source: string;
        error_code: string | null;
        message: string;
        details: unknown;
        severity: PlatformErrorItem["severity"];
        resolved_at: string | Date | null;
        created_at: string | Date;
      }>
    >`
      select pe.id, pe.business_id, b.name as business_name, pe.user_id,
             u.email as user_email, pe.source, pe.error_code, pe.message, pe.details,
             pe.severity, pe.resolved_at, pe.created_at
      from public.platform_errors pe
      left join public.businesses b on b.id = pe.business_id
      left join public.users u on u.id = pe.user_id
      order by (pe.resolved_at is null) desc, pe.created_at desc
      limit 100
    `;
    return rows.map((row) => ({
      id: row.id,
      businessId: row.business_id,
      businessName: row.business_name,
      userId: row.user_id,
      userEmail: row.user_email,
      source: row.source,
      errorCode: row.error_code,
      message: row.message,
      details: toRecord(row.details),
      severity: row.severity,
      resolvedAt: row.resolved_at,
      createdAt: row.created_at,
    }));
  });
}

export async function listPlatformAuditLogs(
  adminId: string,
  limit = 50,
): Promise<PlatformAuditItem[]> {
  return withUserContext(adminId, async (tx) => {
    const rows = await tx<
      Array<{
        id: string;
        actor_email: string | null;
        action: string;
        entity_type: string;
        entity_id: string | null;
        metadata: unknown;
        created_at: string | Date;
      }>
    >`
      select pal.id, u.email as actor_email, pal.action, pal.entity_type, pal.entity_id,
             pal.metadata, pal.created_at
      from public.platform_audit_logs pal
      left join public.users u on u.id = pal.actor_user_id
      order by pal.created_at desc
      limit ${Math.min(Math.max(limit, 1), 200)}
    `;
    return rows.map((row) => ({
      id: row.id,
      actorEmail: row.actor_email,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      metadata: toRecord(row.metadata),
      createdAt: row.created_at,
    }));
  });
}

export type PlatformBusinessDetail = {
  business: PlatformBusiness | null;
  usage: PlatformBusinessUsage | null;
  members: Array<{
    memberId: string;
    email: string;
    fullName: string;
    roleName: string;
    roleKey: string;
    status: string;
    isOwner: boolean;
  }>;
  billingRecords: Array<{
    id: string;
    planName: string;
    amount: number;
    currency: string;
    status: string;
    provider: string;
    description: string;
    createdAt: string | Date;
  }>;
  subscription: {
    id: string;
    planId: string;
    planCode: string;
    planName: string;
    status: SubscriptionStatus;
    billingCycle: "monthly" | "yearly";
    autoRenew: boolean;
    trialEndsAt: string | Date | null;
    currentPeriodEnd: string | Date | null;
    cancelAt: string | Date | null;
    canceledAt: string | Date | null;
    cancellationReason: string | null;
  } | null;
};

export async function getPlatformBusinessDetail(
  adminId: string,
  businessId: string,
): Promise<PlatformBusinessDetail> {
  const [businesses, usageRows] = await Promise.all([
    listPlatformBusinesses(adminId),
    getPlatformBusinessUsage(adminId),
  ]);
  const business = businesses.find((item) => item.id === businessId) ?? null;
  const usage = usageRows.find((item) => item.businessId === businessId) ?? null;

  const rest = await withUserContext(adminId, async (tx) => {
    const members = await tx<
      Array<{
        member_id: string;
        email: string;
        full_name: string;
        role_name: string;
        role_key: string;
        status: string;
        is_owner: boolean;
      }>
    >`
      select member_id, email, full_name, role_name, role_key, status, is_owner
      from public.list_business_members(${businessId}::uuid)
    `;

    const records = await tx<
      Array<{
        id: string;
        plan_name: string;
        amount: string | number;
        currency: string;
        status: string;
        provider: string;
        description: string;
        created_at: string | Date;
      }>
    >`
      select br.id, sp.name as plan_name, br.amount, br.currency, br.status,
             br.provider, br.description, br.created_at
      from public.billing_records br
      join public.subscription_plans sp on sp.id = br.plan_id
      where br.business_id = ${businessId}::uuid
      order by br.created_at desc
      limit 50
    `;

    const subscriptions = await tx<
      Array<{
        id: string;
        plan_id: string;
        plan_code: string;
        plan_name: string;
        status: SubscriptionStatus;
        billing_cycle: "monthly" | "yearly";
        auto_renew: boolean;
        trial_ends_at: string | Date | null;
        current_period_end: string | Date | null;
        cancel_at: string | Date | null;
        canceled_at: string | Date | null;
        cancellation_reason: string | null;
      }>
    >`
      select s.id, s.plan_id, sp.code as plan_code, sp.name as plan_name, s.status,
             s.billing_cycle, s.auto_renew, s.trial_ends_at, s.current_period_end,
             s.cancel_at, s.canceled_at, s.cancellation_reason
      from public.subscriptions s
      join public.subscription_plans sp on sp.id = s.plan_id
      where s.business_id = ${businessId}::uuid
      order by (s.status in ('trialing', 'active', 'pending_payment', 'past_due')) desc,
               s.created_at desc
      limit 1
    `;

    return { members, records, subscriptions };
  });

  const sub = rest.subscriptions[0];
  return {
    business,
    usage,
    members: rest.members.map((row) => ({
      memberId: row.member_id,
      email: row.email,
      fullName: row.full_name,
      roleName: row.role_name,
      roleKey: row.role_key,
      status: row.status,
      isOwner: row.is_owner,
    })),
    billingRecords: rest.records.map((row) => ({
      id: row.id,
      planName: row.plan_name,
      amount: Number(row.amount),
      currency: row.currency.trim(),
      status: row.status,
      provider: row.provider,
      description: row.description,
      createdAt: row.created_at,
    })),
    subscription: sub
      ? {
          id: sub.id,
          planId: sub.plan_id,
          planCode: sub.plan_code,
          planName: sub.plan_name,
          status: sub.status,
          billingCycle: sub.billing_cycle,
          autoRenew: sub.auto_renew,
          trialEndsAt: sub.trial_ends_at,
          currentPeriodEnd: sub.current_period_end,
          cancelAt: sub.cancel_at,
          canceledAt: sub.canceled_at,
          cancellationReason: sub.cancellation_reason,
        }
      : null,
  };
}
