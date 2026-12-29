"use server";

import { revalidatePath } from "next/cache";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { writeAuditLog } from "@/lib/audit";
import { LOCAL_DEV_BILLING_LABEL } from "@/lib/billing/providers";
import { withUserContext } from "@/lib/db/tenant";
import { notifyMembersWithPermission } from "@/lib/notifications/create";
import { recordPlatformError } from "@/lib/platform/errors";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import {
  cancelSubscriptionSchema,
  planChangeSchema,
  renewalPreferenceSchema,
  supportRequestSchema,
} from "@/lib/validation/stage5";
import { ActionError, toErrorFormState } from "./errors";
import { readString } from "./helpers";
import type { FormState } from "./state";

type PlanRow = {
  id: string;
  code: string;
  name: string;
  price_monthly: string | number;
  price_yearly: string | number;
  currency: string;
  trial_days: number;
};

type SubscriptionRow = {
  id: string;
  plan_id: string;
  status: string;
  billing_cycle: "monthly" | "yearly";
  trial_ends_at: string | Date | null;
  current_period_start: string | Date;
  current_period_end: string | Date | null;
  cancel_at: string | Date | null;
  auto_renew: boolean;
};

function revalidateBilling(businessId: string) {
  revalidatePath(`/app/${businessId}`, "layout");
  revalidatePath(`/app/${businessId}/settings/subscription`);
  revalidatePath(`/app/${businessId}/settings/team`);
  revalidatePath("/admin", "layout");
}

async function reportIfUnexpected(source: string, error: unknown, businessId: string) {
  if (!(error instanceof ActionError)) {
    await recordPlatformError({ source, error, businessId });
  }
}

