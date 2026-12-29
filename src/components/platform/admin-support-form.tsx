"use client";

import { useActionState } from "react";
import { adminUpdateSupportAction } from "@/actions/admin";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";

export function AdminSupportForm({
  requestId,
  status,
  resolutionNotes,
}: {
  requestId: string;
  status: string;
  resolutionNotes: string | null;
}) {
  const [state, formAction] = useActionState(adminUpdateSupportAction, initialFormState);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="requestId" value={requestId} />
      {state.status === "error" && state.message ? (
        <Alert variant="error">{state.message}</Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
        <Field label="Status" htmlFor={`support-status-${requestId}`}>
          <Select id={`support-status-${requestId}`} name="status" defaultValue={status}>
            <option value="open">Open</option>
            <option value="in_progress">In progress</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </Select>
        </Field>
        <Field label="Resolution notes" htmlFor={`support-notes-${requestId}`} error={state.fieldErrors?.resolutionNotes}>
          <Textarea
            id={`support-notes-${requestId}`}
            name="resolutionNotes"
            rows={2}
            maxLength={2000}
            defaultValue={resolutionNotes ?? ""}
            placeholder="Optional note shown to the requester in their notification"
          />
        </Field>
      </div>

      <SubmitButton size="sm" variant="outline" pendingText="Updating…">
        Update request
      </SubmitButton>
    </form>
  );
}
