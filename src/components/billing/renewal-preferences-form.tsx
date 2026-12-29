"use client";

import { useActionState } from "react";
import { updateRenewalAction } from "@/actions/billing";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Select } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";

export function RenewalPreferencesForm({
  businessId,
  autoRenew,
}: {
  businessId: string;
  autoRenew: boolean;
}) {
  const [state, formAction] = useActionState(updateRenewalAction, initialFormState);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="businessId" value={businessId} />
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Renewal not updated">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}
      <div className="space-y-1.5">
        <label htmlFor="autoRenew" className="text-sm font-medium text-navy-900">
          Automatic renewal
        </label>
        <Select id="autoRenew" name="autoRenew" defaultValue={autoRenew ? "true" : "false"}>
          <option value="true">Keep renewing automatically</option>
          <option value="false">Do not renew automatically</option>
        </Select>
        <p className="text-xs leading-relaxed text-slate-500">
          In this local/dev build no automatic charge is ever attempted when a period ends.
        </p>
      </div>
      <SubmitButton variant="outline" size="sm" pendingText="Saving…">
        Save renewal preference
      </SubmitButton>
    </form>
  );
}
