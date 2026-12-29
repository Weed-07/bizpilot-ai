"use client";

import { useActionState } from "react";
import { adminUpdateSubscriptionAction } from "@/actions/admin";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Select } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { SUBSCRIPTION_STATUS_LABELS } from "@/lib/billing/catalog";

export function AdminSubscriptionForm({
  businessId,
  businessName,
  subscription,
  plans,
}: {
  businessId: string;
  businessName: string;
  subscription: {
    planId: string;
    status: string;
    billingCycle: "monthly" | "yearly";
    autoRenew: boolean;
  } | null;
  plans: Array<{ id: string; code: string; name: string; isActive: boolean }>;
}) {
  const [state, formAction] = useActionState(adminUpdateSubscriptionAction, initialFormState);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="businessId" value={businessId} />
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Subscription not updated">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      {!subscription ? (
        <Alert variant="warning">
          This business has no subscription record yet. Ask the owner to complete onboarding first.
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plan" htmlFor="admin-plan" error={state.fieldErrors?.planId}>
          <Select
            id="admin-plan"
            name="planId"
            defaultValue={subscription?.planId ?? plans[0]?.id ?? ""}
            disabled={!subscription}
          >
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name} ({plan.code}){plan.isActive ? "" : " — inactive"}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Status" htmlFor="admin-status" error={state.fieldErrors?.status}>
          <Select
            id="admin-status"
            name="status"
            defaultValue={subscription?.status ?? "pending_payment"}
            disabled={!subscription}
          >
            {Object.entries(SUBSCRIPTION_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Billing cycle" htmlFor="admin-cycle" error={state.fieldErrors?.billingCycle}>
          <Select
            id="admin-cycle"
            name="billingCycle"
            defaultValue={subscription?.billingCycle ?? "monthly"}
            disabled={!subscription}
          >
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </Select>
        </Field>

        <Field label="Automatic renewal" htmlFor="admin-auto-renew" error={state.fieldErrors?.autoRenew}>
          <Select
            id="admin-auto-renew"
            name="autoRenew"
            defaultValue={subscription ? (subscription.autoRenew ? "true" : "false") : "true"}
            disabled={!subscription}
          >
            <option value="true">Enabled</option>
            <option value="false">Disabled</option>
          </Select>
        </Field>
      </div>

      <Alert variant="info" title={`Manual override for ${businessName}`}>
        Saving updates the subscription immediately and appends a billing record with provider
        &ldquo;platform_admin&rdquo;. No charge is collected and tenant members with billing access are notified.
      </Alert>

      <SubmitButton disabled={!subscription} pendingText="Updating subscription…">
        Update subscription
      </SubmitButton>
    </form>
  );
}
