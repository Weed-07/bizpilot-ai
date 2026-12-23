"use client";

import { useActionState } from "react";
import { Ban } from "lucide-react";
import { voidSaleAction } from "@/actions/sales";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";

export function VoidSaleForm({
  businessId,
  saleId,
  saleNumber,
}: {
  businessId: string;
  saleId: string;
  saleNumber: string;
}) {
  const [state, formAction] = useActionState(voidSaleAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="saleId" value={saleId} />
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not void sale">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}
      <Field label={`Reason for voiding ${saleNumber}`} htmlFor="void-reason" error={errors.reason}>
        <Input id="void-reason" name="reason" maxLength={500} required placeholder="e.g. Duplicate entry or customer return" />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="danger" size="sm" pendingText="Voiding sale…">
          <Ban aria-hidden="true" className="h-4 w-4" />
          Void sale &amp; restore stock
        </SubmitButton>
        <p className="text-xs text-slate-500">
          Voiding restores tracked inventory and records an audit entry. The sale remains visible in history.
        </p>
      </div>
    </form>
  );
}
