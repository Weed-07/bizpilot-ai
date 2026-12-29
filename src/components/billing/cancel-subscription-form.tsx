"use client";

import { useActionState } from "react";
import { cancelSubscriptionAction } from "@/actions/billing";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";

export function CancelSubscriptionForm({ businessId }: { businessId: string }) {
  const [state, formAction] = useActionState(cancelSubscriptionAction, initialFormState);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="businessId" value={businessId} />
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Subscription not canceled">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      <Field label="Cancellation timing" htmlFor="cancelMode">
        <Select id="cancelMode" name="mode" defaultValue="period_end">
          <option value="period_end">Cancel at the end of the current period</option>
          <option value="immediate">Cancel immediately</option>
        </Select>
      </Field>

      <Field
        label="Reason"
        htmlFor="cancelReason"
        optional
        error={state.fieldErrors?.reason}
        hint="Shared internally in billing history."
      >
        <Textarea id="cancelReason" name="reason" rows={3} maxLength={500} />
      </Field>

      <p className="text-xs leading-relaxed text-slate-500">
        Canceling only updates local/dev subscription state and adds a labeled billing record. No payment
        or refund is processed.
      </p>

      <SubmitButton variant="danger" size="sm" pendingText="Canceling…">
        Cancel subscription
      </SubmitButton>
    </form>
  );
}
