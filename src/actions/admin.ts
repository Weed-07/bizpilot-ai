"use server";

import { revalidatePath } from "next/cache";
import { getPlatformAdminUser } from "@/lib/platform/authorization";
import { recordPlatformError } from "@/lib/platform/errors";
import { withUserContext } from "@/lib/db/tenant";
import { notifyMembersWithPermission, notifyUser } from "@/lib/notifications/create";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import {
  adminErrorResolveSchema,
  adminPlanSchema,
  adminSubscriptionUpdateSchema,
  adminSupportUpdateSchema,
} from "@/lib/validation/stage5";
import { ActionError, toErrorFormState } from "./errors";
import { readString } from "./helpers";
import type { FormState } from "./state";

function revalidateAdmin() {
  revalidatePath("/admin", "layout");
}

async function requireAdminForAction() {
  const admin = await getPlatformAdminUser();
  if (!admin) {
    throw new ActionError("Platform administrator access is required.", { code: "forbidden" });
  }
  return admin;
}

function isUniqueError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

export async function savePlanAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = adminPlanSchema.safeParse({
    planId: readString(formData, "planId"),
    code: readString(formData, "code"),
    name: readString(formData, "name"),
    description: readString(formData, "description"),
    priceMonthly: readString(formData, "priceMonthly"),
    priceYearly: readString(formData, "priceYearly"),
    currency: readString(formData, "currency"),
    trialDays: readString(formData, "trialDays"),
    sortOrder: readString(formData, "sortOrder"),
    isActive: readString(formData, "isActive") === "true",
    limits: readString(formData, "limits"),
    features: readString(formData, "features"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted plan fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  let admin;
  try {
    admin = await requireAdminForAction();
  } catch (error) {
    return toErrorFormState(error, "Platform administrator access is required.", "admin");
  }

  const data = parsed.data;
  try {
    await withUserContext(admin.id, async (tx) => {
      const adminRows = await tx<Array<{ ok: boolean }>>`
        select public.is_platform_admin() as ok
      `;
      if (!adminRows[0]?.ok) {
        throw new ActionError("Platform administrator access is required.", { code: "forbidden" });
      }

      const limitsJson = JSON.stringify(data.limits);
      const featuresJson = JSON.stringify(data.features);
      const description = data.description ?? "";
      let planId: string | undefined;

      if (data.planId) {
        const updated = await tx<Array<{ id: string }>>`
          update public.subscription_plans
          set code = ${data.code},
              name = ${data.name},
              description = ${description},
              price_monthly = ${data.priceMonthly},
              price_yearly = ${data.priceYearly},
              currency = ${data.currency},
              trial_days = ${data.trialDays},
              limits = ${limitsJson}::jsonb,
              features = ${featuresJson}::jsonb,
              is_active = ${data.isActive},
              sort_order = ${data.sortOrder},
              updated_at = now()
          where id = ${data.planId}::uuid
          returning id
        `;
        if (!updated[0]) {
          throw new ActionError("That plan no longer exists.");
        }
        planId = updated[0].id;
      } else {
        const inserted = await tx<Array<{ id: string }>>`
          insert into public.subscription_plans (
            code, name, description, price_monthly, price_yearly, currency,
            trial_days, limits, features, is_active, sort_order
          )
          values (
            ${data.code}, ${data.name}, ${description}, ${data.priceMonthly}, ${data.priceYearly},
            ${data.currency}, ${data.trialDays}, ${limitsJson}::jsonb, ${featuresJson}::jsonb,
            ${data.isActive}, ${data.sortOrder}
          )
          returning id
        `;
        planId = inserted[0]?.id;
        if (!planId) throw new ActionError("Could not create the plan.");
      }

      await tx`
        select public.platform_record_audit(
          ${data.planId ? "plan.updated" : "plan.created"},
          'subscription_plan',
          ${planId}::uuid,
          ${JSON.stringify({
            code: data.code,
            name: data.name,
            price_monthly: data.priceMonthly,
            price_yearly: data.priceYearly,
            is_active: data.isActive,
          })}::jsonb
        )
      `;
      void planId;
    });

    revalidateAdmin();
    revalidatePath("/onboarding");
    return {
      status: "success",
      message: data.planId
        ? `Plan ${data.name} updated.`
        : `Plan ${data.name} created.`,
    };
  } catch (error) {
    if (isUniqueError(error)) {
      return {
        status: "error",
        message: "A plan with that code already exists.",
        fieldErrors: { code: "Plan code must be unique." },
      };
    }
    await recordPlatformError({ source: "action.admin.savePlan", error, userId: admin.id });
    return toErrorFormState(error, "Could not save the plan right now.", "admin");
  }
}

export async function adminUpdateSubscriptionAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = adminSubscriptionUpdateSchema.safeParse({
    businessId: readString(formData, "businessId"),
    planId: readString(formData, "planId"),
    status: readString(formData, "status"),
    billingCycle: readString(formData, "billingCycle"),
    autoRenew: readString(formData, "autoRenew") === "true",
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Review the subscription fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  let admin;
  try {
    admin = await requireAdminForAction();
  } catch (error) {
    return toErrorFormState(error, "Platform administrator access is required.", "admin");
  }

  const { businessId, planId, status, billingCycle, autoRenew } = parsed.data;
  try {
    await withUserContext(admin.id, async (tx) => {
      const adminRows = await tx<Array<{ ok: boolean }>>`
        select public.is_platform_admin() as ok
      `;
      if (!adminRows[0]?.ok) {
        throw new ActionError("Platform administrator access is required.", { code: "forbidden" });
      }

      const planRows = await tx<
        Array<{
          id: string;
          code: string;
          name: string;
          currency: string;
          trial_days: number;
        }>
      >`
        select id, code, name, currency, trial_days
        from public.subscription_plans
        where id = ${planId}::uuid
        limit 1
      `;
      const plan = planRows[0];
      if (!plan) throw new ActionError("Choose a valid subscription plan.");

      const businessRows = await tx<Array<{ id: string; name: string }>>`
        select id, name from public.businesses where id = ${businessId}::uuid limit 1
      `;
      const business = businessRows[0];
      if (!business) throw new ActionError("That business no longer exists.");

      const subRows = await tx<Array<{ id: string; plan_id: string; status: string }>>`
        select id, plan_id, status
        from public.subscriptions
        where business_id = ${businessId}::uuid
        order by (status in ('trialing', 'active', 'pending_payment', 'past_due')) desc,
                 created_at desc
        limit 1
        for update
      `;
      const sub = subRows[0];
      if (!sub) throw new ActionError("This business has no subscription record.");

      const now = new Date();
      const trialDays = Number(plan.trial_days) > 0 ? Number(plan.trial_days) : 14;
      const periodEnd =
        status === "active"
          ? new Date(now.getTime() + (billingCycle === "yearly" ? 365 : 30) * 86_400_000)
          : status === "trialing"
            ? new Date(now.getTime() + trialDays * 86_400_000)
            : null;
      const trialEndsAt = status === "trialing" ? periodEnd : null;
      const canceled = status === "canceled";
      const effectiveAutoRenew = canceled || status === "expired" ? false : autoRenew;

      await tx`
        update public.subscriptions
        set plan_id = ${plan.id}::uuid,
            status = ${status}::public.subscription_status,
            billing_cycle = ${billingCycle}::public.billing_cycle,
            auto_renew = ${effectiveAutoRenew},
            trial_ends_at = ${trialEndsAt}::timestamptz,
            current_period_start = now(),
            current_period_end = ${periodEnd}::timestamptz,
            cancel_at = ${canceled ? now : null}::timestamptz,
            canceled_at = ${canceled ? now : null}::timestamptz,
            cancellation_reason = null,
            provider = 'platform_admin',
            provider_ref = null,
            updated_at = now()
        where id = ${sub.id}::uuid
      `;

      const recordStatus = status === "pending_payment" ? "pending_payment" : "local_dev_recorded";
      await tx`
        insert into public.billing_records (
          business_id, subscription_id, plan_id, amount, currency, billing_cycle,
          status, provider, period_start, period_end, description, created_by
        )
        values (
          ${businessId}::uuid,
          ${sub.id}::uuid,
          ${plan.id}::uuid,
          0,
          ${plan.currency},
          ${billingCycle}::public.billing_cycle,
          ${recordStatus},
          'platform_admin',
          now(),
          ${periodEnd}::timestamptz,
          ${`Platform admin override by ${admin.email}: plan set to ${plan.name}, status ${status}. No charge collected.`},
          ${admin.id}::uuid
        )
      `;

      await notifyMembersWithPermission(tx, {
        businessId,
        permission: "billing.view",
        type: "subscription_change",
        title: "Subscription updated by platform support",
        body: `${business.name} subscription was updated to ${plan.name} (${status}) by a platform administrator. No charge was collected.`,
        data: {
          plan_id: plan.id,
          plan_code: plan.code,
          status,
          billing_cycle: billingCycle,
          platform_admin_override: true,
          local_dev: true,
        },
      });

      await tx`
        select public.platform_record_audit(
          'subscription.updated',
          'subscription',
          ${sub.id}::uuid,
          ${JSON.stringify({
            business_id: businessId,
            from_plan_id: sub.plan_id,
            from_status: sub.status,
            to_plan_id: plan.id,
            to_status: status,
            billing_cycle: billingCycle,
            auto_renew: effectiveAutoRenew,
            no_charge_collected: true,
          })}::jsonb
        )
      `;
    });

    revalidateAdmin();
    revalidatePath(`/app/${businessId}`, "layout");
    revalidatePath(`/app/${businessId}/settings/subscription`);
    return {
      status: "success",
      message:
        "Subscription updated. A billing record labelled as a platform admin override was added; no charge was collected.",
    };
  } catch (error) {
    await recordPlatformError({ source: "action.admin.updateSubscription", error, businessId, userId: admin.id });
    return toErrorFormState(error, "Could not update the subscription right now.", "admin");
  }
}

export async function adminUpdateSupportAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = adminSupportUpdateSchema.safeParse({
    requestId: readString(formData, "requestId"),
    status: readString(formData, "status"),
    resolutionNotes: readString(formData, "resolutionNotes"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Review the support request fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  let admin;
  try {
    admin = await requireAdminForAction();
  } catch (error) {
    return toErrorFormState(error, "Platform administrator access is required.", "admin");
  }

  try {
    await withUserContext(admin.id, async (tx) => {
      const adminRows = await tx<Array<{ ok: boolean }>>`
        select public.is_platform_admin() as ok
      `;
      if (!adminRows[0]?.ok) {
        throw new ActionError("Platform administrator access is required.", { code: "forbidden" });
      }
      const rows = await tx<
        Array<{ id: string; user_id: string; business_id: string | null; subject: string }>
      >`
        update public.support_requests
        set status = ${parsed.data.status},
            resolution_notes = ${parsed.data.resolutionNotes ?? null},
            updated_at = now()
        where id = ${parsed.data.requestId}::uuid
        returning id, user_id, business_id, subject
      `;
      const row = rows[0];
      if (!row) throw new ActionError("That support request was not found.");

      if (row.business_id) {
        const statusLabel = parsed.data.status.replaceAll("_", " ");
        await notifyUser(tx, {
          businessId: row.business_id,
          userId: row.user_id,
          type: "support_request",
          title: "Support request updated",
          body: `Your support request "${row.subject}" is now ${statusLabel}.${
            parsed.data.resolutionNotes
              ? ` Note: ${parsed.data.resolutionNotes.slice(0, 500)}`
              : ""
          }`,
          data: { request_id: row.id, status: parsed.data.status },
        });
      }

      await tx`
        select public.platform_record_audit(
          'support.updated',
          'support_request',
          ${row.id}::uuid,
          ${JSON.stringify({
            status: parsed.data.status,
            business_id: row.business_id,
            has_notes: Boolean(parsed.data.resolutionNotes),
          })}::jsonb
        )
      `;
    });

    revalidateAdmin();
    return { status: "success", message: "Support request updated." };
  } catch (error) {
    await recordPlatformError({ source: "action.admin.updateSupport", error, userId: admin.id });
    return toErrorFormState(error, "Could not update the support request right now.", "admin");
  }
}

export async function adminResolveErrorAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = adminErrorResolveSchema.safeParse({
    errorId: readString(formData, "errorId"),
    resolved: readString(formData, "resolved") === "true",
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Invalid error resolution request.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  let admin;
  try {
    admin = await requireAdminForAction();
  } catch (error) {
    return toErrorFormState(error, "Platform administrator access is required.", "admin");
  }

  try {
    await withUserContext(admin.id, async (tx) => {
      const adminRows = await tx<Array<{ ok: boolean }>>`
        select public.is_platform_admin() as ok
      `;
      if (!adminRows[0]?.ok) {
        throw new ActionError("Platform administrator access is required.", { code: "forbidden" });
      }
      const rows = await tx<Array<{ id: string }>>`
        update public.platform_errors
        set resolved_at = ${parsed.data.resolved ? new Date() : null}::timestamptz,
            resolved_by = ${parsed.data.resolved ? admin.id : null}::uuid
        where id = ${parsed.data.errorId}::uuid
        returning id
      `;
      if (!rows[0]) throw new ActionError("That error record was not found.");

      await tx`
        select public.platform_record_audit(
          ${parsed.data.resolved ? "error.resolved" : "error.reopened"},
          'platform_error',
          ${rows[0].id}::uuid,
          '{}'::jsonb
        )
      `;
    });

    revalidateAdmin();
    return {
      status: "success",
      message: parsed.data.resolved ? "Error marked as resolved." : "Error reopened.",
    };
  } catch (error) {
    await recordPlatformError({ source: "action.admin.resolveError", error, userId: admin.id });
    return toErrorFormState(error, "Could not update the error record right now.", "admin");
  }
}
