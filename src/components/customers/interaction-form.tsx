"use client";

import { useActionState, useEffect, useRef } from "react";
import { MessageSquarePlus } from "lucide-react";
import { recordCustomerInteractionAction } from "@/actions/customers";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { CUSTOMER_INTERACTION_TYPES } from "@/lib/operations";

export function InteractionForm({
  businessId,
  customerId,
}: {
  businessId: string;
  customerId: string;
}) {
  const [state, formAction] = useActionState(recordCustomerInteractionAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} noValidate className="space-y-4">
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="customerId" value={customerId} />
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not record interaction">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Interaction type" htmlFor="interaction-type" error={errors.interactionType}>
          <Select id="interaction-type" name="interactionType" defaultValue="note">
            {CUSTOMER_INTERACTION_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date &amp; time" htmlFor="interaction-date" error={errors.occurredAt} optional>
          <Input id="interaction-date" name="occurredAt" type="datetime-local" />
        </Field>
        <Field label="Subject" htmlFor="interaction-subject" error={errors.subject} optional className="sm:col-span-2">
          <Input id="interaction-subject" name="subject" maxLength={160} placeholder="e.g. Follow up on unpaid invoice" />
        </Field>
        <Field label="Notes" htmlFor="interaction-notes" error={errors.notes} className="sm:col-span-2">
          <Textarea
            id="interaction-notes"
            name="notes"
            rows={3}
            maxLength={2000}
            required
            placeholder="What was discussed or agreed?"
          />
        </Field>
      </div>

      <div className="flex justify-end">
        <SubmitButton size="sm" pendingText="Recording…">
          <MessageSquarePlus aria-hidden="true" className="h-4 w-4" />
          Record interaction
        </SubmitButton>
      </div>
    </form>
  );
}