export async function changePlanAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = planChangeSchema.safeParse({
    businessId: readString(formData, "businessId"),
    planId: readString(formData, "planId"),
    billingCycle: readString(formData, "billingCycle"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Choose a plan and billing cycle.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  const { businessId, planId, billingCycle } = parsed.data;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("billing.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "Only the business owner can change the subscription plan.",
    };
  }

  try {
    const outcome = await withUserContext(user.id, async (tx) => {
      const plans = await tx<PlanRow[]>`
        select id, code, name, price_monthly, price_yearly, currency, trial_days
        from public.subscription_plans
        where id = ${planId}::uuid and is_active = true
        limit 1
      `;
      const plan = plans[0];
      if (!plan) {
        throw new ActionError("The selected plan is not available.", {
          fieldErrors: { planId: "Choose an active plan." },
        });
      }

      const subscriptions = await tx<SubscriptionRow[]>`
        select id, plan_id, status, billing_cycle, trial_ends_at,
               current_period_start, current_period_end, cancel_at, auto_renew
        from public.subscriptions
        where business_id = ${businessId}::uuid
        order by (status in ('trialing', 'active', 'pending_payment', 'past_due')) desc,
                 created_at desc
        limit 1
        for update
      `;
      const current = subscriptions[0];
      if (!current) {
        throw new ActionError("No subscription record exists for this workspace.");
      }

      if (
        current.plan_id === plan.id &&
        current.billing_cycle === billingCycle &&
        (current.status === "active" || current.status === "trialing") &&
        !current.cancel_at
      ) {
        throw new ActionError("This workspace is already on that plan and billing cycle.");
      }

      const price =
        billingCycle === "yearly" ? Number(plan.price_yearly) : Number(plan.price_monthly);
      const currency = plan.currency.trim();
      const trialDays = Number(plan.trial_days);

      const priorRows = await tx<Array<{ count: number }>>`
        select count(*)::int as count
        from public.billing_records
        where business_id = ${businessId}::uuid
          and plan_id = ${plan.id}::uuid
      `;
      const priorRecords = Number(priorRows[0]?.count ?? 0);
      const trialEligible = price > 0 && trialDays > 0 && priorRecords === 0;

      let nextStatus: "active" | "trialing" | "pending_payment";
      if (price === 0) nextStatus = "active";
      else if (trialEligible) nextStatus = "trialing";
      else nextStatus = "pending_payment";

      const nowDate = new Date();
      const periodEndDate =
        nextStatus === "active"
          ? billingCycle === "yearly"
            ? new Date(nowDate.getTime() + 365 * 86_400_000)
            : new Date(nowDate.getTime() + 30 * 86_400_000)
          : nextStatus === "trialing"
            ? new Date(nowDate.getTime() + trialDays * 86_400_000)
            : null;
      const trialEndsAt = nextStatus === "trialing" ? periodEndDate : null;

      await tx`
        update public.subscriptions
        set plan_id = ${plan.id}::uuid,
            status = ${nextStatus}::public.subscription_status,
            billing_cycle = ${billingCycle}::public.billing_cycle,
            trial_ends_at = ${trialEndsAt}::timestamptz,
            current_period_start = now(),
            current_period_end = ${periodEndDate}::timestamptz,
            cancel_at = null,
            canceled_at = null,
            cancellation_reason = null,
            auto_renew = true,
            provider = 'local_dev',
            provider_ref = null,
            updated_at = now()
        where id = ${current.id}::uuid
      `;

      const recordStatus = nextStatus === "pending_payment" ? "pending_payment" : "local_dev_recorded";
      const description =
        price === 0
          ? `Local/dev plan change to ${plan.name} (${billingCycle}) — free plan, no charge collected.`
          : nextStatus === "trialing"
            ? `Local/dev trial started for ${plan.name} (${billingCycle}, ${trialDays} days) — no charge collected.`
            : `Local/dev pending payment for ${plan.name} (${billingCycle}) — no charge collected; live billing provider is not configured.`;

      await tx`
        insert into public.billing_records (
          business_id, subscription_id, plan_id, amount, currency, billing_cycle,
          status, provider, period_start, period_end, description, created_by
        )
        values (
          ${businessId}::uuid,
          ${current.id}::uuid,
          ${plan.id}::uuid,
          ${price},
          ${currency},
          ${billingCycle}::public.billing_cycle,
          ${recordStatus},
          'local_dev',
          now(),
          ${periodEndDate}::timestamptz,
          ${description},
          ${user.id}::uuid
        )
      `;

      const statusLabel =
        nextStatus === "trialing"
          ? "trialing"
          : nextStatus === "pending_payment"
            ? "pending payment (no charge collected)"
            : "active";

      await notifyMembersWithPermission(tx, {
        businessId,
        permission: "billing.view",
        type: "subscription_change",
        title: "Subscription plan updated",
        body: `${access.business.name} changed to ${plan.name} (${billingCycle}). Status: ${statusLabel}. Local/dev state change — no payment collected.`,
        data: {
          plan_id: plan.id,
          plan_code: plan.code,
          billing_cycle: billingCycle,
          status: nextStatus,
          local_dev: true,
        },
      });

      await writeAuditLog(tx, {
        businessId,
        actorUserId: user.id,
        action: "subscription.plan_changed",
        entityType: "subscription",
        entityId: current.id,
        metadata: {
          from_plan_id: current.plan_id,
          from_status: current.status,
          to_plan_id: plan.id,
          to_status: nextStatus,
          billing_cycle: billingCycle,
          price,
          currency,
          local_dev: true,
        },
      });

      return { planName: plan.name, nextStatus };
    });

    revalidateBilling(businessId);
    return {
      status: "success",
      message:
        outcome.nextStatus === "pending_payment"
          ? `Plan set to ${outcome.planName}. ${LOCAL_DEV_BILLING_LABEL}`
          : outcome.nextStatus === "trialing"
            ? `Trial started for ${outcome.planName}. ${LOCAL_DEV_BILLING_LABEL}`
            : `Plan changed to ${outcome.planName}. No charge collected.`,
    };
  } catch (error) {
    await reportIfUnexpected("action.billing.changePlan", error, businessId);
    return toErrorFormState(error, "Could not change the subscription plan right now.", "billing");
  }
}

export async function updateRenewalAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = renewalPreferenceSchema.safeParse({
    businessId: readString(formData, "businessId"),
    autoRenew: readString(formData, "autoRenew") === "true",
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Choose a valid renewal preference.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const { businessId, autoRenew } = parsed.data;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("billing.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "Only the business owner can manage renewal preferences.",
    };
  }

  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<Array<{ id: string; status: string }>>`
        select id, status
        from public.subscriptions
        where business_id = ${businessId}::uuid
        order by (status in ('trialing', 'active', 'pending_payment', 'past_due')) desc,
                 created_at desc
        limit 1
        for update
      `;
      const sub = rows[0];
      if (!sub || sub.status === "canceled" || sub.status === "expired") {
        throw new ActionError("Renewal preferences are only available for active, trialing, or pending subscriptions.");
      }
      await tx`
        update public.subscriptions
        set auto_renew = ${autoRenew},
            cancel_at = case when ${autoRenew} then null else cancel_at end,
            updated_at = now()
        where id = ${sub.id}::uuid
      `;
      await writeAuditLog(tx, {
        businessId,
        actorUserId: user.id,
        action: "subscription.renewal_updated",
        entityType: "subscription",
        entityId: sub.id,
        metadata: { auto_renew: autoRenew },
      });
      await notifyMembersWithPermission(tx, {
        businessId,
        permission: "billing.view",
        type: "subscription_change",
        title: "Renewal preference updated",
        body: `Auto-renew is now ${autoRenew ? "enabled" : "disabled"} for ${access.business.name}.`,
        data: { auto_renew: autoRenew },
      });
    });
    revalidateBilling(businessId);
    return {
      status: "success",
      message: autoRenew
        ? "Auto-renew enabled. No charge is collected in local/dev mode."
        : "Auto-renew disabled.",
    };
  } catch (error) {
    await reportIfUnexpected("action.billing.updateRenewal", error, businessId);
    return toErrorFormState(error, "Could not update renewal preferences right now.", "billing");
  }
}

