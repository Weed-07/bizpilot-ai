"use client";

import { useActionState } from "react";
import { updatePaymentMethodsAction } from "@/actions/operations";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { PAYMENT_METHODS } from "@/lib/operations";

export function PaymentMethodsForm({
  businessId,
  enabledMethods,
}: {
  businessId: string;
  enabledMethods: string[];
}) {
  const [state, formAction] = useActionState(updatePaymentMethodsAction, initialFormState);
  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="businessId" value={businessId} />
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not update payment methods">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-navy-900">Enabled payment methods</legend>
        <p className="text-xs text-slate-500">
          Only enabled methods can be selected when recording a sale payment.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {PAYMENT_METHODS.map((method) => (
            <label
              key={method.value}
              className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-navy-900"
            >
              <input
                type="checkbox"
                name="methods"
                value={method.value}
                defaultChecked={enabledMethods.includes(method.value)}
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              {method.label}
            </label>
          ))}
        </div>
      </fieldset>
      <SubmitButton size="sm" pendingText="Saving…">
        Save payment methods
      </SubmitButton>
    </form>
  );
}
