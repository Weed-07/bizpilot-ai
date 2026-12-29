"use client";

import { useActionState } from "react";
import { createSupportRequestAction } from "@/actions/billing";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";

export function SupportRequestForm({ businessId }: { businessId: string }) {
  const [state, formAction] = useActionState(createSupportRequestAction, initialFormState);

  return (
    <form action={formAction} noValidate className="space-y-4">
      <input type="hidden" name="businessId" value={businessId} />
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Request not submitted">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      <Field label="Subject" htmlFor="supportSubject" error={state.fieldErrors?.subject}>
        <Input
          id="supportSubject"
          name="subject"
          maxLength={160}
          placeholder="Short summary of the issue"
          aria-invalid={state.fieldErrors?.subject ? true : undefined}
        />
      </Field>

      <Field
        label="How can we help?"
        htmlFor="supportBody"
        error={state.fieldErrors?.body}
        hint="Include what you were trying to do and what happened."
      >
        <Textarea
          id="supportBody"
          name="body"
          rows={4}
          maxLength={4000}
          aria-invalid={state.fieldErrors?.body ? true : undefined}
        />
      </Field>

      <SubmitButton pendingText="Submitting…">Submit support request</SubmitButton>
    </form>
  );
}