export async function cancelSubscriptionAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = cancelSubscriptionSchema.safeParse({
    businessId: readString(formData, "businessId"),
    mode: readString(formData, "mode") || "period_end",
    reason: readString(formData, "reason") || undefined,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Review the cancellation details.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const { businessId, mode, reason } = parsed.data;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("billing.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "Only the business owner can cancel the subscription.",
    };
  }

  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<
        Array<{
          id: string;
          status: string;
          trial_ends_at: string | Date | null;
          current_period_end: string | Date | null;
        }>
      >`
        select id, status, trial_ends_at, current_period_end
        from public.subscriptions
        where business_id = ${businessId}::uuid
        order by (status in ('trialing', 'active', 'pending_payment', 'past_due')) desc,
                 created_at desc
        limit 1
        for update
      `;
      const sub = rows[0];
      if (!sub || sub.status === "canceled" || sub.status === "expired") {
        throw new ActionError("This subscription is already canceled.");
      }

      const nowDate = new Date();
      const cancelAtDate =
        mode === "immediate"
          ? nowDate
          : sub.current_period_end
            ? new Date(sub.current_period_end)
            : sub.trial_ends_at
              ? new Date(sub.trial_ends_at)
              : new Date(nowDate.getTime() + 30 * 86_400_000);

      if (mode === "immediate") {
        await tx`
          update public.subscriptions
          set status = 'canceled'::public.subscription_status,
              auto_renew = false,
              cancel_at = now(),
              canceled_at = now(),
              cancellation_reason = ${reason ?? null},
              current_period_end = greatest(current_period_start, now()),
              updated_at = now()
          where id = ${sub.id}::uuid
        `;
      } else {
        await tx`
          update public.subscriptions
          set auto_renew = false,
              cancel_at = ${cancelAtDate}::timestamptz,
              cancellation_reason = ${reason ?? null},
              updated_at = now()
          where id = ${sub.id}::uuid
        `;
      }

      await tx`
        insert into public.billing_records (
          business_id, subscription_id, plan_id, amount, currency, billing_cycle,
          status, provider, period_start, period_end, description, created_by
        )
        select
          ${businessId}::uuid,
          s.id,
          s.plan_id,
          0,
          sp.currency,
          s.billing_cycle,
          'canceled',
          'local_dev',
          now(),
          ${cancelAtDate}::timestamptz,
          ${mode === "immediate"
            ? "Subscription canceled immediately — local/dev state change, no charge collected."
            : "Subscription set to cancel at period end — local/dev state change, no charge collected."},
          ${user.id}::uuid
        from public.subscriptions s
        join public.subscription_plans sp on sp.id = s.plan_id
        where s.id = ${sub.id}::uuid
      `;

      await writeAuditLog(tx, {
        businessId,
        actorUserId: user.id,
        action: "subscription.canceled",
        entityType: "subscription",
        entityId: sub.id,
        metadata: { mode, reason: reason ?? null },
      });

      await notifyMembersWithPermission(tx, {
        businessId,
        permission: "billing.view",
        type: "subscription_change",
        title: "Subscription canceled",
        body:
          mode === "immediate"
            ? `${access.business.name} subscription was canceled immediately.`
            : `${access.business.name} subscription will cancel at the end of the current period.`,
        data: { mode, reason: reason ?? null },
      });
    });
    revalidateBilling(businessId);
    return {
      status: "success",
      message:
        mode === "immediate"
          ? "Subscription canceled. No charge was collected."
          : "Subscription will cancel at the end of the current period.",
    };
  } catch (error) {
    await reportIfUnexpected("action.billing.cancel", error, businessId);
    return toErrorFormState(error, "Could not cancel the subscription right now.", "billing");
  }
}

export async function createSupportRequestAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = supportRequestSchema.safeParse({
    businessId: readString(formData, "businessId"),
    subject: readString(formData, "subject"),
    body: readString(formData, "body"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const { businessId, subject, body } = parsed.data;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("business.view")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to contact support from this workspace.",
    };
  }

  try {
    await withUserContext(user.id, async (tx) => {
      const priorityRows = await tx<Array<{ is_priority: boolean }>>`
        select public.has_plan_feature(${businessId}::uuid, 'priority_support') as is_priority
      `;
      const priority = priorityRows[0]?.is_priority ? "high" : "normal";
      const inserted = await tx<Array<{ id: string }>>`
        insert into public.support_requests (business_id, user_id, subject, body, priority)
        values (
          ${businessId}::uuid,
          ${user.id}::uuid,
          ${subject},
          ${body},
          ${priority}
        )
        returning id
      `;
      const requestId = inserted[0]?.id;
      if (requestId) {
        await writeAuditLog(tx, {
          businessId,
          actorUserId: user.id,
          action: "support.requested",
          entityType: "support_request",
          entityId: requestId,
          metadata: { priority },
        });
      }
    });
    return {
      status: "success",
      message: "Support request submitted. A platform administrator will review it.",
    };
  } catch (error) {
    await reportIfUnexpected("action.billing.support", error, businessId);
    return toErrorFormState(error, "Could not submit the support request right now.", "billing");
  }
}
